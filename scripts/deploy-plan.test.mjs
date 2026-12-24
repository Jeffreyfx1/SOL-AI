import assert from "node:assert/strict";
import test from "node:test";
import {
  hostedDatabaseUrl,
  isFrontendDeploy,
  isRenderWeb,
  shouldMigrate,
  shouldMigrateDuringBuild,
} from "./deploy-plan.mjs";

test("static site never migrates", () => {
  const env = { RENDER: "true", RENDER_SERVICE_TYPE: "static", DATABASE_URL: "postgres://db" };
  assert.equal(isFrontendDeploy(env), true);
  assert.equal(shouldMigrate(env), false);
  assert.equal(shouldMigrateDuringBuild(env), false);
});

test("explicit frontend build never migrates, even with a database url", () => {
  const env = { SOLAI_FRONTEND: "1", DATABASE_URL: "postgres://db" };
  assert.equal(shouldMigrate(env), false);
  assert.equal(shouldMigrateDuringBuild(env), false);
});

test("Render web service migrates on start, not during build", () => {
  const env = { RENDER: "true", RENDER_SERVICE_TYPE: "web", DATABASE_URL: "postgres://db" };
  assert.equal(isFrontendDeploy(env), false);
  assert.equal(shouldMigrate(env), true);
  assert.equal(shouldMigrateDuringBuild(env), false);
});

test("Vercel and local builds still migrate", () => {
  assert.equal(shouldMigrateDuringBuild({ VERCEL: "1", DATABASE_URL: "postgres://db" }), true);
  assert.equal(shouldMigrateDuringBuild({}), true);
});

test("Render web service requires a real database URL", () => {
  assert.equal(isRenderWeb({ RENDER: "true", RENDER_SERVICE_TYPE: "web" }), true);
  assert.equal(isRenderWeb({ RENDER: "true" }), true);
  assert.equal(isRenderWeb({ RENDER: "true", RENDER_SERVICE_TYPE: "static" }), false);
  assert.equal(isRenderWeb({}), false);
  assert.equal(hostedDatabaseUrl({}), "");
  assert.equal(hostedDatabaseUrl({ DATABASE_URL: "   " }), "");
  assert.equal(hostedDatabaseUrl({ DATABASE_URL: " postgres://db " }), "postgres://db");
});
