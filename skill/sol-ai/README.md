# SOL-AI skill

A portable, read-only review of a Solana token. Nine agents read one packet of facts and each returns findings, evidence, missing information, an explanation, a confidence score, and a decision.

This folder does not need the SOL-AI website, its database, or a wallet. The website is a multi-user live intelligence terminal: accounts, separate dashboards, a shared discovery tape, and a public Phantom address per user. This package does not log into that site and cannot sign a swap. `APPROVED FOR SIMULATION` here is a paper checklist. The website shows that same internal label as APPROVED and still does not sign unless the person presses Buy or Sell.

## Run a review

```bash
node scripts/analyse.mjs packet.json
```

`packet.json` is a market packet. Optional `portfolio` and `history` sit beside it. See `schemas/market-packet.schema.json`.

The script makes no network calls. Whoever runs it must fetch public data first, or pass figures the user already verified. Missing figures stay missing.

## Decisions

| Label | Meaning |
|---|---|
| `INSUFFICIENT DATA` | A required field never arrived. Nothing was estimated. |
| `REJECTED` | A hard flag is present: mint authority, freeze authority, a danger-level risk name, extreme holder concentration, or a deployer with many migrations who still holds supply. |
| `WATCHLIST` | Some facts arrived, but liquidity is thin, a risk agent opposed, or the supplied paper book blocks a duplicate. |
| `APPROVED FOR SIMULATION` | The paper checklist passed. This is not a buy order. |
| `SUPPORT` | Used by a specialist agent when its own facts are present and not adverse. It is not the final label. |

## Layout

- `SKILL.md` — instructions for an AI agent
- `agents/instructions.md` — the nine roles
- `references/` — sources, MCP notes, errors, examples
- `schemas/` — input and output JSON Schema
- `scripts/analyse.mjs` — the review itself
- `scripts/validate.mjs` — package checks

## Check the package

```bash
node scripts/validate.mjs
node --test ../../scripts/skill-package.test.mjs
```

From the repository root, `npm test` includes the skill tests.
