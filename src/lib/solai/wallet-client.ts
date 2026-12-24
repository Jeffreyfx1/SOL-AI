import {
  base58ToBase64,
  base64ToBytes,
  createDappKeys,
  decryptPhantom,
  phantomBrowseUrl,
  phantomConnectUrl,
  phantomSignUrl,
  type DappKeys,
} from "./phantom-session.ts";

type PublicKeyLike = { toString(): string };
type UnsignedTx = { serialize(): Uint8Array };

export type InjectedWallet = {
  name: string;
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey?: PublicKeyLike } | undefined>;
  disconnect?: () => Promise<void>;
  signAndSendTransaction?: (tx: UnsignedTx) => Promise<{ signature?: string } | string>;
  signTransaction?: (tx: UnsignedTx) => Promise<UnsignedTx>;
  publicKey?: PublicKeyLike | null;
};

type Host = {
  solana?: InjectedWallet & { isPhantom?: boolean; isSolflare?: boolean; isBackpack?: boolean };
  phantom?: { solana?: InjectedWallet & { isPhantom?: boolean } };
  solflare?: InjectedWallet & { isSolflare?: boolean };
  backpack?: InjectedWallet & { isBackpack?: boolean };
};

const KEYS = "solai.dapp.keys";
const PHANTOM = "solai.phantom";
const PENDING = "solai.pending";

export type PendingSwap = {
  side: "BUY" | "SELL";
  mint: string;
  symbol: string;
  amountUsd: number;
  price: number | null;
  slippageBps: number;
  outAmount: string;
};

function host(): Host | null {
  if (typeof window === "undefined") return null;
  return window as unknown as Host;
}

export function injectedWallet(): { id: string; name: string; provider: InjectedWallet } | null {
  const box = host();
  if (!box) return null;
  if (box.phantom?.solana?.isPhantom) return { id: "phantom", name: "Phantom", provider: box.phantom.solana };
  if (box.solflare?.isSolflare) return { id: "solflare", name: "Solflare", provider: box.solflare };
  if (box.backpack?.isBackpack) return { id: "backpack", name: "Backpack", provider: box.backpack };
  if (box.solana) return { id: "solana", name: "Wallet", provider: box.solana };
  return null;
}

function keys(): DappKeys {
  const raw = sessionStorage.getItem(KEYS);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as DappKeys;
      if (parsed.publicKey && parsed.secretKey) return parsed;
    } catch {
      /* replace */
    }
  }
  const next = createDappKeys();
  sessionStorage.setItem(KEYS, JSON.stringify(next));
  return next;
}

export function redirectHere(): { appUrl: string; redirect: string } {
  const url = new URL(window.location.href);
  for (const name of ["phantom_encryption_public_key", "nonce", "data", "errorCode", "errorMessage"]) {
    url.searchParams.delete(name);
  }
  return { appUrl: url.origin, redirect: url.toString() };
}

export function openInsidePhantom(): void {
  const { appUrl, redirect } = redirectHere();
  window.location.assign(phantomBrowseUrl(redirect, appUrl));
}

export function startPhantomConnect(): void {
  const { appUrl, redirect } = redirectHere();
  window.location.assign(phantomConnectUrl(keys(), appUrl, redirect));
}

export async function connectInjected(): Promise<string> {
  const found = injectedWallet();
  if (!found) throw new Error("No wallet is injected in this browser.");
  const result = await found.provider.connect();
  const address = result?.publicKey?.toString() ?? found.provider.publicKey?.toString();
  if (!address) throw new Error(`${found.name} did not return a public key.`);
  sessionStorage.setItem("solai.wallet", address);
  return address;
}

export async function reconnectTrusted(): Promise<string | null> {
  const found = injectedWallet();
  if (!found) return sessionStorage.getItem("solai.wallet");
  try {
    const result = await found.provider.connect({ onlyIfTrusted: true });
    const address = result?.publicKey?.toString() ?? found.provider.publicKey?.toString();
    if (!address) return null;
    sessionStorage.setItem("solai.wallet", address);
    return address;
  } catch {
    return null;
  }
}

export async function disconnectWallet(): Promise<void> {
  const found = injectedWallet();
  try {
    await found?.provider.disconnect?.();
  } catch {
    /* already disconnected */
  }
  sessionStorage.removeItem("solai.wallet");
  sessionStorage.removeItem(PHANTOM);
  sessionStorage.removeItem(PENDING);
}

export function rememberPending(pending: PendingSwap): void {
  sessionStorage.setItem(PENDING, JSON.stringify(pending));
}

export function takePending(): PendingSwap | null {
  const raw = sessionStorage.getItem(PENDING);
  sessionStorage.removeItem(PENDING);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PendingSwap;
  } catch {
    return null;
  }
}

export function consumePhantomReturn():
  | { kind: "ignore" }
  | { kind: "error"; message: string }
  | { kind: "connected"; address: string }
  | { kind: "signed"; transaction: string } {
  if (typeof window === "undefined") return { kind: "ignore" };
  const params = new URLSearchParams(window.location.search);
  const error = params.get("errorMessage");
  if (params.get("errorCode")) {
    stripReturn();
    return { kind: "error", message: error || "Phantom cancelled the request." };
  }
  const phantomPublic = params.get("phantom_encryption_public_key");
  const nonce = params.get("nonce");
  const data = params.get("data");
  if (!phantomPublic || !nonce || !data) return { kind: "ignore" };
  const opened = decryptPhantom(keys().secretKey, phantomPublic, nonce, data);
  stripReturn();
  if (!opened) return { kind: "error", message: "Phantom returned a payload this page could not decrypt." };
  if (opened.public_key && opened.session) {
    sessionStorage.setItem(PHANTOM, JSON.stringify({ publicKey: phantomPublic, session: opened.session }));
    sessionStorage.setItem("solai.wallet", opened.public_key);
    return { kind: "connected", address: opened.public_key };
  }
  if (opened.transaction) return { kind: "signed", transaction: base58ToBase64(opened.transaction) };
  return { kind: "error", message: "Phantom returned an unexpected response." };
}

function stripReturn(): void {
  const url = new URL(window.location.href);
  for (const name of ["phantom_encryption_public_key", "nonce", "data", "errorCode", "errorMessage"]) {
    url.searchParams.delete(name);
  }
  window.history.replaceState({}, "", url.pathname + url.search + url.hash);
}

export function hasPhantomSession(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(sessionStorage.getItem(PHANTOM));
}

export async function signSwap(base64: string): Promise<{ mode: "sent"; signature: string } | { mode: "redirect" }> {
  const found = injectedWallet();
  const { VersionedTransaction } = await import("@solana/web3.js");
  const tx = VersionedTransaction.deserialize(base64ToBytes(base64));
  if (found?.provider.signAndSendTransaction) {
    const result = await found.provider.signAndSendTransaction(tx);
    const signature = typeof result === "string" ? result : result?.signature;
    if (!signature) throw new Error(`${found.name} did not return a signature.`);
    return { mode: "sent", signature };
  }
  if (found?.provider.signTransaction) {
    const signed = await found.provider.signTransaction(tx);
    const raw = signed.serialize();
    const { submitSignedTransaction } = await import("./api.ts");
    const sent = await submitSignedTransaction({ data: { transaction: bytesToBase64Local(raw) } });
    if (!sent.ok) throw new Error(sent.error);
    return { mode: "sent", signature: sent.signature };
  }
  const stored = sessionStorage.getItem(PHANTOM);
  if (!stored) throw new Error("Connect Phantom before sending a swap.");
  const session = JSON.parse(stored) as { publicKey: string; session: string };
  const pair = keys();
  const { redirect } = redirectHere();
  window.location.assign(
    phantomSignUrl({
      dappPublicKey: pair.publicKey,
      secretKey: pair.secretKey,
      phantomPublicKey: session.publicKey,
      session: session.session,
      transaction: tx.serialize(),
      redirect,
    }),
  );
  return { mode: "redirect" };
}

function bytesToBase64Local(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
