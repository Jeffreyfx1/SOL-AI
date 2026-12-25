import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const required = [
  "SKILL.md",
  "README.md",
  "agents/instructions.md",
  "references/data-sources.md",
  "references/mcp.md",
  "references/integrations.md",
  "references/errors.md",
  "references/examples.md",
  "schemas/market-packet.schema.json",
  "schemas/agent-report.schema.json",
  "scripts/analyse.mjs",
  "scripts/validate.mjs",
];
const agents = [
  "SCANNER",
  "DEVELOPER_INTELLIGENCE",
  "LIQUIDITY_INTELLIGENCE",
  "SCAM_DETECTION",
  "MARKET_PSYCHOLOGY",
  "HISTORICAL_COMPARISON",
  "RISK_INTELLIGENCE",
  "PORTFOLIO_INTELLIGENCE",
  "FINAL_DECISION",
];

const failures = [];

function fail(message) {
  failures.push(message);
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

for (const file of required) {
  try {
    statSync(join(root, file));
  } catch {
    fail(`missing ${file}`);
  }
}

const skill = readFileSync(join(root, "SKILL.md"), "utf8");
if (!skill.startsWith("---\n")) fail("SKILL.md does not open with YAML frontmatter");
const end = skill.indexOf("\n---", 4);
if (end < 0) fail("SKILL.md frontmatter is not closed");
else {
  const front = skill.slice(4, end);
  if (!/^name:\s+\S+/m.test(front)) fail("frontmatter name is missing");
  if (!/^description:\s+/m.test(front) && !/^description:\s*>-?/m.test(front)) fail("frontmatter description is missing");
  if (!/^version:\s+["']?\d+\.\d+/m.test(front)) fail("frontmatter version is missing");
}

const instructions = readFileSync(join(root, "agents/instructions.md"), "utf8");
for (const agent of agents) {
  if (!instructions.includes(agent)) fail(`agent instructions omit ${agent}`);
  if (!skill.includes("scripts/analyse.mjs")) fail("SKILL.md does not point at the review script");
}

for (const schemaPath of ["schemas/market-packet.schema.json", "schemas/agent-report.schema.json"]) {
  try {
    const schema = JSON.parse(readFileSync(join(root, schemaPath), "utf8"));
    if (schema.$schema !== "https://json-schema.org/draft/2020-12/schema") fail(`${schemaPath} is not draft 2020-12`);
  } catch (error) {
    fail(`${schemaPath} is not JSON (${error.message})`);
  }
}

const reportSchema = JSON.parse(readFileSync(join(root, "schemas/agent-report.schema.json"), "utf8"));
const enumAgents = reportSchema.properties.agents.items.properties.agent.enum;
if (enumAgents.join() !== agents.join()) fail("report schema agent list drifted");

const analyser = readFileSync(join(root, "scripts/analyse.mjs"), "utf8");
for (const banned of ["fetch(", "child_process", "eval(", "new Function", "DATABASE_URL", "BEGIN PRIVATE KEY", "BIRDEYE_API_KEY", "HELIUS_API_KEY"]) {
  if (analyser.includes(banned)) fail(`analyse.mjs contains ${banned}`);
}
if (!analyser.includes('trading: "disabled"')) fail("analyse.mjs does not disable trading");

const secret = /(postgres(ql)?:\/\/\S+|sk-[A-Za-z0-9]{16,}|api[_-]?key\s*[:=]\s*["'][^"']+)/i;
for (const path of walk(root)) {
  if (path.endsWith(".zip")) continue;
  const text = readFileSync(path, "utf8");
  if (secret.test(text)) fail(`possible credential in ${relative(root, path)}`);
  if (/seed phrase/i.test(text) && !/never|do not|refusing|refuse|stop/i.test(text)) {
    fail(`${relative(root, path)} mentions a seed phrase without a refusal`);
  }
}

if (failures.length) {
  process.stderr.write(`${failures.join("\n")}\n`);
  process.exit(1);
}
process.stdout.write(`sol-ai skill package ok (${required.length} required files)\n`);
