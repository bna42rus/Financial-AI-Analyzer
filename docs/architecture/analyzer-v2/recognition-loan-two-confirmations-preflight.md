# Loan currency and rate period confirmation

The source verifier distinguishes a written magnitude with unknown currency from a written percentage with unknown cadence for one fixed hypothetical loan. Both differ from an absent value. It preserves the exact source spans, the independently exact duration, and either the registered scheme enumeration or both explicitly requested schemes in their original order. It reads no account, offer, tariff or contractual fee. The verifier alone grants no execution or publication authority.

An authored answer must consist of exactly two registered assignments, e.g. «Сумма кредита: 9 500 ₽; ставка кредита: 12,5% годовых». It has to supply the same exact magnitude and rate, independently prove explicit RUB and nominal annual cadence, and cannot change the prior duration, axes or schemes. Month-only rates, a different principal/rate, extra actions, a single field, a retired/copied source or a different issue scope fail closed. Field order is free; the scheme order remains the one specified in the first turn. This test shape is deliberately not a checkpoint and cannot authenticate one.

## Existing signed protocol remains distinct

The existing `cashneuro-recognition-fixed-product-gap/1` authenticates a draft with missing required scalar slots and the canonical annuity-first enumeration. The closed `cashneuro-recognition-loan-two-confirmations/1` envelope binds both written occurrences, their spans and missing dimensions, duration and scheme order to a signed active parent. The explicit isolated HTTP test profile and the existing deterministic local API grant the same capability. The store verifies both source messages before claiming the request and again inside the final publication transaction. C09 uses the shared native compiler and calculator to produce two full schedules in the requested order. Exact receipt replay and history reauthorize the signed ancestor. The normal server boot has no capability to issue or read this protocol. The outputs confer no financial `Ref` or payment authority.

The isolated TCP/PostgreSQL test starts with the unchanged B073 `loan-two-schemes-baseline/1` and verifies the clarification without a Plan. A new authored reply confirms one million RUB and 20% nominal annual, yielding two 60-month schedules. A separate reversed comparison verifies both schedules in the written order. The test rejects a missing field, a monthly rate, a changed figure, extra terms, a foreign session and a second consumption. It verifies exact replay and reload, withholding after deletion of the opening, and zero financial or model effects. The previous term-only protocol also runs over TCP and still yields two 48-month schedules for 18 500 RUB at 10% nominal annual. The frozen original still expects immediate arithmetic, so this diagnostic leaves its 10A judgment and T8/10B status open.

```sh
# In apps/api; the second test needs a fresh dedicated loopback PostgreSQL 18.
node --import tsx --test test/analyzer-recognition-loan-two-confirmations-preflight.test.ts
node --import tsx --test test/analyzer-recognition-loan-terms-postgres.test.ts
```
