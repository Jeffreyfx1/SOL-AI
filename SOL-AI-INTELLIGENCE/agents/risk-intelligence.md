# RISK_INTELLIGENCE

## Purpose

Challenge the quantitative notes already produced. Name the downside. Do not soften a danger flag. This agent does not send a swap and does not invent a second price.

## Status

Implemented. It is adversarial relative to the earlier agents, not a separate data fetch.

## Inputs

The packet, the age in minutes, and the agents already pushed: scanner, developer, liquidity, scam, psychology, historical comparison. Portfolio has not run yet. `sourceErrors` are copied into this agent's missing list.

## Method

`young` is true only when age is non-null and `< 30`. The finding then says early prints are noisy and that this is a caution, not an automatic reject. Unknown age uses the other sentence: "Age is outside the ultra-fresh band, or the creation time is unknown." There is no branch that rejects for being young or for being old.

`riskOppose` is true when scam, liquidity, or developer stance is `oppose`.

Stance, confidence fixed at `0.70`:

- `oppose` if `riskOppose`
- else `insufficient` if `priceUsd` is null
- else `neutral`

Findings always include:

1. The age sentence.
2. A disagreement sentence from agents so far (see below).
3. The fixed downside sentence: "Downside case: liquidity can leave, a concentrated holder can sell, or the quoted price never fills at the displayed size."

Evidence is one fixed sentence: "Risk reads the other quantitative agents and the raw packet. It does not invent a second price."

Explanation: "Risk can block a live approval. It does not send a swap."

Disagreement sentence, not the formal pair list (`decide()` builds that separately):

- If at least one earlier agent opposes and at least one supports: `"Disagreement: A, B oppose while C, D support."`
- Else if any oppose: `"Opposing agents: A, B."`
- Else: `"No quantitative oppose-versus-support split yet."`

Psychology cannot appear as a side. It is always neutral. History is neutral or insufficient.

## Risks

This agent **is** the aggregation of earlier opposes. It also restates the structural downside (liquidity leaving, a concentrated seller, a quote that will not fill). It adds no new numeric test.

`decide()` blocks approval when this stance is `oppose` and confidence `>= 0.55`. Confidence is 0.70, so every risk oppose blocks approval. The label in that case is `WATCHLIST` unless a hard reject already returned `REJECTED`.

A hard reject does not need this agent. Mint authority, freeze authority, Rugcheck dangers, top holders `>= 50`, and the developer 20-migration conjunction reject even if this agent was not run. Run it anyway so the report shows the challenge.

## Effect on other agents

Portfolio does not read risk. The final decision does. A model risk agent that opposes at `>= 0.6` can downgrade an approval even when the quantitative risk stance was neutral.

## Model prompt

"You are the adversarial risk analyst. Challenge the other notes. Name the downside. Do not soften a danger flag."

## Limitations

- No Value-at-Risk, no volatility series, no liquidation price.
- Age is prose. A token five minutes old can still be approved if every numeric gate passes.
- The disagreement sentence inside the finding is a summary. The authoritative list is `DecisionResult.disagreements`, built from all agents including portfolio.
- Source errors are attached as missing data. They do not change the stance by themselves.
