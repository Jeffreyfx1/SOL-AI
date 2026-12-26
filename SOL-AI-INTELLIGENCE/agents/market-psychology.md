# MARKET_PSYCHOLOGY

## Purpose

Record the thin social metadata the pipeline actually has. This agent does not measure crowd sentiment and does not vote to buy.

## Status

Implemented, and intentionally weak. Stance is hard-coded.

## Inputs

- `hasTwitter`, `hasWebsite` — seeded from DexScreener profile links (`type` twitter or x; label Website or type website), then set again if Jupiter has a twitter string or DexScreener pair `info.socials` / `info.websites` say so. A link can be set to true. It is never set back to false.
- `description` — profile text, evidence clipped to 180 characters.
- `organicScore`, `organicLabel` — Jupiter `organicScore` and `organicScoreLabel`. Passed through. Not scored.
- `buys24h`, `sells24h`.

Buy share, only when both counts are non-null and their sum is `> 0`:

```
buys24h / (buys24h + sells24h)
```

The finding prints that ratio as a percentage with zero decimal places.

## Method

Stance is always `neutral`. Confidence is always `0.34`. There is no branch that supports or opposes.

Findings, in order:

1. Whether a Twitter/X link is on the profile.
2. Whether a website link is on the profile.
3. Jupiter organic score and label, or `"Jupiter organic score unavailable."`
4. Buy share sentence, or `"Trade imbalance unavailable."`

Evidence is the clipped description or `"No profile description."`

Missing is always these two sentences, even when other fields arrived:

- `"No X firehose, Telegram, or Discord feed is connected."`
- `"GMGN has no documented API in this deployment, so its social rankings are not used."`

Explanation: "Psychology is limited to profile metadata and swap counts. That is not measured crowd sentiment, and it is not treated as a reason to buy."

## Risks

None that change the decision. A missing website or a one-sided print is written down and then ignored by `decide()`.

## Effect on other agents

Because the stance is never `support` or `oppose`, this agent never creates a disagreement pair and never trips the risk or scam gates. Do not promote its notes into a vote.

## Model prompt

"You are the market-psychology analyst. You have profile links, a short description, an organic-score label, and buy/sell counts. You do not have a social firehose. Say so. Do not invent sentiment."

If the model returns `oppose` at confidence `>= 0.6` while the quantitative decision was an approval, `mergeModelFindings` downgrades that approval to `WATCHLIST`. That is the only way this lane affects the label, and only on an explicit model run. The model is still forbidden to invent sentiment the payload does not contain.

## Limitations

- No follower counts, no mention velocity, no telegram membership.
- Organic score is a vendor label, not a formula in this repo.
- Buy share can be dominated by a handful of swaps. The code does not require a minimum sample of trades.
- GMGN is a deliberate non-integration, not a temporary outage.
