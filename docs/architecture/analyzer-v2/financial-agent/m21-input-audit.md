# M21 — audit before corrections (M20 a4d472180)
Observed staging: choice-v1 finished, 6/6, 8 calls, 1.972651627 RUB. For payment-and-definition the real model selected the right financial metric twice. First period was {literal:"октябрь 2026",quote:"за октябрь 2026"}, second was "2026-10-01 — 2026-10-31". Both selected the correct complete report clause. The server compared the lexical slice "за октябрь 2026" with the operand, rejecting both. No change to the historical verdict.

Actual boundary: assistantWireBody (canonical recommended JSON shape sent to provider, JSON-object transport) → modelAction → call/inline citation or binding → live schema/step visibility → native validation, ownership and execution. 59 registered calculator variants, 393 top-level occurrences including 59 kind discriminators, 334 non-kind parameters, 162 distinct non-kind keys; nested arrays, tagged unions, per-currency dates and late-bound operands are additional paths.

## Complete calculator input census (field: canonical type)

- **investment_change**: initialRubles:string, changePercent:string, feesRubles:string
- **tax_by_rules**: incomeRubles:string, exemptionRubles:string, rounding:enum, bands:list<object>
- **insurance_case**: premiumRubles:string, insuredLimitRubles:string, deductibleRubles:string, deductibleKind:enum, lossRubles:string
- **savings_schedule**: initialRubles:string, annualRatePercent:string, months:integer, targetRubles:string, additions:list<object>
- **loan_capacity**: monthlyPaymentRubles:string, annualRatePercent:string, months:integer
- **loan_term**: principalRubles:string, annualRatePercent:string, monthlyPaymentRubles:string
- **savings_goal**: targetRubles:string, initialRubles:string, annualRatePercent:string, months:integer
- **goal_term**: targetRubles:string, initialRubles:string, annualRatePercent:string, monthlyAdditionRubles:string
- **refinance**: principalRubles:string, currentRatePercent:string, currentMonths:integer, newRatePercent:string, newMonths:integer, upfrontFeesRubles:string
- **affordability**: priceRubles:string, availableRubles:string, monthlyIncomeRubles:string, monthlyExpensesRubles:string, reserveRubles:string, months:integer
- **reserve**: monthlyExpensesRubles:string, reserveMonths:integer, availableRubles:string
- **percentage**: baseRubles:string, percent:string
- **goal_budget_gap**: targetRubles:string, initialRubles:string, annualRatePercent:string, months:integer, monthlyIncomeRubles:string, monthlyExpensesRubles:string, monthlyOtherCommitmentsRubles:string
- **loan_budget**: principalRubles:string, annualRatePercent:string, months:integer, monthlyIncomeRubles:string, monthlyCashExpensesRubles:string, monthlyInsuranceRubles:string, upfrontFeesRubles:string, payment:enum
- **delivery_savings**: deliveryRubles:string, replacementRubles:string, weeklyCount:integer, weeks:integer
- **transit_savings**: taxiRubles:string, transitRubles:string, residualTaxiRubles:string, months:integer
- **savings_alternatives**: baseRubles:string, percentA:string, percentB:string, percentC:string
- **bonus_goal**: targetRubles:string, initialRubles:string, annualRatePercent:string, months:integer, additions:list<object>
- **income_allocation**: monthlyIncomeRubles:string, monthlyExpensesRubles:string, reserveTargetRubles:string, goalTargetRubles:string
- **fee_tariff**: baseRubles:string, percent:string, fixedFeeRubles:string, actualFeeRubles:string
- **secured_loan**: priceRubles:string, downPaymentRubles:string, annualRatePercent:string, months:integer, upfrontFeesRubles:string, monthlyInsuranceRubles:string
- **card_grace**: statementRubles:string, alreadyPaidRubles:string, graceThrough:string, asOf:string
- **income_stress**: initialRubles:string, monthlyIncomeRubles:string, monthlyExpensesRubles:string, incomeDropPercent:string, months:integer
- **debt_strategies**: monthlyBudgetRubles:string, debts:list<object>
- **cash_schedule**: initialRubles:string, asOf:string, through:string, events:list<object>
- **deposit_net**: principalRubles:string, annualRatePercent:string, months:integer, capitalization:boolean, monthlyAdditionRubles:string, feesRubles:string, taxRubles:string
- **deposit_early_close**: principalRubles:string, annualRatePercent:string, months:integer, capitalization:boolean, elapsedMonths:integer, earlyRatePercent:string, earlyCapitalization:boolean, feesRubles:string
- **savings_rate_change**: principalRubles:string, annualRatePercent:string, newRatePercent:string, daysBefore:integer, daysAfter:integer, yearDays:enum
- **deposit_or_prepay**: principalRubles:string, annualRatePercent:string, months:integer, cashRubles:string, depositRatePercent:string, capitalization:boolean, feesRubles:string, taxRubles:string
- **deposit_bond**: principalRubles:string, months:integer, depositPayoutRubles:string, depositCostsRubles:string, bondPayoutRubles:string, bondCostsRubles:string
- **cash_runway**: initialRubles:string, monthlyExpensesRubles:string
- **rent_increase**: initialRubles:string, monthlyIncomeRubles:string, monthlyExpensesRubles:string, currentRentRubles:string, newRentRubles:string, months:integer
- **reserve_vacation_split**: availableRubles:string, reserveCurrentRubles:string, reserveTargetRubles:string, vacationCurrentRubles:string, vacationTargetRubles:string, months:integer
- **reserve_debt_compare**: availableRubles:string, reserveRubles:string, principalRubles:string, annualRatePercent:string, monthlyPaymentRubles:string, months:integer
- **minimum_down_payment**: priceRubles:string, monthlyPaymentRubles:string, annualRatePercent:string, months:integer, monthlyInsuranceRubles:string, upfrontFeesRubles:string
- **credit_or_save**: priceRubles:string, initialRubles:string, annualRatePercent:string, savingsRatePercent:string, months:integer, monthlyInsuranceRubles:string, upfrontFeesRubles:string
- **credit_holiday**: principalRubles:string, annualRatePercent:string, months:integer, holidayMonths:integer, newMonths:integer, interestTreatment:enum, feesRubles:string
- **payoff_deadline**: principalRubles:string, annualRatePercent:string, monthlyPaymentRubles:string, asOf:string, through:string
- **card_loan_compare**: availableRubles:string, cardBalanceRubles:string, cardRatePercent:string, cardPaymentRubles:string, loanBalanceRubles:string, loanRatePercent:string, loanPaymentRubles:string, months:integer
- **missed_payment_budget**: monthlyPaymentRubles:string, monthlyIncomeRubles:string, monthlyExpensesRubles:string, penaltyBaseRubles:string, penaltyRatePercent:string, daysLate:integer, yearDays:enum, feesRubles:string, additionalInterestRubles:string
- **daily_allowance**: availableRubles:string, commitmentsRubles:string, reserveRubles:string, asOf:string, through:string, availabilityBasis:enum
- **loan**: principalRubles:string, annualRatePercent:string, months:integer, payment:enum, prepayments:list<object>, rateChanges:list<object>
- **deposit**: principalRubles:string, annualRatePercent:string, months:integer, capitalization:boolean, monthlyAdditionRubles:string
- **real_return**: netReturnPercent:string, inflationPercent:string
- **bond_cashflow**: quantity:integer, nominalRubles:string, purchaseDate:string, exitDate:string, purchasePricePercent:string, purchaseAccruedRubles:string, exitKind:enum, exitPricePercent:string, exitAccruedRubles:string, entryFeesRubles:string, exitFeesRubles:string, coupons:list<object>, redemptions:list<object>, couponTaxPercent:string/null, capitalTaxPercent:string/null, depositComparison:object, couponSchedule:object
- **portfolio_cashflow**: initialRubles:string, changePercent:string, feesRubles:string, months:integer, monthlyAdditionRubles:string, annualFeePercent:string, cashflow:object
- **ru_deposit_tax**: taxYear:integer, residency:enum, eligibleInterestRubles:string, eligibleCarryoverRubles:string, otherAggregateBaseRubles:string, appliedDeductionRubles:string
- **ru_securities_tax**: taxYear:integer, residency:enum, securitiesTaxBase:object/object, otherAggregateBaseRubles:string, withheldRubles:string
- **bond_risk**: quantity:integer, nominalRubles:string, referencePricePercent:string, priceDropPercent:string, recoveryPercent:string, quoteSnapshot:object, rating:object
- **cashflow_calendar**: initialRubles:string, asOf:string, through:string, reserveRubles:string, planCoverage:enum, entries:list<object>, registrySelection:object, manualEntries:list<object>, scheduleAnchors:list<object>, amendments:list<object>
- **deposit_contract_monthly**: principalRubles:string, closePolicy:enum, closeRatePercent:string, paidInterestRubles:string, feesRubles:string, taxRubles:string, months:integer, elapsedMonths:integer, capitalizationType:enum, closeCapitalization:enum, rateSchedule:list<object>, contributionSchedule:list<object>
- **deposit_contract_daily**: principalRubles:string, closePolicy:enum, closeRatePercent:string, paidInterestRubles:string, feesRubles:string, taxRubles:string, openingDate:string, maturityDate:string, closingDate:string, dayBasis:enum, accrualRounding:enum, capitalizationType:enum, closeCapitalization:enum, rateSchedule:list<object>, contributionSchedule:list<object>, withdrawalSchedule:list<object>
- **salary_allocation**: monthlyIncomeRubles:string, monthlyExpensesRubles:string, reserveTargetRubles:string, goalTargetRubles:string, leisureRubles:string
- **custom_formula_money**: formulaName:string, formulaOperation:enum, operandARubles:string, operandBRubles:string
- **custom_formula_count**: formulaName:string, formulaOperation:enum, operandACount:integer, operandBCount:integer
- **fee_tariff_bounded**: baseRubles:string, percent:string, fixedFeeRubles:string, minimumFeeRubles:string, maximumFeeRubles:string/enum, actualFeeRubles:string
- **custom_formula_duration**: formulaName:string, initialRubles:string, monthlyExpensesRubles:string
- **priority_allocation**: monthlyIncomeRubles:string, monthlyExpensesRubles:string, allocationTargets:list<object>
- **financial_expression**: formulaName:string, formulaExpression:string, formulaVariables:list<object>, formulaOutput:enum

## Tool parameter decisions (all 24)
|Tool|Representation which may vary|Invariant|
|---|---|---|
|calculator.describe, catalog.describe|Registered calculator discriminator spelling where safe|Only published tool/family; no authority via name|
|calculator.run|Currency/percent decimals, duration, date, bool, declared enums, nested lists/maps, nullable fields, value-with-quote or typed binding|Exact amount and dimension, canonical domain and role; formula operators, formula variables, evidence and refs not prose|
|ledger.query, ledger.details|Registered metric, grouping, presentation axis|Opaque current-turn scope; never infer bank/category by similarity, widen metric or silently drop bounds|
|ledger.select|Typed interval vs quoted literal, entire independently bound clause, non-material typography|Same user-issued dates/metric/intersection; selectors and thresholds from source; not a second parse of the user's purpose|
|analytics.cashflow, analytics.planbasis|Finite calendar window or issued dated interval; exact opt-in quote|Only issued grant; dates do not become access|
|analytics.read|Budget date and registered view|Names are issued user-defined identities, no fuzzy auto-selection|
|obligations.window, obligations.read|Date/day window, summary or detail, no args for register|Future bounds and actual scheduled entries; not a ledger balance|
|history.list, history.inputs, history.disclosed, history.revise, history.read|Page/part integer, typed edit value and unit from the selected scenario|Opaque ID, exact source quote/ownership/epoch/deletion; never normalize display captions into IDs|
|scenario.assume|Value/unit implied by registered hypothetical field|Never becomes a verified personal asset|
|scenario.compare, scenario.compose, scenario.portion|Registered arithmetic relation and compatible scalar fields|Each operand ref is exact, ordered numerator/denominator; cannot turn sum into difference|
|sources.reference, sources.search, sources.read|Published request parameters and civil date|No free URL, outbound query, fabricated reference or sensitive string; only signed IDs/candidates|
|proposal.prepare|Empty input|Existing approved preview only; no implicit write or payment|

### Observed defects and counterexamples
1. Raw equality in ledger.select fails true equivalents. Named-filter branch also loses a non-verbatim date spelling before verifying filter completeness. Need resolve the *same single period in the original authorized clause*, then reuse its exact source span for checks.
2. Generic scalar values reach an exact JSON schema (e.g. numeric 1200 vs financial decimal "1200", "2 года" vs 24 months, date "01.10.2026" vs civil 2026-10-01). Nested schedule values go through different decimal patterns. Enum checking sometimes precedes canonicalization. Scenario values, count/pagination and calendar filters are not just calculator inputs.
3. Input references and evidence are not interchangeable with interpreted values. Old comparison of step-local fact/source/selection identifiers is intentional; so are strict unknown fields, missing units, explicit null vs absence, permission, integer range, list bounds and exact byte digests. No global coercion of JSON arrays or strings to arbitrary objects.
4. All accepted alternate forms require a unique canonical result; financial scale and sign cannot be guessed. Unsupported forms or ambiguous dates/currency/ratios must be rejected with field-local guidance; a shared helper is not proof every live provider utterance works.
