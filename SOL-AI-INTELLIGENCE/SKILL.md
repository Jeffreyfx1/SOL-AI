---
name: sol-ai-intelligence
description: >
  Read-only Solana memecoin research skill extracted from the SOL-AI engine.
  Runs the nine-agent quantitative pipeline, then an optional free-tier model
  review that cannot invent missing figures or upgrade a rejection.
version: "1.0.0"
independent_of:
  - website authentication
  - browser sessions
  - Render
  - the original database
metadata:
  agents: 9
  decision_labels:
    - APPROVED FOR SIMULATION
    - WATCHLIST
    - REJECTED
    - INSUFFICIENT DATA
  source:
    - src/lib/solai/quant.ts
    - src/lib/solai/math.ts
    - src/lib/solai/ai/agents.ts
    - src/lib/solai/providers.ts
    - src/lib/solai/engine.server.ts
---

# SOL-AI Intelligence

This skill is the decision engine behind SOL-AI, written so another agent can apply it without the website. It researches one Solana mint and returns an explainable classification. It does not sign transactions, hold keys, or move funds.

The product label `APPROVED FOR SIMULATION` does **not** mean the token is safe or that a trade should be sent. In the source it means the quantitative gates cleared a single configured ticket (default two US dollars) that a wallet would still have to sign. This skill stops at the classification. It does not execute that ticket.

## When to activate

Activate when the user asks to research a Solana token, compare a mint with stored history, explain a SOL-AI decision, or run the nine-agent review. Do not activate for website login, deployment, or wallet connection.

Required input:

- A Solana mint address (base58, 32–44 characters, not wrapped SOL `So11111111111111111111111111111111111111112`).

Optional input, used only when the user or a tool supplies it:

- A `MarketPacket` (field list in [references/output-formats.md](references/output-formats.md)).
- Prior token feature rows for historical comparison.
- A portfolio context: recorded cash, ticket size, open marks, drawdown, and whether this mint is already held.

If a field was not returned by a source, leave it null. Do not estimate it.

## What the skill does

1. Collect a market packet, or accept one the user already gathered.
2. Run eight quantitative agents in order. They are deterministic functions, not language models.
3. Run `decide()`. That function **is** the final decision engine.
4. Optionally ask a free-tier model to comment, one agent at a time, on the same facts.
5. Merge. A model may downgrade an approval. It may not upgrade a rejection or an insufficient result, and it may not invent a number.

Read [intelligence/analysis-pipeline.md](intelligence/analysis-pipeline.md) before changing the order. Read [intelligence/decision-framework.md](intelligence/decision-framework.md) before changing a label.

## The nine agents

They are one pipeline. Later agents read earlier stances. The model copies do not replace the quantitative result.

| Order | Id | Role | Implementation |
| --- | --- | --- | --- |
| 1 | `SCANNER` | Was this mint found, and which fields arrived? | [agents/scanner.md](agents/scanner.md) |
| 2 | `DEVELOPER_INTELLIGENCE` | Deployer address, migrations, mints, balance share, recent tx types | [agents/developer-intelligence.md](agents/developer-intelligence.md) |
| 3 | `LIQUIDITY_INTELLIGENCE` | Liquidity band, volume, buy/sell counts, wash-volume flag | [agents/liquidity-intelligence.md](agents/liquidity-intelligence.md) |
| 4 | `SCAM_DETECTION` | Mint authority, freeze authority, Rugcheck danger names, holder concentration | [agents/scam-detection.md](agents/scam-detection.md) |
| 5 | `MARKET_PSYCHOLOGY` | Profile links, short description, Jupiter organic label, buy share | [agents/market-psychology.md](agents/market-psychology.md) |
| 6 | `HISTORICAL_COMPARISON` | Similarity to previously stored snapshots | [agents/historical-comparison.md](agents/historical-comparison.md) |
| 7 | `RISK_INTELLIGENCE` | Adversarial reading of the packet and the agents above | [agents/risk-intelligence.md](agents/risk-intelligence.md) |
| 8 | `PORTFOLIO_INTELLIGENCE` | Ticket size, recorded cash, duplicate mint | [agents/portfolio-intelligence.md](agents/portfolio-intelligence.md) |
| 9 | `FINAL_DECISION` | `decide()` plus an optional model note | [agents/final-decision-engine.md](agents/final-decision-engine.md) |

Every agent emits the same object:

```json
{
  "agent": "SCANNER",
  "stance": "support | oppose | neutral | insufficient",
  "confidence": 0.0,
  "findings": [],
  "evidence": [],
  "missing": [],
  "explanation": ""
}
```

`stance` is not a vote that is averaged into the label. `decide()` uses specific stances as gates. Confidence is averaged only as a reported score.

## How to execute the pipeline

Follow this order. Skip a source that is unavailable and record the error in `sourceErrors`. Do not fill the hole with a guess. Details and endpoints are in [references/data-sources.md](references/data-sources.md).

1. **Discovery.** DexScreener latest token profiles and latest boosts. Keep `chainId === "solana"` only. Cap 40 mints. A profile description and Twitter/website link flags ride along as seed data. This step is unnecessary when the user already named a mint.
2. **Market packet.** Jupiter token search first. DexScreener pairs second, filling only fields Jupiter left empty, and always recording the deepest-liquidity pair. Rugcheck summary next. Then `getAccountInfo` on the mint; if the account parses as a mint, **on-chain mint and freeze authorities replace the Jupiter audit flags**. Birdeye overview runs only when a key exists, and only fills empty price, liquidity, or holder count. Helius, when a key exists, records that `getAsset` succeeded or failed and, if a deployer is known, the types of up to eight recent transactions. `getAsset` is not parsed into extra fields.
3. **Developer note.** The deployer is Jupiter's `dev` field. Migration count, prior mint count, and deployer balance percent come from Jupiter `audit`. There is no separate developer graph.
4. **Liquidity.** Use the packet's `liquidityUsd`, `volume24h`, `buys24h`, `sells24h`, `liquidityChange24h`, `pairAddress`, and `dex`. No order book is fetched.
5. **Scam patterns.** Rugcheck `risks[]` where `level === "danger"` are hard rejects. `warn` or `warning` are watch items. Authorities and top-holder percentage are separate inputs.
6. **Psychology.** Profile links, description (first 180 characters), Jupiter `organicScore` / `organicScoreLabel`, and buy count divided by buy+sell count. No X, Telegram, or Discord firehose. GMGN is not called.
7. **History.** Compare the current feature vector with stored snapshots of other mints. Similarity is descriptive. `laterReturn` is shown and is **not** an input to `decide()`.
8. **Risk.** If scam, liquidity, or developer stance is `oppose`, risk opposes. Age under 30 minutes is a written caution, not an automatic reject.
9. **Portfolio.** Default ticket is `$2`. Oppose when recorded cash is below the ticket. Neutral when the mint is already marked open. This agent does not read a live wallet balance.
10. **Decision.** Apply [intelligence/decision-framework.md](intelligence/decision-framework.md) in the written order. The first matching return wins.

The discovery loop in the product re-enriches a mint when its newest snapshot is older than 20 minutes, at most three mints per cycle. The skill does not need that loop.

## Quantitative rules you must not soften

These are implemented. Cite them by number when you use them.

**Developer stance** (`quant.ts`): migrations known and `>= 8` → `oppose` (confidence 0.72); `>= 3` → `neutral`; otherwise `support`. Wallet known but migrations null → `neutral` at 0.35. No wallet → `insufficient` at 0.35.

**Liquidity stance:** liquidity null → `insufficient` at 0.30. Otherwise confidence 0.75. `oppose` when liquidity `< 5000` **or** 24h volume `> liquidity * 25`. `neutral` when liquidity `< 20000`. Else `support`.

**Scam stance:** if mint authority, freeze authority, and Rugcheck dangers are all absent → `insufficient` at 0.30. Else if any danger flag (mint enabled, freeze enabled, any Rugcheck danger, or top holders `>= 40%`) → `oppose` at 0.78. Else if Rugcheck warnings exist or top holders `>= 25%` → `neutral` at 0.78. Else `support` at 0.78.

**Psychology stance:** always `neutral`, confidence `0.34`. It never casts a support or oppose vote.

**History stance:** `neutral` at 0.55 only when the stored sample of other tokens is `>= 8` **and** at least one similarity score was computed. Otherwise `insufficient` at 0.25.

**Risk stance:** `oppose` at 0.70 when scam, liquidity, or developer opposed. `insufficient` when price is null. Otherwise `neutral` at 0.70.

**Portfolio stance:** `oppose` at 0.90 when `cashUsd < positionUsd`. `neutral` when `alreadyHeld` (unless cash is also short, which still opposes). Otherwise `support` at 0.90.

**Scanner stance:** `support` when `priceUsd` is present and at least one source succeeded. Confidence `0.80` when two or more sources succeeded, else `0.45`. Otherwise `insufficient` at that same confidence. Scanner does not judge safety.

**Similarity** (`math.ts`): five normalized dimensions — `log10(liquidity)/14`, `log10(volume)/14`, `min(holders, 5000)/5000`, `topHolderPct/100`, `clamp(priceChange1h/100, -2, 2)`. Score is `1 - mean(|a-b|)` over dimensions both tokens have. If fewer than 3 shared dimensions, the pair is skipped. Rank descending, keep 3. Score is clamped to `[0, 1]`.

**Reported confidence** (`decide`): mean of the agent confidences you pass in. Subtract `0.12` when any support/oppose pair exists. Clamp to `[0, 1]`. A hard reject reports at least `0.70`. An approval reports at most `0.82`.

**Slippage model used only to describe a fill, not to approve** (`planBuy` / `planSell`): null liquidity → 300 bps; `< 5000` → 250; `< 20000` → 120; `< 100000` → 60; else 35. Fee default 30 bps. Effective buy price is `price * (1 + slip)`. This is a band model, not an order book. The product's live-swap helper uses a **different** band (200 / 300 / 150 / 100 / 80 bps). Do not mix them.

**Exit labels**, implemented but not part of `decide()`: take profit when modeled return `>= 0.40`, stop when `<= -0.25`, liquidity-drop when current liquidity `< 50%` of entry liquidity. The automatic next-trade helper passes `entryLiquidity: null`, so that helper cannot emit `LIQUIDITY_DROP`. Say so if you mention it.

## Decision labels

Use only these four strings. Do not rename `INSUFFICIENT DATA` to "insufficient evidence", and do not shorten `APPROVED FOR SIMULATION` to `APPROVED` inside a result object. `nextAutoTrade` does accept the legacy string `"APPROVED"` as a buy candidate; the decision function never emits it.

| Label | Meaning in this engine |
| --- | --- |
| `REJECTED` | A hard safety flag fired. |
| `INSUFFICIENT DATA` | Price is missing, both liquidity and volume are missing, or an authority flag was never confirmed after the other gates. |
| `WATCHLIST` | Something material is weak, opposed, duplicated, or unaffordable. Not a buy clearance. |
| `APPROVED FOR SIMULATION` | Every gate in `decide()` passed. It is not a profit forecast. |

Hard reject, in order, any one is enough:

- `mintAuthorityEnabled === true`
- `freezeAuthorityEnabled === true`
- `rugDangers.length > 0`
- `topHolderPct >= 50`
- `devMigrations >= 20` and `(devBalancePct ?? 0) > 2`

Then, only if not already returned:

- no price → `INSUFFICIENT DATA`
- liquidity null **and** volume null → `INSUFFICIENT DATA`
- liquidity null (volume may exist) → `WATCHLIST`
- liquidity `< 5000` → `WATCHLIST`
- scam stance `oppose` with confidence `>= 0.55`, or risk stance `oppose` with confidence `>= 0.55` → `WATCHLIST`
- mint already held → `WATCHLIST`
- recorded cash `<` ticket → `WATCHLIST`
- either authority still `null` → `INSUFFICIENT DATA`
- else `APPROVED FOR SIMULATION`

A disabled mint or freeze authority is not a safety certificate. The scam agent's own explanation says that, and approval text says the result is not a profit prediction.

## How agents challenge each other

Disagreement is a pair of agents where one stance is `support` and the other is `oppose`. `neutral` and `insufficient` do not form a disagreement. Record every pair. Do not drop an oppose because another agent supported.

Risk is the designated challenger: it opposes when developer, liquidity, or scam already opposed, and it writes that split into its findings. Portfolio can oppose on cash or sit neutral on a duplicate without erasing an earlier oppose.

The model layer is a second challenger, not a second voter:

- Each model agent sees the packet, the quantitative findings, and the quantitative decision, truncated to 14,000 characters.
- It must answer JSON only. Unknown stance becomes `insufficient`. Confidence outside `[0, 1]` is clamped. A non-numeric confidence becomes `0.4`. Findings, evidence, and missing are string arrays, at most 8. Explanation is clipped at 700 characters.
- If the model returns non-JSON, that agent is `insufficient` at confidence 0 and nothing is invented.
- If every model agent fails, the run fails. The quantitative decision is not replaced by a fabricated model story.
- `mergeModelFindings`: any model agent with `oppose` and confidence `>= 0.6` is recorded. If the quantitative decision was `APPROVED FOR SIMULATION` and at least one such oppose exists, the merged label becomes `WATCHLIST` and confidence is `min(quant, 0.6)`.
- If the quantitative decision is `REJECTED` or `INSUFFICIENT DATA`, the model cannot upgrade it. Its final note may be appended. The label stays.

Model prompts are fixed. They are in the agent files. Temperature is `0.1`, max output tokens `700`. Two agents run at a time. Providers are free-tier only, order Gemini → Groq → OpenRouter, with fallback across that list. Paid model ids are refused. See [references/technical-architecture.md](references/technical-architecture.md).

## Uncertainty

Say which fields are null. Put the field name in `missing`. Provider HTTP failures go in `sourceErrors` and in the scanner's missing list.

Do not:

- treat a Jupiter organic label as crowd sentiment
- treat similarity or `laterReturn` as a forecast
- treat "no danger flag returned" as "Rugcheck says safe" when the summary itself failed
- treat disabled authorities as approval
- invent holder counts, liquidity, or a Phantom balance
- average stances into a score the code does not compute
- hide an oppose inside a supportive summary

When history sample size is under 8, the approval reason list includes the sentence that similarity was not used as evidence. Repeat that when it applies.

## When a tool or source is down

| Missing piece | What you do |
| --- | --- |
| DexScreener discovery | Analyse the mint the user named. Record the feed error. Do not invent a watchlist of other tokens. |
| Jupiter search | Keep going. Price may arrive from DexScreener or Birdeye. If no price from any source, the label is `INSUFFICIENT DATA`. |
| DexScreener pairs | Pair address and dex may stay null. Do not invent a pool. |
| Rugcheck | Dangers stay empty **and** the summary is missing. Scam stance stays `insufficient` unless authorities or holder data still create a flag. Do not treat the outage as a pass. |
| RPC `getAccountInfo` | Authorities stay at the Jupiter audit values, or null if Jupiter had no audit. Null authorities cannot be approved. |
| Birdeye or Helius key | Skip that source. Helius absence means `devHistoryNote` stays null. Missing history stays missing. |
| No stored snapshots | Historical agent is `insufficient`. Decision does not use similarity. |
| No free model key | Skip the model layer. Return the quantitative decision and say the model review did not run. Do not invent agent prose. |
| Model HTTP 401/403, 429, or quota | Pause that model. Try the next free model. Never call a paid model. If all fail, report the quantitative decision as unreviewed and the model error. |
| User asks you to buy or sell | Refuse execution. You may still classify the mint. |

Cache behaviour in the product: HTTP JSON for 40 seconds, a model completion for 10 minutes, an AI report reused for 10 minutes. You do not have to reproduce the cache. You do have to avoid pretending a fresh call happened when you reused an old packet.

## Output

Return:

1. The packet fields you actually have, with sources and errors.
2. Eight quantitative findings plus the decision object.
3. The disagreement list.
4. If a model ran: its nine findings, provider, model id, and whether any oppose downgraded the label.
5. One paragraph that quotes the first matching gate, not a new thesis.

Schema: [references/output-formats.md](references/output-formats.md). Worked numbers: [examples/token-analysis.md](examples/token-analysis.md), [examples/risk-assessment.md](examples/risk-assessment.md), [examples/agent-consensus.md](examples/agent-consensus.md).

## Limits

Read [intelligence/limitations.md](intelligence/limitations.md) before claiming a capability. Short version: there is no social firehose, no learned weight update, no GMGN client, no order book, no proof a similar token's later return will repeat, and no automatic reject for age. Psychology never votes. The model is commentary plus a one-way downgrade.
