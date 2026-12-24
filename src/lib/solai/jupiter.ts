import { SOL_MINT } from "./swap-math.ts";

export type BuiltSwap = {
  transaction: string;
  inAmount: string;
  outAmount: string;
  priceImpactPct: string;
  slippageBps: number;
  inputMint: string;
  outputMint: string;
};

async function readJson(url: string, init?: RequestInit): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    const data = (await res.json().catch(() => null)) as unknown;
    if (!res.ok) {
      const record = data && typeof data === "object" ? (data as Record<string, unknown>) : null;
      const message = typeof record?.error === "string" ? record.error : `HTTP ${res.status}`;
      return { ok: false, error: `Jupiter ${message}` };
    }
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: `Jupiter ${error instanceof Error ? error.message : "request failed"}` };
  } finally {
    clearTimeout(timer);
  }
}

export async function solPriceUsd(): Promise<number | null> {
  const res = await readJson(`https://lite-api.jup.ag/tokens/v2/search?query=${SOL_MINT}`);
  if (!res.ok || !Array.isArray(res.data)) return null;
  const row = res.data.find((item) => {
    const record = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
    return record?.id === SOL_MINT;
  }) as Record<string, unknown> | undefined;
  const price = typeof row?.usdPrice === "number" ? row.usdPrice : Number(row?.usdPrice);
  return Number.isFinite(price) && price > 0 ? price : null;
}

export async function buildJupiterSwap(args: {
  inputMint: string;
  outputMint: string;
  amount: string;
  slippageBps: number;
  userPublicKey: string;
}): Promise<{ ok: true; swap: BuiltSwap } | { ok: false; error: string }> {
  const quoteUrl = new URL("https://lite-api.jup.ag/swap/v1/quote");
  quoteUrl.searchParams.set("inputMint", args.inputMint);
  quoteUrl.searchParams.set("outputMint", args.outputMint);
  quoteUrl.searchParams.set("amount", args.amount);
  quoteUrl.searchParams.set("slippageBps", String(args.slippageBps));
  quoteUrl.searchParams.set("restrictIntermediateTokens", "true");
  const quote = await readJson(quoteUrl.toString());
  if (!quote.ok) return quote;
  const quoteBody = quote.data && typeof quote.data === "object" ? (quote.data as Record<string, unknown>) : null;
  if (!quoteBody || typeof quoteBody.outAmount !== "string") {
    return { ok: false, error: "Jupiter has no route for that pair." };
  }
  const swap = await readJson("https://lite-api.jup.ag/swap/v1/swap", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      quoteResponse: quoteBody,
      userPublicKey: args.userPublicKey,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: "auto",
    }),
  });
  if (!swap.ok) return swap;
  const body = swap.data && typeof swap.data === "object" ? (swap.data as Record<string, unknown>) : null;
  if (!body || typeof body.swapTransaction !== "string" || body.swapTransaction.length < 80) {
    return { ok: false, error: "Jupiter did not return a transaction." };
  }
  return {
    ok: true,
    swap: {
      transaction: body.swapTransaction,
      inAmount: String(quoteBody.inAmount ?? args.amount),
      outAmount: String(quoteBody.outAmount),
      priceImpactPct: String(quoteBody.priceImpactPct ?? ""),
      slippageBps: args.slippageBps,
      inputMint: args.inputMint,
      outputMint: args.outputMint,
    },
  };
}
