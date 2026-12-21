# Open 10A offline diagnostic replay, D43

This is comparable offline evidence, not formal 10A, T8, independent 10B, or deployment admission. A proved local route includes signed safe unavailability; it is not necessarily a successful calculation.

## Exact paired run

- Executed revision: `8fe0e0e61b29e767a89721246323f1bd41db9276`; tree `507fd62f40495cca8fc2465ebf3dd6701addd2c5`; canonical plan SHA-256 `9d66f23e0bd5eaad1867bebb5e00ad9e0380ea3a2df3468fc71e6151e9b5899b`.
- All 42 canonical local batches ran serially through disposable loopback HTTP/PostgreSQL. After an executor restart two already validated receipts were restored and reused; they were not counted twice. The resumed sweep lasted 11 min 56 s. No external model, deployment, or closed-set access.
- Historical comparator: [D36](public-10a-local-replay-20261220.md), exact `65e0d0bf0a78370818413a9c61376aae71148dee`, with the saved canonical index, readiness report, and all 42 raw receipts. The comparator validated both provenances and paired the same 1,469 named case×turn receipts.

| Metric, same eligible local cohort | D36 | D43 |
| --- | ---: | ---: |
| Observed responses | 1,115 | 1,127 |
| Proved local routes | 249 | 253 |
| Verified clarification only | 8 | 13 |
| Verified saved-view presentation only | 8 | 12 |
| Observed without a proved local route | 850 | 849 |
| Held by preceding turn | 350 | 341 |
| Unclassified HTTP evidence | 4 | 1 |
| Original assertions met / failed / unevaluated | 3,181 / 8,267 / 7,526 | 3,281 / 8,275 / 7,418 |

No observed response or previously proved local route was lost. No previously met assertion turned into a failure among the 265 turns whose assertions were comparable. D43 still has 39 signed unavailable results among the proved local routes: 27 uncertified windows, 11 unavailable dependencies, and 1 other signed unavailability. Do not equate any of these results with a calculation.

All 12 new observations are in B068/B069: four HTTP refusals became signed explanations (16 original assertions met); four previously held replies now executed the two loan schedules (40 met); four held replies now displayed signed comparisons without recalculating (44 met). The eight newly evaluated failures all concern two legacy `result.outcome` fields per comparison. The actual saved-view projection was not changed to imitate those fields. Separately, B073 moved one already observed opening from unproved to signed clarification; its unchanged nonconfirmation is now actually refused (HTTP 409) instead of held, not added as an observed response or calculation. Other batches were unchanged.

## Next evidence gaps

772 observed turns still lack a proved local binding, and 77 lack a signed clarification witness. The largest unproved groups include analytical comparisons (59), deep ledger analytics (59), advanced finance (57), and complex planning (54). These are diagnostic categories, not a count of bugs or missing implementations. The authored subcategory and merchant checks in this block are separate from the canonical replay, and the original fixtures were not edited.

## Artifact fingerprints

| Artifact | SHA-256 |
| --- | --- |
| Exact paired comparison | `86b07bee081981c807dc4440bb5205e9cfff83316e4e80704daef73c91d58308` |
| Canonical local-run index | `99dd0e82cf7fcfe4fc75e809f214d39dd84f085a5a25383a90e1ba670f0c3194` |
| Readiness | `77dd8e3788e32a848eeee826541cd3d10f805f1f8f8d87f5fc69bd92a0cfa480` |

`formal10A=NOT_RUN`, `formalT8=NOT_RUN`, `closed10B=NOT_ACCESSED_SEPARATE_OPERATOR_ONLY`, `admission=BLOCKED`, `paidCalls=0`.
