# Data sources

No keys belong in a skill report. The names below are the ones `credentialState()` and `buildPacket` use.

| Source | Key | Used for | If unavailable |
| --- | --- | --- | --- |
| DexScreener profiles and boosts | none | Discovery, description, link flags | Skip discovery. Record the error. A named mint can still be analysed. |
| DexScreener token pairs `https://api.dexscreener.com/token-pairs/v1/solana/{mint}` | none | Deepest pair, fallback price, liquidity, volume, tx counts, 1h change, socials | Leave pair fields empty. Do not invent a pool. |
| Jupiter `https://lite-api.jup.ag/tokens/v2/search?query={mint}` | none | Primary market and audit block | Price may still come from DexScreener or Birdeye. No price at all → `INSUFFICIENT DATA`. |
| Rugcheck `https://api.rugcheck.xyz/v1/tokens/{mint}/report/summary` | none | `score_normalised`, danger and warn names | Dangers stay empty. Missing summary is recorded. Not a pass. |
| Solana RPC `getAccountInfo` | `HELIUS_API_KEY` optional | Parsed mint and freeze authorities. Public RPC `https://api.mainnet-beta.solana.com` is the fallback | Keep Jupiter's audit flags. If those were also missing, authorities stay null and approval is impossible. |
| Helius `getAsset` | `HELIUS_API_KEY` | Source tag only | Skip. |
| Helius address transactions, limit 8 | `HELIUS_API_KEY` | Deployer `devHistoryNote` | Note stays null. Developer missing-list says history was not indexed. |
| Birdeye `https://public-api.birdeye.so/defi/token_overview` | `BIRDEYE_API_KEY` | Fills empty price, liquidity, holders. Header `x-chain: solana` | Skip. |
| GMGN | none, deliberately | Not called | Do not scrape an undocumented endpoint. |

Provider order inside one packet is fixed: Jupiter, DexScreener, Rugcheck, RPC, Birdeye, Helius. A later source fills a field only where the code says so. Authorities are the exception: a successful parsed mint overwrites Jupiter.

## Free model providers (optional commentary)

Not market data. Used only by `runFreeAgents`.

| Order | Provider | Env key | Allowlist (verified 2026-12-24 in `catalog.ts`) |
| --- | --- | --- | --- |
| 1 | Gemini | `GEMINI_API_KEY` | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-2.5-flash-lite` |
| 2 | Groq | `GROQ_API_KEY` | `openai/gpt-oss-20b`, `openai/gpt-oss-120b`, `qwen/qwen3.8-27b` (documented cap 100 requests/day each) |
| 3 | OpenRouter | `OPENROUTER_API_KEY` | `google/gemma-4-31b-it:free`, `google/gemma-4-26b-a4b-it:free`, `z-ai/glm-5.3:free` |

`AI_PROVIDER=auto` tries that order. An explicit provider that has no key fails without calling the others. An override model not on the allowlist fails the plan. Paid ids are not selected. The skill can run with zero model keys; the quantitative decision does not need them.

Generation: temperature 0.1, 700 max tokens, JSON response mode, 20 second abort, up to 3 attempts for transient failures and for short rate-limit waits (retry-after ≤ 8 seconds). Auth and quota pause that model until the retry time or the next UTC midnight. The request is not retried on a paid tier.

## What this skill should call

When a tool is available, prefer public Jupiter, DexScreener, and Rugcheck reads, then a parsed mint account if an RPC tool exists. If no tool exists, ask for a packet or classify only the fields the user pasted, and mark every absent field missing.

Do not send transactions. Do not ask for seed phrases, private keys, or API keys in the report body.
