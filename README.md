# SOL-AI

Solana meme-coin intelligence and paper-trading terminal.

Simulated trading only. The app never asks for a seed phrase or private key and never sends a wallet transaction.

## What is real

- Token discovery from DexScreener's public Solana profile and boost feeds.
- Per-mint evidence from Jupiter, DexScreener pairs, Rugcheck, and Solana JSON-RPC. Helius and Birdeye are used only when their server keys are set.
- Nine agents. A quantitative pass runs on every enrichment. Grok runs only when you press Analyse, with a separate prompt per agent. Grok cannot upgrade a rejection.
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
| `XAI_API_KEY` or `GROK_API_KEY` | For Grok analysis | xAI chat completions, model `grok-4.5`. |
| `HELIUS_API_KEY` | Optional | Helius RPC, DAS `getAsset`, deployer transactions. Public RPC is the fallback and rate-limits. |
| `BIRDEYE_API_KEY` | Optional | Birdeye token overview. Skipped when unset. |

GMGN is not called. It has no documented public API in this build.

Grok is not run on a timer, so a discovery loop cannot spend the API key by itself.

## Not claimed

- Restart survival of the embedded preview database. A hosted `DATABASE_URL` is what keeps rows.
- Helius, Birdeye, and GMGN were not live-tested here because those keys are not configured.
- Phantom extension connect was not exercised in a browser that has no Phantom install. Address lookup uses public RPC.
- Redis and BullMQ are not running. The durable queue is the `jobs` table.
- This is not approval to trade real funds.
