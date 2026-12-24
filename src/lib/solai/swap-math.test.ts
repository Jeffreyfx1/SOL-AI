import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPublicKey, lamportsForUsd, liveSlippageBps, rawFromUi, SOL_MINT } from "./swap-math.ts";

describe("live swap sizing", () => {
  it("converts a one-dollar buy at a real SOL price", () => {
    const lamports = lamportsForUsd(1, 150);
    assert.equal(lamports, String(Math.floor((1 / 150) * 1e9)));
  });

  it("rejects a budget that would spend more than 2 SOL", () => {
    assert.equal(lamportsForUsd(25, 10), null);
  });

  it("rejects dust and nonsense prices", () => {
    assert.equal(lamportsForUsd(0.1, 150), null);
    assert.equal(lamportsForUsd(1, 0), null);
  });

  it("builds a raw token amount without float junk", () => {
    assert.equal(rawFromUi(1.5, 6), "1500000");
    assert.equal(rawFromUi(0, 6), null);
  });

  it("accepts a mint and rejects a seed-looking string", () => {
    assert.equal(isPublicKey(SOL_MINT), true);
    assert.equal(isPublicKey("abandon abandon abandon"), false);
  });

  it("widens slippage when the pool is thin", () => {
    assert.equal(liveSlippageBps(1_000), 300);
    assert.equal(liveSlippageBps(200_000), 80);
  });
});
