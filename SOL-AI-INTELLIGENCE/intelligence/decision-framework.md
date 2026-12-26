# Decision framework

Authority: `export function decide` in `src/lib/solai/math.ts`. Labels are the `DecisionLabel` union. There is no fifth label.

## Labels

- `REJECTED` — a hard flag fired. Reasons list only the flags that fired.
- `INSUFFICIENT DATA` — a required observation is missing. This is the product's phrase. Do not rename it.
- `WATCHLIST` — observed, but not clearable. Includes thin liquidity, an opposing scam or risk agent, a duplicate mint, cash below the ticket, and price-without-liquidity.
- `APPROVED FOR SIMULATION` — every gate passed. Cap the reported confidence at 0.82. The approval text must say the ticket still requires a wallet signature and is not a profit prediction.

## Confidence

```
confidence = average(agent.confidence)     # 0.2 if no agents were passed
if any support-versus-oppose pair:
  confidence = confidence - 0.12
confidence = clamp(confidence, 0, 1)
```

On `REJECTED`, report `max(confidence, 0.70)`. On approval, report `min(confidence, 0.82)`. Watchlist and insufficient keep the penalized mean.

Quantitative agents use fixed confidences, so the mean is determined by which fields were present, not by a model. Do not invent a second score.

## Gate order

Evaluate top to bottom. Return on the first hit.

| Step | Condition | Label |
| --- | --- | --- |
| 1 | `mintAuthorityEnabled === true`, or `freezeAuthorityEnabled === true`, or `rugDangers.length > 0`, or `topHolderPct >= 50`, or (`devMigrations >= 20` and `(devBalancePct ?? 0) > 2`) | `REJECTED` |
| 2 | `priceUsd` is null | `INSUFFICIENT DATA` |
| 3 | Liquidity is null and 24h volume is null | `INSUFFICIENT DATA` |
| 4 | Liquidity is null | `WATCHLIST` |
| 5 | Liquidity < 5000 | `WATCHLIST` |
| 6 | Scam opposes at ≥ 0.55, or risk opposes at ≥ 0.55 | `WATCHLIST` |
| 7 | Mint already held | `WATCHLIST` |
| 8 | `cashUsd < positionUsd` | `WATCHLIST` |
| 9 | Either authority flag is still null | `INSUFFICIENT DATA` |
| 10 | Otherwise | `APPROVED FOR SIMULATION` |

Step 6 is why a 25× volume ratio or a developer with 8 or more migrations blocks approval: those stances are `oppose`, risk copies that oppose at 0.70, and 0.70 ≥ 0.55. They are not hard rejects.

Step 9 is why an unknown authority cannot ride through on a high liquidity number.

## What approval does not mean

- It is not permission for size above the configured ticket.
- It is not evidence the developer is honest.
- It is not a claim that disabled authorities make the coin safe.
- It does not use the historical neighbours.
- It does not use the organic score, the website link, or the buy-share ratio.
- It does not execute, sign, or build a transaction. The product has a separate swap builder. This skill stops at the label.

## Model merge

See [../agents/final-decision-engine.md](../agents/final-decision-engine.md). Summary: oppose at ≥ 0.6 downgrades approval to watchlist. Nothing upgrades a rejection or an insufficient result. A model final note is appended and is not parsed as a new label.

## Worked checks that already exist as tests

From `math.test.ts`:

- Mint authority enabled → `REJECTED`.
- A Rugcheck danger string → `REJECTED`.
- Liquidity 1000 with an otherwise clean packet → `WATCHLIST`.
- Null price → `INSUFFICIENT DATA`.
- Risk stance forced to `oppose` → `WATCHLIST`, and the disagreement list is non-empty.
- Clean packet and cash available → `APPROVED FOR SIMULATION` with confidence ≤ 0.82.
- Cash 0.20 against the default ticket → `WATCHLIST`.
