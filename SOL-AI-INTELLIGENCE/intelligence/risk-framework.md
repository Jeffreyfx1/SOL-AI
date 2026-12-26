# Risk framework

Risk is a set of explicit gates, not a blended 0–100 "risk score." Rugcheck's normalised score is stored on the packet and never gated.

## Hard rejects (`REJECTED`)

These outrank every other consideration, including a supportive model and a deep liquidity pool.

| Signal | Cutoff | Source field |
| --- | --- | --- |
| Mint authority | enabled (`true`) | Jupiter audit, overwritten by parsed mint account when RPC succeeds |
| Freeze authority | enabled (`true`) | same |
| Rugcheck danger | one or more names at `level === "danger"` | summary `risks[]` |
| Holder concentration | `topHolderPct >= 50` | Jupiter `audit.topHoldersPercentage` |
| Serial deployer still holding | `devMigrations >= 20` and `(devBalancePct ?? 0) > 2` | Jupiter audit |

If `devBalancePct` is null, the conjunction treats it as 0, so the balance half fails and this reject does **not** fire on migrations alone.

## Approval blocks (`WATCHLIST`, unless a hard reject already fired)

| Signal | Where it is detected |
| --- | --- |
| Quoted liquidity under $5,000 | `decide()` directly, and liquidity agent `oppose` |
| Liquidity missing while price exists | `decide()` |
| Volume greater than 25× liquidity | liquidity agent `oppose` → risk `oppose` → step 6 |
| Deployer migrations ≥ 8 | developer agent `oppose` → risk `oppose` → step 6 |
| Migrations in [3, 8) | developer `neutral`. Does not block by itself |
| Top holders in [40, 50) | scam `oppose` → risk `oppose` → watchlist, not reject |
| Top holders in [25, 40) | scam `neutral` when no danger flag. Does not block by itself |
| Rugcheck warn / warning names | scam `neutral`. Does not block by itself |
| Scam or risk `oppose` at confidence ≥ 0.55 | `decide()` step 6 |
| Mint already open | portfolio / `decide()` |
| Recorded cash below ticket | portfolio / `decide()` |
| Model agent `oppose` at ≥ 0.6 after an approval | `mergeModelFindings` only |

## Cautions that do not change the label

- Age under 30 minutes. Written by risk. Not a reject.
- Unknown age. Same sentence, no penalty.
- Organic score. Printed by psychology.
- Buy share. Printed by psychology.
- Similarity and `laterReturn`. Printed by history.
- `liquidityChange24h`. Printed, no cutoff.
- `rugScoreNormalised`. Printed, no cutoff.
- `devMints` count. Printed, no cutoff.
- Open-position count, marked exposure, max drawdown. Printed, no cutoff.
- Helius transaction-type list. Printed inside the developer evidence, not parsed.

## Exit rules (holdings, not new-token classification)

`exitSignal` in `math.ts`, used when describing an existing mark:

- `TAKE_PROFIT` when `pnlUsd / costUsd >= 0.40`
- `STOP_LOSS` when `pnlUsd / costUsd <= -0.25`
- `LIQUIDITY_DROP` when entry liquidity is positive and current liquidity is under half of entry

`nextAutoTrade` calls `exitSignal` with `entryLiquidity: null`, so `LIQUIDITY_DROP` does not come out of that helper. A `REJECTED` decision on a held mint is a sell reason in that helper even without an exit signal. This skill does not instruct a sale. If you report an exit label, show the inputs and name which function would emit it.

## Slippage is not a risk reject

`slippageBps` only changes a modelled fill. `liveSlippageBps` is a different table used by the product's swap builder (null → 200 bps, under 5,000 → 300, under 20,000 → 150, under 100,000 → 100, else 80). Quoting the wrong table is an error.
