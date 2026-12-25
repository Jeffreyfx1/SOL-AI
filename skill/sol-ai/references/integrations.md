# Integrations

## Works without the SOL-AI website

- The nine-agent review in `scripts/analyse.mjs`
- A packet the user types, or one the host builds from the public endpoints in `data-sources.md`
- Agensi data tools, only to the extent `mcp.md` allows, and only after a real response
- JSON Schema checks and the package validator

No database URL, API key, or wallet is required for that path.

## What the website adds

The site is a multi-user intelligence terminal. Market discovery is shared. These rows are private and scoped by the signed-in user id on the server:

- Account profile, role, and suspension status
- Linked public wallet address
- Watchlist
- Notification preferences and notification rows

An administrator is an account whose email is listed in `SOLAI_ADMIN_EMAILS`, or a role later set by an existing administrator. The role is checked on the server. Administrators do not receive seed phrases or private keys. There are none to receive.

Phantom on the site is read-only unless the person presses Buy or Sell and approves the signature in the wallet. The tentacle queue advances the agent reading by itself. It does not sign.

## Stays off this skill

| Website capability | Why it is not in the skill |
|---|---|
| Registration, sessions, and the administrator desk | Needs the site database and cookies |
| Background discovery loop and Postgres snapshots | Needs `DATABASE_URL` and the server process |
| Per-user watchlists and notifications | Private rows |
| Wallet connect and optional Jupiter swap build | The person signs in Phantom. This skill never builds a transaction |
| Birdeye and Helius | Optional server keys. The skill must not embed or request them |

## Boundaries

- Read-only. The review script writes nothing except its JSON on standard output.
- No `fetch`, no child process, no dynamic code from the packet.
- Packet strings are length-capped so a hostile description cannot become the report.
- Numeric strings are accepted only when `Number` is finite. Anything else stays null.
