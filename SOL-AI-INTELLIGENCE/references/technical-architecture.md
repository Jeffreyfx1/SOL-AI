# Technical architecture

This file maps the skill back to source so a later edit can stay honest. The skill does not import the website.

## Modules

| File | Responsibility |
| --- | --- |
| `src/lib/solai/types.ts` | `Stance`, `DecisionLabel`, `AgentId`, `AGENT_IDS`, `MarketPacket`, `AgentFinding`, `DecisionResult`, `PortfolioContext`, default settings |
| `src/lib/solai/quant.ts` | `runQuantAgents` — eight deterministic findings and a `HistoryContext` |
| `src/lib/solai/math.ts` | `decide`, `mergeModelFindings`, similarity, slippage, buy/sell plans, exit signals, `nextAutoTrade` |
| `src/lib/solai/providers.ts` | Discovery and `buildPacket` |
| `src/lib/solai/ai/agents.ts` | Prompts, JSON parse, `runFreeAgents` |
| `src/lib/solai/ai/catalog.ts` | Free-model allowlist and failure classification |
| `src/lib/solai/ai/client.ts` | Provider plan, cache, pause, `completeText` |
| `src/lib/solai/engine.server.ts` | `enrich` (quantitative cycle) and `analyseWithAi` (quantitative plus model) |
| `src/lib/solai/math.test.ts`, `ai/ai.test.ts` | Behaviour this skill treats as specification |

`enrich` does **not** call `runFreeAgents`. A normal discovery cycle is quantitative only. `analyseWithAi` is the path that calls models. It refuses to call again when an `agent_reports` row with `source = 'ai'` for that mint is newer than 10 minutes.

## Agent ids, in order

```
SCANNER
DEVELOPER_INTELLIGENCE
LIQUIDITY_INTELLIGENCE
SCAM_DETECTION
MARKET_PSYCHOLOGY
HISTORICAL_COMPARISON
RISK_INTELLIGENCE
PORTFOLIO_INTELLIGENCE
FINAL_DECISION
```

`runQuantAgents` pushes the first eight. `decide` is the ninth. The model runner queues all nine, including `FINAL_DECISION`, two workers at a time, then sorts by this order.

## Finding parse rules (`parseFinding`)

- Strip Markdown fences. `JSON.parse` the text. If that fails, parse the outermost `{...}` slice. Still failing → null → the caller stores a non-invention finding.
- Stance must be exactly `support`, `oppose`, `neutral`, or `insufficient`. Anything else, including the decision labels, becomes `insufficient`.
- Numeric confidence is clamped to `[0, 1]`. Non-numeric becomes `0.4`.
- `findings`, `evidence`, and `missing` keep at most 8 strings. Non-strings are dropped.
- The evidence array is prefixed with `Model <provider>/<model>` before the cap.
- Explanation must be a string, else `"No explanation returned."`, then clipped to 700 characters.

## Model payload

```
JSON.stringify({ packet, quantitativeFindings, quantitativeDecision }).slice(0, 14000)
```

A packet with a long description can be cut mid-JSON. The model is then more likely to return non-JSON, which fails that agent closed. Do not "repair" the payload by summarising numbers the slice dropped. If you must shrink, drop description text first and say you dropped it.

## Failure classes (`classifyFailure`)

`quota`, `rate_limit`, `auth`, `unverified` (HTTP 404), `transient` (HTTP ≥ 500), `rejected` (everything else). Quota and auth pause until the next UTC midnight. Rate limit pauses for `retry-after` or 60 seconds. A daily cap of 100 on the Groq allowlist pauses at the cap without sending the overflowing request.

## What is website-shaped and ignored here

Sessions, Better Auth, Render, the desk UI, and the wallet adapter are not inputs. `prepareLiveSwap` and `sendRawTransaction` exist in the product and are out of scope. `lamportsForUsd` rejects a budget under $0.50 or over $25, and a SOL amount over 2. That guard is product execution policy, not a research rule. Do not apply it as an analysis conclusion.

## Tests that pin behaviour

- `math.test.ts`: hard rejects, thin liquidity, null price, risk opposition, approval confidence cap, cash gate, similarity ordering, drawdown.
- `ai.test.ts`: non-JSON is not invented, allowlist refusal, downgrade on model oppose, no upgrade of a rejection.

If a skill sentence and those tests disagree, the tests and the functions win. Update the skill.
