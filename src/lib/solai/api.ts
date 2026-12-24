import { createServerFn } from "@tanstack/react-start";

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
    const { analyseWithGrok } = await import("./engine.server.ts");
    return analyseWithGrok(data.mint);
  });

export const saveSettings = createServerFn({ method: "POST" })
  .validator((input: {
    positionUsd?: number;
    autoTrade?: boolean;
    feeBps?: number;
    monitorSeconds?: number;
    animated?: boolean;
  }) => input ?? {})
  .handler(async ({ data }) => {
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
