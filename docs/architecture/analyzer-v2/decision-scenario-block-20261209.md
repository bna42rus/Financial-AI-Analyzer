# Decision scenario block

Nine closed server-side calculators, 36 synthetic HTTP acceptance cases with independent expected inputs, metrics and schedules. No payment, balance, category or budget mutations. No external market or AI request.

| Task | Explicit conditional model |
|---|---|
| A09-05 | Reserve-first allocation from additional funds, then vacation; gap and monthly contribution |
| A09-06 | Reserve-first vs debt-first, fixed payment, same horizon and separately funded instalments |
| A11-02 | Minimal down payment under annuity cap including insurance and final adjusted payment; upfront fees separate |
| A11-08 | Same price and horizon, buy now vs save then, explicit rates and costs |
| A11-09 | Three explicitly supplied holiday interest regimes and new annuity term |
| A12-05 | Inverse fixed-payment solver, monthly calendar dates, prove one-kopeck minimality |
| A13-04 | Two fixed-rate debts, explicit minimums, compare priority with same extra funds |
| A13-09 | Two-month delayed payment, explicit penalty base/rate/day count, known fees and interest |
| N64 | Explicit cash or remaining-budget basis, obligations/reserve, floor daily cap, zero days |

Scope: explicit labelled conditions, no assumption of verified bank terms or live balances. Holiday and overdue models are conditional only, not bank quotations. No inference of unknown costs or grace period, no arbitrary natural language certification. Independent holdout and real-model acceptance remain separate.
