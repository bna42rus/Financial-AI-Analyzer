# CashNeuro — единый реестр финансовых инструментов

Редакция 1.0, 03.12.2026. **Целевой контракт и инвентаризация, не новый исполняемый код.**
Базовый SHA исходников: [4936ef68](https://github.com/bna42rus/Financial-AI-Analyzer/tree/4936ef68da5e0676ce14000fc55c385848bb510b) (PR #57). Реальный установленный Staging не проверен. Документ входит в PR #58 и дополняет [целевую архитектуру](target-architecture-20261203.md) и [аудит](current-state-audit-20261203.md). Действующие PDF, baseline, финансовые политики, права, приватность, подтверждение изменений и лимиты сохраняются. Никакого изменения финансовой методики только ради удобства реализации. Следующий этап — сверка общей финансовой методологии с исходными требованиями и finance-core.

## 1. Принцип и структура

Не создавать отдельный обработчик каждого вопроса. Намерение пользователя переводится в комбинацию типизированных операций, а сервер разрешает данные, проверяет возможности и исполняет точный план. Слой понимания (local/weak/strong) не считает деньги, не получает SQL, не назначает права и не определяет неизвестные параметры. Один реестр для всех маршрутов и UI; из канонического реестра генерировать проекции для моделей, документацию и проверки совместимости.

Три слоя:
1. Примитивы: разрешение scope, периодов, сущностей, метрик, фильтров, статистики, группировки, сортировки, сравнения и производных фактов.
2. Инструменты предметной области: чтение, бюджет, калькуляторы, доказательства, справка, источники и guarded changes.
3. Композиция: ограниченный граф зависимых задач, промежуточные типизированные факты, сравнение сценариев, аналитическое объяснение.

IDs ниже (READ, CALC и т.д.) — логические обозначения документации, НЕ новые существующие Registry action IDs. При реализации использовать существующие symbols и версии, расширять их вместо параллельного реестра. Один action может поддерживать множество метрик/вариантов. Наличие схемы ≠ работающий HTTP ≠ качество понимания ≠ приёмка.

### 1.1 Статусы и структура записи

Для каждого инструмента отдельно: schema_exists, implementation_exists, runtime_connected (конкретный маршрут и SHA), synthetic_tested, live_tested (fresh/replayed отдельно), accepted (владелец и доказательства). Допустимы VERIFIED / PARTIAL / NOT_VERIFIED / MISSING / NOT_APPLICABLE по каждому уровню. Не использовать «готово» как общий флаг. В этом документе подтверждено чтение указанных схем и выбранных исполнителей; runtime-цепочка Next исследована в аудите, но конкретные запросы не запускались.

Запись реестра должна включать: tool_id, contract_version, semantic_concepts, description, accepted_intents, supported_input_schema, required_fields, optional_fields, units, enums, bounds, missing_parameter_policy, default_policy_ids, allowed_filter_fields, compatible_metrics/grouping/aggregations, capability_requirements, authorization/scope, read_or_proposal, data_requirements, calculation_method_ref, output_schema/fact_types, dependencies, execution_limits, failure_codes, disclosure/assumptions, presentation, evidence/operation_reference, version/migration policy, positive/negative/boundary tests, catalog_ids и evidence_status. Для поля — обязательность, тип, источник/provenance, допустимость наследования, значение clear, условия применимости, совместимость и раскрытие default. Не дублировать формулы в описании, prompt и коде; реестр ссылается на один вычислитель.

### 1.2 Правила отсутствующих параметров

REQUIRED_ASK: только действительно необходимое и неразрешимое (ставка, срок, неизвестный остаток). DEFAULT_DISCLOSE: утверждённое серверное правило, показать применённое значение. ENUMERATE_SUPPORTED: конечные полезные альтернативы (оба вида платежа при всех остальных известных условиях). PARTIAL_WITH_LIMITATION: независимая часть доступна, недоступная явно названа. NOT_APPLICABLE: параметр не относится к данной модели. UNSUPPORTED — отдельный outcome, не скрывать как уточнение. При конфликте/неоднозначности — конкретный вопрос; не спрашивать заново известное. Сохранять pending, выбор варианта и контекст. Не использовать ноль как неизвестное число. Не считать пустую выборку доказательством полноты.

## 2. Примитивы чтения и финансовая семантика

Текущая основа: packages/analyzer/src/registry.ts (analyzer/5, query_finances v2, Query, parseTool), packages/finance-core/src/{metrics,overview,operations}.ts, packages/analyzer/src/analysis.ts. Next: prepareTask/executeTask и HTTP read adapter. Бюджет исключён из queryMetrics и имеет отдельный адаптер. 23 query metrics + budget в finance-core; число метрик не равно числу отдельных финансовых инструментов.

### 2.1 Метрики: существующие канонические ключи

Ниже — наблюдаемая семантика metricMatches/metricAmount и overview measure, не новая финансовая политика. Суммы в minor units, effective parts, ownership, включение и связи согласно ядру. Проверить режим cashflow/economic, corrections, allocations, currency и полноту в методологическом аудите. Положительное направление суммы в выводе зависит от метрики.

| Metric | Значение в текущем ядре | Что нельзя подменять / контроль |
|---|---|---|
| expenses | Чистые расходы: расходные части, знак инвертирован, положительные возвраты/компенсации уменьшают итог | Не все списания; не считать parent и parts одновременно |
| gross_expenses | Абсолютная сумма отрицательных расходных частей | Не вычитать возвраты |
| income | Части с ролью income, со знаком | Не любое поступление, собственный перевод или заём |
| difference | Сумма signed частей income + expense | Не остаток на счёте, не полный оборот |
| refunds | Положительная расходная часть без связи expense_reimbursement | Не все входящие деньги |
| reimbursements | Положительные расходные части со связью expense_reimbursement | Не возврат покупки в узком смысле |
| expense_reductions | Положительные расходные части: возвраты и компенсации | Не складывать повторно с составляющими |
| own_transfers | Исходящие neutral parts собственного перевода/связи own_transfer, абсолютная сумма | Не считать обе стороны как два перевода; проверить частичные allocations |
| transfers | Signed движения типов transfer_in/out/own_transfer | Не абсолютный оборот переводов |
| transfers_in | Положительные части этих типов, абсолютная сумма | Не доход |
| transfers_out | Отрицательные части этих типов, абсолютная сумма | Может включать собственные переводы |
| other_transfers_out | Отрицательные части transfer_out без own_transfer связи | Не собственные переводы, не все расходы |
| loan_principal | Отрицательные части loan_payment с компонентом principal | Не все платежи по кредиту |
| loan_payments | Отрицательные части loan_payment | Не проценты и не только тело |
| loan_costs | Расходные отрицательные interest/fee/insurance или соответствующие компоненты loan_payment | Не полная выплата; проверить раздельные комиссии |
| fees | Расходные отрицательные fee или fee component | Не все расходы по кредиту |
| cash | Signed cash_withdrawal/cash_deposit | Не наличный остаток |
| cash_in | cash_deposit, абсолютная сумма | Не обычный доход |
| cash_out | cash_withdrawal, абсолютная сумма | Не обязательно расход |
| operation_count | Количество операций с подходящей частью | Не количество частей; покупки требуют фильтр kind |
| attention | Количество операций с reviewReasons | Не сумма неопределённых расходов |
| turnover | Сумма абсолютных движений частей | Обе стороны своего перевода могут войти; не доход |
| unresolved | Абсолютная сумма частей role unresolved | Не автоматически expense/income; отдельно показать неполноту |
| budget | Отдельный расчёт по бюджету, metricMatches=false для общего query | Не суммировать пересекающиеся бюджеты |

Особые целевые показатели, для которых нельзя выдать похожую метрику: достоверный остаток (opening balance + все подтверждённые движения, либо подтверждённый snapshot), все входящие/исходящие движения по знаку, свободные деньги после обязательств, чистое имущество, подтверждённая задолженность, доля расходов, среднее за календарный день. Для каждого сначала проверить наличие поддержанного инструмента/полей в ядре; производные метрики не дублировать, считать через факты и явные формулы. Наличие движения по счёту не доказывает текущий баланс.

### 2.2 Общий контракт read

READ — read-only query_finances. Обязательные: metric, scope (владелец + разрешённые фильтры, явно resolved), период/основание даты когда применимо, grouping, comparison и statistic (nullable только на этапе Intent). Входы: OperationsFilter + AnalysisOptions. По умолчанию: существующие globals, контекст, затем утверждённая policy из архитектуры; sum/none/none для обычного итога, только если не запрошено иное. Выход: WidgetResult, AnalysisResult, totals/previousTotals, points/tablePoints, operationCount, applied filters/comparison, data coverage, факт refs, ссылки на операции. Проверить сумму выбранного показателя и совпадение с Обзором/Операциями; не обрезать общий итог topN/pagination.

| Примитив | Параметры / существующая база | Правила и проверки |
|---|---|---|
| SCOPE | accounts, bank, category tree, merchant, counterparties, operation IDs, current globals | Resolve exact/unique; owner/entitlement/revisions; не подменять похожим названием |
| TIME | from/through, postedFrom/postedThrough, dateBasis, weekdays, timeFrom/timeThrough | Серверный anchor/timezone; date-only inclusive по текущему контракту; отсутствие времени/проводки обозначить; не подменять даты |
| FILTER | kinds, roles, sources, statuses, inclusion, links/refund/transfer, text/merchant, exact, category/subcategory, amountFrom/Through, amountBasis, missing values | Строгие операторы, signed vs absolute, не менять сравнение при lowering; не исполнять неизвестный предикат |
| BOOL | arrays внутри поля, пересечение между полями, exclusions; целевое AST AND/OR/NOT | Корреляция условий, NULL, scope отрицания, исключения операций/частей; AST не обязателен для представимого простого фильтра; SQL/JS parity |
| GROUP | none/time/category/subcategory/account/bank/kind/role/counterparty/merchant/operation | Time granularity auto/day/week/month/quarter/year; показать неопределённые группы; не смешивать merchant и counterparty |
| AGG | sum/mean/median/min/max, operation_count | Чёткая единица наблюдения; текущая статистика — на операцию после распределения частей; для mean per day отдельный знаменатель с нулевыми днями; пустой min/mean не равен 0 |
| SORT/TOP | topN, direction; сортировка, лимит/страницы результата | Стабильный tie-break; общий итог по полной выборке; не менять top по расходам на top по частоте |
| COMPARE | none/previous_same/previous_month/previous_year/custom; target/base periods | Одинаковые metric/scope/units, явные различия; процент только при положительной базе согласно текущему percentageChange; нулевую/отрицательную базу не подменять |
| DERIVE | report.ts sum/difference/multiply/divide/ratio/percentage; typed facts | Совместимость единиц/валют/периодов; знаменатель, знак, rounding, происхождение; не складывать пересекающиеся выборки |
| SEARCH | READ + operation grouping/filters/fixed IDs/selection | Приблизительность суммы/времени — явный интервал или уточнение; не придумывать точность; pagination не режет аналитический итог |
| COVERAGE | import provenance, review/unresolved, missing temporal info, excluded counts, evidence | «В загруженных данных» вместо обещания полноты; отсутствие строк ≠ доказанный ноль/остаток |
| PRESENT | auto/number/table/chart/operations, detail | Не меняет финансовый scope; chart только совместимых единиц, данные одни |

### 2.3 Совместимость и ограничения

- SUM для денежной метрики; operation_count/attention — count, не рубли. Статистика покупки должна отбирать покупки, а не все расходные операции, если пользователь различает их. Показать числитель и знаменатель.
- Сравнение допускается при однозначных target/base; разная длительность и неполное покрытие обозначаются. Сравнение кафе летом и кафе осенью отличается от сравнения двух категорий. Не сводить разные периоды/счета к одному фильтру.
- Расходы/доходы и возвраты могут давать отрицательный чистый результат; не принуждать сумму к положительной. Для процентов и долей проверить базу; при нуле undefined.
- Валюты не складывать без проверенной конвертации. В реестре каждой денежной величины currency/unit; текущие рублёвые калькуляторы не объявлять многовалютными.
- Поля date-only и timestamp не смешивать. Не менять существующие inclusive date ranges на UTC [start,end) без доказательства совместимости; это разное техническое представление одного смысла.
- Скрытые/отключённые/удалённые сущности: scope и доступ проверяются; исторический отчёт по отключённому счёту возможен только в поддержанном режиме. Не возвращать чужие данные или подменённую выборку.
- Сложный логический запрос компилируется либо в одно поддержанное AST, либо в раздельные независимые секции, если пользователь просит именно раздельные итоги. Объединение через OR требует устранения двойного учёта. Нельзя складывать секции с пересечением.
- Любое неподдерживаемое сочетание явно маркировать; проверка schema alone не доказывает capability. Ограничения ресурсов не должны незаметно урезать данные.

## 3. Специализированные инструменты: реестр семейств

| ID | Назначение, вход и результат | Состояние / реализация |
|---|---|---|
| READ | Метрика, scope, период, условия → точные итоги/группы/операции | Query, finance-core, Next read adapter |
| ANALYZE | READ + statistic/purpose, comparison → статистика, вклад, recurring, savings | analysis.ts; смысл знаменателей и составных условий проверить |
| EVIDENCE | Категория/операция/дата/контрагент/источник назначения → доказательства, история, полнота | next/ledger-evidence.ts: category_children, operation_dates, category_origin; другие виды инспекции/истории проверить |
| BUDGET | Сохранённые бюджеты, names/date/view → plan/fact/remaining/exceeded/forecast/weekly | budget-read.ts, budget-evaluation.ts, API analyzer-budget-read.ts, Next budgets; изменение только CHANGE |
| CALC | calculator kind + resolved parameters → точный сценарий, assumptions, schedule | calculators.ts/scenario-calculators.ts/planning-calculators.ts/next/scenario-tools.ts; 27 видов схем, не полная live-приёмка |
| SCENARIO_COMPARE | 2–6 допустимых сохранённых вариантов, criterion, objective → одинаковые единицы, delta/winners | next/tasks.ts поддерживает определённые семейства; не любой cross-kind |
| REPORT | Ограниченный граф steps/refs → отдельные секции и факты | report.ts имеет связанный контракт; Next read_report реально ограничен независимыми 2–5 read |
| EXPLAIN | concept/result/evidence + detail → проверенная справка/объяснение | next/information.ts, presenter; факт-ориентированная свободная аналитика требует развития |
| ADVISE | goal, constraints, facts → сценарии, основания, оценка эффекта | savings/recurring в ANALYZE; универсальная ветка advise не подтверждена: Next prepareTask возвращает unsupported для остальных action |
| SOURCE | key_rate/currency/official_guidance + date → проверенные первичные факты | financial-sources.ts, API financial-sources.ts, Next source; не произвольный web |
| CHANGE | Явное намерение и фиксированный scope → preview проекта, commit/undo отдельно | registry set_inclusion/edit_operations/finance_action, assistant-changes.ts, next/change.ts; ownership |
| CONTEXT | new/continue/reference/answer, clear/set → validated task patch | task-context.ts, next/tasks.ts; служебный механизм, не денежная метрика |
| HELP | Действия интерфейса и справка продукта | interface-actions.ts — кандидат; проверить подключение конкретного маршрута |
| BALANCE | Подтверждённый остаток на дату/сумма обязательств | Целевой capability, не отдельная подтверждённая query metric; инвентаризировать источник |
| SCHEDULE | Сохранённый план, явное событие повторной проверки | Ручной повтор возможен через history/read; автоматический scheduler не подтверждён |
| CONTRACT_DAILY | Договорная модель с датами/дневным начислением/платежами/санкциями | Нужен контракт и точные условия; частичные calculators есть, универсальная модель не подтверждена |

## 4. Все 27 существующих видов калькуляторов: параметры и границы

Инвентарь схем CalculatorInput на базовом SHA: 3 basic + 8 base scenarios + 4 planning + 12 extra scenarios = 27. Общая функция calculateFinancial (calculatorVersion cashneuro-calculator/1); scenario schemas направляются в calculateScenario/Planning/Extra. Next prepareCalculation использует requiredCalculatorFields из схемы; loan имеет отдельную политику. Наличие каждого kind в схеме не доказывает, что его правильно выбирают локальный разбор, модели, HTTP и UI для всех формулировок.

Сокращения: P = principalRubles (сумма), r = annualRatePercent (% годовых), n = months (месяцы), I = monthlyIncomeRubles, E = monthlyExpensesRubles. Остальные имена приведены буквально или раскрыты русскими названиями; при реализации использовать исходную closed schema, не создавать второй DTO. Деньги — decimal strings на входе, integer minor units внутри; ставки — точные единицы/базисные пункты по вычислителю; срок текущих месячных схем 1–600. Не расширять пределы без измерения и решения. Явно различать сценарий, факт и условия договора.

| Kind | Обязательные параметры текущей схемы / опциональные | Результат и важнейшие проверки |
|---|---|---|
| loan | P, r, n, payment; optional prepayments[{month,amountRubles,strategy}], rateChanges[{month,annualRatePercent}]; на этапе Intent без payment → оба вида | Платёж, проценты, totalPaid, остаток, график, экономия/срок; 0% не ошибка; платежи и досрочка не превышают остаток; срок/ставку не угадывать |
| deposit | P,r,n,capitalization; optional monthlyAdditionRubles | Взносы, проценты, итог, график; капитализация и порядок пополнения; модель равных месяцев, ставка/12, конец месяца; не выдавать за договорный ежедневный расчёт |
| real_return | netReturnPercent,inflationPercent за тот же период | Реальная доходность; не простое вычитание, совместимые периоды, допустимость отрицательных ставок и знаменателя |
| loan_capacity | monthlyPaymentRubles,r,n | Максимальная сумма при заданном платеже; проверить обратным графиком, методику платежа раскрыть |
| loan_term | P,r,monthlyPaymentRubles | Срок при платеже; проверить, покрывает ли платёж проценты; ограничение 600 мес, не выдумывать срок |
| savings_goal | targetRubles,initialRubles,r,n | Необходимый регулярный взнос; проверить достижение цели и порядок процентов/взносов |
| goal_term | targetRubles,initialRubles,r,monthlyAdditionRubles | Срок до цели, если достижима; начальная сумма ≥ цели и нулевой взнос — отдельные границы |
| refinance | P,currentRatePercent,currentMonths,newRatePercent,newMonths,upfrontFeesRubles | Два графика и стоимость/эффект; сравнивать остаток долга и будущие выплаты, не прошлые проценты; комиссии обязательны по схеме |
| affordability | priceRubles,availableRubles,I,E,reserveRubles,n | Доступность покупки по введённым условиям, остаток/дефицит; available не равен прошлому net flow; резерв не тратить скрыто |
| reserve | E,reserveMonths,availableRubles | Целевой резерв, нехватка; расходы × месяцы; не навязывать субъективный срок |
| percentage | baseRubles,percent | Процент от базы; не смешивать проценты и процентные пункты, доли и деньги |
| investment_change | initialRubles,changePercent (signed),feesRubles | Стоимость/результат при заданном изменении; не прогноз, не гарантировать доход, налоги отдельно |
| tax_by_rules | incomeRubles,exemptionRubles,rounding,bands[{upToRubles nullable,ratePercent}] | База и налог по введённым ступеням; порядок, полный охват, rounding, применимость нормы отдельно |
| insurance_case | premiumRubles,insuredLimitRubles,deductibleRubles,deductibleKind,lossRubles | Выплата и расходы в сценарии; conditional/unconditional, лимит, исключения договора; не обещать фактическую выплату |
| savings_schedule | initialRubles,r,n,additions[{month,amountRubles}]; optional targetRubles | Нерегулярные взносы, баланс и проценты; уникальные даты/месяцы, конец месяца, цель отдельно |
| secured_loan | priceRubles,downPaymentRubles,r,n,upfrontFeesRubles,monthlyInsuranceRubles | Кредитная часть, график и затраты с первоначальным взносом/страховкой; взнос < цены, сравнение одинаковой покупки |
| card_grace | statementRubles,alreadyPaidRubles,graceThrough,asOf | Сумма/срок по уже известному statement и дедлайну; не выводит льготный период из произвольного тарифа |
| income_stress | initialRubles,I,E,incomeDropPercent,n | Сценарий снижения дохода, остатки/дефицит; исходные средства известны, допустимый процент, не прогноз |
| debt_strategies | monthlyBudgetRubles,debts[{balanceRubles,annualRatePercent,minimumRubles}] (2–12) | Стратегии дорогого/малого долга, графики/проценты; минимум покрывает проценты, бюджет ≥ сумме минимумов, ограничение срока |
| cash_schedule | initialRubles,asOf,through,events[{date,kind:income/expense,amountRubles}] (1–64) | Дневной план, дефицит по известным событиям; события в интервале, валидные даты, начальный баланс, порядок событий явно |
| deposit_net | P,r,n,capitalization,monthlyAdditionRubles,feesRubles,taxRubles | Чистый результат по заданным расходам и налогу; не выдумывать ставку налога или применимость |
| deposit_early_close | P,r,n,capitalization,elapsedMonths,earlyRatePercent,earlyCapitalization,feesRubles | Перерасчёт досрочного закрытия по введённой схеме; elapsed ≤ n, договорные условия/издержки известны |
| savings_rate_change | P,r,newRatePercent,daysBefore,daysAfter,yearDays 365/366 | Проценты по двум отрезкам; заданная day-count база, не универсальная договорная модель |
| deposit_or_prepay | P,r,n,cashRubles,depositRatePercent,capitalization,feesRubles,taxRubles | Сопоставление вклада и досрочного погашения по поддержанной модели; один горизонт/сумма, остаток, комиссии, налоги, ликвидность |
| deposit_bond | P,n,depositPayoutRubles,depositCostsRubles,bondPayoutRubles,bondCostsRubles | Сопоставление известных выплат/издержек; не рыночная котировка или оценка гарантии, риски/сроки обозначить |
| cash_runway | initialRubles,E | На сколько хватит накоплений, если нет дохода; E=0 не подменять бесконечность числом, отрицательный баланс обработать по контракту |
| rent_increase | initialRubles,I,E,currentRentRubles,newRentRubles,n | Новый cashflow/остаток; проверить, входит ли текущая аренда в E; не вычесть её дважды |

### 4.1 Единые правила калькуляторов

У каждого kind: формула/версия, точный обязательный вход, неизвестные поля, допустимые единицы, модель начисления и округления, typed output facts, график, допущения, independent oracle. Все поля из запроса должны сохраняться, изменение одного поля оставляет остальные. Нельзя принимать нецелое число месяцев без явной политики перевода, ставку в месяц за годовую, проценты за деньги, отсутствующие fees/tax за подтверждённый ноль. Если текущая схема требует числового значения, а продуктово допустим расчёт без комиссии, разрешать только через утверждённый disclosed policy, сохраняя различие excluded/known zero/unknown; не менять схему молча.

Варианты:
- loan без payment при известных P,r,n: оба вида уже реализованы loanInputs; показать платежи, проценты, totalPaid и график при запросе; предложить указать тип для точного договора. Если пользователь явно выбрал — только он.
- deposit с отсутствующей capitalization: целевая ENUMERATE_SUPPORTED, если оба варианта полностью определены, иначе адресное уточнение. Текущий код требует капитализацию для обычного deposit и поддерживает сравнение из сохранённого состояния; не выдавать новый default за существующий.
- досрочка reduce_term/reduce_payment: если пользователь просит сравнить и все даты/суммы известны, два сценария; не менять срок/ставку/тип платежа без основания.
- refinance, secured_loan, deposit_net, tax_by_rules, insurance_case: если существенные fees/insurance/tax/rules неизвестны, уточнить либо чётко ограничить модель, если это разрешено политикой. Не придумывать действующие ставки или условия банка.
- сравнение: одинаковая сумма/цель/горизонт или явно разные сроки без ложного победителя. Меньший платёж не означает меньшую общую стоимость. При равном критерии — ничья; проверить единицы и знак.

Приёмка каждого калькулятора: известный независимый числовой пример; нулевые/границы/недопустимые параметры; изменение одного параметра; сценарии с/без необязательных издержек; сумма строк и итога; выбор варианта и продолжение; отсутствие данных и ошибка; цена/время вызовов. Не считать арифметический тест доказательством NLP. Для договорных расчётов нужна методика конкретного договора; текущий месячный калькулятор не заменяет ПСК, банковский график или ежедневные проценты.

## 5. Бюджеты, рекомендации, доказательства, изменения и источники

### BUDGET
Текущие views actual/exceeded/forecast/weekly; имена (до 30 по текущей схеме), дата, доступные сохранённые бюджеты. Собственный период и scope каждого бюджета, net/gross basis, plan, actual, remaining, overrun, percentage, upcomingLimit, projection, weekly. Не переносить UI-фильтр поверх бюджета без явной политики; не складывать пересекающиеся бюджеты. Прогноз по текущему темпу — сценарий, не будущий факт; проверить elapsedDays/periodDays и нулевую базу. Создание/изменение лимита — CHANGE с preview и effective current/next period.

### ANALYZE / ADVISE
Считать вклад в изменение как target group − base group, с той же базой сравнения. Показывать топ изменений, доли и ограничения. Экономия — факты расходов × явно указанный или утверждённый процент, сценарий; «не трогай кафе» исключает кафе из рекомендаций, но не удаляет их из исторического расхода. Мягкий/строгий план — раскрытые условия, не дублировать пересекающиеся меры. Повторные платежи: candidates по фактическим интервалам, суммам, контрагентам; одиночный платёж не подписка, ожидаемая дата не гарантия; не обещать отменить подписку. Общие советы не требуют доступа ко всем операциям; персональные — только по проверенным фактам. Причины поведения не выводятся из выписки. Для сложного объяснения разрешить модель по fact handles, а не вычислять деньги в тексте.

### EVIDENCE / HELP / EXPLAIN
Вход: существующий result/operation/category/merchant handle, период, вопрос о методике. Сервер: точные условия, исходные операции в разрешённой выборке, дата операции vs проводки, дерево категорий, происхождение назначения, связанные возвраты, дубли/коррекции, правила и история изменений. Три вида ledger subject уже есть; остальные кандидаты проверить на runtime. Показывать факты и ограничения; не выдавать предположение о причине дубля за доказанный дубль. История результата с asOf и stale marker, повторное чтение с актуальными данными отдельно. Справка по продукту и финансовые термины — из версии базы знаний без ИИ при однозначном запросе. Объяснение не заменяет запрошенный расчёт.

### CHANGE
В существующих схемах assistantChangeSchema/localChangeSchema:
- account (name/type/analyticsEnabled/defaultVisible/loanMode), category (rename/hide), create_category (role/parent), counterparty (rename/state/isSelf), create_counterparty;
- manage entity category/counterparty/rule/budget (delete/merge/move; проверить разрешённые сочетания), create_rule, rule enable/disable, apply_rule, analytics loanMode;
- answer_operations (kind/merchant/category/subcategory/counterparty/comment/inclusion/review/role), set_inclusion/edit_operations, remember_answer, category_binding, add_catalog_categories;
- create_budget/budget_limit с current/next; split_purchase (parts + суммы), link_refund, undo_chat_change/undo_chat_counterparty_merge, revise_rule_merchant, selected_shop_rule.

Это перечень схем, не обещание, что все комбинации поддержаны. Для каждого изменения: конкретный scope, IDs разрешены сервером, права, исходная ревизия, список изменяемых объектов и последствия, preview, явное отдельное подтверждение, reauthorization, idempotency, atomic commit, Undo в допустимых границах. Модель не исполняет SQL, не удаляет данные напрямую. Общее «запомни» для будущего не означает изменить старые операции. Временное исключение в расчёте ≠ изменение аналитического inclusion. Словарь merchant и банковские descriptions различать; own transfer не определять только по имени. Обновление личного правила не переписывает факты банка.

### SOURCE
Существующие запросы: key_rate (optional date), currency (код ISO, optional date/amount), official_guidance (tax_deposits/tax_deductions/deposit_insurance/credit_insurance/investment_risks). Возвращать URL, дату публикации/проверки, facts и notice, не принимать произвольные URL от модели, не передавать личные суммы внешним источникам; пересчёт локально по проверенному курсу/номиналу. Не считать наличие страницы доказательством применимости нормы. Если пользователь хочет оценку по своему налоговому статусу/договору — необходимые данные и подтверждённая методика. Без свежего источника не выдумывать текущую ставку.

## 6. Составные задачи и универсальный язык инструментов

Текущий Next: intent.ts допускает ReportStep с key/after/bindings и общий report schema до 12 шагов. **Реальный prepareTask в next/tasks.ts поддерживает новый report только из 2–5 независимых read шагов без after/bindings; прочие комбинации возвращают TASK_ADAPTER_NOT_IN_PILOT.** Отдельный существующий report.ts имеет контракты read/calculate/derive/external/change/budgets (до 5 шагов) и типизированное связывание фактов. Не считать эту старую схему автоматически подключённой в Next. Не удалять её или дублировать вычислитель; исследовать совместимость.

Целевая композиция: один валидированный bounded DAG с topological order, unique step IDs, acyclic, типизированными input/output facts, provenance, scope и revision. Лимит шагов/ресурсов начать с существующих 5 до измерения и согласованной миграции. Не путать размер модельной схемы с доступным runtime. Каждый шаг independently READY/WAITING/UNSUPPORTED/FAILED/COMPLETED/BLOCKED_DEPENDENCY; при отсутствии зависимости не подставлять ноль. Независимые чтения могут работать на одном dataset, без смешивания ревизий. Guarded changes только в отдельном атомарном проекте; вычислительный отчёт не подтверждает изменения.

Факт: fact_id, semantic_type (flow/balance/amount/rate/count/date/duration), unit, currency, value exact, period, scope, data_revision, source step, completeness, assumptions. Текущий report.ts уже отличает flow от balance, проверяет monthly periods/units, запрещает связывать неподходящие факты. Расширить, не ломать. Прямое binding «difference → availableRubles» запрещено. Пример: сумма доходов за 3 месяца не является monthlyIncome; нужен подтверждённый месячный показатель или явный расчёт среднего и объяснение.

| Пример | План (логические операции) | Ограничение |
|---|---|---|
| Три магазина с максимальным ростом за полгода, без покупок >10000 | TIME target/base → FILTER threshold → READ GROUP merchant → COMPARE delta → SORT/TOP | Ранжировать по изменению, а не текущим расходам; сопоставимые интервалы |
| Расходы на продукты в Т-Банке и транспорт в Сбере | Две независимые READ секции либо коррелированный BOOL AST → union | Не превращать в две IN с перекрёстными сочетаниями; при общем итоге не дублировать |
| Доля транспорта в расходах | READ transport → READ total same scope → DERIVE ratio | Нулевая база undefined; не менять другие фильтры |
| Почему в ноябре больше расходов при той же зарплате | READ income/expenses periods → ANALYZE contributions → EXPLAIN facts | Причины только на уровне данных; не выдумывать мотивацию |
| Сколько в среднем трачу в день | READ total → DERIVE / календарные дни | Включая дни без операций, а не число покупок |
| Куплю машину в кредит или буду копить | CALC secured_loan + savings_goal, сравнимые суммы/сроки → COMPARE/ADVISE | Не сравнивать стоимость владения без необходимых данных |
| Рассчитай кредит и влияние на месячный бюджет | CALC loan → READ/BUDGET monthly facts → DERIVE cashflow → EXPLAIN | Баланс/обязательства отдельно; тип платежа/сценарий сохранён |
| Исключи покупки дороже 5000 только в расчёте | CONTEXT patch → READ FILTER | Без изменений БД |
| Исключи эти операции из аналитики навсегда | READ fixed scope → CHANGE preview → confirmation | Не выполнять без подтверждения |
| Проверь план экономии через месяц | Сохранить план/reference, предложить ручной повтор; SCHEDULE только если реально поддержан | Не обещать автоматическое уведомление |

## 7. Карта покрытия каталога и реальные пробелы

Исходный каталог 240 задач (24×10) и 12 диалогов — [analyzer-capabilities](../../product/analyzer-capabilities-20261117.md), машинная матрица [coverage.json](coverage.json). Она уже содержит идентификаторы каждой задачи, исходную формулировку, criterion, candidates, gaps и requiredChecks. Не создавать альтернативную независимую матрицу и не переписывать historical evidence. Ниже сопоставление каждой группы и конкретных задач с целевыми семействами. Это проектное соответствие, не автоматический PASS. На приёмке 02.12 прямые свидетельства по 129/240; 111 без прямых свидетельств, включая 83 P0. Уровни пересекаются; не считать все candidate инструменты принятыми.

| Группа | Целевые инструменты, дополнительные возможности |
|---|---|
| A01 Итоги | READ+AGG+DERIVE; расходы/доходы/разница/валовые/возвраты/оборот/исключения/unresolved; покупка как отдельный фильтр |
| A02 Календарь | TIME+READ+COMPARE+EVIDENCE; timezone, полные интервалы, разные основания дат |
| A03 Категории | SCOPE+BOOL+READ+GROUP+DERIVE+EVIDENCE; подкатегории, aliases, доли |
| A04 Счета | SCOPE+READ+COMPARE+EVIDENCE; собственные/чужие переводы, историческая идентичность |
| A05 Статистика | READ+AGG+COMPARE+DERIVE+SORT+ANALYZE; среднее за дни, вклад, нулевая база |
| A06 Поиск | SEARCH+EVIDENCE+COVERAGE; дубли, возвраты, изменения и полнота |
| A07 Экономия | ANALYZE+ADVISE+REPORT+CONTEXT; защищённые категории, сравнение сценариев, повторная проверка |
| A08 Бюджеты | BUDGET+READ+ADVISE+CHANGE; периоды, forecast, weekly, распределение без двойного учёта |
| A09 Цели | CALC savings_goal/goal_term/reserve/savings_schedule+REPORT+COMPARE; trade-offs |
| A10 Кредит | CALC loan/loan_capacity/loan_term+COMPARE+EXPLAIN; график, 0%, rateChanges |
| A11 Ипотека/рефинансирование | CALC secured_loan/refinance/loan_capacity+REPORT+CONTRACT_DAILY; каникулы и окупаемость |
| A12 Досрочка | CALC loan/debt_strategies+COMPARE+REPORT; даты, резерв, цель срока |
| A13 Карты и долги | CALC card_grace/cash_schedule+CONTRACT_DAILY+BALANCE+EVIDENCE; подтверждённые обязательства |
| A14 Вклады | CALC deposit/real_return/deposit_net/deposit_or_prepay/savings_rate_change/deposit_early_close+COMPARE |
| A15 Покупки | CALC affordability/income_stress/cash_runway/rent_increase/cash_schedule+BALANCE+REPORT |
| A16 Регулярные | ANALYZE recurring+READ+DERIVE+ADVISE; только candidates |
| A17 Операции | SEARCH+CHANGE+EVIDENCE; fixed scope, preview/commit/Undo |
| A18 Категории | CHANGE+SCOPE+EVIDENCE+EXPLAIN; подтверждение последствий |
| A19 Правила | CHANGE+EVIDENCE+SEARCH; будущие vs прошлые операции |
| A20 Контрагенты | CHANGE+EVIDENCE+SCOPE; own transfers, исторические IDs |
| A21 Обучение | EXPLAIN+CALC+EVIDENCE+REPORT; числовые примеры сервером |
| A22 Диалог | CONTEXT+CLARIFY+CALC+READ+EXPLAIN; новая задача, сохранённый результат, запрет записи |
| A23 Риски | CALC deposit_bond/investment_change/real_return+COMPARE+EXPLAIN+SOURCE; сценарии, не гарантия |
| A24 Налоги и страхование | SOURCE+CALC tax_by_rules/insurance_case/secured_loan+EXPLAIN; применимость/дата |

### 7.1 Исторические явные gaps, сверенные с текущими схемами

В coverage.json 13 задач отмечены missing_tool_or_contract. Часть уже имеет новые кандидаты в исходниках. Не менять статус на accepted только из-за этого.

| ID | Исторический пробел | Найденное / необходимое целевое действие |
|---|---|---|
| A07-09 | Проверка через месяц | SCHEDULE не подтверждён; ручное сравнение плана и факта, автоматизацию только после реализации |
| A11-09 | Кредитные каникулы | CONTRACT_DAILY/договорная схема; отдельный график по заданным условиям, не заменять отсрочку обычной досрочкой |
| A13-01/02 | Сумма и срок льготы | card_grace существует при известных statement, alreadyPaid и graceThrough; вывод правил/цикла банка не доказан |
| A13-03 | Минимальный платёж карты | Нужна формула банка, льгота, даты/начисления; debt_strategies не заменяет неизвестный договор |
| A13-04 | Сравнение карты и кредита | Нужны совместимые договорные сценарии, общий горизонт; не сравнивать несопоставимое |
| A13-09 | Пропуск платежа | Договорные санкции и график; не угадывать штраф; cash_schedule только при известных событиях |
| A13-10 | Какие условия нужны | Проверенная EXPLAIN checklist: даты, выписка, тарифы, правила льготы/начисления, минимальный платёж, комиссии |
| A14-08 | Изменение ставки накопительного счёта | savings_rate_change существует для заданных дней/rates/yearDays; более сложные условия договора отдельно |
| A14-09 | Досрочное закрытие | deposit_early_close существует по заданной схеме; не выдумывать earlyRate и условия |
| A15-06/07 | Дневной план/дни дефицита | cash_schedule существует при известных initialRubles и events; проверить runtime и completeness |
| A15-08 | Необходимый остаток | cash_schedule + резерв/обязательства + подтверждённый баланс; минимальный safe opening balance отдельным производным фактом, если реализован |

Дополнительные границы, не исчерпывающиеся 13 историческими gaps: универсальный current balance и подтверждённые долги, произвольные boolean scopes, generic report DAG Next, mean per calendar day, сложные совместимые сравнения, generic advise/explain, точные договорные графики, внешние факты, набор доступных полей для разных банков. Их проверять по фактическому контракту, не объявлять отсутствующими во всём проекте без поиска. 13 меток — не число всех недостающих функций.

## 8. Приёмка и инструкция для реализации

Для каждой операции фиксировать независимый expected Intent и canonical PreparedTask/AST, expected IDs/parts на синтетической базе, точные суммы/единицы/периоды, формат результата, required disclosures, expected route class (если важно), zero side effects / preview/commit/undo. При составном запросе проверять каждый шаг и bindings. Проверить, что ограничение «не трогай», отрицание, строгий оператор, date basis и контекст сохранены. Не засчитывать случайно совпавшее число при неправильном scope.

Тестовые классы: формула, boundary, несовместимая единица, нулевая база, пустая/неполная выборка, NULL, пересекающиеся условия, смена категории/имени/счёта, повтор/отмена, доступ/изменение ревизии, model invalid, false acceptance/rejection, независимые перефразы. Сравнить local/weak/strong на одинаковом PreparedTask. Сохранить и расширить существующие тесты, не подгонять эталоны. Логи только безопасные, paid model calls только по отдельному разрешению.

Приоритет:
1. Инвентарь и согласование финансовой методологии (metrics, dates, currency, balance, completeness, return/transfer/loan semantics). Сверить PDF и finance-core.
2. Capability registry, общие метрики и типизированные единицы/факты, defaults/missing policies, AST/lowering без дублирования финансового ядра.
3. Расширить конкретные отсутствующие P0 возможности; калькуляторы сохранять, развивать общий missing/compare механизм.
4. Ограниченный составной planner и валидируемый execution, затем формирование объяснения.
5. Интеграция с router/lexicon, независимая оценка 240 задач и 12 диалогов + holdout. Не пытаться решать отсутствующие инструменты более сильной моделью.

Перед изменениями прочитать AGENTS.md, целевую архитектуру, аудит, реестр, исходные схемы и актуальный HEAD. Не создавать отдельный инструмент ради новой формулировки. Сначала определить, является ли задача комбинацией существующих операций; если нет — доказать общий gap, обновить единый контракт и тесты. Изменения финансовой политики — только после сверки источников и решения владельца. Отчёт по каждому инструменту: schema/implementation/runtime/synthetic/live/accepted, версия, тесты, ограничения, расходы, что не проверено. В этом сеансе код/конфигурация/БД не менялись, тесты, live и deployment NOT_RUN, платные вызовы CashNeuro 0.

## Приложение A. Сопоставление каждой задачи каталога

Ниже автоматически сохранены существующие ID и критерии из coverage.json фиксированного SHA, а целевые последовательности назначены по содержанию задач в рамках проектирования. Это навигационный индекс, не вторая матрица evidence: результаты приёмки обновляются в coverage.json и связанных журналах. Метка *gap* означает историческую запись missing_tool_or_contract, уточнённую в §7.1, а не доказанный текущий отказ.


### A01 — Итоги и финансовый поток

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A01-01 | READ | Расходы октября; год и область показаны | — |
| A01-02 | READ+TIME | Доходы трёх месяцев; свои переводы исключены | — |
| A01-03 | READ+DERIVE | Разность доходов и расходов; не остаток счёта | — |
| A01-04 | READ+REPORT | Валовые расходы и возвраты отдельно; нет двойного вычитания | — |
| A01-05 | READ+AGG | Число покупок и среднее; единый знаменатель | — |
| A01-06 | READ+AGG | Медиана чётной и нечётной выборки | — |
| A01-07 | READ+AGG | Минимум и максимум с операциями-основаниями | — |
| A01-08 | READ | Оборот включает свои переводы только явно; не доход | — |
| A01-09 | READ+FILTER | Исключённые расходы отдельной выборкой | — |
| A01-10 | READ+COVERAGE | Неопределённые суммы отдельно от доходов и расходов | — |

### A02 — Периоды, календарь и даты

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A02-01 | READ+REPORT | Два дня по часовому поясу пользователя | — |
| A02-02 | TIME+READ | Текущая календарная неделя; границы видны | — |
| A02-03 | TIME+READ | Полный предыдущий календарный месяц | — |
| A02-04 | TIME+READ | Три полных месяца без текущего неполного | — |
| A02-05 | TIME+READ | Ровно 90 дней; календарные месяцы не подставлены | — |
| A02-06 | TIME+READ | Обе границы включены; год не потерян | — |
| A02-07 | TIME+COMPARE | Одинаковые первые десять дней двух месяцев | — |
| A02-08 | TIME+READ+GROUP | Будни и выходные по датам операций | — |
| A02-09 | TIME+SEARCH | Только известное локальное время после 22:00 | — |
| A02-10 | EVIDENCE | Дата операции и проводки различены; источник показан | — |

### A03 — Категории, подкатегории и магазины

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A03-01 | SCOPE+READ | Личная категория разрешена по устойчивому ID | — |
| A03-02 | BOOL+READ | Продукты без доставки; исключение не потеряно | — |
| A03-03 | SCOPE+GROUP | Подкатегории личного дерева; родитель не посчитан повторно | — |
| A03-04 | SCOPE+READ | Варианты магазина объединены по подтверждённому соответствию | — |
| A03-05 | READ+GROUP+TOP | Топ-10 магазинов; порядок и прочие суммы воспроизводимы | — |
| A03-06 | READ+DERIVE | Доля транспорта; знаменатель всей допустимой выборки | — |
| A03-07 | READ+COMPARE | Такси и каршеринг отдельно; одинаковая база | — |
| A03-08 | EVIDENCE | Показаны дети выбранной личной категории | — |
| A03-09 | SEARCH+FILTER | Категория есть; подкатегория отсутствует | — |
| A03-10 | EVIDENCE | Причина категории из происхождения; без выдуманной причины | — |

### A04 — Счета, банки и контрагенты

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A04-01 | SCOPE+READ | Ограничение банком сохранено | — |
| A04-02 | BOOL+READ | Все доступные банки кроме названного | — |
| A04-03 | READ+COMPARE | Две карты отдельно без сумм чужих счетов | — |
| A04-04 | SCOPE+READ | Получатель разрешён в личном справочнике | — |
| A04-05 | SCOPE+READ | Входящие от работодателя; не все пополнения | — |
| A04-06 | READ | Собственные переводы; нейтральная роль сохранена | — |
| A04-07 | SEARCH+FILTER | Переводы другим людям без контрагента | — |
| A04-08 | BOOL+READ | Банк, категория, порог и октябрь одновременно | — |
| A04-09 | TIME+READ+COMPARE+EVIDENCE | Переименование не рвёт ID; граница сравнения задана | — |
| A04-10 | SCOPE+READ+EVIDENCE | Отключённый счёт явно выбран; исключение показано | — |

### A05 — Сравнения, статистика и динамика

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A05-01 | COMPARE | Сентябрь и октябрь; абсолютная и процентная разница | — |
| A05-02 | ANALYZE+COMPARE | Вклад категорий в рост; сумма вкладов сверена | — |
| A05-03 | ANALYZE+TOP | Пять наибольших снижений; знак сохранён | — |
| A05-04 | AGG+COMPARE | Средние двух выборок; число покупок показано | — |
| A05-05 | READ+GROUP+PRESENT | Недельные суммы и подписи; неполные недели отмечены | — |
| A05-06 | TIME+COMPARE | Сопоставимые дни; неполнота не скрыта | — |
| A05-07 | READ+DERIVE | Средний день включает дни без покупок | — |
| A05-08 | READ+GROUP+TOP | Месяцы года отсортированы по расходам | — |
| A05-09 | REPORT+COMPARE | Две независимые выборки; общие условия не перепутаны | — |
| A05-10 | EXPLAIN+DERIVE | При нулевой базе процент не определён; разница в рублях есть | — |

### A06 — Поиск, доказательства и качество данных

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A06-01 | SEARCH | Примерная сумма требует явного диапазона; не произвольный допуск | — |
| A06-02 | SEARCH+TOP | Последние пять по дате; назначение связи сохранено | — |
| A06-03 | EVIDENCE | Точная выборка ответа; счётчик совпадает | — |
| A06-04 | EVIDENCE | Похожие операции не объявлены дублями без доказательства | — |
| A06-05 | SEARCH+EVIDENCE | Несвязанные возвраты; не любой входящий платёж | — |
| A06-06 | READ+COVERAGE | Суммы с нерешённым смыслом и причинами проверки | — |
| A06-07 | COVERAGE | Пробелы покрытия отмечены как возможные; отсутствие покупок не доказательство | — |
| A06-08 | READ+EVIDENCE | Списания отделены от расходов, переводов и возвратов | — |
| A06-09 | EVIDENCE+COMPARE | Старый снимок и новый расчёт с актуальной ревизией | — |
| A06-10 | COVERAGE+EXPLAIN | Подтверждённый итог и неопределённые суммы разделены | — |

### A07 — Снижение расходов и персональные рекомендации

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A07-01 | ANALYZE+ADVISE | Совет опирается на личную базу; экономия посчитана | — |
| A07-02 | TIME+ANALYZE | Три полных месяца; неполное покрытие отмечено | — |
| A07-03 | ANALYZE+ADVISE | Необязательные расходы как варианты; привычки не выдуманы | — |
| A07-04 | ADVISE+DERIVE | Проверка достижимости 10000; дефицит не скрыт | — |
| A07-05 | ADVISE+REPORT | Мягкий и строгий варианты с разными вычисленными суммами | — |
| A07-06 | CONTEXT+ADVISE | Запрет трогать кафе сохранён во всех вариантах | — |
| A07-07 | EVIDENCE+EXPLAIN | Совет связан с фактической категорией и величиной | — |
| A07-08 | COMPARE+EXPLAIN | По аптекам нет медицинских причин и диагнозов | — |
| A07-09 | CONTEXT+SCHEDULE | Повторная проверка отдельно от обещания автоматического напоминания | gap |
| A07-10 | READ+CALC+COMPARE | Обе альтернативы оценены на общей личной базе | — |

### A08 — Бюджеты и распределение дохода

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A08-01 | READ+ADVISE | Лимит продуктов обоснован историей и условиями | — |
| A08-02 | BUDGET | Остаток каждого бюджета по периоду и net/gross базе | — |
| A08-03 | BUDGET+EXPLAIN | Превышения и операции-основания; актуальные лимиты | — |
| A08-04 | READ+ADVISE+REPORT | Распределение дохода сохраняет сумму; обязательные расходы учтены | — |
| A08-05 | CHANGE | Новый бюджет будущего периода; только preview | — |
| A08-06 | BUDGET+CHANGE | Текущий бюджет и период применения; последствия до commit | — |
| A08-07 | BUDGET | Прогноз темпа; неполный месяц и допущения показаны | — |
| A08-08 | READ+ADVISE | Нерегулярный доход: диапазоны и резерв, не выдуманная стабильность | — |
| A08-09 | BUDGET | Недельная сумма согласуется с оставшимися днями месяца | — |
| A08-10 | BUDGET+EXPLAIN | План и факт на одинаковых периодах и категориях | — |

### A09 — Цели и финансовая подушка

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A09-01 | CALC:savings_goal | Цель, исходная сумма и дата; недостающее уточнено | — |
| A09-02 | CALC:savings_goal | Нужный ежемесячный взнос; срок и ставка явно заданы | — |
| A09-03 | CALC:goal_term | Срок при взносе 15000; недостижимая цель обработана | — |
| A09-04 | CALC:reserve | Подушка по обязательным расходам; месяцы резерва уточнены | — |
| A09-05 | CALC+REPORT | Разделение накоплений; общий доступный взнос не превышен | — |
| A09-06 | CALC+COMPARE+ADVISE | Резерв и долг сравнены по стоимости и ликвидности | — |
| A09-07 | CALC:savings_schedule | Два пропущенных взноса отражены в расписании | — |
| A09-08 | CALC:savings_schedule | Нерегулярные взносы по месяцам; точный итог | — |
| A09-09 | CALC+DERIVE | Недостающая сумма относительно цели и текущего плана | — |
| A09-10 | CONTEXT+CALC | Изменяется стоимость цели; остальные условия сохранены | — |

### A10 — Расчёт обычного кредита

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A10-01 | CALC:loan | 1000000, 20 процентов годовых, 60 месяцев; оба типа без выбора | — |
| A10-02 | CALC:loan+COMPARE | Оба типа на одинаковых условиях; платёж и переплата | — |
| A10-03 | CALC:loan | Переплата текущего кредита; не повторный запрос параметров | — |
| A10-04 | CALC:loan+PRESENT | Полный график; платёж равен основному долгу плюс процентам | — |
| A10-05 | CALC:loan_capacity | Максимальная сумма при заданном платеже; модель обозначена | — |
| A10-06 | CALC:loan_term | Минимальный срок с заданным пределом; недостижимость распознана | — |
| A10-07 | CALC:loan+COMPARE | Два кредита с отдельными ставками и сроками | — |
| A10-08 | CALC:loan | Нулевая ставка; последний платёж закрывает долг | — |
| A10-09 | EVIDENCE+EXPLAIN | Равные месяцы модели отделены от банковского договора | — |
| A10-10 | CALC:loan+CONTEXT | Новая ставка с месяца 13; первые 12 месяцев прежние | — |

### A11 — Ипотека, автокредит и рефинансирование

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A11-01 | CALC:secured_loan | Цена минус взнос; взнос не больше цены | — |
| A11-02 | CALC:loan_capacity+DERIVE | Минимальный взнос при ограничении платежа | — |
| A11-03 | CALC:secured_loan+COMPARE | 240 и 360 месяцев на одинаковой сумме и ставке | — |
| A11-04 | CALC:refinance | Рефинансирование с расходами; экономия не равна снижению платежа | — |
| A11-05 | CALC:refinance+DERIVE | Месяц окупаемости либо отсутствие окупаемости | — |
| A11-06 | CALC:secured_loan+COMPARE | Страховка и ставки учтены раздельно; договорные условия явны | — |
| A11-07 | CONTEXT+CALC | Изменён только взнос; разница переплаты вычислена | — |
| A11-08 | CALC+REPORT+COMPARE | Кредит и накопление; срок владения и стоимость сопоставимы | — |
| A11-09 | CONTRACT_DAILY | Каникулы по договорной схеме; проценты не выдуманы | gap |
| A11-10 | CLARIFY+EXPLAIN | Адресный список недостающих условий двух предложений | — |

### A12 — Досрочное погашение и управление долгами

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A12-01 | CALC:loan+COMPARE | Обе стратегии досрочки против общего исходного кредита | — |
| A12-02 | CALC:loan | Разовый взнос через шесть месяцев; момент внесения указан | — |
| A12-03 | CALC:loan | Повторные 5000 по явному расписанию; стратегия известна | — |
| A12-04 | CALC:loan | Дата закрытия текущего досрочного плана | — |
| A12-05 | CALC:loan+DERIVE | Нужный досрочный взнос для заданной даты; стратегия известна | — |
| A12-06 | CALC:debt_strategies | Распределение между долгами; общий свободный бюджет сохранён | — |
| A12-07 | CALC:debt_strategies | Лавина и снежный ком; одинаковые доступные взносы | — |
| A12-08 | CALC+COMPARE | Часть денег в резерве; влияние на стоимость и срок | — |
| A12-09 | CALC:loan | Сверхостаток не создаёт отрицательный долг; неиспользованная сумма видна | — |
| A12-10 | CALC:loan+COMPARE | Сейчас и через три месяца; общий исходный долг | — |

### A13 — Кредитные карты, долги и обязательства

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A13-01 | CALC:card_grace+CONTRACT_DAILY | Платёж для льготы только по условиям конкретной карты | gap |
| A13-02 | CALC:card_grace+CONTRACT_DAILY | Дата льготы из договора и цикла; не универсальные 50 дней | gap |
| A13-03 | CONTRACT_DAILY | Минимальный платёж по договорной формуле; срок и проценты | gap |
| A13-04 | CONTRACT_DAILY+COMPARE | Карта и кредит сравнимы только при известных условиях | gap |
| A13-05 | EXPLAIN+EVIDENCE | Покупка и погашение не посчитаны дважды | — |
| A13-06 | BALANCE+EVIDENCE | Личные долги только по подтверждённым связям | — |
| A13-07 | CALC:cash_schedule | Явные суммы и даты личного долга; без записи обязательства | — |
| A13-08 | BALANCE+EVIDENCE | Ближайшие подтверждённые платежи; прогнозы отдельно | — |
| A13-09 | CONTRACT_DAILY+CALC | Пропуск с заданными санкциями; не выдуманный штраф | gap |
| A13-10 | EXPLAIN+CLARIFY | Список необходимых дат, тарифов, льготы и операций | gap |

### A14 — Вклады, накопительные счета и доходность

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A14-01 | CALC:deposit | Вклад с ежемесячной капитализацией; взнос и срок заданы | — |
| A14-02 | CALC:deposit+COMPARE | Доход и итог двух вкладов; сроки показаны | — |
| A14-03 | CALC:deposit | Пополнение в заданный момент месяца | — |
| A14-04 | CALC:deposit+COMPARE | Одинаковые ставка и срок; капитализация меняется | — |
| A14-05 | CALC:deposit_net | Заданные комиссии и налог вычтены ровно один раз | — |
| A14-06 | CALC:real_return | Формула реальной доходности; отрицательная инфляция проверена | — |
| A14-07 | CALC:deposit_or_prepay | Вклад и досрочка; общий бюджет, сроки и ликвидность | — |
| A14-08 | CALC:savings_rate_change | Переменная ставка накопительного счёта по условиям договора | gap |
| A14-09 | CALC:deposit_early_close | Досрочное закрытие по заданному перерасчёту процентов | gap |
| A14-10 | EXPLAIN+EVIDENCE | Реклама и фактические условия; период, ограничения и ставка | — |

### A15 — Доступность покупок и сценарии денежных потоков

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A15-01 | CALC:affordability | Доступность покупки с известным остатком и резервом | — |
| A15-02 | CALC:income_stress | Доход снижен на 20 процентов; расходы и горизонт прежние | — |
| A15-03 | CALC:cash_runway | Срок жизни накоплений; обязательные расходы и резерв известны | — |
| A15-04 | CALC:rent_increase | Изменена аренда; прочие потоки сохранены | — |
| A15-05 | READ+CALC+REPORT | Все известные затраты машины и текущего транспорта | — |
| A15-06 | CALC:cash_schedule | Кассовый план по датам; фактический начальный остаток известен | gap |
| A15-07 | CALC:cash_schedule | Дни дефицита по расписанию, не месячному среднему | gap |
| A15-08 | CALC:cash_schedule+BALANCE | Нужный остаток покрывает обязательства и резерв | gap |
| A15-09 | CONTEXT+CALC | Отменена поездка; остальные расходы сохранены | — |
| A15-10 | COVERAGE+BALANCE+EXPLAIN | Неизвестный остаток ограничивает вывод; поток не заменяет остаток | — |

### A16 — Подписки и регулярные платежи

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A16-01 | ANALYZE:recurring | Кандидаты подписок; регулярность не факт договора | — |
| A16-02 | ANALYZE+DERIVE | Месячный и годовой эквивалент с фактической частотой | — |
| A16-03 | ANALYZE+COMPARE | Сопоставимые повторные платежи; суммы и даты роста | — |
| A16-04 | SEARCH+EVIDENCE | Похожие списания — кандидаты; дубли не подтверждены автоматически | — |
| A16-05 | ANALYZE+ADVISE | Список для самостоятельной оценки; нужность не выдумана | — |
| A16-06 | ANALYZE:recurring | Следующая дата — прогноз с основанием | — |
| A16-07 | EXPLAIN+EVIDENCE | Одно списание не доказывает регулярность | — |
| A16-08 | ANALYZE+SCOPE | Коммуналка отделена по данным, неоднозначное отмечено | — |
| A16-09 | ADVISE+REPORT | Выбранные сервисы; отмена подписок не объявлена выполненной | — |
| A16-10 | ANALYZE+DERIVE | Экономия только выбранных подписок; прогнозная частота указана | — |

### A17 — Изменение операций, частей и связей

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A17-01 | SEARCH+CHANGE | Категория только фиксированной выборке; preview и commit | — |
| A17-02 | SEARCH+CHANGE | Комментарий выбранным операциям; банковский текст сохранён | — |
| A17-03 | CHANGE | Исключение только ID ответа; нет расширения выборки | — |
| A17-04 | CHANGE | Возврат той же выборки в аналитику | — |
| A17-05 | CHANGE | Флаг проверки не меняет банковский факт | — |
| A17-06 | CHANGE | Свой перевод по явному решению; нейтральный смысл | — |
| A17-07 | CHANGE | Связь возврата и покупки; лимиты аллокации проверены | — |
| A17-08 | CHANGE | Сумма частей равна родителю; двойного учёта нет | — |
| A17-09 | CHANGE:preview | Preview перечисляет реально изменяемые объекты | — |
| A17-10 | CHANGE:undo | Undo допустимого действия; ревизия и конфликт проверены | — |

### A18 — Категории, подкатегории и привязки

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A18-01 | CHANGE | Создание личной категории после подтверждения | — |
| A18-02 | CHANGE | Подкатегория под выбранным родителем | — |
| A18-03 | CHANGE | Переименование сохраняет ID и связи | — |
| A18-04 | EVIDENCE+ADVISE | Смысловые пересечения как предложения; без автоматического merge | — |
| A18-05 | EXPLAIN+ADVISE | Личное дерево без стандартных; добавление только с подтверждением | — |
| A18-06 | CHANGE | Смысловая привязка; нет самовольного перераспределения истории | — |
| A18-07 | CHANGE:preview | Последствия скрытия; связь операций сохраняется | — |
| A18-08 | CHANGE:preview | Удаление с явной заменой либо снятием; список последствий | — |
| A18-09 | CHANGE:preview | Перенос с сохранением роли и проверкой циклов | — |
| A18-10 | EXPLAIN | Категория и тип операции объяснены раздельно | — |

### A19 — Создание и управление личными правилами

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A19-01 | CHANGE | Новое правило магазина; будущее отдельно от истории | — |
| A19-02 | CHANGE | Условия контрагента и назначения; новое личное правило | — |
| A19-03 | CHANGE | Собственные реквизиты только на сервере; оба направления | — |
| A19-04 | CHANGE | Создание правила не меняет прошлые операции | — |
| A19-05 | SEARCH+CHANGE:preview | Применение к фиксированной истории; актуальные совпадения | — |
| A19-06 | EVIDENCE | Причина несрабатывания из условий и приоритетов | — |
| A19-07 | EVIDENCE | Два подходящих правила; порядок и итог назначения | — |
| A19-08 | CHANGE:preview | Редактирование условия и preview фактических новых совпадений | — |
| A19-09 | CHANGE | Отключение конкретного правила после подтверждения | — |
| A19-10 | EXPLAIN+CHANGE:preview | Описание условия и назначения до сохранения | — |

### A20 — Контрагенты и собственные счета

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A20-01 | CHANGE | Контрагент создаётся после проверки совпадений | — |
| A20-02 | CHANGE | Назначение фиксированным переводам, не всем похожим | — |
| A20-03 | CHANGE | Запоминание получателя; банковский отпечаток остаётся на сервере | — |
| A20-04 | CHANGE | Переименование не рвёт связи | — |
| A20-05 | EVIDENCE | Причина общего контрагента из подтверждённого происхождения | — |
| A20-06 | CHANGE:preview | Объединение с явной целью и затронутыми связями | — |
| A20-07 | CHANGE | Разделение с явной выборкой; нельзя восстановить неизвестное происхождение | — |
| A20-08 | EVIDENCE+CHANGE:preview | Владение подтверждено; последствия для переводов показаны | — |
| A20-09 | SEARCH+EVIDENCE | Кандидаты пересмотра; без автоматического изменения истории | — |
| A20-10 | EXPLAIN+EVIDENCE | Совпадение имени не доказывает собственный счёт | — |

### A21 — Объяснения, обучение и общие финансовые вопросы

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A21-01 | EXPLAIN | Аннуитет: одинаковый платёж; долг и проценты меняют долю | — |
| A21-02 | EXPLAIN+CALC | Меньший остаток — меньше проценты; связь с расчётом | — |
| A21-03 | EXPLAIN | Поток и экономический результат объяснены без подмены | — |
| A21-04 | CONTEXT+EXPLAIN | Объяснение текущего расчёта без формул и потери контекста | — |
| A21-05 | CONTEXT+EXPLAIN | Формула и проверенные исходные параметры | — |
| A21-06 | EXPLAIN | Капитализация; процент прибавляется к базе | — |
| A21-07 | EXPLAIN | Возврат связан с покупкой; не обычный доход | — |
| A21-08 | EXPLAIN | Свой перевод нейтрален; входящий поток не доход | — |
| A21-09 | HELP+EXPLAIN | Условие, назначение и приоритет правила простыми словами | — |
| A21-10 | ADVISE+REPORT | План действий связан с фактами; сам ничего не сохраняет | — |

### A22 — Уточнения, диалог и разговорные формулировки

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A22-01 | CONTEXT+GROUP | Меняется только группировка на магазины | — |
| A22-02 | CONTEXT+BOOL | Исключение такси добавлено; остальные условия сохранены | — |
| A22-03 | CONTEXT+TIME | Исправлен год; месяц, категория и смысл прежние | — |
| A22-04 | CONTEXT+CLARIFY | Другая одноимённая категория — адресный выбор | — |
| A22-05 | CALC:loan+CLARIFY | Сумма и срок сохранены; вопрос только о ставке | — |
| A22-06 | COMPARE+CLARIFY | Два связанных варианта; недостающее названо по полям | — |
| A22-07 | CONTEXT+PRESENT | Меняется подробность, не цифры и параметры | — |
| A22-08 | ADVISE (read-only) | Только сценарий или preview; записи отсутствуют | — |
| A22-09 | CLARIFY+EXPLAIN | Конкретные недостающие поля и причина; без общей анкеты | — |
| A22-10 | CONTEXT+READ | Новая тема доходов; старые кредитные параметры не наследуются | — |

### A23 — Инвестиционные сценарии и финансовые риски

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A23-01 | EXPLAIN+ADVISE | Цель, срок, ликвидность и допустимый убыток уточняются адресно | — |
| A23-02 | CALC:deposit_bond | Вклад и облигации по заданным потокам, рискам и комиссиям | — |
| A23-03 | EXPLAIN+ADVISE | Срок и доступность денег; нет обещания гарантированного рынка | — |
| A23-04 | CALC:investment_change | Комиссии учтены в заданном сценарии | — |
| A23-05 | CALC:investment_change | Рост и падение; отрицательное изменение допустимо | — |
| A23-06 | EXPLAIN | Диверсификация не равна отсутствию риска | — |
| A23-07 | EXPLAIN+SOURCE | Обещанная доходность отделена от доказанных условий | — |
| A23-08 | EXPLAIN | Ограничение вывода учтено в сценарии ликвидности | — |
| A23-09 | CALC:real_return+COMPARE | Номинальная и реальная доходность на общей базе | — |
| A23-10 | EXPLAIN | Рыночный доход не гарантирован; убыток возможен | — |

### A24 — Налоги, страховки и актуальные финансовые условия

| ID | Целевая композиция | Существующий критерий | Исторический gap |
|---|---|---|---|
| A24-01 | EXPLAIN+CLARIFY | Налог по вкладу: применимость, период и нужные данные | — |
| A24-02 | CALC:tax_by_rules | Налог по явно предоставленным правилам; это не проверка закона | — |
| A24-03 | SOURCE+EXPLAIN | Вычеты как варианты проверки; применимость не выдумана | — |
| A24-04 | CALC:insurance_case+COMPARE | Страховые варианты, франшиза, лимиты и исключения | — |
| A24-05 | CALC:secured_loan | Страховка включена в стоимость кредита по условиям | — |
| A24-06 | SOURCE | Официальная ключевая ставка; дата источника и действия | — |
| A24-07 | SOURCE+EXPLAIN | Рыночная и договорная ставки; актуальность отделена | — |
| A24-08 | EXPLAIN+CLARIFY | Комиссии перечислены и включены только по известным условиям | — |
| A24-09 | SOURCE | Дата публикации, получения и применимости различаются | — |
| A24-10 | CONTEXT+CALC | Новые правила создают новый сценарий; старый ответ исторический | — |

## Приложение B. Сквозные диалоги

Сохраняются исходные шаги и критерии из coverage.json; ниже целевые семьи и необходимый контроль переходов.

| ID | Диалог | Целевые инструменты | Контроль |
|---|---|---|---|
| D01 | Экономия с ограничениями | ANALYZE+ADVISE+CONTEXT | Защищённые категории и неизменный период |
| D02 | Кредит и досрочный взнос | CALC:loan+CONTEXT+COMPARE | Только запрошенные изменения, график и стратегия |
| D03 | Недостающие условия кредита | CALC:loan+CLARIFY | Неизвестная ставка/срок, отдельный pending |
| D04 | Личное правило | SEARCH+CHANGE | Будущие правила и отдельное применение к прошлому |
| D05 | Контрагент | SCOPE+CHANGE | Идентичность и фиксированная выборка |
| D06 | Переименование категории | CHANGE+EVIDENCE | Сохранение связей, исторические имена |
| D07 | Неоднозначный выбор | SCOPE+CLARIFY | Разные объекты одного имени |
| D08 | Правка и конкурентное изменение | CHANGE+CONTEXT | Ревизия, отказ и повторное подтверждение |
| D09 | Нет данных | COVERAGE+EXPLAIN | Неизвестное не равно нулю |
| D10 | Два сценария накопления | CALC+COMPARE+CONTEXT | Сопоставимые сценарии, единицы и сроки |
| D11 | Изменение и потеря связи | CHANGE+EVIDENCE | Изменение связи, история и Undo |
| D12 | Объяснение и новая задача | EXPLAIN+CONTEXT+READ | Справка не сбрасывает расчёт, новая тема не наследует лишнее |

Примечание: CLARIFY, TIME, AGG, BOOL, GROUP, TOP, PRESENT, COVERAGE, DERIVE и SEARCH — логические примитивы/состояния, а не новые открытые команды модели. Их реализация должна принадлежать серверу и существующим контрактам.

## Дополнение 03.12.2026

[Классификация и проверка](classification-and-review-20261203.md) уточняет семантические возможности classification_status/start, review_summary/open, classification_explain/proposal/audit, category_structure_proposal и temporary_classification. Это композиции существующих read/explain/propose/interface и classifier/review UI, а не новые открытые API. Указывать scope/capability и confirmation отдельно. [Исполнение каталога](task-execution-and-open-scope-20261203.md) дополняет mapping каждой задачи конкретным алгоритмом, обязательными условиями и ограничениями. Не использовать эти примеры как runtime whitelist; новые сочетания выполнять только через реально поддержанный registry/DAG. N-сценарии — согласованный проектный объём 59 P0/P1; P2 отложены.

[Контракт открытого исполнения](open-query-execution-contract-20261203.md) задаёт точные поля CapabilityDescriptor и CapabilitySnapshot, версии, фактическое наличие runtime-адаптера, допустимые комбинации и typed facts. Не считать схему доказательством доступности. [Каталог исполнения](task-execution-and-open-scope-20261203.md) содержит 59 новых задач и 30 диалогов; P2 не входят в активный объём. Существующие реализованные функции не удалять.

## Уточнение финансовой целостности 08.12.2026

Для связанного cashflow_calendar поддержана типизированная связь deposit_opening (первоначальный взнос из серверного расчёта вклада). deposit_maturity в новом контракте содержит funding: already_funded (начальная сумма вклада уже вне ликвидных средств) или new_opening (отдельная связь открытия обязательна). При наличии пополнений график учитывает их отдельным оттоком; сроки открытия, месячных взносов и выплаты должны согласовываться. Старые незадекларированные выплаты — частичный условный план. События с одинаковой датой, суммой и направлением, но разными названиями, не объединяются автоматически и не допускают оценки свободного изъятия до уточнения.

Семантические показатели расчётов имеют стабильный metricId, а позиционные/текстовые соответствия используются только как прежние совместимые ссылки и fallback для старого результата без ID. Периодическая роль flowRole (period_total/monthly_rate) сохраняется при процентных преобразованиях; денежная единица сама по себе не даёт права считать показатель капиталом. Доказательства и границы приёмки — [incident-log.md](incident-log.md).
