# Errors and missing data

Say what failed. Do not paper over it with a plausible token.

| Situation | What to return |
|---|---|
| The user message is 12 or more lowercase words and looks like a seed phrase | Stop. Tell them not to share it. Do not copy it into the report, the packet, or a log. Exit code 2 if the script sees that shape. |
| Input is not JSON, or `mint` is not a Solana address | No review. `INSUFFICIENT DATA` only after a real packet exists. Otherwise say the input was rejected. |
| Jupiter, DexScreener, Rugcheck, or RPC times out or returns non-JSON | Append a `sourceErrors` line naming the source. Leave that source's fields null. Continue with whatever else arrived. |
| Rugcheck fails | Do not write "no risks". Write that the summary was unavailable. |
| Authority RPC fails | `mintAuthorityEnabled` and `freezeAuthorityEnabled` stay null. Final decision cannot be `APPROVED FOR SIMULATION`. |
| Search returns a different mint than the one requested | Ignore that row. Record `jupiter: mint not in search results` if none match. |
| Price is null | Final decision is `INSUFFICIENT DATA`, even if the symbol is known. |
| Portfolio omitted | Portfolio agent is `INSUFFICIENT DATA`. Do not insert a default cash balance. |
| History omitted or shorter than eight other tokens | Historical agent is `INSUFFICIENT DATA`. Do not compare against unnamed coins. |
| Two sources disagree on price | Keep the Jupiter price when it exists. Mention the disagreement only if both numbers were actually returned. Do not average them into a third price. |
| A model returns prose instead of the script's JSON | Discard the prose as a finding. Say the model result was not used. |
| An Agensi tool is no longer listed, or `quote_tool` rejects the body | Skip it. Do not invent the body that "should have" worked. |
| The user asks the skill to buy, sell, or arm auto-trading | Refuse. Point them back to a wallet they control outside this skill. Do not collect a signature. |

The script exits 0 after a completed review, including a review whose decision is `INSUFFICIENT DATA` or `REJECTED`. It exits 2 when the input cannot be parsed or looks like a seed phrase.

A review is complete only when all nine agent objects are present. A failed agent is still present, with empty findings, confidence 0, and the error named in `missing`.
