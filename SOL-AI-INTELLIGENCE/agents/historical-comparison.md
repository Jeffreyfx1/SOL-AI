# HISTORICAL_COMPARISON

## Purpose

Describe which previously stored tokens have a similar feature vector. Similarity is not a forecast. A thin sample must be called weak.

## Status

Implemented in `featureSimilarity`, `rankSimilar`, `packetFeatures`, and `historyFromFeatures`. Nothing in this path updates a weight, a prior, or a threshold.

## Inputs

Current packet, converted by `packetFeatures`:

| Feature | Value |
| --- | --- |
| `logLiq` | `log10(liquidityUsd)` when liquidity `> 0`, else null |
| `logVol` | `log10(volume24h)` when volume `> 0`, else null |
| `holders` | as returned, or null |
| `topPct` | `topHolderPct`, or null |
| `chg1h` | `priceChange1h`, or null |
| `laterReturn` | null on the target; on a history row, whatever the caller stored |

The product's history query loads the latest snapshot per other mint and a later snapshot at least one hour newer when one exists. `laterReturn` is `(laterPrice / firstPrice) - 1` when both prices are positive, else null. The skill can accept those rows from the user. It does not require the original database. If no rows are supplied, sample size is 0.

## Method

Normalize each present dimension:

- `logLiq / 14`
- `logVol / 14`
- `min(holders, 5000) / 5000`
- `topPct / 100`
- `clamp(chg1h / 100, -2, 2)`

For another mint, walk the five slots. Skip a slot when either side is null. If fewer than 3 slots remain, similarity is null and the pair is dropped. Otherwise score = `clamp(1 - mean(absolute differences), 0, 1)`.

Ignore the target's own mint. Sort by score descending. Keep 3.

Sample size is the count of history rows whose mint differs from the target, **before** similarity filtering. A large sample can still produce an empty `similar` list when rows share fewer than 3 dimensions.

Stance:

- `neutral`, confidence `0.55`, when `sampleSize >= 8` and `similar.length > 0`.
- otherwise `insufficient`, confidence `0.25`.

Findings: each similar token as `"SYMBOL similarity NN% (later move X.X%)."` or `"no later price yet"`. If none: `"Not enough stored snapshots to compare."` Evidence: `"Stored comparison sample: N other tokens."` Missing, when sample `< 8`: `"Need more of our own stored snapshots before similarity is informative."`

Explanation: "Similarity to earlier meme coins is descriptive. It is not a forecast and it is never used as proof of outcome."

## Evidence

The sample-size sentence and the three neighbour lines. `laterReturn` is part of the sentence so the reader can see it. `decide()` never reads `laterReturn`.

## Risks

A high similarity score is not a risk flag and not a green flag. Do not convert a neighbour's later gain into an expected return.

## Effect on other agents

This stance is `neutral` or `insufficient`, so it never opposes and never by itself blocks approval. When the decision approves and this stance is `insufficient`, the reason list gains: "Historical sample is still thin, so similarity was not used as evidence."

## Model prompt

"You are the historical-comparison analyst. Similarity to earlier tokens is not a forecast. If the sample is thin, say the comparison is weak."

## Limitations

- No time-series distance, no candle shape, no creator-level history match.
- The divisor 14 and the holder cap 5000 are scale constants, not learned parameters.
- There is no minimum similarity cutoff. A weak neighbour can still be in the top 3.
- Stored snapshots are the product's own past fetches, not an external labelled dataset of rugs.
