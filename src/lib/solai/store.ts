import { getSql, type Sql, dbSource } from "../db.ts";
import { planSell } from "./math.ts";
import { DEFAULT_SETTINGS, type MarketPacket, type Settings } from "./types.ts";

export function json<T>(value: T): string {
  return JSON.stringify(value);
}

export function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  if (value == null) return fallback;
  return value as T;
}

export async function sql(): Promise<Sql> {
  return getSql();
}

export { dbSource };

export async function ensureBook(db: Sql): Promise<Settings> {
  await db.query(
    `insert into paper_account (id, cash_usd, peak_equity, max_drawdown)
     values ('system', 1000, 1000, 0)
     on conflict (id) do nothing`,
  );
  const existing = await db.query<{ value: unknown }>(`select value from settings where id = 'app'`);
  if (!existing[0]) {
    await db.query(`insert into settings (id, value) values ('app', $1::jsonb)`, [
      json(DEFAULT_SETTINGS),
    ]);
    return { ...DEFAULT_SETTINGS };
  }
  const raw = parseJson<Partial<Settings>>(existing[0].value, {});
  const positionUsd =
    raw.positionUsd == null || Number(raw.positionUsd) === 1
      ? 2
      : clamp(raw.positionUsd, 0.5, 25, DEFAULT_SETTINGS.positionUsd);
  const settings: Settings = {
    positionUsd,
    autoTrade: raw.autoTrade !== false,
    feeBps: clamp(raw.feeBps, 0, 100, DEFAULT_SETTINGS.feeBps),
    monitorSeconds: clamp(raw.monitorSeconds, 60, 600, DEFAULT_SETTINGS.monitorSeconds),
    animated: raw.animated !== false,
  };
  if (Number(raw.positionUsd) !== settings.positionUsd) {
    await db.query(
      `insert into settings (id, value, updated_at) values ('app', $1::jsonb, now())
       on conflict (id) do update set value = excluded.value, updated_at = now()`,
      [json(settings)],
    );
  }
  return settings;
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export async function saveSettings(db: Sql, patch: Partial<Settings>): Promise<Settings> {
  const current = await ensureBook(db);
  const next: Settings = {
    positionUsd: patch.positionUsd == null ? current.positionUsd : clamp(patch.positionUsd, 0.5, 25, current.positionUsd),
    autoTrade: patch.autoTrade == null ? current.autoTrade : Boolean(patch.autoTrade),
    feeBps: patch.feeBps == null ? current.feeBps : clamp(patch.feeBps, 0, 100, current.feeBps),
    monitorSeconds:
      patch.monitorSeconds == null
        ? current.monitorSeconds
        : clamp(patch.monitorSeconds, 60, 600, current.monitorSeconds),
    animated: patch.animated == null ? current.animated : Boolean(patch.animated),
  };
  await db.query(
    `insert into settings (id, value, updated_at) values ('app', $1::jsonb, now())
     on conflict (id) do update set value = excluded.value, updated_at = now()`,
    [json(next)],
  );
  return next;
}

export async function logActivity(
  db: Sql,
  level: string,
  kind: string,
  message: string,
  mint?: string | null,
): Promise<void> {
  await db.query(`insert into activities (level, kind, message, mint) values ($1, $2, $3, $4)`, [
    level,
    kind,
    message.slice(0, 500),
    mint ?? null,
  ]);
}

export async function notify(db: Sql, title: string, body: string): Promise<void> {
  await db.query(`insert into notifications (title, body) values ($1, $2)`, [title.slice(0, 140), body.slice(0, 500)]);
}

export async function upsertToken(
  db: Sql,
  row: { mint: string; source: string; symbol?: string; name?: string; devWallet?: string | null; pair?: string | null; dex?: string | null },
): Promise<void> {
  await db.query(
    `insert into tokens (mint, symbol, name, dev_wallet, source, pair_address, dex)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (mint) do update set
       symbol = case when excluded.symbol <> '' then excluded.symbol else tokens.symbol end,
       name = case when excluded.name <> '' then excluded.name else tokens.name end,
       dev_wallet = coalesce(excluded.dev_wallet, tokens.dev_wallet),
       pair_address = coalesce(excluded.pair_address, tokens.pair_address),
       dex = coalesce(excluded.dex, tokens.dex),
       updated_at = now()`,
    [row.mint, row.symbol ?? "", row.name ?? "", row.devWallet ?? null, row.source, row.pair ?? null, row.dex ?? null],
  );
}

export async function latestSnapshotAgeMinutes(db: Sql, mint: string): Promise<number | null> {
  const rows = await db.query<{ age: number }>(
    `select extract(epoch from (now() - captured_at)) / 60 as age
     from token_snapshots where mint = $1 order by captured_at desc limit 1`,
    [mint],
  );
  const age = rows[0]?.age;
  return age == null ? null : Number(age);
}

export async function saveSnapshot(db: Sql, packet: MarketPacket): Promise<void> {
  await db.query(
    `insert into token_snapshots (
       mint, price_usd, liquidity_usd, volume_24h, holders, buys, sells, market_cap, top_holder_pct, payload
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)`,
    [
      packet.mint,
      packet.priceUsd,
      packet.liquidityUsd,
      packet.volume24h,
      packet.holders,
      packet.buys24h,
      packet.sells24h,
      packet.marketCap,
      packet.topHolderPct,
      json(packet),
    ],
  );
}

export async function saveAgents(
  db: Sql,
  mint: string,
  source: string,
  agents: {
    agent: string;
    stance: string;
    confidence: number;
    findings: string[];
    evidence: string[];
    missing: string[];
    explanation: string;
  }[],
): Promise<void> {
  for (const agent of agents) {
    await db.query(
      `insert into agent_reports (mint, agent, source, stance, confidence, findings, evidence, missing, explanation)
       values ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9)`,
      [
        mint,
        agent.agent,
        source,
        agent.stance,
        agent.confidence,
        json(agent.findings),
        json(agent.evidence),
        json(agent.missing),
        agent.explanation,
      ],
    );
  }
}

export async function saveDecision(
  db: Sql,
  mint: string,
  source: string,
  decision: { decision: string; confidence: number; reasons: string[]; disagreements: string[] },
): Promise<number | null> {
  const rows = await db.query<{ id: number }>(
    `insert into decisions (mint, decision, confidence, reasons, disagreements, source)
     values ($1,$2,$3,$4::jsonb,$5::jsonb,$6) returning id`,
    [mint, decision.decision, decision.confidence, json(decision.reasons), json(decision.disagreements), source],
  );
  await db.query(
    `update tokens set last_decision = $2, last_confidence = $3, classification = $2, updated_at = now() where mint = $1`,
    [mint, decision.decision, decision.confidence],
  );
  const kind =
    decision.decision === "APPROVED FOR SIMULATION" ? "approved" : decision.decision === "REJECTED" ? "rejected" : "decision";
  const message = `${mint.slice(0, 4)}…${mint.slice(-4)} ${decision.decision}`.slice(0, 240);
  await db.query(
    `insert into user_notifications (user_id, kind, message)
     select user_id, $1, $2 from user_profiles
     where status = 'active'
       and (
         ($1 = 'approved' and notify_approvals)
         or ($1 = 'rejected' and notify_rejections)
         or ($1 = 'decision' and notify_risk)
       )`,
    [kind, message],
  );
  return rows[0]?.id ?? null;
}

export async function saveDev(
  db: Sql,
  wallet: string | null,
  mint: string,
  summary: unknown,
): Promise<void> {
  if (!wallet) return;
  await db.query(`insert into dev_investigations (wallet, mint, summary) values ($1, $2, $3::jsonb)`, [
    wallet,
    mint,
    json(summary),
  ]);
}

type PositionRow = {
  mint: string;
  symbol: string;
  tokens: number;
  cost_usd: number;
  entry_price: number;
  entry_effective_price: number;
  entry_liquidity: number | null;
  fee_usd: number;
  slippage_bps: number;
  opened_at: string;
};

export async function openPositions(db: Sql): Promise<PositionRow[]> {
  return db.query<PositionRow>(`select * from paper_positions order by opened_at desc`);
}

export async function hasPosition(db: Sql, mint: string): Promise<boolean> {
  const rows = await db.query<{ mint: string }>(`select mint from paper_positions where mint = $1`, [mint]);
  return Boolean(rows[0]);
}

export async function account(db: Sql): Promise<{ cash: number; peak: number; maxDd: number }> {
  const rows = await db.query<{ cash_usd: number; peak_equity: number; max_drawdown: number }>(
    `select cash_usd, peak_equity, max_drawdown from paper_account where id = 'system'`,
  );
  return {
    cash: Number(rows[0]?.cash_usd ?? 0),
    peak: Number(rows[0]?.peak_equity ?? 0),
    maxDd: Number(rows[0]?.max_drawdown ?? 0),
  };
}

export async function insertBuy(
  db: Sql,
  row: {
    mint: string;
    symbol: string;
    tokens: number;
    costUsd: number;
    entryPrice: number;
    effectivePrice: number;
    entryLiquidity: number | null;
    feeUsd: number;
    slippageBps: number;
    decisionId: number | null;
    signal: string;
  },
): Promise<boolean> {
  const updated = await db.query<{ cash_usd: number }>(
    `update paper_account set cash_usd = cash_usd - $1
     where id = 'system' and cash_usd >= $1
     returning cash_usd`,
    [row.costUsd],
  );
  if (!updated[0]) return false;
  const inserted = await db.query<{ mint: string }>(
    `insert into paper_positions (
       mint, symbol, tokens, cost_usd, entry_price, entry_effective_price, entry_liquidity, fee_usd, slippage_bps, decision_id
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     on conflict (mint) do nothing
     returning mint`,
    [
      row.mint,
      row.symbol || "?",
      row.tokens,
      row.costUsd,
      row.entryPrice,
      row.effectivePrice,
      row.entryLiquidity,
      row.feeUsd,
      row.slippageBps,
      row.decisionId,
    ],
  );
  if (!inserted[0]) {
    await db.query(`update paper_account set cash_usd = cash_usd + $1 where id = 'system'`, [row.costUsd]);
    return false;
  }
  await db.query(
    `insert into paper_trades (
       mint, symbol, side, amount_usd, price, effective_price, fee_usd, slippage_bps, tokens, reason, signal, simulated
     ) values ($1,$2,'BUY',$3,$4,$5,$6,$7,$8,$9,$10,true)`,
    [
      row.mint,
      row.symbol || "?",
      row.costUsd,
      row.entryPrice,
      row.effectivePrice,
      row.feeUsd,
      row.slippageBps,
      row.tokens,
      "Simulated entry. Not a blockchain transaction.",
      row.signal,
    ],
  );
  return true;
}

export async function closePosition(
  db: Sql,
  mint: string,
  exit: {
    price: number;
    effectivePrice: number;
    proceedsUsd: number;
    feeUsd: number;
    pnlUsd: number;
    slippageBps: number;
    tokens: number;
    reason: string;
    signal: string;
    symbol: string;
  },
): Promise<void> {
  await db.query(`delete from paper_positions where mint = $1`, [mint]);
  await db.query(`update paper_account set cash_usd = cash_usd + $1 where id = 'system'`, [exit.proceedsUsd]);
  await db.query(
    `insert into paper_trades (
       mint, symbol, side, amount_usd, price, effective_price, fee_usd, slippage_bps, tokens, pnl_usd, reason, signal, simulated
     ) values ($1,$2,'SELL',$3,$4,$5,$6,$7,$8,$9,$10,$11,true)`,
    [
      mint,
      exit.symbol,
      exit.proceedsUsd,
      exit.price,
      exit.effectivePrice,
      exit.feeUsd,
      exit.slippageBps,
      exit.tokens,
      exit.pnlUsd,
      exit.reason,
      exit.signal,
    ],
  );
}

export async function computeEquity(
  db: Sql,
  feeBps: number,
  record: boolean,
): Promise<{ equity: number; cash: number; exposure: number; maxDd: number }> {
  const book = await account(db);
  const positions = await openPositions(db);
  let exposure = 0;
  for (const position of positions) {
    const priceRow = await db.query<{ price_usd: number | null; liquidity_usd: number | null }>(
      `select price_usd, liquidity_usd from token_snapshots where mint = $1 order by captured_at desc limit 1`,
      [position.mint],
    );
    const price = priceRow[0]?.price_usd != null ? Number(priceRow[0].price_usd) : null;
    const liq = priceRow[0]?.liquidity_usd != null ? Number(priceRow[0].liquidity_usd) : null;
    if (price == null) {
      exposure += Number(position.cost_usd);
      continue;
    }
    const marked = planSell({
      tokens: Number(position.tokens),
      price,
      costUsd: Number(position.cost_usd),
      liquidityUsd: liq,
      feeBps,
    });
    exposure += marked?.proceedsUsd ?? Number(position.cost_usd);
  }
  const equity = book.cash + exposure;
  const peak = Math.max(book.peak, equity);
  const dd = peak > 0 ? Math.max(book.maxDd, (peak - equity) / peak) : book.maxDd;
  await db.query(
    `update paper_account set peak_equity = $1, max_drawdown = $2 where id = 'system'`,
    [peak, dd],
  );
  if (record) {
    await db.query(`insert into equity_points (equity, cash) values ($1, $2)`, [equity, book.cash]);
  }
  return { equity, cash: book.cash, exposure, maxDd: dd };
}

export async function enqueueEnrich(db: Sql, mint: string): Promise<void> {
  await db.query(
    `insert into jobs (kind, payload, status)
     select 'enrich', $1::jsonb, 'pending'
     where not exists (
       select 1 from jobs
       where kind = 'enrich' and status in ('pending', 'running') and payload->>'mint' = $2
     )`,
    [json({ mint }), mint],
  );
}

export async function recoverJobs(db: Sql): Promise<void> {
  await db.query(
    `update jobs set status = 'pending', last_error = 'recovered after interruption', updated_at = now()
     where status = 'running' and updated_at < now() - interval '5 minutes'`,
  );
}

export async function claimJob(db: Sql): Promise<{ id: number; mint: string } | null> {
  const rows = await db.query<{ id: number; payload: unknown }>(
    `update jobs set status = 'running', attempts = attempts + 1, updated_at = now()
     where id = (
       select id from jobs
       where status = 'pending' and run_at <= now()
       order by id asc
       limit 1
       for update skip locked
     )
     returning id, payload`,
  );
  const row = rows[0];
  if (!row) return null;
  const payload = parseJson<{ mint?: string }>(row.payload, {});
  if (!payload.mint) {
    await finishJob(db, Number(row.id), "missing mint");
    return null;
  }
  return { id: Number(row.id), mint: payload.mint };
}

export async function finishJob(db: Sql, id: number, error?: string): Promise<void> {
  if (!error) {
    await db.query(`update jobs set status = 'done', updated_at = now(), last_error = null where id = $1`, [id]);
    return;
  }
  await db.query(
    `update jobs set
       status = case when attempts >= max_attempts then 'failed' else 'pending' end,
       run_at = now() + interval '2 minutes',
       last_error = $2,
       updated_at = now()
     where id = $1`,
    [id, error.slice(0, 400)],
  );
}

/** Keep Postgres as the history store and stop unbounded tables from growing. */
export async function trimHistory(db: Sql): Promise<void> {
  await db.query(`delete from activities where id in (
    select id from activities order by created_at desc offset 400
  )`);
  await db.query(`delete from notifications where id in (
    select id from notifications order by created_at desc offset 200
  )`);
  await db.query(`delete from equity_points where id in (
    select id from equity_points order by captured_at desc offset 400
  )`);
  await db.query(`delete from decisions where id in (
    select id from decisions order by created_at desc offset 400
  )`);
  await db.query(`delete from agent_reports where id in (
    select id from agent_reports order by created_at desc offset 800
  )`);
  await db.query(`delete from jobs where status in ('done', 'failed') and id in (
    select id from jobs where status in ('done', 'failed') order by updated_at desc offset 200
  )`);
  await db.query(`delete from token_snapshots where id in (
    select id from (
      select id, row_number() over (partition by mint order by captured_at desc) as n
      from token_snapshots
    ) ranked
    where n > 24
  )`);
}

export async function recordWallet(
  db: Sql,
  address: string,
  sol: number | null,
  tokenCount: number,
): Promise<void> {
  await db.query(
    `insert into wallet_lookups (address, sol_balance, token_count) values ($1, $2, $3)`,
    [address, sol, tokenCount],
  );
}
