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

The UI and the API are one app. Render still hosts them as two services so the static site never opens Postgres.

The static site was running `npm run build`. That script used to be `vite build`, then `npm run db:migrate`. The client bundle is not written to `dist` (Nitro writes `.vercel/output`), so the static publish failed with `Publish directory dist does not exist` after the migration log.

| | Frontend static site | Backend web service |
| --- | --- | --- |
| Root directory | repository root | repository root |
| Build command | `npm install && npm run build:frontend` | `npm install && npm run build:server` |
| Publish directory | `dist` | — |
| Start command | — | `npm start` (`node scripts/migrate.mjs`, then the server) |
| Health check | — | `/api/health` |
| Environment | `NODE_ENV=production` only | `DATABASE_URL`, `GEMINI_API_KEY`, optional `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `HELIUS_API_KEY`, `BIRDEYE_API_KEY` |

Do not set `DATABASE_URL` or any API key on the static site. `build:frontend` deletes those variables before Vite runs.

The static site rewrites `/_serverFn/*` and `/api/*` to `https://sol-ai.onrender.com`, and every other path to `/index.html`. If the web service hostname is different, change those two rewrite destinations in `render.yaml`.

