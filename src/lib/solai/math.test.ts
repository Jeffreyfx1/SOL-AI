import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decide, drawdown, exitSignal, nextAutoTrade, planBuy, planSell, featureSimilarity } from "./math.ts";
import type { AgentFinding, MarketPacket, PortfolioContext } from "./types.ts";

function packet(over: Partial<MarketPacket> = {}): MarketPacket {
  return {
    mint: "Mint1111111111111111111111111111111111111",
    symbol: "TEST",
    name: "Test",
    priceUsd: 0.001,
    liquidityUsd: 25_000,
    volume24h: 40_000,
    holders: 400,
    buys24h: 100,
    sells24h: 90,
    marketCap: 50_000,
    topHolderPct: 12,
    devWallet: "Dev111111111111111111111111111111111111",
    devBalancePct: 0.2,
    devMigrations: 1,
    devMints: 2,
    mintAuthorityEnabled: false,
    freezeAuthorityEnabled: false,
    organicScore: 40,
    organicLabel: "medium",
    createdAt: "2026-01-01T00:00:00Z",
    priceChange1h: 5,
    liquidityChange24h: 2,
    hasTwitter: true,
    hasWebsite: false,
    description: "hello",
    rugScoreNormalised: 10,
    rugDangers: [],
    rugWarnings: [],
    pairAddress: null,
    dex: "raydium",
    sources: ["jupiter", "dexscreener"],
    sourceErrors: [],
    devHistoryNote: null,
    ...over,
  };
}

function agents(over: Partial<Record<AgentFinding["agent"], AgentFinding["stance"]>> = {}): AgentFinding[] {
  const ids = [
    "SCANNER",
    "DEVELOPER_INTELLIGENCE",
    "LIQUIDITY_INTELLIGENCE",
    "SCAM_DETECTION",
    "MARKET_PSYCHOLOGY",
    "HISTORICAL_COMPARISON",
    "RISK_INTELLIGENCE",
    "PORTFOLIO_INTELLIGENCE",
  ] as const;
  return ids.map((agent) => ({
    agent,
    stance: over[agent] ?? "support",
    confidence: 0.7,
    findings: ["f"],
    evidence: ["e"],
    missing: [],
    explanation: "x",
  }));
}

const book: PortfolioContext = {
  cashUsd: 1000,
  positionUsd: 1,
  openPositions: 0,
  exposureUsd: 0,
  maxDrawdown: 0,
  alreadyHeld: false,
};

describe("paper math", () => {
  it("buys $1 with fee and slippage and refuses overdrafts", () => {
    const plan = planBuy({
      cashUsd: 10,
      price: 1,
      budgetUsd: 1,
      liquidityUsd: 50_000,
      feeBps: 30,
    });
    assert.ok(plan);
    assert.equal(plan!.costUsd, 1);
    assert.ok(plan!.feeUsd > 0 && plan!.feeUsd < 0.01);
    assert.ok(plan!.effectivePrice > 1);
    assert.ok(plan!.tokens < 1);
    assert.equal(
      planBuy({ cashUsd: 0.4, price: 1, budgetUsd: 1, liquidityUsd: 50_000, feeBps: 30 }),
      null,
    );
  });

  it("sell accounting round-trips a flat market at a loss after costs", () => {
    const buy = planBuy({
      cashUsd: 10,
      price: 2,
      budgetUsd: 1,
      liquidityUsd: 80_000,
      feeBps: 30,
    })!;
    const sell = planSell({
      tokens: buy.tokens,
      price: 2,
      costUsd: buy.costUsd,
      liquidityUsd: 80_000,
      feeBps: 30,
    })!;
    assert.ok(sell.pnlUsd < 0, "fees and slippage must not show a profit on a flat price");
    assert.ok(Math.abs(sell.proceedsUsd + sell.feeUsd - buy.tokens * sell.effectivePrice) < 1e-9);
  });

  it("exits on take-profit, stop, and liquidity drop", () => {
    assert.equal(exitSignal({ pnlUsd: 0.5, costUsd: 1, entryLiquidity: 10, liquidityNow: 10 }), "TAKE_PROFIT");
    assert.equal(exitSignal({ pnlUsd: -0.3, costUsd: 1, entryLiquidity: 10, liquidityNow: 10 }), "STOP_LOSS");
    assert.equal(exitSignal({ pnlUsd: 0, costUsd: 1, entryLiquidity: 10, liquidityNow: 4 }), "LIQUIDITY_DROP");
    assert.equal(exitSignal({ pnlUsd: 0.1, costUsd: 1, entryLiquidity: 10, liquidityNow: 9 }), null);
  });

  it("buys one approval and sells that holding when the decision flips", () => {
    const mint = "So11111111111111111111111111111111111111112";
    const buy = nextAutoTrade({
      tokens: [{ mint, symbol: "MEME", decision: "APPROVED FOR SIMULATION", price: 1, liquidity: 1000 }],
      holdings: [],
      buys: [],
    });
    assert.equal(buy?.side, "BUY");
    const hold = nextAutoTrade({
      tokens: [{ mint, symbol: "MEME", decision: "APPROVED FOR SIMULATION", price: 1.1, liquidity: 1000 }],
      holdings: [{ mint, amount: 2, raw: "2000000" }],
      buys: [{ mint, costUsd: 2 }],
    });
    assert.equal(hold, null);
    const sell = nextAutoTrade({
      tokens: [{ mint, symbol: "MEME", decision: "REJECTED", price: 1.1, liquidity: 1000 }],
      holdings: [{ mint, amount: 2, raw: "2000000" }],
      buys: [{ mint, costUsd: 2 }],
    });
    assert.equal(sell?.side, "SELL");
    assert.equal(sell?.sellRaw, "2000000");
  });

  it("computes drawdown from the peak", () => {
    assert.equal(drawdown(100, 80), 0.2);
    assert.equal(drawdown(100, 120), 0);
  });
});

describe("decisions", () => {
  it("rejects mint authority and rug dangers", () => {
    const minted = decide(agents(), packet({ mintAuthorityEnabled: true }), book);
    assert.equal(minted.decision, "REJECTED");
    const rugged = decide(agents(), packet({ rugDangers: ["Creator history of rugged tokens"] }), book);
    assert.equal(rugged.decision, "REJECTED");
  });

  it("does not approve thin liquidity or missing price", () => {
    assert.equal(decide(agents(), packet({ liquidityUsd: 1000 }), book).decision, "WATCHLIST");
    assert.equal(decide(agents(), packet({ priceUsd: null }), book).decision, "INSUFFICIENT DATA");
  });

  it("blocks approval when risk opposes", () => {
    const result = decide(agents({ RISK_INTELLIGENCE: "oppose" }), packet(), book);
    assert.equal(result.decision, "WATCHLIST");
    assert.ok(result.disagreements.length > 0);
  });

  it("approves only when gates pass and cash is available", () => {
    const ok = decide(agents(), packet(), book);
    assert.equal(ok.decision, "APPROVED FOR SIMULATION");
    assert.ok(ok.confidence <= 0.82);
    const broke = decide(agents(), packet(), { ...book, cashUsd: 0.2 });
    assert.equal(broke.decision, "WATCHLIST");
  });
});

describe("similarity", () => {
  it("scores close feature vectors higher than distant ones", () => {
    const a = {
      mint: "a",
      symbol: "A",
      logLiq: 4,
      logVol: 4,
      holders: 200,
      topPct: 10,
      chg1h: 5,
      laterReturn: null,
    };
    const close = { ...a, mint: "b", symbol: "B" };
    const far = { ...a, mint: "c", symbol: "C", logLiq: 1, holders: 4000, topPct: 80, chg1h: -80 };
    const near = featureSimilarity(a, close);
    const distant = featureSimilarity(a, far);
    assert.ok(near != null && distant != null);
    assert.ok(near! > distant!);
  });
});
