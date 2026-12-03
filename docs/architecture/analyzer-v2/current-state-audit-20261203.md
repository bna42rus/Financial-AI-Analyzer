# CashNeuro — аудит текущего Анализатора относительно целевой архитектуры

Дата: 03.12.2026. Состояние: статический аудит исходников и имеющихся свидетельств, без изменений runtime.
Базовый SHA: [4936ef68da5e0676ce14000fc55c385848bb510b](https://github.com/bna42rus/Financial-AI-Analyzer/tree/4936ef68da5e0676ce14000fc55c385848bb510b), рабочая ветка feature/analyzer-context-ui-20261124, открытый PR #57. Документация находится в PR #58. Реальный установленный Staging SHA в этом сеансе не получен. Не считать его совпадающим с GitHub.

Читать вместе с [целевой архитектурой](target-architecture-20261203.md), [контрактами](contracts.md), [приёмкой](acceptance-20261202.md), [инцидентами](incident-log.md), [каталогом](../../product/analyzer-capabilities-20261117.md) и AGENTS.md. Цель аудита — переиспользовать работающие компоненты и определить места системной переработки, а не написать новый финансовый движок.

## 1. Как оценивались компоненты

- СОХРАНИТЬ: механизм найден в исполняемом коде; изменить только при доказанной необходимости. Это не сертификат прохождения всех сценариев.
- РАСШИРИТЬ: фундамент есть, целевой контракт реализован частично.
- ПЕРЕРАБОТАТЬ: видимый текущий механизм противоречит целевому.
- НЕ ПОДТВЕРЖДЕНО: в изученном маршруте не доказано наличие целевой возможности; это не утверждение об отсутствии во всём репозитории.
- Приоритет P0 — корректность смысла, финансов, прав и необходимая зависимость; P1 — существенная эффективность/удобство; P2 — последующие расширения.

Источники: статическое чтение файлов на фиксированном SHA через GitHub, список изменённых файлов PR #57, существующие документы. Тесты, сборки, живой провайдер, серверная БД и эксплуатационная конфигурация не запускались. Не выдавать этот аудит за полную проверку каждой строки, security audit или подтверждение установленной версии.

## 2. Реальная цепочка исполнения Next

1. apps/api/src/server.ts: примерно строки 348–358: nextRequestRoute выбирает новый маршрут; доступ отдельно проверяется nextAccountEnabled; executeNextRequest получает provider и ключ. apps/api/src/analyzer-next-config.ts ограничивает включение тестовым/staging окружением и разрешёнными аккаунтами. Существует совместимость со старым маршрутом. Не удалять её по названию prototype.
2. apps/api/src/analyzer-next-engine.ts:19–76 вызывает runNextRequest; организует readTool, readReport, budgets, source, proposals; для отчёта загружает общий dataset. Создаёт model через provider.forNextRequest().
3. apps/api/src/analyzer-next-store.ts:37–110 и далее: авторизация, chatEpoch/generation, per-request advisory lock, запрет второго pending запроса в чате, проверка ревизии globals, data/access, timezone, checkpoint MAC и quota cycle; сохранение receipt, сообщения, зависимостей, checkpoint и результата. Повтор того же запроса может вернуть сохранённый результат.
4. apps/api/src/analyzer-next-turn.ts:50–125: специальные справочные/inspection пути, затем локальные разборщики по очереди (depositClarification, localSourceIntent, localResultExplanation, localAnalysisIntent, localReportIntent, localLoanIntent, localCalculatorIntent, localChangeIntent). Если local отсутствует, создаётся один model. session.run получает understand и review; understand вызывает nextModelCall index 0, review — reviewNextUnderstanding с ТЕМ ЖЕ model (index 1), локальный Intent пропускает модельный review.
5. packages/analyzer/src/next/workflow.ts: parseUnderstanding проверяет закрытую схему, выполняет несколько нормализаций/восстановлений; PrototypeSession.process авторизует, понимает, вызывает review, затем prepareTask, исполняет guarded Prepared и finishTask. Название prototype и ранний комментарий не означают, что этот код не исполняется: он подключён к Next.
6. apps/api/src/analyzer-next-review.ts:50–57 предварительно строит effect через prepareTask, очищает скрытые IDs; review видит question/context/candidate/effect. После verdict workflow выполняет prepareTask снова. Это не обязательно ошибка результатов, но требует устранения двух раздельных подготовок как источника расхождений и лишней работы.
7. packages/analyzer/src/next/tasks.ts: prepareTask разрешает условия, календарь и ссылки; executeTask вызывает закрытые read/report/budget/source/proposal/calculator adapters. finishTask сохраняет результат при совпадении scope и ревизии.
8. apps/api/src/analyzer-next-presenter.ts: формирует числа, таблицы, калькуляторы и сообщения из результатов. Store фиксирует ответ и usage.

Схема текущего пути: HTTP → durable store/context → local ИЛИ model understand → model review (только для model path) → подготовка → исполнение → presenter → сохранение. В отличие от целевой схемы, отдельного выбора WEAK/STRONG_DIRECT/STRONG_ESCALATED в изученной цепочке нет.

## 3. Матрица соответствия

| ID | Компонент | Статус / приоритет | Подтверждённое состояние | Целевое изменение |
|---|---|---|---|---|
| A01 | HTTP и доступ | СОХРАНИТЬ P0 | server.ts, next-config, next-store: route/admission/owner/revisions | Не ослаблять; поддержать версионированный маршрут и rollback |
| A02 | Контракты | РАСШИРИТЬ P0 | next/intent.ts: закрытый union Intent, Binding, Presentation, ReportStep; tasks.ts: Prepared/Outcome | Добавить недостающую семантику evidence/unresolved/alternatives/provenance; не копировать Intent в новый независимый контракт |
| A03 | Реестр | РАСШИРИТЬ P0 | registry.ts: analyzer/5, query_finances, set_inclusion, edit_operations, finance_action; калькуляторы/бюджеты/источники в отдельных схемах | Единая карта фактических capabilities и обязательных полей, missing_parameter_policy, versions; не путать наличие типа с поддержкой |
| A04 | Локальный путь | РАСШИРИТЬ P0 | next-turn выбирает local adapters; local-analysis использует целые anchored regex и проверку периода | Единая композиционная грамматика с полным покрытием, не расширять перечень целых фраз; локальный путь должен подтверждать отсутствие неразобранных условий |
| A05 | Маршрутизатор моделей | ПЕРЕРАБОТАТЬ P0 | next-turn: local?null:getModel(); provider.forNextRequest() один экземпляр | Отдельный серверный router и объяснимые flags; direct strong, weak, independent escalation; не добавлять второй провайдер только в prompt |
| A06 | Смысловая проверка | ПЕРЕРАБОТАТЬ P0 | reviewNextUnderstanding использует тот же model, verdict accept/reject с цитатами; prepareTask дважды | Один canonical prepared candidate, проверка происхождения и покрытие условий независимо от verdict; риск-ориентированная strong interpretation; сначала shadow и доказательства, не отключать действующий gate |
| A07 | Протокол провайдера | РАСШИРИТЬ P0 | next-understanding сохраняет fingerprints старых prompts и расширяет схемы по условиям; model-call строго ограничивает index/phase | Разгрузить слабую модель, типизировать semantic frames; версии prompt/schema/model и адаптеры без скрытых исправлений |
| A08 | Контекст | РАСШИРИТЬ P0 | task-context TaskBook, origins, global revisions; tasks State history/active/pending/running | Сохранить scopes, pin/merge_ui; расширить provenance и отдельно lastSuccessful; не очищать успешное состояние при новом неудачном запросе |
| A09 | Уточнения | РАСШИРИТЬ P0 | prepareLoan / prepareCalculation / wait, pending handles; presenter показывает missing fields; отдельное depositClarification | Общая типизированная политика missing/default/alternatives, точечное разрешение любого поддержанного pending, не бесконечный MEANING_UNCLEAR |
| A10 | Defaults | РАСШИРИТЬ P0 | task-context globals; tasks.ts отдельное поведение savings/recurring, loan variants; period.ts календарь | Один версионированный реестр policy IDs; сверить PDF и текущие globals, затем зафиксировать значения, не дублировать по слоям |
| A11 | Справочник | РАСШИРИТЬ P1 | next/lexicon.ts Lexeme family/key/label/forms/canonical и resolveLexeme exact/typo/ambiguous; generated lexicon.md | Добавить definitions, context constraints, contrasts, alias roles, tests, mapping к инструментам; не добавлять целые фразы |
| A12 | Календарь | РАСШИРИТЬ P0 | period.ts, weekdays.ts, comparison-periods.ts, read-filters.ts; operation vs posted date | Единый time anchor, полнота календарных условий, сравнение периода и явный год; не переносить вычисление дат в LLM |
| A13 | Логика условий | РАСШИРИТЬ P0 | finance-core OperationsFilter плоский набор типизированных полей, arrays и exclusions; часть AND/OR уже реализована | Спроектировать единое типизированное дерево и компиляцию существующих фильтров без изменения смысла; сложный NOT/OR, missing/NULL, строгие границы; сохранить совместимость |
| A14 | Финансовое ядро | СОХРАНИТЬ + РАСШИРИТЬ P0 | finance-core metrics.ts, overview.ts, operations.ts; analyzeFinancialRows; calculateFinancial | Общие метрики и integer minor units, не переписывать; добавить только подтверждённые пробелы, сопоставить Обзор/Операции/Анализатор |
| A15 | Составные задачи | РАСШИРИТЬ P1 | Intent ReportStep key/after/bindings, read_report и сравнения; engine readReport общий dataset | Проверить DAG, зависимости и частичные результаты на текущем runtime; наличие схемы не доказывает полноценный execution для любого отчёта |
| A16 | Калькуляторы | СОХРАНИТЬ + РАСШИРИТЬ P1 | calculators.ts/scenario-calculators.ts, loanInputs два типа, pending и comparisons | Вынести общие missing policies; расширять сценарии только по согласованному каталогу; не выдумывать комиссии |
| A17 | Вывод | РАСШИРИТЬ P1 | presenter, report facts, read answers, исторические explanations | Согласованный Result DTO, provenance, coverage, date/filters/assumptions, проверка чисел; отделить факт вызова AI от answer.mode |
| A18 | Кэш | РАСШИРИТЬ P1 | повтор request ID, stored receipt replay и checkpoint, UI cache по предыдущим документам | Три разных кэша целевой схемы; отдельный межзапросный кэш interpretation/result с revisions не подтверждён; не смешивать replay с новым пониманием |
| A19 | Бюджет и журнал | СОХРАНИТЬ + ВЕРСИОНИРОВАТЬ P0 | next-model-call/store: reserve/settle, unknown delivery, fixed phases, exact fingerprints | Сначала расширить durable contract для нескольких моделей/фаз; учёт каждого bound/model и лимитов, без повторного списания и потери старых квитанций |
| A20 | Диагностика | РАСШИРИТЬ P0 | next-store timings understandMs/reviewMs/readMs, safe codes, incident logs, scripts | Единая трасса stages/check statuses/primary error/route reasons/cost, без private payload; измерять prepared vs actual |
| A21 | Приёмка | РАСШИРИТЬ P0 | каталог 240+12, coverage, синтетические и live evidence | Независимый holdout и отдельно false accept/reject, semantic AST, routes, cost/latency; не ослаблять критерии |
| A22 | Сложные объяснения | НЕ ПОДТВЕРЖДЕНО P1 | Next presenter главным образом программные объяснения; inspected ledger evidence, historical outputs | Отдельный fact-grounded explanation phase только если нужна; подтвердить текущие возможности до внедрения |

## 4. Главные найденные риски и конкретные доказательства

### F01. Обе стадии используют одну модель — подтверждено

next-turn.ts:84–93: const model=local?null:getModel(); nextModelCall(model!,...,0); reviewNextUnderstanding(...,model!,...). next-review.ts:182–186 передаёт тот же model в nextModelCall index 1. analyzer-assistant-provider.ts:72 forNextRequest создаёт CloudAssistantModel с текущими credentials. Это не независимая сильная интерпретация. Модельный review полезен как временная защита, но может повторить ошибку, одобрить ошибку или ошибочно отвергнуть правильный план.

Исправление: серверный decision engine, separate model binding и phase contracts, независимый сильный разбор исходной просьбы, детерминированное сравнение смысловых полей. Не просто заменить review provider, потому что он сейчас возвращает verdict, а не новый Intent. Не отключать review, пока replacement не проверен.

### F02. Ограничение журнала связано со старым протоколом — подтверждено

next-model-call.ts:15–21 принимает только index 0|1; phase understand/check_changes; второй вызов требует полученного первого с usage. next-store.ts после чтения receipt требует <=2 calls с теми же фазами и повторяет проверку при persist/reserve. Это важная защита, не ошибка сама по себе. Но новый direct strong / escalated strong / explain не вписывается в неё без нового versioned contract. Нельзя просто заменить phase, увеличить array или сделать отдельный вызов вне журнала.

Исправление: versioned call plan с phase/role/provider/model/bound/fingerprint/receipt; старые квитанции читаются в точном старом формате, неизвестная доставка не переигрывается. Уточнить реальные ограничения cap, tariff policy и допустимость нескольких провайдеров. Тесты mixed models, unknown delivery, quota race, отмена, replay, migration.

### F03. Review не доказывает покрытие всех условий — подтверждённый структурный предел

next-review.ts:16–20 требует от 1 до 32 цитат. checkedVerdict проверяет, что цитаты встречаются в вопросе, непусты и не дублируются. reviewNextUnderstanding принимает decision=accept && every covered. Множество условий определяет сама модель: правильная короткая цитата может не покрывать другое существенное условие. Prompt просит полноту, но это не доказательство. Не утверждаем, что конкретная потеря была допущена именно этим путём без кадра. Аналогично local path вообще не вызывает semantic review и должен иметь собственное доказательство полного разбора.

Исправление: единое множество независимо подтверждённых explicit constraints, source spans/roles, проверка cardinality/negation/references и unresolved fragments, NOT_CHECKED. Не делать ложную гарантию «каждое слово разобрано = правильный смысл». Статистика ложных допусков на blind holdout. Дополнительная сильная интерпретация при риске.

### F04. Присутствуют обработчики целых формулировок — подтверждено

next/workflow.ts:41–63: в parseUnderstanding имеются exact anchored regex для целого предложения о чужом аккаунте и целого предложения «мне важно увидеть тот большой расход, не помню когда и где». Они напрямую изменяют классификацию в зависимости от одной формулировки. local-analysis.ts также содержит anchored regex для отдельных классов бюджетных и savings вопросов; само по себе полное совпадение полезно для безопасного fast path, но узкие фразы нельзя бесконечно наращивать.

Различать защитное ограничение локального языка и подгонку под фразу. Для первых двух exact cases проверить историю и происхождение, заменить общим правилом capability/scope + ambiguity/absence of referent при доказанном эквивалентном поведении. Тест: несколько способов попросить чужие данные, смешанные личные/чужие запросы, отрицание запроса чужих данных, неопределённые указатели с контекстом и без него. Ни одно естественное выражение не должно быть специальным ключом обхода нормального маршрута. Не удалять защиты без regression.

### F05. Подготовка и review переплетены — подтверждено

reviewContext строит effect через prepareTask; после model verdict PrototypeSession.process снова вызывает prepareTask. Уточнение, неподдержанная сущность или ошибка компиляции могут остановить маршрут на построении review effect. В целевой схеме нужен один canonical immutable candidate, явные стадии «подготовка / validation / semantic risk / execution». Необходима проверка, что модель проверяет именно фактически исполняемый PreparedTask и что prepareTask не имеет скрытых эффектов.

### F06. Незавершённая новая задача может очищать active — подтверждено по коду, последствия требуют теста

next/tasks.ts:103–113 wait/start устанавливают active=null при parent===null. finishTask при failed устанавливает failure, не восстанавливая прежний active в показанном участке. История сохраняется, но active — не то же самое, что last successful. Целевое правило — отдельные current conversation focus, pending и lastSuccessful; явная новая тема не должна автоматически наследовать старое, однако прежний проверенный результат должен быть доступен по ссылке. Тест: успех → новый кредит без ставки → вопрос о первом результате → отмена; успешный расчёт → ошибочная новая задача → явное продолжение первого. Не возвращать старый период в новую тему автоматически.

### F07. Формат ответа не равен маршруту — подтверждено

next-presenter.ts возвращает mode:'ai' в ряде текстов, полностью сформированных сервером; next-turn отдельно меняет mode на deterministic при local. Метрики стоимости/вызовов должны использовать receipts и фактическую трассу, не визуальный режим. Потребуется отдельный route/outcome metadata.

### F08. Обработка отсутствующих полей уже существует, но неоднородна

prepareLoan требует principalRubles/annualRatePercent/months; loanInputs автоматически создаёт annuity + differentiated при отсутствии payment. Это ровно согласованный случай Г — сохранить и сделать общей политикой, дополнить предложением конкретного необязательного параметра. Для вклада requiredCalculatorFields и специальная depositClarification обрабатывают капитализацию; для read с metric=null — wait. Presenter выводит «Для расчёта уточните: ...», а ambiguous без конкретного missing выдаёт общий вопрос. Не путать ошибку модели с реальной неоднозначностью. Перевести на общий структурированный Clarification, сохранив работающие варианты.

### F09. Нет универсальной композиции произвольных фильтров в проверенном контракте

OperationsFilter в finance-core — плоская структура; arrays внутри одного поля и пересечения между полями уже поддерживаются. Она не предоставляет в показанном типе общего дерева произвольных AND/OR/NOT. Это ограничение контракта, а не дефект каждой существующей выборки. Пример: (категория X И банк A) ИЛИ (категория Y И банк B) нельзя без доказательства заменить двумя независимыми IN фильтрами, иначе появятся лишние комбинации. Спроектировать AST или эквивалентную типизированную семантику и lowering только для представимых фильтров; если невозможно — честно unsupported, не упрощать. Проверить SQL/JS parity и NULL.

### F10. Словарь уже есть, но запись Lexeme недостаточна для полной семантики

lexicon.ts: family/key/label/forms/canonical, exact/typo/ambiguous. Сохранять существующие формы, не заводить второй словарь. Добавить связи концепт→метрика/роль, условия употребления, отрицательные примеры, версию/статус, определения и правила контекста. Отдельно финансовая семантика (expense vs debit, balance vs difference), пользовательский catalogue и alias resolution. Не вставлять весь словарь в prompt при каждом вызове.

## 5. Что говорят предыдущие проверки (не новый прогон)

[Приёмка 02.12](acceptance-20261202.md): 36 локальных HTTP тестов, 2153 локальных стресс-варианта без модели, 28 дополнительных тестов; 197/197 модельного набора включал сохранённые ответы и локальные шаги. Прямое свидетельство какого-либо уровня по 129/240 задачам (53,75%); 111/240 без прямого результата, в том числе 83 P0. Уровни пересекаются: HTTP 89, synthetic 52, связанные staging 42. Это coverage, не процент правильных ответов и не полная приёмка.

[Журнал 03.12](incident-log.md): исходная партия 21 задача, 30 вызовов, 4,516623 ₽; 2 автоматических PASS, 17 отказов, 2 неуспешных смысловых проверки. Повторный живой прогон на 355988ac…: 7/27 PASS (25,9%), 20 FAIL, 5/21 исходных и 2/6 перефразировок, 37 новых вызовов, 6,12 ₽ с резервом, p50 4233 мс, p95 6244 мс. Не переносить это на текущий SHA: последующие исправления описаны в журнале.

Разбивка 20 ошибок повторного прогона по журналу:

| Код | Количество | Где искать первое отклонение |
|---|---:|---|
| INTENT_PROTOTYPE_INVALID | 6 | Модельная схема, ошибочная форма/поле |
| TASK_PERIOD_UNSUPPORTED | 6 | Извлечение выражения, календарный компилятор |
| SEMANTIC_REVIEW_REJECTED | 3 | Разбор и review, истинная/ложная причина отклонения |
| TASK_CONDITION_ADAPTER_MISSING | 2 | Контракт поля, адаптер условий |
| TASK_ENTITY_MISSING | 2 | Разбор имени/роль, resolver |
| TASK_EVIDENCE_MISSING | 1 | Цитата/условие/provenance |

12 из 20 отказов относятся к форме Intent и периоду. Это наблюдение по одному историческому набору, не распределение всех возможных ошибок и не доказательство низкого качества конкретной модели. В ряде случаев журналы прямо указывают, что точный исходный кадр отсутствовал; не выдумывать нарушенное поле. Позднее подробные журналы показали выбор неподходящего поля, перепутанные периоды, неразрешённые формы имён и недостаточную проекцию effect для review. Это аргумент за разделение смыслового понимания и технической компиляции.

## 6. Предварительный инвентарь инструментов для следующего этапа

Это не новый полный каталог и не утверждение готовности всех сочетаний. Основание: finance-core/metrics.ts, overview.ts, operations.ts; analyzer/registry.ts, analysis.ts, calculators.ts, scenario-calculators.ts, next/intent.ts, next/tasks.ts. Сохранить ID задач A01–A24/D01–D12.

| Группа | Уже найденные примитивы |
|---|---|
| Метрики | expenses, gross_expenses, income, difference, refunds, reimbursements, expense_reductions, own_transfers, transfers, transfers_in/out, loan_principal, loan_payments, loan_costs, fees, cash, cash_in/out, operation_count, attention, turnover, unresolved, other_transfers_out; budget в finance-core, отдельный бюджетный adapter |
| Группировка | time, category, subcategory, account, bank, kind, role, counterparty, merchant, operation, none |
| Время | day/week/month/quarter/year, operation/posted, weekdays, timeFrom/timeThrough в фильтре; comparison none/previous_same/previous_month/previous_year/custom |
| Статистика | sum, mean, median, min, max; topN/direction; purpose summary/savings/recurring/cashflow; reductionPercent |
| Фильтры | accounts/bank/categories/subcategories/merchant/counterparty, include/exclude, amount, calendar, kinds/roles, source/status, refund/transfer/link, fixed operation IDs и другие разрешённые поля |
| Калькуляторы | loan (annuity/differentiated/prepayments/rateChanges), deposit, real_return; scenario loan_capacity/loan_term/savings_goal/goal_term/refinance/affordability/reserve/percentage и расширенные PlanningInput/ExtraScenarioInput (полный перечень требуется инвентаризировать) |
| Отчёты и факты | read_report, report steps и derived facts; проверить реальную поддержку разных сочетаний |
| Бюджеты | Отдельные budgetReadSchema, budget evaluation и API adapter |
| Внешние сведения | FinancialSourceRequest и guarded official source adapter |
| Изменения | Closed proposals/preview/commit/Undo, не прямой вызов модели |

Следующий документ — реестр инструментов: ID, версия, semantic concept, input schema, обязательность, defaults, альтернативы, допустимые метрики/фильтры, scope, units, computation, output facts, data requirements, unsupported cases, tests и источники. Для каждого инструмента отдельно status: schema exists / implementation exists / runtime connected / synthetic tested / live tested / accepted. Не создавать сотни инструментов под каждую фразу; композиция операций должна опираться на существующее ядро.

## 7. Порядок реализации: задачи для будущих чатов

| Этап | Scope и зависимость | Выход и критерий |
|---|---|---|
| T0 | Зафиксировать актуальный рабочий SHA, deployed SHA и requirements; baseline trace, инвентарь | Документ соответствия и воспроизводимые обезличенные fixtures; не менять код до определения причины |
| T1 | Реестр возможностей и единая финансовая методология | Полный mapping каталога → поддержанные примитивы; формулы/даты/полнота и политики без конфликтов с PDF |
| T2 | Intent/Prepared/Result, provenance, AST, canonical validation | Существующие схемы расширены с versioning; проверяется первый смысловой сбой; одинаковые задачи через все пути дают одинаковые результаты |
| T3 | Контекст, defaults, уточнения и альтернативы | LastSuccessful отдельно от focus/pending, typed missing policy; кредитные варианты без лишнего вызова, follow-up и UI globals regression |
| T4 | Lexicon и композиционный local parser | Неизвестный существенный фрагмент блокирует local; синонимы/операторы/контрпримеры; exact phrase exceptions устранены только с эквивалентной защитой |
| T5 | Версионированный журнал и model adapter | Phase/model roles, receipts и тарификация совместимы со старыми, unknown delivery и budget race regression |
| T6 | Router, независимая strong escalation, semantic checks | Shadow comparison с действующим review, no new false accept; direct strong без предварительного weak; эскалация по объективным причинам; не менять основной gate до приёмки |
| T7 | Presentation, кэши, diagnostics | Факты/таблицы/графики совпадают, revisions/access invalidation, latency/cost, primary error trace; без новых внешних сервисов без необходимости |
| T8 | Independent acceptance | Каталог + holdout, реальные разрешённые вызовы, тесты без подгонки; измерения; owner staging acceptance и rollback |

T1–T3 проектируются совместно, чтобы контракт отражал реальные возможности. T5 предшествует подключению второй модели; T6 не делается одной правкой prompt. Диагностику baseline в T0 и regression на каждом этапе, а не только в T7. Не изменять исходный код текущего PR в рамках документации. Сохранить отдельные версии, сделать миграцию обратимой. Не считать статический аудит доказательством необходимости переписывать всё.

## 8. Что проверять при начале реализации

- Прочитать исходный PDF/approved baseline и текущие финансовые политики; подтвердить спорные defaults.
- Сверить deployment и актуальный HEAD (другие чаты могут продолжать работу); повторно проверить указанные места перед патчем.
- Проверить реальный payload модели на обезличенной задаче, raw schema rejection, resolved effect, receipt status, фактический выбор данных и ответ. Если данных нет, записать гипотезу, а не причину.
- Проверить все guard/commit paths, privacy projections, provider-specific tariff/reserve, concurrency и старые receipts. Не тратить деньги без разрешения; начать с бесплатных тестов.
- Сначала завершить проектирование общего реестра, затем контракт и финансовую методологию. Никаких задач «исправь 20 формулировок», пока нет диагноза общего механизма.
- Отчёт по каждому этапу: SHA, файлы, доказанная причина, тесты PASS/FAIL/NOT_RUN, охват, стоимость, скорость, что осталось; отдельно Staging/Production.

## 9. Вывод

Существующая база существенно ближе к согласованной архитектуре, чем предполагалось до чтения кода. Сохранять общую финансовую модель, закрытые схемы, серверный TaskBook, календарь, каталоги, калькуляторы, права, durable state/receipts и UI. Основная работа — разделить понимание и техническую компиляцию, сделать единый механизм полноты, расширить контракты и справочники, убрать узкие исключения, разработать маршрутизацию и независимую эскалацию без разрушения защиты. Не делать вывод, что все ошибки вызваны слабой моделью: текущие доказательства указывают на несколько системных причин. Доля правильных ответов, модели и пороги маршрутизации остаются предметом будущего пилота.

В рамках аудита: платных model calls 0; тесты и деплой NOT_RUN; runtime не изменён. Следующий шаг — детальный реестр финансовых инструментов и их комбинаций, привязанный к существующим реализациям и каталогу.
