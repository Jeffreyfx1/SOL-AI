/**
 * Free-tier allowlist. A model is callable only when its id is listed here.
 * Paid ids are refused even if an environment variable names them.
 *
 * Checked 2026-12-24:
 * - Gemini pricing (free-tier input and output "Free of charge"):
 *   gemini-3.5-flash-lite, gemini-3.1-flash-lite, gemini-2.5-flash-lite.
 *   gemini-4-carbon and gemini-4-neon are "Not available" on the free tier.
 * - Groq free-plan rate-limit table: openai/gpt-oss-20b, openai/gpt-oss-120b,
 *   qwen/qwen3.8-27b at 100 requests/day. Llama 3.3 70B is not on that table.
 * - OpenRouter models API: the ids below had $0 prompt and completion prices
 *   and a :free suffix.
 */

export type ProviderId = "gemini" | "groq" | "openrouter";

export type FreeModel = {
  id: string;
  label: string;
  /** Published free-plan requests per UTC day, when the vendor documents one. */
  dailyRequestCap: number | null;
  verified: string;
};

export const GEMINI_FREE_MODELS: readonly FreeModel[] = [
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite",
    dailyRequestCap: null,
    verified: "Google pricing page, 2026-12-24: free-tier input and output are free of charge.",
  },
  {
    id: "gemini-3.1-flash-lite",
    label: "Gemini 3.1 Flash-Lite",
    dailyRequestCap: null,
    verified: "Google pricing page, 2026-12-24: free-tier input and output are free of charge.",
  },
  {
    id: "gemini-2.5-flash-lite",
    label: "Gemini 2.5 Flash-Lite",
    dailyRequestCap: null,
    verified: "Google pricing page, 2026-12-24: free-tier input and output are free of charge.",
  },
];

export const GROQ_FREE_MODELS: readonly FreeModel[] = [
  {
    id: "openai/gpt-oss-20b",
    label: "GPT-OSS 20B",
    dailyRequestCap: 100,
    verified: "Groq free-plan table, 2026-12-24: 10 RPM, 100 RPD, 8K TPM, 200K TPD.",
  },
  {
    id: "openai/gpt-oss-120b",
    label: "GPT-OSS 120B",
    dailyRequestCap: 100,
    verified: "Groq free-plan table, 2026-12-24: 10 RPM, 100 RPD, 8K TPM, 200K TPD.",
  },
  {
    id: "qwen/qwen3.8-27b",
    label: "Qwen 3.8 27B",
    dailyRequestCap: 100,
    verified: "Groq free-plan table, 2026-12-24: 10 RPM, 100 RPD, 8K TPM, 200K TPD.",
  },
];

export const OPENROUTER_FREE_MODELS: readonly FreeModel[] = [
  {
    id: "google/gemma-4-31b-it:free",
    label: "Gemma 4 31B (free)",
    dailyRequestCap: null,
    verified: "OpenRouter models API, 2026-12-24: prompt $0, completion $0, :free suffix.",
  },
  {
    id: "google/gemma-4-26b-a4b-it:free",
    label: "Gemma 4 26B (free)",
    dailyRequestCap: null,
    verified: "OpenRouter models API, 2026-12-24: prompt $0, completion $0, :free suffix.",
  },
  {
    id: "z-ai/glm-5.3:free",
    label: "GLM 5.3 (free)",
    dailyRequestCap: null,
    verified: "OpenRouter models API, 2026-12-24: prompt $0, completion $0, :free suffix.",
  },
];

const CATALOGS: Record<ProviderId, readonly FreeModel[]> = {
  gemini: GEMINI_FREE_MODELS,
  groq: GROQ_FREE_MODELS,
  openrouter: OPENROUTER_FREE_MODELS,
};

export const PROVIDER_ORDER: readonly ProviderId[] = ["gemini", "groq", "openrouter"];

export function modelsFor(provider: ProviderId): readonly FreeModel[] {
  return CATALOGS[provider];
}

export function freeModel(provider: ProviderId, id: string): FreeModel | null {
  return CATALOGS[provider].find((model) => model.id === id) ?? null;
}

export function isFreeModel(provider: ProviderId, id: string): boolean {
  return freeModel(provider, id) != null;
}

export type EnvLike = Record<string, string | undefined>;

export type ProviderSpec = {
  id: ProviderId;
  apiKey: string;
  models: FreeModel[];
};

export function planProviders(env: EnvLike): { ok: true; providers: ProviderSpec[] } | { ok: false; error: string } {
  const requested = (env.AI_PROVIDER ?? "auto").trim().toLowerCase();
  const explicit: ProviderId | null =
    requested === "gemini" || requested === "groq" || requested === "openrouter" ? requested : null;
  if (requested !== "auto" && requested !== "" && !explicit) {
    return { ok: false, error: `AI_PROVIDER must be auto, gemini, groq, or openrouter. Refusing "${env.AI_PROVIDER}".` };
  }
  const order: ProviderId[] = explicit
    ? [explicit, ...PROVIDER_ORDER.filter((id) => id !== explicit)]
    : [...PROVIDER_ORDER];

  const providers: ProviderSpec[] = [];
  for (const id of order) {
    const keyName = id === "gemini" ? "GEMINI_API_KEY" : id === "groq" ? "GROQ_API_KEY" : "OPENROUTER_API_KEY";
    const apiKey = env[keyName]?.trim() ?? "";
    if (!apiKey) continue;
    const overrideName = id === "gemini" ? "GEMINI_MODEL" : id === "groq" ? "GROQ_MODEL" : "OPENROUTER_MODEL";
    const override = env[overrideName]?.trim() ?? "";
    const catalog = [...modelsFor(id)];
    let models = catalog;
    if (override) {
      const chosen = freeModel(id, override);
      if (!chosen) {
        return {
          ok: false,
          error: `${overrideName}=${override} is not on the free allowlist. Paid models are not selected.`,
        };
      }
      models = [chosen, ...catalog.filter((model) => model.id !== chosen.id)];
    }
    providers.push({ id, apiKey, models });
  }

  if (explicit && !providers.some((provider) => provider.id === explicit)) {
    const keyName = explicit === "gemini" ? "GEMINI_API_KEY" : explicit === "groq" ? "GROQ_API_KEY" : "OPENROUTER_API_KEY";
    return {
      ok: false,
      error: `${keyName} is not set, so ${explicit} cannot run. No other provider was contacted.`,
    };
  }
  if (!providers.length) {
    return {
      ok: false,
      error:
        "No free AI provider is configured. Set GEMINI_API_KEY (primary), or GROQ_API_KEY / OPENROUTER_API_KEY. Analysis is paused until a free key is present.",
    };
  }
  return { ok: true, providers };
}

export type FailureKind = "rate_limit" | "quota" | "auth" | "unverified" | "transient" | "rejected";

export function classifyFailure(status: number, body: string): FailureKind {
  const text = body.toLowerCase();
  const quotaLanguage =
    /resource_exhausted|quota|exceeded your|daily limit|per day|requests per day|rate limit exceeded|too many requests|insufficient_quota|billing|payment required|spend limit|credit/.test(
      text,
    );
  if (status === 402 || (quotaLanguage && /quota|daily|per day|billing|payment|credit|spend/.test(text))) return "quota";
  if (status === 429 && quotaLanguage) return "quota";
  if (status === 429) return "rate_limit";
  if (status === 401 || status === 403) return "auth";
  if (status === 404) return "unverified";
  if (status >= 500) return "transient";
  return "rejected";
}

export function retryAfterMs(header: string | null, body: string): number | null {
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 86_400_000);
    const when = Date.parse(header);
    if (!Number.isNaN(when)) return Math.max(0, Math.min(when - Date.now(), 86_400_000));
  }
  const match = body.match(/retry(?:-|_|\s)?(?:after|in)[^\d]{0,12}(\d+(?:\.\d+)?)/i);
  if (!match) return null;
  return Math.min(Number(match[1]) * 1000, 86_400_000);
}

export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function nextUtcMidnight(now: number): number {
  const day = utcDay(now);
  return Date.parse(`${day}T00:00:00.000Z`) + 86_400_000;
}

export function zeroPrice(value: unknown): boolean {
  if (typeof value === "number") return value === 0;
  if (typeof value !== "string" || !value.trim()) return false;
  const n = Number(value);
  return Number.isFinite(n) && n === 0;
}
