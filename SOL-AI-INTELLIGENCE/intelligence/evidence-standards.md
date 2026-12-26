# Evidence standards

## A figure is usable only if a source returned it

`MarketPacket` numeric fields are `number | null`. Null means "not returned." Zero is a returned zero. Do not coerce null to zero. `num()` in the provider accepts a finite number or a non-empty numeric string. Anything else is null.

The model schema line is binding for the model layer and for this skill: "Use only numbers present in the user payload. If a figure is absent, put the field name in missing and do not estimate it."

## What counts as evidence

- A source tag actually pushed onto `packet.sources`: `jupiter`, `dexscreener`, `rugcheck`, `helius-rpc` or `solana-public-rpc`, `birdeye`, `helius-das`, `helius-address-txs`.
- A provider error string in `sourceErrors`.
- A Rugcheck risk name together with the level you classified (`danger` versus `warn` / `warning`).
- A pair address and `dexId` when DexScreener returned a pair.
- The Helius type list, quoted as a note, not as a conclusion.
- For a model finding, the prefix `Model <provider>/<model>` that `parseFinding` adds. The product caps the combined evidence array at 8 strings.

## What does not count

- A disabled authority, by itself, as proof of fairness.
- An empty Rugcheck danger list when the summary request failed.
- A website or Twitter link as social proof.
- Jupiter's organic label as measured sentiment.
- Similarity, or a neighbour's `laterReturn`, as a prediction.
- A model sentence that introduces a holder count, a liquidity number, or a balance the payload did not contain.
- Filename-level guesses about an agent that the function does not implement.
- GMGN, Telegram, or Discord. They are not connected. Psychology's missing list says so on every run.

## Disagreement is evidence

A support/oppose pair is recorded in `disagreements` and lowers reported confidence by 0.12. It is not discarded when the final label is supportive or when the final label is a rejection. Quote the pair.

## Failure is evidence

When a model returns non-JSON, the finding is:

- stance `insufficient`
- confidence `0`
- missing: `"The model returned non-JSON. The finding was not invented."`
- explanation: nothing was invented to fill the gap

When the provider errors, missing holds the error string and confidence is 0. If every model agent is empty by the "no confidence and no findings" test, the model run fails closed. The quantitative label stands, labelled as unreviewed.

## Freshness

The product reuses a saved model report for 10 minutes and a cached completion for 10 minutes. State when a result is cached. Cached is not a new observation.

## Secrets

Never copy API keys, wallet secrets, session tokens, or the contents of `.env` into a finding. Helius URLs in the product embed the key. A skill report names the source (`helius-rpc`) and does not repeat the URL with a key.
