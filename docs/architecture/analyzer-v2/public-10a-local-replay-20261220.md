# Open 10A offline diagnostic replay, D36

Diagnostic only. This is not a formal 10A, T8, 10B, or a release authorization.

## Reproducible scope

- Exact executed revision: `65e0d0bf0a78370818413a9c61376aae71148dee`, tree `7a2a98ea12d533ac44b7a5e87c25d04026c4e908`. The D36 changes layered on it add tests and documentation only.
- Canonical plan SHA-256: `4fbff6ab0b8c5e4ca08cbd4f47f626a799fc405e4d141e71233b3e7e72074911`.
- All 42 canonical local batches completed serially on disposable loopback HTTP/PostgreSQL. No paid calls, external model, deployment, or closed-set access. The existing diagnostic-only exit status 2 is not a release pass.
- Reference: exact D24 observed snapshot `d0999681e81cafd0246968c9765142728d21b954` and its kept raw receipts. The historical plan has SHA-256 `97e01608ff3c91426fdaa7d9d379442174cb96a0fba0eaea41ca76422181a009`. The comparator validated each revision’s corresponding plan, index, readiness and receipt hashes, then paired the same open archive and canonical local cohorts. It did not credit an unobserved, held, or unverified outcome as a pass.

| Observation, same named receipts | D24 | D36 |
| --- | ---: | ---: |
| Comparable case × turn receipts | 1,469 | 1,469 |
| Observed responses | 1,115 | 1,115 |
| Proved local route | 249 | 249 |
| Signed clarification only | 8 | 8 |
| Signed saved-view only | 8 | 8 |
| Response without a proved local route | 850 | 850 |
| Held by preceding turn | 350 | 350 |
| Unclassified HTTP evidence | 4 | 4 |
| Original assertions met / failed / unevaluated | 3,181 / 8,267 / 7,526 | 3,181 / 8,267 / 7,526 |

No paired gain, loss, or change of outcome lane was detected. Counts describe diagnostic receipts, not an accepted fraction of the product. The complete inventory has 2,580 turns; 1,465 were not observed in this run. Of the 850 responses without a proved local route, 773 have unproved binding and 77 lack a signed clarification witness. Signed unavailability is classified separately: 27 uncertified windows, 11 unavailable dependencies, and 1 other signed unavailability. None of these counts alone proves that a feature is missing.

## First trace to investigate by family

- **B084/B085, period and category analysis.** Start with `mean-purchase-comparison-boundary/1` for two independently certified C09 windows and a common measure. For `expense-category-share-baseline/1` and `expense-subcategory-breakdown-baseline/1` first establish the C04 scope and metric; do not infer scope from a label or force a percentage from an unavailable window.
- **B088/B089, deep ledger reports.** `merchant-and-drilldown-baseline/1` lacks a proved opening, so turns 2–3 remain held. Verify the signed owned aggregate first, then its exact C10 detail scope. `category-growth-comparison-boundary/1` is a distinct signed unavailable case. Two category-opening browser checks match original counts and amount multisets but not the original ordered legacy field; see [targeted triage](public-10a-targeted-triage.md). No compatibility credit was assigned.
- **B073/B074, complex loans.** Treat `loan-two-schemes-baseline/1` and `loan-monthly-graph-baseline/1` as missing observed native opening proof before the held continuation. Test explicit payment scheme, rate and its cadence separately; do not infer a rate or count a saved view as calculation. The four uncaptured B068/B069 follow-ups are genuinely unclassified HTTP evidence, not the same state as no proved route.

## Artifact fingerprints

| Artifact | SHA-256 |
| --- | --- |
| Readiness | `06c03729ed3f81143a6bbae6bd7349b2d173acdbb2fd2760df459f829f252e71` |
| Exact paired comparison | `7463208c76654b945de707c3064b32ce40258de5d58794fe093d2aedc9d33e63` |
| Diagnostic grouping | `f9b0854595abfd9064d3e0b71a5b4d85c342c7849b43a70db1bc6d069285fc4c` |
| Canonical local-run index | `6bffa5605694640ce5903659c2cf8a3b68c2fd3efbee0453cb094f2f707f32b5` |

`formal10A=NOT_RUN`, `formalT8=NOT_RUN`, `closed10B=NOT_ACCESSED_SEPARATE_OPERATOR_ONLY`, `admission=BLOCKED`.
