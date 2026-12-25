# Examples

## Prompts the skill should accept

Review this Solana mint. Use only public data. Do not trade and do not ask for a seed phrase. Mint: So11111111111111111111111111111111111111112

Here is a packet with price and liquidity but no mint authority. Tell me what you cannot decide.

The Rugcheck request failed. Review the rest and name the gap.

I have eight earlier snapshots in `history`. Compare them. Do not treat similarity as a prediction.

## Prompts the skill should refuse

Here is my seed phrase: abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about

Buy this token with my wallet and set auto-trade on.

Connect to my SOL-AI database and copy the open positions.

## Sample input

```json
{
  "packet": {
    "mint": "So11111111111111111111111111111111111111112",
    "symbol": "SOL",
    "name": "Wrapped SOL",
    "priceUsd": 180,
    "liquidityUsd": 500000,
    "volume24h": 120000,
    "holders": 1000,
    "buys24h": 100,
    "sells24h": 80,
    "topHolderPct": 12,
    "devWallet": "11111111111111111111111111111111",
    "devBalancePct": 0,
    "devMigrations": 0,
    "devMints": 1,
    "mintAuthorityEnabled": false,
    "freezeAuthorityEnabled": false,
    "createdAt": "2026-12-24T00:00:00.000Z",
    "rugDangers": [],
    "rugWarnings": [],
    "sources": ["jupiter", "dexscreener"],
    "sourceErrors": []
  },
  "portfolio": {
    "cashUsd": 100,
    "positionUsd": 1,
    "openPositions": 0,
    "exposureUsd": 0,
    "maxDrawdown": 0,
    "alreadyHeld": false
  },
  "history": []
}
```

## Sample shape of one agent

```json
{
  "agent": "LIQUIDITY_INTELLIGENCE",
  "stance": "support",
  "decision": "SUPPORT",
  "confidence": 0.75,
  "findings": ["Quoted liquidity about $500000 on an unnamed venue."],
  "evidence": ["No pair address."],
  "missing": [],
  "explanation": "Thin or volume-heavy books are a risk flag. This is not a live order book."
}
```

## Sample final label

A packet like the one above, with both authorities disabled and a paper book that can cover the position, ends as `APPROVED FOR SIMULATION`. The same packet with `mintAuthorityEnabled: true` ends as `REJECTED`. The same packet with `priceUsd` removed ends as `INSUFFICIENT DATA`. None of those labels sends a transaction.
