# DEVELOPER_INTELLIGENCE

## Purpose

Describe the deployer using only fields the packet actually contains. Missing history stays missing.

## Status

Implemented as rules on Jupiter audit fields plus an optional Helius transaction-type note. There is no graph of related wallets and no classifier of those transaction types.

## Inputs

- `devWallet` — Jupiter token `dev` string, or null.
- `devMigrations`, `devMints`, `devBalancePct` — Jupiter `audit`, or null.
- `devHistoryNote` — when `HELIUS_API_KEY` is set and a deployer is known: `"Helius returned N recent transactions: TYPE, TYPE."` from up to 8 recent address transactions, or `"Helius returned no recent transactions for the deployer."` When Helius is unset, the note is null. The types are not scored.

`getAsset` is called when Helius is configured. Success only appends `helius-das` to `sources`. The asset body is not mapped onto developer fields.

## Method

Missing list:

- `Developer wallet was not identified.` when `devWallet` is null.
- `No indexed transaction history for the developer wallet.` when `devHistoryNote` is null.

Stance:

- If wallet and `devMigrations` are both present: `oppose` when migrations `>= 8`, `neutral` when `>= 3`, else `support`.
- If wallet is present but migrations are null: `neutral`.
- If wallet is absent: `insufficient`.

Confidence is `0.72` when `devMigrations` is non-null, else `0.35`.

Explanation is one of two fixed sentences:

- Oppose: "Repeated migrations are a historical behaviour flag, not proof this mint will fail."
- Otherwise: "A short public deployer history is not evidence the token is safe."

A `support` stance here means "fewer than 3 recorded migrations," not "trustworthy developer."

## Evidence

The history note, or the literal `"Wallet history limited to Jupiter audit fields."`

## Risks

- `devMigrations >= 8` opposes inside this agent.
- The **decision** hard-reject is stricter and separate: `devMigrations >= 20` and `(devBalancePct ?? 0) > 2`. A wallet with 8–19 migrations opposes here but does not by itself hard-reject. Risk will oppose because this agent opposed, and `decide()` then watchlists because risk opposed at 0.70, which is `>= 0.55`.
- Balance share is reported, not thresholded, except inside that hard-reject conjunction.
- `devMints` is mentioned in the finding text and is not compared with a cutoff.

## Effect on other agents

If this stance is `oppose`, `RISK_INTELLIGENCE` opposes. That blocks approval. It does not, alone, force `REJECTED` unless the hard-reject conjunction is also true.

## Model prompt

"You are the developer-wallet analyst. Use only the deployer address, mint counts, migration counts, balance share, and transaction-type note provided. Missing history must stay missing."

## Limitations

- No prior-rug proof beyond Jupiter's migration count and Rugcheck danger names (those names belong to the scam agent).
- No clustering, funding source, or mixer analysis.
- Eight transaction types are a note, not a behaviour model.
- A named wallet with a short history is explicitly not a safety proof.
