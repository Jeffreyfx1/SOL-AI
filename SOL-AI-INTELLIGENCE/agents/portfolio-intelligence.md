# PORTFOLIO_INTELLIGENCE

## Purpose

Say whether the configured ticket can be considered, and whether this mint is already marked open. The product's only live order size is a two-dollar buy that a Phantom wallet would sign. This skill does not ask anyone to send that order.

## Status

Implemented against a `PortfolioContext` struct. It does not query a wallet.

## Inputs

```
cashUsd          recorded cash, not a live balance
positionUsd      ticket size; product default is 2
openPositions    count of open marks
exposureUsd      sum of open cost basis in the product; the agent only prints it
maxDrawdown      peak-to-equity drawdown already computed; printed, not gated
alreadyHeld      true when an open mark exists for this mint
```

`drawdown(peak, equity)` is `max(0, (peak - equity) / peak)` when peak `> 0`, else 0. The agent does not recompute it.

Default settings elsewhere: `feeBps` 30, `monitorSeconds` 90, `autoTrade` true in the product. `autoTrade` is not read by this agent. The skill does not turn it on.

## Method

Start at stance `support`. If `alreadyHeld`, set stance `neutral`. If `cashUsd < positionUsd`, set stance `oppose`. The cash check runs second, so a duplicate that is also unaffordable is `oppose`, not `neutral`.

Confidence is always `0.90`.

Findings:

1. `"Live ticket $X.XX from the connected Phantom wallet."`
2. `"Server book cash $X.XX is not the Phantom balance. Open marks N."`
3. `"Marked exposure about $X.XX. Max drawdown P.P%."`
4. Either `"This mint is already marked open, so a second buy is blocked."` or `"No open mark on this mint."`

Evidence: "The live buy is signed in Phantom. This agent does not hold a seed phrase and does not send the transaction."

Missing list is empty even when cash is a stub. If the user did not supply a portfolio, do not invent cash. Use an explicit context, or omit the agent and let the caller say the portfolio gate was not evaluated. The product always has a book; a standalone run might not. An unevaluated gate is not an approval.

Explanation: "Approval only clears a wallet-signed ticket. It does not move funds by itself."

## Effect on the decision

`decide()`:

- `alreadyHeld` → `WATCHLIST` with reason "This mint is already open. A second live buy is blocked."
- `cashUsd < positionUsd` → `WATCHLIST` with reason "The configured ticket is larger than recorded cash. Not cleared."

These checks happen only after hard rejects, the price check, the volume/liquidity presence check, the liquidity floor, and the scam/risk opposition check. An unaffordable ticket does not turn a rug into a watchlist; the rug is already `REJECTED`.

`exposureUsd`, `openPositions`, and `maxDrawdown` do not change the label. There is no exposure cap and no drawdown halt in `decide()`.

## Model prompt

"You are the wallet-ticket analyst. The only live order is a two-dollar buy signed in the user's Phantom wallet. Say whether a duplicate buy of this mint would be wrong. Do not claim a swap was sent. Do not invent the Phantom balance."

## Limitations

- Does not read the Phantom balance. The finding says the recorded cash is not that balance.
- Does not know other wallets.
- Does not size a position. The ticket is an input, default 2.
- A model must not claim a transaction was broadcast.

The product can build a swap for a connected wallet after this classification. That builder is out of scope for this skill. Do not include instructions for signing or sending.
