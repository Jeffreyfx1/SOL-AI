#!/usr/bin/env node
/**
 * `npm run build`.
 *
 * Render static sites (`RENDER_SERVICE_TYPE=static`) get the frontend bundle.
 * Everything else gets the server bundle. Migrations stay out of the static
 * path, and out of the Render web build — that service migrates on startup.
 */
import { spawnSync } from "node:child_process";
import { isFrontendDeploy, shouldMigrateDuringBuild } from "./deploy-plan.mjs";
import { projectRoot } from "./with-app-env.mjs";

const root = projectRoot();

function run(script) {
  const result = spawnSync(process.execPath, [script], {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (isFrontendDeploy(process.env)) {
  console.log("[build] static frontend — database migrations are not part of this build");
  run("scripts/build-frontend.mjs");
} else {
  run("scripts/build-server.mjs");
  if (shouldMigrateDuringBuild(process.env)) {
    run("scripts/migrate.mjs");
  } else {
    console.log("[build] migrations deferred to backend startup");
  }
}
