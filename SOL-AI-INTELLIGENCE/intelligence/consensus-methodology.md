# Consensus methodology

There is no majority vote. Eight quantitative agents do not "agree" their way to a label. `decide()` applies gates. Consensus, in this engine, means the following recorded behaviours.

## Stance pairs

For every pair of findings where the agent id strings satisfy `a.agent < b.agent` (the code uses `a.agent >= b.agent` to skip), if one stance is `support` and the other is `oppose`, append:

```
"<id A> <stance A> vs <id B> <stance B>"
```

All such pairs are kept. A later approval does not delete them. Confidence is reduced once, by 0.12, not once per pair.

`neutral` and `insufficient` are abstentions. Psychology always abstains. History abstains or declares the comparison missing. They cannot be outvoted because they are not in the vote.

## Who can block

| Agent | Can hard-reject? | Can force watchlist? | Notes |
| --- | --- | --- | --- |
| Scanner | No | No | Never opposes |
| Developer | No, the gate is on the raw fields | Yes, indirectly | Oppose at ≥ 8 migrations makes risk oppose |
| Liquidity | No | Yes, indirectly for the 25× case; the $5,000 floor is also direct | |
| Scam | No, the hard rejects read the packet | Yes, when it opposes at ≥ 0.55 | Its oppose confidence is 0.78 |
| Psychology | No | No, unless a model copy opposes at ≥ 0.6 after approval | Quantitative stance is frozen |
| Historical | No | No | |
| Risk | No | Yes, when it opposes at ≥ 0.55 | Copies developer, liquidity, or scam oppose |
| Portfolio | No | Yes, on duplicate or cash | Does not look at scam |
| Final decision | This is the gate function | This is the gate function | |
| Any model agent | Cannot newly reject | Can downgrade approval only | Confidence floor 0.6, stricter than the 0.55 quantitative floor |

## Conflict is shown, not smoothed

Risk writes a one-line split of the agents that already ran ("X oppose while Y support") into its own findings, and `decide()` writes the formal pairs. The report must contain both if both exist. Do not replace them with "mixed outlook."

If scam opposes and scanner supports, that pair is a disagreement even though the label will be at least a watchlist. If a hard reject fires, the pairs are still returned on the `REJECTED` object.

## The model does not get a second consensus round

Model agents do not see sibling model outputs. They cannot form a quantified vote. Each oppose at ≥ 0.6 is listed. One is enough to downgrade an approval. Ten supportive model stances do not create an approval the gates refused, and do not cancel a quantitative oppose.

## No learning pass

Nothing writes a new threshold after the outcome of a token is known. `laterReturn` can be stored on a feature row and shown next cycle. It is not fed back into `decide()`. Do not describe the engine as self-training.
