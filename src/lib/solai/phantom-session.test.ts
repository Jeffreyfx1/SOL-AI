import assert from "node:assert/strict";
import { describe, it } from "node:test";
import bs58 from "bs58";
import nacl from "tweetnacl";
import { createDappKeys, decryptPhantom, phantomConnectUrl, phantomSignUrl } from "./phantom-session.ts";

describe("phantom session", () => {
  it("builds a connect link whose origin matches the redirect", () => {
    const keys = createDappKeys();
    const link = phantomConnectUrl(keys, "https://sol-ai-web.onrender.com", "https://sol-ai-web.onrender.com/");
    const url = new URL(link);
    assert.equal(url.origin + url.pathname, "https://phantom.com/ul/v1/connect");
    assert.equal(url.searchParams.get("app_url"), "https://sol-ai-web.onrender.com");
    assert.equal(url.searchParams.get("cluster"), "mainnet-beta");
    assert.equal(url.searchParams.get("dapp_encryption_public_key"), keys.publicKey);
  });

  it("round-trips a connect payload the way Phantom encrypts it", () => {
    const dapp = createDappKeys();
    const phantom = nacl.box.keyPair();
    const shared = nacl.box.before(bs58.decode(dapp.publicKey), phantom.secretKey);
    const nonce = nacl.randomBytes(24);
    const body = JSON.stringify({ public_key: "Wallet111111111111111111111111111111111111", session: "sess" });
    const boxed = nacl.box.after(new TextEncoder().encode(body), nonce, shared);
    const opened = decryptPhantom(dapp.secretKey, bs58.encode(phantom.publicKey), bs58.encode(nonce), bs58.encode(boxed));
    assert.equal(opened?.public_key, "Wallet111111111111111111111111111111111111");
    assert.equal(opened?.session, "sess");
  });

  it("puts the unsigned transaction in the sign link payload", () => {
    const dapp = createDappKeys();
    const phantom = nacl.box.keyPair();
    const link = phantomSignUrl({
      dappPublicKey: dapp.publicKey,
      secretKey: dapp.secretKey,
      phantomPublicKey: bs58.encode(phantom.publicKey),
      session: "sess",
      transaction: new Uint8Array([1, 2, 3, 4]),
      redirect: "https://sol-ai-web.onrender.com/",
    });
    const url = new URL(link);
    assert.equal(url.pathname, "/ul/v1/signTransaction");
    const opened = decryptPhantom(
      bs58.encode(phantom.secretKey),
      dapp.publicKey,
      url.searchParams.get("nonce") ?? "",
      url.searchParams.get("payload") ?? "",
    );
    assert.equal(opened?.session, "sess");
    assert.ok(opened?.transaction);
  });
});
