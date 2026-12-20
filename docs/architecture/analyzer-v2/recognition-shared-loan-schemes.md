# Comparison of two payment schemes on one set of explicit terms

This covers the common-terms branch of A10-02, not inherited figures, offers or a recommendation: «Сравни аннуитетные и дифференцированные платежи: кредит 12 000 рублей под 12% годовых на три месяца». A colon-delimited named loan with fields in another order and the reverse order of the two schemes are also supported. The usual pair with two separately specified scenarios remains unchanged.

- **C04** proves the comparison verb, conjunction, payment noun and each registered scheme's exact original span. It then proves one entire hypothetical credit with explicit RUB principal, nominal annual rate (including explicit 0% annual) and duration. No payment value is assumed or read from history. Both scheme nodes attest the same three literal terms and different still-explicit payment roles. Extra terms, a third scheme, another product, unresolved input, a known specific account, real contract, prepayment, fee, actual action and bare nonzero rates are outside this path.
- **C09/C10** reuse the existing fixed loan calculator and two-result transaction: exactly two visible display-only results in requested order, no runtime dependency, no paid calls, no partial one-sided publication and no money `Ref`. The output is a hypothetical comparison under stated terms, not an offer. No criteria are guessed for deciding which is personally preferable.
- **Isolation:** new calculation requires explicit in-process `{writeSharedLoanSchemes:true}` in a separate authenticated synthetic test runtime; it cannot be combined with a parser/other capabilities. Installed default startup, registry, API input, database roles, and the canonical archive runner are unchanged. Authorized current signed readback uses the existing report contract, not new fallback data.

## Where the original cases stop

The unchanged `empty-finance-deep-variants` fixture (digest `716013dffac2ad177760fcf2ae29319a4dbc2b47800bbbe7b4c772107bae6db9`) has two separate cases. On the exact D36 canonical index B073 both openings and their later turns remain unproved: `loan-two-schemes-baseline/1` had `LOCAL_BINDING_UNPROVED` (the phrase does not establish explicit RUB or the period of the nonzero rate); `loan-monthly-graph-baseline/1` had `SIGNED_CLARIFICATION_WITNESS_ABSENT` in that runner (the known rate has no cadence). Both second turns were held as predecessors unavailable. No original text or expected assertion was changed, and the new comparison does not imply either original arithmetic result or a follow-up recommendation.

The isolated functional test submits both exact original openings separately from new authored cases. The original graph opening can ask its existing signed planless cadence question under the explicit test authorization. The unchanged chart request is denied until **an authored reply** states the same nominal annual rate; then the unchanged view copies the current native 60-month schedule without recalculation. This is a separate three-turn diagnostic, not passage of the original two-turn scenario. The authored shared-scheme examples check complete rows and exact minor units, same-ID replay and authenticated reload under real local TCP/PostgreSQL 18, plus foreign/current-scope negatives. No general 10A/10B, formal T8, provider, or deployment is attested.

```sh
# In apps/api, on a dedicated disposable loopback PG18:
node --import tsx --test test/analyzer-recognition-shared-loan-schemes-postgres.test.ts
```
