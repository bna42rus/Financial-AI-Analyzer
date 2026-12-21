# Open-corpus canonical offline replay, D52

This is diagnostic evidence, not formal 10A, T8, independent 10B, or deployment admission. A proved local route includes signed safe withholding; it does not necessarily mean a financial calculation succeeded.

## Exact scope and results

- Executed revision `64406e12ff25236afc30d7b39d35a7041651f6cd`, tree `6fa702dcf18e1a7f3c9c4914ae7acc1069e17442`, canonical plan `6abe1a873c3f93ebd1421b5d581d3a6914857f9f3a45c9b76c4d63ae0c00fad7`. The open archive SHA-256 was `e5f68ef0ed1c51155596038478a75ebdefc388e131c2d54a121174f74caa964d`. Source bytes, case IDs, expectations and original grader were unchanged.
- All 42 eligible canonical batches ran serially through authenticated local HTTP and disposable loopback PostgreSQL, 2026-12-21 19:51:29–20:02:38 UTC (11 min 09 s including setup and stop). Final index had 42/42 validated receipts, no remaining batch, zero paid calls, expected diagnostic exit 2, empty stderr. No outside model or deployed instance was used.
- Exact comparator: `cashneuro-comparable-public-diagnostics/3` on 2026-12-21 UTC, historical [D36](public-10a-local-replay-20261220.md) revision `65e0d0bf0a78370818413a9c61376aae71148dee`, plan `4fbff6ab0b8c5e4ca08cbd4f47f626a799fc405e4d141e71233b3e7e72074911`. All 42 historical raw receipts were revalidated; regenerated historical index and readiness matched both published D36 fingerprints byte-for-byte. The existing comparator verified the same archive, unchanged cohorts and 1,469 named case × turn slots, 1,115 jointly observed, no receipts on only one side. D43's published aggregate happens to report 1,127 observed and 253 proved local too; its raw set was unavailable, so no exact per-case parity with D43 is claimed.

| Diagnostic, same 1,469 eligible local turns | D36 | D52 |
| --- | ---: | ---: |
| Observed responses | 1,115 | 1,127 |
| Proved local routes | 249 | 253 |
| Signed clarification only | 8 | 13 |
| Signed saved-view presentation only | 8 | 12 |
| Observed without a proved local route | 850 | 849 |
| Held by preceding turn | 350 | 341 |
| Unclassified HTTP evidence | 4 | 1 |
| Original assertions met / failed / unevaluated | 3,181 / 8,267 / 7,526 | 3,281 / 8,275 / 7,418 |

Relative to the exact D36 pairs: **12 observation gains, 0 losses; 4 local-route gains, 0 losses.** In B068/B069 the four missing-rate loan variants each gained a signed clarification, a later native response with both schedules, and a saved comparison display. The saved views did not count as another calculation. B073 separately moved one already observed opening to signed clarification, and recorded a subsequent nonconfirmation as HTTP refusal rather than held by a preceding turn. There was no met→failed or failed→met transition among 265 turns whose assertions were evaluated on both sides. The extra 100 met and 8 failed checks therefore come from newly evaluated turns; the comparison does not retrofit legacy output fields. The gaps are still material: of the full 2,580-turn archive only 1,127 were observed in this run; 1,111 turns were outside the eligible local cohort, and 342 within it remained unobserved (341 held plus 1 unclassified HTTP result).

**Separate safety withholding:** 39 unique proved local routes withheld financial results: 27 uncertified statement windows, 11 unavailable dependencies, and 1 other signed unavailability. Do not count them as calculation successes. Of the 849 observed routes without proof, 772 have unproved local binding and 77 lack a signed clarification witness. The unchanged first turn of **B121** still has no proved local route (`LOCAL_BINDING_UNPROVED`) on the ordinary candidate, even though its separate explicitly enabled clarification test passes. No graded outcome is borrowed from that test.

## Next common gap to address

These are counts of the first observed proof gap, not confirmed implementation defects or missing features.

| Largest unproved-binding group | Turns | Representative families |
| --- | ---: | --- |
| Standard ledger analytical comparison | 59 | Separate account/category expense slices, category share and subcategory breakdown, calendar-day vs purchase mean, category/period ranks |
| Standard ledger deep analytics | 59 | Category growth, actual/planned budgets, actual/protected savings bases, recurring evidence, merchant opening before drill-down |
| Advanced finance variants with no starting ledger | 57 | Different-term deposits and loan offers, prepayment timing or recurrence, refinance break-even, debt strategies |

Start with one shared independently scoped comparison contract across the first two groups: bind each explicit metric, period and account/category scope separately, require the same compatible measure and independently certified operands, and keep comparisons unavailable when either is missing. Verify several unchanged families, not different answers for a list of example phrases. Then determine separately where legacy presentation needs an approved equivalence.

## Fingerprints

| Artifact | SHA-256 |
| --- | --- |
| Exact canonical D52 plan file | `2b55ce9b4cf743140a8cda3815b753fb28f48abc3ad57500b184b77d98844981` |
| D52 local-run index | `3ae5244d9a8d889437a8bbbdf4eecd90f74750eb7868ac3a3f4193129441ef9b` |
| D52 readiness observation | `4a95b038e3e640f0beeed7bc82cce2baf575de9aa55ba34cc9a512b49f2a1f35` |
| Exact paired D36 → D52 comparison | `a627a0aef2d0c3f00fa6f9d40e169296dc2cc952fe4ac64a2301bb18b4e8afd8` |
| Paired route/withholding detail | `ac37682fa55d5e1d55738d33fe54a345cfa3a57735f1a2cd8448e5e389bb776f` |

`formal10A=NOT_RUN`, `formalT8=NOT_RUN`, `closed10B=NOT_ACCESSED_SEPARATE_OPERATOR_ONLY`, `admission=BLOCKED`, `paidCalls=0`.
