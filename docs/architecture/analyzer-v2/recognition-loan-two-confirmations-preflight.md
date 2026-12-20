# Currency and rate period: source-only loan preflight

This versioned preflight is **not mounted in any HTTP/runtime profile**. It distinguishes “known written magnitude, unknown currency” from “known written percent, unknown cadence” for one fixed hypothetical loan. Both are different from an absent value. It preserves the exact source spans, the independently exact duration, and either the existing unnamed-scheme enumeration policy or both explicitly requested schemes in their original order. It reads no account, offer, tariff or contractual fee. It produces no Plan, financial `Ref`, saved question, calculation or recommendation.

An authored answer must consist of exactly two registered assignments, e.g. «Сумма кредита: 9 500 ₽; ставка кредита: 12,5% годовых». It has to supply the same exact magnitude and rate, independently prove explicit RUB and nominal annual cadence, and cannot change the prior duration, axes or schemes. Month-only rates, a different principal/rate, extra actions, a single field, a retired/copied source or a different issue scope fail closed. Field order is free; the scheme order remains the one specified in the first turn. This test shape is deliberately not a checkpoint and cannot authenticate one.

## Existing signed protocol remains distinct

The existing `cashneuro-recognition-fixed-product-gap/1` authenticates a draft with missing required scalar slots and the canonical annuity-first enumeration. It cannot certify two already-spoken but dimensionally unqualified scalar occurrences or a different order of two explicitly sourced schemes merely by omitting those terms. Its stored shape, reader, engine, C09, C10 and startup are unchanged. Mounting a continuation for the new preflight requires approval of a *new* closed persisted subtype: the active parent must bind both scalar occurrences and their spans, their two distinct missing dimensions, duration, and scheme order, in the same erasure/data/access/global/session scope. The reader must reissue evidence from the source before claim and again under final C10 checks; C09 must verify exactly two independent complete outputs in the given order; exact replay/reload must reauthorize the signed ancestor. No one-sided result, inference from visible text, money `Ref`, real model or payment action belongs to this subtype.

In the isolated real TCP/PostgreSQL test, the unchanged B073 `loan-two-schemes-baseline/1` remains unproved in the existing authorized writer; the historical immediate arithmetic expectation is not revised. A **separate authored** term-only opening «Кредит на 4 года» uses the old signed two-field protocol: it has no original amount/rate to preserve. One field, an incompatible unit, a changed unlabeled prior term or a foreign session cannot finish it. Explicit 18 500 ₽ and 10% annual yield two 48-month schedules in the old canonical order; exact replay/reload succeeds and withdrawal of the signed question makes the old answer unavailable. This is not a continuation of the frozen original, nor formal 10A/T8 or 10B.

```sh
# In apps/api; the second test needs a fresh dedicated loopback PostgreSQL 18.
node --import tsx --test test/analyzer-recognition-loan-two-confirmations-preflight.test.ts
node --import tsx --test test/analyzer-recognition-loan-terms-postgres.test.ts
```
