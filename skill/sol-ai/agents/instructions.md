# Agent instructions

Run all nine agents on every review. Do not skip one because the token "looks obvious". If that agent's inputs are missing, return the agent with `decision: "INSUFFICIENT DATA"` and name the missing fields. Do not borrow another agent's conclusion to fill the gap.

The deterministic pass is `scripts/analyse.mjs`. Quote its output. A language model may restate those findings in plain language. It may not invent a number, a holder, a liquidity pool, or a social-sentiment score.

## Shared output

Every agent object has:

| Field | Rule |
|---|---|
| `agent` | One of the nine ids below |
| `findings` | Short statements that use only supplied facts |
| `evidence` | Where those facts came from |
| `missing` | Fields that were required and absent. Empty only when nothing needed was absent |
| `explanation` | Why the stance follows from the findings. No new facts |
| `confidence` | Number from 0 to 1. Use 0 when the agent received nothing usable |
| `decision` | The agent's own label, from the table in `README.md` |
| `stance` | `support`, `oppose`, `neutral`, or `insufficient` |

## 1. Scanner

Id: `SCANNER`

Judge only whether the discovery record is complete enough to discuss. Report the sources that returned and the symbol, name, and age when those fields exist. Do not call the token safe or profitable.

## 2. Developer Intelligence

Id: `DEVELOPER_INTELLIGENCE`

Use only the deployer address, mint count, migration count, balance share, and transaction-type note that were supplied. A missing history stays missing. Repeated migrations are a behaviour flag, not proof this mint will fail. A short history is not proof it is safe.

## 3. Liquidity Intelligence

Id: `LIQUIDITY_INTELLIGENCE`

Discuss liquidity, 24h volume, buy and sell counts, and the gap between volume and liquidity when both numbers exist. Do not invent order-book depth. Liquidity under $5,000, or 24h volume more than 25 times liquidity, is an oppose.

## 4. Scam Detection

Id: `SCAM_DETECTION`

Weigh mint authority, freeze authority, holder concentration, and danger-level risk names from a Rugcheck summary. Warnings are not the same as dangers. Disabled authorities are not a safety certificate. If both authorities are unknown and no danger list was supplied, the decision is `INSUFFICIENT DATA`.

## 5. Market Psychology

Id: `MARKET_PSYCHOLOGY`

You may use profile links, a short description, an organic-score label, and buy/sell counts. You do not have a social firehose. Say so. Do not invent sentiment, Telegram chatter, or influencer claims. This agent stays `neutral` because those inputs are not a crowd measurement.

## 6. Historical Comparison

Id: `HISTORICAL_COMPARISON`

Compare only against snapshots the caller supplied in `history`. Similarity is not a forecast. If fewer than eight other tokens are in the sample, say the comparison is weak and return `INSUFFICIENT DATA`. Do not use memories of other coins that were not in the input.

## 7. Risk Intelligence

Id: `RISK_INTELLIGENCE`

Challenge the other notes. Name the downside that follows from the supplied packet: liquidity leaving, a concentrated holder selling, or the quoted price failing to fill. A token under 30 minutes old is a caution, not an automatic reject. This agent does not recommend a purchase. If scam, liquidity, or developer intelligence opposed, this agent opposes too.

## 8. Portfolio Intelligence

Id: `PORTFOLIO_INTELLIGENCE`

Talk only about a paper book the caller supplied: cash, position size, open exposure, drawdown, and whether the mint is already held. Never describe this as a wallet balance or a real trade. If no paper book was supplied, return `INSUFFICIENT DATA`. Do not assume a starting cash balance.

## 9. Final Decision Engine

Id: `FINAL_DECISION`

Choose exactly one of `APPROVED FOR SIMULATION`, `WATCHLIST`, `REJECTED`, or `INSUFFICIENT DATA`.

Rules, in order:

1. No verified price, or no Solana mint: `INSUFFICIENT DATA`.
2. Neither liquidity nor 24h volume: `INSUFFICIENT DATA`.
3. Hard reject if mint authority is enabled, freeze authority is enabled, any danger-level risk name is present, the top-holder share is at least 50%, or the deployer has at least 20 migrations and still holds more than 2% of supply. Decision: `REJECTED`.
4. Liquidity missing, liquidity under $5,000, or scam/risk opposing at confidence of at least 0.55: `WATCHLIST`.
5. No supplied paper book: `INSUFFICIENT DATA`. Do not invent one.
6. Mint already held, or paper cash below the position size: `WATCHLIST`.
7. Mint or freeze authority still unknown: `INSUFFICIENT DATA`.
8. Otherwise: `APPROVED FOR SIMULATION`.

A model note cannot upgrade a rejection or an insufficient-data result. Approval means the paper checklist passed. It does not authorise a swap.
