import { liveSnapshot, publish, setLive } from "./bus.ts";
import { aiPublicStatus, exportAiLedger, hydrateAiLedger } from "./ai/client.ts";
import { runFreeAgents } from "./ai/agents.ts";
import { decide, mergeModelFindings, packetFeatures, planSell, type Feature } from "./math.ts";
import { buildPacket, credentialState, discoverMints, readWallet, sendRawTransaction, type DiscoveredMint } from "./providers.ts";
import { runQuantAgents } from "./quant.ts";
import { ensureMonitor as armMonitor, stopMonitor } from "./loop.ts";
import {
  account,
  claimJob,
  computeEquity,
  dbSource,
  enqueueEnrich,
  ensureBook,
  finishJob,
  latestSnapshotAgeMinutes,
  logActivity,
  notify,
  openPositions,
  parseJson,
  recordWallet,
  recoverJobs,
  saveAgents,
  saveDecision,
  saveDev,
  saveSettings,
  saveSnapshot,
  sql,
  trimHistory,
  upsertToken,
  json,
} from "./store.ts";
import { buildJupiterSwap, solPriceUsd } from "./jupiter.ts";
import { isPublicKey, lamportsForUsd, liveSlippageBps, SOL_MINT } from "./swap-math.ts";
import type { MarketPacket, Settings } from "./types.ts";

type Gate = { chain: Promise<void> };

function gate(): Gate {
  const g = globalThis as typeof globalThis & { __solaiGate?: Gate };
  g.__solaiGate ??= { chain: Promise.resolve() };
  return g.__solaiGate;
}

function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const g = gate();
  const run = g.chain.then(fn, fn);
  g.chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function ensureMonitor(): void {
  armMonitor(() => {
    void exclusive(() => cycle()).catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      setLive({ busy: false, activeAgents: [], lastError: message });
      publish({ type: "error", message });
    });
  });
}

export { stopMonitor };

async function cycle(): Promise<void> {
  const db = await sql();
  const settings = await ensureBook(db);
  const g = globalThis as typeof globalThis & { __solaiLastCycle?: number };
  if (g.__solaiLastCycle && Date.now() - g.__solaiLastCycle < settings.monitorSeconds * 1000) return;
  g.__solaiLastCycle = Date.now();
  setLive({ busy: true, activeAgents: ["SCANNER"], lastError: null });
  publish({ type: "cycle", message: "Discovery cycle started." });
  try {
    await recoverJobs(db);
    const discovered = await discoverMints();
    for (const error of discovered.errors) {
      await logActivity(db, "warn", "provider", error);
    }
    let queued = 0;
    for (const mint of discovered.mints) {
      await upsertToken(db, { mint: mint.mint, source: mint.source });
      const age = await latestSnapshotAgeMinutes(db, mint.mint);
      if (age == null || age > 20) {
        await enqueueEnrich(db, mint.mint);
        queued += 1;
      }
    }
    await logActivity(
      db,
      "info",
      "discovery",
      `DexScreener feed returned ${discovered.mints.length} Solana profiles. Queued ${queued} for enrichment.`,
    );
    publish({
      type: "discovery",
      message: `${discovered.mints.length} Solana profiles on the DexScreener feed.`,
    });

    const seeds = new Map(discovered.mints.map((mint) => [mint.mint, mint]));
    for (let n = 0; n < 3; n += 1) {
      const job = await claimJob(db);
      if (!job) break;
      try {
        await enrich(db, job.mint, seeds.get(job.mint), settings, "quantitative");
        await finishJob(db, job.id);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await finishJob(db, job.id, message);
        await logActivity(db, "error", "enrich", message, job.mint);
      }
    }

    const marked = await computeEquity(db, settings.feeBps, true);
    await trimHistory(db);
    setLive({
      busy: false,
      activeAgents: [],
      lastCycleAt: new Date().toISOString(),
      lastError: null,
    });
    publish({
      type: "cycle",
      message: `Cycle finished. Wallet trades are signed in the browser. Ledger equity $${marked.equity.toFixed(2)}.`,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    setLive({ busy: false, activeAgents: [], lastError: message });
    try {
      await logActivity(db, "error", "cycle", message);
    } catch {
      /* db itself failed */
    }
    publish({ type: "error", message });
  }
}

async function enrich(
  db: Awaited<ReturnType<typeof sql>>,
  mint: string,
  seed: DiscoveredMint | undefined,
  settings: Settings,
  signal: string,
): Promise<{ packet: MarketPacket; decision: string }> {
  setLive({ busy: true, activeAgents: ["SCANNER", "LIQUIDITY_INTELLIGENCE", "SCAM_DETECTION"] });
  publish({ type: "analysis", message: `Collecting market data for ${mint.slice(0, 4)}…${mint.slice(-4)}.`, mint });
  const packet = await buildPacket(mint, seed);
  await upsertToken(db, {
    mint,
    source: packet.sources[0] ?? "dexscreener",
    symbol: packet.symbol,
    name: packet.name,
    devWallet: packet.devWallet,
    pair: packet.pairAddress,
    dex: packet.dex,
  });
  await saveSnapshot(db, packet);
  await saveDev(db, packet.devWallet, mint, {
    devMigrations: packet.devMigrations,
    devMints: packet.devMints,
    devBalancePct: packet.devBalancePct,
    note: packet.devHistoryNote,
    sources: packet.sources,
  });

  const history = await historyFeatures(db, mint);
  const book = await account(db);
  const positions = await openPositions(db);
  let exposure = 0;
  for (const position of positions) exposure += Number(position.cost_usd);
  const portfolio = {
    cashUsd: book.cash,
    positionUsd: settings.positionUsd,
    openPositions: positions.length,
    exposureUsd: exposure,
    maxDrawdown: book.maxDd,
    alreadyHeld: positions.some((position) => position.mint === mint),
  };
  setLive({
    activeAgents: [
      "DEVELOPER_INTELLIGENCE",
      "SCAM_DETECTION",
      "HISTORICAL_COMPARISON",
      "RISK_INTELLIGENCE",
      "PORTFOLIO_INTELLIGENCE",
      "FINAL_DECISION",
    ],
  });
  const quant = runQuantAgents(packet, history, portfolio);
  const decision = decide(quant.agents, packet, portfolio);
  await saveAgents(db, mint, "quantitative", [
    ...quant.agents,
    {
      agent: "FINAL_DECISION",
      stance:
        decision.decision === "APPROVED FOR SIMULATION"
          ? "support"
          : decision.decision === "REJECTED"
            ? "oppose"
            : decision.decision === "INSUFFICIENT DATA"
              ? "insufficient"
              : "neutral",
      confidence: decision.confidence,
      findings: decision.reasons,
      evidence: packet.sources,
      missing: packet.sourceErrors,
      explanation: decision.reasons.join(" "),
    },
  ]);
  await saveDecision(db, mint, signal, decision);
  await logActivity(db, "info", "decision", `${packet.symbol || mint.slice(0, 4)} → ${decision.decision}`, mint);
  await notify(db, decision.decision, `${packet.symbol || mint} ${decision.reasons[0] ?? ""}`.slice(0, 240));
  publish({ type: "decision", message: `${packet.symbol || "Token"} classified ${decision.decision}.`, mint });
  setLive({ activeAgents: [] });
  return { packet, decision: decision.decision };
}

async function historyFeatures(db: Awaited<ReturnType<typeof sql>>, except: string): Promise<Feature[]> {
  const rows = await db.query<{
    mint: string;
    symbol: string;
    price_usd: number | null;
    liquidity_usd: number | null;
    volume_24h: number | null;
    holders: number | null;
    top_holder_pct: number | null;
    chg1h: number | null;
    later_price: number | null;
  }>(
    `select t.symbol, s.mint, s.price_usd, s.liquidity_usd, s.volume_24h, s.holders, s.top_holder_pct,
            nullif(s.payload->>'priceChange1h', '')::double precision as chg1h,
            later.price_usd as later_price
     from (
       select distinct on (mint) mint, price_usd, liquidity_usd, volume_24h, holders, top_holder_pct, payload, captured_at
       from token_snapshots
       where mint <> $1
       order by mint, captured_at asc
     ) s
     join tokens t on t.mint = s.mint
     left join lateral (
       select price_usd from token_snapshots n
       where n.mint = s.mint
         and n.captured_at >= s.captured_at + interval '10 minutes'
         and n.price_usd is not null
       order by n.captured_at asc
       limit 1
     ) later on true
     limit 24`,
    [except],
  );
  const features: Feature[] = [];
  for (const row of rows) {
    const px0 = row.price_usd == null ? null : Number(row.price_usd);
    const px1 = row.later_price == null ? null : Number(row.later_price);
    const ret = px0 && px1 ? (px1 - px0) / px0 : null;
    features.push(
      packetFeatures(
        {
          mint: row.mint,
          symbol: row.symbol ?? "",
          name: "",
          priceUsd: px0,
          liquidityUsd: row.liquidity_usd == null ? null : Number(row.liquidity_usd),
          volume24h: row.volume_24h == null ? null : Number(row.volume_24h),
          holders: row.holders == null ? null : Number(row.holders),
          buys24h: null,
          sells24h: null,
          marketCap: null,
          topHolderPct: row.top_holder_pct == null ? null : Number(row.top_holder_pct),
          devWallet: null,
          devBalancePct: null,
          devMigrations: null,
          devMints: null,
          mintAuthorityEnabled: null,
          freezeAuthorityEnabled: null,
          organicScore: null,
          organicLabel: null,
          createdAt: null,
          priceChange1h: row.chg1h == null ? null : Number(row.chg1h),
          liquidityChange24h: null,
          hasTwitter: false,
          hasWebsite: false,
          description: null,
          rugScoreNormalised: null,
          rugDangers: [],
          rugWarnings: [],
          pairAddress: null,
          dex: null,
          sources: [],
          sourceErrors: [],
          devHistoryNote: null,
        },
        ret,
      ),
    );
  }
  return features;
}

function strings(value: unknown): string[] {
  const parsed = parseJson<unknown>(value, []);
  return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
}

function armOperator(): void {
  const g = globalThis as typeof globalThis & { __solaiOperator?: Promise<void> };
  g.__solaiOperator ??= import("./operator.server.ts")
    .then((mod) => mod.ensureOperatorAccount())
    .catch((err: unknown) => {
      g.__solaiOperator = undefined;
      const message = err instanceof Error ? err.message : "operator account failed";
      console.error(`[solai] ${message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgres://redacted")}`);
    });
}

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return typeof value === "string" ? value : "";
}

export async function getDashboard() {
  ensureMonitor();
  armOperator();
  const db = await sql();
  await loadAiLedger(db);
  const settings = await ensureBook(db);
  const marked = await computeEquity(db, settings.feeBps, false);
  const tokens = await db.query<{
    mint: string;
    symbol: string;
    name: string;
    dev_wallet: string | null;
    source: string;
    dex: string | null;
    first_seen_at: string;
    updated_at: string;
    last_decision: string | null;
    last_confidence: number | null;
    price_usd: number | null;
    liquidity_usd: number | null;
    volume_24h: number | null;
    holders: number | null;
    top_holder_pct: number | null;
  }>(
    `select t.mint, t.symbol, t.name, t.dev_wallet, t.source, t.dex, t.first_seen_at, t.updated_at,
            t.last_decision, t.last_confidence,
            s.price_usd, s.liquidity_usd, s.volume_24h, s.holders, s.top_holder_pct
     from tokens t
     left join lateral (
       select price_usd, liquidity_usd, volume_24h, holders, top_holder_pct
       from token_snapshots where mint = t.mint order by captured_at desc limit 1
     ) s on true
     order by t.updated_at desc
     limit 40`,
  );
  const reports = await db.query<{
    mint: string;
    agent: string;
    source: string;
    stance: string;
    confidence: number;
    explanation: string;
    created_at: string;
  }>(
    `select mint, agent, source, stance, confidence, explanation, created_at
     from agent_reports order by created_at desc limit 180`,
  );
  const trades = await db.query<{
    id: number;
    mint: string;
    symbol: string;
    side: string;
    amount_usd: number;
    price: number;
    effective_price: number;
    fee_usd: number;
    slippage_bps: number;
    tokens: number;
    pnl_usd: number | null;
    reason: string | null;
    signal: string;
    simulated: boolean;
    created_at: string;
  }>(
    `select id, mint, symbol, side, amount_usd, price, effective_price, fee_usd, slippage_bps, tokens, pnl_usd, reason, signal, simulated, created_at
     from paper_trades order by created_at desc limit 40`,
  );
  const positions = await openPositions(db);
  const activities = await db.query<{
    id: number;
    level: string;
    kind: string;
    message: string;
    mint: string | null;
    created_at: string;
  }>(`select id, level, kind, message, mint, created_at from activities order by created_at desc limit 40`);
  const notifications = await db.query<{
    id: number;
    title: string;
    body: string;
    read: boolean;
    created_at: string;
  }>(`select id, title, body, read, created_at from notifications order by created_at desc limit 20`);
  const equity = await db.query<{ equity: number; captured_at: string }>(
    `select equity, captured_at from equity_points order by captured_at desc limit 80`,
  );
  const sells = await db.query<{ pnl_usd: number | null }>(
    `select pnl_usd from paper_trades where side = 'SELL'`,
  );
  const tradeCountRows = await db.query<{ n: number }>(`select count(*)::int as n from paper_trades`);
  const wins = sells.filter((row) => Number(row.pnl_usd) > 0).length;
  const losses = sells.filter((row) => Number(row.pnl_usd) < 0).length;
  const realised = sells.reduce((sum, row) => sum + Number(row.pnl_usd ?? 0), 0);
  const book = await account(db);
  const positionViews = [];
  for (const position of positions) {
    const snap = await db.query<{ price_usd: number | null; liquidity_usd: number | null }>(
      `select price_usd, liquidity_usd from token_snapshots where mint = $1 order by captured_at desc limit 1`,
      [position.mint],
    );
    const price = snap[0]?.price_usd != null ? Number(snap[0].price_usd) : null;
    const liq = snap[0]?.liquidity_usd != null ? Number(snap[0].liquidity_usd) : null;
    const markedPos =
      price == null
        ? null
        : planSell({
            tokens: Number(position.tokens),
            price,
            costUsd: Number(position.cost_usd),
            liquidityUsd: liq,
            feeBps: settings.feeBps,
          });
    positionViews.push({
      mint: position.mint,
      symbol: position.symbol,
      tokens: Number(position.tokens),
      costUsd: Number(position.cost_usd),
      entryPrice: Number(position.entry_price),
      price,
      unrealizedUsd: markedPos?.pnlUsd ?? null,
      openedAt: position.opened_at,
      simulated: true as const,
    });
  }

  const backtest = await loadBacktest(db);
  const agentBoard = latestAgents(reports);
  return {
    generatedAt: new Date().toISOString(),
    database: dbSource,
    persistenceNote:
      dbSource === "neon"
        ? "Neon Postgres is connected. Rows survive restarts."
        : "Preview is using embedded Postgres in this server process. A deployed database keeps rows across restarts.",
    credentials: [
      ...credentialState(),
      ...aiPublicStatus().providers.map((provider) => ({
        id: provider.id,
        label: provider.label,
        configured: provider.configured,
        note:
          provider.status === "unconfigured"
            ? provider.note
            : `${provider.status}. ${provider.note} Today: ${provider.requestsToday} request${provider.requestsToday === 1 ? "" : "s"}${provider.dailyCap ? ` of ${provider.dailyCap}` : ""}, ${provider.cachedToday} served from cache.`,
      })),
    ],
    ai: aiPublicStatus(),
    live: liveSnapshot(),
    settings,
    portfolio: {
      startingCapital: 1000,
      cashUsd: book.cash,
      equityUsd: marked.equity,
      exposureUsd: marked.exposure,
      realisedUsd: realised,
      unrealizedUsd: marked.equity - 1000 - realised,
      totalPnlUsd: marked.equity - 1000,
      maxDrawdown: marked.maxDd,
      wins,
      losses,
      openCount: positions.length,
      tradeCount: Number(tradeCountRows[0]?.n ?? 0),
      simulated: true as const,
    },
    tokens: tokens.map((row) => ({
      ...row,
      price_usd: row.price_usd == null ? null : Number(row.price_usd),
      liquidity_usd: row.liquidity_usd == null ? null : Number(row.liquidity_usd),
      volume_24h: row.volume_24h == null ? null : Number(row.volume_24h),
      holders: row.holders == null ? null : Number(row.holders),
      top_holder_pct: row.top_holder_pct == null ? null : Number(row.top_holder_pct),
      last_confidence: row.last_confidence == null ? null : Number(row.last_confidence),
    })),
    agents: agentBoard,
    trades,
    positions: positionViews,
    activities,
    notifications,
    equity: equity
      .map((point) => ({ t: point.captured_at, equity: Number(point.equity) }))
      .reverse(),
    backtest,
    queue: await db.query<{ status: string; n: number }>(
      `select status, count(*)::int as n from jobs group by status`,
    ),
  };
}

function latestAgents(
  reports: { agent: string; source: string; stance: string; confidence: number; explanation: string; created_at: string; mint: string }[],
): {
  agent: string;
  stance: string;
  confidence: number;
  explanation: string;
  at: string | null;
  mint: string | null;
  source: string | null;
}[] {
  const ids = [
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
  return ids.map((agent) => {
    const row = reports.find((item) => item.agent === agent);
    return {
      agent,
      stance: row?.stance ?? "idle",
      confidence: row ? Number(row.confidence) : 0,
      explanation: row?.explanation ?? "No report yet. The monitor has not finished a pass.",
      at: row?.created_at ?? null,
      mint: row?.mint ?? null,
      source: row?.source ?? null,
    };
  });
}

async function loadBacktest(db: Awaited<ReturnType<typeof sql>>) {
  const rows = await db.query<{
    decision: string;
    created_at: string;
    mint: string;
    px0: number | null;
    px1: number | null;
  }>(
    `select d.decision, d.created_at, d.mint,
       (select price_usd from token_snapshots s where s.mint = d.mint and s.captured_at <= d.created_at and s.price_usd is not null order by s.captured_at desc limit 1) as px0,
       (select price_usd from token_snapshots s where s.mint = d.mint and s.captured_at >= d.created_at + interval '10 minutes' and s.price_usd is not null order by s.captured_at asc limit 1) as px1
     from decisions d
     order by d.created_at desc
     limit 200`,
  );
  const buckets = new Map<string, { n: number; withOutcome: number; avg: number }>();
  for (const row of rows) {
    const bucket = buckets.get(row.decision) ?? { n: 0, withOutcome: 0, avg: 0 };
    bucket.n += 1;
    if (row.px0 != null && row.px1 != null && Number(row.px0) > 0) {
      const ret = (Number(row.px1) - Number(row.px0)) / Number(row.px0);
      bucket.avg += ret;
      bucket.withOutcome += 1;
    }
    buckets.set(row.decision, bucket);
  }
  return {
    sample: rows.length,
    note: "Outcomes use a later stored price at least 10 minutes after the decision. Similarity and hit-rate are not forecasts.",
    byDecision: [...buckets.entries()].map(([decision, bucket]) => ({
      decision,
      decisions: bucket.n,
      scored: bucket.withOutcome,
      averageReturn: bucket.withOutcome ? bucket.avg / bucket.withOutcome : null,
    })),
  };
}

export async function scanNow() {
  const g = globalThis as typeof globalThis & { __solaiLastCycle?: number };
  g.__solaiLastCycle = 0;
  await exclusive(() => cycle());
  return getDashboard();
}

export async function updateSettings(patch: Partial<Settings>) {
  return exclusive(async () => {
    const db = await sql();
    const settings = await saveSettings(db, patch);
    await logActivity(db, "info", "settings", "Operator settings updated.");
    return settings;
  });
}

export async function markNotificationsRead() {
  const db = await sql();
  await db.query(`update notifications set read = true where read = false`);
  return { ok: true as const };
}

export async function tokenDetail(mint: string) {
  ensureMonitor();
  const db = await sql();
  const token = await db.query<{
    mint: string;
    symbol: string;
    name: string;
    dev_wallet: string | null;
    source: string;
    pair_address: string | null;
    dex: string | null;
    last_decision: string | null;
    last_confidence: number | null;
  }>(
    `select mint, symbol, name, dev_wallet, source, pair_address, dex, last_decision, last_confidence
     from tokens where mint = $1`,
    [mint],
  );
  const row = token[0];
  if (!row) return { found: false as const };
  const snapshots = await db.query(
    `select captured_at, price_usd, liquidity_usd, volume_24h, holders, top_holder_pct
     from token_snapshots where mint = $1 order by captured_at desc limit 24`,
    [mint],
  );
  const latestPayload = await db.query<{ payload: unknown }>(
    `select payload from token_snapshots where mint = $1 order by captured_at desc limit 1`,
    [mint],
  );
  const latestPacket = parseJson<MarketPacket | null>(latestPayload[0]?.payload, null);
  const reports = await db.query(
    `select id, agent, source, stance, confidence, findings, evidence, missing, explanation, created_at
     from agent_reports where mint = $1 order by created_at desc limit 40`,
    [mint],
  );
  const decisions = await db.query(
    `select id, decision, confidence, reasons, disagreements, source, created_at
     from decisions where mint = $1 order by created_at desc limit 10`,
    [mint],
  );
  const devs = await db.query(
    `select wallet, summary, created_at from dev_investigations where mint = $1 order by created_at desc limit 3`,
    [mint],
  );
  return {
    found: true as const,
    token: {
      mint: row.mint,
      symbol: row.symbol,
      name: row.name,
      devWallet: row.dev_wallet,
      source: row.source,
      pairAddress: row.pair_address,
      dex: row.dex,
      lastDecision: row.last_decision,
      lastConfidence: row.last_confidence == null ? null : Number(row.last_confidence),
    },
    snapshots: snapshots.map((raw, index) => {
      const item = raw as Record<string, unknown>;
      return {
        capturedAt: iso(item.captured_at),
        priceUsd: item.price_usd == null ? null : Number(item.price_usd),
        liquidityUsd: item.liquidity_usd == null ? null : Number(item.liquidity_usd),
        volume24h: item.volume_24h == null ? null : Number(item.volume_24h),
        holders: item.holders == null ? null : Number(item.holders),
        topHolderPct: item.top_holder_pct == null ? null : Number(item.top_holder_pct),
        packet: index === 0 ? latestPacket : null,
      };
    }),
    reports: reports.map((raw) => {
      const item = raw as Record<string, unknown>;
      return {
        id: Number(item.id),
        agent: String(item.agent),
        source: String(item.source),
        stance: String(item.stance),
        confidence: Number(item.confidence),
        findings: strings(item.findings),
        evidence: strings(item.evidence),
        missing: strings(item.missing),
        explanation: String(item.explanation ?? ""),
        createdAt: iso(item.created_at),
      };
    }),
    decisions: decisions.map((raw) => {
      const item = raw as Record<string, unknown>;
      return {
        id: Number(item.id),
        decision: String(item.decision),
        confidence: Number(item.confidence),
        reasons: strings(item.reasons),
        disagreements: strings(item.disagreements),
        source: String(item.source),
        createdAt: iso(item.created_at),
      };
    }),
    investigations: devs.map((raw) => {
      const item = raw as Record<string, unknown>;
      const summary = parseJson<Record<string, unknown>>(item.summary, {});
      return {
        wallet: String(item.wallet ?? ""),
        createdAt: iso(item.created_at),
        summary: {
          devMigrations: typeof summary.devMigrations === "number" ? summary.devMigrations : null,
          devMints: typeof summary.devMints === "number" ? summary.devMints : null,
          devBalancePct: typeof summary.devBalancePct === "number" ? summary.devBalancePct : null,
          note: typeof summary.note === "string" ? summary.note : null,
          sources: Array.isArray(summary.sources)
            ? summary.sources.filter((entry): entry is string => typeof entry === "string")
            : [],
        },
      };
    }),
  };
}

export async function analyseWithAi(mint: string) {
  return exclusive(async () => {
    const db = await sql();
    await loadAiLedger(db);
    const settings = await ensureBook(db);
    const recent = await db.query<{ created_at: string }>(
      `select created_at from agent_reports where mint = $1 and source = 'ai' order by created_at desc limit 1`,
      [mint],
    );
    if (recent[0] && Date.now() - Date.parse(String(recent[0].created_at)) < 10 * 60_000) {
      const detail = await tokenDetail(mint);
      return {
        ok: true as const,
        cached: true as const,
        decision: detail.found ? detail.decisions[0]?.decision ?? null : null,
        provider: null,
        model: null,
        notice: "Showing the saved model report from the last 10 minutes. No new model call was made.",
        paused: false as const,
        detail,
      };
    }
    setLive({ busy: true, activeAgents: ["SCANNER", "DEVELOPER_INTELLIGENCE", "LIQUIDITY_INTELLIGENCE"] });
    publish({ type: "analysis", message: "Free-tier model agents started.", mint });
    const known = await db.query(`select mint from tokens where mint = $1`, [mint]);
    if (!known[0]) await upsertToken(db, { mint, source: "manual" });
    const packet = await buildPacket(mint);
    await saveSnapshot(db, packet);
    await upsertToken(db, {
      mint,
      source: packet.sources[0] ?? "manual",
      symbol: packet.symbol,
      name: packet.name,
      devWallet: packet.devWallet,
      pair: packet.pairAddress,
      dex: packet.dex,
    });
    const history = await historyFeatures(db, mint);
    const book = await account(db);
    const positions = await openPositions(db);
    const portfolio = {
      cashUsd: book.cash,
      positionUsd: settings.positionUsd,
      openPositions: positions.length,
      exposureUsd: positions.reduce((sum, position) => sum + Number(position.cost_usd), 0),
      maxDrawdown: book.maxDd,
      alreadyHeld: positions.some((position) => position.mint === mint),
    };
    const quant = runQuantAgents(packet, history, portfolio);
    const quantDecision = decide(quant.agents, packet, portfolio);
    const modelRun = await runFreeAgents({ packet, quant: quant.agents, quantDecision });
    await saveAiLedger(db);
    if (!modelRun.ok) {
      setLive({ busy: false, activeAgents: [], lastError: modelRun.error });
      await logActivity(db, "error", "ai", modelRun.error, mint);
      if (modelRun.paused) await notify(db, "AI analysis paused", modelRun.error.slice(0, 240));
      publish({ type: "error", message: modelRun.error, mint });
      return { ok: false as const, error: modelRun.error, paused: modelRun.paused };
    }
    setLive({ busy: true, activeAgents: modelRun.agents.map((agent) => agent.agent) });
    await saveAgents(db, mint, "ai", modelRun.agents);
    const merged = mergeModelFindings(quantDecision, modelRun.agents);
    await saveDecision(db, mint, "ai", merged);
    const note = modelRun.notice ? ` ${modelRun.notice}` : "";
    await logActivity(
      db,
      "info",
      "ai",
      `${packet.symbol || mint.slice(0, 4)} ${modelRun.provider}/${modelRun.model} decision ${merged.decision}.${note}`,
      mint,
    );
    setLive({ busy: false, activeAgents: [], lastCycleAt: new Date().toISOString(), lastError: modelRun.paused ? modelRun.notice : null });
    publish({
      type: "decision",
      message: `${modelRun.provider} classification ${merged.decision}.${note}`,
      mint,
    });
    return {
      ok: true as const,
      cached: false as const,
      decision: merged.decision,
      provider: modelRun.provider,
      model: modelRun.model,
      notice: modelRun.notice,
      paused: modelRun.paused,
      detail: await tokenDetail(mint),
    };
  });
}

async function loadAiLedger(db: Awaited<ReturnType<typeof sql>>): Promise<void> {
  const rows = await db.query<{ value: unknown }>(`select value from settings where id = 'ai_ledger'`);
  if (rows[0]) hydrateAiLedger(parseJson(rows[0].value, null));
}

async function saveAiLedger(db: Awaited<ReturnType<typeof sql>>): Promise<void> {
  await db.query(
    `insert into settings (id, value, updated_at) values ('ai_ledger', $1::jsonb, now())
     on conflict (id) do update set value = excluded.value, updated_at = now()`,
    [json(exportAiLedger())],
  );
}

export async function prepareLiveSwap(input: {
  side: "BUY" | "SELL";
  mint: string;
  userPublicKey: string;
  sellRaw?: string;
}) {
  if (input.side !== "BUY" && input.side !== "SELL") {
    return { ok: false as const, error: "Side must be BUY or SELL." };
  }
  if (!isPublicKey(input.mint) || !isPublicKey(input.userPublicKey)) {
    return { ok: false as const, error: "That is not a Solana public key." };
  }
  if (input.mint === SOL_MINT) return { ok: false as const, error: "Choose a token mint, not wrapped SOL." };
  const db = await sql();
  const settings = await ensureBook(db);
  const rows = await db.query<{ symbol: string | null; price_usd: number | null; liquidity_usd: number | null }>(
    `select t.symbol, s.price_usd, s.liquidity_usd
     from tokens t
     left join lateral (
       select price_usd, liquidity_usd from token_snapshots where mint = t.mint order by captured_at desc limit 1
     ) s on true
     where t.mint = $1`,
    [input.mint],
  );
  const symbol = rows[0]?.symbol || input.mint.slice(0, 4);
  const price = rows[0]?.price_usd == null ? null : Number(rows[0].price_usd);
  const liquidity = rows[0]?.liquidity_usd == null ? null : Number(rows[0].liquidity_usd);
  const slippageBps = liveSlippageBps(liquidity);
  const sol = await solPriceUsd();
  if (sol == null) return { ok: false as const, error: "SOL price is unavailable. The swap was not built." };
  const buy = input.side === "BUY";
  let amount: string;
  if (buy) {
    const lamports = lamportsForUsd(settings.positionUsd, sol);
    if (!lamports) {
      return { ok: false as const, error: "Position size must stay between $0.50 and $25, and under 2 SOL." };
    }
    amount = lamports;
  } else if (input.sellRaw && /^\d+$/.test(input.sellRaw)) {
    amount = input.sellRaw;
  } else {
    return { ok: false as const, error: "No token balance to sell." };
  }
  const built = await buildJupiterSwap({
    inputMint: buy ? SOL_MINT : input.mint,
    outputMint: buy ? input.mint : SOL_MINT,
    amount,
    slippageBps,
    userPublicKey: input.userPublicKey,
  });
  if (!built.ok) return built;
  const outLamports = Number(built.swap.outAmount);
  const amountUsd = buy
    ? settings.positionUsd
    : Number.isFinite(outLamports)
      ? (outLamports / 1_000_000_000) * sol
      : 0;
  return {
    ok: true as const,
    side: input.side,
    mint: input.mint,
    symbol,
    price,
    amountUsd,
    solPriceUsd: sol,
    transaction: built.swap.transaction,
    inAmount: built.swap.inAmount,
    outAmount: built.swap.outAmount,
    priceImpactPct: built.swap.priceImpactPct,
    slippageBps: built.swap.slippageBps,
  };
}

export async function submitSignedTransaction(transaction: string) {
  if (!/^[A-Za-z0-9+/=]+$/.test(transaction) || transaction.length < 80 || transaction.length > 8_000) {
    return { ok: false as const, error: "That signed transaction was rejected." };
  }
  return sendRawTransaction(transaction);
}

export async function recordLiveFill(input: {
  signature: string;
  mint: string;
  symbol: string;
  side: "BUY" | "SELL";
  amountUsd: number;
  price: number | null;
  slippageBps: number;
  userId: string;
}) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,100}$/.test(input.signature) || !isPublicKey(input.mint)) {
    return { ok: false as const, error: "Missing a real signature or mint." };
  }
  if (input.side !== "BUY" && input.side !== "SELL") return { ok: false as const, error: "Side must be BUY or SELL." };
  if (!input.userId) return { ok: false as const, error: "Sign in before recording a fill." };
  const amountUsd = Number(input.amountUsd);
  if (!Number.isFinite(amountUsd) || amountUsd < 0 || amountUsd > 10_000) {
    return { ok: false as const, error: "Trade size was rejected." };
  }
  const db = await sql();
  const reason = `https://solscan.io/tx/${input.signature}`;
  const existing = await db.query<{ id: number }>(`select id from paper_trades where reason = $1`, [reason]);
  if (existing[0]) return { ok: true as const, duplicate: true };
  let pnl: number | null = null;
  if (input.side === "SELL") {
    const buy = await db.query<{ amount_usd: number }>(
      `select amount_usd from paper_trades
       where mint = $1 and side = 'BUY' and simulated = false and user_id = $2
       order by created_at desc limit 1`,
      [input.mint, input.userId],
    );
    if (buy[0]) pnl = amountUsd - Number(buy[0].amount_usd);
  }
  const price = input.price != null && Number.isFinite(input.price) ? input.price : 0;
  const tokens = price > 0 ? amountUsd / price : 0;
  await db.query(
    `insert into paper_trades (
       mint, symbol, side, amount_usd, price, effective_price, fee_usd, slippage_bps, tokens, pnl_usd, reason, signal, simulated, user_id
     ) values ($1,$2,$3,$4,$5,$5,0,$6,$7,$8,$9,'LIVE',false,$10)`,
    [
      input.mint,
      input.symbol.slice(0, 32) || "?",
      input.side,
      amountUsd,
      price,
      Math.round(input.slippageBps),
      tokens,
      pnl,
      reason,
      input.userId,
    ],
  );
  await db.query(
    `insert into user_notifications (user_id, kind, message)
     select $1, 'wallet', $2 from user_profiles where user_id = $1`,
    [input.userId, `${input.side} ${input.symbol || "token"} recorded.`.slice(0, 240)],
  );
  await logActivity(db, "info", "wallet", `Live ${input.side} ${input.symbol} ${reason}`, input.mint);
  publish({ type: "trade", message: `Live ${input.side} ${input.symbol}.`, mint: input.mint });
  return { ok: true as const, duplicate: false };
}

export async function lookupWallet(address: string) {
  const result = await readWallet(address);
  const db = await sql();
  await recordWallet(db, address, result.sol, result.holdings.length);
  await logActivity(db, "info", "wallet", `Connected ${address.slice(0, 4)}…${address.slice(-4)}.`);
  return { ...result, simulated: false as const };
}

export async function health() {
  ensureMonitor();
  armOperator();
  const db = await sql();
  const rows = await db.query<{ n: number }>(`select count(*)::int as n from tokens`);
  return {
    ok: true as const,
    database: dbSource,
    tokens: Number(rows[0]?.n ?? 0),
    live: liveSnapshot(),
    mode: "live-wallet",
    ai: aiPublicStatus(),
  };
}
