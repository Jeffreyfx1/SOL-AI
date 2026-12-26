# Limitations

Classified the way the source is classified. "Implemented" means a function does it on every quantitative run. "Partial" means a field is fetched or printed and then not used as a gate. "Not implemented" means the repo does not do it. "Simulated" means a formula describes a fill and does not send one.

## Implemented

- Solana-only discovery from two DexScreener feeds, cap 40.
- Packet assembly from Jupiter, DexScreener, Rugcheck, and mint-account RPC, with optional Birdeye and Helius.
- On-chain authority overwrite when the mint account parses.
- Eight deterministic agents and `decide()`.
- The four labels and the gate order in [decision-framework.md](decision-framework.md).
- Disagreement pairs and the 0.12 confidence penalty.
- Feature similarity with the five-dimension rule and a minimum of three shared dimensions.
- Free-tier model review with JSON parsing, non-JSON fail-closed behaviour, provider fallback, and one-way downgrade.
- Slippage **bands** and take-profit / stop-loss thresholds as pure functions.

## Partial

- Helius `getAsset` is called and not parsed.
- Helius transaction types are a sentence, not features.
- `rugScoreNormalised` is stored, never gated.
- `devMints`, organic score, description, and link flags are stored, never gated.
- `liquidityChange24h` is stored, never gated.
- Holder percentage between 25 and 40 only makes scam `neutral`.
- Psychology cannot oppose or support in the quantitative layer.
- Historical `laterReturn` is displayed and unused by the decision.
- Portfolio exposure and drawdown are displayed and unused by the decision.
- Age under 30 minutes is a sentence, not a gate.
- Model `FINAL_DECISION` prose does not replace `decide()`.

## Not implemented

- GMGN, Telegram, Discord, or an X firehose.
- Order-book or pool-reserve depth.
- LP lock duration, unless Rugcheck already emitted a danger or warn name.
- Wallet clustering, funding-source tracing, or a learned rug classifier.
- Any update of weights from outcomes. There is no training loop.
- A social sentiment score.
- Unique-buyer or bundle detection beyond the 25× volume ratio.
- Automatic rejection or approval based on similarity.
- A drawdown halt or a gross-exposure cap.
- Reading the live Phantom balance inside the portfolio agent. The product's wallet reader is a separate function and is not an input to `decide()`.

## Simulated, and outside this skill's actions

- `planBuy` and `planSell` turn a price and a liquidity band into a token count and a fee. They do not fill.
- `nextAutoTrade` picks a hypothetical buy or sell candidate. The skill must not act on it.
- The product can ask a connected wallet to sign a small swap. That path needs a session, a public key, and Jupiter's swap builder. It is not part of this skill. Do not reconstruct it from memory, and do not request seed phrases.

## Website independence

Nothing in the decision math reads a user id, a cookie, or an auth session. Running the skill does not require login. Portfolio context, if used, is numbers the caller supplies. If those numbers are absent, say the portfolio gate was not evaluated rather than assuming the default book.
