# Architecture audit — financial integrity, 07.12.2026
Baseline 121cf2669166d36abf65a6e9c6a65ea0df2cc7d2. Scope A06–A11, A71–A72, A107–A112 and related result checks. No paid model calls or deployment.
## First patch
- Ordered equality by default; only the declared set-valued operation filters may reorder. Preserve undefined versus null. No reordering of ordered variants or calculator schedules at the result gate.
- Successful finish requires a process-local proof of exact task and exact ordered executed outcome; existing durable replay stays unchanged. Validate read scope on the adapter boundary. No recalculation of the completed calendar solely to compare against itself.
- Historical monthly flow uses per-month observations from the same authorized selection and declared statement coverage. An absent month is not a zero unless reconciled coverage establishes it. Unverified observed data remains a conditional scenario, not confirmed household budget. Evidence is propagated through the graph and shown in the answer. Preserve valid zero with verified coverage.
- Additional regression tests cover altered ordered loan results, missing months and reconciled/partial coverage.
## Next review
Metric identity registry and remaining independent arithmetic/coverage tests are the next part of this block. CI on the exact candidate must pass; no acceptance claim based on the commit alone.
