# Приёмка Анализатора — сверка 2 декабря 2026

Сверка охватывает все 240 задач и 12 диалогов из [каталога](../../product/analyzer-capabilities-20261117.md). Идентификаторы и критерии сверены с [матрицей](coverage.json).

## Что проверено

- Локальный HTTP с синтетическим PostgreSQL — 36 тестов прошли. Дополнительно через тот же маршрут проверены точное количество покупок, средний чек, разница доходов и расходов, исключённые расходы и группировка по магазинам.
- Синтетический стресс — 2 153 локальных варианта прошли без вызовов модели. Дополнительно прошли 28 тестов каталога, сквозной сборки ответа и стресс-проверок, включая подставленные ответы модели для известных сценариев. Модельный набор отдельно завершён на Staging с итогом 197/197 согласно журналу владельца. Он включает сохранённые ответы и локальные шаги.
- Регрессия учётной записи Staging — 29 успешных сценариев и затем все 12 оставшихся после исправлений. Второй прогон стоил 0 ₽. Эти 41 сценарий фиксируются отдельно, поскольку их идентификаторы не совпадают с задачами каталога.
- Новый независимый набор и проверка полного каталога на живой модели относятся к следующему этапу.

В таблице есть прямое свидетельство хотя бы одного уровня для **129/240** задач. Для 89 задач есть локальный HTTP, для 52 — синтетические сценарии с явной ссылкой на ID, для 42 — связанный сценарий завершённого Staging stress. Уровни пересекаются. У 111 задач нет прямого результата по ID, из них 83 приоритета P0.

Покрытие означает, что есть проверка указанного сценария. Полная приёмка по критериям каталога, включая свежую формулировку, контекст, форму ответа и отрицательные случаи, фиксируется отдельно.

## Очередь P0

Первые блоки для сверки и пополнения эталонов — основные итоги и деньги (A01), календарь (A02), группировки (A03), счета и контрагенты (A04). В таблице ниже отсутствие результата обозначено прочерком в первых трёх столбцах свидетельств.

| Блок | Задачи P0 без результата по ID |
| --- | --- |
| A01 | `A01-08`, `A01-10` |
| A02 | `A02-02`, `A02-03`, `A02-04`, `A02-05`, `A02-07`, `A02-10` |
| A03 | `A03-04`, `A03-06`, `A03-07`, `A03-08`, `A03-10` |
| A04 | `A04-03`, `A04-04`, `A04-05`, `A04-06`, `A04-07`, `A04-08`, `A04-09`, `A04-10` |
| A05 | `A05-02`, `A05-03`, `A05-04`, `A05-05`, `A05-07`, `A05-08`, `A05-09`, `A05-10` |
| A06 | `A06-01`, `A06-02`, `A06-04`, `A06-05`, `A06-06`, `A06-07`, `A06-08`, `A06-09`, `A06-10` |
| A07 | `A07-02`, `A07-03`, `A07-04`, `A07-07`, `A07-08`, `A07-09`, `A07-10` |
| A08 | `A08-01`, `A08-03`, `A08-04`, `A08-06`, `A08-08` |
| A10 | `A10-03`, `A10-04`, `A10-05`, `A10-06`, `A10-07` |
| A12 | `A12-05`, `A12-06`, `A12-08`, `A12-09`, `A12-10` |
| A14 | `A14-04`, `A14-06`, `A14-10` |
| A17 | `A17-01`, `A17-04`, `A17-05`, `A17-06`, `A17-07`, `A17-08` |
| A18 | `A18-02`, `A18-05`, `A18-06`, `A18-07`, `A18-08`, `A18-09`, `A18-10` |
| A19 | `A19-01`, `A19-02`, `A19-03`, `A19-05`, `A19-07`, `A19-08`, `A19-10` |
| A20 | — |
| A21 | — |
| A22 | — |

## Свидетельства по 240 задачам

| ID | Локальный HTTP | Синтетический контур | Staging stress |
| --- | --- | --- | --- |
| A01-01 | `simple expense reports, follow-ups and two-month comparisons stay local on fresh data` | — | `model-mixed-weather`, `model-ordinary-0-1`, `model-ordinary-1-1`, `model-ordinary-2-1`, `model-ordinary-3-1`, `model-ordinary-4-1`, `model-ordinary-5-1` |
| A01-02 | — | — | `model-ordinary-0-4`, `model-ordinary-1-4`, `model-ordinary-2-4`, `model-ordinary-3-4`, `model-ordinary-4-4`, `model-ordinary-5-4` |
| A01-03 | `financial flow reports use a consistent data snapshot and retain whole-result dependencies without AI` | — | `model-ordinary-0-5`, `model-ordinary-1-5`, `model-ordinary-2-5`, `model-ordinary-3-5`, `model-ordinary-4-5`, `model-ordinary-5-5` |
| A01-04 | `financial flow reports use a consistent data snapshot and retain whole-result dependencies without AI` | `delivery-flow` | `model-gross-and-refunds` |
| A01-05 | `financial flow reports use a consistent data snapshot and retain whole-result dependencies without AI` | `delivery-purchase-count` | — |
| A01-06 | `financial flow reports use a consistent data snapshot and retain whole-result dependencies without AI` | `delivery-median` | — |
| A01-07 | `financial flow reports use a consistent data snapshot and retain whole-result dependencies without AI` | `delivery-extremes` | — |
| A01-08 | — | — | — |
| A01-09 | `financial flow reports use a consistent data snapshot and retain whole-result dependencies without AI` | — | — |
| A01-10 | — | — | — |
| A02-01 | `financial flow reports use a consistent data snapshot and retain whole-result dependencies without AI` | — | — |
| A02-02 | — | — | — |
| A02-03 | — | — | — |
| A02-04 | — | — | — |
| A02-05 | — | — | — |
| A02-06 | — | — | `model-three-days`, `model-dialog-D09-3` |
| A02-07 | — | — | — |
| A02-08 | `financial flow reports use a consistent data snapshot and retain whole-result dependencies without AI` | `delivery-calendar`, `bulk-weekday-october` | — |
| A02-09 | — | `delivery-clock` | — |
| A02-10 | — | — | — |
| A03-01 | `financial flow reports use a consistent data snapshot and retain whole-result dependencies without AI` | — | — |
| A03-02 | — | — | `model-only-transport`, `model-dialog-D06-3`, `model-mixed-creative`, `model-ordinary-0-2`, `model-ordinary-0-3`, `model-ordinary-1-2`, `model-ordinary-1-3`, `model-ordinary-2-2`, `model-ordinary-2-3`, `model-ordinary-3-2`, `model-ordinary-3-3`, `model-ordinary-4-2`, `model-ordinary-4-3`, `model-ordinary-5-2`, `model-ordinary-5-3` |
| A03-03 | — | — | `model-dialog-D07-3` |
| A03-04 | — | — | — |
| A03-05 | `financial flow reports use a consistent data snapshot and retain whole-result dependencies without AI` | — | — |
| A03-06 | — | — | — |
| A03-07 | — | — | — |
| A03-08 | — | — | — |
| A03-09 | — | `delivery-unclassified` | — |
| A03-10 | — | — | — |
| A04-01 | — | `delivery-bank` | `model-single-bank` |
| A04-02 | — | `delivery-bank-exclude` | — |
| A04-03 | — | — | — |
| A04-04 | — | — | — |
| A04-05 | — | — | — |
| A04-06 | — | — | — |
| A04-07 | — | — | — |
| A04-08 | — | — | — |
| A04-09 | — | — | — |
| A04-10 | — | — | — |
| A05-01 | `simple expense reports, follow-ups and two-month comparisons stay local on fresh data` | `catalogue-compare-months`, `delivery-period-compare` | `model-change-across-months`, `model-dialog-D09-2` |
| A05-02 | — | — | — |
| A05-03 | — | — | — |
| A05-04 | — | — | — |
| A05-05 | — | — | — |
| A05-06 | — | `catalogue-aligned-months` | — |
| A05-07 | — | — | — |
| A05-08 | — | — | — |
| A05-09 | — | — | — |
| A05-10 | — | — | — |
| A06-01 | — | — | — |
| A06-02 | — | — | — |
| A06-03 | — | `catalogue-proof`, `delivery-proof` | `model-proof-only` |
| A06-04 | — | — | — |
| A06-05 | — | — | — |
| A06-06 | — | — | — |
| A06-07 | — | — | — |
| A06-08 | — | — | — |
| A06-09 | — | — | — |
| A06-10 | — | — | — |
| A07-01 | `local savings uses real expense categories, preserves linked operations and never calls the model` | `catalogue-cut-taxi`, `delivery-budget-source` | `model-quarter-cut`, `model-dialog-D01-2` |
| A07-02 | — | — | — |
| A07-03 | — | — | — |
| A07-04 | — | — | — |
| A07-05 | `local savings uses real expense categories, preserves linked operations and never calls the model` | — | — |
| A07-06 | `local savings uses real expense categories, preserves linked operations and never calls the model` | — | — |
| A07-07 | — | — | — |
| A07-08 | — | — | — |
| A07-09 | — | — | — |
| A07-10 | — | — | — |
| A08-01 | — | — | — |
| A08-02 | `saved budgets use their own scope, forecast exact cents and replay without new provider work` | `delivery-budget-actual` | — |
| A08-03 | — | — | — |
| A08-04 | — | — | — |
| A08-05 | `new chat prepares categories, counterparties, rules and budgets through the ordinary confirmation path` | `delivery-budget-proposal` | `model-dialog-D01-3` |
| A08-06 | — | — | — |
| A08-07 | `saved budgets use their own scope, forecast exact cents and replay without new provider work` | `catalogue-budget-pace`, `delivery-budget-forecast` | `model-budget-view` |
| A08-08 | — | — | — |
| A08-09 | `saved budgets use their own scope, forecast exact cents and replay without new provider work` | `delivery-budget-weekly` | — |
| A08-10 | — | `catalogue-budget-fact` | — |
| A09-01 | — | — | — |
| A09-02 | — | `catalogue-goal-contribution` | `model-goal-contribution`, `model-dialog-D10-2` |
| A09-03 | — | — | `model-dialog-D10-3` |
| A09-04 | — | `delivery-reserve` | `model-amount-retirement-0`, `model-amount-retirement-1`, `model-amount-retirement-2`, `model-amount-retirement-3`, `model-amount-retirement-4`, `model-amount-retirement-5`, `model-amount-retirement-6`, `model-amount-retirement-7` |
| A09-05 | — | — | — |
| A09-06 | — | — | — |
| A09-07 | — | — | — |
| A09-08 | — | — | — |
| A09-09 | — | — | — |
| A09-10 | — | — | — |
| A10-01 | — | `delivery-credit-zero` | `model-dialog-D03-3`, `model-dialog-D12-3`, `model-amount-loan-0`, `model-amount-loan-1`, `model-amount-loan-2`, `model-amount-loan-3`, `model-amount-loan-4`, `model-amount-loan-5`, `model-amount-loan-6`, `model-amount-loan-7` |
| A10-02 | — | — | `model-two-loan-schedules` |
| A10-03 | — | — | — |
| A10-04 | — | — | — |
| A10-05 | — | — | — |
| A10-06 | — | — | — |
| A10-07 | — | — | — |
| A10-08 | — | `catalogue-installment` | — |
| A10-09 | — | `catalogue-bank-schedule` | — |
| A10-10 | — | `catalogue-rate-base`, `catalogue-rate-followup` | — |
| A11-01 | — | `catalogue-car-terms`, `delivery-mortgage` | `model-mortgage-fees` |
| A11-02 | — | — | — |
| A11-03 | — | — | — |
| A11-04 | — | — | — |
| A11-05 | — | — | — |
| A11-06 | — | `catalogue-car-no-insurance`, `catalogue-insurance-base`, `catalogue-insurance-zero`, `catalogue-insurance-compare` | — |
| A11-07 | — | `catalogue-car-higher-down` | — |
| A11-08 | — | — | — |
| A11-09 | — | — | — |
| A11-10 | — | — | — |
| A12-01 | — | — | `model-dialog-D02-3`, `model-dialog-D02-4` |
| A12-02 | — | `catalogue-prepay-base`, `catalogue-prepay-once` | — |
| A12-03 | — | `catalogue-recurring-base`, `catalogue-recurring-prepay` | — |
| A12-04 | — | `catalogue-prepay-term` | `model-extra-payment`, `model-dialog-D02-2` |
| A12-05 | — | — | — |
| A12-06 | — | — | — |
| A12-07 | — | `delivery-debt-methods` | — |
| A12-08 | — | — | — |
| A12-09 | — | — | — |
| A12-10 | — | — | — |
| A13-01 | — | `catalogue-card-statement`, `delivery-card` | `model-statement-grace` |
| A13-02 | — | `catalogue-card-deadline` | — |
| A13-03 | — | `catalogue-card-fixed-minimum` | — |
| A13-04 | — | — | — |
| A13-05 | — | `catalogue-card-classification` | — |
| A13-06 | — | — | — |
| A13-07 | — | `catalogue-personal-debt` | — |
| A13-08 | — | — | — |
| A13-09 | — | — | — |
| A13-10 | — | — | — |
| A14-01 | — | — | `model-amount-deposit-0`, `model-amount-deposit-1`, `model-amount-deposit-2`, `model-amount-deposit-3`, `model-amount-deposit-4`, `model-amount-deposit-5`, `model-amount-deposit-6`, `model-amount-deposit-7` |
| A14-02 | — | `delivery-deposit-terms` | — |
| A14-03 | — | — | `model-deposit-with-topup` |
| A14-04 | — | — | — |
| A14-05 | `A14-05-net-deposit` | `bulk-deposit-net` | — |
| A14-06 | — | — | — |
| A14-07 | `A14-07-deposit-or-prepay` | — | — |
| A14-08 | `A14-08-variable-rate` | — | — |
| A14-09 | `A14-09-early-deposit-close` | — | — |
| A14-10 | — | — | — |
| A15-01 | — | — | — |
| A15-02 | — | `delivery-stress` | — |
| A15-03 | `A15-03-runway` | `bulk-runway` | — |
| A15-04 | `A15-04-rent-raise` | — | — |
| A15-05 | — | — | — |
| A15-06 | `A15-06-cash-plan` | — | — |
| A15-07 | — | `delivery-cash-calendar` | `model-cash-calendar` |
| A15-08 | — | — | — |
| A15-09 | `A15-09-cancel-scenario-expense` | — | — |
| A15-10 | — | — | — |
| A16-01 | `local savings uses real expense categories, preserves linked operations and never calls the model` | `delivery-recurring` | `model-identify-subscriptions` |
| A16-02 | — | — | — |
| A16-03 | `A16-03-recurring-increase` | — | — |
| A16-04 | `A16-04-close-charges` | — | — |
| A16-05 | — | — | — |
| A16-06 | `A16-06-next-date` | — | — |
| A16-07 | — | — | — |
| A16-08 | `A16-08-utility-labels` | — | — |
| A16-09 | — | — | — |
| A16-10 | — | — | — |
| A17-01 | — | — | — |
| A17-02 | `scoped chat proposals require review and explicit preview, commit and undo` | `delivery-categorize` | `model-dialog-D08-2` |
| A17-03 | — | — | `model-dialog-D11-2` |
| A17-04 | — | — | — |
| A17-05 | — | — | — |
| A17-06 | — | — | — |
| A17-07 | — | — | — |
| A17-08 | — | — | — |
| A17-09 | `scoped chat proposals require review and explicit preview, commit and undo`, `A17-09-preview-without-saving` | — | — |
| A17-10 | `scoped chat proposals require review and explicit preview, commit and undo`, `A17-10-undo-with-no-change` | — | — |
| A18-01 | `new chat prepares categories, counterparties, rules and budgets through the ordinary confirmation path`, `A18-01-prepare-category` | — | — |
| A18-02 | — | — | — |
| A18-03 | — | — | `model-rename-category`, `model-dialog-D06-2` |
| A18-04 | `A18-04-category-overlap` | `delivery-rename` | — |
| A18-05 | — | — | — |
| A18-06 | — | — | — |
| A18-07 | — | — | — |
| A18-08 | — | — | — |
| A18-09 | — | — | — |
| A18-10 | — | — | — |
| A19-01 | — | — | — |
| A19-02 | — | — | — |
| A19-03 | — | — | — |
| A19-04 | `new chat prepares categories, counterparties, rules and budgets through the ordinary confirmation path` | — | `model-future-rule`, `model-dialog-D04-2` |
| A19-05 | — | — | — |
| A19-06 | `A19-06-rule-without-selection` | — | — |
| A19-07 | — | — | — |
| A19-08 | — | — | — |
| A19-09 | — | `delivery-rule-toggle` | `model-dialog-D04-3` |
| A19-10 | — | — | — |
| A20-01 | `new chat prepares categories, counterparties, rules and budgets through the ordinary confirmation path`, `A20-01-create` | `delivery-party` | `model-party-draft` |
| A20-02 | `A20-02-link-needs-selection` | — | `model-dialog-D05-2` |
| A20-03 | `A20-03-remember-needs-selection` | — | — |
| A20-04 | `A20-04-rename-needs-existing-party` | — | — |
| A20-05 | `A20-05-identity-evidence` | — | — |
| A20-06 | `A20-06-merge-needs-existing-parties` | — | — |
| A20-07 | `A20-07-split-guidance` | — | — |
| A20-08 | `A20-08-owned-account-required` | — | — |
| A20-09 | `A20-09-unknown-account` | — | — |
| A20-10 | `A20-10-no-name-only-match` | — | — |
| A21-01 | `A21-01-annuity` | — | — |
| A21-02 | `A21-02-prepayment` | — | — |
| A21-03 | `A21-03-cashflow` | — | — |
| A21-04 | `A21-04-simple-result` | — | `model-dialog-D12-2` |
| A21-05 | `A21-05-formula` | `delivery-explain` | — |
| A21-06 | `A21-06-capitalization` | — | — |
| A21-07 | `A21-07-refund` | — | — |
| A21-08 | `A21-08-transfer` | — | — |
| A21-09 | `A21-09-personal-rule` | — | — |
| A21-10 | `A21-10-plan` | — | — |
| A22-01 | `A22-01-merchants` | — | `model-dialog-interruption-0-3`, `model-dialog-interruption-1-3`, `model-dialog-interruption-2-3`, `model-dialog-interruption-3-3`, `model-dialog-interruption-4-3`, `model-dialog-interruption-5-3`, `model-dialog-interruption-6-3`, `model-dialog-interruption-7-3`, `model-dialog-interruption-8-3`, `model-dialog-interruption-9-3`, `model-dialog-interruption-10-3`, `model-dialog-interruption-11-3`, `model-dialog-interruption-12-3`, `model-dialog-interruption-13-3`, `model-dialog-interruption-14-3`, `model-dialog-interruption-15-3` |
| A22-02 | `A22-02-exclude` | — | — |
| A22-03 | `A22-03-previous-year` | — | — |
| A22-04 | `A22-04-duplicate-category` | — | `model-dialog-D07-2` |
| A22-05 | `A22-05-missing-rate` | — | `model-dialog-D03-2` |
| A22-06 | `A22-06-compare-saved` | — | — |
| A22-07 | `A22-07-short` | — | — |
| A22-08 | `A22-08-plan-only` | — | — |
| A22-09 | `A22-09-why-rate` | — | — |
| A22-10 | `A22-10-new-question` | `delivery-dialog-reset` | `model-dialog-D12-4` |
| A23-01 | `A23-01-goal-checklist` | — | — |
| A23-02 | `A23-02-deposit-versus-bond` | `bulk-fees` | — |
| A23-03 | `A23-03-horizon` | — | — |
| A23-04 | `A23-04-fees` | — | `model-amount-investment-0`, `model-amount-investment-1`, `model-amount-investment-2`, `model-amount-investment-3`, `model-amount-investment-4`, `model-amount-investment-5`, `model-amount-investment-6`, `model-amount-investment-7` |
| A23-05 | `A23-05-up-and-down` | `delivery-invest-compare` | `model-changes-to-value` |
| A23-06 | `A23-06-diversification` | — | — |
| A23-07 | `A23-07-high-return-risk` | — | — |
| A23-08 | `A23-08-liquidity` | — | — |
| A23-09 | `A23-09-real-comparison` | — | — |
| A23-10 | `A23-10-no-guarantee` | — | — |
| A24-01 | `A24-01-tax-inputs` | — | — |
| A24-02 | `A24-02-given-tax` | — | `model-different-tax-brackets` |
| A24-03 | `A24-03-deductions-scope` | — | — |
| A24-04 | `A24-04-insurance-compare` | — | — |
| A24-05 | `A24-05-loan-insurance` | — | — |
| A24-06 | `A24-06-cbr` | `delivery-source` | `model-source-rate` |
| A24-07 | `A24-07-contract-rate` | — | — |
| A24-08 | `A24-08-fees` | — | — |
| A24-09 | `A24-09-source-date` | `delivery-source-date` | — |
| A24-10 | `A24-10-new-tax-input` | — | — |

## Диалоги

Для каждого D01–D12 существуют связанные цепочки в завершённом Staging stress. Канонические диалоги из каталога и их свежие варианты предстоит принять целиком.

| ID | Сценарии в Staging stress |
| --- | --- |
| D01 | `local-dialog-D01-seed`, `model-dialog-D01-2`, `model-dialog-D01-3` |
| D02 | `local-dialog-D02-seed`, `model-dialog-D02-2`, `model-dialog-D02-3`, `model-dialog-D02-4` |
| D03 | `local-dialog-D03-seed`, `model-dialog-D03-2`, `model-dialog-D03-3` |
| D04 | `local-dialog-D04-seed`, `model-dialog-D04-2`, `model-dialog-D04-3` |
| D05 | `local-dialog-D05-seed`, `model-dialog-D05-2` |
| D06 | `local-dialog-D06-seed`, `model-dialog-D06-2`, `model-dialog-D06-3` |
| D07 | `local-dialog-D07-seed`, `model-dialog-D07-2`, `model-dialog-D07-3` |
| D08 | `local-dialog-D08-seed`, `model-dialog-D08-2` |
| D09 | `local-dialog-D09-seed`, `model-dialog-D09-2`, `model-dialog-D09-3` |
| D10 | `local-dialog-D10-seed`, `model-dialog-D10-2`, `model-dialog-D10-3` |
| D11 | `local-dialog-D11-seed`, `model-dialog-D11-2` |
| D12 | `local-dialog-D12-seed`, `model-dialog-D12-2`, `model-dialog-D12-3`, `model-dialog-D12-4` |

## Источники проверок

- [Сквозные HTTP-тесты](../../../apps/api/test/analyzer-next-http.test.ts)
- [Манифест стресс-сценариев](../../../apps/api/src/analyzer-next-stress-cases.ts)
- [Подготовленные сценарии A05–A13](../../../apps/api/src/analyzer-next-catalogue-pilot.ts)
- [Сценарии регрессии Staging](../../../scripts/analyzer-live-novel-cases.ts)
