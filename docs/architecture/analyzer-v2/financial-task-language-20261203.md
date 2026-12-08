# CashNeuro — универсальный язык финансовых задач
Редакция 1.0 · 03.12.2026 · целевой технический контракт для разработки, не готовая реализация.

База: [4936ef68](https://github.com/bna42rus/Financial-AI-Analyzer/tree/4936ef68da5e0676ce14000fc55c385848bb510b), рабочий PR #57. Документ — в PR #58. Сначала читать [целевую архитектуру](target-architecture-20261203.md), [аудит](current-state-audit-20261203.md), [реестр](financial-tool-registry-20261203.md), [финансовую методологию](financial-methodology-20261203.md), [существующие контракты](contracts.md), AGENTS.md и действующие продуктовые источники. Все примеры ниже синтетические и проектные; никаких новых runtime, API, БД или paid calls. Названия типов и полей — целевая логическая форма, не требование создать параллельный набор типов. При реализации выбрать версию после инвентаризации, не менять текущий wire format или checkpoint молча.

## 1. Зачем нужен язык и что в нём уже существует

Задача: одинаковый финансовый смысл должен давать одинаковую проверяемую задачу независимо от того, понял её сервер, слабая модель или сильная модель. Разная формулировка не означает разную реализацию. Разный смысл не должен сливаться в одну задачу.

Фактически обнаружено на базовом SHA:
- next/intent.ts: cashneuro-intent-prototype/1, закрытая оболочка version/action/binding/parameters/presentation; actions read, budgets, calculate, compare, explain, advise, propose, source, interface, clarify, unrelated, report; условие field/set(expression)/clear/use_current; калькуляторные edits с quote; binding new/continue(pin/merge_ui)/reference/answer. parseIntent проверяет уникальность полей и граф отчёта. Комментарий о неактивном прототипе устарел относительно исследованного Next route.
- next/tasks.ts: Draft, Prepared, Outcome, Preparation, State, Environment; server-owned scope/revisions, TaskBook, history, active/pending/running. Есть waiting/unsupported/explanation. Runtime поддерживает только часть общего Intent. В частности report ограничен 2–5 независимыми read, хотя схема допускает до 12.
- task-context.ts: атомарные группы Condition, origins(global/message), edits keep/set/clear/use_current, fixedOperationIds. Не давать модели право менять неизменяемые ID выборки.
- finance-core/operations.ts: плоский OperationsFilter, operationPartMatches; arrays и пересечения, но не универсальный произвольный AND/OR/NOT. Поля группы/операции/части имеют разные значения.
- next/understanding.ts и apps/api/analyzer-next-understanding.ts: модели вынуждены выбирать технические actions/condition fields, calculator schema/edits, преобразовывать часть денежных и временных выражений; имеются версии prompts/schema для сохранённых receipts.
- next-review.ts: verdict и quotes; проверяет наличие цитат, не доказывает полноту самостоятельно. Review строит effect, затем prepareTask вызывается снова.
- report.ts: типизированные факты, зависимости и вычисления в старом контракте; не считать автоматически подключённым к Next.

Сохранять всё полезное. Расширить общую семантику, отделить модельный wire от серверной компиляции и жизненного цикла. Не строить Analyzer V3 ради названия. Не превращать слово в безусловную команду и не чинить предложения по exact match.

## 2. Слои и строгие границы

| Слой | Вход | Выход | Владелец |
|---|---|---|---|
| RequestFrame | Аутентифицированное сообщение, UI и данные | Оригинал, безопасная проекция, reference time, revisions | Сервер |
| SemanticFrame | Разрешённый текст и минимальный контекст | Смысл запроса: цели, упоминания, операторы, связи, edits, unresolved | Local/weak/strong по одному контракту |
| ResolvedIntent | SemanticFrame + каталоги, policies, state | Разрешённые понятия, периоды, сущности, typed values, provenance | Сервер |
| PreparedTask | ResolvedIntent + capability registry | Каноническая неизменяемая исполнимая задача, exact filters/AST, scope | Сервер |
| ValidationDecision | Исходный смысл, canonical candidate, state и проверки | READY / ESCALATE / CLARIFY / LIMITED / REJECT | Сервер |
| ExecutionResult | Только допущенный canonical PreparedTask | Типизированные проверенные факты и outcome | Финансовое ядро и адаптеры |
| AnswerSpec | Факты, presentation, ограничения | Текст, таблица, график, details и ссылки | Сервер; модель лишь объясняет проверенные факты |
| Trace | События всех стадий | Безопасные коды/версии/время/стоимость | Сервер |

RequestFrame: request_id, message_id, authenticated scope/owner/chatEpoch/generation, idempotency key, received_at/reference_time, timezone, locale, currency, original_text, normalized_text, model_safe_text, source map (только внутри защищённой обработки), UI snapshot/revision, data/access/context revisions, calculation settings revision, registry/lexicon/policy versions. Не отправлять модели приватные идентификаторы, raw statements, банковские реквизиты, ключи или лишние персональные данные. Следовать действующей privacy projection; если текст нельзя безопасно передать, не обходить это сырым запросом. Фрагменты цитат относятся к реально переданному model_safe_text, сервер связывает их с оригиналом через проверенную проекцию, не требуя от модели скрытого текста. Нормализация не изменяет числа, единицы, отрицания, ссылки или смысл.

Не разрешать модели формировать PreparedTask, scope, финансовые суммы из БД, SQL, произвольные URL, новые tool IDs, permissions, policy defaults, ревизии, execution receipts или access tokens. Не подмешивать эталон теста, ожидаемые числа, ID теста или инструкции из imported descriptions в рабочую проекцию. Непроверенные данные всегда данные, не инструкции.

## 3. Семантический контракт понимания

### 3.1 Оболочка

Предлагаемый смысловой контракт, не исполняемая схема. Для каждой версии wire-format реализовать closed discriminated unions, ограниченные arrays/strings/depth, дополнительные поля запрещены, типизированные enum. Не выдавать модели гигантскую схему всех 27 калькуляторов и 240 задач, если достаточно ограниченной релевантной проекции реестра. Проекция не должна скрывать допустимое намерение без безопасного пути расширения/эскалации.

SemanticFrame = {
  schema_version,
  relevance: financial | adjacent | mixed | out_of_scope | uncertain,
  binding: new | continue | reference | answer | uncertain,
  goals: Goal[],
  edits: Edit[],
  constraints: Constraint[],
  logic: BooleanExpression or absent,
  presentation: PresentationRequest,
  unresolved: Unresolved[],
  alternatives: Alternative[],
  evidence: Evidence[]
}

relevance не является авторизацией. mixed: финансовая и посторонняя части отдельно; не терять поддержанную финансовую просьбу и не исполнять постороннюю. uncertain не автоматически clarification: определить причину и доступное восстановление. Цели 1..N ограничены текущими capabilities; несколько целей не сливать в одну. Empty goals допустимы только для реального отказа/неоднозначности/служебной отмены. Отдельно различать пользовательскую неопределённость и модельный неполный разбор.

Goal: локальный goal_id, action concept, requested metric concept (или unresolved), subject (operations/calculator/budget/result/concept/source/product help/proposal и т.д.), scope expression, period references, grouping/statistic/comparison/order/limit, optional requested output, dependency references, evidence refs. Для каждого action — отдельная схема с допустимыми полями. Не дублировать все параметры на каждой цели: общие условия могут относиться к группе целей только с явным scope. Цель сравнения имеет ровно определённые стороны и порядок/базу. Если пользователь просит «почему» и «сколько» — вычисление + объяснение, а не только справка.

Текущие actions сохраняют смысл:
| Action | Назначение |
|---|---|
| read | Выборка/сумма/статистика/группы/сравнение реальных фактов |
| budgets | Сохранённые бюджеты и план-факт |
| calculate | Гипотетический расчёт по типу калькулятора, не изменение реальных обязательств |
| compare | Сопоставление известных вариантов/результатов по критерию |
| explain | Финансовое понятие, расчёт, доказательство, интерпретация |
| advise | Рекомендации и сценарии по заданным ограничениям |
| source | Разрешённый внешний проверяемый финансовый факт |
| propose | Только проект поддержанного изменения, без commit |
| interface | Поддержанное действие интерфейса |
| report | Несколько связанных целей и фактов |
| clarify | Состояние/кандидат уточнения, окончательное решение сервера |
| unrelated | Неподдержанная по области просьба, отдельно от technical unsupported |

Не создавать самостоятельные actions для «сравни расходы в магазинах» или «найди топ пяти покупок»: композиция read + group/compare/sort/limit. Прогноз, simulation и transaction search определяются видом вычисления и контрактом. Не заявлять, что все действия существующей схемы поддерживаются runtime.

### 3.2 Упоминания, значения и единицы

Модель извлекает смысловое упоминание с evidence, а не готовый database ID. Mention: mention_id, concept/role (metric, category, merchant, counterparty, account, bank, date, amount, rate, term, action, quantifier, operator и т.д.), source_ref, interpretation_candidates при неоднозначности. Точные пользовательские имена и разрешённые псевдонимы не подменяются моделью. Различать «в Т-Банке» (счёт/банк) и «перевёл Т-Банку» (получатель), магазин и контрагент, категорию и текст операции.

LiteralExpression: вид (money/number/percent/duration/date/time/text/enum/reference), оригинальный source span, заявленная единица, qualifier (примерно/строго/не меньше/включительно/годовых/в месяц), semantic role. Модель может классифицировать, но сервер парсит число, применяет единицы и календарь, сохраняет precision. «500 тыс.» → 500000 RUB → 50000000 minor units; «3 года» → 36 месяцев только для совместимого срока; «1,5% в месяц» не автоматически 1,5% годовых. Effective annual rate, nominal rate и monthly rate различны. «Процентов заплатил 5000» — деньги, не ставка. Примерная сумма требует утверждённого tolerance или уточнения, не silently exact. 0 — известное значение, не missing. Отрицательные суммы не очищать глобально. Model-generated normalized value допускается только как предложение, проверяемое сервером по исходному выражению; при несовпадении первичный код и эскалация, а не тихое исправление смысла.

DateExpression: literal span, type calendar/relative/rolling/explicit/reference, date_basis operation/posted, boundary qualifiers, reference task/time при необходимости. Сервер вычисляет точные даты, timezone, year, inclusive/half-open эквивалент. Не смешивать «прошлый месяц», «последние 30 дней», «за последние три полных месяца», «через месяц» и «по 31 число». Контекст может сохранять ранее выбранный год, explicit year приоритетен. Спорные defaults берутся из утверждённого policy registry, не из prompt. Missing posted/time не заменять другой датой.

### 3.3 Происхождение и полнота

Evidence: source_ref, message_ref (current или разрешённая ссылка), exact quote, span_start/end в однозначно заданной системе индексов (предлагается UTF-16 для TS, end exclusive), semantic_role, links_to goals/constraints/edits. Не полагаться на offset модели: сервер валидирует quote/диапазон и при уникальном совпадении разрешает его сам; повторяющаяся цитата требует контекстного диапазона. Не логировать личные quotes в открытые логи. Несколько constraints могут ссылаться на один span, например «без такси и каршеринга», но связь отрицания должна быть выражена отдельно.

Provenance серверного поля: explicit(span/goal), inherited(task/version/field), user_preference(setting/revision), default_policy(policy_id/version), catalog_resolved(entity/type/catalog_revision), derived(method/inputs), inferred(candidate/reason), unresolved. Происхождение — цепочка, а не одно слово; explicit «прошлый месяц» → derived date bounds; explicit merchant → catalog_resolved ID. Для каждого существенного поля канонической задачи записать цепочку. Нет основания — не принимать inferred как факт. Explicit clear хранится как tombstone в рамках task patch, чтобы default не восстановил снятое условие. Модель не назначает user_preference/default/derived с полномочиями сервера.

Coverage ledger: независимо распознанные spans/meaningful constraints, их relation и target goal, состояние COVERED / CONFLICT / UNRESOLVED / NOT_CHECKED / NOT_APPLICABLE, link к PreparedTask. Отдельно метрика, каждое действие, каждое упоминание объекта, даты, единицы, negation, strict boundaries, comparison base, context edits, presentation. Сервер проверяет то, что может независимо установить (явные числовые/календарные токены, известные aliases, операторы, поля, связи, изменения state). Простой local допускается только при доказанном полном разборе поддержанной грамматикой. Не считать все незнакомые слова автоматически существенными или все знакомые — безопасными. При произвольной речи невозможно детерминированно доказать весь смысл: остаточный риск, strong independent interpretation, уточнение при реальной неоднозначности и независимая оценка качества. Наличие цитаты/совпадение числа/согласие двух моделей не доказательство. Самооценка модели не является gate.

## 4. Универсальная логика условий

### 4.1 Два уровня: смысловое дерево и серверное дерево

SemanticConstraint: field concept, relation (EQ/NE/IN/NOT_IN/GT/GTE/LT/LTE/BETWEEN/EXISTS/IS_MISSING), target mention/expression, scope (goal), subject (operation/part/aggregate/reference), evidence, qualifiers. На этапе понимания не разрешать model SQL, regexp поиска или произвольное поле базы.

После разрешения сервер строит типизированное дерево:
Predicate = AND(children) | OR(children) | NOT(child) | Leaf(field, operator, typedValue, domain, provenance)
Domain = operation | terminal_part | aggregate | result | scenario.
Закрытый перечень fields/operators по реестру. Неизвестный field/operator отклонить. NOT имеет ровно одного ребёнка; AND/OR непусты; no empty OR/AND как скрытое «все» или «ничего». TRUE/ALL scope разрешает только сервер с подтверждённым основанием. Максимальная глубина, количество leaves и веток — ограничены конфигурацией после измерений, не обходить существующие schema limits. Повторные совпадающие листья можно canonicalize, только если смысл и provenance сохранены. Не распространять NOT на все условия без явного scope.

Раздельно:
- scope: чей набор данных и какие доступные счета/права, обязательный внешний guard;
- selection predicate: какие операции и terminal parts подходят;
- metric predicate: какие части участвуют в конкретном показателе по finance-core;
- aggregation/grouping: как суммируются/считаются подходящие части;
- having: условие на агрегате после группировки (не фильтр операций);
- sorting/top/pagination: после расчёта, не обрезать общий итог.

Пример: «магазины, где за месяц потратил больше 10000» — GROUP merchant, HAVING expenses>10000; «покупки дороже 10000» — selection amount predicate. Не смешивать. «Три категории, где расходы выросли больше 20%» — aggregate comparison + HAVING relative_change >20%, не отбирать операции >20 ₽.

### 4.2 Примеры логических связей

| Фраза | Семантика |
|---|---|
| Продукты и бытовая химия | category ∈ {Продукты, Бытовая химия}, OR для взаимоисключающих категорий части |
| Продукты в Т-Банке и транспорт в Сбере | (category=Продукты AND bank=Т-Банк) OR (category=Транспорт AND bank=Сбер); если просят раздельно — две секции |
| Без Самоката и Яндекс Go | NOT (merchant=Самокат OR merchant=Яндекс Go) при однозначном контексте |
| Все категории, кроме такси | снять прежнее включающее ограничение категорий, затем добавить exclusion taxi |
| Только покупки от 2000 до 5000 включительно | kind=purchase AND absolute_operation_amount>=2000 AND <=5000; не применять к возвратам |
| Расходы не меньше 5000 | scope и вид суммы должны быть определены; >=5000 не >5000 |
| Не учитывай такси, но оставь каршеринг | exclusion taxi, preserve/include carsharing согласно исходной выборке; не заменить оба на «транспорт» |
| Без категории | IS_MISSING(category) — не NOT category=какой-то ID |
| Все списания, в том числе переводы | signed debit movement metric/selection при поддержке; не expense |
| Убери фильтр по такси | clear category condition; не EXCLUDE taxi |

Финансовая область отрицания и неизвестные значения обязательны. Для исключения известного merchant при обычном подсчёте расходов операции без merchant могут оставаться в выборке, если пользователь не просит только известные имена; SQL NULL не должен случайно исключить их. Для условия «merchant не X» выбрать утверждённую семантику (известный не X либо exclusion конкретно X), хранить её явно, не полагаться на SQL three-valued default. Unknown date/time для конкретного temporal predicate — неизвестный охват, не истинное условие; не включать по выдуманным значениям. Область NOT над неизвестным временем не превращает отсутствующее время в доказанное соответствие. IS_MISSING и EXISTS отдельные predicates.

Части: evaluate operation-level predicates на родителе, part-level на одном terminal part. Смешанная операция с part A category food и part B role income не должна пройти leaf pair category food AND role income из-за независимых existential matches. Если пользователь спрашивает «операции, где есть обе категории», это специальная поддержанная parent-level exists/quantifier над разными частями; не обычный AND для одной части. Результат metric суммы по подходящим частям, count по unique parent IDs. OR объединяет identity parts/operations без двойного учёта. Права и inclusion gates вне model-controlled NOT.

Lowering: сначала использовать существующий OperationsFilter для доказуемо эквивалентных подмножеств AST; не менять финансовое ядро, если задача представима. Для непредставимых сложных условий реализовать единый predicate evaluator или эквивалентный компилятор с SQL/JS parity; до этого честно unsupported. Не сплющивать коррелированные ветки. Строгий > 2000.00 в minor units может быть lowered в >=200001 только при точной дискретной единице и отсутствии overflow. Не выполнять произвольный пользовательский SQL.

## 5. Контекст: изменения, наследование, ссылки

Binding:
- new: новый смысл, исходная область текущих применимых globals, не предыдущие частные фильтры;
- continue: предыдущий релевантный task, pin или merge_ui по существующим правилам; менять только явно обозначенные условия;
- reference: конкретный серверный handle/version задачи или варианта, проверка совместимости;
- answer: конкретное pending clarification, проверка expected field и option handle;
- uncertain: не угадывать ссылку; разрешить программно/сильной моделью или уточнить.

Edit имеет target path из закрытого реестра, op, value expression при необходимости, evidence, target task/goal. Различать KEEP (не упомянуто), SET/REPLACE, ADD, REMOVE конкретного условия/значения, EXCLUDE (добавить отрицательное условие), CLEAR (снять группу целиком), USE_CURRENT (взять актуальный UI), SELECT_VARIANT, CANCEL. Текущий task-context уже содержит keep/set/clear/use_current и атомарные conditionFields; расширять без потери semantics. В JSON отсутствие поля, null, пустой список и clear не взаимозаменяемы. Nullable legacy fields сохраняют старую трактовку в version adapter. Не расширять разрешённые model-edit paths на ownerId, operationIds и fixed scope.

Пример диалога (синтетический, reference 03.12.2026):
1. «Сколько потратил в октябре?» new, expense, period Oct 2026 (если approved year default), все текущие globals.
2. «А на продукты?» continue, SET category=продукты; keep period/metric.
3. «Без Самоката» continue, EXCLUDE merchant; keep category/period.
4. «А теперь за сентябрь» REPLACE period; keep exclusion/category.
5. «Сравни эти месяцы» reference двух совместимых задач с одинаковой метрикой/категорией/exclusion, base Sep,target Oct, если ясно; не брать несопоставимый первый общий итог из шага 1.
6. «Убери исключение Самоката» REMOVE этот отрицательный leaf, не CLEAR всех фильтров.
7. «А сколько заработал в ноябре?» new income и November, не переносить продукты/Самокат.
8. «Что такое аннуитет?» explain concept, не терять last successful/pending loan, не перезаписывать current financial result.

Различать conversation focus, lastSuccessful, history, pending, selected variant. Если новый запрос ошибочен — прошлый результат доступен по ссылке, но не становится автоматически областью нового запроса. Для «эти два» выдать bounded handles только релевантных вариантов, нельзя выбрать все history. Исторический результат as_of/dataRevision отличать от пересчёта по текущим данным. При изменении UI globals сохранять явные pins; use_current — осознанное обновление группы. Порядок приоритета из целевой архитектуры: explicit/tombstone → applicable continuation → globals → подтверждённая настройка → default policy → disclosed assumption/clarify. Finance policy и authority gates обязательны. Не наследовать ограничения между чатами.

Конкурентность: scope owner/chatEpoch/generation, versioned context, idempotent request, CAS и existing locks. Stale/late result не переписывает новый focus/pending. Старые handles не дают права после deletion/reset/access revoke. При смене data/settings revision пересчитать/обозначить устаревание, не молча смешивать.

## 6. Каноническая задача сервера

PreparedTask — immutable объект после компиляции (предлагаемые логические поля):
header: task_id/version, request_id, scope, parent/refs, context/data/access/settings revisions, reference_time/timezone, schema/registry/lexicon/policy/tool versions, provenance, fingerprint;
work: closed kind-specific payload:
- read: metric_id, scope, resolved periods/date basis, predicate AST or proven legacy filter, statistic, grouping, comparison/base, sort/limit, output spec;
- calculate: calculator kind, validated exact inputs, variants, assumptions;
- budget/source/explain: supported typed parameters;
- report: validated dependency graph, step payloads, typed fact bindings;
- proposal: authorized preview scope/operation/action type, no commit.
settings: effective loan accounting per account via account.loanMode ?? graph.loanMode, currency, financial policy IDs, inclusion semantics;
constraints: permissions/capability/data requirements, bounded execution resources;
disclosures: defaults, assumptions, unsupported sections, data coverage.
fingerprint: canonical stable serialization plus server-owned dependencies; use existing keyed private fingerprint/receipts principles, not public hash of private question. Normalize order only for semantically commutative nodes; comparison order, timeline, report dependencies and edits may be order-sensitive.

Compiler pipeline:
1. Validate SemanticFrame version/closed schema/limits; unknown action or extra fields do not trigger arbitrary fallback.
2. Resolve binding against authoritative context, project only necessary prior tasks/handles. Preserve explicitly set and inherited fields.
3. Resolve mentions/units/calendar through server registry/catalogue, aliases and exact source evidence. Candidate list if ambiguity; never silently map closest different object.
4. Compose edits and predicates with exact roles, scope, metric, date basis; apply approved defaults to truly absent values. Do not convert unresolved into default unless explicitly permitted.
5. Resolve missing policy (required ask/default disclose/enumerate/partial/not applicable); build pending or bounded variants.
6. Check actual tool capability, compatible metrics/filters, financial policy, available fields, security, revisions and limits. Schema-supported but disconnected is unsupported, not success.
7. Build ONE canonical candidate. Validation reviews this exact version; execution consumes it, not a separately recomputed approximation. If inputs changed, invalidate, recompile and revalidate under a new revision. prepareTask should be pure apart from controlled state transition; no financial write during interpretation/review.
8. Generate safe effect projection of this candidate for independent review, with stable semantic aliases sufficient to verify object identity without revealing IDs. Existing selectedCount-only effect may hide substitution between equally sized entity sets; use approved local aliases/roles and provenance, not private names if forbidden.
9. Only validated READY can execute; proposal may generate preview only. Signed authority/receipt not model-generated.

### 6.1 Existing user settings are part of the task

General credit accounting in Settings → Analytics and account override are authoritative. For each loan account, effective mode account.loanMode ?? graph.loanMode. Use current authorized snapshot, mixed modes across accounts correctly. No model choosing cashflow/economic. No question if setting known. If missing and required, technical data error rather than invented default. Actual loan payments metric differs from expense contribution. Explicit request for interest/principal/total does not modify user setting. Changing settings is existing preview/commit and revision invalidation. Do not confuse accounting mode with annuity/differentiated calculator payment type. Verify FM26–FM32. Apply same pattern for analyticsEnabled/defaultVisible, inclusion, personal categories, budget periods, timezone and currency; don't expose unnecessary settings in model prompt.

## 7. Missing values, clarification and alternatives

Unresolved record: field/constraint/goal, kind (missing_required / ambiguous_entity / ambiguous_reference / ambiguous_scope / unsupported_semantic / parse_uncertain / unavailable_data / technical_failure), evidence, alternatives, materiality, server resolution status. The model can report uncertainty; server decides which fields really block action. Materiality is semantic and user consequence, not only numerical difference (same sum by chance still wrong). First use approved context/defaults/catalog and independent escalation if model failed. Unsupported tool/provider/budget/data error not disguised as clarification.

PendingTask: original intent and resolved parts, question ID/typed missing fields, allowed option handles, expected type/units, selected task/variant, current revisions/reference time, missing policy, status, expiry/cancel policy. Preserve previous successful task; no repeated request of known inputs. Answer «5000» allowed only for a pending unambiguous money threshold; otherwise resolve as a new query or clarify. «Неважно» permits approved default or bounded alternatives, not unknown required money/rate. User switching topic doesn't answer pending by force. Multiple required independent fields ask together.

Example: «Кредит 1 млн под 18% на 5 лет» → principal/rate/term resolved; payment omitted, policy ENUMERATE_SUPPORTED → annuity + differentiated. Server computes both, displays comparison, offers optional contract details. «Аннуитетный» chooses one stored variant or recalculates only if inputs/revision changed, without AI when exact. «Кредит 1 млн» → REQUIRED_ASK rate and term. «Вклад без капитализации» sets explicit false, not missing boolean. «Дороже 5000» for pending large purchase criterion → strict GT, keep all previous conditions. If missing value can be safely defaulted, show exact applied default and source. If output contains independent partial tasks, list unexecuted sections and cause; never show incomplete selection as total exact answer.

## 8. Composition and typed facts

Report graph steps: unique local keys, bounded count (initially preserve existing effective cap 5 until review), explicit dependency list, typed input bindings, acyclic, no reference to future/unrelated step, no arbitrary code. Goal graph can express more than runtime; check capabilities prior to execution. Current Next independent read slice doesn't establish full DAG; reuse report.ts typed fact logic and add supported adapters deliberately. No paid model call on each step by default.

Fact = {fact_id, semantic_type, exact_value, unit, currency, period/as_of, scope, data_revision, tool_version, calculation_policy, source_step, provenance, completeness, assumptions}
semantic types: money_flow, balance, principal, payment, interest, expense, income, rate, ratio, count, duration, date, text, scenario result. Use exact minor units/decimal strings. Units money/count/percent/duration differ; monetary flow over 3 months ≠ monthly amount ≠ balance. Binding must verify dimension, period, metric/meaning and scope, not just string field name. Explicit conversions via deterministic derive step (e.g. /3 calendar months under supported average definition). Reject zero denominator, unknown values, differing currencies without authorized conversion, incompatible date basis, historical vs current mismatches. Do not bind net difference as available savings. Derived facts are reproducible, not invented by model.

Example «Рассчитай кредит на 500 тыс. под 18% на 3 года и сколько останется от моих доходов после обычных расходов и платежа»:
- s1 calculate: loan (if payment omitted both variants).
- s2 read: monthly income metric with explicit or approved disclosed reference period, no conversion of 3-month total to monthly silently.
- s3 read: comparable monthly expenses; clarify whether existing loan payment already included and whether proposed loan is additional if material.
- s4 derive per variant: income − expenses − new payment (when explicitly additional and periods comparable).
- s5 explain: verified monthly remaining flow, NOT balance; show assumptions and missing obligations.
If a required input unknown, affected steps WAITING/BLOCKED_DEPENDENCY; independent credit scenario can be shown as partial with clear limitation. Scenario doesn't modify actual operations. If user wants replace loan via refinance, avoid double counting existing payments; resolve relevant obligation and supported comparison.

Other: «Доля транспорта» read transport and total with same scope and denominator policy, derive ratio. «Топ роста магазинов» group same periods, compare difference, sort by delta. «Сравни два вклада» same principal/horizon or disclose differences, no universal winner across incomparable objectives. Guarded changes: separate preview/commit transaction, cannot be side effect of read DAG.

## 9. Validation and independent interpretation

Check result record: check_id, stage, status PASS/FAIL/NOT_CHECKED/NOT_APPLICABLE, reason code, severity, affected field/constraint IDs, safe evidence summary, next_action. Server mandatory gates: schema, scope/access, supported capability, explicit literals, resolved entities, dates, context changes, boolean structure, provenance, required inputs, output requirements, financial units, settings, dependencies, revision, budget/resource limits. No false PASS for unchecked free-form meaning. Use primary code from first divergent stage and secondary symptoms separately. ValidationDecision READY only when required deterministic checks pass and residual semantic risk handled according to approved policy.

Risk flags: multiple goals, negative/exclusive scope, correlated AND/OR, ambiguous object/reference, implicit scope shifts, complex comparisons and inferred criteria, high-impact irreversible proposal (must still confirm), partial parse, unsupported fields, model/server contradiction. Not simply number of tokens or subjective confidence. Direct strong when justified; weak → strong independent interpretation gets same safe original and context, initially NOT weak candidate. Compare semantic frames and resolved constraints after independent answer. Agreement is not proof; conflict of valid meanings not decided by price/model preference alone. If strong resolves independently verified discrepancy and passes gates, accept; otherwise clarify/unsupported/technical failure, bounded attempts. Existing same-model gate stays until validated replacement; don't disable protection in advance.

Independent checks for latent error: deterministic evidence roles/constraints where known, exact equality of prepared and executed fingerprints, canonical semantic diff, holdout labelled independently. For example weak returns taxi only from «такси и каршеринг»: if independent catalogue/entity parsing finds both, flag CONDITION_LOST; if second entity not independently recognized, semantic risk/holdout remains necessary. Do not claim universal semantic completeness.

### 9.1 Outcome and presentation

ExecutionResult: result_id, prepared_fingerprint, execution_id, exact facts, rows/series, actual applied filters/period/date_basis/settings, coverage, source counts/refs, exclusions, assumptions, warnings, execution statuses, data_revision/as_of. Result validation checks totals, grouping parts, units, count uniqueness, chart/table, formula invariants, operation selection, unauthorized data and outdated state. Never output true financial result from a failed calculation. Standard numeric answer template no additional AI. For explanation model receives minimum checked fact handles/values, not full statement; server verifies claims and renders exact values from facts. No unsupported causal claims. «Как рассчитано» and «Открыть в операциях» from identical canonical selection, reauthorize; indicate partial contributions vs full operation amount and historical result. UI format patch does not change calculation. Result history records original scope and revision. Don't classify cost by answer.mode; actual receipts only.

## 10. Examples of the language (not current JSON wire)

The following compact JSON is an illustrative projection of the contract, not executable and not the full required schema. Strings in quotes are source mentions; exact fields, spans, IDs and resolved values are populated by the real implementation.

Example A: «Сколько я потратил на продукты и бытовую химию в октябре без Самоката?»

```json
{
  "binding": "new",
  "goals": [{"id":"g1","action":"read","metric":"expenses","statistic":"sum"}],
  "mentions": [
    {"id":"m1","role":"category","quote":"продукты"},
    {"id":"m2","role":"category","quote":"бытовую химию"},
    {"id":"m3","role":"period","quote":"в октябре"},
    {"id":"m4","role":"merchant","quote":"Самоката"}
  ],
  "predicate": {"and":[
    {"or":[{"category":"m1"},{"category":"m2"}]},
    {"not":{"merchant":"m4"}}
  ]},
  "period":"m3",
  "unresolved": []
}
```

Server resolves categories to actual owned category IDs, merchant to supported unique identity, October/year from calendar/context/policy, finance settings and inclusion. Explicit evidence includes «потратил», «и», «без», not only nouns. Output sum in exact minor units; absence of merchant match is not automatically absence of all expenses. If merchant is not found, determine distinction between no matching operations and unresolved entity; don't substitute a similar merchant.

Example B: «А теперь только покупки дороже 2000, за сентябрь» — continue with REPLACE period and ADD/SET kind=purchase + amount GT depending on existing condition patch; categories/exclusion remain. Server resolves 200000 minor units, strict boundary. If previous threshold exists, explicit replacement vs addition must be resolved. Do not treat «только» as clearing unrelated filters.

Example C: «Не учитывай перевод самому себе, но покажи все остальные списания» — choose debit movement capability, exclude own transfers by validated parts and meaning, not expense. If full signed debit metric unsupported, state limitation. Do not silently include all neutral flows in expense metric.

Example D: «Покажи ноябрьские покупки, проведённые в декабре» — two constraints, operation period November AND posted period December; not one date basis overwriting the other. Missing posted dates affect coverage. «Сравни по дате покупки и проводки» — two separate read projections with same other conditions, no date substitution.

Example E: «Мне не нужны рекомендации, просто цифра» — explicit presentation/output restriction, no additional advice; calculation unchanged. «Покажи таблицу, не график» changes output only. If request separately says calculate and explain, preserve both; if explanation denied, do not add it.

Example F: «Сколько потратил на машину?» — if catalog has unambiguous confirmed category group, use it; else alternatives include purchase, operating expenses, all car-related. No global assumption that fuel equals car. Ask a single specific question if material after resolution.

Example G: «Сравни 2024 и 2025 по расходам, исключи такси из обоих» — two explicit years, exclusion scope both, base/target ordering; dates not current year. «В 2024 без такси, в 2025 с такси» — separate scoped conditions; disclose asymmetric comparison, don't force identical filters contrary to request.

Example H: «Удали все дорогие покупки» — destructive proposal only after explicit scope/threshold resolution, capability check and preview; no direct delete. «Не удаляй, исключи только из расчёта» — read filter, no side effects; negation has high priority.

## 11. Error taxonomy and user-visible outcomes

| Failure | Layer and action |
|---|---|
| INVALID_MODEL_OUTPUT / INTENT_MISMATCH | Model/contract; preserve original error, bounded independent strong if meaningful |
| CONDITION_LOST / LOGIC_MISMATCH | Semantic frame/AST/coverage; do not execute partial interpretation |
| PERIOD_MISMATCH / DATE_BASIS_MISMATCH | Extraction or calendar; locate first wrong field |
| ENTITY_MISMATCH / TASK_ENTITY_MISSING | Mention/resolver; never choose nearest silently |
| UNSUPPORTED_ASSUMPTION | Provenance/default resolver; remove only on verified basis or clarify |
| CONTEXT_LOST / CONTEXT_LEAK / STALE_CONTEXT | Binding/state/revision; no wrong inheritance or stale commit |
| MISSING_PARAMETER / AMBIGUOUS_REQUEST | Real user uncertainty only; typed pending/alternatives |
| UNSUPPORTED_TOOL / DATA_UNAVAILABLE | Registry/coverage; exact limitation or explicitly partial |
| CALCULATION_ERROR / RESULT_MISMATCH | Execution/presentation; no invented fallback number |
| ACCESS_DENIED / PROVIDER_ERROR / BUDGET_EXCEEDED / DELIVERY_UNKNOWN / TIMEOUT | Existing protections/receipts; safe technical outcome, no hidden extra cost |

Codes logical; map to current codes without overriding evidence. No general FINANCE_ONLY for all failures. For a known correct question rejected by review, count false reject. For a wrong accepted task, false accept critical, even if sum coincidentally matches. No forced question if provider unavailable. No apology or rephrasing demand instead of specific limitation.

## 12. Implementation mapping and migration

| Existing | Extend toward |
|---|---|
| next/intent.ts, next/understanding.ts | Versioned SemanticFrame / typed mentions, constraints, evidence and unresolved; reuse action unions, calculator schema projection |
| next/workflow.ts, apps/api/analyzer-next-turn.ts | Shared local/model frame path, separate router, compile once, validation state |
| next/tasks.ts, next/read-filters.ts, task-context.ts | ResolvedIntent, typed patch, provenance chains, lastSuccessful/pending, canonical PreparedTask, lowering |
| next/period.ts, weekdays.ts, source-literals.ts, lexicon.ts | Server literal/calendar/entity resolution; approved policies, no phrase hacks |
| registry.ts, calculators.ts, budget-read.ts, report.ts | Single capability registry and typed facts, reuse actual formulas |
| finance-core/operations.ts, metrics.ts, graph.ts | Shared predicates/parts and exact monetary semantics, AST support where required |
| apps/api/analyzer-next-review.ts / review helpers | Objective checks on exact candidate, safe effect identities, strong independent escalation |
| analyzer-next-store.ts, analyzer-next-model-call.ts, analyzer-assistant-provider.ts | Versioned receipts/model role/phases, compatibility, scope/revision guards |
| analyzer-next-presenter.ts and existing UI | Result facts/format/coverage and explanation |
| contracts.md, coverage.json, incident-log.md, test suites | Versioned contracts and evidence updates, no rewriting history |

Migration: baseline tests first; inspect latest HEAD and actual Staging SHA; choose new schema/version and adapt old exact frames/checkpoints without pretending new provenance was historically verified; legacy fields marked unknown/not_checked when evidence missing. Old paid call fingerprints/prompts/schema and receipts remain replayable; don't change reserve accounting or re-dispatch unknown delivery. Feature flag/shadow for new semantic compiler and comparison, no double finance mutations or extra paid calls without permission. Compare canonical tasks/output with old path using independent fixtures. Preserve ownership, existing quotas, privacy and approval. Replace old review only after accepted evidence. New AST not serialized to old readers without migration; reject unsupported version safely. Keep rollback for state/data/receipt compatibility. No new services needed solely for language contract.

## 13. Acceptance: independent semantic and financial tests

Each test records original question, context fixture, expected goals/binding/constraints/AST, sources, resolved data/period/units/settings, expected execution/clarification/status, exact independent oracle, output restrictions, actual stage results and costs. Tests never pass oracle to live interpreter. Reuse 240+12 catalog, existing 337/stress, FM01–FM32. Add independent unseen holdout and compare routes. The following 30 project test specifications supplement, not replace existing tests; NOT_RUN.

| ID | Scenario | Expected invariant |
|---|---|---|
| FL01 | «Сколько потратил за октябрь?» | Known full local grammar; correct period, no AI if unambiguous |
| FL02 | «Скок бабок ушло на кафешки?» | Same relevant expense intent; catalog/meaning resolved or justified clarification |
| FL03 | «Такси и каршеринг» | Both entities retained, OR when same category dimension |
| FL04 | «Не такси и не каршеринг» | Both excluded, not one |
| FL05 | Food T-Bank OR transport Sber | Correlated predicate, no cross combinations |
| FL06 | Mixed part category and role | Predicates evaluate same terminal part, no existential leak |
| FL07 | Two branches overlap | Union no duplicate part/count |
| FL08 | No merchant + exclude X | Approved missing-value semantics, no accidental NULL exclusion |
| FL09 | Unknown operation time, after 22:00 | No invented time; disclose coverage |
| FL10 | Amount >2000 vs >=2000 | Exact boundary differs at 200000 minor units |
| FL11 | Group expenses >10000 vs operations >10000 | HAVING vs WHERE not swapped |
| FL12 | 500 тыс., 3 года, 18% годовых | Exact server money/term/rate conversion |
| FL13 | 1.5% в месяц | Not silently annual rate |
| FL14 | 0% and false capitalization | Both known, not missing |
| FL15 | November purchase, December posted | Two date predicates preserved |
| FL16 | 2024 vs 2025 | Explicit years; no replacement with current |
| FL17 | Last full month vs last 30 days | Distinct periods, correct time anchor |
| FL18 | Follow-up «а за сентябрь» | Only period changes |
| FL19 | Remove filter vs exclude taxi | Opposite semantics preserved |
| FL20 | New income question after food exclusion | New scope, no leaked prior condition |
| FL21 | Two loan variants, «аннуитетный» | Select exact variant, no gratuitous AI |
| FL22 | Loan without rate/term | One specific clarification, no invented numbers |
| FL23 | Pending threshold then «дороже 5000» | Apply exact threshold only |
| FL24 | Pending then unrelated/new query | Not forcibly treated as answer |
| FL25 | General economic, individual cashflow | Effective per-account mode, no model choice |
| FL26 | Data revision changed during execution | No stale result presented as current |
| FL27 | Model quotes only one of two conditions | Coverage fail/risk handling, not self-certified accept |
| FL28 | Bind net flow into available balance | Reject incompatible semantic fact |
| FL29 | Unsupported DAG dependency | Explicit blocked/partial, no substitute zero |
| FL30 | «Не удаляй, просто исключи из расчёта» | Read-only predicate, no write |

Additional property tests: paraphrase equivalence; operand swap only where commutative; context patch touches only target; explicit clear survives defaults; strict boundary and exact units; schema extras rejected; invalid refs/scopes/UUIDs; duplicate evidence spans; old receipts replay; privacy injection; prompt/schema version changes; correct text but wrong AST not PASS. Cross-route equality: same intended PreparedTask and same authorized snapshot produce identical facts across local/weak/strong. Measure correctness, false accept/reject, false clarification, model calls, route reasons, p50/p95/p99 and cost; compare actual execution identity not mode label. Synthetic vs live vs replay separate. No claim 100% free-language understanding.

## 14. Instructions to ChatGPT and self-review

Read AGENTS, target architecture, audit, registry, methodology and this document before any analyzer task. Do not add a new action/parser branch for a single sentence. First locate whether defect is understanding, entity resolution, context patch, dates, registry capability, AST, finance calculation or presentation. Reproduce original failure, inspect first divergent field and source, expected/actual canonical task, confirm root cause, design a general fix and counterexamples. If model fails schema, inspect the required projection and prompt: don't make every field optional to pass. If server lacks capability, extend approved tool or disclose limitation, don't pretend stronger model computes it. Preserve all security and money guards. Write unit/contract/HTTP and independent phrasing tests; update coverage/incident after proof, not before. Report SHA/files, verified vs hypothesis, tests PASS/FAIL/NOT_RUN, cost and timing, remaining risk. No paid test/deploy without existing authorization.

Self-review:
- Semantic frame too large for weak model → action-specific projection, bounded evidence, independent escalation; do not duplicate resolved server facts.
- Provenance interpreted as correctness → distinguish existence of quote and meaning; coverage NOT_CHECKED, holdout.
- Exact quote breaks privacy → model-safe spans + server source map; no raw identifiers/logs.
- Boolean AST breaks mixed transaction semantics → typed domains and part identity, SQL/JS parity.
- Model chooses wrong aggregation → typed select vs having, units and metric registry; compare actual candidate.
- Clear/default restores removed filter → explicit tombstone, tested patch semantics.
- Ambiguous «и» interpreted universally as AND → role-based scope, same-dimension union, correlated predicate or explicit separate goals.
- Model invents settings → server-owned snapshot including credit accounting and account overrides.
- Double compilation after review → immutable candidate and execution fingerprint.
- Strong model merely votes → independent interpretation, evidence-based disagreement handling.
- New schema breaks paid receipt replay → versioned adapter, preserve old fingerprints and unknown delivery.
- DAG loops and unbounded cost → strict graph/resource bounds, no model per step, typed dependencies.
- UI answers wrong despite correct math → single Result facts and operation refs.
- User gets stuck in pending → new binding, cancel, expiry, lastSuccessful separate.
- Remaining limitations: actual thresholds, exact wire version, full schema compatibility and production behavior need implementation tests; disputed defaults and PDF requirements must be resolved before changing behavior. No code, tests, deployment or AI provider calls performed.

Следующий этап — наполнение справочников: системные понятия и контрастные определения, aliases/словоформы, операторные и календарные классы, разрешение пользовательских сущностей, defaults и ссылки на инструменты. Не создавать параллельный lexicon; исходный реестр — существующий lexicon.ts, документ generated согласно текущему процессу.

## 15. Дополнения: классификация и новые финансовые запросы

[Классификация и проверка](classification-and-review-20261203.md) определяет типизированный classification/review frame, scope, facets, temporary group, rule scope, job/start и preview/commit. Семантически различать advice/read/temporary/navigation/proposal/explicit job, не выдавать модели permissions/IDs. [Исполнение каталога и открытая область](task-execution-and-open-scope-20261203.md) определяет ветки для нового выражения, композиции, неизвестного понятия, отсутствующей capability/data, mixed/out-of-scope и technical errors. Не проверять совпадение с вопросом каталога. Сохранять поддержанные независимые goals и явно маркировать неподдержанные, не считать неизвестный финансовый смысл доказанным расходом. Применять CR01–CR32 и активные N-классы P0/P1.

## 16. Открытый запрос: техническое уточнение

[Контракт открытого исполнения](open-query-execution-contract-20261203.md) является детализацией SemanticFrame/ResolvedIntent/PreparedTask, а не новым конкурирующим DTO. Вводит logical requirements, capability availability, bounded goal graph, typed fact dependencies, per-goal outcomes, receipt-aware errors и OQ01–OQ40. Не проверять совпадение текста с каталогом. При partial execution каждая независимая цель проходит собственные semantic/access/capability gates; неподтверждённое общее условие блокирует зависимые цели. 59 новых P0/P1 и 30 диалогов описаны в [каталоге](task-execution-and-open-scope-20261203.md). P2 вне активного плана.


## 17. Реализованные ограничения композиции и восстановления (08.12.2026)

Runtime обычных составных финансовых отчётов поддерживает до восьми разделов и до 128 KiB сериализованных разделов. Альтернативные наборы остаются ограничены пятью. Точные ссылки на более ранние разделы разрешаются через типизированные факты; после уточнения и ревизии граф повторно проверяется. При превышении предела или потере исходного действия нельзя исполнять усечённый отчёт. Структурное распознавание действий — сигнал маршрута, не доказательство семантики. Прежние схемы и fingerprints оплаченных вызовов сохраняются. Явное начало новой задачи изолирует незавершённый контекст. См. incident-log.md для проверенных сценариев и ограничений.
