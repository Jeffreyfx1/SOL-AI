import bs58 from "bs58";
import nacl from "tweetnacl";

const CONNECT = "https://phantom.com/ul/v1/connect";
const SIGN = "https://phantom.com/ul/v1/signTransaction";

export type DappKeys = { publicKey: string; secretKey: string };

export function createDappKeys(): DappKeys {
  const pair = nacl.box.keyPair();
  return { publicKey: bs58.encode(pair.publicKey), secretKey: bs58.encode(pair.secretKey) };
}

export function phantomConnectUrl(keys: DappKeys, appUrl: string, redirect: string): string {
  const url = new URL(CONNECT);
  url.searchParams.set("app_url", appUrl);
  url.searchParams.set("dapp_encryption_public_key", keys.publicKey);
  url.searchParams.set("redirect_link", redirect);
  url.searchParams.set("cluster", "mainnet-beta");
  return url.toString();
}

export function phantomBrowseUrl(page: string, ref: string): string {
  return `https://phantom.com/ul/browse/${encodeURIComponent(page)}?ref=${encodeURIComponent(ref)}`;
}

export function decryptPhantom(
  secretKey: string,
  phantomPublic: string,
  nonce: string,
  data: string,
): Record<string, string> | null {
  try {
    const shared = nacl.box.before(bs58.decode(phantomPublic), bs58.decode(secretKey));
    const opened = nacl.box.open.after(bs58.decode(data), bs58.decode(nonce), shared);
    if (!opened) return null;
    const parsed = JSON.parse(new TextDecoder().decode(opened)) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  } catch {
    return null;
  }
}

export function phantomSignUrl(args: {
  dappPublicKey: string;
  secretKey: string;
  phantomPublicKey: string;
  session: string;
  transaction: Uint8Array;
  redirect: string;
}): string {
  const shared = nacl.box.before(bs58.decode(args.phantomPublicKey), bs58.decode(args.secretKey));
  const nonce = nacl.randomBytes(24);
  const payload = JSON.stringify({
    transaction: bs58.encode(args.transaction),
    session: args.session,
  });
  const boxed = nacl.box.after(new TextEncoder().encode(payload), nonce, shared);
  const url = new URL(SIGN);
  url.searchParams.set("dapp_encryption_public_key", args.dappPublicKey);
  url.searchParams.set("nonce", bs58.encode(nonce));
  url.searchParams.set("redirect_link", args.redirect);
  url.searchParams.set("payload", bs58.encode(boxed));
  return url.toString();
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export function base58ToBase64(value: string): string {
  return bytesToBase64(bs58.decode(value));
}
