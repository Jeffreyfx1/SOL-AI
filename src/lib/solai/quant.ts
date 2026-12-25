import { historyFromFeatures, packetFeatures, type Feature } from "./math.ts";
import type {
  AgentFinding,
  AgentId,
  HistoryContext,
  MarketPacket,
  PortfolioContext,
  Stance,
} from "./types.ts";

function finding(
  agent: AgentId,
  stance: Stance,
  confidence: number,
  findings: string[],
  evidence: string[],
  missing: string[],
  explanation: string,
): AgentFinding {
  return {
    agent,
    stance,
    confidence: Math.max(0, Math.min(1, confidence)),
    findings,
    evidence,
    missing,
    explanation,
  };
}

function ageMinutes(createdAt: string | null): number | null {
  if (!createdAt) return null;
  const t = Date.parse(createdAt);
  if (Number.isNaN(t)) return null;
  return (Date.now() - t) / 60_000;
}

export function runQuantAgents(
  packet: MarketPacket,
  historyRows: Feature[],
  portfolio: PortfolioContext,
): { agents: AgentFinding[]; history: HistoryContext } {
  const history = historyFromFeatures(packetFeatures(packet, null), historyRows);
  const age = ageMinutes(packet.createdAt);
  const agents: AgentFinding[] = [];

  const scannerMissing = [
    ...packet.sourceErrors.map((e) => `Provider error: ${e}`),
    ...(packet.createdAt ? [] : ["Creation time was not returned."]),
  ];
  agents.push(
    finding(
      "SCANNER",
      packet.priceUsd != null && packet.sources.length ? "support" : "insufficient",
      packet.sources.length >= 2 ? 0.8 : 0.45,
      [
        `Seen via ${packet.sources.join(", ") || "no provider"}.`,
        packet.symbol ? `${packet.symbol} (${packet.name || "unnamed"}).` : "Symbol not resolved yet.",
        age != null ? `Jupiter creation timestamp is about ${Math.max(0, Math.round(age))} minutes ago.` : "Age unknown.",
      ],
      packet.sources.map((s) => `source:${s}`),
      scannerMissing,
      "Scanner only reports where the mint was found and which fields arrived. It does not score safety.",
    ),
  );

  const devMissing = [
    ...(packet.devWallet ? [] : ["Developer wallet was not identified."]),
    ...(packet.devHistoryNote ? [] : ["No indexed transaction history for the developer wallet."]),
  ];
  let devStance: Stance = "insufficient";
  if (packet.devWallet && packet.devMigrations != null) {
    devStance = packet.devMigrations >= 8 ? "oppose" : packet.devMigrations >= 3 ? "neutral" : "support";
  } else if (packet.devWallet) devStance = "neutral";
  agents.push(
    finding(
      "DEVELOPER_INTELLIGENCE",
      devStance,
      packet.devMigrations == null ? 0.35 : 0.72,
      [
        packet.devWallet ? `Deployer wallet ${packet.devWallet}.` : "Deployer wallet not on the Jupiter token record.",
        packet.devMigrations != null
          ? `Jupiter audit reports ${packet.devMigrations} migrations and ${packet.devMints ?? "an unknown number of"} prior mints.`
          : "Migration count unavailable.",
        packet.devBalancePct != null
          ? `Deployer still holds about ${packet.devBalancePct.toFixed(2)}% of supply.`
          : "Deployer balance share unavailable.",
      ],
      [
        packet.devHistoryNote ?? "Wallet history limited to Jupiter audit fields.",
      ],
      devMissing,
      devStance === "oppose"
        ? "Repeated migrations are a historical behaviour flag, not proof this mint will fail."
        : "A short public deployer history is not evidence the token is safe.",
    ),
  );

  let liqStance: Stance = "insufficient";
  if (packet.liquidityUsd != null) {
    const wash =
      packet.volume24h != null && packet.liquidityUsd > 0 && packet.volume24h > packet.liquidityUsd * 25;
    liqStance = packet.liquidityUsd < 5_000 || wash ? "oppose" : packet.liquidityUsd < 20_000 ? "neutral" : "support";
  }
  agents.push(
    finding(
      "LIQUIDITY_INTELLIGENCE",
      liqStance,
      packet.liquidityUsd == null ? 0.3 : 0.75,
      [
        packet.liquidityUsd != null
          ? `Quoted liquidity about $${packet.liquidityUsd.toFixed(0)} on ${packet.dex ?? "an unnamed venue"}.`
          : "No liquidity figure.",
        packet.volume24h != null ? `24h volume about $${packet.volume24h.toFixed(0)}.` : "24h volume missing.",
        packet.buys24h != null
          ? `Reported buys ${packet.buys24h}, sells ${packet.sells24h ?? "n/a"}.`
          : "Buy/sell counts missing.",
      ],
      [
        packet.pairAddress ? `pair ${packet.pairAddress}` : "No pair address.",
        packet.liquidityChange24h != null ? `Liquidity change 24h ${packet.liquidityChange24h.toFixed(1)}%.` : "Liquidity change not provided.",
      ],
      packet.liquidityUsd == null ? ["Liquidity"] : [],
      "Thin or volume-heavy books move the simulated fill. Slippage is modelled from the liquidity band, not from a live order book.",
    ),
  );

  const scamFlags = [
    ...(packet.mintAuthorityEnabled ? ["Mint authority enabled"] : []),
    ...(packet.freezeAuthorityEnabled ? ["Freeze authority enabled"] : []),
    ...packet.rugDangers,
    ...(packet.topHolderPct != null && packet.topHolderPct >= 40
      ? [`Top holders control ${packet.topHolderPct.toFixed(1)}%`]
      : []),
  ];
  let scamStance: Stance = "insufficient";
  if (packet.mintAuthorityEnabled == null && packet.freezeAuthorityEnabled == null && !packet.rugDangers.length) {
    scamStance = "insufficient";
  } else if (scamFlags.length) scamStance = "oppose";
  else if (packet.rugWarnings.length || (packet.topHolderPct != null && packet.topHolderPct >= 25)) scamStance = "neutral";
  else scamStance = "support";
  agents.push(
    finding(
      "SCAM_DETECTION",
      scamStance,
      scamStance === "insufficient" ? 0.3 : 0.78,
      scamFlags.length ? scamFlags : ["No danger-level flag in the fetched Rugcheck summary or authority fields."],
      [
        packet.mintAuthorityEnabled == null
          ? "Mint authority unknown."
          : `Mint authority ${packet.mintAuthorityEnabled ? "enabled" : "disabled"}.`,
        packet.freezeAuthorityEnabled == null
          ? "Freeze authority unknown."
          : `Freeze authority ${packet.freezeAuthorityEnabled ? "enabled" : "disabled"}.`,
        packet.rugScoreNormalised != null
          ? `Rugcheck normalised score ${packet.rugScoreNormalised}.`
          : "Rugcheck summary unavailable.",
      ],
      [
        ...(packet.rugScoreNormalised == null ? ["Rugcheck summary"] : []),
        ...(packet.topHolderPct == null ? ["Top-holder percentage"] : []),
      ],
      "Disabled authorities reduce one class of risk. They do not make a meme coin safe or fairly priced.",
    ),
  );

  const buySell =
    packet.buys24h != null && packet.sells24h != null && packet.sells24h + packet.buys24h > 0
      ? packet.buys24h / (packet.buys24h + packet.sells24h)
      : null;
  agents.push(
    finding(
      "MARKET_PSYCHOLOGY",
      "neutral",
      0.34,
      [
        packet.hasTwitter ? "A Twitter/X link is attached on the token profile." : "No Twitter/X link on the profile.",
        packet.hasWebsite ? "A website link is attached." : "No website link on the profile.",
        packet.organicLabel
          ? `Jupiter organic score ${packet.organicScore ?? "n/a"} (${packet.organicLabel}).`
          : "Jupiter organic score unavailable.",
        buySell != null ? `Buy share of counted trades is ${(buySell * 100).toFixed(0)}%.` : "Trade imbalance unavailable.",
      ],
      [packet.description ? `Profile text: ${packet.description.slice(0, 180)}` : "No profile description."],
      [
        "No X firehose, Telegram, or Discord feed is connected.",
        "GMGN has no documented API in this deployment, so its social rankings are not used.",
      ],
      "Psychology is limited to profile metadata and swap counts. That is not measured crowd sentiment, and it is not treated as a reason to buy.",
    ),
  );

  agents.push(
    finding(
      "HISTORICAL_COMPARISON",
      history.sampleSize >= 8 && history.similar.length ? "neutral" : "insufficient",
      history.sampleSize >= 8 ? 0.55 : 0.25,
      history.similar.length
        ? history.similar.map((s) => {
            const ret =
              s.laterReturn == null ? "no later price yet" : `later move ${(s.laterReturn * 100).toFixed(1)}%`;
            return `${s.symbol} similarity ${(s.score * 100).toFixed(0)}% (${ret}).`;
          })
        : ["Not enough stored snapshots to compare."],
      [`Stored comparison sample: ${history.sampleSize} other tokens.`],
      history.sampleSize < 8 ? ["Need more of our own stored snapshots before similarity is informative."] : [],
      "Similarity to earlier meme coins is descriptive. It is not a forecast and it is never used as proof of outcome.",
    ),
  );

  const riskMissing = packet.sourceErrors.length ? packet.sourceErrors : [];
  const young = age != null && age < 30;
  const riskOppose = scamStance === "oppose" || liqStance === "oppose" || devStance === "oppose";
  agents.push(
    finding(
      "RISK_INTELLIGENCE",
      riskOppose ? "oppose" : packet.priceUsd == null ? "insufficient" : "neutral",
      0.7,
      [
        young
          ? "Token is under 30 minutes old on the Jupiter timestamp. Early prints are noisy, so this is a caution, not an automatic reject."
          : "Age is outside the ultra-fresh band, or the creation time is unknown.",
        disagreementsOf(agents),
        "Downside case: liquidity can leave, a concentrated holder can sell, or the quoted price never fills at the displayed size.",
      ],
      ["Risk reads the other quantitative agents and the raw packet. It does not invent a second price."],
      riskMissing,
      "Risk can block a live approval. It does not send a swap.",
    ),
  );

  let portStance: Stance = "support";
  if (portfolio.alreadyHeld) portStance = "neutral";
  if (portfolio.cashUsd < portfolio.positionUsd) portStance = "oppose";
  agents.push(
    finding(
      "PORTFOLIO_INTELLIGENCE",
      portStance,
      0.9,
      [
        `Live ticket $${portfolio.positionUsd.toFixed(2)} from the connected Phantom wallet.`,
        `Server book cash $${portfolio.cashUsd.toFixed(2)} is not the Phantom balance. Open marks ${portfolio.openPositions}.`,
        `Marked exposure about $${portfolio.exposureUsd.toFixed(2)}. Max drawdown ${(portfolio.maxDrawdown * 100).toFixed(1)}%.`,
        portfolio.alreadyHeld ? "This mint is already marked open, so a second buy is blocked." : "No open mark on this mint.",
      ],
      ["The live buy is signed in Phantom. This agent does not hold a seed phrase and does not send the transaction."],
      [],
      "Approval only clears a wallet-signed ticket. It does not move funds by itself.",
    ),
  );

  return { agents, history };
}

function disagreementsOf(agents: AgentFinding[]): string {
  const oppose = agents.filter((a) => a.stance === "oppose").map((a) => a.agent);
  const support = agents.filter((a) => a.stance === "support").map((a) => a.agent);
  if (oppose.length && support.length) {
    return `Disagreement: ${oppose.join(", ")} oppose while ${support.join(", ")} support.`;
  }
  if (oppose.length) return `Opposing agents: ${oppose.join(", ")}.`;
  return "No quantitative oppose-versus-support split yet.";
}
