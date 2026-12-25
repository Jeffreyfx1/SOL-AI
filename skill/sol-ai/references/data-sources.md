# Data sources

The review script does not fetch. The host may fill a packet from the public endpoints below, then pass the packet to `scripts/analyse.mjs`. If a call fails, record the failure in `sourceErrors` and leave the field null. Do not substitute a guess.

These are the same public sources the SOL-AI website uses when no optional key is configured. The skill does not read that website.

## Required for a complete review

| Field | Public source | If it fails |
|---|---|---|
| Mint exists, symbol, name, price, liquidity, holders, market cap, organic score, created time, deployer, audit block | `GET https://lite-api.jup.ag/tokens/v2/search?query=<mint>` | Leave the missing fields null. Add `jupiter: <reason>` to `sourceErrors`. |
| Pair address, dex, a second price and liquidity, 24h volume, buy and sell counts | `GET https://api.dexscreener.com/token-pairs/v1/solana/<mint>` | Do not invent a pool. DexScreener may fill a field only when Jupiter left it null. |
| Danger and warning names, normalised score | `GET https://api.rugcheck.xyz/v1/tokens/<mint>/report/summary` | Leave `rugDangers` empty and `rugScoreNormalised` null. Do not treat an empty list as "safe" when the request failed. Record the error. |
| Mint authority and freeze authority | Solana JSON-RPC `getAccountInfo` with `{"encoding":"jsonParsed"}` on `https://api.mainnet-beta.solana.com` | Leave both authorities null. The final decision cannot be an approval. |

Use a mint only when it matches a Solana address: base58, 32 to 44 characters, no spaces. Search results must be matched on the mint, not on the first row.

## How to read the payloads

Jupiter search returns a list. Keep the row whose `id` equals the mint.

- `usdPrice`, `liquidity`, `holderCount`, `mcap`, `organicScore`, `organicScoreLabel`, `createdAt`, `dev`
- `audit.mintAuthorityDisabled` true means `mintAuthorityEnabled` false. The opposite mapping applies to freeze. If the boolean is absent, the field stays null.
- `audit.topHoldersPercentage`, `devBalancePercentage`, `devMigrations`, `devMints`
- Volume and trade counts come from `stats24h` or, if that object is absent, `stats6h`: `buyVolume + sellVolume`, `numBuys`, `numSells`, `liquidityChange`
- One-hour price change comes from `stats1h.priceChange` only

DexScreener returns pairs. Use the pair with the highest `liquidity.usd`. Do not average pairs. `priceUsd` on that payload is often a string. Parse it only when `Number` is finite.

Rugcheck `risks[]`: `level` of `danger` appends `name` to `rugDangers`. `warn` or `warning` appends to `rugWarnings`. Other levels are ignored, not reclassified.

RPC: use the parsed mint account. `mintAuthority` or `freezeAuthority` set to a non-null value means that authority is enabled. A missing account is not the same as a disabled authority.

## Optional sources, not assumed

| Source | When it exists | Skill behaviour |
|---|---|---|
| Birdeye `public-api.birdeye.so` | Only if the caller already has `BIRDEYE_API_KEY` in their own environment | Do not ask the user to paste the key into chat. If it is absent, skip Birdeye and say so. |
| Helius RPC or address history | Only if the caller already has `HELIUS_API_KEY` | Same rule. Without it, `devHistoryNote` stays null. |
| GMGN | No documented public API is used by SOL-AI | Do not call undocumented GMGN hosts. |

## What is not a source

- The SOL-AI dashboard, its Postgres database, or its event stream
- A wallet balance, unless the user typed a paper-ledger figure themselves
- Memory of a token from an earlier chat that is not in this packet
- Agensi market tools, unless the call actually returned. See `mcp.md`
