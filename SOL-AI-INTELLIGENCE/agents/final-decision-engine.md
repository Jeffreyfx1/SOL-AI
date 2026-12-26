# FINAL_DECISION

## Purpose

Choose exactly one of `APPROVED FOR SIMULATION`, `WATCHLIST`, `REJECTED`, or `INSUFFICIENT DATA`, and list the reasons and disagreements that produced it.

## Status

The quantitative decision is `decide()` in `math.ts`. It is fully implemented and is the authority.

The model agent with the same id is a constrained commentator. `mergeModelFindings` does not let that commentator replace the label except for one downgrade.

The product stores a ninth quantitative report whose stance is derived from the label: approval → `support`, rejection → `oppose`, insufficient → `insufficient`, watchlist → `neutral`. Findings are the reason strings. Evidence is `packet.sources`. Missing is `packet.sourceErrors`. That stored row is a projection of `decide()`, not a ninth analysis.

## Inputs

All quantitative `AgentFinding`s, the `MarketPacket`, and the `PortfolioContext`.

The model, when used, also receives `quantitativeFindings` and `quantitativeDecision` inside a JSON payload clipped at 14,000 characters.

## Method

The order is the method. First match returns. Do not apply a later gate "as well" and then pick the harsher label by taste. The code never reaches the later gate.

1. Build disagreements: every unordered pair of agents where one stance is `support` and the other is `oppose`. Comparison of agent id strings uses `>=` to visit each pair once. `neutral` and `insufficient` do not qualify.
2. Confidence = mean of the confidences passed in, or `0.2` if the list is empty. If any disagreement exists, subtract `0.12`. Clamp to `[0, 1]`.
3. Hard reject if any of:
   - `mintAuthorityEnabled === true`
   - `freezeAuthorityEnabled === true`
   - `rugDangers.length > 0`
   - `topHolderPct != null && topHolderPct >= 50`
   - `devMigrations != null && devMigrations >= 20 && (devBalancePct ?? 0) > 2`
   Return `REJECTED`. Confidence becomes `max(confidence, 0.7)` then clamped. Reasons name each flag that fired, not the ones that did not.
4. If `priceUsd == null`: `INSUFFICIENT DATA`. Reason: "No verified price from Jupiter or DexScreener."
5. If `liquidityUsd == null && volume24h == null`: `INSUFFICIENT DATA`. Reason: "Neither liquidity nor 24h volume was returned by a provider."
6. Let `challenged` be true when scam opposes at confidence `>= 0.55` or risk opposes at confidence `>= 0.55`.
7. If `liquidityUsd == null`: `WATCHLIST`. Reason: "Price exists but liquidity was not provided. Not approved."
8. If `liquidityUsd < 5000`: `WATCHLIST`. Reason includes the formatted dollar amount and the words `$5,000 simulation floor`.
9. If `challenged`: `WATCHLIST`. Reason: "Scam or risk agent opposed this token. Approval is blocked when those agents disagree."
10. If `alreadyHeld`: `WATCHLIST`.
11. If `cashUsd < positionUsd`: `WATCHLIST`.
12. If either authority is still null: `INSUFFICIENT DATA`. Reason: "Mint or freeze authority was not confirmed on-chain or by Jupiter audit."
13. Else `APPROVED FOR SIMULATION`. Confidence is `min(confidence, 0.82)` then clamped. Reasons:
    - "Price, liquidity, and authority checks passed, and no hard risk flag fired."
    - A sentence that names the ticket size and says Phantom must sign, the server cannot send it alone, and this is not a profit prediction.
    - If historical comparison is missing or its stance is `insufficient`: "Historical sample is still thin, so similarity was not used as evidence."

## Model merge

After the label exists, an optional model pass may run.

- Collect model agents with `stance === "oppose"` and `confidence >= 0.6`. Append a disagreement line for each: `Model AGENT opposed (explanation clipped to 180 characters)`.
- If the quantitative label is `APPROVED FOR SIMULATION` and that list is non-empty, replace the label with `WATCHLIST`, set confidence to `min(quant confidence, 0.6)`, and add "Downgraded from approval because a model agent opposed with confidence ≥ 0.6."
- If the quantitative label is `REJECTED` or `INSUFFICIENT DATA`, append "The model cannot upgrade a rejection or an insufficient-data result." Leave the label.
- If a model `FINAL_DECISION` finding exists, append `Model final note: ` plus its explanation clipped to 280 characters. This note does not change the label by itself. A model "approval" cannot override step 13's failure, and a model "rejection" does not reject unless it also met the oppose-and-0.6 rule on an approval.

If the model run fails entirely, keep the quantitative decision and surface the error. Do not write fake model findings.

## Model prompt

"You are the final decision analyst. Choose APPROVED FOR SIMULATION, WATCHLIST, REJECTED, or INSUFFICIENT DATA. APPROVED FOR SIMULATION means this memecoin is cleared for one two-dollar live buy that Phantom must sign. It is not a paper fill and it is not permission for a larger trade. If evidence is missing or agents disagree, do not approve."

Plus the shared schema instruction: one JSON object, keys `stance`, `confidence`, `findings`, `evidence`, `missing`, `explanation`. Use only numbers present in the payload. If a figure is absent, name it in `missing` and do not estimate it.

The model's `stance` is still the four-way stance enum (`support | oppose | neutral | insufficient`), not the decision label. The label inside its explanation is prose. The merge function reads stance and confidence, not a parsed label from the explanation. If you implement the model yourself, do not pretend an explanation string outranks `decide()`.

## Limitations

- There is no weighted vote and no score threshold such as "above 70 approve."
- Empty agent list still runs the packet gates. Confidence falls back to 0.2 before penalties.
- Legacy string `"APPROVED"` is accepted by `nextAutoTrade` and is never emitted here.
- The engine does not re-open a `REJECTED` mint inside `decide()` when newer data arrives. A later cycle simply runs `decide()` again on a new packet.
