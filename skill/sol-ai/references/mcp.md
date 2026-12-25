# MCP integrations

Inspected on 2026-12-25 through the connected Agensi and GitHub connectors. This file records what those tools actually accept. It does not invent a Solana method that was not in the schema.

The skill still runs with none of these connected. `scripts/analyse.mjs` has no MCP client.

## Agensi tools that exist

These tools were returned by the connector. Image, video, voice, music, and data tools billed by Agensi run on Agensi's keys. A buyer does not paste those keys into the skill.

| Tool id | What the schema says | SOL-AI use |
|---|---|---|
| `agensi___find_tools` | Search by text or fetch one tool id. Data tools return id, name, price, and, when `tool` is set, parameters. | Use this before calling any data tool. If the id is not in the response, do not call it. |
| `agensi___quote_tool` | Prices one request. Nothing is charged. Body follows `example_request`. | Required before a paid data call. |
| `agensi___read_result` | Reads rows from a finished data job. | Only after a real `job_id`. |
| `everyinfra:crypto_market.token_price` | POST body `token` (required) and optional `limit`. `token` must be `chain:contract-address` or `coingecko:id`. The published example is an Ethereum address and `coingecko:bitcoin`. Price shown by the connector: $0.0019 per call. Reliability: new. | Not a confirmed Solana mint lookup. Do not send a bare mint. Do not claim a Solana price came from this tool unless that call's own response included it. |
| `everyinfra:crypto_market.token_holders` | POST body `slug`, a lowercase hyphenated name such as `bitcoin` or `near-protocol`. Price shown: $0.0217 per call. It does not accept a Solana mint. | Do not use it for a pump or Jupiter mint. A slug result is not holder data for an arbitrary Solana token. |
| `everyinfra:crypto_market.token_chart`, `klines`, `order_book` | Listed by a "crypto token price" search. Parameters were not fetched one by one. | Do not describe their response fields until `find_tools` is called with that id. |

Other Agensi tools on the same connector manage the marketplace itself (`submit_skill`, `search_skills`, `my_skills`, `skill_tools`, `set_skill_tools`). They do not return Solana account data.

`my_skills` was called during packaging. The account had published no skills yet.

## What live Solana intelligence still needs

Agensi's inspected data tools do not replace these:

- Jupiter token search for the mint, audit block, and organic score
- DexScreener for the Solana pair list
- Rugcheck's public summary
- A Solana JSON-RPC `getAccountInfo` for mint and freeze authority

Those are plain HTTPS calls documented in `data-sources.md`. They are optional for the script, because the script reviews a packet it is given. They are required if the user wants a live reading and did not supply the figures.

## GitHub

The connected GitHub tools can read a repository tree and file contents, and can commit a file. They were used to deliver this package. They are not a market-data source. Do not treat a code search hit as a token price.

## How to stay portable

- Keep every external call behind a failure report. A timeout is `sourceErrors`, not a zero.
- Do not hard-code an Agensi tool id into the review script.
- Do not require the buyer to connect GitHub or Agensi for the nine-agent report.
- Pass at most the tool ids above, and only after `find_tools` still lists them. Schemas change.
