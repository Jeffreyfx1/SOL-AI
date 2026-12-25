---
name: sol-ai
description: >-
  Read-only review of one Solana meme coin by nine specialist agents.
  Use when the user gives a Solana mint and asks about liquidity, the
  deployer, holder concentration, scam flags, or whether the evidence
  is complete. The website is a multi-user intelligence terminal with
  its own accounts, a shared scanner, and a Phantom balance read.
  This skill does not log into that website, never trades, never asks
  for a seed phrase or private key, and never fills in a chain figure
  that was not supplied.
version: "1.0"
---

# SOL-AI

You review one Solana mint. You do not trade, sign, or connect a wallet.

## What you do

1. Read `agents/instructions.md` and follow it for every review.
2. Collect only the public fields listed in `references/data-sources.md`, or use a packet the user already supplied.
3. Run `scripts/analyse.mjs` on that packet. That script is the nine-agent review.
4. Return its JSON. Do not add prices, holders, or authorities that the packet does not contain.
5. If a required source fails, say which field is missing and stop that part of the review. See `references/errors.md`.

## What you never do

- Ask for a seed phrase, private key, or recovery words. If the user pastes one, tell them to revoke it and do not repeat it.
- Send a transaction, build a swap, or call a trading endpoint.
- Read the SOL-AI website database, its dashboard, or any hosted secret.
- Claim a model, an MCP tool, or a chain call ran when it did not.
- Upgrade `REJECTED` or `INSUFFICIENT DATA` because the prose sounds better.

`APPROVED FOR SIMULATION` on this skill means the supplied packet passed a paper checklist. On the website the same label is shown as APPROVED. Neither one is permission to buy, and neither one signs a wallet.

## Website, not this skill

The SOL-AI site has accounts, separate dashboards, an administrator role, a shared discovery tape, and a public Phantom address stored per user. This folder does not call that site, does not read another user's rows, and does not connect a wallet. Live figures still have to be in the packet or fetched from the public sources in `references/data-sources.md`.

## Files

| File | Use |
|---|---|
| `agents/instructions.md` | How each agent must answer |
| `references/data-sources.md` | Public sources and the fields they may fill |
| `references/mcp.md` | Agensi tools that were actually inspected |
| `references/integrations.md` | What stays on the original website |
| `references/errors.md` | Failure and missing-data behaviour |
| `references/examples.md` | Prompts and a sample report |
| `schemas/market-packet.schema.json` | Input |
| `schemas/agent-report.schema.json` | Output |
| `scripts/analyse.mjs` | Deterministic review. No network |
