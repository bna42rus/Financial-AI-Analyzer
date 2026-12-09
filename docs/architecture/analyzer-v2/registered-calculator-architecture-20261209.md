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

This change isolates and wires the nine newly registered decisions, not a proof of universal language understanding or support for arbitrary bank contracts. A follow-up unifies exact labelled grammar across old and new calculators, routes fully proved requests before model dispatch, registers 107 stable semantic metrics for 17 budget/decision calculators, and derives 23 ledger analysis modes, provider guidance and dispatch families from one inventory. Financial fact dependencies still require explicit compatible roles; daily amounts and event counts are not implicitly converted to monthly flows. Domain-specific clarification guidance overrides generic legacy field labels. The provider composition graph inventory and remaining proposal/registry integration still require a cross-family audit. This does not certify every natural-language interpretation. Historical contract compatibility must be validated in CI; live model usage and Staging deployment remain explicitly out of scope. The previously recorded public-corpus count is unchanged.

## Registered report projection

The new-report provider contract now derives its compact calculator alternatives from the executable extension registry and its typed result keys from the semantic fact registry, for both model profiles. It never turns a read-only, pending or revision frame into a broad calculation. The runtime parser and compiler retain their exact calculator fields, source proof, dimensional role and dependency checks. Prior standalone-provider fingerprints are reconstructed before applying the new graph projection. Regression covers both model profiles and rejection of cross-calculator fields. This is a contract integration, not evidence that arbitrary natural-language interpretations are correct. Public acceptance evidence is unchanged; live AI and deployment are excluded.

The first graph integration passed typechecking and the new semantic test but exceeded the existing byte-reduction regression. Compact the graph-only catalog by reusing schema field names and grouping fact keys by role instead of repeating role names for each key. Keep the existing size assertions, exact runtime field validation and historical standalone contracts.

The integration audit retains the original byte-reduction bound and removes duplicated instructions only. A deterministic end-to-end regression now calculates a newly registered minimum down payment and binds its exact stable goal fact to a percentage calculation; it checks actual values, rejects missing/duplicate semantic IDs and refuses daily or event-count coercion. No new public acceptance claims are made until the corresponding evidence runs are complete.

## Registry evidence integrity

The common read/calculation registry selection guard now checks both the exact model quote and the complete source clause. Explicit quoted named inclusion/exclusion groups cannot be dropped, inverted or truncated. Actual settlement requires user evidence of factual/paid amounts, and explicit negative mode or planned-only language cannot be overridden. Ambiguous mixed scopes remain unsupported by the single selector rather than silently broadened. These are deterministic role checks; arbitrary wording still needs semantic review. Tests include omitted exclusions, partial names, plan/actual conflicts and quoted labels that look like mode instructions.

## Full HTTP regression found by cross-family audit

The full run on 75a51b7 passed 10 of 11 jobs; the single-sentence registry/loan graph failed in the HTTP adapter. The quoted graph wire previously retained unrelated standalone action branches; new calculator registration increases its size. A new stage scopes only the structurally explicit two-action dependency to report/clarify, preserving old fingerprints before this projection. Compiler independently rejects a standalone substitution for this proven structural request. The regression uses both actual serialized model transports, exact source spans, the original registry/calendar schedule combination and a forbidden standalone substitution. The existing semantic registry HTTP test and shared obligation unit tests are added to the isolated workflow. Named manual schedules are kept distinct from registry selectors. Final CI is required to confirm the diagnosis; no production or live model call is made.

## Follow-up: compact graph and unified proposals

On e0f21d8 the complete offline workflow passed 11/11 jobs and the isolated workflow passed 12/12, including 158 API contract tests, 298 analyzer core tests and the registry/loan HTTP regression. Actual synthetic wire lengths were 63,701 (weak) and 64,162 (strong), under 98,304 and 65,536 bytes respectively.

Seven existing local proposal operations now share one typed inventory for the exact closed schema, selection requirements and semantic model guidance. Both model roles receive the same additive top-level proposal projection when the existing action contract permits proposals; pending and read-only contexts and report children are not widened. Older wire stages are retained for journal replay. No new mutation mechanism, direct payment, or confirmation bypass is introduced. Existing authenticated selection, domain constraints, preview and explicit commit remain authoritative. Regression checks exact schema coverage, required selected-read scope, both actual synthetic transports and historical fingerprint reconstruction. No live model call, deployment or new public acceptance score is implied. Final regression on this change is required before readiness certification.

## Mixed context transport follow-up

Full offline regression on 25d7312 passed 10/11 jobs; all 12 isolated jobs passed. The purchase-context HTTP test failed in independent strong recovery after a weak invalid interpretation. The added proposal affordance can raise a broad contextual wire above the strong envelope. Add a versioned size-aware compaction stage with shorter proposal guidance and, only if needed, grouped compatible top-level calculator edits with explicit kind/field inventory; keep all actions, exact runtime schemas, source evidence, review and privacy. No limit increase. Test the actual serialized weak and strong transports with a retained purchase context; include the previously failing real HTTP test in the isolated regression. Until CI confirms the diagnosis and patch, full readiness remains unconfirmed.
