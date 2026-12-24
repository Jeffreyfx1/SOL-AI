export const SOL_MINT = "So11111111111111111111111111111111111111112";

const PUBKEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isPublicKey(value: string): boolean {
  return PUBKEY.test(value);
}

/** Lamports to spend for a USD budget. Rejects dust and anything over 2 SOL. */
export function lamportsForUsd(usd: number, solPriceUsd: number): string | null {
  if (!(usd >= 0.5) || usd > 25) return null;
  if (!(solPriceUsd > 1)) return null;
  const sol = usd / solPriceUsd;
  if (!(sol >= 0.0005) || sol > 2) return null;
  const lamports = Math.floor(sol * 1_000_000_000);
  if (!Number.isSafeInteger(lamports) || lamports <= 0) return null;
  return String(lamports);
}

export function rawFromUi(amount: number, decimals: number): string | null {
  if (!(amount > 0) || !Number.isInteger(decimals) || decimals < 0 || decimals > 12) return null;
  const scale = 10 ** decimals;
  const raw = Math.round(amount * scale);
  if (!Number.isSafeInteger(raw) || raw <= 0) return null;
  return String(raw);
}

export function liveSlippageBps(liquidityUsd: number | null): number {
  if (liquidityUsd == null) return 200;
  if (liquidityUsd < 5_000) return 300;
  if (liquidityUsd < 20_000) return 150;
  if (liquidityUsd < 100_000) return 100;
  return 80;
}
