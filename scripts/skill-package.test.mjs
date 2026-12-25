import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { analyse, looksLikeSecret } from "../skill/sol-ai/scripts/analyse.mjs";

const mint = "So11111111111111111111111111111111111111112";

function packet(over = {}) {
  return {
    mint,
    symbol: "SOL",
    name: "Wrapped SOL",
    priceUsd: 180,
    liquidityUsd: 500_000,
    volume24h: 120_000,
    holders: 1000,
    buys24h: 100,
    sells24h: 80,
    topHolderPct: 12,
    devWallet: "11111111111111111111111111111111",
    devBalancePct: 0,
    devMigrations: 0,
    devMints: 1,
    mintAuthorityEnabled: false,
    freezeAuthorityEnabled: false,
    createdAt: "2026-12-24T00:00:00.000Z",
    rugDangers: [],
    rugWarnings: [],
    rugScoreNormalised: 10,
    sources: ["jupiter", "dexscreener"],
    sourceErrors: [],
    ...over,
  };
}

const book = {
  cashUsd: 100,
  positionUsd: 1,
  openPositions: 0,
  exposureUsd: 0,
  maxDrawdown: 0,
  alreadyHeld: false,
};

test("nine agents each return the required fields", () => {
  const report = analyse({ packet: packet(), portfolio: book, history: [] });
  assert.equal(report.agents.length, 9);
  assert.equal(report.trading, "disabled");
  assert.equal(report.mode, "read-only");
  for (const agent of report.agents) {
    assert.equal(typeof agent.explanation, "string");
    assert.ok(agent.explanation.length > 0);
    assert.ok(Array.isArray(agent.findings));
    assert.ok(Array.isArray(agent.evidence));
    assert.ok(Array.isArray(agent.missing));
    assert.equal(typeof agent.confidence, "number");
    assert.ok(agent.confidence >= 0 && agent.confidence <= 1);
    assert.ok(agent.decision);
  }
  assert.equal(report.decision, "APPROVED FOR SIMULATION");
  assert.equal(report.agents.at(-1).agent, "FINAL_DECISION");
  assert.equal(report.agents.at(-1).decision, "APPROVED FOR SIMULATION");
});

test("a missing price is insufficient data and is not estimated", () => {
  const report = analyse({ packet: packet({ priceUsd: null }), portfolio: book });
  assert.equal(report.decision, "INSUFFICIENT DATA");
  assert.match(report.reasons.join(" "), /No verified price/);
  assert.equal(report.packet.priceUsd, null);
});

test("mint authority rejects and a missing portfolio does not invent cash", () => {
  const rejected = analyse({ packet: packet({ mintAuthorityEnabled: true }), portfolio: book });
  assert.equal(rejected.decision, "REJECTED");
  const bare = analyse({ packet: packet() });
  assert.equal(bare.decision, "INSUFFICIENT DATA");
  assert.equal(bare.portfolio, null);
  assert.equal(bare.agents.find((agent) => agent.agent === "PORTFOLIO_INTELLIGENCE").decision, "INSUFFICIENT DATA");
});

test("thin history stays insufficient and a non-numeric field stays null", () => {
  const report = analyse({ packet: packet({ holders: "many" }), portfolio: book, history: [{ mint: "not-enough" }] });
  assert.equal(report.packet.holders, null);
  assert.equal(report.agents.find((agent) => agent.agent === "HISTORICAL_COMPARISON").decision, "INSUFFICIENT DATA");
});

test("a seed-like phrase is refused and the script does not fetch", () => {
  assert.equal(looksLikeSecret("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about"), true);
  const dir = mkdtempSync(join(tmpdir(), "sol-ai-skill-"));
  const file = join(dir, "seed.json");
  writeFileSync(file, JSON.stringify({ note: "abandon ".repeat(12) }));
  const ran = spawnSync(process.execPath, ["skill/sol-ai/scripts/analyse.mjs", file], { cwd: "/workspace", encoding: "utf8" });
  assert.equal(ran.status, 2);
  assert.match(ran.stderr, /seed-like/);
});

test("the skill package validates", () => {
  const ran = spawnSync(process.execPath, ["skill/sol-ai/scripts/validate.mjs"], { cwd: "/workspace", encoding: "utf8" });
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /sol-ai skill package ok/);
});
