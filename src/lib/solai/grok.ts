import type { AgentFinding, AgentId, DecisionResult, MarketPacket, Stance } from "./types.ts";
import { AGENT_IDS } from "./types.ts";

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
    "You are the paper-portfolio analyst. Talk only about simulated cash, position size, and whether a duplicate simulated buy would be wrong. Never describe this as a real trade.",
  FINAL_DECISION:
    "You are the final decision analyst. Choose APPROVED FOR SIMULATION, WATCHLIST, REJECTED, or INSUFFICIENT DATA. Approval means a one-dollar paper ticket only. If evidence is missing or agents disagree, do not approve.",
};

function extractJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function asStance(value: unknown): Stance {
  if (value === "support" || value === "oppose" || value === "neutral" || value === "insufficient") return value;
  return "insufficient";
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string").slice(0, 8);
}

export async function runGrokAgents(input: {
  packet: MarketPacket;
  quant: AgentFinding[];
  quantDecision: DecisionResult;
}): Promise<{ ok: true; agents: AgentFinding[] } | { ok: false; error: string }> {
  const apiKey = process.env.XAI_API_KEY || process.env.GROK_API_KEY;
  if (!apiKey) return { ok: false, error: "Grok is not configured on the server." };

  const facts = JSON.stringify({
    packet: input.packet,
    quantitativeFindings: input.quant,
    quantitativeDecision: input.quantDecision,
  });

  const agents: AgentFinding[] = [];
  const queue = [...AGENT_IDS];
  const workers = Array.from({ length: 3 }, async () => {
    while (queue.length) {
      const agent = queue.shift();
      if (!agent) return;
      const finding = await oneAgent(apiKey, agent, facts);
      agents.push(finding);
    }
  });
  await Promise.all(workers);
  const order = new Map(AGENT_IDS.map((id, index) => [id, index]));
  agents.sort((a, b) => (order.get(a.agent) ?? 0) - (order.get(b.agent) ?? 0));
  return { ok: true, agents };
}

async function oneAgent(apiKey: string, agent: AgentId, facts: string): Promise<AgentFinding> {
  const system = `${PROMPTS[agent]} Reply with one JSON object only, keys: stance (support|oppose|neutral|insufficient), confidence (0 to 1), findings (string array), evidence (string array), missing (string array), explanation (string). Use only numbers present in the user payload. If a figure is absent, put the field name in missing and do not estimate it.`;
  try {
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "grok-4.5",
        temperature: 0.1,
        max_tokens: 500,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: facts.slice(0, 14_000) },
        ],
      }),
    });
    if (!res.ok) {
      return failed(agent, `Grok HTTP ${res.status}`);
    }
    const body = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = body.choices?.[0]?.message?.content ?? "";
    const parsed = extractJson(text);
    if (!parsed || typeof parsed !== "object") return failed(agent, "Grok returned non-JSON.");
    const row = parsed as Record<string, unknown>;
    const confidence = typeof row.confidence === "number" ? Math.max(0, Math.min(1, row.confidence)) : 0.4;
    return {
      agent,
      stance: asStance(row.stance),
      confidence,
      findings: strings(row.findings),
      evidence: strings(row.evidence),
      missing: strings(row.missing),
      explanation: typeof row.explanation === "string" ? row.explanation.slice(0, 700) : "No explanation returned.",
    };
  } catch (error) {
    return failed(agent, error instanceof Error ? error.message : String(error));
  }
}

function failed(agent: AgentId, message: string): AgentFinding {
  return {
    agent,
    stance: "insufficient",
    confidence: 0,
    findings: [],
    evidence: [],
    missing: [message],
    explanation: "This agent did not receive a usable model response.",
  };
}
