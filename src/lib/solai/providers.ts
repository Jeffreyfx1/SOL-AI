import type { MarketPacket } from "./types.ts";

type CacheEntry = { at: number; data: unknown };
const cache = new Map<string, CacheEntry>();
const CACHE_LIMIT = 24;

function remember(url: string, data: unknown): void {
  cache.delete(url);
  cache.set(url, { at: Date.now(), data });
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export type CredentialState = {
  id: string;
  label: string;
  configured: boolean;
  note: string;
};

export function credentialState(): CredentialState[] {
  const helius = Boolean(process.env.HELIUS_API_KEY);
  const birdeye = Boolean(process.env.BIRDEYE_API_KEY);
  return [
    {
      id: "helius",
      label: "Helius",
      configured: helius,
      note: helius
        ? "RPC, DAS asset lookup, and recent deployer transactions are enabled."
        : "Set HELIUS_API_KEY for RPC, getAsset, and deployer transaction history. Public RPC is the fallback and is rate limited.",
    },
    {
      id: "birdeye",
      label: "Birdeye",
      configured: birdeye,
      note: birdeye
        ? "Token overview is queried."
        : "Set BIRDEYE_API_KEY to add Birdeye overview. It is skipped when unset.",
    },
    {
      id: "dexscreener",
      label: "DexScreener",
      configured: true,
      note: "Public token profiles, boosts, and pair data. No key.",
    },
    {
      id: "jupiter",
      label: "Jupiter",
      configured: true,
      note: "Public quote and swap builder. The wallet signs the transaction. No Jupiter key.",
    },
    {
      id: "rugcheck",
      label: "Rugcheck",
      configured: true,
      note: "Public summary report. Danger items are hard rejects.",
    },
    {
      id: "gmgn",
      label: "GMGN",
      configured: false,
      note: "No documented public API key. This build does not call undocumented GMGN endpoints.",
    },
  ];
}

function rpcUrl(): { url: string; source: string } {
  const key = process.env.HELIUS_API_KEY;
  if (key) return { url: `https://mainnet.helius-rpc.com/?api-key=${key}`, source: "helius-rpc" };
  return { url: "https://api.mainnet-beta.solana.com", source: "solana-public-rpc" };
}

async function getJson(
  url: string,
  init?: RequestInit,
  timeoutMs = 9000,
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < 40_000) return { ok: true, data: hit.data };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: ctrl.signal,
      headers: { accept: "application/json", ...(init?.headers ?? {}) },
    });
    if (!res.ok) return { ok: false, error: `${new URL(url).host} HTTP ${res.status}` };
    const data = (await res.json()) as unknown;
    remember(url, data);
    return { ok: true, data };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `${new URL(url).host} ${message}` };
  } finally {
    clearTimeout(timer);
  }
}

export type DiscoveredMint = {
  mint: string;
  source: string;
  description: string | null;
  hasTwitter: boolean;
  hasWebsite: boolean;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

export async function discoverMints(): Promise<{ mints: DiscoveredMint[]; errors: string[] }> {
  const errors: string[] = [];
  const map = new Map<string, DiscoveredMint>();
  const feeds = [
    "https://api.dexscreener.com/token-profiles/latest/v1",
    "https://api.dexscreener.com/token-boosts/latest/v1",
  ];
  for (const url of feeds) {
    const res = await getJson(url);
    if (!res.ok) {
      errors.push(res.error);
      continue;
    }
    const rows = Array.isArray(res.data) ? res.data : [];
    for (const row of rows) {
      const rec = asRecord(row);
      if (!rec || rec.chainId !== "solana" || typeof rec.tokenAddress !== "string") continue;
      const links = Array.isArray(rec.links) ? rec.links : [];
      const hasTwitter = links.some((link) => asRecord(link)?.type === "twitter" || asRecord(link)?.type === "x");
      const hasWebsite = links.some((link) => {
        const item = asRecord(link);
        return item?.label === "Website" || item?.type === "website";
      });
      const prev = map.get(rec.tokenAddress);
      map.set(rec.tokenAddress, {
        mint: rec.tokenAddress,
        source: "dexscreener",
        description: typeof rec.description === "string" ? rec.description : prev?.description ?? null,
        hasTwitter: hasTwitter || Boolean(prev?.hasTwitter),
        hasWebsite: hasWebsite || Boolean(prev?.hasWebsite),
      });
    }
  }
  return { mints: [...map.values()].slice(0, 40), errors };
}

async function rpcCall(method: string, params: unknown[]): Promise<{ ok: true; data: unknown; source: string } | { ok: false; error: string }> {
  const { url, source } = rpcUrl();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch(url, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    if (!res.ok) return { ok: false, error: `${source} HTTP ${res.status}` };
    const body = (await res.json()) as { result?: unknown; error?: { message?: string } };
    if (body.error) return { ok: false, error: `${source} ${body.error.message ?? "rpc error"}` };
    return { ok: true, data: body.result, source };
  } catch (error) {
    return { ok: false, error: `${source} ${error instanceof Error ? error.message : String(error)}` };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendRawTransaction(
  base64: string,
): Promise<{ ok: true; signature: string } | { ok: false; error: string }> {
  const sent = await rpcCall("sendTransaction", [
    base64,
    { encoding: "base64", skipPreflight: false, preflightCommitment: "confirmed", maxRetries: 3 },
  ]);
  if (!sent.ok) return sent;
  if (typeof sent.data !== "string" || sent.data.length < 32) {
    return { ok: false, error: "RPC did not return a signature." };
  }
  return { ok: true, signature: sent.data };
}

export async function buildPacket(mint: string, seed?: DiscoveredMint): Promise<MarketPacket> {
  const sources: string[] = [];
  const sourceErrors: string[] = [];
  const packet: MarketPacket = {
    mint,
    symbol: "",
    name: "",
    priceUsd: null,
    liquidityUsd: null,
    volume24h: null,
    holders: null,
    buys24h: null,
    sells24h: null,
    marketCap: null,
    topHolderPct: null,
    devWallet: null,
    devBalancePct: null,
    devMigrations: null,
    devMints: null,
    mintAuthorityEnabled: null,
    freezeAuthorityEnabled: null,
    organicScore: null,
    organicLabel: null,
    createdAt: null,
    priceChange1h: null,
    liquidityChange24h: null,
    hasTwitter: seed?.hasTwitter ?? false,
    hasWebsite: seed?.hasWebsite ?? false,
    description: seed?.description ?? null,
    rugScoreNormalised: null,
    rugDangers: [],
    rugWarnings: [],
    pairAddress: null,
    dex: null,
    sources,
    sourceErrors,
    devHistoryNote: null,
  };

  const jup = await getJson(`https://lite-api.jup.ag/tokens/v2/search?query=${encodeURIComponent(mint)}`);
  if (!jup.ok) sourceErrors.push(jup.error);
  else {
    const rows = Array.isArray(jup.data) ? jup.data : [];
    const token = rows.map(asRecord).find((row) => row?.id === mint) ?? null;
    if (!token) sourceErrors.push("jupiter: mint not in search results");
    else {
      sources.push("jupiter");
      packet.symbol = typeof token.symbol === "string" ? token.symbol : packet.symbol;
      packet.name = typeof token.name === "string" ? token.name : packet.name;
      packet.priceUsd = num(token.usdPrice);
      packet.liquidityUsd = num(token.liquidity);
      packet.holders = num(token.holderCount) != null ? Math.round(num(token.holderCount)!) : null;
      packet.marketCap = num(token.mcap);
      packet.organicScore = num(token.organicScore);
      packet.organicLabel = typeof token.organicScoreLabel === "string" ? token.organicScoreLabel : null;
      packet.createdAt = typeof token.createdAt === "string" ? token.createdAt : null;
      packet.devWallet = typeof token.dev === "string" ? token.dev : null;
      if (typeof token.twitter === "string" && token.twitter) packet.hasTwitter = true;
      const audit = asRecord(token.audit);
      if (audit) {
        if (typeof audit.mintAuthorityDisabled === "boolean") packet.mintAuthorityEnabled = !audit.mintAuthorityDisabled;
        if (typeof audit.freezeAuthorityDisabled === "boolean") packet.freezeAuthorityEnabled = !audit.freezeAuthorityDisabled;
        packet.topHolderPct = num(audit.topHoldersPercentage);
        packet.devBalancePct = num(audit.devBalancePercentage);
        packet.devMigrations = num(audit.devMigrations) != null ? Math.round(num(audit.devMigrations)!) : null;
        packet.devMints = num(audit.devMints) != null ? Math.round(num(audit.devMints)!) : null;
      }
      const stats = asRecord(token.stats24h) ?? asRecord(token.stats6h);
      const stats1h = asRecord(token.stats1h);
      if (stats) {
        const buy = num(stats.buyVolume) ?? 0;
        const sell = num(stats.sellVolume) ?? 0;
        if (num(stats.buyVolume) != null || num(stats.sellVolume) != null) packet.volume24h = buy + sell;
        packet.buys24h = num(stats.numBuys) != null ? Math.round(num(stats.numBuys)!) : null;
        packet.sells24h = num(stats.numSells) != null ? Math.round(num(stats.numSells)!) : null;
        packet.liquidityChange24h = num(stats.liquidityChange);
      }
      if (stats1h) packet.priceChange1h = num(stats1h.priceChange);
    }
  }

  const pairs = await getJson(`https://api.dexscreener.com/token-pairs/v1/solana/${mint}`);
  if (!pairs.ok) sourceErrors.push(pairs.error);
  else if (Array.isArray(pairs.data) && pairs.data.length) {
    const best = pairs.data
      .map(asRecord)
      .filter((row): row is Record<string, unknown> => Boolean(row))
      .sort((a, b) => (num(asRecord(b.liquidity)?.usd) ?? 0) - (num(asRecord(a.liquidity)?.usd) ?? 0))[0];
    if (best) {
      sources.push("dexscreener");
      const base = asRecord(best.baseToken);
      if (!packet.symbol && typeof base?.symbol === "string") packet.symbol = base.symbol;
      if (!packet.name && typeof base?.name === "string") packet.name = base.name;
      packet.pairAddress = typeof best.pairAddress === "string" ? best.pairAddress : null;
      packet.dex = typeof best.dexId === "string" ? best.dexId : null;
      const dexPrice = num(best.priceUsd);
      if (packet.priceUsd == null) packet.priceUsd = dexPrice;
      const liq = num(asRecord(best.liquidity)?.usd);
      if (packet.liquidityUsd == null) packet.liquidityUsd = liq;
      const vol = num(asRecord(best.volume)?.h24);
      if (packet.volume24h == null) packet.volume24h = vol;
      const h24 = asRecord(asRecord(best.txns)?.h24);
      if (packet.buys24h == null && h24) {
        packet.buys24h = num(h24.buys) != null ? Math.round(num(h24.buys)!) : null;
        packet.sells24h = num(h24.sells) != null ? Math.round(num(h24.sells)!) : null;
      }
      const change = asRecord(best.priceChange);
      if (packet.priceChange1h == null) packet.priceChange1h = num(change?.h1);
      const info = asRecord(best.info);
      const socials = Array.isArray(info?.socials) ? info.socials : [];
      const websites = Array.isArray(info?.websites) ? info.websites : [];
      if (socials.some((s) => asRecord(s)?.type === "twitter")) packet.hasTwitter = true;
      if (websites.length) packet.hasWebsite = true;
    }
  } else sourceErrors.push("dexscreener: no pairs");

  const rug = await getJson(`https://api.rugcheck.xyz/v1/tokens/${mint}/report/summary`);
  if (!rug.ok) sourceErrors.push(rug.error);
  else {
    const body = asRecord(rug.data);
    if (body) {
      sources.push("rugcheck");
      packet.rugScoreNormalised = num(body.score_normalised);
      const risks = Array.isArray(body.risks) ? body.risks : [];
      for (const risk of risks) {
        const item = asRecord(risk);
        if (!item) continue;
        const name = typeof item.name === "string" ? item.name : "Unnamed risk";
        if (item.level === "danger") packet.rugDangers.push(name);
        else if (item.level === "warn" || item.level === "warning") packet.rugWarnings.push(name);
      }
    }
  }

  const mintInfo = await rpcCall("getAccountInfo", [mint, { encoding: "jsonParsed" }]);
  if (!mintInfo.ok) sourceErrors.push(mintInfo.error);
  else {
    const value = asRecord(mintInfo.data)?.value;
    const parsed = asRecord(asRecord(asRecord(value)?.data)?.parsed);
    const info = asRecord(parsed?.info);
    if (parsed?.type === "mint" && info) {
      sources.push(mintInfo.source);
      packet.mintAuthorityEnabled = info.mintAuthority != null;
      packet.freezeAuthorityEnabled = info.freezeAuthority != null;
    } else sourceErrors.push(`${mintInfo.source}: account is not a parsed mint`);
  }

  if (process.env.BIRDEYE_API_KEY) {
    const overview = await getJson(
      `https://public-api.birdeye.so/defi/token_overview?address=${mint}`,
      { headers: { "X-API-KEY": process.env.BIRDEYE_API_KEY, "x-chain": "solana" } },
    );
    if (!overview.ok) sourceErrors.push(overview.error);
    else {
      const data = asRecord(asRecord(overview.data)?.data);
      if (data) {
        sources.push("birdeye");
        if (packet.priceUsd == null) packet.priceUsd = num(data.price);
        if (packet.liquidityUsd == null) packet.liquidityUsd = num(data.liquidity);
        if (packet.holders == null && num(data.holder) != null) packet.holders = Math.round(num(data.holder)!);
      }
    }
  }

  if (process.env.HELIUS_API_KEY) {
    const asset = await rpcCall("getAsset", [{ id: mint }]);
    if (asset.ok) sources.push("helius-das");
    else sourceErrors.push(asset.error);
    if (packet.devWallet) {
      const key = process.env.HELIUS_API_KEY;
      const tx = await getJson(
        `https://api.helius.xyz/v0/addresses/${packet.devWallet}/transactions?api-key=${key}&limit=8`,
      );
      if (!tx.ok) sourceErrors.push(tx.error);
      else if (Array.isArray(tx.data)) {
        sources.push("helius-address-txs");
        const types = tx.data.map((row) => asRecord(row)?.type).filter((t): t is string => typeof t === "string");
        packet.devHistoryNote = types.length
          ? `Helius returned ${types.length} recent transactions: ${types.join(", ")}.`
          : "Helius returned no recent transactions for the deployer.";
      }
    }
  } else if (packet.devWallet) {
    packet.devHistoryNote = null;
  }

  return packet;
}

export type WalletHolding = {
  mint: string;
  amount: number;
  decimals: number;
  raw: string;
  symbol: string | null;
};

export async function readWallet(address: string): Promise<{
  address: string;
  sol: number | null;
  solPriceUsd: number | null;
  holdings: WalletHolding[];
  errors: string[];
  source: string;
}> {
  const errors: string[] = [];
  const balance = await rpcCall("getBalance", [address]);
  let sol: number | null = null;
  let source = "solana-public-rpc";
  if (!balance.ok) errors.push(balance.error);
  else {
    source = balance.source;
    const value = num(asRecord(balance.data)?.value);
    sol = value == null ? null : value / 1_000_000_000;
  }

  const holdings: WalletHolding[] = [];
  const programs = [
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
  ];
  for (const programId of programs) {
    const accounts = await rpcCall("getTokenAccountsByOwner", [
      address,
      { programId },
      { encoding: "jsonParsed" },
    ]);
    if (!accounts.ok) {
      errors.push(accounts.error);
      continue;
    }
    source = accounts.source;
    const value = asRecord(accounts.data)?.value;
    const rows = Array.isArray(value) ? value : [];
    for (const row of rows) {
      const info = asRecord(asRecord(asRecord(asRecord(row)?.account)?.data)?.parsed)?.info;
      const parsed = asRecord(info);
      const tokenAmount = asRecord(parsed?.tokenAmount);
      const amount = num(tokenAmount?.uiAmount);
      const raw = typeof tokenAmount?.amount === "string" ? tokenAmount.amount : null;
      const mint = typeof parsed?.mint === "string" ? parsed.mint : null;
      if (!mint || amount == null || amount <= 0 || !raw || !/^\d+$/.test(raw)) continue;
      holdings.push({
        mint,
        amount,
        raw,
        decimals: num(tokenAmount?.decimals) != null ? Math.round(num(tokenAmount?.decimals)!) : 0,
        symbol: null,
      });
    }
  }

  const solMint = "So11111111111111111111111111111111111111112";
  const price = await getJson(`https://lite-api.jup.ag/tokens/v2/search?query=${solMint}`);
  let solPriceUsd: number | null = null;
  if (price.ok && Array.isArray(price.data)) {
    const row = price.data.map(asRecord).find((item) => item?.id === solMint);
    solPriceUsd = num(row?.usdPrice);
  } else if (!price.ok) errors.push(price.error);

  const priced = holdings.slice(0, 12);
  if (priced.length) {
    const q = priced.map((h) => h.mint).join(",");
    const meta = await getJson(`https://lite-api.jup.ag/tokens/v2/search?query=${encodeURIComponent(priced[0]!.mint)}`);
    if (meta.ok && Array.isArray(meta.data)) {
      const byId = new Map(meta.data.map(asRecord).filter((r): r is Record<string, unknown> => Boolean(r?.id)).map((r) => [String(r.id), r]));
      for (const holding of holdings) {
        const row = byId.get(holding.mint);
        if (row && typeof row.symbol === "string") holding.symbol = row.symbol;
      }
    }
    void q;
  }

  return { address, sol, solPriceUsd, holdings: holdings.slice(0, 30), errors, source };
}
