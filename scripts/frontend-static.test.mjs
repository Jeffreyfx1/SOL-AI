import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const frontend = readFileSync(new URL("./build-frontend.mjs", import.meta.url), "utf8");
const vite = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
const db = readFileSync(new URL("../src/lib/db.ts", import.meta.url), "utf8");
const render = readFileSync(new URL("../render.yaml", import.meta.url), "utf8");

test("the static build does not select a Nitro preset", () => {
  assert.equal(frontend.includes('NITRO_PRESET: "vercel"'), false);
  assert.equal(frontend.includes('NITRO_PRESET: "node-server"'), false);
  assert.match(frontend, /delete env\.NITRO_PRESET/);
  assert.match(frontend, /dist\/client/);
  assert.equal(frontend.includes(".vercel/output/static"), false);
});

test("the static Vite build does not attach Nitro", () => {
  assert.match(vite, /frontendStatic \|\| !\(command === "build" \|\| isPreview\)/);
  assert.match(vite, /preset: process\.env\.NITRO_PRESET === "node-server" \? "node-server" : "vercel"/);
});

test("PGLite does not boot for the static site or during prerender", () => {
  assert.match(db, /SOLAI_FRONTEND === "1"/);
  assert.match(db, /TSS_PRERENDERING === "true"/);
  assert.match(db, /embeddedDatabaseAllowed\(\)/);
  assert.match(db, /databaseUrl \? "neon" : "pglite"/);
});

test("Render static site publishes dist and the web service stays a Node server", () => {
  assert.match(render, /npm run build:frontend/);
  assert.match(render, /staticPublishPath: dist/);
  assert.match(render, /npm run build:server/);
  assert.match(render, /startCommand: npm start/);
  assert.match(render, /source: \/_serverFn\/\*/);
  assert.match(render, /source: \/api\/\*/);
  assert.match(render, /destination: \/index\.html/);
  const api = render.indexOf("source: /api/*");
  const shell = render.indexOf("destination: /index.html");
  assert.ok(api > 0 && shell > api);
});
