# SOL-AI

Solana meme-coin intelligence and paper-trading terminal.

Simulated trading only. The app never asks for a seed phrase or private key and never sends a wallet transaction.

## What is real

- Token discovery from DexScreener's public Solana profile and boost feeds.
- Per-mint evidence from Jupiter, DexScreener pairs, Rugcheck, and Solana JSON-RPC. Helius and Birdeye are used only when their server keys are set.
- Nine agents. A quantitative pass runs on every enrichment. A free-tier model runs only when you press Analyse, with a separate prompt per agent. The model cannot upgrade a rejection.
- Decisions: APPROVED FOR SIMULATION, WATCHLIST, REJECTED, INSUFFICIENT DATA. Missing numbers stay missing.
- Paper book: default $1 size, fees, liquidity-based slippage, take-profit, stop, liquidity-drop exit. Every fill is marked simulated.
- Postgres schema in `migrations/0002_solai.sql`. With `DATABASE_URL`, that is Neon or any Postgres. Without it, the server uses embedded Postgres for the life of the process.
- Background monitor inside the server process, plus a Postgres job queue with retry. Redis is not required.
- Live updates over server-sent events at `/api/events`, with polling as backup.
- Phantom connect when the extension is present, otherwise a public-address read of SOL balance and token accounts.

## Credentials you must supply

Set these on the server. Never put them in frontend code.

| Variable | Required | Used for |
| --- | --- | --- |
| `DATABASE_URL` | For durable deploys | Postgres. Omit only for the embedded preview database. |
| `GEMINI_API_KEY` | For model analysis | Primary free tier via Google AI Studio. Default model `gemini-3.5-flash-lite`. |
| `GROQ_API_KEY` | Optional alternative | Groq free plan. Default model `openai/gpt-oss-20b` (100 requests/day). |
| `OPENROUTER_API_KEY` | Optional fallback | Only `:free` models whose live price is $0. Default `google/gemma-4-31b-it:free`. |
| `AI_PROVIDER` | Optional | `auto` (default), `gemini`, `groq`, or `openrouter`. |
| `HELIUS_API_KEY` | Optional | Helius RPC, DAS `getAsset`, deployer transactions. Public RPC is the fallback and rate-limits. |
| `BIRDEYE_API_KEY` | Optional | Birdeye token overview. Skipped when unset. |

GMGN is not called. It has no documented public API in this build.

Model analysis is not run on a timer, so a discovery loop cannot spend a provider quota by itself.

Paid models are not selected. `GEMINI_MODEL`, `GROQ_MODEL`, and `OPENROUTER_MODEL` are accepted only when the id is on the free allowlist. If a free quota is exhausted, that provider is paused until the reset and the screen says so. Groq or OpenRouter is used only when its own key is set and its model is still free. If every configured free provider is paused, analysis stops. Missing numbers are not invented.

Free models checked on 24 December 2026:

| Provider | Model | How it was checked |
| --- | --- | --- |
| Gemini | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-2.5-flash-lite` | Google pricing page: free-tier input and output are free of charge. `gemini-4-carbon` and `gemini-4-neon` are not available on the free tier. |
| Groq | `openai/gpt-oss-20b`, `openai/gpt-oss-120b`, `qwen/qwen3.8-27b` | Groq free-plan table: 10 requests/minute and 100 requests/day. Llama 3.3 70B is not on that table. |
| OpenRouter | `google/gemma-4-31b-it:free`, `google/gemma-4-26b-a4b-it:free`, `z-ai/glm-5.3:free` | Live models API: prompt and completion prices were $0. The server checks the price again before each call. |

## Not claimed

- Restart survival of the embedded preview database. A hosted `DATABASE_URL` is what keeps rows.
- Helius, Birdeye, and GMGN were not live-tested here because those keys are not configured.
- Phantom extension connect was not exercised in a browser that has no Phantom install. Address lookup uses public RPC.
- Redis and BullMQ are not running. The durable queue is the `jobs` table.
- This is not approval to trade real funds.

## Render

The UI and the API are one app. Render hosts them as two services so the static site never opens Postgres. The web service is a long-running Node process. It keeps paper trades, token rows, and the discovery loop alive after the browser closes. There is one loop per process. Restarting the process starts that loop again. It does not start a second one beside the first. Queued work lives in the `jobs` table. A job left `running` for more than five minutes is put back to `pending` on the next cycle. Two processes cannot claim the same row (`for update skip locked`).

The static site was running `npm run build`. That script used to be `vite build`, then `npm run db:migrate`. The client bundle is not written to `dist` (the Vercel preset writes `.vercel/output`), so the static publish failed with `Publish directory dist does not exist` after the migration log. `npm start` used to launch `vite preview`, which is not a production server.

| | Frontend static site | Backend web service |
| --- | --- | --- |
| Root directory | repository root | repository root |
| Build command | `npm install && npm run build:frontend` | `npm install && npm run build:server` |
| Publish directory | `dist` | — |
| Start command | — | `npm start` |
| Server entry | — | `.output/server/index.mjs` on `0.0.0.0:$PORT` |
| Health check | — | `GET /api/health` |
| Environment | `NODE_ENV=production` and `NODE_VERSION=22` only | See below |

`npm start` applies pending migrations, then runs the compiled Nitro server. It does not run `vite preview`. If Postgres cannot be reached during that migration, the process exits before it listens and Render retries. A connection that drops after boot does not kill the process: `/api/health` returns HTTP 503 and the pool error is logged. On SIGTERM the discovery loop stops, the HTTP server closes, and the pool ends.

`npm run build` (Vercel, and a local build) still uses the Vercel preset. Only `npm run build:server` emits the Node server. A Render web service that runs plain `npm run build` is also sent down the Node path because Render sets `RENDER=true`.

Do not set `DATABASE_URL` or any API key on the static site. `build:frontend` removes those variables before Vite runs and refuses to publish a bundle that contains one.

The static site rewrites `/_serverFn/*` and `/api/*` to `https://sol-ai.onrender.com`, and every other path to `/index.html` so a refresh on `/token/...` still loads the app. If the web service hostname is different, change those two rewrite destinations in `render.yaml`.

The browser page on the static site is a different origin from the API. Set `SOLAI_WEB_ORIGINS` on the **web service** to that static origin (the blueprint uses `https://sol-ai-web.onrender.com`). Same-origin calls to the web service itself need no extra origin. Any other origin is rejected.

### Web service environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `NODE_ENV` | yes | `production` |
| `NODE_VERSION` | yes | `22` |
| `HOST` | yes | `0.0.0.0` (`npm start` sets this even if the dashboard value is missing) |
| `DATABASE_URL` | yes | Render Postgres **internal** URL. Not the external URL. |
| `SOLAI_WEB_ORIGINS` | yes, if you use the static site | Comma-separated static-site origins, no trailing slash |
| `GEMINI_API_KEY` | yes, for AI | Primary free-tier provider |
| `GROQ_API_KEY` | no | Second free provider |
| `OPENROUTER_API_KEY` | no | Optional `$0` models only. Paid models are refused |
| `HELIUS_API_KEY` | no | Richer chain reads |
| `BIRDEYE_API_KEY` | no | Richer market reads |

Gemini, Groq, and OpenRouter keys are read on the server only. When every free provider is out of quota, analysis pauses and the response says so. It does not invent numbers and it does not call a paid model.

### Postgres

In the Render Postgres dashboard, copy the **Internal Database URL** into the web service's `DATABASE_URL`. The blueprint does not create that variable for you (`sync: false`), and it does not copy it from the database. Open the **web service**, not the static site: Environment → Add from database → your Postgres instance → Internal Database URL. Leave the static site without it. Do not add a second database from this blueprint if one already exists.

If `DATABASE_URL` is missing or blank, `npm start` exits before it listens and tells you to attach that URL. It does not fall back to the embedded database on Render. That embedded database was measured at about 475MB on its own, and the instance is killed at 512MB. The Render server build does not include it.

The migrator connects with a 10 second timeout, applies `migrations/0002_solai.sql` once, and records it in `_migrations`. `migrations/auth/` is not applied. A second boot logs `up to date` and does not re-run the file. Rows in `tokens`, `paper_trades`, `paper_positions`, `agent_reports`, and `jobs` survive a service restart because they live in Postgres, not in the process. The discovery loop keeps one timer, enriches three queued tokens per cycle, and trims old snapshots, reports, and finished jobs so they do not grow without a limit. Preview without `DATABASE_URL` still uses the embedded database. That data disappears when the preview process exits.
