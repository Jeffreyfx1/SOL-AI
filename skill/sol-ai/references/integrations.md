# Integrations

## Works without the SOL-AI website

- The nine-agent review in `scripts/analyse.mjs`
- A packet the user types, or one the host builds from the public endpoints in `data-sources.md`
- Agensi data tools, only to the extent `mcp.md` allows, and only after a real response
- JSON Schema checks and the package validator

No database URL, API key, or wallet is required for that path.

## Stays on the original backend

The website in this repository is a separate product. This skill does not call it and does not replace it.

| Website capability | Why it is not in the skill |
|---|---|
| Background discovery loop and Postgres snapshots | Needs `DATABASE_URL` and the server process |
| Equity chart, paper ledger, and stored similar-token history | Those rows live in the website database. Pass history into the skill only when the caller already has it |
| Birdeye and Helius enrichments | Optional server keys. The skill must not embed or request them |
| Wallet connect, Jupiter swap build, and signed sends | Real-money execution. Disabled in this skill even if the website can do it when a person arms their own wallet |
| Server-sent events and the dashboard | Private session of the deployed app |

If the user wants a live swap, say that this skill will not build or send one. Do not ask them to move that action into the skill.

## Boundaries

- Read-only. The review script writes nothing except its JSON on standard output.
- No `fetch`, no child process, no dynamic code from the packet.
- Packet strings are length-capped so a hostile description cannot become the report.
- Numeric strings are accepted only when `Number` is finite. Anything else stays null.
