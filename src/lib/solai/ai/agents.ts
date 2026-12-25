import { beginRun, completeText, type RuntimeOptions } from "./client.ts";
import type { AgentFinding, AgentId, DecisionResult, MarketPacket, Stance } from "../types.ts";
import { AGENT_IDS } from "../types.ts";

const PROMPTS: Record<AgentId, string> = {
  SCANNER:
    "You are the token discovery analyst. Judge only whether the discovery record is complete enough to analyse. Do not call the token safe or profitable.",
  DEVELOPER_INTELLIGENCE:
    "You are the developer-wallet analyst. Use only the deployer address, mint counts, migration counts, balance share, and transaction-type note provided. Missing history must stay missing.",
  LIQUIDITY_INTELLIGENCE:
    "You are the liquidity analyst. Discuss liquidity, volume, buy/sell counts, and the gap between them. Do not invent order-book depth.",
  SCAM_DETECTION:
    "You are the scam-pattern analyst. Weigh mint authority, freeze authority, holder concentration, and Rugcheck danger names. Disabled authorities are not a safety certificate.",
  MARKET_PSYCHOLOGY:
    "You are the market-psychology analyst. You have profile links, a short description, an organic-score label, and buy/sell counts. You do not have a social firehose. Say so. Do not invent sentiment.",
  HISTORICAL_COMPARISON:
    "You are the historical-comparison analyst. Similarity to earlier tokens is not a forecast. If the sample is thin, say the comparison is weak.",
  RISK_INTELLIGENCE:
    "You are the adversarial risk analyst. Challenge the other notes. Name the downside. Do not soften a danger flag.",
  PORTFOLIO_INTELLIGENCE:
    "You are the wallet-ticket analyst. The only live order is a two-dollar buy signed in the user's Phantom wallet. Say whether a duplicate buy of this mint would be wrong. Do not claim a swap was sent. Do not invent the Phantom balance.",
  FINAL_DECISION:
    "You are the final decision analyst. Choose APPROVED FOR SIMULATION, WATCHLIST, REJECTED, or INSUFFICIENT DATA. APPROVED FOR SIMULATION means this memecoin is cleared for one two-dollar live buy that Phantom must sign. It is not a paper fill and it is not permission for a larger trade. If evidence is missing or agents disagree, do not approve.",
};

const SCHEMA =
  "Reply with one JSON object only, keys: stance (support|oppose|neutral|insufficient), confidence (0 to 1), findings (string array), evidence (string array), missing (string array), explanation (string). Use only numbers present in the user payload. If a figure is absent, put the field name in missing and do not estimate it.";

export function extractJson(text: string): unknown {
  const stripped = text.replace(/```(?:json)?/gi, "").trim();
  try {
    return JSON.parse(stripped);
  } catch {
    const start = stripped.indexOf("{");
    const end = stripped.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(stripped.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function asStance(value: unknown): Stance {
  if (value === "support" || value === "oppose" || value === "neutral" || value === "insufficient") return value;
  return "insufficient";
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string").slice(0, 8);
}

export function parseFinding(agent: AgentId, text: string, provider: string, model: string): AgentFinding | null {
  const parsed = extractJson(text);
  if (!parsed || typeof parsed !== "object") return null;
  const row = parsed as Record<string, unknown>;
  const confidence = typeof row.confidence === "number" ? Math.max(0, Math.min(1, row.confidence)) : 0.4;
  return {
    agent,
    stance: asStance(row.stance),
    confidence,
    findings: strings(row.findings),
    evidence: [`Model ${provider}/${model}`, ...strings(row.evidence)].slice(0, 8),
    missing: strings(row.missing),
    explanation: typeof row.explanation === "string" ? row.explanation.slice(0, 700) : "No explanation returned.",
  };
}

function failed(agent: AgentId, message: string): AgentFinding {
  return {
    agent,
    stance: "insufficient",
    confidence: 0,
    findings: [],
    evidence: [],
    missing: [message],
    explanation: "This agent did not receive a usable model response. Nothing was invented to fill the gap.",
  };
}

export async function runFreeAgents(
  input: {
    packet: MarketPacket;
    quant: AgentFinding[];
    quantDecision: DecisionResult;
  },
  options?: RuntimeOptions,
): Promise<
  | {
      ok: true;
      agents: AgentFinding[];
      provider: string;
      model: string;
      fallbackFrom: string | null;
      notice: string | null;
      paused: boolean;
    }
  | { ok: false; error: string; paused: boolean; agents: AgentFinding[] }
> {
  const started = beginRun(options);
  if (!started.ok) return { ok: false, error: started.error, paused: false, agents: [] };

  const facts = JSON.stringify({
    packet: input.packet,
    quantitativeFindings: input.quant,
    quantitativeDecision: input.quantDecision,
  }).slice(0, 14_000);

  const agents: AgentFinding[] = [];
  const queue = [...AGENT_IDS];
  let provider = "";
  let model = "";
  let fallbackFrom: string | null = null;
  let notice: string | null = null;
  let paused = false;

  const workers = Array.from({ length: 2 }, async () => {
    while (queue.length) {
      const agent = queue.shift();
      if (!agent) return;
      const system = `${PROMPTS[agent]} ${SCHEMA}`;
      const result = await completeText(started.ctx, system, facts);
      if (!result.ok) {
        paused = paused || result.paused;
        notice = result.error;
        agents.push(failed(agent, result.error));
        continue;
      }
      provider = result.provider;
      model = result.model;
      fallbackFrom = result.fallbackFrom;
      if (result.fallbackFrom) {
        notice = `${result.fallbackFrom} was unavailable. This agent ran on free ${result.provider} model ${result.model}. No paid model was called.`;
      }
      const parsed = parseFinding(agent, result.text, result.provider, result.model);
      agents.push(parsed ?? failed(agent, "The model returned non-JSON. The finding was not invented."));
    }
  });
  await Promise.all(workers);

  const order = new Map(AGENT_IDS.map((id, index) => [id, index]));
  agents.sort((a, b) => (order.get(a.agent) ?? 0) - (order.get(b.agent) ?? 0));
  const real = agents.filter((agent) => agent.confidence > 0 || agent.findings.length > 0);
  if (!real.length) {
    return {
      ok: false,
      error: notice ?? "Every free provider failed. No analysis was fabricated.",
      paused,
      agents: [],
    };
  }
  return {
    ok: true,
    agents,
    provider,
    model,
    fallbackFrom,
    notice,
    paused,
  };
}
