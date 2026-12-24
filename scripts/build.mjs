#!/usr/bin/env node
/**
 * `npm run build`.
 *
 * - Render static site (`RENDER_SERVICE_TYPE=static`): client bundle in `dist`.
 * - Render web service (`RENDER=true`): compiled Node server. Migrations run
 *   later, in `npm start`.
 * - Vercel and a local `npm run build`: Vercel preset, then migrations when
 *   DATABASE_URL is set. This path must not select the Node preset.
 */
import { spawnSync } from "node:child_process";
import { isFrontendDeploy, shouldMigrateDuringBuild } from "./deploy-plan.mjs";
import { projectRoot } from "./with-app-env.mjs";

const root = projectRoot();

function run(args, env = process.env) {
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    stdio: "inherit",
    env,
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (isFrontendDeploy(process.env)) {
  console.log("[build] static frontend — database migrations are not part of this build");
  run(["scripts/build-frontend.mjs"]);
} else if (process.env.RENDER === "true") {
  console.log("[build] Render web service — Node server, migrations deferred to startup");
  run(["scripts/build-server.mjs"]);
} else {
  console.log("[build] Vercel/local server bundle");
  const env = { ...process.env };
  if (env.NITRO_PRESET === "node-server") delete env.NITRO_PRESET;
  run(["scripts/with-app-env.mjs", "vite", "build"], env);
  run(["scripts/copy-pglite-assets.mjs"], env);
  if (shouldMigrateDuringBuild(env)) {
    run(["scripts/migrate.mjs"], env);
  }
}
