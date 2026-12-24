import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import { classifyFailure, isFreeModel, planProviders, zeroPrice } from "./catalog.ts";
import { aiPublicStatus, noteRequestsForTest, resetAiRuntime } from "./client.ts";
import { AGENT_IDS, type AgentFinding, type DecisionResult, type MarketPacket } from "../types.ts";
import { runFreeAgents, parseFinding } from "./agents.ts";
import { mergeModelFindings } from "../math.ts";

const finding = JSON.stringify({
  stance: "oppose",
  confidence: 0.72,
  findings: ["Liquidity is present in the packet."],
  evidence: ["liquidityUsd is numeric."],
  missing: ["Order book depth was not provided."],
  explanation: "The packet supports a watch, not a claim of safety.",
});

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

function packet(): MarketPacket {
  return {
    mint: "Mint111111111111111111111111111111111111",
    symbol: "TEST",
    name: "Test",
    priceUsd: 0.01,
    liquidityUsd: 20000,
    volume24h: 5000,
    holders: 120,
    buys24h: 40,
    sells24h: 30,
    marketCap: 80000,
    topHolderPct: 12,
    devWallet: null,
    devBalancePct: null,
    devMigrations: null,
    devMints: null,
    mintAuthorityEnabled: false,
    freezeAuthorityEnabled: false,
    organicScore: null,
    organicLabel: null,
    createdAt: null,
    priceChange1h: null,
    liquidityChange24h: null,
    hasTwitter: false,
    hasWebsite: false,
    description: null,
    rugScoreNormalised: null,
    rugDangers: [],
    rugWarnings: [],
    pairAddress: null,
    dex: null,
    sources: ["dexscreener"],
    sourceErrors: [],
    devHistoryNote: null,
  };
}

const quant: AgentFinding[] = [];
const quantDecision: DecisionResult = {
  decision: "WATCHLIST",
  confidence: 0.5,
  reasons: ["Quantitative pass held the token on the watchlist."],
  disagreements: [],
};

describe("free model allowlist", () => {
  it("accepts documented free ids and rejects paid ids", () => {
    assert.equal(isFreeModel("gemini", "gemini-3.5-flash-lite"), true);
    assert.equal(isFreeModel("gemini", "gemini-4-carbon"), false);
    assert.equal(isFreeModel("gemini", "gemini-4-neon"), false);
    assert.equal(isFreeModel("groq", "openai/gpt-oss-20b"), true);
    assert.equal(isFreeModel("groq", "llama-3.3-70b-versatile"), false);
    assert.equal(isFreeModel("openrouter", "google/gemma-4-31b-it:free"), true);
    assert.equal(isFreeModel("openrouter", "openai/gpt-4o"), false);
    assert.equal(zeroPrice("0"), true);
    assert.equal(zeroPrice("0.0001"), false);
  });

  it("prefers Gemini, then Groq, then OpenRouter", () => {
    const plan = planProviders({
      GEMINI_API_KEY: "g",
      GROQ_API_KEY: "q",
      OPENROUTER_API_KEY: "o",
    });
    assert.equal(plan.ok, true);
    if (!plan.ok) return;
    assert.deepEqual(
      plan.providers.map((provider) => provider.id),
      ["gemini", "groq", "openrouter"],
    );
    assert.equal(plan.providers[0].models[0].id, "gemini-3.5-flash-lite");
  });

  it("refuses a paid model override and does not fall through silently", () => {
    const plan = planProviders({
      AI_PROVIDER: "groq",
      GROQ_API_KEY: "q",
      GROQ_MODEL: "llama-3.3-70b-versatile",
      GEMINI_API_KEY: "g",
    });
    assert.equal(plan.ok, false);
    if (plan.ok) return;
    assert.match(plan.error, /not on the free allowlist/);
  });

  it("classifies quota separately from a short rate limit", () => {
    assert.equal(classifyFailure(429, "RESOURCE_EXHAUSTED quota exceeded"), "quota");
    assert.equal(classifyFailure(429, "slow down"), "rate_limit");
    assert.equal(classifyFailure(401, "bad key"), "auth");
  });
});

describe("free provider runtime", () => {
  beforeEach(() => resetAiRuntime());

  it("runs all nine agents on Gemini and records the model", async () => {
    const calls: string[] = [];
    const result = await runFreeAgents(
      { packet: packet(), quant, quantDecision },
      {
        env: { GEMINI_API_KEY: "test-gemini" },
        sleep: async () => undefined,
        fetch: async (url) => {
          calls.push(String(url));
          if (String(url).includes(":generateContent")) {
            return jsonResponse(200, { candidates: [{ content: { parts: [{ text: finding }] } }] });
          }
          return jsonResponse(200, { name: "models/gemini-3.5-flash-lite" });
        },
      },
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.provider, "gemini");
    assert.equal(result.model, "gemini-3.5-flash-lite");
    assert.equal(result.fallbackFrom, null);
    assert.deepEqual(
      result.agents.map((agent) => agent.agent),
      [...AGENT_IDS],
    );
    assert.ok(result.agents.every((agent) => agent.confidence > 0 && agent.explanation.length > 0));
    assert.ok(result.agents.every((agent) => agent.missing.includes("Order book depth was not provided.")));
    assert.ok(calls.some((url) => url.includes("gemini-3.5-flash-lite:generateContent")));
    assert.ok(calls.every((url) => !url.includes("carbon") && !url.includes("api.x.ai") && !url.includes("llama-3.3")));
    const posts = calls.filter((url) => url.includes(":generateContent"));
    assert.equal(posts.length, 9);
  });

  it("falls back to Groq when Gemini's free quota is exhausted", async () => {
    const calls: { url: string; body: string }[] = [];
    const result = await runFreeAgents(
      { packet: packet(), quant, quantDecision },
      {
        env: { GEMINI_API_KEY: "g", GROQ_API_KEY: "q" },
        sleep: async () => undefined,
        fetch: async (url, init) => {
          const href = String(url);
          calls.push({ url: href, body: String(init?.body ?? "") });
          if (href.includes("generativelanguage.googleapis.com") && href.includes(":generateContent")) {
            return jsonResponse(429, { error: { status: "RESOURCE_EXHAUSTED", message: "quota exceeded" } });
          }
          if (href.includes("generativelanguage.googleapis.com")) return jsonResponse(200, { name: "models/gemini-3.5-flash-lite" });
          if (href.endsWith("/models")) return jsonResponse(200, { data: [{ id: "openai/gpt-oss-20b" }] });
          return jsonResponse(200, { choices: [{ message: { content: finding } }] });
        },
      },
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.provider, "groq");
    assert.equal(result.model, "openai/gpt-oss-20b");
    assert.equal(result.fallbackFrom, "gemini");
    assert.match(result.notice ?? "", /No paid model was called/);
    assert.ok(calls.some((call) => call.url.includes("api.groq.com/openai/v1/chat/completions") && call.body.includes("openai/gpt-oss-20b")));
    assert.ok(calls.every((call) => !call.body.includes("llama-3.3-70b-versatile")));
    const status = aiPublicStatus({ GEMINI_API_KEY: "g", GROQ_API_KEY: "q" });
    assert.equal(status.providers.find((provider) => provider.id === "gemini")?.status, "paused");
    assert.ok(status.quotaNotice);
  });

  it("pauses without inventing findings when every free quota is exhausted", async () => {
    const result = await runFreeAgents(
      { packet: packet(), quant, quantDecision },
      {
        env: { GEMINI_API_KEY: "g", GROQ_API_KEY: "q" },
        sleep: async () => undefined,
        fetch: async (url) => {
          const href = String(url);
          if (href.includes(":generateContent") || href.includes("chat/completions")) {
            return jsonResponse(429, { error: { message: "daily quota exceeded" } });
          }
          if (href.endsWith("/models")) {
            return jsonResponse(200, {
              data: [
                { id: "openai/gpt-oss-20b" },
                { id: "openai/gpt-oss-120b" },
                { id: "qwen/qwen3.8-27b" },
              ],
            });
          }
          return jsonResponse(200, { name: "models/gemini-3.5-flash-lite" });
        },
      },
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.paused, true);
    assert.equal(result.agents.length, 0);
    assert.match(result.error, /No paid model was contacted|quota/i);
  });

  it("does not call Groq again after the documented 100 request daily cap", async () => {
    noteRequestsForTest("groq", "openai/gpt-oss-20b", 100);
    noteRequestsForTest("groq", "openai/gpt-oss-120b", 100);
    noteRequestsForTest("groq", "qwen/qwen3.8-27b", 100);
    let called = false;
    const result = await runFreeAgents(
      { packet: packet(), quant, quantDecision },
      {
        env: { GROQ_API_KEY: "q" },
        sleep: async () => undefined,
        fetch: async () => {
          called = true;
          return jsonResponse(200, {});
        },
      },
    );
    assert.equal(called, false);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.paused, true);
    assert.match(result.error, /100 requests\/day/);
  });

  it("caches a successful completion and skips a second model call", async () => {
    let posts = 0;
    const fetchImpl: typeof fetch = async (url) => {
      if (String(url).includes(":generateContent")) {
        posts += 1;
        return jsonResponse(200, { candidates: [{ content: { parts: [{ text: finding }] } }] });
      }
      return jsonResponse(200, { name: "ok" });
    };
    const options = { env: { GEMINI_API_KEY: "g" }, sleep: async () => undefined, fetch: fetchImpl };
    const first = await runFreeAgents({ packet: packet(), quant, quantDecision }, options);
    const after = posts;
    const second = await runFreeAgents({ packet: packet(), quant, quantDecision }, options);
    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    assert.equal(posts, after);
  });

  it("refuses an OpenRouter model whose live price is no longer zero", async () => {
    const bodies: string[] = [];
    const result = await runFreeAgents(
      { packet: packet(), quant, quantDecision },
      {
        env: { OPENROUTER_API_KEY: "o" },
        sleep: async () => undefined,
        fetch: async (url, init) => {
          if (init?.body) bodies.push(String(init.body));
          if (String(url).endsWith("/models")) {
            return jsonResponse(200, {
              data: [
                { id: "google/gemma-4-31b-it:free", pricing: { prompt: "0.4", completion: "0.4" } },
                { id: "google/gemma-4-26b-a4b-it:free", pricing: { prompt: "0", completion: "0" } },
                { id: "z-ai/glm-5.3:free", pricing: { prompt: "0", completion: "0" } },
              ],
            });
          }
          return jsonResponse(200, { choices: [{ message: { content: finding } }] });
        },
      },
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.model, "google/gemma-4-26b-a4b-it:free");
    assert.ok(bodies.every((body) => !body.includes("gemma-4-31b")));
    assert.ok(bodies.some((body) => body.includes("google/gemma-4-26b-a4b-it:free")));
  });

  it("does not invent a finding when the model returns prose", () => {
    assert.equal(parseFinding("SCANNER", "not json", "gemini", "gemini-3.5-flash-lite"), null);
  });
});

describe("model merge", () => {
  it("cannot upgrade a rejection", () => {
    const merged = mergeModelFindings(
      { decision: "REJECTED", confidence: 0.8, reasons: ["Mint authority is enabled."], disagreements: [] },
      [
        {
          agent: "FINAL_DECISION",
          stance: "support",
          confidence: 0.9,
          findings: ["Looks fine."],
          evidence: [],
          missing: [],
          explanation: "Approve it.",
        },
      ],
    );
    assert.equal(merged.decision, "REJECTED");
    assert.match(merged.reasons.join(" "), /cannot upgrade/);
  });
});
