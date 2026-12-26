# SCAM_DETECTION

## Purpose

Weigh mint authority, freeze authority, holder concentration, and Rugcheck danger names. Disabled authorities are not a safety certificate.

## Status

Implemented. Rugcheck is a public summary, not a full report parse.

## Inputs

- `mintAuthorityEnabled`, `freezeAuthorityEnabled`. Jupiter audit sets these from `mintAuthorityDisabled` / `freezeAuthorityDisabled` (the packet stores the inverse). Later, if `getAccountInfo` returns a parsed mint, the packet **overwrites** both flags with `authority != null`. On-chain wins when the parse succeeds.
- `rugDangers`: Rugcheck `risks[]` names whose `level === "danger"`.
- `rugWarnings`: names whose `level` is `warn` or `warning`.
- `rugScoreNormalised`: Rugcheck `score_normalised`, reported and **not** compared with a cutoff anywhere in `decide()` or this agent.
- `topHolderPct`: Jupiter `audit.topHoldersPercentage`.

Endpoint: `https://api.rugcheck.xyz/v1/tokens/{mint}/report/summary`.

## Method

Danger flags collected into the findings list:

- `"Mint authority enabled"` if the flag is true.
- `"Freeze authority enabled"` if the flag is true.
- Every Rugcheck danger name.
- `"Top holders control X.X%"` if `topHolderPct >= 40`.

Stance:

- If both authority flags are null **and** `rugDangers` is empty → `insufficient`, confidence `0.30`. A holder percentage alone does not move this branch, because the branch returns first. Top-holder text can still be pushed into flags, but the stance is already insufficient when authorities and dangers are absent. Do not "correct" this. It is what the code does.
- Else if the flag list is non-empty → `oppose`, confidence `0.78`.
- Else if warnings exist, or `topHolderPct >= 25` → `neutral`, confidence `0.78`.
- Else → `support`, confidence `0.78`.

When the flag list is empty the finding text is exactly: `"No danger-level flag in the fetched Rugcheck summary or authority fields."` That sentence is also used when the summary never arrived, if authorities are present and disabled and there is no holder flag. The missing list, not the finding sentence, records that Rugcheck or the holder percentage was absent.

Missing:

- `"Rugcheck summary"` when `rugScoreNormalised` is null.
- `"Top-holder percentage"` when `topHolderPct` is null.

Explanation, always: "Disabled authorities reduce one class of risk. They do not make a meme coin safe or fairly priced."

## Evidence

Three lines: mint authority unknown/enabled/disabled, freeze authority unknown/enabled/disabled, and the normalised score or `"Rugcheck summary unavailable."`

## Hard rejects inside `decide()` (stronger than this stance)

Any of these returns `REJECTED` before stance is consulted:

- mint authority enabled
- freeze authority enabled
- one or more Rugcheck danger names
- top holders `>= 50` (this agent's oppose threshold is 40; 40–49.9 opposes and is then watchlisted via risk, but is not a hard reject)
- developer migrations `>= 20` and deployer balance `> 2%` (developer agent, not this one)

If this agent opposes with confidence `>= 0.55` and no hard reject fired, the label is `WATCHLIST`, not `REJECTED`.

## Effect on other agents

`oppose` forces risk to `oppose`, which is a second approval block at the same 0.55 confidence floor. Risk's confidence is 0.70, so the block hits.

## Model prompt

"You are the scam-pattern analyst. Weigh mint authority, freeze authority, holder concentration, and Rugcheck danger names. Disabled authorities are not a safety certificate."

## Limitations

- Only the summary endpoint. No insider-network graph, no LP-lock duration parser unless Rugcheck already reduced it to a danger or warn name.
- The normalised score is never a threshold.
- Unknown level strings on Rugcheck risks are ignored.
- A failed Rugcheck call does not invent a score of zero and does not count as a pass.
