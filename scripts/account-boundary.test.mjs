import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const api = readFileSync(new URL("../src/lib/solai/account-api.ts", import.meta.url), "utf8");
const fills = readFileSync(new URL("../src/lib/solai/engine.server.ts", import.meta.url), "utf8");
const terminal = readFileSync(new URL("../src/components/solai/terminal.tsx", import.meta.url), "utf8");
const operator = readFileSync(new URL("../src/lib/solai/operator.server.ts", import.meta.url), "utf8");

test("every account server function checks the session", () => {
  const starts = api.split("export const ").slice(1);
  for (const block of starts) {
    const name = block.slice(0, block.indexOf(" "));
    if (name === "publicNotice") {
      assert.equal(block.includes("authMiddleware"), false);
      continue;
    }
    assert.equal(block.includes("authMiddleware"), true, name);
  }
});

test("a verified fill is stored against the signed-in user", () => {
  assert.match(fills, /user_id/);
  assert.match(fills, /where mint = \$1 and side = 'BUY' and simulated = false and user_id = \$2/);
});

test("the operator wallet can auto-trade and the password stays on the server", () => {
  assert.match(terminal, /saveMyWallet/);
  assert.match(terminal, /nextAutoTrade/);
  assert.match(terminal, /OPERATOR_EMAIL/);
  assert.equal(terminal.includes("operator.server"), false);
  assert.equal(terminal.includes(""), false);
  assert.match(operator, /hashPassword/);
  assert.match(operator, /OPERATOR_EMAIL/);
  assert.equal(operator.includes("seed"), false);
});
