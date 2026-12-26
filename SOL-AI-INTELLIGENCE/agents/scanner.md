# SCANNER

## Purpose

Report whether a mint was found and which market fields arrived. The scanner does not score safety and does not call a token profitable.

## Status

Implemented. Deterministic in `runQuantAgents`. A model copy exists and is commentary only.

## Inputs

`MarketPacket.sources`, `sourceErrors`, `symbol`, `name`, `priceUsd`, `createdAt`. Age is `(now - createdAt) / 60000` minutes. A failed timestamp parse is treated as unknown, not as zero.

Discovery, when used, reads DexScreener:

- `https://api.dexscreener.com/token-profiles/latest/v1`
- `https://api.dexscreener.com/token-boosts/latest/v1`

Only `chainId === "solana"` rows with a string `tokenAddress` are kept. The map dedupes by mint. The result is sliced to 40. Description and Twitter/website flags from the profile become seed fields on the packet.

The product queues a mint for enrichment when it has no snapshot or the latest snapshot is older than 20 minutes, and it drains at most three jobs per cycle. That scheduler is product machinery, not a safety rule.

## Method

1. List the sources that returned data. Each becomes `source:<name>` in evidence.
2. If `priceUsd` is non-null and `sources` is non-empty, stance is `support`. Otherwise `insufficient`.
3. Confidence is `0.80` when `sources.length >= 2`, else `0.45`. The insufficient branch uses that same confidence. It does not drop to zero.
4. Findings state the source list, the symbol and name, and the Jupiter age in whole minutes when `createdAt` parses. Missing symbol becomes "Symbol not resolved yet." Missing age becomes "Age unknown."
5. Missing list: each `sourceErrors` entry prefixed `Provider error:`, plus `Creation time was not returned.` when `createdAt` is null.

## Evidence

Only provider names that actually succeeded, plus the error strings. No inferred listing venue.

## Risks it can identify

None. A complete discovery record is not a clean bill of health. The explanation string is fixed: "Scanner only reports where the mint was found and which fields arrived. It does not score safety."

## Output

Standard `AgentFinding` with `agent: "SCANNER"`.

## Effect on other agents

Later agents do not read the scanner stance. `decide()` does not read it either. The scanner's missing list is how provider failure stays visible. Risk may quote the scanner if their stances form a support/oppose pair, which is rare because the scanner never opposes.

## Model prompt

"You are the token discovery analyst. Judge only whether the discovery record is complete enough to analyse. Do not call the token safe or profitable."

The model still receives the full packet and the quantitative findings. It must not estimate a missing field.

## Limitations

- No chain-wide new-pool scanner beyond the two DexScreener feeds.
- No ranking of which of the 40 mints is "better."
- Age under 30 minutes is **not** decided here. Risk writes that caution.
- Public Solana RPC and Helius failures are recorded, not repaired.
