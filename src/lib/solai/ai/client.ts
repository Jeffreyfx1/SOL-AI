import { createHash } from "node:crypto";
import {
  classifyFailure,
  isFreeModel,
  modelsFor,
  nextUtcMidnight,
  planProviders,
  retryAfterMs,
  utcDay,
  zeroPrice,
  type EnvLike,
  type FailureKind,
  type ProviderId,
  type ProviderSpec,
} from "./catalog.ts";

export type AiFetch = (url: string, init?: RequestInit) => Promise<Response>;

type UsageCell = {
  requests: number;
  errors: number;
  cached: number;
  pausedUntil: number | null;
  pauseReason: string | null;
  lastError: string | null;
  lastOkAt: number | null;
  lastLatencyMs: number | null;
  consecutiveFailures: number;
};

type Ledger = {
  day: string;
  cells: Record<string, UsageCell>;
  notice: string | null;
};

export type RuntimeOptions = {
  env?: EnvLike;
  fetch?: AiFetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export type Completion =
  | {
      ok: true;
      text: string;
      provider: ProviderId;
      model: string;
      cached: boolean;
      fallbackFrom: ProviderId | null;
    }
  | { ok: false; error: string; paused: boolean; kind: FailureKind | "unconfigured" | "paused" };

type CacheEntry = { at: number; text: string };

type State = {
  ledger: Ledger;
  cache: Map<string, CacheEntry>;
  verifiedUntil: Map<string, number>;
};

const globalRef = globalThis as typeof globalThis & { __solaiAi?: State };

function emptyCell(): UsageCell {
  return {
    requests: 0,
    errors: 0,
    cached: 0,
    pausedUntil: null,
    pauseReason: null,
    lastError: null,
    lastOkAt: null,
    lastLatencyMs: null,
    consecutiveFailures: 0,
  };
}

function freshLedger(now: number): Ledger {
  return { day: utcDay(now), cells: {}, notice: null };
}

function state(now: number): State {
  if (!globalRef.__solaiAi) {
    globalRef.__solaiAi = { ledger: freshLedger(now), cache: new Map(), verifiedUntil: new Map() };
  }
  const current = globalRef.__solaiAi;
  if (current.ledger.day !== utcDay(now)) {
    current.ledger = freshLedger(now);
    current.verifiedUntil.clear();
  }
  return current;
}

export function resetAiRuntime(): void {
  delete globalRef.__solaiAi;
}

export function exportAiLedger(now = Date.now()): Ledger {
  return structuredClone(state(now).ledger);
}

export function hydrateAiLedger(raw: unknown, now = Date.now()): void {
  if (!raw || typeof raw !== "object") return;
  const row = raw as Partial<Ledger>;
  if (row.day !== utcDay(now) || !row.cells || typeof row.cells !== "object") return;
  const current = state(now);
  current.ledger = {
    day: row.day,
    notice: typeof row.notice === "string" ? row.notice : null,
    cells: row.cells as Ledger["cells"],
  };
}

export function noteRequestsForTest(provider: ProviderId, model: string, n: number, now = Date.now()): void {
  cellOf(state(now), provider, model).requests = n;
}

function cellKey(provider: ProviderId, model: string): string {
  return `${provider}:${model}`;
}

function cellOf(current: State, provider: ProviderId, model: string): UsageCell {
  const key = cellKey(provider, model);
  current.ledger.cells[key] ??= emptyCell();
  return current.ledger.cells[key];
}

function isPaused(cell: UsageCell, now: number): boolean {
  return cell.pausedUntil != null && cell.pausedUntil > now;
}

function rememberCompletion(current: State, key: string, text: string, now: number): void {
  current.cache.delete(key);
  current.cache.set(key, { at: now, text });
  while (current.cache.size > 24) {
    const oldest = current.cache.keys().next().value;
    if (oldest === undefined) break;
    current.cache.delete(oldest);
  }
}

function cacheKey(provider: ProviderId, model: string, system: string, user: string): string {
  return createHash("sha256").update(`${provider}\n${model}\n${system}\n${user}`).digest("hex");
}

const readEnv = (): EnvLike => process.env;

function resolveFetch(options?: RuntimeOptions): AiFetch {
  return options?.fetch ?? ((url, init) => fetch(url, init));
}

async function defaultSleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export type PublicProvider = {
  id: ProviderId;
  label: string;
  configured: boolean;
  model: string | null;
  status: "unconfigured" | "ready" | "paused" | "degraded" | "auth-failed";
  note: string;
  requestsToday: number;
  cachedToday: number;
  errorsToday: number;
  dailyCap: number | null;
  pausedUntil: string | null;
  lastError: string | null;
};

const LABELS: Record<ProviderId, string> = {
  gemini: "Google Gemini",
  groq: "Groq",
  openrouter: "OpenRouter",
};

export function aiPublicStatus(env: EnvLike = readEnv(), now = Date.now()): {
  mode: "free-tier-only";
  quotaNotice: string | null;
  providers: PublicProvider[];
  allowlist: { provider: ProviderId; id: string; label: string; verified: string; dailyRequestCap: number | null }[];
} {
  const plan = planProviders(env);
  const specs = plan.ok ? plan.providers : [];
  const current = state(now);
  const providers: PublicProvider[] = (["gemini", "groq", "openrouter"] as const).map((id) => {
    const spec = specs.find((provider) => provider.id === id);
    const model = spec?.models[0] ?? null;
    const cell = model ? current.ledger.cells[cellKey(id, model.id)] : undefined;
    const held = cell ? isPaused(cell, now) : false;
    let status: PublicProvider["status"] = "unconfigured";
    if (spec && held) status = cell?.pauseReason?.startsWith("auth:") ? "auth-failed" : "paused";
    else if (spec && (cell?.consecutiveFailures ?? 0) > 0) status = "degraded";
    else if (spec) status = "ready";
    const idle =
      id === "gemini"
        ? "Primary. Set GEMINI_API_KEY from Google AI Studio. The key stays on the server."
        : id === "groq"
          ? "Optional alternative. Set GROQ_API_KEY. Only free-plan model ids are called."
          : "Optional fallback. Set OPENROUTER_API_KEY. Only :free models with a live $0 price are called.";
    return {
      id,
      label: LABELS[id],
      configured: Boolean(spec),
      model: model?.id ?? null,
      status,
      note: !spec ? idle : held ? (cell?.pauseReason ?? "Paused.") : `Free model ${model?.id}. ${model?.verified ?? ""}`,
      requestsToday: cell?.requests ?? 0,
      cachedToday: cell?.cached ?? 0,
      errorsToday: cell?.errors ?? 0,
      dailyCap: model?.dailyRequestCap ?? null,
      pausedUntil: held && cell?.pausedUntil ? new Date(cell.pausedUntil).toISOString() : null,
      lastError: cell?.lastError ?? null,
    };
  });
  const held = providers.filter((provider) => provider.status === "paused" || provider.status === "auth-failed");
  const ready = providers.some((provider) => provider.status === "ready" || provider.status === "degraded");
  const quotaNotice = held.length
    ? ready
      ? `${held.map((provider) => `${provider.label} is paused: ${provider.note}`).join(" ")} Another free provider is still available. No paid model will be called.`
      : `${held.map((provider) => provider.note).join(" ")} AI analysis is paused. No paid model will be called.`
    : current.ledger.notice;
  return {
    mode: "free-tier-only",
    quotaNotice,
    providers,
    allowlist: (["gemini", "groq", "openrouter"] as const).flatMap((provider) =>
      modelsFor(provider).map((model) => ({
        provider,
        id: model.id,
        label: model.label,
        verified: model.verified,
        dailyRequestCap: model.dailyRequestCap,
      })),
    ),
  };
}

type RunContext = {
  env: EnvLike;
  fetchImpl: AiFetch;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  chain: ProviderSpec[];
};

export function beginRun(options?: RuntimeOptions): { ok: true; ctx: RunContext } | { ok: false; error: string; paused: false } {
  const env = options?.env ?? readEnv();
  const plan = planProviders(env);
  if (!plan.ok) return { ok: false, error: plan.error, paused: false };
  return {
    ok: true,
    ctx: {
      env,
      fetchImpl: resolveFetch(options),
      now: options?.now ?? Date.now,
      sleep: options?.sleep ?? defaultSleep,
      chain: plan.providers,
    },
  };
}

export async function completeText(ctx: RunContext, system: string, user: string): Promise<Completion> {
  const now = ctx.now();
  const current = state(now);
  let sawPause = false;
  let lastError = "No free provider accepted the request.";
  for (let index = 0; index < ctx.chain.length; index += 1) {
    const spec = ctx.chain[index];
    for (const model of spec.models) {
      const cell = cellOf(current, spec.id, model.id);
      if (isPaused(cell, now)) {
        sawPause = true;
        lastError = cell.pauseReason ?? `${LABELS[spec.id]} is paused.`;
        continue;
      }
      if (model.dailyRequestCap != null && cell.requests >= model.dailyRequestCap) {
        const until = nextUtcMidnight(now);
        const reason = `quota: ${LABELS[spec.id]} free-plan cap of ${model.dailyRequestCap} requests/day is reached for ${model.id}. Paused until ${new Date(until).toISOString()}. No paid model was contacted.`;
        cell.pausedUntil = until;
        cell.pauseReason = reason;
        current.ledger.notice = reason;
        sawPause = true;
        lastError = reason;
        continue;
      }
      const key = cacheKey(spec.id, model.id, system, user);
      const hit = current.cache.get(key);
      if (hit && now - hit.at < 10 * 60_000) {
        cell.cached += 1;
        const fallbackFrom = index === 0 ? null : ctx.chain[0].id;
        return {
          ok: true,
          text: hit.text,
          provider: spec.id,
          model: model.id,
          cached: true,
          fallbackFrom,
        };
      }
      const verified = await verifyModel(ctx, spec, model.id);
      if (!verified.ok) {
        cell.lastError = verified.error;
        cell.errors += 1;
        lastError = verified.error;
        if (verified.permanent) {
          cell.pausedUntil = nextUtcMidnight(now);
          cell.pauseReason = verified.error;
          current.ledger.notice = verified.error;
          sawPause = true;
        }
        continue;
      }
      const attempt = await callWithRetries(ctx, spec, model.id, system, user);
      if (attempt.ok) {
        cell.requests += attempt.attempts;
        cell.consecutiveFailures = 0;
        cell.lastOkAt = ctx.now();
        cell.lastLatencyMs = attempt.latencyMs;
        cell.lastError = null;
        rememberCompletion(current, key, attempt.text, ctx.now());
        const fallbackFrom = index === 0 ? null : ctx.chain[0].id;
        if (fallbackFrom) {
          current.ledger.notice = `${LABELS[fallbackFrom]} could not serve this request. Continued on free ${LABELS[spec.id]} model ${model.id}. No paid model was called.`;
        }
        return {
          ok: true,
          text: attempt.text,
          provider: spec.id,
          model: model.id,
          cached: false,
          fallbackFrom,
        };
      }
      cell.requests += attempt.attempts;
      cell.errors += 1;
      cell.consecutiveFailures += 1;
      cell.lastError = attempt.error;
      lastError = attempt.error;
      if (attempt.kind === "auth" || attempt.kind === "rate_limit") {
        const until = attempt.kind === "rate_limit" ? ctx.now() + (attempt.retryAfterMs ?? 60_000) : nextUtcMidnight(ctx.now());
        const reason = `${attempt.kind}: ${LABELS[spec.id]} ${model.id} — ${attempt.error} Paused until ${new Date(until).toISOString()}. No paid model was contacted.`;
        cell.pausedUntil = until;
        cell.pauseReason = reason;
        current.ledger.notice = reason;
        sawPause = true;
        lastError = reason;
        break;
      }
      if (attempt.kind === "quota") {
        const until = nextUtcMidnight(ctx.now());
        const reason = `quota: ${LABELS[spec.id]} ${model.id} — ${attempt.error} Paused until ${new Date(until).toISOString()}. No paid model was contacted.`;
        cell.pausedUntil = until;
        cell.pauseReason = reason;
        current.ledger.notice = reason;
        sawPause = true;
        lastError = reason;
        continue;
      }
    }
  }
  return {
    ok: false,
    error: lastError,
    paused: sawPause,
    kind: sawPause ? "paused" : "rejected",
  };
}

async function callWithRetries(
  ctx: RunContext,
  spec: ProviderSpec,
  model: string,
  system: string,
  user: string,
): Promise<
  | { ok: true; text: string; attempts: number; latencyMs: number }
  | { ok: false; error: string; kind: FailureKind; attempts: number; retryAfterMs: number | null }
> {
  let attempts = 0;
  let last: { ok: false; error: string; kind: FailureKind; retryAfterMs: number | null } = {
    ok: false,
    error: "No attempt was made.",
    kind: "rejected",
    retryAfterMs: null,
  };
  for (let tryNo = 0; tryNo < 3; tryNo += 1) {
    const started = ctx.now();
    const result = await dispatch(ctx, spec, model, system, user, tryNo > 0);
    attempts += 1;
    if (result.ok) return { ok: true, text: result.text, attempts, latencyMs: Math.max(0, ctx.now() - started) };
    last = result;
    const retryable = result.kind === "transient" || (result.kind === "rate_limit" && (result.retryAfterMs ?? 1_000) <= 8_000);
    if (!retryable || tryNo === 2) break;
    await ctx.sleep(result.retryAfterMs ?? 400 * (tryNo + 1));
  }
  return { ...last, attempts };
}

async function dispatch(
  ctx: RunContext,
  spec: ProviderSpec,
  model: string,
  system: string,
  user: string,
  loosenJson: boolean,
): Promise<{ ok: true; text: string } | { ok: false; error: string; kind: FailureKind; retryAfterMs: number | null }> {
  if (!isFreeModel(spec.id, model)) {
    return {
      ok: false,
      error: `${model} is not a free ${spec.id} model. The request was not sent.`,
      kind: "unverified",
      retryAfterMs: null,
    };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const res =
      spec.id === "gemini"
        ? await ctx.fetchImpl(geminiUrl(model, spec.apiKey), {
            method: "POST",
            signal: ctrl.signal,
            headers: { "content-type": "application/json" },
            body: JSON.stringify(geminiBody(system, user, loosenJson)),
          })
        : await ctx.fetchImpl(spec.id === "groq" ? "https://api.groq.com/openai/v1/chat/completions" : "https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            signal: ctrl.signal,
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${spec.apiKey}`,
              ...(spec.id === "openrouter" ? { "http-referer": "https://github.com/Jeffreyfx1/SOL-AI", "x-title": "SOL-AI" } : {}),
            },
            body: JSON.stringify(chatBody(model, system, user, loosenJson)),
          });
    const body = await res.text();
    if (!res.ok) {
      const kind = classifyFailure(res.status, body);
      return {
        ok: false,
        error: `${LABELS[spec.id]} HTTP ${res.status}: ${clip(body)}`,
        kind,
        retryAfterMs: retryAfterMs(res.headers.get("retry-after"), body),
      };
    }
    const text = spec.id === "gemini" ? geminiText(body) : chatText(body);
    if (!text) {
      return { ok: false, error: `${LABELS[spec.id]} returned an empty completion.`, kind: "rejected", retryAfterMs: null };
    }
    return { ok: true, text };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      kind: "transient",
      retryAfterMs: 800,
    };
  } finally {
    clearTimeout(timer);
  }
}

function geminiUrl(model: string, apiKey: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
}

function geminiBody(system: string, user: string, loosenJson: boolean): unknown {
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 700,
      ...(loosenJson ? {} : { responseMimeType: "application/json" }),
    },
  };
}

function chatBody(model: string, system: string, user: string, loosenJson: boolean): unknown {
  return {
    model,
    temperature: 0.1,
    max_tokens: 700,
    ...(loosenJson ? {} : { response_format: { type: "json_object" } }),
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  };
}

function geminiText(raw: string): string {
  try {
    const body = JSON.parse(raw) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    return body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
  } catch {
    return "";
  }
}

function chatText(raw: string): string {
  try {
    const body = JSON.parse(raw) as { choices?: { message?: { content?: string } }[] };
    return body.choices?.[0]?.message?.content ?? "";
  } catch {
    return "";
  }
}

async function verifyModel(
  ctx: RunContext,
  spec: ProviderSpec,
  model: string,
): Promise<{ ok: true } | { ok: false; error: string; permanent: boolean }> {
  if (!isFreeModel(spec.id, model)) {
    return { ok: false, error: `${model} is outside the free allowlist for ${spec.id}.`, permanent: true };
  }
  const key = `${spec.id}:${model}`;
  const current = state(ctx.now());
  const cached = current.verifiedUntil.get(key);
  if (cached && ctx.now() - cached < 30 * 60_000) return { ok: true };
  try {
    if (spec.id === "gemini") {
      const res = await ctx.fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}?key=${encodeURIComponent(spec.apiKey)}`,
        { method: "GET" },
      );
      if (res.status === 404) {
        return { ok: false, error: `Gemini does not list free model ${model}. It was not called.`, permanent: false };
      }
      if (res.ok) current.verifiedUntil.set(key, ctx.now());
      return { ok: true };
    }
    if (spec.id === "groq") {
      const res = await ctx.fetchImpl("https://api.groq.com/openai/v1/models", {
        headers: { authorization: `Bearer ${spec.apiKey}` },
      });
      if (!res.ok) return { ok: true };
      const body = (await res.json()) as { data?: { id?: string }[] };
      const ids = new Set((body.data ?? []).map((row) => row.id));
      if (ids.size && !ids.has(model)) {
        return { ok: false, error: `Groq's model list does not include free model ${model}. It was not called.`, permanent: false };
      }
      current.verifiedUntil.set(key, ctx.now());
      return { ok: true };
    }
    const res = await ctx.fetchImpl("https://openrouter.ai/api/v1/models");
    if (!res.ok) {
      return {
        ok: false,
        error: `OpenRouter's model catalog could not be verified (HTTP ${res.status}). The free model was not called.`,
        permanent: false,
      };
    }
    const body = (await res.json()) as { data?: { id?: string; pricing?: { prompt?: unknown; completion?: unknown } }[] };
    const row = (body.data ?? []).find((item) => item.id === model);
    if (!row) {
      return { ok: false, error: `OpenRouter does not currently list ${model}. It was not called.`, permanent: false };
    }
    const pricing = row.pricing ?? {};
    if (!zeroPrice(pricing.prompt) || !zeroPrice(pricing.completion)) {
      return {
        ok: false,
        error: `${model} is no longer priced at $0 on OpenRouter. It was not called.`,
        permanent: true,
      };
    }
    current.verifiedUntil.set(key, ctx.now());
    return { ok: true };
  } catch (error) {
    if (spec.id === "openrouter") {
      return {
        ok: false,
        error: `OpenRouter verification failed (${error instanceof Error ? error.message : String(error)}). The model was not called.`,
        permanent: false,
      };
    }
    return { ok: true };
  }
}

function clip(value: string): string {
  return value.replace(/\s+/g, " ").slice(0, 280);
}
