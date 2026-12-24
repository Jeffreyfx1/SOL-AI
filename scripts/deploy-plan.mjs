/**
 * Which deploy is allowed to touch Postgres.
 *
 * The Render static site and the web service share this repo. The static
 * site used to run `npm run build`, and that script migrated. Migrations
 * belong to the backend process only.
 */

export const SECRET_ENV_KEYS = [
  "DATABASE_URL",
  "GEMINI_API_KEY",
  "GROQ_API_KEY",
  "OPENROUTER_API_KEY",
  "HELIUS_API_KEY",
  "BIRDEYE_API_KEY",
  "BETTER_AUTH_SECRET",
  "GROK_AUTH_CLIENT_SECRET",
  "GROK_PREVIEW_CLIENT_SECRET",
  "XAI_API_KEY",
];

/** Static frontend publish directory, relative to the repo root. */
export const FRONTEND_PUBLISH_DIR = "dist";

export function isFrontendDeploy(env) {
  return env.SOLAI_FRONTEND === "1" || env.RENDER_SERVICE_TYPE === "static";
}

/** False on the static site, true for the web service, Vercel, and local runs. */
export function shouldMigrate(env) {
  return !isFrontendDeploy(env);
}

/**
 * `npm run build` migrates on Vercel and on a local machine.
 * On Render the web service migrates in `npm start`, after the build, so a
 * static-site build of the same script can never open the database.
 */
export function shouldMigrateDuringBuild(env) {
  if (!shouldMigrate(env)) return false;
  if (env.RENDER === "true") return false;
  return true;
}

/** Render web service. The static site is not this, and local preview is not this. */
export function isRenderWeb(env) {
  return env.RENDER === "true" && env.RENDER_SERVICE_TYPE !== "static";
}

/** Trimmed connection string, or "" when missing or blank. */
export function hostedDatabaseUrl(env) {
  const raw = env.DATABASE_URL;
  return typeof raw === "string" && raw.trim() ? raw.trim() : "";
}

