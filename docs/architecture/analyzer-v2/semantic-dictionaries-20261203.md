# CashNeuro — семантические справочники и словарь финансовых понятий
Редакция 1.0, 03.12.2026. Проект наполнения и расширения существующих справочников, не исполняемый lexicon. База исходников 4936ef68 (PR #57), PR #58. Согласованные документы: target-architecture, financial-methodology, financial-tool-registry, financial-task-language, classification-and-review, task-execution-and-open-scope, open-query-execution-contract, analyzer-quality-monitoring. Источники по manifest имеют приоритет. Активный каталог 279 задач, 30 диалогов; P2 отложены. Не менять существующие реализованные P2 функции. Кандидат понятия не доказывает наличие исполнительного адаптера.

## 1. Источник истины и границы

На проверенном SHA packages/analyzer/src/next/lexicon.ts — 147 записей в 17 группах, версия cashneuro-analyzer-lexicon/1, Lexeme {family,key,label,forms,canonical}; generated docs/architecture/analyzer-v2/lexicon.md; scripts/analyzer-lexicon.mjs --write (проверить команду и HEAD). Это фактический текущий фундамент. Не создавать второй runtime lexicon и не править generated doc вручную вместо источника. packages/analyzer/src/financial-explanations.ts и next/information.ts уже содержат локальные определения и проверки полноты информационных вопросов. Существующий merchant dictionary/classifier и пользовательский catalogue отдельны; расширять их только по утверждённым правилам. Справочник не содержит сырые пользовательские выписки/промпты/имена и не является whitelist фраз. Словарь помогает понять смысл; не даёт прав, не назначает финансовую роль и не исполняет задачу.

## 2. Логические справочники (не обязательные отдельные таблицы)

| Справочник | Канонический источник / назначение |
|---|---|
| Финансовые понятия | Определение, unit, metric/tool mapping, контрасты; finance-core и methodology |
| Языковые формы | lexicon.ts: family/key/word forms, canonical, scoped resolution |
| Действия и намерения | existing Intent/action schemas; semantic mapping, не новая команда под фразу |
| Возможности | registry и actual runtime adapter availability; параметры, поддержанные сочетания |
| Календарь | period/weekdays/calendar policies, относительные и абсолютные выражения |
| Финансовый учёт | finance-core policies; роли, возвраты, связи, кредиты; не копировать формулы |
| Категории | Существующий системный/owned catalogue и tree, manual priority |
| Магазины/контрагенты | Раздельные merchant profiles и owned counterparty identities, verified aliases |
| Defaults | Versioned approved policies, explicit/context/global/preference precedence |
| Справочные определения | reviewed glossary/help, factual sources and version, numeric examples server |
| Ошибки | allowlisted diagnostic codes/stages, safe display and recovery |
| Поддерживаемые функции интерфейса | actual actions/review/classification, no model-generated URL |
Не заводить 12 таблиц ради структуры. Git: версионированный системный словарь, контракты, формулы, synthetic tests. PostgreSQL: существующие личные категории/правила/aliases/preferences и защищённые diagnostic events. Кэш по версиям, не самостоятельный источник истины.

## 3. Целевой контракт понятия

ConceptRecord: conceptId, schemaVersion, family, existingKey (если есть), canonicalLabel, definition, semanticRoles[], aliases[], allowedContexts[], forbiddenContexts[], contrasts[], ambiguityGroup, resolvesTo {kind: metric/action/tool/field/operator/calendar/unit/reference/help/candidate, key}, requiredEvidence, requiredData, units, capabilityRef, methodRef, defaultPolicyRef, examplesPositive[], examplesNegative[], sourceRef/version, status existing/approved/candidate/deprecated, testIds[], ownerDecision. AliasRecord: originalForm, normalizedForm, kind exact/morphological/colloquial/abbreviation/typo, scope/family, roleHints, blockedContexts, typoAllowed, ambiguousWith. Stable ID family:key сохраняется для existing; candidate dotted IDs ниже лишь проектные. Не переиспользовать deprecated ID для другого смысла. Одна форма может иметь несколько значений в разных ролях. Не создавать безусловную глобальную замену текста. 
Entity resolution (server only): ownerScope, catalogueRevision, entityType, candidateRefs, path, matchKind, evidence, status unique/ambiguous/not_found/blocked/stale. Не раскрывать IDs модели; разрешать актуальный серверный alias. Различать отсутствующую категорию, пустую выборку, неоднозначное имя и отсутствие права. 
DefinitionRecord: reviewed explanation, distinction/limitations, methodRef, requiresCurrentSource, validAsOf, examples (qualitative or server-calculated), product-specific scope. Не хранить рыночные ставки, налоговые правила и условия банков как вечные синонимы. Активные P0/P1 задачи и доступные ранее определения сохраняются.

## 4. Разрешение выражений

1. Preserve original safe span, normalize NFKC/case/ё/whitespace; не менять знаки чисел, punctuation boundaries, даты, единицы, отрицание и entity spelling без подтверждения. 
2. Определить ожидаемую роль по структуре запроса и context. Матчить точные и морфологические формы в соответствующей family; более длинный термин может иметь приоритет только при той же роли и без перекрытия material operator. Не выполнять global replace. 
3. Многозначное слово → candidates with roles/context constraints, не автоматический closest. Например «счёт» может быть счётом, ресторанным чеком или действием посчитать; «проценты» — сумма или ставка; «остаток» — банковский, бюджетный, долг или финансовый результат; «перевёл» не доказывает расход. 
4. Existing resolveLexeme exact first; allowTypos optional, one edit for single alphabetic word 5–32 chars, payment two edits at length>=8; skip reserved forms, operators/negation/year_reference, prefix не/без, numbers/IDs/dates/year/user names. Все кандидаты в пределах distance рассматриваются; не выбирать ближайший из нескольких произвольно. Сохранить строгий policy до тестов. Не fuzzy personal names, numeric units, short bank names, negations, code. 
5. Серверный entity resolver по актуальному owner catalogue and stable IDs, confirmed aliases/profile, full path parent/child. Unknown names can be actual literal search if explicitly requested and supported, not auto entity or merchant creation. Exact user category takes precedence over global semantic candidate where context specifies category; collisions resolve explicit scope or clarify. Merchant alias не создаёт counterparties (Самокат). 
6. Numeric/calendar/parser resolves original expression, literal units and boundaries; модель может предложить смысл, но не определяет дату/курс/значение. Domain role/setting from server. 
7. Build SemanticFrame with evidence and unresolved; local route only when complete supported grammar. Dictionary hit does not prove relevance, completeness or capability. Unknown meaningful fragment → weak/strong or clarification depending cause; actual data/tool gap separately. Do not query catalog questions. Preserve scoped AND/OR/NOT, conditions, multiple goals. 
8. Server validates capability and compiles canonical task. No financial calculations in lexicon. Review exact facts and result. 
Performance: indexes by family/normalized form, bounded candidates and trie/token spans if measured needed; no all-dictionary model prompt per request. Relevant projection from semantic roles/registry, expandable within bounded actual tools. Versioned cache includes catalogue/policy/lexicon revision; no cross-user cached entity resolution. Do not use vector database/new service solely for synonyms.

## 5. Existing 147 entries — audited expansion map

Each row retains original family/key/forms from fixed SHA and adds semantic definition/contrast for future implementation. All existing forms preserved as inventory, not proof each form is correct in every context. For existing calculator keys use full input/output and missing policies from financial-tool-registry; for metric use financial-methodology; for dates use calendar policies. Do not enable new defaults just because definition written.

### entity_role

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| accounts | Счёт | счёт, счёта, счёту, счёте, счётом, счета, счетов, счетам, счетами, счетах, счот | Сохранённый финансовый счёт; resolve owned account ID, не банк или платёжный счёт по контексту. |
| categories | Категория / подкатегория | категория, категории, категорию, категорией, категорий, категориям, категориями, категориях, подкатегория, подкатегории, подкатегорию, подкатегорией, подкатегорий, подкатегориям, подкатегориями, подкатегориях | Элемент пользовательского дерева; parent и child различать, роль/ID проверяет сервер. |
| counterparties | Контрагент | контрагент, контрагента, контрагенту, контрагентом, контрагенте, контрагенты, контрагентов, контрагентам, контрагентами, контрагентах | Установленный контрагент в данных; не merchant и не просто имя получателя. |
| merchant | Магазин | магазин, магазина, магазину, магазином, магазине, магазины, магазинов, мерчант, мерчанта, магазинам, магазинами, магазинах | Распознанный merchant/profile; не автоматически контрагент или категория. |
| operations | Операция | операция, операции, операцию, операцией, операций, операциям, операциями, операциях, транзакция, транзакции, транзакцию | Каноническая банковская операция; не отдельная часть, source observation или платёж по графику. |
| banks | Банк | банк, банка, банку, банком, банке, банки, банков, банкам, банками, банках | Банк как область счетов; не автоматически получатель перевода. |

### schedule_word

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| monthly | Помесячные платежи | помесячный, помесячные, помесячных, помесячного, ежемесячный, ежемесячные, ежемесячных | Запрошенная месячная детализация графика, не новый срок или ставка. |
| method | Способ погашения | способ, способы, способа, способов, схема, схемы, схем, тип, типа, типов | Способ платежа/стратегия по контексту, не автоматический выбор типа. |

### loan_keep_field

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| principal | Сохранить сумму | сумма, сумму, суммы | Сохранить текущую сумму сценария только при соответствующем edit. |
| rate | Сохранить ставку | ставка, ставку, ставки | Сохранить ставку с её исходной единицей и базой. |
| term | Сохранить срок | срок, сроки | Сохранить срок; не переносить в новую независимую задачу. |

### payment

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| annuity | Аннуитетный платёж | аннуитетный, аннуитетная, аннуитетные, аннуитетного, аннуитетному, аннуитетным, аннуитетном, аннуитет, ануитетный, аннуитентный, аннуитетную, аннуитетных, аннуитетными | Равный плановый платёж при неизменных условиях месячной модели; проценты на остаток. Не режим финансового учёта. |
| differentiated | Дифференцированный платёж | дифференцированный, дифференцированная, дифференцированные, дифференцированного, дифференцированному, дифференцированным, дифференцированном, диференцированный, дифиренцированный, дифференцированную, дифференцированных, дифференцированными | Равные части основного долга и проценты на остаток; платежи обычно снижаются. Не режим учёта. |

### calendar_month

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| january | Январь | январь, января, январе, январю, январём, янв, янв. | Календарный месяц 1; год определяется контекстом/политикой. |
| february | Февраль | февраль, февраля, феврале, февралю, февралём, фев, февр, февр. | Календарный месяц 2; 28/29 дней. |
| march | Март | март, марта, марте, марту, мартом, мар, мар. | Календарный месяц 3. |
| april | Апрель | апрель, апреля, апреле, апрелю, апрелем, апр, апр. | Календарный месяц 4. |
| may | Май | май, мая, мае, маю, маем | Календарный месяц 5; короткая форма без fuzzy. |
| june | Июнь | июнь, июня, июне, июню, июнем, июн, июн. | Календарный месяц 6. |
| july | Июль | июль, июля, июле, июлю, июлем, июл, июл. | Календарный месяц 7. |
| august | Август | август, августа, августе, августу, августом, авг, авг. | Календарный месяц 8. |
| september | Сентябрь | сентябрь, сентября, сентябре, сентябрю, сентябрём, сен, сент, сент. | Календарный месяц 9. |
| october | Октябрь | октябрь, октября, октябре, октябрю, октябрём, окт, окт. | Календарный месяц 10. |
| november | Ноябрь | ноябрь, ноября, ноябре, ноябрю, ноябрём, ноя, нояб, нояб. | Календарный месяц 11. |
| december | Декабрь | декабрь, декабря, декабре, декабрю, декабрём, дек, дек. | Календарный месяц 12. |

### calendar_unit

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| day | День | день, дня, дней, дню, днём, дне, сутки, суток | Календарный день либо duration по роли; не всегда 24 часа. |
| week | Неделя | неделя, недели, неделю, недель, неделе, неделей, нед. | Календарная неделя либо 7-дневная длительность; различать. |
| month | Месяц | месяц, месяца, месяцев, месяцу, месяце, месяцем, мес, мес. | Календарный месяц либо срок; не всегда 30 дней. |
| quarter | Квартал | квартал, квартала, кварталов, квартале, кв. | Календарный квартал; не любой интервал 3 месяца. |
| year | Год | год, года, лет, году, годом, г. | Календарный год либо duration; не заменять 365 днями. |

### time_relation

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| previous | Предыдущий | предыдущий, предыдущая, предыдущее, предыдущие, прошлый, прошлая, прошлое, прошлые, предыдущего, предыдущем, предыдущему, предыдущую, прошлого, прошлом, прошлому, прошлую | Предшествующий календарный/контекстный интервал; не rolling без основания. |
| current | Текущий | текущий, текущая, текущее, текущие, этот, эта, это, эти, текущего, текущем, текущему, текущую, этом, этого, этому, эту | Текущий интервал по anchor или ссылка на выбранное состояние. |
| next | Следующий | следующий, следующая, следующее, следующие, будущий, будущая, будущее, следующего, следующем, следующему, следующую, будущего, будущем, будущему, будущую | Следующий календарный интервал; будущие операции не считать фактом. |

### year_reference

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| same | Год выбранного предыдущего периода | того же года, том же году, в том же году, тот же год, за тот же год | Явно сохранить год выбранного периода; не текущий автоматически. |

### metric

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| expenses | Расходы | расходы, расходов, расходам, расходами, траты, трат, потратил, потратила, потрачено, расход, расхода, расходу, расходе, тратам, тратами | Чистые расходы E=G−R; role expense, настройки loan mode; не все списания. |
| gross_expenses | Расходы до возвратов | расходы без вычета возвратов, расходы до возвратов | Валовые расходы G; без уменьшений; не оборот. |
| income | Доходы | доход, доходы, доходов, доходам, доходами, заработал, заработала, дохода, доходу, доходе | Доходы signed income; не все поступления. |
| difference | Разница доходов и расходов | разница доходов и расходов, доходы минус расходы | I−E; финансовый результат периода, не остаток. |
| refunds | Возвраты | возврат, возвраты, возвратов, возвращено | Positive expense без reimbursement по текущему predicate; строгий kind refund отдельно. |
| reimbursements | Компенсации расходов | компенсация расходов, компенсации расходов, возмещение расходов, возмещения расходов | Подтверждённое возмещение expense с соответствующей связью; не новый доход. |
| expense_reductions | Возвраты и компенсации | возвраты и компенсации, уменьшение расходов | Все уменьшения расхода, включая возвраты/компенсации; не складывать с составляющими повторно. |
| own_transfers | Собственные исходящие переводы | исходящие собственные переводы, переводы между своими счетами | Исходящие подтверждённые собственные нейтральные части; не обе стороны. |
| transfers | Сальдо переводов | сальдо переводов, поступления минус списания по переводам | Signed сальдо переводов; не gross turnover. |
| transfers_in | Входящие переводы | входящие переводы, поступления переводов | Положительные части transfer kinds; не income. |
| transfers_out | Исходящие переводы | исходящие переводы, списания переводов | Отрицательные части transfer kinds по абсолютной сумме; собственные могут входить. |
| loan_principal | Погашение тела кредита | погашение тела кредита, погашение основного долга | Подтверждённый погашенный principal; не остаток долга. |
| loan_payments | Все списания по кредиту | все списания по кредиту, выплаты по кредиту, кредитные платежи | Сумма отрицательных частей loan_payment; не только расход. |
| loan_costs | Затраты по кредиту | проценты комиссии и страховка по кредиту, затраты по кредиту | Подтверждённые проценты, комиссии, страховка по кредиту согласно predicate; не весь платёж. |
| fees | Комиссии | комиссия, комиссии, комиссий, комиссиям | Подтверждённые расходные fee parts; не любой банковский расход. |
| cash | Движение наличных | движение наличных, внесения минус снятия наличных | Signed внесение минус снятие наличных; не баланс наличных. |
| cash_in | Внесение наличных | внесение наличных, внесения наличных, внёс наличные, внесла наличные | Подтверждённые внесения; neutral, не доход. |
| cash_out | Снятие наличных | снятие наличных, снятия наличных, снял наличные, сняла наличные | Подтверждённые снятия; neutral, не покупка. |
| operation_count | Количество операций | количество операций, число операций, сколько операций | Distinct parent operations с подходящими частями; покупки требуют kind. |
| attention | Требуют внимания | требуют внимания, требующие внимания, операции для проверки | Distinct операции с reviewReasons; не число причин и не сумма. |
| turnover | Оборот по операциям | оборот по операциям, объем движений, сумма абсолютных движений | Сумма абсолютных движений частей; не доход/расход; обе стороны перевода могут войти. |
| unresolved | Неопределённые суммы | неопределенные суммы, сумма неразобранных операций, сумма с неопределенным финансовым смыслом | Абсолютная сумма unresolved parts; не доказанный расход/доход. |
| other_transfers_out | Исходящие другим людям | исходящие переводы другим людям, переводы третьим лицам | Исходящие transfer_out без own_transfer связи по текущему predicate; не автоматически оплата услуги. |
| budget | Бюджеты | бюджет, бюджеты, бюджета, бюджетов | Отдельный budget adapter; собственный период/scope/basis, не query metric. |

### grouping

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| time | Время | по времени, по дням, по неделям, по месяцам, по годам | Группировка по времени с разрешённой гранулярностью; не меняет период. |
| category | Категория | по категориям, по категории | Группировка по parent category; не merchant. |
| subcategory | Подкатегория | по подкатегориям, по подкатегории | Группировка по child category; missing отдельно. |
| account | Счёт | по счетам, по счёту | По account ID, не bank. |
| bank | Банк | по банкам, по банку | По банкам счетов; не получателям. |
| kind | Тип операции | по типам операций, по типу операции | По transaction kind; не role. |
| role | Аналитическая роль | по аналитическим ролям, по ролям | По финансовой роли terminal part, не category. |
| counterparty | Контрагент | по контрагентам, по контрагенту | По stable counterparty ID; не merchant. |
| merchant | Магазин | по магазинам, по магазину, по мерчантам | По canonical merchant; unknown отдельно. |
| operation | Операция | по операциям, отдельные операции | По parent operation; exact matching parts отдельно. |
| none | Без группировки | без группировки, общим итогом, одним итогом | Один общий итог, без группировки; не снять фильтры. |

### calculator

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| loan | Кредит | кредит, кредита, кредиту, кредитом, кредите, кредиты, заём, займ, займа | Базовый месячный кредит P/r/n/payment; не договорный график. |
| deposit | Вклад | вклад, вклада, вкладу, вкладом, вкладе, вклады, депозит, депозита, вкладах, вкладам, вкладами, депозиту, депозитом, депозите, депозиты | Месячный вклад P/r/n/capitalization; не банковские ежедневные начисления. |
| real_return | Реальная доходность | реальная доходность, доходность после инфляции, с учётом инфляции | Реальная доходность с инфляцией того же периода. |
| investment_change | Изменение инвестиций | изменение инвестиций, изменение стоимости инвестиции | Сценарное изменение стоимости вложения по заданным данным. |
| tax_by_rules | Налог по заданным правилам | налог по заданным правилам, расчёт налога | Налог по заданным ступеням и правилам; не установление действующей обязанности. |
| insurance_case | Страховой случай | страховой случай, расчёт страховой выплаты | Условная страховая выплата по данным договора/сценария; не гарантия. |
| savings_schedule | График накоплений | график накоплений, накопления с пополнениями | График накоплений с известными нерегулярными взносами. |
| loan_capacity | Кредит под заданный платёж | кредит под заданный платёж, сумма кредита по платежу | Обратный расчёт доступной суммы по платежу/r/n. |
| loan_term | Срок кредита | срок кредита, срок погашения кредита | Срок погашения при известной сумме/r/платеже. |
| savings_goal | Взнос к цели | взнос к цели, сколько откладывать к цели | Необходимый взнос к цели при known target/initial/rate/horizon. |
| goal_term | Срок достижения цели | срок достижения цели, когда накоплю | Срок достижения цели при known inputs. |
| refinance | Рефинансирование | рефинансирование, рефинансирования, рефинансировать | Сравнение будущих выплат от текущего остатка и новых условий. |
| affordability | Доступность покупки | доступность покупки, могу ли позволить покупку | Доступность покупки в сценарии с известными средствами и обязательствами. |
| reserve | Резерв | резерв, резерва, резерву, подушка безопасности, финансовая подушка, резервом, резерве, подушки безопасности, финансовую подушку, финансовой подушки | Финансовая подушка по расходам и сроку; не универсальная норма. |
| percentage | Процент от суммы | процент от суммы, процентное изменение | Процент от заданной базы. |
| secured_loan | Кредит с первоначальным взносом | кредит с первоначальным взносом, ипотека, автокредит | Кредит с первоначальным взносом и заданными издержками. |
| card_grace | Льготный период кредитной карты | льготный период кредитной карты, льготный период кредитки | Остаток к известному grace deadline, не вычисление условий банка. |
| income_stress | Сценарий снижения дохода | сценарий снижения дохода, снижение дохода | Сценарий снижения дохода, не прогноз. |
| debt_strategies | Очередность погашения долгов | очередность погашения долгов, порядок погашения кредитов | Сравнение стратегий погашения известных долгов. |
| cash_schedule | Платёжный календарь | платёжный календарь, кассовый план | Дневной план от известного opening и событий. |
| deposit_net | Чистый доход по вкладу | чистый доход по вкладу, вклад после налога и комиссий | Итог вклада с заданными налогами/комиссиями. |
| deposit_early_close | Досрочное закрытие вклада | досрочное закрытие вклада, пересчёт процентов при закрытии вклада | Досрочное закрытие по известным условиям. |
| savings_rate_change | Смена ставки накопительного счёта | смена ставки накопительного счёта, изменение ставки накопительного счёта | Начисление по двум заданным отрезкам и day-count. |
| deposit_or_prepay | Вклад или досрочное погашение | вклад или досрочное погашение, сравнение вклада с досрочным взносом | Сценарий вклад против досрочки, сравнимые условия. |
| deposit_bond | Вклад и облигации | вклад и облигации, сравнение вклада и облигаций | Сравнение заданных выплат вклада и облигаций; не котировка. |
| cash_runway | Накопления без дохода | накопления без дохода, на сколько хватит накоплений | Срок на известных накоплениях и расходах. |
| rent_increase | Повышение аренды | повышение аренды, рост аренды | Сценарий изменения аренды; не двойной учёт текущей аренды. |

### format

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| chart | График | график, графики, графика, графиков, графику, диаграмма, диаграммы, диаграмму, диаграмм, диаграмме, чарт, графике, графиками, графикам, графиках, диаграммой, диаграммами, диаграммах | График совместимых фактов, не изменение расчёта. |
| table | Таблица | таблица, таблицы, таблицу, таблицей, табличка, табличку, таблицам, таблицами, таблицах, таблице | Табличное отображение, не изменение scope. |
| number | Число | число, числом, одним числом, только итог, только сумму | Краткое точное число с существенными оговорками. |
| operations | Операции | список операций, операции списком | Открыть разрешённую выборку операций, не правка. |
| text | Объяснение | текстом, словами, кратко, подробно, объяснением | Текст/объяснение, не подмена вычисления. |

### action

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| capabilities | Возможности анализатора | что ты умеешь, что ты умееш, что ты умешь, какие у тебя возможности | Справка о реально доступных возможностях. |
| read | Показать | покажи, покажите, выведи, выведите, отобрази, отобразите | Чтение/выборка; не изменение. |
| calculate | Посчитать | посчитай, посчитайте, рассчитай, рассчитайте, вычисли | Сценарный вычислитель либо агрегирование по контексту. |
| compare | Сравнить | сравни, сравните, сопоставь, сопоставьте | Сравнение двух или более явно связанных объектов/периодов. |
| explain | Объяснить | объясни, объясните, что значит, что означает, что такое | Понятие/объяснение фактов; не автоматически вместо requested read. |
| clear | Снять условие | убери условие, сними условие, очисти фильтр, убрать ограничение | Явное снятие конкретного ограничения; не EXCLUDE. |
| current | Текущие условия | текущие условия, выбранные фильтры, условия на экране | Взять актуальное значение UI либо текущий период по роли. |
| keep | Сохранить условия | оставь прежними, не меняй условия, не меняя условий, остальное сохрани | Сохранить существующий параметр; не придумать недостающий. |
| new | Новая задача | новая задача, новый вопрос, другая тема | Новая задача с актуальными globals, без старого частного scope. |
| reference | Предыдущий результат | предыдущий результат, прошлый расчёт, вернись к расчёту | Ссылка на разрешённый прошлый результат/вариант. |
| propose | Подготовить изменение | подготовь изменение, предложи правило, предложи бюджет | Подготовить предложение, не commit. |

### financial_term

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| card | Банковская карта | карта, карты, карту, картой, карте, картам, картами, картах | Платёжная карта, кредитная/дебетовая определяется фактом; не счёт всегда один-к-одному. |
| principal | Сумма / тело кредита | сумма кредита, тело кредита, основной долг | Тело кредита: непогашенная сумма; погашение тела — другой факт. |
| rate | Годовая ставка | ставка, ставки, ставку, ставкой, годовая ставка, процентная ставка | Ставка: единица/период должны быть установлены. |
| term | Срок | срок, срока, сроку, сроком, сроке | Срок: длительность, а не дата исполнения без anchor. |
| payment | Платёж | платёж, платежа, платежу, платежом, платежи, платежей, платежам, платежами, платежах | Платёж: сумма/событие, не только проценты. |
| interest | Проценты в деньгах | проценты за весь срок, сумма процентов, процент | Проценты: денежная плата или начисление; знак и роль по фактам, не % ставка. |
| interest_rate | Процентная доля | процент, процента, процентов, процентная доля | Процентная ставка в заданном периоде; не сумма процентов. |
| prepayment | Досрочное погашение | досрочный платёж, досрочные платежи, досрочное погашение, досрочка | Досрочное погашение известной части долга; стратегия/дата отдельно. |
| capitalization | Капитализация | капитализация, капитализации, капитализацию, капитализацией, капитализациею, капитализациях | Добавление процентов к базе вклада; false не missing. |
| transfer | Перевод | перевод, переводы, переводов, переводам | Перемещение средств, роль не выводится из направления. |
| balance | Остаток на дату | остаток, остатка, остатки, баланс, баланса | Остаток на конкретную дату; не I−E или оборот. |
| inflow | Поступление денег | поступление, поступления, зачисление, зачисления | Положительное движение; не обязательно доход. |
| outflow | Списание денег | списание, списания, списано | Отрицательное движение; не обязательно расход. |
| cash | Наличные | наличные, наличных, наличными | Наличные средства/движение, не подтверждённый наличный баланс. |
| inflation | Инфляция | инфляция, инфляции, инфляцию, инфляцией | Изменение общего уровня цен; не личный рост среднего чека. |
| insurance | Страхование | страховка, страховки, страхование | Условие/премия/покрытие страхования; не гарантированная выплата. |
| counterparty | Сторона операции | контрагент, получатель, плательщик | Идентифицированная сторона операции; не торговая точка. |
| profit | Прибыль | прибыль, прибыли, прибылью | Прибыль/результат требует определения базы; не баланс, выручка или guaranteed return. |
| diversification | Диверсификация | диверсификация, диверсификации, диверсификацию, диверсификацией | Распределение риска между активами; не гарантия. |

### statistic

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| sum | Сумма | сумма, суммы, сумму, суммарно, всего | Сумма выбранной метрики/частей; не count. |
| count | Количество | количество, количества, число, числа | Количество уникальных единиц заданного типа; не parts count по умолчанию. |
| mean | Среднее | среднее, средняя, средний, в среднем | Среднее с указанным знаменателем: операция/покупка/день/месяц. |
| median | Медиана | медиана, медианы, медиану, медианный | Медиана выбранной выборки, не среднее. |
| minimum | Минимум | минимум, минимальный, наименьший, самый маленький | Минимум наблюдений; пустая выборка null. |
| maximum | Максимум | максимум, максимальный, наибольший, самый большой | Максимум наблюдений; пустая выборка null. |

### operator

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| strict_lower | Строго больше | строго больше, больше, свыше, более, > | Строго нижний порог: GT, равенство не проходит. |
| strict_upper | Строго меньше | строго меньше, меньше, менее, < | Строго верхний порог: LT, равенство не проходит. |
| inclusive_lower | Не меньше | не меньше, не менее, от, >= | Включающий нижний порог GTE. |
| inclusive_upper | Не больше | не больше, не выше, не более, до включительно, <= | Включающий верхний порог LTE. |
| equal | Равно | ровно, равно, = | Равенство EQ по типизированной величине. |
| range | Диапазон | от до, между, в диапазоне | Диапазон с явно разрешёнными границами. |

### negation

| Existing key | Понятие | Действующие формы (из исходника) | Смысл и ограничения |
|---|---|---|---|
| not | Отрицание | не | Отрицание только соответствующего узла AST, не всего сообщения. |
| without | Без | без | Исключение указанной области/объекта; не clear. |
| except | Кроме | кроме, исключая | Исключить из установленного множества; проверить область. |
| inclusive | Включая границу | включительно | Включённая граница или явное включение элемента по роли; не отмена всех exclusions. |

## 6. Дополнительное наполнение: 122 кандидатов смысловых записей

Кандидатные labels/forms ниже не являются approved runtime aliases. Some extend existing keys rather than new concepts. Map to actual supported capabilities; do not duplicate IDs. Context and negative distinctions mandatory. New concepts without actual adapter remain explicit capability gap. Existing forms and definitions §5 are preserved.

| Candidate concept ID | Понятие | Кандидаты выражений | Условие разрешения | Не эквивалентно | Целевой consumer |
|---|---|---|---|---|---|
| metric.debit_total | Все списания | списания, ушло со счетов, все дебетовые движения | physical negative terminal parts; scope/inclusion explicit | expenses, turnover; «сколько потратил» not debit | READ signed debit, verify adapter |
| metric.credit_total | Все поступления | поступило на счета, зачисления, входящие деньги | physical positive terminal parts | income, refunds; «заработал» not all credits | READ signed credit, verify adapter |
| metric.balance | Подтверждённый остаток | баланс, сколько на счету, остаток денег | snapshot or opening+complete physical flow; as_of | difference, available credit, turnover | BALANCE conditional |
| metric.free_cash | Свободные деньги | свободный остаток, сколько могу потратить | known available funds less confirmed obligations/reserve/horizon | net flow, budget remaining | BALANCE+DERIVE conditional |
| metric.net_flow | Чистый денежный поток | приток минус отток, сальдо движений | signed physical movements within scope; own transfer handling by scope | difference, bank balance | READ+DERIVE |
| metric.purchase_count | Количество покупок | сколько раз покупал, число покупок | distinct parents kind purchase, scope/parts | operation_count including transfers | READ count |
| metric.average_purchase | Средний чек | средняя покупка, чек в среднем | approved gross/net purchase definition and count | mean all operations, per calendar day | AGG+DERIVE |
| metric.daily_mean | Средние расходы в день | трачу в сутки, в среднем за день | expenses / calendar days including zero days; coverage | average purchase, active-day mean | DERIVE |
| metric.active_day_mean | Средние расходы в активный день | в дни покупок, за день когда тратил | sum / days with defined qualifying activity | calendar day mean | DERIVE conditional |
| metric.monthly_mean | Среднее за месяц | ежемесячно в среднем, среднемесячные | comparable covered months/explicit denominator | 3-month total, current month-to-date | DERIVE |
| metric.share | Доля | часть от общего, удельный вес | part/whole same metric/scope/period, unit percent | change percent, percentage points | DERIVE |
| metric.absolute_change | Абсолютное изменение | на сколько больше, разница в рублях, прирост суммы | target-base; sign preserved | relative change, current level | COMPARE |
| metric.relative_change | Относительное изменение | на сколько процентов выросло, темп роста | (target-base)/base when approved base>0 | share, percentage points | COMPARE |
| metric.percentage_points | Процентные пункты | п.п., процентных пунктов | difference of two percent-valued facts | relative percent change | DERIVE |
| metric.frequency | Частота покупок | как часто, чаще, реже | count / explicit comparable time interval; separate count | expense amount, subscription proof | AGG+DERIVE |
| metric.expense_contribution | Вклад в изменение расходов | за счёт чего выросли траты, что дало рост | group Δ within same partition; exact total | cause of behavior, item-price inflation | ANALYZE |
| metric.frequency_check_decomposition | Вклад частоты и среднего чека | чаще покупаю или чек выше | exact decomposition N60, comparable gross purchase sums/counts | proof of external price growth | DERIVE N60 |
| metric.cashback | Кэшбэк | кешбек, возврат бонусами, cashback | confirmed cashback kind; current default income | purchase refund; points not booked money | READ kind |
| metric.reversal | Отмена операции | сторно, отменили платёж | confirmed reversal with original role/sign, own date | refund type, delete transaction | EVIDENCE+READ |
| metric.loan_balance | Остаток долга | сколько ещё должен, остаток кредита | verified balance/schedule or user scenario; not derived from payments alone | principal paid, credit limit | BALANCE conditional |
| metric.loan_overpayment | Переплата | сколько сверху заплачу, переплата по кредиту | modeled total paid minus principal; fees separate as appropriate | actual expense contribution, full payment | CALC |
| metric.loan_interest | Проценты по кредиту | процентов заплатил, начисленные проценты | confirmed interest part or modeled interest fact; clarify actual/scenario | annual rate, fees | READ/CALC |
| metric.loan_accounting | Учёт кредитного платежа | учёт всего платежа, только проценты комиссии страховка | actual setting account override > global; read only unless explicit proposal | annuity/differentiated | server settings |
| metric.budget_remaining | Остаток лимита | сколько осталось по бюджету, ещё можно по лимиту | budget L-used, own scope; may negative | bank balance, free cash | BUDGET |
| metric.budget_overrun | Превышение бюджета | перерасход, вышел за лимит | max(used-limit,0) | all expenses, negative budget balance | BUDGET |
| metric.budget_forecast | Прогноз бюджета | хватит ли лимита, сколько выйдет к концу | supported pace scenario with elapsed days/coverage | guaranteed future spend | BUDGET |
| metric.reserve_months | Срок финансовой подушки | на сколько хватит, запас на месяцев | known savings / monthly expense basis; positive denominator | net flow, universal reserve size | CALC cash_runway |
| metric.savings_target | Цель накопления | накопить, отложить к дате | target/initial/horizon/rate; scenario not actual balance | automatic transfer, guaranteed return | CALC |
| metric.savings_shortfall | Недостаток до цели | сколько не хватает, недостающая сумма | max(target-verified projected amount,0) | budget overrun | DERIVE |
| metric.recurring | Регулярные платежи | повторяющиеся, ежемесячные списания | confirmed schedules or pattern candidates; label evidence | confirmed subscription from one row | ANALYZE recurring |
| metric.subscription | Подписка | автоплатёж, подписочный сервис | verified recurring subscription or candidate explicitly labelled | all regular payments, automatic cancel | ANALYZE/EVIDENCE |
| metric.spend_stability | Стабильность дохода/расходов | стабильно ли, колебания по месяцам | comparable fully covered monthly sample, disclosed range/statistic | guaranteed future income | AGG N56 |
| metric.unusual_spend | Необычный рост | аномальные траты, нетипичный расход | personal baseline/threshold, comparable periods; hypothesis | fraud, proof of price rise | ANALYZE N58 |
| metric.refund_remainder | Невозвращённая часть покупки | частичный возврат, сколько ещё не вернули | original refundable amount minus valid allocations; expected refund only with evidence | debt receivable from any purchase | EVIDENCE N59 |
| metric.net_deposit_return | Чистая доходность вклада | после налога и комиссий, на руки | known modeled gross return minus known costs, same horizon | advertised rate, unknown taxes=0 | CALC deposit_net |
| concept.rate_nominal | Номинальная годовая ставка | годовых, номинальная ставка | declared annual rate, not monthly/effective | amount of interest, APR/ПСК | CALC literal resolver |
| concept.rate_monthly | Месячная ставка | в месяц, ежемесячный процент | monthly rate only when explicitly attached to rate | annual rate / duration | literal resolver |
| concept.rate_effective | Эффективная доходность | эффективная ставка, с капитализацией в годовом выражении | defined annualization with compounding/horizon/fees, supported method only | nominal rate, guaranteed return | CALC conditional |
| concept.rate_zero | Нулевая ставка | 0%, беспроцентный | explicit zero valid; fees may exist | unknown rate, no costs guaranteed | CALC |
| concept.early_repay_term | Досрочка с сокращением срока | уменьшить срок, оставить платёж | strategy reduce_term in prepayment context | new shorter contractual term without extra | CALC loan |
| concept.early_repay_payment | Досрочка с уменьшением платежа | снизить платёж, оставить срок | strategy reduce_payment in prepayment context | new rate, lower total cost automatically | CALC loan |
| concept.capitalization_false | Без капитализации | проценты отдельно, без реинвестирования | explicit false, not missing boolean | no interest | CALC deposit |
| concept.credit_grace | Льготный период | грейс, беспроцентный период | known contractual dates and eligible amounts | universal 50/100-day rule, zero fees | CALC card_grace |
| concept.cashflow_accounting | Денежный режим учёта | весь платёж расход, cashflow | existing user/account setting or explicit temporary scenario | physical balance, annuity | settings/proposal |
| concept.economic_accounting | Экономический режим учёта | расход только проценты комиссии страховка, economic | existing mode; principal neutral when known | different loan payment type | settings/proposal |
| concept.obligations | Обязательства | обязательные платежи, что предстоит оплатить | confirmed amounts/due dates or user scenario, distinguish estimates | all recurring candidates, expenses role | READ/CALC cash_schedule conditional |
| concept.reserve | Резерв | подушка безопасности, запас денег | available savings for specified contingency; target separate | credit limit, historical flow | CALC reserve |
| concept.budget_basis | Методика бюджета | валовый лимит, чистые расходы по бюджету | stored gross/net basis and limit version | ordinary category total | BUDGET |
| entity.part | Часть операции | позиция покупки, часть платежа, разбивка | terminal effective part; parent count distinct | new bank transaction, source observation | READ/EVIDENCE |
| entity.source_observation | Исходная запись банка | строка выписки, исходный импорт | immutable observation; canonical transaction separate | duplicate merely by amount | EVIDENCE |
| entity.category_parent | Родительская категория | основная категория, раздел расходов | owned parent ID with children; role constraints | any semantic alias auto-creates category | SCOPE |
| entity.category_child | Подкатегория | дочерняя категория, вложенная категория | owned child ID and parent path | same name under other parent | SCOPE |
| entity.unknown_category | Без категории | не распределено, пустая категория | missing category; known expense still included | unknown financial role | REVIEW/READ |
| entity.unknown_role | Неопределённый смысл | непонятный перевод, неизвестно доход или расход | unresolved role or part; explicit uncertainty | missing category, all debits expense | REVIEW |
| entity.merchant_vs_counterparty | Магазин и контрагент | торговая точка, получатель, отправитель | separate dimensions; direction and confirmed identities | merchant automatically counterparty | SCOPE/EVIDENCE |
| entity.possible_duplicate | Возможный дубль | похожая операция, повтор выписки | candidate vs confirmed duplicate, provenance | automatic merge because equal amount | REVIEW |
| entity.review | Проверка операций | разобрать, требует внимания, проверить назначение | existing queue and reason(s), scope; no implied write | auto distribution, generic error | REVIEW |
| entity.classification | Распределение категорий | разнести, распределить, классифицировать покупки | existing classifier scope/status/explicit launch | determine role or create all categories | INTERFACE |
| entity.rule_current | Применение к существующим | похожим операциям, старые записи, сейчас | fixed selected history preview | future rule automatically | CHANGE |
| entity.rule_future | Личное правило | запомни для будущих, впредь, всегда | future-only proposal, explicit history separately | global classifier rule | CHANGE |
| entity.temp_group | Временная группа | разбей на нужное и ненужное, личное и рабочее | analytical criterion, unknown residual, no writes | persistent category, role | READ+DERIVE |
| entity.coverage | Охват данных | не хватает выписки, неполный период | verified account/date coverage evidence, unknown distinct | zero activity means missing statement | COVERAGE |
| time.today | Сегодня | сегодняшние, за сегодня | reference_time in user timezone; operation dates by policy | last 24 hours | TIME |
| time.yesterday | Вчера | за вчера, вчерашние | previous calendar day | last 24 hours | TIME |
| time.day_before_yesterday | Позавчера | за позавчера | calendar day anchor-2 | last 48 hours | TIME |
| time.rolling | Скользящий период | последние N дней, за N суток | explicit rolling vs calendar semantics, approved bounds | previous calendar month | TIME |
| time.completed | Завершённые периоды | прошлые полные, завершившиеся, без текущего | calendar boundaries excluding unfinished interval | last N rolling months | TIME |
| time.mtd | С начала месяца | этот месяц, с первого числа по сегодня | current calendar month to reference anchor per policy | full future month | TIME |
| time.same_elapsed | Сопоставимая часть месяца | за те же дни прошлого месяца, столько же дней | matched elapsed interval, short-month handling disclosed | full previous month | TIME |
| time.weekday | Будни | рабочие дни, понедельник–пятница | calendar weekdays; actual working holidays only if supported | personal work schedule | TIME |
| time.weekend | Выходные | суббота и воскресенье | calendar weekend; actual holiday calendar separate | all nonworking days by law | TIME |
| time.season | Сезон | летом, осенью, зимой, весной | calendar season/year; winter crosses year; ambiguity resolve | rolling three months | TIME |
| time.operation_date | Дата операции | когда купил, дата покупки, совершения | effective operation date with precision | posted or import date | TIME/EVIDENCE |
| time.posted_date | Дата проводки | проведено банком, дата списания по выписке | posted date if actual field; ambiguous debit date resolved | operation date fallback | TIME/EVIDENCE |
| time.import_date | Дата импорта | когда загрузил выписку, после импорта | import event timestamp if supported | transaction date | EVIDENCE |
| time.event_anchor | Период до/после события | до смены работы, после переезда | confirmed event date or ask; comparative durations | inferred personal event from bank data | TIME |
| time.through_inclusive | Включительная конечная дата | по 31 число, включительно | inclusive date-only boundary, compile equivalent | strict before | TIME |
| time.before_strict | До даты/времени | раньше, до, перед | strict when explicit; ambiguous colloquial до policy | through inclusive | TIME |
| time.after_strict | После даты/времени | позже, после 22:00 | strict boundary, unknown time not midnight | >= automatically | TIME |
| logic.and | Совместные условия | и, одновременно, при этом | AND only same required predicates; same dimension list may be OR | word и always AND | AST |
| logic.or | Альтернативы | или, либо, хотя бы одно | OR scope, union without duplicate parts | exclusive XOR unless explicit | AST |
| logic.correlated | Связанные пары | продукты в одном банке и транспорт в другом | OR of AND branches, keep pairing | flat IN across both dimensions | AST |
| logic.remove | Снять фильтр | убери ограничение, больше не фильтруй | REMOVE/CLEAR targeted existing condition | EXCLUDE named thing | CONTEXT |
| logic.exclude | Исключение из расчёта | без, не учитывай, кроме | NOT scoped predicate, no persisted write | delete operation, clear filter | AST/CONTEXT |
| logic.include | Явно добавить | включи ещё, также учитывай | ADD/SET supported target; preserve other conditions | clear all filters, persistent inclusion | CONTEXT |
| logic.only | Только указанное | лишь, исключительно, только | scope restriction on relevant dimension; no unrelated clear | all old filters reset | AST |
| logic.all | Все | по всем, целиком, без ограничения по категории | explicit scope cleared only specified dimension, still access/inclusion | all users, full historical coverage guarantee | SCOPE |
| logic.aggregate_threshold | Условие на итоге | магазины где больше N, категории выросли на N% | HAVING grouped result after compute | individual operation WHERE | REPORT |
| logic.top | Ранжирование | топ, крупнейшие, самые дорогие | metric + direction + N + tie policy; total before limit | sort by wrong metric | SORT |
| logic.approx | Приблизительность | около, примерно, порядка | approved tolerance or ask; disclose range | strict equality, invent arbitrary threshold | FILTER |
| logic.missing | Нет значения | без категории, не указан контрагент | IS_MISSING field; unknown vs false/zero | NOT equals arbitrary value | AST |
| logic.exists | Значение присутствует | с категорией, есть контрагент | EXISTS/known per field, supported domain | nonzero amount or confirmed role automatically | AST |
| context.previous_result | Предыдущий результат | тот расчёт, эти операции, как выше | authorized handle and revision; ambiguous target ask | all history or arbitrary IDs | CONTEXT |
| context.new_topic | Новая задача | теперь доходы, другой вопрос | new if independent goal; preserve applicable globals only | blind reset on every теперь | CONTEXT |
| context.cancel | Отмена | отмени, не надо, передумал | cancel pending/proposal; committed change needs undo | pretend rollback on unknown receipt | CONTEXT |
| context.variant | Выбор варианта | первый вариант, аннуитетный, второй | authorized result option and compatibility | new calculation silently with changed parameters | CONTEXT |
| context.no_ai | Без ИИ | без модели, только сервером | no model calls incl explanation; complete local only | bypass validation or quota | routing |
| context.no_write | Без изменений | не меняй, просто покажи, только расчёт | read/scenario only; no proposal commit or classifier start | automatic write from same words | authority |
| action.review_open | Открыть проверку | перейди к проверке, покажи неразобранные | existing UI scope only if supported | write or classifier run | INTERFACE |
| action.classification_start | Запуск распределения | запусти распределение, разнеси категории | explicit existing job launch/confirmation, actual scope | automatic paid action from informational question | INTERFACE |
| action.audit | Проверить назначения | найди странные категории, проверь правила | read evidence/conflicts/candidates, not corrective write | model says wrong means confirmed error | READ/EVIDENCE |
| action.temporary_group | Предложить аналитические группы | раздели на обязательные и необязательные, сам выбери | delegated temporary criterion, disclose unknowns | persist categories or roles | ANALYZE |
| action.propose_rule | Предложить правило | запомни, применяй впредь | existing proposal + explicit future scope | global learning or retrospective apply | CHANGE |
| action.compare_versions | Сравнить до/после | как изменилось после импорта, после разбора | same scope with actual historical facts/revisions | reconstruct unknown old snapshot | COMPARE |
| action.recalculate | Пересчитать | обнови расчёт, посчитай снова | same verified intent current revision, access checks | repeat paid job, old cache current | READ/CALC |
| action.explain_method | Как рассчитано | почему такая сумма, покажи формулу | verified fact/method/source explanation; distinguish cause vs data | new invented arithmetic or context reset | EXPLAIN |
| action.forecast | Прогноз | сколько будет, к концу месяца, если | supported scenario and inputs; no guarantees | actual future data | CALC/BUDGET |
| action.unsupported | Ограничение возможности | нет инструмента, не хватает данных | server distinguishes capability/data/technical; never model whitelist | all unknown = unrelated | outcome |
| unit.rub | Рубли | ₽, руб., рублей, р, рубли | exact RUB units in money role; р alone ambiguous | rate or thousands automatically | literal resolver |
| unit.thousands | Тысячи | тыс., тыщ, тысяч, к, k | contextual multiplier 1000, exact decimal parsing; k/к only numeric adjacent | merchant name or unknown currency | literal resolver |
| unit.millions | Миллионы | млн, миллион, лям | contextual multiplier 1000000, amount role | term or count without context | literal resolver |
| unit.percent | Процент | %, проц., процентов | rate/ratio/relative change role, explicit basis | RUB interest paid, percentage points | literal resolver |
| unit.duration_months | Месяцы срока | мес., месяца, год(а) срока | convert years to months only supported duration context | calendar reporting period, rolling days | literal resolver |
| unit.currency_native | Исходная валюта | доллары, евро, USD, EUR | native nominal separate booked RUB, verified conversion only | currency guess from merchant country | literal resolver |
| alias.food | Еда | жрачка, хавчик, питание, пожрать | candidate semantic group, actual categories and explicit context; not one global ID | продукты alone or restaurants alone | catalog resolve |
| alias.spend | Разговорные расходы | бабки ушли, деньги улетели, просадил, слил | candidate expenses or physical outflow, detect transfer/investment context | every debit=expense | semantic frame |
| alias.income | Разговорный доход | заработок, заработал, получил зарплату | candidate income; «получил» alone may be credit/refund | all inflows | semantic frame |
| alias.savings | Накопления | заначка, отложенные деньги, накопил | verified stored/declared savings or flow toward goal; distinguish actual balance | income minus expense as existing savings | semantic frame |
| alias.credit | Кредитные слова | кредитос, займ, заём, ипотека | loan concept, contract type/actual vs scenario resolved | credit card purchase or installment always loan_payment | semantic frame |
| alias.transfer | Перевод | скинул, перекинул, отправил, перевёл | transfer direction/recipient/own identity candidates; role unknown unless evidence | gift/payment/expense inferred solely from verb | semantic frame |
| alias.expensive | Дорогие | крупные, жирные, большие траты | threshold explicit, delegated criterion or ask; not preset universal sum | strict amount > arbitrary threshold | semantic frame |
| alias.necessary | Обязательные | необходимые, без чего нельзя, не трогай | user criterion or temporary disclosed scenario; don't infer necessity from name | objective personal value, persisted category | semantic frame |

## 7. Практические коллизии и противоположные примеры

| Выражение | Правильно | Неправильно |
|---|---|---|
| «Сколько бабла ушло на жрачку» | Expense candidate + clarify/resolve food group by actual catalogue | Always groceries, all debits |
| «Сколько денег пришло» / «сколько заработал» | Physical credit vs income | Same metric always |
| «Сколько осталось?» | Budget, account, debt, scenario according to reference; ask if multiple | Always I−E |
| «Определи сам категории» | Existing classifier/explicit launch or review | New model writes categories |
| «Что значит категория?» | Glossary/actual product help | Run categorization |
| «Сколько выплатил по кредиту» / «сколько расход по кредиту» | loan_payments vs effective expense accounting | Same amount regardless settings |
| «Сколько процентов заплатил» / «под 18 процентов» | Money interest vs rate | Parse both as percent |
| «Убери такси из фильтра» / «исключи такси» | CLEAR/REMOVE vs EXCLUDE | Same patch |
| «Не удаляй, исключи из расчёта» | read-only predicate | mutation |
| «По магазинам» / «в магазине» | grouping vs entity selection | same action |
| «На сколько выросло» / «на сколько процентов» | absolute vs relative | percent points automatically |
| «Дороже 2000» / «от 2000» | GT vs GTE | same boundary |
| «За прошлый месяц» / «последние 30 дней» | calendar vs rolling | same interval |
| «До 31» / «по 31» | explicit/policy boundary | silently same inclusive |
| «В октябре, проведено в ноябре» | two date constraints | overwrite operation period |
| «Кафе» in two branches | actual parent paths, user chooses | merge by label |
| «Яндекс» / «Яндекс Go» / «Яндекс Драйв» | confirmed profile and actual service context | taxi all Yandex |
| «Самокат» | merchant, possible category candidate | auto create counterparty |
| «Неопределённая операция» / «без категории» | role unknown vs category missing | exclude known expense |
| «Проверь дубли» | evidence/candidates, no mutation | delete identical rows |
| «В будущем» / «все старые тоже» | separate rule and historical preview | one implicit bulk action |
| «Деньги на 4 месяца» | duration fact | 400% without separate definition |
| «Покупаю реже, но трачу больше» | count AND spend change by comparable scope | top spend alone |
| «Без ИИ» | complete local or honest limit | secretly call explanation model |

## 8. Definitions, examples and policy register

For every supported concept route simple complete qualitative question through reviewed definition. Reuse financial-explanations.ts/information.ts rather than dozens of exact sentences. Compound read + explain retains both goals; numeric questions/calculations go through calculators; user-specific facts read server; current facts use supported official sources. Example qualitative definitions for all existing financial_term and 27 calculator kinds in §§5–6 + financial-tool-registry (full inputs/output). Approved policy register includes references to global UI, credit mode override, financial basis, explicit exclusions, time defaults, ranking, missing fields, two loan payment variants, approved date precision. Proposed policies (e.g. definition of average check, approximate tolerance, ambiguous calendar words, temporary subjective criteria) marked candidate until reviewed; not automatically applied from dictionary. 
Error concepts mapped from open-query contract and existing safe codes: LANGUAGE_GAP, COMPOSITION_GAP, CAPABILITY_GAP, DATA_GAP, POLICY_UNRESOLVED, CONTEXT_GAP, INVALID_MODEL_OUTPUT, CONDITION_LOST, ENTITY_AMBIGUOUS, MISSING_REQUIRED_INPUT, DATA_REVISION_CHANGED, DELIVERY_UNKNOWN, BUDGET_EXCEEDED, ACCESS_DENIED, RESULT_MISMATCH. Not financial concepts and not user-visible raw technical code. Map error stage and recovery, never generic "not finance". 
Product help concepts map to actual enabled UI: review, classify, how calculated, open operations, settings loan accounting, rules, budgets, category tree. Never promise unavailable actions or arbitrary links.

## 9. Population and change workflow

System additions: owner reviews semantic definition, source, role/context, contrasts, affected consumers and scope; create generalized candidate; collision check against all families, existing exact forms, personal catalogue fixtures and financial meanings; tests original synthetic equivalents + independently written paraphrases + opposite meanings; check local/weak/strong same canonical task, no weaker protections; version change, regenerate lexicon.md using existing generator, update relevant contract/docs/coverage/incident, rollback compatible. 
Personal aliases/rules: user explicit confirmation via existing workflows, owner-scoped, catalogue revision, target role and stable ID. A personal correction never becomes system-wide alias or merchant rule. Do not auto-train on user responses. 
Monitoring: safe events only (coarse unknown family, ambiguity, conflict, failed stage). No raw unknown private word, full dialogue, merchant, amount or raw model output in admin/GitHub. Owner recreates synthetic examples. See analyzer-quality-monitoring. Do not make dictionary additions directly from feedback without review. 
No paid model calls to resolve ordinary exact dictionary matches; model not needed for known definitions. Do not implement exhaustive typo list or phrase whitelist. General morphology and compositional grammar only when proven safe. Candidate aliases may be valid only in context; dictionary entries are not instructions. 

## 10. Acceptance specification (NOT_RUN)

LX01 all existing family/key stable and no duplicate canonical identity; LX02 exact known form; LX03 scoped morphology; LX04 ambiguous same family returns candidates; LX05 same word across roles not global replacement; LX06 fuzzy permitted only existing limits; LX07 no fuzzy short/date/number/operator/negation/name; LX08 exact reserved form not fuzzy into another family; LX09 preserve negation/source spans; LX10 money scale slang contextual; LX11 zero and false not missing; LX12 monthly vs annual rate; LX13 calendar vs rolling; LX14 bank time vs profile timezone; LX15 two date bases; LX16 strict vs inclusive threshold; LX17 AND/OR paired branches; LX18 group vs selection vs HAVING; LX19 clear vs exclude; LX20 context reference vs new topic; LX21 user same-name categories under distinct parents; LX22 renamed/deleted entity stale resolution; LX23 merchant vs counterparty, Samokat; LX24 no role guessed from transfer name; LX25 cashback vs refund; LX26 actual full loan payment vs effective expense with override; LX27 balance vs flow; LX28 calendar mean vs purchase mean; LX29 new concept without capability honest limit; LX30 custom formula typed and units; LX31 complete known glossary question local; LX32 compound glossary+calculation not swallowed; LX33 unknown meaningful fragment blocks local; LX34 no AI when explicit and complete; LX35 personal rule no global learning; LX36 privacy-safe telemetry; LX37 dictionary version cache invalidation; LX38 generated documentation matches source; LX39 independent unseen expressions not test phrases; LX40 no extra calls/cost from exact matches; LX41 active P2 exclusion from feature expansion; LX42 all 279 active tasks and 30 dialogues mapped through concept+registry (not question whitelist). 
Record expected and actual lexeme match, semantic role, coverage, candidate AST, resolved IDs in protected synthetic fixtures, capability and result, route, actual calls, time/cost. Distinguish ambiguity correctly surfaced vs false rejection. Check FM/FL/CR/OQ/QM and catalog tests. No production guarantee until actual implementation and evaluation.

## 11. Implementation map and remaining decisions

Extend existing lexicon.ts/Lexeme/resolveLexeme; existing generator; financial-explanations.ts/next/information.ts; existing local parser/period/weekday/source-literal/intent/task-context; server catalog resolvers and registry. Financial method remains finance-core; actual loan mode from settings; UI classifier/review reuse. No parallel runtime glossary or classifier. Candidate additions require exact source audit, collision check, approved definitions, versioned schema and actual implementation; do not copy all candidate aliases into runtime unconditionally. Full PDF and deployed SHA still to verify. 
Before changing code, decide which new semantic families to add vs extend existing (no duplicating metric/calculator keys), exact wire/metadata schema, approved defaults and typo policy, projection size, performance limits. This document contains the inventory + candidate concept map, not all accepted linguistic variants. No model selection, live model calls, code modifications, tests or deployment in this step. Next: choose weak/strong model candidates and independent pilot, then prompts using closed semantic schema and privacy-safe projection, not full catalogue questions.

## 12. Обязательное лингвистическое покрытие всех справочников

[Языковое покрытие всех справочников](dictionary-language-coverage-20261203.md): 147 существующих записей с исходными 711 формами и детерминированными typo-test примерами где допустимо; 122 кандидата с 719 дополнительными выражениями (не утверждённые aliases, не уникальное число слов). Прорабатывать падежи/число/род/глагольные формы, синонимы, сокращения, сленг, опечатки, коллизии и противоположные значения во всех 12 логических справочниках, включая help, errors, actions, UI и settings. Machine IDs/enums exact, пользовательские имена/числа/даты/операторы/отрицания не исправлять fuzzy. LC01–LC35, coverage by concept/role, independent holdout; не утверждать исчерпывающий список русского языка. Не включать кандидаты в runtime без контекстной проверки.
