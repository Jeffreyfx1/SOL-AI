import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const middleware = readFileSync(new URL("../server/middleware/00-auth-api.ts", import.meta.url), "utf8");

test("auth api middleware handles only the auth path and stores no secret", () => {
  assert.match(middleware, /isAuthApiPath/);
  assert.match(middleware, /pathname === "\/api\/auth"/);
  assert.match(middleware, /auth\.handler\(event\.req\)/);
  assert.equal(middleware.includes("SOLAI_ADMIN_PASSWORD"), false);
  assert.equal(middleware.includes("gmail.com"), false);
});
