# Example: agent consensus

Constructed stances. The point is the pair list and the gate, not a story about a real coin.

## Quantitative board

| Agent | Stance | Confidence |
| --- | --- | --- |
| SCANNER | support | 0.80 |
| DEVELOPER_INTELLIGENCE | oppose | 0.72 |
| LIQUIDITY_INTELLIGENCE | support | 0.75 |
| SCAM_DETECTION | support | 0.78 |
| MARKET_PSYCHOLOGY | neutral | 0.34 |
| HISTORICAL_COMPARISON | insufficient | 0.25 |
| RISK_INTELLIGENCE | oppose | 0.70 |
| PORTFOLIO_INTELLIGENCE | support | 0.90 |

Developer opposed, so risk opposed. That is the copy rule, not a second discovery.

Psychology's `neutral` and history's `insufficient` create **no** pairs.

Support/oppose pairs (ids compared as strings so each pair is stored once):

- `DEVELOPER_INTELLIGENCE oppose vs LIQUIDITY_INTELLIGENCE support`
- `DEVELOPER_INTELLIGENCE oppose vs PORTFOLIO_INTELLIGENCE support`
- `DEVELOPER_INTELLIGENCE oppose vs SCAM_DETECTION support`
- `DEVELOPER_INTELLIGENCE oppose vs SCANNER support`
- `LIQUIDITY_INTELLIGENCE support vs RISK_INTELLIGENCE oppose`
- `PORTFOLIO_INTELLIGENCE support vs RISK_INTELLIGENCE oppose`
- `RISK_INTELLIGENCE oppose vs SCAM_DETECTION support`
- `RISK_INTELLIGENCE oppose vs SCANNER support`

The exact stored order follows the nested loop in `decide()`, which walks agents in array order and skips when `a.agent >= b.agent`. A report is wrong if it omits a pair. It is not wrong if the sentence order differs, as long as every pair is present.

Risk's own finding also contains a prose line of the form "Disagreement: DEVELOPER_INTELLIGENCE oppose while SCANNER, LIQUIDITY_INTELLIGENCE, SCAM_DETECTION support." Portfolio is not in that prose line, because portfolio is pushed after risk runs. Portfolio **is** in the formal list above. Keep both. Do not delete the prose line for being older, and do not delete the formal pairs for being longer.

## Label

Assume the packet has no hard reject, price and liquidity are healthy, authorities are disabled, the mint is not held, and cash covers the ticket.

Step 6 still matches: risk opposes at 0.70 ≥ 0.55. Label `WATCHLIST`. Reason: "Scam or risk agent opposed this token. Approval is blocked when those agents disagree."

Confidence:

```
mean = (0.80+0.72+0.75+0.78+0.34+0.25+0.70+0.90) / 8 = 0.655
pairs exist → 0.655 - 0.12 = 0.535
```

Reported confidence 0.535. The approval cap of 0.82 does not apply, because the label is not an approval. The reject floor of 0.70 does not apply either.

## What "consensus" is not allowed to do

Five supportive agents do not outvote two opposing agents. There is no 5-to-2 approve rule.

A model pass that returns `support` for all nine agents does not flip this watchlist to `APPROVED FOR SIMULATION`. Do not flip a watchlist to an approval by counting supportive model stances. `mergeModelFindings` only downgrades an approval. It leaves `WATCHLIST` in place and may append a model final note.

If instead the packet has mint authority enabled, the label is `REJECTED` and these same pairs are still returned. The supportive agents do not dilute the reject.
