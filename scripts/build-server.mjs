#!/usr/bin/env node
/**
 * Backend bundle. No database connection. Render runs migrations in `npm start`.
 */
import { spawnSync } from "node:child_process";
import { projectRoot } from "./with-app-env.mjs";

const root = projectRoot();

const env = { ...process.env, NITRO_PRESET: "node-server" };
delete env.SOLAI_FRONTEND;

function run(args) {
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    stdio: "inherit",
    env,
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

console.log("[server] building the API and server-rendered app");
run(["scripts/with-app-env.mjs", "vite", "build"]);
run(["scripts/copy-pglite-assets.mjs"]);
console.log("[server] build finished — migrations are not part of this step");
