# Example: risk assessment

Constructed inputs. Not a live token.

## Case A — hard reject

`mintAuthorityEnabled: true`, liquidity `$80,000`, no Rugcheck row.

`decide()` returns `REJECTED` at step 1. The reason is "Mint authority is still enabled." Deep liquidity is irrelevant. Confidence is at least 0.70. Scam agent would also oppose, and that disagreement list is still attached, but the label does not wait for it.

The same label is returned for `rugDangers: ["Creator history of rugged tokens"]` even when both authorities are disabled. That string is the test fixture in `math.test.ts`. Any danger name is enough. The normalised Rugcheck score is not consulted.

## Case B — concentration bands

| `topHolderPct` | Scam stance | Decision, if nothing else is wrong |
| --- | --- | --- |
| 18 | `support` | Can approve |
| 30 | `neutral` (25 ≤ pct < 40, no danger flag) | Can approve. Neutral does not block |
| 45 | `oppose` | `WATCHLIST` via risk, not `REJECTED` |
| 50 | `oppose`, and the hard reject fires | `REJECTED` ("Top-holder concentration is 50.0%.") |

## Case C — migrations

| Migrations | Balance % | Developer stance | Label if the rest is clean |
| --- | --- | --- | --- |
| 1 | 0.4 | `support` | Can approve |
| 4 | 10 | `neutral` | Can approve. Neutral is not a block |
| 8 | 0 | `oppose` | `WATCHLIST` because risk opposes |
| 20 | 0 | `oppose` | `WATCHLIST` only. Balance is not `> 2`, so no hard reject. `?? 0` makes a null balance fail the conjunction the same way |
| 20 | 2.01 | `oppose` | `REJECTED` |

## Case D — thin book

Price present, `liquidityUsd: 1000`, authorities disabled, no dangers.

Liquidity agent opposes (under 5000). `decide()` hits the `$5,000 simulation floor` watchlist **before** the challenged-agent step, so the published reason is the floor sentence. Risk also opposes. The disagreement list is non-empty if any other agent supports, which scanner, scam, and portfolio will when the rest of this case is clean. Do not drop those pairs.

`liquidityUsd: null`, `volume24h: 9000`, price present → `WATCHLIST` with "Price exists but liquidity was not provided."

`liquidityUsd: null`, `volume24h: null`, price present → `INSUFFICIENT DATA` at step 3, before the watchlist branch.

`priceUsd: null` → `INSUFFICIENT DATA` even if liquidity is large.

## Case E — model cannot rescue a reject

Quantitative result `REJECTED` because mint authority is enabled. A model `FINAL_DECISION` explanation that says the token looks fine is appended, at most 280 characters, under "Model final note:". The label stays `REJECTED`. The merge adds "The model cannot upgrade a rejection or an insufficient-data result."

## Case F — model can only downgrade

Quantitative result `APPROVED FOR SIMULATION`. Model `RISK_INTELLIGENCE` returns `oppose` at confidence `0.61`. Merged label `WATCHLIST`, confidence `min(quant, 0.6)`, plus the downgrade sentence. An oppose at `0.59` does **not** downgrade (the model floor is 0.6, not 0.55).

## Case G — age is not a reject

Created 10 minutes ago, every numeric gate clean. Risk's finding includes the under-30-minute caution. The decision can still be `APPROVED FOR SIMULATION`. Say the caution in the narrative. Do not pretend the code blocked it.
