import type {
  AgentFinding,
  DecisionResult,
  HistoryContext,
  MarketPacket,
  PortfolioContext,
  SimilarToken,
} from "./types.ts";

export function slippageBps(liquidityUsd: number | null): number {
  if (liquidityUsd == null) return 300;
  if (liquidityUsd < 5_000) return 250;
  if (liquidityUsd < 20_000) return 120;
  if (liquidityUsd < 100_000) return 60;
  return 35;
}

export type BuyPlan = {
  tokens: number;
  feeUsd: number;
  effectivePrice: number;
  slippageBps: number;
  costUsd: number;
};

export function planBuy(args: {
  cashUsd: number;
  price: number;
  budgetUsd: number;
  liquidityUsd: number | null;
  feeBps: number;
}): BuyPlan | null {
  if (!(args.price > 0) || !(args.budgetUsd > 0)) return null;
  if (args.cashUsd + 1e-9 < args.budgetUsd) return null;
  const feeRate = args.feeBps / 10_000;
  const slip = slippageBps(args.liquidityUsd) / 10_000;
  const feeUsd = args.budgetUsd * feeRate;
  const net = args.budgetUsd - feeUsd;
  const effectivePrice = args.price * (1 + slip);
  if (!(effectivePrice > 0) || !(net > 0)) return null;
  return {
    tokens: net / effectivePrice,
    feeUsd,
    effectivePrice,
    slippageBps: Math.round(slip * 10_000),
    costUsd: args.budgetUsd,
  };
}

export type SellPlan = {
  proceedsUsd: number;
  feeUsd: number;
  pnlUsd: number;
  effectivePrice: number;
  slippageBps: number;
};

export function planSell(args: {
  tokens: number;
  price: number;
  costUsd: number;
  liquidityUsd: number | null;
  feeBps: number;
}): SellPlan | null {
  if (!(args.tokens > 0) || !(args.price > 0)) return null;
  const feeRate = args.feeBps / 10_000;
  const slip = slippageBps(args.liquidityUsd) / 10_000;
  const effectivePrice = args.price * (1 - slip);
  const gross = args.tokens * effectivePrice;
  const feeUsd = gross * feeRate;
  const proceedsUsd = gross - feeUsd;
  return {
    proceedsUsd,
    feeUsd,
    pnlUsd: proceedsUsd - args.costUsd,
    effectivePrice,
    slippageBps: Math.round(slip * 10_000),
  };
}

export type ExitSignal = "TAKE_PROFIT" | "STOP_LOSS" | "LIQUIDITY_DROP" | null;

export function exitSignal(args: {
  pnlUsd: number;
  costUsd: number;
  entryLiquidity: number | null;
  liquidityNow: number | null;
}): ExitSignal {
  if (!(args.costUsd > 0)) return null;
  const ret = args.pnlUsd / args.costUsd;
  if (ret >= 0.4) return "TAKE_PROFIT";
  if (ret <= -0.25) return "STOP_LOSS";
  if (
    args.entryLiquidity != null &&
    args.entryLiquidity > 0 &&
    args.liquidityNow != null &&
    args.liquidityNow < args.entryLiquidity * 0.5
  ) {
    return "LIQUIDITY_DROP";
  }
  return null;
}

export type AutoTrade = {
  side: "BUY" | "SELL";
  mint: string;
  symbol: string;
  price: number | null;
  sellRaw?: string;
  reason: string;
};

/** One open position. Sell a rejection or an exit before opening a new approval. */
export function nextAutoTrade(input: {
  tokens: { mint: string; symbol: string; decision: string | null; price: number | null; liquidity: number | null }[];
  holdings: { mint: string; amount: number; raw: string }[];
  buys: { mint: string; costUsd: number }[];
}): AutoTrade | null {
  const held = new Map(input.holdings.filter((row) => row.amount > 0 && /^\d+$/.test(row.raw)).map((row) => [row.mint, row]));
  for (const buy of input.buys) {
    const holding = held.get(buy.mint);
    if (!holding || !(buy.costUsd > 0)) continue;
    const token = input.tokens.find((row) => row.mint === buy.mint);
    const price = token?.price ?? null;
    const value = price != null ? price * holding.amount : null;
    const signal =
      value != null
        ? exitSignal({
            pnlUsd: value - buy.costUsd,
            costUsd: buy.costUsd,
            entryLiquidity: null,
            liquidityNow: token?.liquidity ?? null,
          })
        : null;
    if (signal || token?.decision === "REJECTED") {
      return {
        side: "SELL",
        mint: buy.mint,
        symbol: token?.symbol || "Token",
        price,
        sellRaw: holding.raw,
        reason: signal ?? "REJECTED",
      };
    }
  }
  if (input.buys.some((buy) => held.has(buy.mint))) return null;
  const next = input.tokens.find(
    (token) =>
      (token.decision === "APPROVED FOR SIMULATION" || token.decision === "APPROVED") && !held.has(token.mint),
  );
  if (!next) return null;
  return { side: "BUY", mint: next.mint, symbol: next.symbol || "Token", price: next.price, reason: "APPROVED" };
}

export function drawdown(peak: number, equity: number): number {
  if (!(peak > 0)) return 0;
  return Math.max(0, (peak - equity) / peak);
}

export type Feature = {
  mint: string;
  symbol: string;
  logLiq: number | null;
  logVol: number | null;
  holders: number | null;
  topPct: number | null;
  chg1h: number | null;
  laterReturn: number | null;
};

function dims(f: Feature): (number | null)[] {
  return [
    f.logLiq == null ? null : f.logLiq / 14,
    f.logVol == null ? null : f.logVol / 14,
    f.holders == null ? null : Math.min(f.holders, 5000) / 5000,
    f.topPct == null ? null : f.topPct / 100,
    f.chg1h == null ? null : Math.max(-2, Math.min(2, f.chg1h / 100)),
  ];
}

/** Similarity in [0,1] using only dimensions both tokens actually have. */
export function featureSimilarity(a: Feature, b: Feature): number | null {
  const da = dims(a);
  const db = dims(b);
  let n = 0;
  let acc = 0;
  for (let i = 0; i < da.length; i += 1) {
    const x = da[i];
    const y = db[i];
    if (x == null || y == null) continue;
    n += 1;
    acc += Math.abs(x - y);
  }
  if (n < 3) return null;
  const mean = acc / n;
  return Math.max(0, Math.min(1, 1 - mean));
}

export function rankSimilar(target: Feature, history: Feature[], limit = 3): SimilarToken[] {
  const scored: SimilarToken[] = [];
  for (const row of history) {
    if (row.mint === target.mint) continue;
    const score = featureSimilarity(target, row);
    if (score == null) continue;
    scored.push({
      mint: row.mint,
      symbol: row.symbol || row.mint.slice(0, 4),
      score,
      laterReturn: row.laterReturn,
    });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

export function decide(
  agents: AgentFinding[],
  packet: MarketPacket,
  portfolio: PortfolioContext,
): DecisionResult {
  const reasons: string[] = [];
  const disagreements: string[] = [];
  const by = new Map(agents.map((a) => [a.agent, a]));

  for (const a of agents) {
    for (const b of agents) {
      if (a.agent >= b.agent) continue;
      if (
        (a.stance === "support" && b.stance === "oppose") ||
        (a.stance === "oppose" && b.stance === "support")
      ) {
        disagreements.push(`${a.agent} ${a.stance} vs ${b.agent} ${b.stance}`);
      }
    }
  }

  const confs = agents.map((a) => a.confidence);
  let confidence = confs.length
    ? confs.reduce((s, n) => s + n, 0) / confs.length
    : 0.2;
  if (disagreements.length) confidence -= 0.12;
  confidence = clamp01(confidence);

  const hardReject =
    packet.mintAuthorityEnabled === true ||
    packet.freezeAuthorityEnabled === true ||
    packet.rugDangers.length > 0 ||
    (packet.topHolderPct != null && packet.topHolderPct >= 50) ||
    (packet.devMigrations != null &&
      packet.devMigrations >= 20 &&
      (packet.devBalancePct ?? 0) > 2);

  if (packet.priceUsd == null) {
    reasons.push("No verified price from Jupiter or DexScreener.");
    return { decision: "INSUFFICIENT DATA", confidence: clamp01(confidence), reasons, disagreements };
  }
  if (packet.liquidityUsd == null && packet.volume24h == null) {
    reasons.push("Neither liquidity nor 24h volume was returned by a provider.");
    return { decision: "INSUFFICIENT DATA", confidence: clamp01(confidence), reasons, disagreements };
  }

  if (hardReject) {
    if (packet.mintAuthorityEnabled) reasons.push("Mint authority is still enabled.");
    if (packet.freezeAuthorityEnabled) reasons.push("Freeze authority is still enabled.");
    if (packet.rugDangers.length) reasons.push(`Rugcheck danger: ${packet.rugDangers.join("; ")}`);
    if (packet.topHolderPct != null && packet.topHolderPct >= 50) {
      reasons.push(`Top-holder concentration is ${packet.topHolderPct.toFixed(1)}%.`);
    }
    if (
      packet.devMigrations != null &&
      packet.devMigrations >= 20 &&
      (packet.devBalancePct ?? 0) > 2
    ) {
      reasons.push(
        `Developer wallet shows ${packet.devMigrations} migrations and still holds ${packet.devBalancePct?.toFixed(2)}%.`,
      );
    }
    return { decision: "REJECTED", confidence: clamp01(Math.max(confidence, 0.7)), reasons, disagreements };
  }

  const scam = by.get("SCAM_DETECTION");
  const risk = by.get("RISK_INTELLIGENCE");
  const challenged =
    (scam?.stance === "oppose" && scam.confidence >= 0.55) ||
    (risk?.stance === "oppose" && risk.confidence >= 0.55);

  if (packet.liquidityUsd == null) {
    reasons.push("Price exists but liquidity was not provided. Not approved.");
    return { decision: "WATCHLIST", confidence, reasons, disagreements };
  }
  if (packet.liquidityUsd < 5_000) {
    reasons.push(`Liquidity $${packet.liquidityUsd.toFixed(0)} is below the $5,000 simulation floor.`);
    return { decision: "WATCHLIST", confidence, reasons, disagreements };
  }
  if (challenged) {
    reasons.push("Scam or risk agent opposed this token. Approval is blocked when those agents disagree.");
    return { decision: "WATCHLIST", confidence, reasons, disagreements };
  }
  if (portfolio.alreadyHeld) {
    reasons.push("This mint is already open. A second live buy is blocked.");
    return { decision: "WATCHLIST", confidence, reasons, disagreements };
  }
  if (portfolio.cashUsd < portfolio.positionUsd) {
    reasons.push("The configured ticket is larger than recorded cash. Not cleared.");
    return { decision: "WATCHLIST", confidence, reasons, disagreements };
  }
  if (packet.mintAuthorityEnabled == null || packet.freezeAuthorityEnabled == null) {
    reasons.push("Mint or freeze authority was not confirmed on-chain or by Jupiter audit.");
    return { decision: "INSUFFICIENT DATA", confidence, reasons, disagreements };
  }

  reasons.push("Price, liquidity, and authority checks passed, and no hard risk flag fired.");
  reasons.push(
    `Cleared for a $${portfolio.positionUsd.toFixed(2)} live buy. Phantom must sign it. The server cannot send it alone, and this is not a profit prediction.`,
  );
  if ((by.get("HISTORICAL_COMPARISON")?.stance ?? "insufficient") === "insufficient") {
    reasons.push("Historical sample is still thin, so similarity was not used as evidence.");
  }
  return {
    decision: "APPROVED FOR SIMULATION",
    confidence: clamp01(Math.min(confidence, 0.82)),
    reasons,
    disagreements,
  };
}

export function mergeModelFindings(
  quant: DecisionResult,
  modelAgents: AgentFinding[],
): DecisionResult {
  const disagreements = [...quant.disagreements];
  const reasons = [...quant.reasons];
  const opposing = modelAgents.filter((agent) => agent.stance === "oppose" && agent.confidence >= 0.6);
  for (const agent of opposing) {
    disagreements.push(`Model ${agent.agent} opposed (${agent.explanation.slice(0, 180)})`);
  }
  if (quant.decision === "APPROVED FOR SIMULATION" && opposing.length) {
    reasons.push("Downgraded from approval because a model agent opposed with confidence ≥ 0.6.");
    return {
      decision: "WATCHLIST",
      confidence: Math.min(quant.confidence, 0.6),
      reasons,
      disagreements,
    };
  }
  if (quant.decision === "REJECTED" || quant.decision === "INSUFFICIENT DATA") {
    reasons.push("The model cannot upgrade a rejection or an insufficient-data result.");
  }
  const final = modelAgents.find((agent) => agent.agent === "FINAL_DECISION");
  if (final) reasons.push(`Model final note: ${final.explanation.slice(0, 280)}`);
  return { ...quant, reasons, disagreements };
}

export function packetFeatures(
  packet: MarketPacket,
  laterReturn: number | null,
): Feature {
  return {
    mint: packet.mint,
    symbol: packet.symbol,
    logLiq: packet.liquidityUsd != null && packet.liquidityUsd > 0 ? Math.log10(packet.liquidityUsd) : null,
    logVol: packet.volume24h != null && packet.volume24h > 0 ? Math.log10(packet.volume24h) : null,
    holders: packet.holders,
    topPct: packet.topHolderPct,
    chg1h: packet.priceChange1h,
    laterReturn,
  };
}

export function historyFromFeatures(target: Feature, rows: Feature[]): HistoryContext {
  const similar = rankSimilar(target, rows);
  return { sampleSize: rows.filter((r) => r.mint !== target.mint).length, similar };
}
