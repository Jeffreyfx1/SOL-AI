# SOL-AI Intelligence

A standalone skill extracted from the SOL-AI engine (`src/lib/solai`). It documents the nine-agent research pipeline so another agent can apply the same rules without the website, the database, or a session.

Start at [SKILL.md](SKILL.md).

```
SOL-AI-INTELLIGENCE/
├── SKILL.md
├── README.md
├── agents/
│   ├── scanner.md
│   ├── developer-intelligence.md
│   ├── liquidity-intelligence.md
│   ├── scam-detection.md
│   ├── market-psychology.md
│   ├── historical-comparison.md
│   ├── risk-intelligence.md
│   ├── portfolio-intelligence.md
│   └── final-decision-engine.md
├── intelligence/
│   ├── analysis-pipeline.md
│   ├── decision-framework.md
│   ├── risk-framework.md
│   ├── evidence-standards.md
│   ├── consensus-methodology.md
│   └── limitations.md
├── references/
│   ├── data-sources.md
│   ├── technical-architecture.md
│   └── output-formats.md
└── examples/
    ├── token-analysis.md
    ├── risk-assessment.md
    └── agent-consensus.md
```

The skill is read-only market intelligence. It does not send transactions.

Two layers exist in the source, and both are preserved:

- **Quantitative.** `runQuantAgents` and `decide` in `quant.ts` and `math.ts`. This layer always produces the label.
- **Free-tier model review.** `runFreeAgents` and `mergeModelFindings`. Optional. Cannot invent missing numbers. Cannot upgrade `REJECTED` or `INSUFFICIENT DATA`. Can downgrade `APPROVED FOR SIMULATION` to `WATCHLIST` when a model agent opposes at confidence ≥ 0.6.

Tests for this directory live in `scripts/solai-intelligence.test.mjs`. They check that the nine roles, the decision labels, the thresholds, and the disagreement rule are written down, and that the skill text contains no secrets.
