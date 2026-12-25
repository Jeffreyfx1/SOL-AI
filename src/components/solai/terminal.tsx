import { Link } from "@tanstack/react-router";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Spider } from "@/components/solai/spider";
import { OPERATOR_EMAIL } from "@/lib/solai/access";
import { nextAutoTrade } from "@/lib/solai/math";
import { authClient, signOut } from "@/lib/auth/client";
import {
  analyseToken,
  clearNotes,
  fetchDashboard,
  fetchToken,
  prepareLiveSwap,
  readChainWallet,
  recordLiveFill,
  saveSettings,
  scanNow,
  submitSignedTransaction,
} from "@/lib/solai/api";
import {
  clearMyWallet,
  deleteMyAccount,
  markMyNotes,
  myDesk,
  myFills,
  saveMyPrefs,
  saveMyWallet,
  setMyWatch,
} from "@/lib/solai/account-api";
import {
  connectInjected,
  consumePhantomReturn,
  disconnectWallet,
  injectedWallet,
  openInsidePhantom,
  reconnectTrusted,
  rememberPending,
  signSwap,
  startPhantomConnect,
  takePending,
} from "@/lib/solai/wallet-client";

type Dash = Awaited<ReturnType<typeof fetchDashboard>>;
type Detail = Awaited<ReturnType<typeof fetchToken>>;
type Wallet = Awaited<ReturnType<typeof readChainWallet>>;
type Account = Awaited<ReturnType<typeof myDesk>>;
type Fill = Awaited<ReturnType<typeof myFills>>[number];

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

function isApproved(decision: string | null | undefined): boolean {
  return decision === "APPROVED FOR SIMULATION" || decision === "APPROVED";
}

function decisionLabel(decision: string | null | undefined): string {
  if (isApproved(decision)) return "APPROVED";
  return decision ?? "Unscored";
}

function tone(decision: string | null | undefined): string {
  if (isApproved(decision)) return "text-good";
  if (decision === "REJECTED") return "text-bad";
  if (decision === "WATCHLIST") return "text-warn";
  return "text-muted";
}

function autoStamp(key: string): number {
  try {
    const raw = sessionStorage.getItem("solai-auto");
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    return Number(map[key] ?? 0);
  } catch {
    return 0;
  }
}

function markAuto(key: string) {
  try {
    const raw = sessionStorage.getItem("solai-auto");
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[key] = Date.now();
    sessionStorage.setItem("solai-auto", JSON.stringify(map));
  } catch {
    /* The cooldown is a convenience. A missing store must not block the swap. */
  }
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
  const [walletName, setWalletName] = useState<string | null>(null);
  const [readingAgent, setReadingAgent] = useState("SCANNER");
  const [mintInput, setMintInput] = useState(focusMint ?? "");
  const [analysisNote, setAnalysisNote] = useState<string | null>(null);
  const [charts, setCharts] = useState(false);
  const [browser, setBrowser] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [fills, setFills] = useState<Fill[]>([]);
  const leaving = useRef(false);

  async function refreshAccount() {
    try {
      const desk = await myDesk();
      setAccount(desk);
      setAddress((current) => current || (desk.ok ? (desk.wallet ?? "") : current));
      if (desk.ok) setFills(await myFills());
    } catch {
      /* Shared market data still loads if the account tables are unavailable. */
    }
  }

  async function load() {
    try {
      const next = await fetchDashboard();
      setDash(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dashboard request failed");
    }
    await refreshAccount();
  }

  async function attachWallet(next: string, name: string) {
    setAddress(next);
    setConnected(true);
    setWalletName(name);
    setWallet(await readChainWallet({ data: { address: next } }));
    const saved = await saveMyWallet({ data: { address: next } }).catch(() => ({
      ok: false as const,
      error: "The public address was not saved to this account.",
    }));
    if (!saved.ok) setError(saved.error);
    await refreshAccount();
  }

  useEffect(() => {
    setCharts(true);
    setBrowser(true);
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
    let cancel = false;
    void (async () => {
      const returned = consumePhantomReturn();
      if (returned.kind === "error") setError(returned.message);
      if (returned.kind === "connected") {
        await attachWallet(returned.address, "Phantom");
      }
      if (returned.kind === "signed") {
        const pending = takePending();
        const sent = await submitSignedTransaction({ data: { transaction: returned.transaction } });
        if (!sent.ok) setError(sent.error);
        else if (pending) {
          await recordLiveFill({
            data: {
              signature: sent.signature,
              mint: pending.mint,
              symbol: pending.symbol,
              side: pending.side,
              amountUsd: pending.amountUsd,
              price: pending.price,
              slippageBps: pending.slippageBps,
            },
          });
          const stored = sessionStorage.getItem("solai.wallet");
          if (stored) await attachWallet(stored, "Phantom");
          await load();
        }
      }
      if (returned.kind === "ignore") {
        const trusted = await reconnectTrusted();
        if (!cancel && trusted) await attachWallet(trusted, injectedWallet()?.name ?? "Wallet");
      }
    })();
    return () => {
      cancel = true;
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

  async function connect() {
    setError(null);
    try {
      if (injectedWallet()) {
        const next = await connectInjected();
        await attachWallet(next, injectedWallet()?.name ?? "Wallet");
        return;
      }
      startPhantomConnect();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Wallet connection failed");
    }
  }

  async function disconnect() {
    await disconnectWallet();
    await clearMyWallet().catch(() => undefined);
    setConnected(false);
    setWallet(null);
    setWalletName(null);
    setAddress("");
    sessionStorage.removeItem("solai-live");
    await refreshAccount();
  }

  async function trade(side: "BUY" | "SELL", mint: string, symbol: string, price: number | null, sellRaw?: string): Promise<boolean> {
    if (!address) {
      setError("Connect a wallet first. The swap stays in your wallet until you approve it.");
      return false;
    }
    setBusy(true);
    setError(null);
    try {
      const built = await prepareLiveSwap({
        data: { side, mint, userPublicKey: address, sellRaw },
      });
      if (!built.ok) {
        setError(built.error);
        return false;
      }
      const impact = Number(built.priceImpactPct);
      if (Number.isFinite(impact) && impact > 0.15) {
        setError(`Price impact is ${(impact * 100).toFixed(1)}%. Swap cancelled.`);
        return false;
      }
      rememberPending({
        side,
        mint,
        symbol: built.symbol || symbol,
        amountUsd: built.amountUsd,
        price: built.price ?? price,
        slippageBps: built.slippageBps,
        outAmount: built.outAmount,
      });
      const signed = await signSwap(built.transaction);
      if (signed.mode === "redirect") {
        leaving.current = true;
        return true;
      }
      takePending();
      await recordLiveFill({
        data: {
          signature: signed.signature,
          mint,
          symbol: built.symbol || symbol,
          side,
          amountUsd: built.amountUsd,
          price: built.price ?? price,
          slippageBps: built.slippageBps,
        },
      });
      setWallet(await readChainWallet({ data: { address } }));
      await load();
      setAnalysisNote(`${side} sent. ${signed.signature}`);
      return true;
    } catch (err) {
      takePending();
      setError(err instanceof Error ? err.message : "Swap failed before it was sent");
      return false;
    } finally {
      setBusy(false);
    }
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

  const operator =
    account?.ok === true && (account.profile.email ?? "").trim().toLowerCase() === OPERATOR_EMAIL;
  const automatic = operator && connected;
  const autoLock = useRef(false);

  useEffect(() => {
    if (!automatic || busy || leaving.current || autoLock.current || !dash || !wallet) return;
    const action = nextAutoTrade({
      tokens: dash.tokens.map((token) => ({
        mint: token.mint,
        symbol: token.symbol,
        decision: token.last_decision,
        price: token.price_usd,
        liquidity: token.liquidity_usd,
      })),
      holdings: wallet.holdings.map((holding) => ({ mint: holding.mint, amount: holding.amount, raw: holding.raw })),
      buys: fills.filter((row) => row.side === "BUY").map((row) => ({ mint: row.mint, costUsd: Number(row.amount_usd) })),
    });
    if (!action) return;
    const key = `${action.side}:${action.mint}`;
    if (Date.now() - autoStamp(key) < 90_000) return;
    markAuto(key);
    autoLock.current = true;
    void trade(action.side, action.mint, action.symbol, action.price, action.sellRaw)
      .then((sent) => {
        if (sent) setAnalysisNote(`${action.side} sent from the tentacle decision (${action.reason}).`);
      })
      .finally(() => {
        autoLock.current = false;
      });
  }, [automatic, busy, dash, wallet, fills]);

  const animated = dash?.settings.animated !== false;
  const symbols = (dash?.tokens ?? []).map((token) => token.symbol).filter(Boolean).slice(0, 4);
  const liveBuys = new Set(fills.filter((row) => row.side === "BUY").map((row) => row.mint));
  const heldMints = new Set((wallet?.holdings ?? []).map((holding) => holding.mint));
  const openLive = (dash?.tokens ?? []).find((token) => liveBuys.has(token.mint) && heldMints.has(token.mint));
  const nextApproved = (dash?.tokens ?? []).find(
    (token) => isApproved(token.last_decision) && !liveBuys.has(token.mint) && !heldMints.has(token.mint),
  );
  const chartToken = openLive ?? nextApproved ?? (dash?.tokens ?? []).find((token) => isApproved(token.last_decision)) ?? null;
  const livePnl = fills
    .filter((row) => row.side === "SELL" && row.pnl_usd != null)
    .reduce((sum, row) => sum + Number(row.pnl_usd), 0);
  const watching = account?.ok ? account.watchlist.includes(detail?.found ? detail.token.mint : "") : false;

  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/" className="flex items-center gap-2">
            <img src="/favicon.svg" alt="" className="h-8 w-8" />
            <div>
              <div className="text-sm font-semibold tracking-[0.18em] text-cyan">SOL-AI</div>
              <div className="font-mono text-[10px] text-cyan">LIVE WALLET</div>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <span className={`font-mono text-[11px] ${dash?.live.lastError ? "text-bad" : "text-good"}`}>
              {dash?.live.busy ? "Scanning" : dash?.live.lastError ? "Degraded" : "Online"}
            </span>
            <button
              type="button"
              onClick={() => void connect()}
              className="min-h-11 rounded-full border border-violet/50 px-3 text-xs text-violet"
            >
              {connected ? `${walletName ?? "Wallet"} linked` : "Connect wallet"}
            </button>
            <button
              type="button"
              onClick={() => void signOut("/")}
              className="min-h-11 rounded-full border border-line px-3 text-xs text-muted"
            >
              Log out
            </button>
            {account?.ok && account.profile.role === "administrator" ? (
              <Link to="/admin" className="min-h-11 rounded-full border border-line px-3 py-3 text-xs text-cyan">
                Admin
              </Link>
            ) : null}
            {browser && !injectedWallet() ? (
              <button
                type="button"
                onClick={() => openInsidePhantom()}
                className="min-h-11 rounded-full border border-line px-3 text-xs text-muted"
              >
                Open in Phantom
              </button>
            ) : null}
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
        {account && !account.ok ? (
          <p className="mb-3 rounded-xl border border-bad/40 bg-surface px-3 py-2 text-sm text-bad">{account.error}</p>
        ) : null}
        {account?.ok && account.maintenance ? (
          <p className="mb-3 rounded-xl border border-warn/40 bg-surface px-3 py-2 text-sm text-warn">Maintenance mode is on. Discovery may pause.</p>
        ) : null}
        {account?.ok && account.announcement ? (
          <p className="mb-3 rounded-xl border border-line bg-surface px-3 py-2 text-sm">{account.announcement}</p>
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
          <Spider active={dash?.live.activeAgents ?? []} animated={animated} symbols={symbols} onFocus={setReadingAgent} />
          <p className="mt-1 text-sm text-muted">
            {dash?.agents.find((agent) => agent.agent === readingAgent)?.explanation ?? "Waiting for that agent's report."}
          </p>
          <p className="mt-2 font-mono text-[11px] text-muted">
            {dash?.live.lastCycleAt ? `Last cycle ${new Date(dash.live.lastCycleAt).toLocaleTimeString()}` : "Waiting for the first cycle"}
            {dash?.live.lastError ? ` · ${dash.live.lastError}` : ""}
          </p>
        </section>

        <section className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          <Stat label="Wallet SOL" value={wallet?.sol == null ? "—" : wallet.sol.toFixed(4)} hint={connected ? walletName ?? "Phantom" : "Not connected"} />
          <Stat label="Live P/L" value={money(livePnl)} hint="Closed on-chain sells" tone={livePnl >= 0 ? "text-good" : "text-bad"} />
          <Stat label="Reading" value={readingAgent.replaceAll("_", " ").split(" ")[0] ?? "Scanner"} hint="Tentacles advance the queue" />
          <Stat label="Approved" value={String((dash?.tokens ?? []).filter((token) => isApproved(token.last_decision)).length)} hint={`${dash?.tokens.length ?? 0} discovered`} />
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
          {tab === "Overview" ? (
            <Overview
              dash={dash}
              chartToken={chartToken}
              connected={connected}
              operator={operator}
              automatic={automatic}
              reading={dash?.agents.find((agent) => agent.agent === readingAgent) ?? null}
              onScan={() => void scanNow().then(setDash)}
            />
          ) : null}
          {tab === "Discover" ? (
            <Discover
              dash={dash}
              detail={detail}
              mintInput={mintInput}
              setMintInput={setMintInput}
              busy={busy}
              analysisNote={analysisNote}
              onOpen={(mint) => void openMint(mint)}
              onBuy={
                detail?.found
                  ? () => void trade("BUY", detail.token.mint, detail.token.symbol || "Token", packetPrice(detail))
                  : undefined
              }
              onSell={
                detail?.found
                  ? () => {
                      const holding = wallet?.holdings.find((item) => item.mint === detail.token.mint);
                      if (!holding) {
                        setError("That mint is not in the connected wallet.");
                        return;
                      }
                      void trade("SELL", holding.mint, detail.token.symbol || holding.symbol || "Token", packetPrice(detail), holding.raw);
                    }
                  : undefined
              }
              canTrade={connected}
              onAnalyse={() => void analyse()}
              watched={watching}
              onWatch={
                detail?.found
                  ? () =>
                      void setMyWatch({ data: { mint: detail.token.mint, on: !watching } }).then(() => refreshAccount())
                  : undefined
              }
            />
          ) : null}
          {tab === "Agents" ? <Agents dash={dash} /> : null}
          {tab === "Book" ? <Book fills={fills} wallet={wallet} /> : null}
          {tab === "History" ? <History dash={dash} charts={charts} fills={fills} /> : null}
          {tab === "Backtest" ? <Backtest dash={dash} /> : null}
          {tab === "Log" ? (
            <Log
              dash={dash}
              notes={account?.ok ? account.notifications : []}
              onRead={() => void markMyNotes().then(() => refreshAccount())}
              onClearShared={() => void clearNotes().then(() => load())}
            />
          ) : null}
          {tab === "Settings" ? (
            <SettingsPanel
              dash={dash}
              address={address}
              setAddress={setAddress}
              wallet={wallet}
              connected={connected}
              busy={busy}
              account={account}
              onLookup={() => void lookup()}
              onDisconnect={() => void disconnect()}
              onSave={(patch) => void saveSettings({ data: patch }).then(() => load())}
              onPrefs={(patch) => void saveMyPrefs({ data: patch }).then(() => refreshAccount())}
              onDelete={() =>
                void deleteMyAccount().then(() => {
                  void signOut("/");
                })
              }
            />
          ) : null}
        </section>
      </main>
    </div>
  );
}

function equityPoints(dash: Dash | null): { t: string; equity: number }[] {
  const rows = dash && Array.isArray(dash.equity) ? dash.equity : [];
  const points: { t: string; equity: number }[] = [];
  for (const point of rows) {
    if (!point) continue;
    const equity = Number(point.equity);
    const stamp = typeof point.t === "string" ? point.t : "";
    if (typeof stamp !== "string" || !stamp || !Number.isFinite(equity)) continue;
    points.push({ t: stamp, equity });
  }
  return points;
}

class ChartBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  render() {
    if (this.state.failed) {
      return (
        <p className="p-4 text-sm text-warn">
          The chart could not be drawn. Balances, agents, and wallet controls are still available.
        </p>
      );
    }
    return this.props.children;
  }
}

function EquityChart({
  dash,
  ready,
  stroke,
  empty,
}: {
  dash: Dash | null;
  ready: boolean;
  stroke: string;
  empty: string;
}) {
  if (!dash) return <p className="p-4 text-sm text-muted">Loading ledger…</p>;
  if (!ready) return <p className="p-4 text-sm text-muted">Preparing the chart…</p>;
  const series = equityPoints(dash);
  if (series.length < 2) return <p className="p-4 text-sm text-muted">{empty}</p>;
  return (
    <ChartBoundary>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={series}>
          <XAxis dataKey="t" hide />
          <YAxis hide domain={["auto", "auto"]} />
          <Tooltip
            contentStyle={{ background: "#101826", border: "1px solid #243246", fontSize: 12 }}
            formatter={(value) => [money(Number(value)), "Ledger equity"]}
          />
          <Area dataKey="equity" stroke={stroke} fill={`${stroke}22`} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </ChartBoundary>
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

function LiveMintChart({ mint, symbol }: { mint: string | null; symbol: string }) {
  if (!mint) {
    return <p className="p-4 text-sm text-muted">No approved memecoin yet. The nine agents are still scanning. Rejected coins are not charted.</p>;
  }
  const src = `https://dexscreener.com/solana/${encodeURIComponent(mint)}?embed=1&theme=dark&trades=0&info=0&chartLeftToolbar=0&chartTheme=dark`;
  return <iframe title={`${symbol} live chart`} src={src} className="h-full w-full rounded-xl border-0 bg-bg" />;
}

function Overview({
  dash,
  chartToken,
  connected,
  operator,
  automatic,
  reading,
  onScan,
}: {
  dash: Dash | null;
  chartToken: Dash["tokens"][number] | null;
  connected: boolean;
  operator: boolean;
  automatic: boolean;
  reading: Dash["agents"][number] | null;
  onScan: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{chartToken ? `${chartToken.symbol || "Token"} live` : "Live terminal"}</h2>
        <button type="button" onClick={onScan} className="min-h-11 rounded-full bg-violet px-3 text-xs text-bg">
          Scan now
        </button>
      </div>
      <p className="text-sm text-muted">
        {chartToken
          ? `${decisionLabel(chartToken.last_decision)} · ${chartToken.mint.slice(0, 4)}…${chartToken.mint.slice(-4)}. ${
              automatic
                ? "The tentacles buy an approval and sell a rejection, a 40% gain, or a 25% loss. Phantom still has to approve the signature."
                : "The tentacles read each agent. Nothing is signed unless you press Buy."
            }`
          : automatic
            ? "Discovery keeps running. The first approval is bought while this wallet stays connected."
            : "Discovery keeps running. The first approved memecoin opens here."}
      </p>
      {reading ? (
        <article className="rounded-2xl border border-line bg-surface px-3 py-3">
          <div className="font-mono text-[10px] uppercase tracking-wide text-cyan">{reading.agent}</div>
          <p className="mt-1 text-sm">{reading.explanation}</p>
        </article>
      ) : null}
      <div className="h-80 overflow-hidden rounded-2xl border border-line bg-surface">
        <LiveMintChart mint={chartToken?.mint ?? null} symbol={chartToken?.symbol || "Token"} />
      </div>
      {!connected ? (
        <p className="text-sm text-muted">
          {operator
            ? "Connect Phantom. An approval is then bought and a rejection, 40% gain, or 25% loss is sold. Phantom still approves each signature. No seed phrase is ever requested."
            : "Connect Phantom to read the SOL balance. This account does not sign unless you press Buy or Sell. No seed phrase is ever requested."}
        </p>
      ) : automatic ? (
        <p className="text-sm text-cyan">Operator wallet connected. The tentacles can send the next buy or sell.</p>
      ) : null}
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

function packetPrice(detail: Detail): number | null {
  return detail.found ? detail.snapshots[0]?.packet?.priceUsd ?? null : null;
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
  onBuy,
  onSell,
  canTrade,
  watched,
  onWatch,
}: {
  dash: Dash | null;
  detail: Detail | null;
  mintInput: string;
  setMintInput: (value: string) => void;
  busy: boolean;
  analysisNote: string | null;
  onOpen: (mint: string) => void;
  onAnalyse: () => void;
  onBuy?: () => void;
  onSell?: () => void;
  canTrade: boolean;
  watched: boolean;
  onWatch?: () => void;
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
              <span className={`font-mono text-[11px] ${tone(token.last_decision)}`}>{decisionLabel(token.last_decision)}</span>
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
                {decisionLabel(detail.decisions[0].decision)}
              </h3>
              <ul className="mt-1 list-disc pl-4 text-sm text-muted">
                {detail.decisions[0].reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" disabled={busy || !onWatch} onClick={onWatch} className="min-h-11 flex-1 rounded-xl border border-line px-3 text-sm">
              {watched ? "Remove from watchlist" : "Add to watchlist"}
            </button>
            <button type="button" disabled={busy || !canTrade || !onBuy} onClick={onBuy} className="min-h-11 flex-1 rounded-xl bg-cyan px-3 text-sm font-semibold text-bg">
              {canTrade ? "Buy with SOL" : "Connect a wallet to buy"}
            </button>
            <button type="button" disabled={busy || !canTrade || !onSell} onClick={onSell} className="min-h-11 flex-1 rounded-xl border border-line px-3 text-sm">
              Sell wallet balance
            </button>
          </div>
          <p className="text-xs text-muted">Buy size is the position setting, capped at $25 and 2 SOL. Phantom, Solflare, or Backpack must approve the Jupiter transaction. This spends real mainnet funds.</p>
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

function Book({ fills, wallet }: { fills: Fill[]; wallet: Wallet | null }) {
  const liveBuys = fills.filter((trade) => trade.side === "BUY");
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Open risk is whatever this Phantom wallet holds. A sell sends that mint back to SOL only after you approve it.</p>
      {(wallet?.holdings ?? []).map((holding) => {
        const buy = liveBuys.find((trade) => trade.mint === holding.mint);
        return (
          <div key={holding.mint} className="rounded-2xl border border-line bg-surface px-3 py-3">
            <div className="flex justify-between">
              <span className="font-semibold">{holding.symbol ?? holding.mint.slice(0, 4)}</span>
              <span className="font-mono text-sm">{holding.amount}</span>
            </div>
            <p className="font-mono text-[11px] text-muted">
              {buy ? `Recorded buy ${money(Number(buy.amount_usd))} · quote ${px(Number(buy.price))}` : "In the wallet. Not recorded as a buy on this account."}
            </p>
          </div>
        );
      })}
      {!wallet?.holdings.length ? <p className="text-sm text-muted">No token balance yet. Connect Phantom, then press Buy and approve the signature.</p> : null}
    </div>
  );
}

function History({ dash, charts, fills }: { dash: Dash | null; charts: boolean; fills: Fill[] }) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted">Rows below were signed in your wallet and stored on this account. The curve is an archived simulation book, not your Phantom balance.</p>
      {charts ? (
        <div className="h-36 rounded-2xl border border-line bg-surface p-2">
          <EquityChart
            dash={dash}
            ready={charts}
            stroke="#9b6dff"
            empty="Not enough equity points for a history chart yet."
          />
        </div>
      ) : (
        <p className="text-sm text-muted">Preparing the history chart…</p>
      )}
      {fills.map((trade) => (
        <article key={trade.id} className="rounded-2xl border border-line bg-surface px-3 py-3 text-sm">
          <div className="flex justify-between">
            <span>
              {trade.side} {trade.symbol}
            </span>
            <span className="font-mono">{money(Number(trade.amount_usd))}</span>
          </div>
          <p className="font-mono text-[11px] text-muted">
            Quote {px(Number(trade.price))}
            {trade.pnl_usd != null ? ` · P/L ${money(Number(trade.pnl_usd))}` : ""} · on-chain
          </p>
          {trade.reason ? (
            <a className="text-xs text-cyan" href={trade.reason} target="_blank" rel="noreferrer">
              Solscan
            </a>
          ) : null}
        </article>
      ))}
      {!fills.length ? <p className="text-sm text-muted">No verified fills on this account yet.</p> : null}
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
          <div className={`text-sm font-semibold ${tone(row.decision)}`}>{decisionLabel(row.decision)}</div>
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

function Log({
  dash,
  notes,
  onRead,
  onClearShared,
}: {
  dash: Dash | null;
  notes: { id: number; kind: string; message: string; read_at: string | null }[];
  onRead: () => void;
  onClearShared: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Your notifications</h2>
        <button type="button" onClick={onRead} className="min-h-11 text-xs text-cyan">
          Mark read
        </button>
      </div>
      {notes.map((note) => (
        <p key={note.id} className={`text-sm ${note.read_at ? "text-muted" : "text-fg"}`}>
          <span className="font-mono text-[10px] text-cyan">{note.kind}</span> {note.message}
        </p>
      ))}
      {!notes.length ? <p className="text-sm text-muted">No personal alerts yet. Approvals and rejections arrive here when your preferences allow them.</p> : null}
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Shared tape</h2>
        <button type="button" onClick={onClearShared} className="min-h-11 text-xs text-muted">
          Clear shared notes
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
  account,
  onLookup,
  onDisconnect,
  onSave,
  onPrefs,
  onDelete,
}: {
  dash: Dash | null;
  address: string;
  setAddress: (value: string) => void;
  wallet: Wallet | null;
  connected: boolean;
  busy: boolean;
  account: Account | null;
  onLookup: () => void;
  onDisconnect: () => void;
  onSave: (patch: { animated?: boolean }) => void;
  onPrefs: (patch: {
    displayName?: string;
    notifyApprovals?: boolean;
    notifyRejections?: boolean;
    notifyRisk?: boolean;
    notifyMarket?: boolean;
  }) => void;
  onDelete: () => void;
}) {
  const settings = dash?.settings;
  const profile = account?.ok ? account.profile : null;
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [passwordNote, setPasswordNote] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-line bg-surface p-3">
        <h2 className="text-sm font-semibold">Account</h2>
        <p className="mt-1 text-sm text-muted">
          {profile?.email ?? "Signed in"} · {profile?.role ?? "user"} · {profile?.status ?? "active"}
        </p>
        <label className="mt-3 block text-xs text-muted">
          Display name
          <input
            defaultValue={profile?.displayName ?? ""}
            onBlur={(event) => onPrefs({ displayName: event.target.value })}
            className="mt-1 min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm text-fg"
          />
        </label>
        <div className="mt-3 grid gap-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" defaultChecked={profile?.notifyApprovals !== false} onChange={(event) => onPrefs({ notifyApprovals: event.target.checked })} />
            Approvals
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" defaultChecked={profile?.notifyRejections !== false} onChange={(event) => onPrefs({ notifyRejections: event.target.checked })} />
            Rejections
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" defaultChecked={profile?.notifyRisk !== false} onChange={(event) => onPrefs({ notifyRisk: event.target.checked })} />
            Risk and watchlist decisions
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" defaultChecked={profile?.notifyMarket === true} onChange={(event) => onPrefs({ notifyMarket: event.target.checked })} />
            Market notices
          </label>
        </div>
        {account?.ok ? (
          <ul className="mt-3 space-y-1 font-mono text-[11px] text-muted">
            {account.watchlist.map((mint) => (
              <li key={mint}>{mint}</li>
            ))}
            {!account.watchlist.length ? <li>Watchlist is empty.</li> : null}
          </ul>
        ) : null}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-3">
        <h2 className="text-sm font-semibold">Password</h2>
        <p className="mt-1 text-xs text-muted">Reset email is not sent. Change the password here with the current one. Verification mail is also not configured.</p>
        <div className="mt-3 space-y-2">
          <input type="password" autoComplete="current-password" placeholder="Current password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm" />
          <input type="password" autoComplete="new-password" minLength={8} placeholder="New password" value={nextPassword} onChange={(event) => setNextPassword(event.target.value)} className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm" />
          <button
            type="button"
            className="min-h-11 rounded-xl border border-line px-3 text-sm"
            onClick={() =>
              void authClient.changePassword({ currentPassword, newPassword: nextPassword, revokeOtherSessions: true }).then((result) => {
                setPasswordNote(result.error ? (result.error.message ?? "Password was not changed.") : "Password updated.");
                if (!result.error) {
                  setCurrentPassword("");
                  setNextPassword("");
                }
              })
            }
          >
            Change password
          </button>
          {passwordNote ? <p className="text-xs text-muted">{passwordNote}</p> : null}
        </div>
        <button
          type="button"
          className="mt-4 min-h-11 text-sm text-bad"
          onClick={() => {
            if (window.confirm("Delete this account and its watchlist, wallet link, and notifications? This does not touch the wallet itself.")) onDelete();
          }}
        >
          Delete account
        </button>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-3">
        <h2 className="text-sm font-semibold">Wallet</h2>
        <p className="mt-1 text-sm text-muted">
          Connect uses Phantom, Solflare, or Backpack when the browser has one. On iPhone, use Open in Phantom, then connect again inside that browser. This app never asks for a recovery phrase or private key. You approve each swap. The public address is stored on this account only.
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
            <p className="text-muted">{wallet.holdings.length} token accounts with a balance. Sell only sends a mint you already hold.</p>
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
        <h2 className="text-sm font-semibold">Scanner</h2>
        <p className="mt-1 text-xs text-muted">
          The tentacles read every agent on their own. On the operator account a connected wallet buys an approval and sells a rejection or an exit. Other accounts press Buy or Sell. The scan interval is {settings?.monitorSeconds ?? 90}s and only an administrator can change it.
        </p>
        <button type="button" className="mt-3 min-h-11 text-xs text-cyan" onClick={() => onSave({ animated: settings?.animated === false })}>
          {settings?.animated === false ? "Turn animation on" : "Animation follows the header toggle"}
        </button>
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
