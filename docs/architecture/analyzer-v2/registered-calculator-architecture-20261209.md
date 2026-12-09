# R11: executable registry and historical model contract separation

## Scope and invariants

- A frozen base-wire inventory prevents newly added calculators from inflating historical model prompts or altering the legacy assistant's calculation union. The current executable calculator registry and exact runtime intent schema retain every calculator. Paid-receipt replay uses existing fingerprints; mismatches still fail closed.
- The new scenario family's semantic registration supplies localized names, field roles, enum labels and applicability conditions. Initial labelled input, scalar clarification, corrections, user-facing missing fields and lexicon use this same registration.
- Weak and strong understanding expose the registered family through one compact provider-only field union, not one enormous copy of all calculation schemas. The model may select by meaning; the exact server parser rejects wrong kind/field/value combinations. Pending tasks use one exact kind with the authentic handle; existing composition scope, source-span, binding and review checks are retained.
- A complete labelled request is a server proof only if every clause is consumed. Arbitrary wording goes through the semantic model; a recognized heading does not authorize an incomplete write or guessed value. Missing required inputs stay missing. A calculation cannot read the ledger or modify records unless an existing authorized composition explicitly reads a fact.
- Contract applicability is explicit. Unknown interest accrual, dates, fees, insurance, repayment/holiday rules and other unsupported formulas must be clarified, not approximated as a bank promise.

## Architecture regression gates

The existing independent decision fixtures are reused without adding public-casebook slots. Architectural tests verify registration/lexicon/field completeness, every existing fixture grammar, one-field-at-a-time contextual completion for every registered kind, exact runtime rejection of foreign fields and bad types, both provider contracts, pending-handle narrowing, and the transport envelope. They do not measure semantic accuracy of real providers.

## Remaining scope

This change isolates and wires the nine newly registered decisions, not a proof of universal language understanding or support for arbitrary bank contracts. The older specialized families, all read/proposal/registry actions and typed dependent binding/fact registries still need a cross-family architecture audit. Historical contract compatibility must be validated in CI; live model usage and Staging deployment remain explicitly out of scope. The previously recorded public-corpus count is unchanged.
