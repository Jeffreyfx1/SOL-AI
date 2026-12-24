import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Spider } from "@/components/solai/spider";
import {
  analyseToken,
  clearNotes,
  fetchDashboard,
  fetchToken,
  readChainWallet,
  saveSettings,
  scanNow,
} from "@/lib/solai/api";

type Dash = Awaited<ReturnType<typeof fetchDashboard>>;
type Detail = Awaited<ReturnType<typeof fetchToken>>;
type Wallet = Awaited<ReturnType<typeof readChainWallet>>;

const TABS = ["Overview", "Discover", "Agents", "Book", "History", "Backtest", "Log", "Settings"] as const;
type Tab = (typeof TABS)[number];

function money(value: number | null | undefined, digits = 2): string {
  if (value == null || Number.isNaN(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}$${(abs / 1000).toFixed(1)}k`;
  return `${sign}$${abs.toFixed(digits)}`;
}

function px(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  if (value >= 1) return `$${value.toFixed(4)}`;
  if (value >= 0.001) return `$${value.toFixed(6)}`;
  return `$${value.toExponential(2)}`;
}

function tone(decision: string | null | undefined): string {
  if (decision === "APPROVED FOR SIMULATION") return "text-good";
  if (decision === "REJECTED") return "text-bad";
  if (decision === "WATCHLIST") return "text-warn";
  return "text-muted";
}

export function Terminal({ focusMint }: { focusMint?: string }) {
  const [dash, setDash] = useState<Dash | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(focusMint ? "Discover" : "Overview");
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [address, setAddress] = useState("");
  const [connected, setConnected] = useState(false);
  const [mintInput, setMintInput] = useState(focusMint ?? "");
  const [analysisNote, setAnalysisNote] = useState<string | null>(null);
  const [charts, setCharts] = useState(false);

  async function load() {
    try {
      const next = await fetchDashboard();
      setDash(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dashboard request failed");
    }
  }

  useEffect(() => {
    setCharts(true);
    void load();
    const poll = setInterval(() => void load(), 8000);
    let source: EventSource | null = null;
    try {
      source = new EventSource("/api/events");
      source.onmessage = () => void load();
      source.addEventListener("decision", () => void load());
      source.addEventListener("trade", () => void load());
      source.addEventListener("discovery", () => void load());
      source.addEventListener("error", () => void load());
    } catch {
      source = null;
    }
    return () => {
      clearInterval(poll);
      source?.close();
    };
  }, []);

  useEffect(() => {
    if (!focusMint) return;
    setMintInput(focusMint);
    void fetchToken({ data: { mint: focusMint } }).then(setDetail).catch((err) => {
      setError(err instanceof Error ? err.message : "Token lookup failed");
    });
  }, [focusMint]);

  async function connectPhantom() {
    const provider = phantom();
    if (!provider) {
      setError("Phantom is not available in this browser. Paste a public address instead. Never paste a seed phrase.");
      return;
    }
    const res = await provider.connect();
    const next = res.publicKey.toString();
    setAddress(next);
    setConnected(true);
    setWallet(await readChainWallet({ data: { address: next } }));
  }

  async function disconnectPhantom() {
    const provider = phantom();
    try {
      await provider?.disconnect();
    } catch {
      /* already disconnected */
    }
    setConnected(false);
  }

  async function lookup() {
    setBusy(true);
    setError(null);
    try {
      setWallet(await readChainWallet({ data: { address: address.trim() } }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Wallet lookup failed");
    } finally {
      setBusy(false);
    }
  }

  async function openMint(mint: string) {
    setMintInput(mint);
    setBusy(true);
    try {
      setDetail(await fetchToken({ data: { mint } }));
      setTab("Discover");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Token lookup failed");
    } finally {
      setBusy(false);
    }
  }

  async function analyse() {
    const mint = mintInput.trim();
    setBusy(true);
    setAnalysisNote(null);
    try {
      const result = await analyseToken({ data: { mint } });
      if (!result.ok) setAnalysisNote(result.error);
      else {
        setDetail(result.detail);
        if (result.cached) setAnalysisNote(result.notice);
        else {
          const who = result.provider && result.model ? `${result.provider} · ${result.model}` : "free model";
          setAnalysisNote(`${who}: ${result.decision}.${result.notice ? ` ${result.notice}` : ""}`);
        }
      }
      await load();
    } catch (err) {
      setAnalysisNote(err instanceof Error ? err.message : "Model request failed");
    } finally {
      setBusy(false);
    }
  }

  const animated = dash?.settings.animated !== false;
  const symbols = (dash?.tokens ?? []).map((token) => token.symbol).filter(Boolean).slice(0, 4);

  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/" className="flex items-center gap-2">
            <img src="/favicon.svg" alt="" className="h-8 w-8" />
            <div>
              <div className="text-sm font-semibold tracking-[0.18em] text-cyan">SOL-AI</div>
              <div className="font-mono text-[10px] text-muted">PAPER ONLY</div>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <span className={`font-mono text-[11px] ${dash?.live.lastError ? "text-bad" : "text-good"}`}>
              {dash?.live.busy ? "Scanning" : dash?.live.lastError ? "Degraded" : "Online"}
            </span>
            <button
              type="button"
              onClick={() => void connectPhantom()}
              className="min-h-11 rounded-full border border-violet/50 px-3 text-xs text-violet"
            >
              {connected ? "Phantom linked" : "Connect Phantom"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-4">
        {dash?.ai.quotaNotice ? (
          <p className="mb-3 rounded-2xl border border-warn/40 bg-surface px-3 py-3 text-sm text-warn">{dash.ai.quotaNotice}</p>
        ) : null}
        {error ? (
          <p className="mb-3 rounded-xl border border-bad/40 bg-surface px-3 py-2 text-sm text-bad">{error}</p>
        ) : null}

        <section className="rounded-2xl border border-line bg-surface p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h1 className="text-base font-semibold">Central intelligence</h1>
            <button
              type="button"
              className="min-h-11 rounded-full border border-line px-3 text-xs text-muted"
              onClick={() => dash && void saveSettings({ data: { animated: !animated } }).then(() => load())}
            >
              {animated ? "Animated mode" : "Minimal mode"}
            </button>
          </div>
          <Spider active={dash?.live.activeAgents ?? []} animated={animated} symbols={symbols} />
          <p className="mt-2 font-mono text-[11px] text-muted">
            {dash?.live.lastCycleAt ? `Last cycle ${new Date(dash.live.lastCycleAt).toLocaleTimeString()}` : "Waiting for the first cycle"}
            {dash?.live.lastError ? ` · ${dash.live.lastError}` : ""}
          </p>
        </section>

        <section className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          <Stat label="Simulated equity" value={money(dash?.portfolio.equityUsd)} hint="Hypothetical" />
          <Stat
            label="Simulated P/L"
            value={money(dash?.portfolio.totalPnlUsd)}
            hint={`Peak drawdown ${((dash?.portfolio.maxDrawdown ?? 0) * 100).toFixed(1)}%`}
            tone={(dash?.portfolio.totalPnlUsd ?? 0) >= 0 ? "text-good" : "text-bad"}
          />
          <Stat label="On-chain SOL" value={wallet?.sol == null ? "—" : wallet.sol.toFixed(4)} hint="Read-only wallet" />
          <Stat label="Discovered" value={String(dash?.tokens.length ?? 0)} hint={dash?.database === "neon" ? "Neon" : "Embedded Postgres"} />
        </section>

        <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {TABS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={`min-h-11 shrink-0 rounded-full px-3 text-sm ${tab === item ? "bg-cyan text-bg" : "border border-line text-muted"}`}
            >
              {item}
            </button>
          ))}
        </div>

        <section className="mt-3">
          {tab === "Overview" ? <Overview dash={dash} charts={charts} onScan={() => void scanNow().then(setDash)} /> : null}
          {tab === "Discover" ? (
            <Discover
              dash={dash}
              detail={detail}
              mintInput={mintInput}
              setMintInput={setMintInput}
              busy={busy}
              analysisNote={analysisNote}
              onOpen={(mint) => void openMint(mint)}
              onAnalyse={() => void analyse()}
            />
          ) : null}
          {tab === "Agents" ? <Agents dash={dash} /> : null}
          {tab === "Book" ? <Book dash={dash} /> : null}
          {tab === "History" ? <History dash={dash} charts={charts} /> : null}
          {tab === "Backtest" ? <Backtest dash={dash} /> : null}
          {tab === "Log" ? <Log dash={dash} onRead={() => void clearNotes().then(() => load())} /> : null}
          {tab === "Settings" ? (
            <SettingsPanel
              dash={dash}
              address={address}
              setAddress={setAddress}
              wallet={wallet}
              connected={connected}
              busy={busy}
              onLookup={() => void lookup()}
              onDisconnect={() => void disconnectPhantom()}
              onSave={(patch) => void saveSettings({ data: patch }).then(() => load())}
            />
          ) : null}
        </section>
      </main>
    </div>
  );
}

function Stat({ label, value, hint, tone = "text-fg" }: { label: string; value: string; hint: string; tone?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-3 py-3">
      <div className="font-mono text-[10px] uppercase tracking-wide text-muted">{label}</div>
      <div className={`mt-1 text-xl font-semibold ${tone}`}>{value}</div>
      <div className="text-[11px] text-muted">{hint}</div>
    </div>
  );
}

function Overview({ dash, charts, onScan }: { dash: Dash | null; charts: boolean; onScan: () => void }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Live book</h2>
        <button type="button" onClick={onScan} className="min-h-11 rounded-full bg-violet px-3 text-xs text-bg">
          Scan now
        </button>
      </div>
      <p className="text-sm text-muted">{dash?.persistenceNote}</p>
      <div className="h-44 rounded-2xl border border-line bg-surface p-2">
        {charts && (dash?.equity.length ?? 0) > 1 ? (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dash?.equity ?? []}>
              <XAxis dataKey="t" hide />
              <YAxis hide domain={["auto", "auto"]} />
              <Tooltip
                contentStyle={{ background: "#101826", border: "1px solid #243246", fontSize: 12 }}
                formatter={(value) => [money(Number(value)), "Simulated equity"]}
              />
              <Area dataKey="equity" stroke="#3ee0ff" fill="#3ee0ff22" />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <p className="p-4 text-sm text-muted">Equity appears after the monitor records a cycle. Nothing here is a real balance.</p>
        )}
      </div>
      <ul className="space-y-2">
        {(dash?.live.recent ?? []).slice(0, 5).map((event) => (
          <li key={event.at + event.message} className="rounded-xl border border-line bg-surface px-3 py-2 text-sm">
            <span className="font-mono text-[10px] text-cyan">{event.type}</span>
            <span className="ml-2 text-muted">{event.message}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Discover({
  dash,
  detail,
  mintInput,
  setMintInput,
  busy,
  analysisNote,
  onOpen,
  onAnalyse,
}: {
  dash: Dash | null;
  detail: Detail | null;
  mintInput: string;
  setMintInput: (value: string) => void;
  busy: boolean;
  analysisNote: string | null;
  onOpen: (mint: string) => void;
  onAnalyse: () => void;
}) {
  const packet = detail?.found ? detail.snapshots[0]?.packet : null;
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={mintInput}
          onChange={(event) => setMintInput(event.target.value)}
          placeholder="Mint address"
          className="min-h-11 flex-1 rounded-xl border border-line bg-surface px-3 font-mono text-xs"
        />
        <button type="button" disabled={busy} onClick={() => onOpen(mintInput.trim())} className="min-h-11 rounded-xl border border-line px-3 text-sm">
          Open
        </button>
        <button type="button" disabled={busy} onClick={onAnalyse} className="min-h-11 rounded-xl bg-cyan px-3 text-sm font-semibold text-bg">
          {busy ? "Working…" : "Analyse"}
        </button>
      </div>
      {analysisNote ? <p className="text-sm text-muted">{analysisNote}</p> : null}
      <div className="grid gap-2">
        {(dash?.tokens ?? []).map((token) => (
          <button
            key={token.mint}
            type="button"
            onClick={() => onOpen(token.mint)}
            className="rounded-2xl border border-line bg-surface px-3 py-3 text-left"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold">{token.symbol || "Unresolved"}</span>
              <span className={`font-mono text-[11px] ${tone(token.last_decision)}`}>{token.last_decision ?? "Unscored"}</span>
            </div>
            <div className="mt-1 font-mono text-[10px] text-muted">{token.mint}</div>
            <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-[11px] text-muted">
              <span>{px(token.price_usd)}</span>
              <span>Liq {money(token.liquidity_usd, 0)}</span>
              <span>Holders {token.holders ?? "—"}</span>
            </div>
          </button>
        ))}
        {!dash?.tokens.length ? <p className="text-sm text-muted">No tokens stored yet. The first discovery cycle is running.</p> : null}
      </div>
      {detail?.found ? (
        <article className="space-y-3 rounded-2xl border border-line bg-surface p-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold">{detail.token.symbol || "Token"}</h2>
              <p className="font-mono text-[10px] text-muted break-all">{detail.token.mint}</p>
            </div>
            <Link to="/token/$mint" params={{ mint: detail.token.mint }} className="text-xs text-cyan">
              Full page
            </Link>
          </div>
          {packet ? (
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <Fact k="Price" v={px(packet.priceUsd)} />
              <Fact k="Liquidity" v={money(packet.liquidityUsd, 0)} />
              <Fact k="Volume 24h" v={money(packet.volume24h, 0)} />
              <Fact k="Holders" v={packet.holders == null ? "—" : String(packet.holders)} />
              <Fact k="Top holders" v={packet.topHolderPct == null ? "—" : `${packet.topHolderPct.toFixed(1)}%`} />
              <Fact k="Mint authority" v={flag(packet.mintAuthorityEnabled)} />
              <Fact k="Freeze authority" v={flag(packet.freezeAuthorityEnabled)} />
              <Fact k="Sources" v={packet.sources.join(", ") || "—"} />
            </dl>
          ) : (
            <p className="text-sm text-muted">No snapshot stored for this mint yet.</p>
          )}
          {packet?.sourceErrors.length ? (
            <p className="text-xs text-warn">Missing or failed sources: {packet.sourceErrors.join(" · ")}</p>
          ) : null}
          {packet?.devWallet ? (
            <p className="text-xs text-muted">
              Deployer {packet.devWallet}. Migrations {packet.devMigrations ?? "unknown"}. {packet.devHistoryNote ?? "No Helius history — set HELIUS_API_KEY for transaction types."}
            </p>
          ) : null}
          <div className="space-y-2">
            {detail.reports.slice(0, 9).map((report) => (
              <div key={report.id} className="rounded-xl border border-line px-3 py-2">
                <div className="flex justify-between gap-2 text-xs">
                  <span>{report.agent.replaceAll("_", " ")}</span>
                  <span className="font-mono text-muted">{report.source} · {report.stance}</span>
                </div>
                <p className="mt-1 text-sm text-muted">{report.explanation}</p>
              </div>
            ))}
          </div>
          {detail.decisions[0] ? (
            <div>
              <h3 className={`text-sm font-semibold ${tone(detail.decisions[0].decision)}`}>
                {detail.decisions[0].decision}
              </h3>
              <ul className="mt-1 list-disc pl-4 text-sm text-muted">
                {detail.decisions[0].reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              {detail.decisions[0].disagreements.length ? (
                <p className="mt-2 text-xs text-warn">
                  Disagreements: {detail.decisions[0].disagreements.join(" · ")}
                </p>
              ) : null}
            </div>
          ) : null}
        </article>
      ) : null}
    </div>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-xl bg-bg px-2 py-2">
      <dt className="font-mono text-[10px] text-muted">{k}</dt>
      <dd className="text-sm break-all">{v}</dd>
    </div>
  );
}

function flag(value: boolean | null): string {
  if (value == null) return "Unknown";
  return value ? "Enabled" : "Disabled";
}

function Agents({ dash }: { dash: Dash | null }) {
  return (
    <div className="space-y-2">
      {(dash?.agents ?? []).map((agent) => (
        <article key={agent.agent} className="rounded-2xl border border-line bg-surface px-3 py-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{agent.agent.replaceAll("_", " ")}</h2>
            <span className="font-mono text-[10px] text-muted">
              {agent.source ?? "no report"} · {agent.stance}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted">{agent.explanation}</p>
        </article>
      ))}
    </div>
  );
}

function Book({ dash }: { dash: Dash | null }) {
  const book = dash?.portfolio;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Simulated starting cash {money(book?.startingCapital)}. Cash {money(book?.cashUsd)}. Realised {money(book?.realisedUsd)}. Unrealised {money(book?.unrealizedUsd)}. Wins {book?.wins ?? 0} / losses {book?.losses ?? 0}. These are not wallet funds.
      </p>
      {(dash?.positions ?? []).map((position) => (
        <div key={position.mint} className="rounded-2xl border border-line bg-surface px-3 py-3">
          <div className="flex justify-between">
            <span className="font-semibold">{position.symbol}</span>
            <span className={position.unrealizedUsd != null && position.unrealizedUsd >= 0 ? "text-good" : "text-bad"}>
              {money(position.unrealizedUsd)}
            </span>
          </div>
          <p className="font-mono text-[11px] text-muted">
            Entry {px(position.entryPrice)} · now {px(position.price)} · cost {money(position.costUsd)} · simulated
          </p>
        </div>
      ))}
      {!dash?.positions.length ? <p className="text-sm text-muted">No open simulated positions.</p> : null}
    </div>
  );
}

function History({ dash, charts }: { dash: Dash | null; charts: boolean }) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted">Every row is a simulated fill with modelled fee and slippage. None of these were sent to Solana.</p>
      {charts && (dash?.equity.length ?? 0) > 1 ? (
        <div className="h-36 rounded-2xl border border-line bg-surface p-2">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dash?.equity ?? []}>
              <XAxis dataKey="t" hide />
              <YAxis hide domain={["auto", "auto"]} />
              <Area dataKey="equity" stroke="#9b6dff" fill="#9b6dff22" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : null}
      {(dash?.trades ?? []).map((trade) => (
        <article key={trade.id} className="rounded-2xl border border-line bg-surface px-3 py-3 text-sm">
          <div className="flex justify-between">
            <span>
              {trade.side} {trade.symbol}
            </span>
            <span className="font-mono">{money(Number(trade.amount_usd))}</span>
          </div>
          <p className="font-mono text-[11px] text-muted">
            Quote {px(Number(trade.price))} · fill {px(Number(trade.effective_price))} · fee {money(Number(trade.fee_usd), 4)} · slip {trade.slippage_bps} bps
            {trade.pnl_usd != null ? ` · P/L ${money(Number(trade.pnl_usd))}` : ""}
          </p>
          <p className="text-xs text-muted">{trade.reason} · {trade.signal} · simulated</p>
        </article>
      ))}
      {!dash?.trades.length ? <p className="text-sm text-muted">No simulated trades yet.</p> : null}
    </div>
  );
}

function Backtest({ dash }: { dash: Dash | null }) {
  const test = dash?.backtest;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{test?.note}</p>
      <p className="font-mono text-xs text-muted">{test?.sample ?? 0} stored decisions</p>
      {(test?.byDecision ?? []).map((row) => (
        <div key={row.decision} className="rounded-2xl border border-line bg-surface px-3 py-3">
          <div className={`text-sm font-semibold ${tone(row.decision)}`}>{row.decision}</div>
          <p className="text-sm text-muted">
            {row.decisions} decisions · {row.scored} with a later price · average move{" "}
            {row.averageReturn == null ? "not enough later prices" : `${(row.averageReturn * 100).toFixed(1)}%`}
          </p>
        </div>
      ))}
      {!test?.byDecision.length ? (
        <p className="text-sm text-muted">Backtesting starts once decisions have a snapshot at least 10 minutes later. Early results will say the sample is too small.</p>
      ) : null}
    </div>
  );
}

function Log({ dash, onRead }: { dash: Dash | null; onRead: () => void }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Notifications</h2>
        <button type="button" onClick={onRead} className="min-h-11 text-xs text-cyan">
          Mark read
        </button>
      </div>
      {(dash?.notifications ?? []).map((note) => (
        <p key={note.id} className="text-sm text-muted">
          <span className="text-fg">{note.title}.</span> {note.body}
        </p>
      ))}
      <h2 className="text-sm font-semibold">System log</h2>
      {(dash?.activities ?? []).map((row) => (
        <p key={row.id} className="font-mono text-[11px] text-muted">
          <span className={row.level === "error" ? "text-bad" : "text-cyan"}>{row.level}</span> {row.kind} · {row.message}
        </p>
      ))}
      <p className="text-xs text-muted">
        Queue {(dash?.queue ?? []).map((row) => `${row.status} ${row.n}`).join(" · ") || "empty"}
      </p>
    </div>
  );
}

function SettingsPanel({
  dash,
  address,
  setAddress,
  wallet,
  connected,
  busy,
  onLookup,
  onDisconnect,
  onSave,
}: {
  dash: Dash | null;
  address: string;
  setAddress: (value: string) => void;
  wallet: Wallet | null;
  connected: boolean;
  busy: boolean;
  onLookup: () => void;
  onDisconnect: () => void;
  onSave: (patch: { positionUsd?: number; autoTrade?: boolean; monitorSeconds?: number }) => void;
}) {
  const settings = dash?.settings;
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-line bg-surface p-3">
        <h2 className="text-sm font-semibold">Phantom, read only</h2>
        <p className="mt-1 text-sm text-muted">
          Connect asks Phantom for the public key only. This app never asks for a recovery phrase or private key, and it never sends a transaction.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="Public address"
            className="min-h-11 flex-1 rounded-xl border border-line bg-bg px-3 font-mono text-xs"
          />
          <button type="button" disabled={busy} onClick={onLookup} className="min-h-11 rounded-xl bg-cyan px-3 text-sm font-semibold text-bg">
            Read chain
          </button>
          {connected ? (
            <button type="button" onClick={onDisconnect} className="min-h-11 rounded-xl border border-line px-3 text-sm">
              Disconnect
            </button>
          ) : null}
        </div>
        {wallet ? (
          <div className="mt-3 text-sm">
            <p>
              {wallet.sol == null ? "SOL balance unavailable" : `${wallet.sol.toFixed(4)} SOL`}
              {wallet.sol != null && wallet.solPriceUsd ? ` · about ${money(wallet.sol * wallet.solPriceUsd)}` : ""} · {wallet.source}
            </p>
            <p className="text-muted">{wallet.holdings.length} token accounts with a balance. This is separate from the simulated book.</p>
            <ul className="mt-2 space-y-1 font-mono text-[11px] text-muted">
              {wallet.holdings.slice(0, 8).map((holding) => (
                <li key={holding.mint}>
                  {holding.symbol ?? holding.mint.slice(0, 4)} · {holding.amount}
                </li>
              ))}
            </ul>
            {wallet.errors.length ? <p className="mt-2 text-xs text-warn">{wallet.errors.join(" · ")}</p> : null}
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-3">
        <h2 className="text-sm font-semibold">Paper engine</h2>
        <label className="mt-3 block text-xs text-muted">
          Simulated position size (USD)
          <input
            type="number"
            min={0.5}
            max={25}
            step={0.5}
            defaultValue={settings?.positionUsd ?? 1}
            onBlur={(event) => onSave({ positionUsd: Number(event.target.value) })}
            className="mt-1 min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm text-fg"
          />
        </label>
        <label className="mt-3 flex min-h-11 items-center justify-between text-sm">
          Automatic simulated entries
          <input
            type="checkbox"
            checked={settings?.autoTrade !== false}
            onChange={(event) => onSave({ autoTrade: event.target.checked })}
          />
        </label>
        <label className="mt-3 block text-xs text-muted">
          Monitor interval (seconds)
          <input
            type="number"
            min={60}
            max={600}
            defaultValue={settings?.monitorSeconds ?? 90}
            onBlur={(event) => onSave({ monitorSeconds: Number(event.target.value) })}
            className="mt-1 min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm text-fg"
          />
        </label>
        <p className="mt-2 text-xs text-muted">
          Fee assumption {settings?.feeBps ?? 30} bps per side, plus slippage that widens when liquidity is thin. Model analysis is not called on this timer. Paper entries only.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Server credentials</h2>
        <p className="text-sm text-muted">
          Keys stay on the server. The browser only sees whether each one is set. Gemini is the primary free model. Groq and OpenRouter are optional free fallbacks. A paid model is never selected. Helius and Birdeye stay optional.
        </p>
        {(dash?.credentials ?? []).map((item) => (
          <div key={item.id} className="rounded-2xl border border-line bg-surface px-3 py-3">
            <div className="flex justify-between text-sm">
              <span>{item.label}</span>
              <span className={item.configured ? "text-good" : "text-warn"}>{item.configured ? "Configured" : "Not set"}</span>
            </div>
            <p className="mt-1 text-xs text-muted">{item.note}</p>
          </div>
        ))}
      </section>
    </div>
  );
}

type PhantomProvider = {
  isPhantom?: boolean;
  connect: () => Promise<{ publicKey: { toString(): string } }>;
  disconnect: () => Promise<void>;
};

function phantom(): PhantomProvider | null {
  if (typeof window === "undefined") return null;
  const host = window as unknown as { solana?: PhantomProvider; phantom?: { solana?: PhantomProvider } };
  const provider = host.phantom?.solana ?? host.solana;
  return provider?.isPhantom ? provider : null;
}
