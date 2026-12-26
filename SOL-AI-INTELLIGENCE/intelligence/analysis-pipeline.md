# Analysis pipeline

Source of the order: `cycle` and `enrich` in `engine.server.ts`, `buildPacket` in `providers.ts`, `runQuantAgents` in `quant.ts`, `decide` in `math.ts`, and `analyseWithAi` for the optional model pass.

The skill does not need the database. It needs the same information, in this order.

## 1. Token discovery

Implemented. Two public DexScreener feeds. Solana rows only. Deduped by mint. Capped at 40. Errors from either feed are kept and do not abort the other feed. A user-supplied mint skips discovery. The product also upserts the mint and skips enrichment when a snapshot is younger than 20 minutes. The skill may analyse immediately.

Not implemented: Pump.fun firehose, Raydium new-pool websocket, GMGN trending, a quality ranker.

## 2. Market data collection

Implemented inside `buildPacket`. Calls happen in this order, each failure appended to `sourceErrors`, successful host name appended to `sources`:

1. Jupiter `lite-api` token search. Primary price, liquidity, holders, market cap, organic score and label, creation time, deployer, audit block, 24h (or 6h) stats, 1h price change.
2. DexScreener token-pairs for Solana. Best pair by `liquidity.usd`. Fills symbol, name, pair, dex, and any of price, liquidity, volume, buy/sell counts, 1h change that are still empty. Socials and websites can raise the link flags.
3. Rugcheck summary. Score and risk names.
4. RPC `getAccountInfo` jsonParsed. On a parsed mint, overwrites both authority flags. Source id is `helius-rpc` when `HELIUS_API_KEY` is set, otherwise `solana-public-rpc`.
5. Birdeye token overview, only with `BIRDEYE_API_KEY`. Fills empty price, liquidity, holders.
6. Helius `getAsset`, only with a key. Success is a source tag. Body is not parsed. Then up to 8 recent transactions for the deployer, reduced to a type list.

HTTP JSON responses are cached 40 seconds in the product, 24 entries, 9 second timeout. You may refetch. Do not treat a timeout as a zero.

## 3. Developer investigation

Implemented only as the audit numbers plus the optional type list. No second hop, no funding trace, no programme-derived deployer. See [../agents/developer-intelligence.md](../agents/developer-intelligence.md).

## 4. Liquidity analysis

Implemented as the quoted-USD rules and the 25× volume ratio. No pool-reserve fetch. See [../agents/liquidity-intelligence.md](../agents/liquidity-intelligence.md).

## 5. Scam and manipulation detection

Implemented as authority flags, Rugcheck danger and warn names, and holder-percentage bands. No wash-trade detector beyond the liquidity agent's 25× ratio. No unique-buyer count. See [../agents/scam-detection.md](../agents/scam-detection.md).

## 6. Market psychology

Implemented as profile metadata and the buy-share ratio. Stance cannot leave `neutral`. See [../agents/market-psychology.md](../agents/market-psychology.md).

## 7. Historical pattern comparison

Implemented as a five-dimension similarity against stored snapshots. `laterReturn` is displayed only. See [../agents/historical-comparison.md](../agents/historical-comparison.md).

## 8. Risk evaluation

Implemented as the risk agent plus the hard-reject list inside `decide()`. See [risk-framework.md](risk-framework.md).

## 9. Portfolio context

Implemented as ticket, recorded cash, and duplicate-mint checks. No live balance read. See [../agents/portfolio-intelligence.md](../agents/portfolio-intelligence.md).

## 10. Final intelligence decision

Implemented as `decide()`, then optionally `runFreeAgents` and `mergeModelFindings`. The quantitative function is sufficient. The model is not required to classify. See [decision-framework.md](decision-framework.md).

## Coordination

`setLive({ activeAgents })` in the product is a progress display. It is not a message bus between agents. Quantitative agents communicate only by being in the same array: risk reads earlier stances, and `decide()` reads scam, risk, and historical stance by id. Model agents do not see each other's completions. They all see the same quantitative bundle. Two model calls are in flight at once. Their array is sorted back to `AGENT_IDS` order before save.

There is no debate round and no re-vote after risk speaks.
