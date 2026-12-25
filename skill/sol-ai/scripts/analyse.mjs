/**
 * Portable, read-only SOL-AI review.
 * No network, no wallet, no database. Missing numbers stay missing.
 */

const AGENT_IDS = [
  "SCANNER",
  "DEVELOPER_INTELLIGENCE",
  "LIQUIDITY_INTELLIGENCE",
  "SCAM_DETECTION",
  "MARKET_PSYCHOLOGY",
  "HISTORICAL_COMPARISON",
  "RISK_INTELLIGENCE",
  "PORTFOLIO_INTELLIGENCE",
  "FINAL_DECISION",
];

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function num(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function bool(value) {
  return typeof value === "boolean" ? value : null;
}

function strings(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === "string" && item.trim()).slice(0, 12);
}

function clamp01(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function agentDecision(stance) {
  if (stance === "oppose") return "REJECTED";
  if (stance === "support") return "SUPPORT";
  if (stance === "neutral") return "WATCHLIST";
  return "INSUFFICIENT DATA";
}

function finding(agent, stance, confidence, findings, evidence, missing, explanation) {
  return {
    agent,
    stance,
    decision: agentDecision(stance),
    confidence: clamp01(confidence),
    findings,
    evidence,
    missing,
    explanation,
  };
}

export function normalizePacket(raw) {
  const row = raw && typeof raw === "object" ? raw : {};
  const notes = [];
  const mint = typeof row.mint === "string" ? row.mint.trim() : "";
  if (!MINT.test(mint)) notes.push("mint is not a Solana address");
  const packet = {
    mint,
    symbol: typeof row.symbol === "string" ? row.symbol.slice(0, 32) : "",
    name: typeof row.name === "string" ? row.name.slice(0, 80) : "",
    priceUsd: num(row.priceUsd),
    liquidityUsd: num(row.liquidityUsd),
    volume24h: num(row.volume24h),
    holders: num(row.holders) != null ? Math.round(num(row.holders)) : null,
    buys24h: num(row.buys24h) != null ? Math.round(num(row.buys24h)) : null,
    sells24h: num(row.sells24h) != null ? Math.round(num(row.sells24h)) : null,
    marketCap: num(row.marketCap),
    topHolderPct: num(row.topHolderPct),
    devWallet: typeof row.devWallet === "string" && MINT.test(row.devWallet) ? row.devWallet : null,
    devBalancePct: num(row.devBalancePct),
    devMigrations: num(row.devMigrations) != null ? Math.round(num(row.devMigrations)) : null,
    devMints: num(row.devMints) != null ? Math.round(num(row.devMints)) : null,
    mintAuthorityEnabled: bool(row.mintAuthorityEnabled),
    freezeAuthorityEnabled: bool(row.freezeAuthorityEnabled),
    organicScore: num(row.organicScore),
    organicLabel: typeof row.organicLabel === "string" ? row.organicLabel.slice(0, 40) : null,
    createdAt: typeof row.createdAt === "string" ? row.createdAt : null,
    priceChange1h: num(row.priceChange1h),
    liquidityChange24h: num(row.liquidityChange24h),
    hasTwitter: row.hasTwitter === true,
    hasWebsite: row.hasWebsite === true,
    description: typeof row.description === "string" ? row.description.slice(0, 280) : null,
    rugScoreNormalised: num(row.rugScoreNormalised),
    rugDangers: strings(row.rugDangers),
    rugWarnings: strings(row.rugWarnings),
    pairAddress: typeof row.pairAddress === "string" ? row.pairAddress.slice(0, 64) : null,
    dex: typeof row.dex === "string" ? row.dex.slice(0, 32) : null,
    sources: strings(row.sources),
    sourceErrors: [...notes, ...strings(row.sourceErrors)],
    devHistoryNote: typeof row.devHistoryNote === "string" ? row.devHistoryNote.slice(0, 240) : null,
  };
  return packet;
}

export function normalizePortfolio(raw) {
  if (!raw || typeof raw !== "object") return null;
  const cashUsd = num(raw.cashUsd);
  const positionUsd = num(raw.positionUsd);
  if (cashUsd == null || positionUsd == null) return null;
  return {
    cashUsd,
    positionUsd,
    openPositions: num(raw.openPositions) != null ? Math.round(num(raw.openPositions)) : 0,
    exposureUsd: num(raw.exposureUsd) ?? 0,
    maxDrawdown: num(raw.maxDrawdown) ?? 0,
    alreadyHeld: raw.alreadyHeld === true,
  };
}

function ageMinutes(createdAt) {
  if (!createdAt) return null;
  const t = Date.parse(createdAt);
  if (Number.isNaN(t)) return null;
  return (Date.now() - t) / 60_000;
}

function featuresOf(packet, laterReturn = null) {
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

function similarity(a, b) {
  const dims = (f) => [
    f.logLiq == null ? null : f.logLiq / 14,
    f.logVol == null ? null : f.logVol / 14,
    f.holders == null ? null : Math.min(f.holders, 5000) / 5000,
    f.topPct == null ? null : f.topPct / 100,
    f.chg1h == null ? null : Math.max(-2, Math.min(2, f.chg1h / 100)),
  ];
  const da = dims(a);
  const db = dims(b);
  let n = 0;
  let acc = 0;
  for (let i = 0; i < da.length; i += 1) {
    if (da[i] == null || db[i] == null) continue;
    n += 1;
    acc += Math.abs(da[i] - db[i]);
  }
  if (n < 3) return null;
  return clamp01(1 - acc / n);
}

function historyFrom(packet, rows) {
  const list = Array.isArray(rows) ? rows : [];
  const target = featuresOf(packet);
  const scored = [];
  for (const row of list) {
    if (!row || row.mint === packet.mint) continue;
    const score = similarity(target, row);
    if (score == null) continue;
    scored.push({
      mint: String(row.mint ?? ""),
      symbol: typeof row.symbol === "string" && row.symbol ? row.symbol : String(row.mint ?? "").slice(0, 4),
      score,
      laterReturn: num(row.laterReturn),
    });
  }
  scored.sort((a, b) => b.score - a.score);
  return {
    sampleSize: list.filter((row) => row && row.mint !== packet.mint).length,
    similar: scored.slice(0, 3),
  };
}

function disagreementsOf(agents) {
  const oppose = agents.filter((a) => a.stance === "oppose").map((a) => a.agent);
  const support = agents.filter((a) => a.stance === "support").map((a) => a.agent);
  if (oppose.length && support.length) return `Disagreement: ${oppose.join(", ")} oppose while ${support.join(", ")} support.`;
  if (oppose.length) return `Opposing agents: ${oppose.join(", ")}.`;
  return "No quantitative oppose-versus-support split yet.";
}

function specialistAgents(packet, history, portfolio) {
  const age = ageMinutes(packet.createdAt);
  const agents = [];

  agents.push(
    finding(
      "SCANNER",
      packet.priceUsd != null && packet.sources.length ? "support" : "insufficient",
      packet.sources.length >= 2 ? 0.8 : 0.45,
      [
        `Seen via ${packet.sources.join(", ") || "no provider"}.`,
        packet.symbol ? `${packet.symbol} (${packet.name || "unnamed"}).` : "Symbol not resolved yet.",
        age != null ? `Creation timestamp is about ${Math.max(0, Math.round(age))} minutes ago.` : "Age unknown.",
      ],
      packet.sources.map((source) => `source:${source}`),
      [
        ...packet.sourceErrors.map((error) => `Provider error: ${error}`),
        ...(packet.createdAt ? [] : ["Creation time was not returned."]),
      ],
      "Scanner only reports where the mint was found and which fields arrived. It does not score safety.",
    ),
  );

  let devStance = "insufficient";
  if (packet.devWallet && packet.devMigrations != null) {
    devStance = packet.devMigrations >= 8 ? "oppose" : packet.devMigrations >= 3 ? "neutral" : "support";
  } else if (packet.devWallet) devStance = "neutral";
  agents.push(
    finding(
      "DEVELOPER_INTELLIGENCE",
      devStance,
      packet.devMigrations == null ? 0.35 : 0.72,
      [
        packet.devWallet ? `Deployer wallet ${packet.devWallet}.` : "Deployer wallet was not in the supplied record.",
        packet.devMigrations != null
          ? `Supplied audit reports ${packet.devMigrations} migrations and ${packet.devMints ?? "an unknown number of"} prior mints.`
          : "Migration count unavailable.",
        packet.devBalancePct != null
          ? `Deployer still holds about ${packet.devBalancePct.toFixed(2)}% of supply.`
          : "Deployer balance share unavailable.",
      ],
      [packet.devHistoryNote ?? "Wallet history was not supplied."],
      [
        ...(packet.devWallet ? [] : ["Developer wallet was not identified."]),
        ...(packet.devHistoryNote ? [] : ["No indexed transaction history for the developer wallet."]),
      ],
      devStance === "oppose"
        ? "Repeated migrations are a historical behaviour flag, not proof this mint will fail."
        : "A short public deployer history is not evidence the token is safe.",
    ),
  );

  let liqStance = "insufficient";
  if (packet.liquidityUsd != null) {
    const wash = packet.volume24h != null && packet.liquidityUsd > 0 && packet.volume24h > packet.liquidityUsd * 25;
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
        packet.buys24h != null ? `Reported buys ${packet.buys24h}, sells ${packet.sells24h ?? "n/a"}.` : "Buy/sell counts missing.",
      ],
      [
        packet.pairAddress ? `pair ${packet.pairAddress}` : "No pair address.",
        packet.liquidityChange24h != null ? `Liquidity change 24h ${packet.liquidityChange24h.toFixed(1)}%.` : "Liquidity change not provided.",
      ],
      packet.liquidityUsd == null ? ["Liquidity"] : [],
      "Thin or volume-heavy books are a risk flag. This is not a live order book.",
    ),
  );

  const scamFlags = [
    ...(packet.mintAuthorityEnabled ? ["Mint authority enabled"] : []),
    ...(packet.freezeAuthorityEnabled ? ["Freeze authority enabled"] : []),
    ...packet.rugDangers,
    ...(packet.topHolderPct != null && packet.topHolderPct >= 40 ? [`Top holders control ${packet.topHolderPct.toFixed(1)}%`] : []),
  ];
  let scamStance = "insufficient";
  if (packet.mintAuthorityEnabled == null && packet.freezeAuthorityEnabled == null && !packet.rugDangers.length) scamStance = "insufficient";
  else if (scamFlags.length) scamStance = "oppose";
  else if (packet.rugWarnings.length || (packet.topHolderPct != null && packet.topHolderPct >= 25)) scamStance = "neutral";
  else scamStance = "support";
  agents.push(
    finding(
      "SCAM_DETECTION",
      scamStance,
      scamStance === "insufficient" ? 0.3 : 0.78,
      scamFlags.length ? scamFlags : ["No danger-level flag in the supplied Rugcheck summary or authority fields."],
      [
        packet.mintAuthorityEnabled == null ? "Mint authority unknown." : `Mint authority ${packet.mintAuthorityEnabled ? "enabled" : "disabled"}.`,
        packet.freezeAuthorityEnabled == null ? "Freeze authority unknown." : `Freeze authority ${packet.freezeAuthorityEnabled ? "enabled" : "disabled"}.`,
        packet.rugScoreNormalised != null ? `Rugcheck normalised score ${packet.rugScoreNormalised}.` : "Rugcheck summary unavailable.",
      ],
      [
        ...(packet.rugScoreNormalised == null ? ["Rugcheck summary"] : []),
        ...(packet.topHolderPct == null ? ["Top-holder percentage"] : []),
      ],
      "Disabled authorities reduce one class of risk. They do not make a token safe or fairly priced.",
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
        packet.organicLabel ? `Organic score ${packet.organicScore ?? "n/a"} (${packet.organicLabel}).` : "Organic score unavailable.",
        buySell != null ? `Buy share of counted trades is ${(buySell * 100).toFixed(0)}%.` : "Trade imbalance unavailable.",
      ],
      [packet.description ? `Profile text: ${packet.description.slice(0, 180)}` : "No profile description."],
      ["No X firehose, Telegram, or Discord feed is connected.", "Social rankings from undocumented APIs are not used."],
      "Psychology is limited to profile metadata and swap counts. That is not measured crowd sentiment.",
    ),
  );

  agents.push(
    finding(
      "HISTORICAL_COMPARISON",
      history.sampleSize >= 8 && history.similar.length ? "neutral" : "insufficient",
      history.sampleSize >= 8 ? 0.55 : 0.25,
      history.similar.length
        ? history.similar.map((item) => {
            const ret = item.laterReturn == null ? "no later price yet" : `later move ${(item.laterReturn * 100).toFixed(1)}%`;
            return `${item.symbol} similarity ${(item.score * 100).toFixed(0)}% (${ret}).`;
          })
        : ["Not enough stored snapshots to compare."],
      [`Stored comparison sample: ${history.sampleSize} other tokens.`],
      history.sampleSize < 8 ? ["Need more stored snapshots before similarity is informative."] : [],
      "Similarity to earlier tokens is descriptive. It is not a forecast.",
    ),
  );

  const riskOppose = scamStance === "oppose" || liqStance === "oppose" || devStance === "oppose";
  agents.push(
    finding(
      "RISK_INTELLIGENCE",
      riskOppose ? "oppose" : packet.priceUsd == null ? "insufficient" : "neutral",
      0.7,
      [
        age != null && age < 30
          ? "Token is under 30 minutes old on the supplied timestamp. Early prints are noisy. This is a caution, not an automatic reject."
          : "Age is outside the ultra-fresh band, or the creation time is unknown.",
        disagreementsOf(agents),
        "Downside case: liquidity can leave, a concentrated holder can sell, or the quoted price never fills at the displayed size.",
      ],
      ["Risk reads the other quantitative agents and the raw packet. It does not invent a second price."],
      packet.sourceErrors,
      "Risk can block a favourable reading. It does not recommend a purchase.",
    ),
  );

  if (!portfolio) {
    agents.push(
      finding(
        "PORTFOLIO_INTELLIGENCE",
        "insufficient",
        0,
        ["No paper-ledger figures were supplied."],
        ["This skill does not read a private dashboard or a wallet."],
        ["Simulated cash", "Position size"],
        "Without a stated paper book, portfolio fit cannot be judged and a simulation approval is refused.",
      ),
    );
  } else {
    let portStance = "support";
    if (portfolio.alreadyHeld) portStance = "neutral";
    if (portfolio.cashUsd < portfolio.positionUsd) portStance = "oppose";
    agents.push(
      finding(
        "PORTFOLIO_INTELLIGENCE",
        portStance,
        0.9,
        [
          `Supplied paper cash $${portfolio.cashUsd.toFixed(2)}.`,
          `Configured position $${portfolio.positionUsd.toFixed(2)}. Open positions ${portfolio.openPositions}.`,
          `Open exposure about $${portfolio.exposureUsd.toFixed(2)}. Max drawdown ${(portfolio.maxDrawdown * 100).toFixed(1)}%.`,
          portfolio.alreadyHeld ? "This mint is already marked as held in the supplied book." : "The supplied book does not mark this mint as held.",
        ],
        ["Figures come from the caller's supplied paper ledger, not from a wallet."],
        [],
        "Portfolio size is hypothetical. It is not a wallet balance and it is not permission to trade.",
      ),
    );
  }

  return agents;
}

export function decide(agents, packet, portfolio) {
  const reasons = [];
  const disagreements = [];
  const by = new Map(agents.map((agent) => [agent.agent, agent]));
  for (const a of agents) {
    for (const b of agents) {
      if (a.agent >= b.agent) continue;
      if ((a.stance === "support" && b.stance === "oppose") || (a.stance === "oppose" && b.stance === "support")) {
        disagreements.push(`${a.agent} ${a.stance} vs ${b.agent} ${b.stance}`);
      }
    }
  }
  const confs = agents.map((agent) => agent.confidence);
  let confidence = confs.length ? confs.reduce((sum, n) => sum + n, 0) / confs.length : 0.2;
  if (disagreements.length) confidence -= 0.12;
  confidence = clamp01(confidence);

  const hardReject =
    packet.mintAuthorityEnabled === true ||
    packet.freezeAuthorityEnabled === true ||
    packet.rugDangers.length > 0 ||
    (packet.topHolderPct != null && packet.topHolderPct >= 50) ||
    (packet.devMigrations != null && packet.devMigrations >= 20 && (packet.devBalancePct ?? 0) > 2);

  const finish = (decision, extra = 0) => ({
    decision,
    confidence: clamp01(Math.max(confidence, extra)),
    reasons,
    disagreements,
  });

  if (!MINT.test(packet.mint) || packet.priceUsd == null) {
    reasons.push(packet.priceUsd == null ? "No verified price was supplied." : "The mint is not a Solana address.");
    return finish("INSUFFICIENT DATA");
  }
  if (packet.liquidityUsd == null && packet.volume24h == null) {
    reasons.push("Neither liquidity nor 24h volume was supplied.");
    return finish("INSUFFICIENT DATA");
  }
  if (hardReject) {
    if (packet.mintAuthorityEnabled) reasons.push("Mint authority is still enabled.");
    if (packet.freezeAuthorityEnabled) reasons.push("Freeze authority is still enabled.");
    if (packet.rugDangers.length) reasons.push(`Rugcheck danger: ${packet.rugDangers.join("; ")}`);
    if (packet.topHolderPct != null && packet.topHolderPct >= 50) reasons.push(`Top-holder concentration is ${packet.topHolderPct.toFixed(1)}%.`);
    if (packet.devMigrations != null && packet.devMigrations >= 20 && (packet.devBalancePct ?? 0) > 2) {
      reasons.push(`Developer wallet shows ${packet.devMigrations} migrations and still holds ${packet.devBalancePct?.toFixed(2)}%.`);
    }
    return finish("REJECTED", 0.7);
  }

  const scam = by.get("SCAM_DETECTION");
  const risk = by.get("RISK_INTELLIGENCE");
  const challenged = (scam?.stance === "oppose" && scam.confidence >= 0.55) || (risk?.stance === "oppose" && risk.confidence >= 0.55);
  if (packet.liquidityUsd == null) {
    reasons.push("Price exists but liquidity was not provided. Not approved.");
    return finish("WATCHLIST");
  }
  if (packet.liquidityUsd < 5_000) {
    reasons.push(`Liquidity $${packet.liquidityUsd.toFixed(0)} is below the $5,000 review floor.`);
    return finish("WATCHLIST");
  }
  if (challenged) {
    reasons.push("Scam or risk agent opposed this token. A favourable reading is blocked.");
    return finish("WATCHLIST");
  }
  if (!portfolio) {
    reasons.push("No paper-ledger figures were supplied, so this review stops short of a simulation approval.");
    return finish("INSUFFICIENT DATA");
  }
  if (portfolio.alreadyHeld) {
    reasons.push("The supplied book already holds this mint. Duplicate entry is blocked.");
    return finish("WATCHLIST");
  }
  if (portfolio.cashUsd < portfolio.positionUsd) {
    reasons.push("Supplied paper cash is below the configured position size.");
    return finish("WATCHLIST");
  }
  if (packet.mintAuthorityEnabled == null || packet.freezeAuthorityEnabled == null) {
    reasons.push("Mint or freeze authority was not confirmed.");
    return finish("INSUFFICIENT DATA");
  }
  reasons.push("Price, liquidity, and authority checks passed on the supplied packet, and no hard risk flag fired.");
  reasons.push("This is a simulated-review label only. It is not a prediction of profit and it is not an instruction to trade.");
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

function finalAgent(result) {
  const stance =
    result.decision === "APPROVED FOR SIMULATION"
      ? "support"
      : result.decision === "REJECTED"
        ? "oppose"
        : result.decision === "WATCHLIST"
          ? "neutral"
          : "insufficient";
  return {
    agent: "FINAL_DECISION",
    stance,
    decision: result.decision,
    confidence: result.confidence,
    findings: result.reasons,
    evidence: result.disagreements.length ? result.disagreements : ["No oppose-versus-support split was recorded."],
    missing: result.decision === "INSUFFICIENT DATA" ? result.reasons : [],
    explanation:
      result.decision === "APPROVED FOR SIMULATION"
        ? "The supplied packet passed the paper checks. This label does not authorise a swap."
        : "The final label follows the quantitative rules. A missing field was not filled in, and a rejection was not upgraded.",
  };
}

export function analyse(input) {
  const packet = normalizePacket(input?.packet ?? input);
  const portfolio = normalizePortfolio(input?.portfolio);
  const history = historyFrom(packet, input?.history);
  const agents = specialistAgents(packet, history, portfolio);
  const result = decide(agents, packet, portfolio);
  agents.push(finalAgent(result));
  return {
    ok: MINT.test(packet.mint),
    mode: "read-only",
    trading: "disabled",
    packet,
    history,
    portfolio,
    agents,
    decision: result.decision,
    confidence: result.confidence,
    reasons: result.reasons,
    disagreements: result.disagreements,
  };
}

export function looksLikeSecret(value) {
  const phrase = (text) => {
    const words = String(text).trim().split(/\s+/).filter(Boolean);
    return (words.length === 12 || words.length === 24) && words.every((word) => /^[a-z]+$/i.test(word));
  };
  if (typeof value === "string") return phrase(value);
  if (Array.isArray(value)) return value.some((item) => looksLikeSecret(item));
  if (value && typeof value === "object") return Object.values(value).some((item) => looksLikeSecret(item));
  return false;
}

function readInput(argv) {
  if (argv.includes("--stdin")) return null;
  const file = argv.find((arg) => !arg.startsWith("-") && arg.endsWith(".json"));
  return file ?? null;
}

if (process.argv[1] && import.meta.url === (await import("node:url")).pathToFileURL(process.argv[1]).href) {
  const { readFileSync } = await import("node:fs");
  const file = readInput(process.argv.slice(2));
  const raw = file ? readFileSync(file, "utf8") : readFileSync(0, "utf8");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    process.stderr.write("Input is not JSON. No analysis was performed.\n");
    process.exit(2);
  }
  if (looksLikeSecret(parsed)) {
    process.stderr.write("Refusing a seed-like phrase. No analysis was performed.\n");
    process.exit(2);
  }
  process.stdout.write(`${JSON.stringify(analyse(parsed), null, 2)}\n`);
}
