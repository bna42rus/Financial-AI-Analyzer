# Exact finite RUB in source-owned calculator fields

R22 consumes full word multipliers and emits exact decimal evidence. R23 may
add one pinned abbreviation (`тыс.`, `млн`, `млрд`) only after a maximal scalar
with no previously consumed scale and before one explicit RUB unit. The
existing exact calculator codec turns that value into ruble minor units once.
Fractional kopecks, implicit or foreign currency, a second scale, and a
recurring amount in a finite slot are not rounded, guessed, or relabelled.
The original scale has its own bounds in the source proof when present.

This policy applies to independently proved finite RUB cells in the savings
schedule (opening amount, target and explicit indexed contributions), finite
input cells in the approved native section DAG, and only the permitted single
input in a signed section or savings-target edit. It does not extend the
legacy clarification draft, unqualified compact clock-like cells, or the
scope of any statement, provider, or ordinary runtime.

An explicitly named result is **not** a new literal. The same approved edge
binds the whole producer label and exact consumer role in their own sections.
C09 checks the issued result, source and destination registry cadence, current
basis, native RUB minor integer and original receipt lineage. The value is
passed unchanged: no second R22/R23 conversion, no conversion of a monthly
flow into a principal, and no new named outputs. On a signed edit only the
explicit target input changes; the previous result is not imported as a fresh
literal. Same-chat replay reopens its existing authorized source.

No wire, published registry, frozen corpus, or production assembly change is
required for the finite fields above. Arbitrary names, monthly-payment and
schedule outputs, and converting rates or conditions to a stock or cash flow
are not accepted under this path; they need explicit contract semantics and
independent approval, not a string or scalar cast.
