# Output formats

Use these shapes. Field names match `types.ts`. Do not add a numeric "alpha score."

## MarketPacket

```json
{
  "mint": "",
  "symbol": "",
  "name": "",
  "priceUsd": null,
  "liquidityUsd": null,
  "volume24h": null,
  "holders": null,
  "buys24h": null,
  "sells24h": null,
  "marketCap": null,
  "topHolderPct": null,
  "devWallet": null,
  "devBalancePct": null,
  "devMigrations": null,
  "devMints": null,
  "mintAuthorityEnabled": null,
  "freezeAuthorityEnabled": null,
  "organicScore": null,
  "organicLabel": null,
  "createdAt": null,
  "priceChange1h": null,
  "liquidityChange24h": null,
  "hasTwitter": false,
  "hasWebsite": false,
  "description": null,
  "rugScoreNormalised": null,
  "rugDangers": [],
  "rugWarnings": [],
  "pairAddress": null,
  "dex": null,
  "sources": [],
  "sourceErrors": [],
  "devHistoryNote": null
}
```

## AgentFinding

```json
{
  "agent": "LIQUIDITY_INTELLIGENCE",
  "stance": "oppose",
  "confidence": 0.75,
  "findings": [],
  "evidence": [],
  "missing": [],
  "explanation": ""
}
```

`stance` is only `support`, `oppose`, `neutral`, or `insufficient`. `confidence` is only `[0, 1]`.

## DecisionResult

```json
{
  "decision": "WATCHLIST",
  "confidence": 0.0,
  "reasons": [],
  "disagreements": []
}
```

`decision` is only:

- `APPROVED FOR SIMULATION`
- `WATCHLIST`
- `REJECTED`
- `INSUFFICIENT DATA`

## HistoryContext

```json
{
  "sampleSize": 0,
  "similar": [
    { "mint": "", "symbol": "", "score": 0.0, "laterReturn": null }
  ]
}
```

`score` is in `[0, 1]`. At most 3 neighbours. `laterReturn` is a fraction (`0.1` means +10%) or null. It is not an expected return for the target.

## PortfolioContext

```json
{
  "cashUsd": 0,
  "positionUsd": 2,
  "openPositions": 0,
  "exposureUsd": 0,
  "maxDrawdown": 0,
  "alreadyHeld": false
}
```

If the caller did not provide this object, omit portfolio claims. Do not silently substitute a Phantom balance.

## Model run

```json
{
  "ok": true,
  "provider": "gemini",
  "model": "gemini-2.5-flash-lite",
  "fallbackFrom": null,
  "notice": null,
  "paused": false,
  "agents": []
}
```

On failure:

```json
{
  "ok": false,
  "error": "Every free provider failed. No analysis was fabricated.",
  "paused": false,
  "agents": []
}
```

## Report order

1. Sources and source errors.
2. Packet, nulls left null.
3. Eight quantitative findings, then `DecisionResult`.
4. Disagreements, even when the label is `REJECTED` or `APPROVED FOR SIMULATION`.
5. Optional model block and the merged label if a downgrade happened.
6. A short gate citation: which step in [../intelligence/decision-framework.md](../intelligence/decision-framework.md) returned.
