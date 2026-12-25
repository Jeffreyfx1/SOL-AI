import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export const fetchDashboard = createServerFn({ method: "GET" }).handler(async () => {
  const { getDashboard } = await import("./engine.server.ts");
  return getDashboard();
});

export const scanNow = createServerFn({ method: "POST" }).handler(async () => {
  const { scanNow: run } = await import("./engine.server.ts");
  return run();
});

export const fetchToken = createServerFn({ method: "POST" })
  .validator((input: { mint: string }) => {
    const mint = input?.mint?.trim() ?? "";
    if (!MINT.test(mint)) throw new Error("That is not a Solana mint address.");
    return { mint };
  })
  .handler(async ({ data }) => {
    const { tokenDetail } = await import("./engine.server.ts");
    return tokenDetail(data.mint);
  });

export const analyseToken = createServerFn({ method: "POST" })
  .validator((input: { mint: string }) => {
    const mint = input?.mint?.trim() ?? "";
    if (!MINT.test(mint)) throw new Error("That is not a Solana mint address.");
    return { mint };
  })
  .handler(async ({ data }) => {
    const { analyseWithAi } = await import("./engine.server.ts");
    return analyseWithAi(data.mint);
  });

export const saveSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    positionUsd?: number;
    autoTrade?: boolean;
    feeBps?: number;
    monitorSeconds?: number;
    animated?: boolean;
  }) => input ?? {})
  .handler(async ({ data, context }) => {
    const privileged =
      data.monitorSeconds != null || data.positionUsd != null || data.autoTrade != null || data.feeBps != null;
    if (privileged) {
      const { readProfile } = await import("./accounts.server.ts");
      const profile = await readProfile(context.userId);
      if (profile.role !== "administrator" || profile.status !== "active") {
        throw new Error("Administrator only.");
      }
    }
    const { updateSettings } = await import("./engine.server.ts");
    return updateSettings(data);
  });

export const readChainWallet = createServerFn({ method: "POST" })
  .validator((input: { address: string }) => {
    const address = input?.address?.trim() ?? "";
    if (!MINT.test(address)) throw new Error("Enter a Solana public address. Never a seed phrase or private key.");
    return { address };
  })
  .handler(async ({ data }) => {
    const { lookupWallet } = await import("./engine.server.ts");
    return lookupWallet(data.address);
  });

export const clearNotes = createServerFn({ method: "POST" }).handler(async () => {
  const { markNotificationsRead } = await import("./engine.server.ts");
  return markNotificationsRead();
});

export const prepareLiveSwap = createServerFn({ method: "POST" })
  .validator((input: { side: "BUY" | "SELL"; mint: string; userPublicKey: string; sellRaw?: string }) => {
    const mint = input?.mint?.trim() ?? "";
    const userPublicKey = input?.userPublicKey?.trim() ?? "";
    if (!MINT.test(mint) || !MINT.test(userPublicKey)) {
      throw new Error("Enter a Solana public key. Never a seed phrase or private key.");
    }
    const side = input?.side === "SELL" ? "SELL" : "BUY";
    const sellRaw = typeof input?.sellRaw === "string" && /^\d{1,40}$/.test(input.sellRaw) ? input.sellRaw : undefined;
    return { side, mint, userPublicKey, sellRaw } as const;
  })
  .handler(async ({ data }) => {
    const { prepareLiveSwap: build } = await import("./engine.server.ts");
    return build(data);
  });

export const submitSignedTransaction = createServerFn({ method: "POST" })
  .validator((input: { transaction: string }) => {
    const transaction = input?.transaction?.trim() ?? "";
    if (!/^[A-Za-z0-9+/=]+$/.test(transaction) || transaction.length < 80 || transaction.length > 8_000) {
      throw new Error("That signed transaction was rejected.");
    }
    return { transaction };
  })
  .handler(async ({ data }) => {
    const { submitSignedTransaction: send } = await import("./engine.server.ts");
    return send(data.transaction);
  });

export const recordLiveFill = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    signature: string;
    mint: string;
    symbol: string;
    side: "BUY" | "SELL";
    amountUsd: number;
    price: number | null;
    slippageBps: number;
  }) => {
    const signature = input?.signature?.trim() ?? "";
    const mint = input?.mint?.trim() ?? "";
    if (!/^[1-9A-HJ-NP-Za-km-z]{64,100}$/.test(signature) || !MINT.test(mint)) {
      throw new Error("Missing a real signature.");
    }
    return {
      signature,
      mint,
      symbol: (input.symbol || "").slice(0, 32),
      side: input.side === "SELL" ? ("SELL" as const) : ("BUY" as const),
      amountUsd: Number(input.amountUsd),
      price: input.price == null ? null : Number(input.price),
      slippageBps: Number(input.slippageBps),
    };
  })
  .handler(async ({ data, context }) => {
    const { recordLiveFill: save } = await import("./engine.server.ts");
    return save({ ...data, userId: context.userId });
  });
