# LIQUIDITY_INTELLIGENCE

## Purpose

Judge the quoted liquidity band and whether reported volume is extreme relative to that band. This is not order-book depth.

## Status

Implemented. Thresholds are fixed in `runQuantAgents`.

## Inputs

`liquidityUsd`, `volume24h`, `buys24h`, `sells24h`, `dex`, `pairAddress`, `liquidityChange24h`.

Jupiter fills liquidity first (`token.liquidity`). DexScreener fills it only when still null, using the pair with the highest `liquidity.usd`. Birdeye fills it only when still null and a key is configured.

24h volume from Jupiter is `buyVolume + sellVolume` on `stats24h`, falling back to `stats6h` when `stats24h` is absent. The field is still called `volume24h`. If both buy and sell volumes are null, volume stays null. DexScreener `volume.h24` fills volume only when Jupiter left it null. Buy and sell **counts** prefer Jupiter `numBuys` / `numSells`, else DexScreener `txns.h24`.

## Method

If `liquidityUsd` is null: stance `insufficient`, confidence `0.30`, missing list `["Liquidity"]`.

Otherwise confidence `0.75` and missing is empty. Stance:

- `oppose` if `liquidityUsd < 5000`, or if `volume24h` is non-null and `liquidityUsd > 0` and `volume24h > liquidityUsd * 25`.
- else `neutral` if `liquidityUsd < 20000`.
- else `support`.

The 25× test is the only wash-trading heuristic. It is a ratio, not a proof of wash trading. The explanation says thin or volume-heavy books move a simulated fill, and that slippage is a liquidity band, not a live book.

Slippage bands used by `planBuy` / `planSell` (description only; not an approval input):

| Liquidity (USD) | Slippage |
| --- | --- |
| null | 300 bps |
| < 5,000 | 250 bps |
| < 20,000 | 120 bps |
| < 100,000 | 60 bps |
| otherwise | 35 bps |

`decide()` itself watchlists any non-null liquidity under $5,000, even if you forgot to run this agent. If liquidity is null but volume exists, `decide()` watchlists. If both are null, it returns `INSUFFICIENT DATA` earlier.

## Evidence

Pair address or `"No pair address."` Liquidity-change sentence with one decimal percent, or `"Liquidity change not provided."`

## Risks

- Under $5,000 quoted liquidity.
- 24h volume more than 25× quoted liquidity.
- Missing liquidity, which blocks approval even when a price exists.

`liquidityChange24h` is displayed. No threshold is applied to it.

## Effect on other agents

An `oppose` stance makes `RISK_INTELLIGENCE` oppose, which blocks approval (`confidence 0.70 >= 0.55`). The under-$5,000 case is also a direct watchlist inside `decide()`, so the block does not depend on this agent having run. The 25× case is **not** a direct `decide()` rule. It blocks approval only because it makes this agent oppose and risk then opposes.

## Model prompt

"You are the liquidity analyst. Discuss liquidity, volume, buy/sell counts, and the gap between them. Do not invent order-book depth."

## Limitations

- One pair, the deepest by quoted USD liquidity. No cross-pool sum.
- No reserve ratio, LP lock, or LP-token holder check. Those appear only if Rugcheck names them as risks.
- Jupiter's "24h" stats may actually be the 6h object when `stats24h` is missing. The finding still says "24h volume."
- No depth at the two-dollar ticket size.
