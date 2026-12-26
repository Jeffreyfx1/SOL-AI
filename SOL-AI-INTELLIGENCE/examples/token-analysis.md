# Example: token analysis

These numbers are constructed to show the gates. They are not a live mint and not a recommendation to trade.

## Packet (illustrative)

```json
{
  "mint": "ExampleMint11111111111111111111111111111111",
  "symbol": "EX",
  "name": "Example",
  "priceUsd": 0.00042,
  "liquidityUsd": 48000,
  "volume24h": 12000,
  "holders": 800,
  "buys24h": 400,
  "sells24h": 350,
  "marketCap": 42000,
  "topHolderPct": 18,
  "devWallet": "DevExample111111111111111111111111111111111",
  "devBalancePct": 0.4,
  "devMigrations": 1,
  "devMints": 2,
  "mintAuthorityEnabled": false,
  "freezeAuthorityEnabled": false,
  "organicScore": 40,
  "organicLabel": "medium",
  "createdAt": "2026-12-26T00:00:00.000Z",
  "priceChange1h": 5,
  "liquidityChange24h": -3,
  "hasTwitter": true,
  "hasWebsite": false,
  "description": "Example profile text.",
  "rugScoreNormalised": 20,
  "rugDangers": [],
  "rugWarnings": [],
  "pairAddress": "PairExample",
  "dex": "raydium",
  "sources": ["jupiter", "dexscreener", "rugcheck", "solana-public-rpc"],
  "sourceErrors": [],
  "devHistoryNote": null
}
```

Portfolio: `cashUsd` 100, `positionUsd` 2, `alreadyHeld` false. History sample size 2, so comparison is insufficient.

## What each quantitative agent does with this packet

- **Scanner.** Price is present and four sources succeeded. Stance `support`, confidence `0.80`. Missing includes the absent creation-time? No, `createdAt` is set. Missing includes the history note only on the developer agent. Scanner missing is empty of provider errors. Age is computed from `createdAt` if the clock is known.
- **Developer.** Wallet present, migrations `1`, which is under 3. Stance `support`, confidence `0.72`. Missing contains the history-note sentence because `devHistoryNote` is null. The support explanation still says a short history is not evidence the token is safe.
- **Liquidity.** 48000 is above 20000, and 12000 is not greater than `48000 * 25`. Stance `support`, confidence `0.75`.
- **Scam.** Authorities are false, not null. No dangers. Top holders 18, which is under 25. Stance `support`, confidence `0.78`. The explanation still denies that disabled authorities are a safety certificate.
- **Psychology.** Stance `neutral`, confidence `0.34`. Buy share is `400 / 750` ≈ 53%. Missing still lists the absent social firehose and GMGN. The organic label is quoted and not scored.
- **History.** Sample 2 is under 8. Stance `insufficient`, confidence `0.25`.
- **Risk.** Nobody among developer, liquidity, or scam opposed. Price exists. Stance `neutral`, confidence `0.70`. If the token is under 30 minutes old the caution sentence is included and the label is unchanged.
- **Portfolio.** Cash 100 ≥ ticket 2, mint not held. Stance `support`, confidence `0.90`.

## Decision

No hard reject. Price exists. Liquidity 48000 ≥ 5000. Scam and risk are not opposing. Not already held. Cash covers the ticket. Both authorities are false, which is a confirmation, not null. Label: `APPROVED FOR SIMULATION`.

Confidence is the mean of the eight confidences, minus 0 if there is no support/oppose pair. Scanner 0.80, developer 0.72, liquidity 0.75, scam 0.78, psychology 0.34, history 0.25, risk 0.70, portfolio 0.90.

```
mean = (0.80+0.72+0.75+0.78+0.34+0.25+0.70+0.90) / 8 = 0.655
```

No disagreement penalty. Approval cap is 0.82, and 0.655 is under it, so the reported confidence stays 0.655. The reason list must include the thin-history sentence because historical stance is `insufficient`.

The Twitter link and the organic label did not contribute to the label. Say that if the user asks why the profile "looked good."

This example does not authorise a purchase. The label's own reason text says a wallet would still have to sign a two-dollar ticket and that the result is not a profit prediction. The skill stops before any signature.
