import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = join(import.meta.dirname, "..", "SOL-AI-INTELLIGENCE");

function walk(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else files.push(path);
  }
  return files;
}

const files = walk(root);
const textOf = (rel) => readFileSync(join(root, rel), "utf8");
const all = files.map((path) => readFileSync(path, "utf8")).join("\n");

const AGENTS = [
  ["agents/scanner.md", "SCANNER", "does not score safety"],
  ["agents/developer-intelligence.md", "DEVELOPER_INTELLIGENCE", "Missing history"],
  ["agents/liquidity-intelligence.md", "LIQUIDITY_INTELLIGENCE", "25"],
  ["agents/scam-detection.md", "SCAM_DETECTION", "not a safety certificate"],
  ["agents/market-psychology.md", "MARKET_PSYCHOLOGY", "neutral"],
  ["agents/historical-comparison.md", "HISTORICAL_COMPARISON", "not a forecast"],
  ["agents/risk-intelligence.md", "RISK_INTELLIGENCE", "not an automatic reject"],
  ["agents/portfolio-intelligence.md", "PORTFOLIO_INTELLIGENCE", "does not hold a seed phrase"],
  ["agents/final-decision-engine.md", "FINAL_DECISION", "APPROVED FOR SIMULATION"],
];

test("nine agents each document role, output, and a limitation", () => {
  assert.equal(AGENTS.length, 9);
  for (const [rel, id, marker] of AGENTS) {
    const text = textOf(rel);
    assert.match(text, new RegExp(id));
    assert.match(text, /## Purpose/);
    assert.match(text, /## Limitations/);
    assert.match(text, /## Output|## Method/);
    assert.match(text, new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(text, /stance/i);
  }
});

test("the pipeline and the four real decision labels are preserved", () => {
  const skill = textOf("SKILL.md");
  const decision = textOf("intelligence/decision-framework.md");
  for (const label of ["APPROVED FOR SIMULATION", "WATCHLIST", "REJECTED", "INSUFFICIENT DATA"]) {
    assert.match(skill, new RegExp(label));
    assert.match(decision, new RegExp(label));
  }
  assert.match(textOf("intelligence/analysis-pipeline.md"), /Token discovery/);
  assert.match(skill, /Market packet/);
  assert.match(decision, /devMigrations >= 20/);
  assert.match(decision, /topHolderPct >= 50/);
  assert.match(decision, /\$5,000|5000/);
  assert.match(all, /0\.55/);
  assert.match(all, /0\.82/);
  assert.match(all, /0\.12/);
  assert.match(textOf("agents/historical-comparison.md"), /sampleSize >= 8/);
  assert.match(textOf("agents/liquidity-intelligence.md"), /liquidityUsd \* 25/);
});

test("disagreement is kept and a model cannot silently upgrade a rejection", () => {
  const consensus = textOf("intelligence/consensus-methodology.md");
  const finalAgent = textOf("agents/final-decision-engine.md");
  assert.match(consensus, /support/);
  assert.match(consensus, /oppose/);
  assert.match(consensus, /does not delete/);
  assert.match(finalAgent, /cannot upgrade/);
  assert.match(finalAgent, /0\.6/);
  assert.match(textOf("examples/agent-consensus.md"), /WATCHLIST/);
  assert.match(textOf("examples/agent-consensus.md"), /do not flip/i);
});

test("the skill does not depend on website authentication", () => {
  const skill = textOf("SKILL.md");
  assert.match(skill, /without the website/);
  assert.match(skill, /does not sign transactions/);
  assert.match(textOf("intelligence/limitations.md"), /does not require login/);
  assert.doesNotMatch(skill, /Better Auth/);
  assert.doesNotMatch(all, /src\/routes\//);
});

test("no secrets or wallet private material are included", () => {
  assert.doesNotMatch(all, /HELIUS_API_KEY\s*=\s*[A-Za-z0-9]/);
  assert.doesNotMatch(all, /GEMINI_API_KEY\s*=\s*[A-Za-z0-9]/);
  assert.doesNotMatch(all, /BEGIN (?:OPENSSH|RSA) PRIVATE KEY/);
  assert.doesNotMatch(all, /\b[1-9A-HJ-NP-Za-km-z]{80,}\b/);
  assert.doesNotMatch(all, /Jeffreyudenze|Chibuzor/i);
  assert.match(textOf("references/data-sources.md"), /Do not send transactions/);
});
