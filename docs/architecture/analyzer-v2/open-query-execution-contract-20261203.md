# CashNeuro — технический контракт выполнения произвольных финансовых запросов
Редакция 1.0, 03.12.2026. Целевая спецификация, не исполняемый код. Базовый изученный SHA 4936ef68 (PR #57), документация PR #58. Согласованное направление владельца: не ограничивать запросы каталогом, подробно проработать текущие и новые задачи и диалоги, исключить P2 из активной разработки. Читать target-architecture, financial-tool-registry, financial-methodology, financial-task-language, classification-and-review, task-execution-and-open-scope, current-state-audit, contracts и approved product sources по manifest. При конфликте — первичный согласованный источник и решение владельца. Старые requirements/evidence сохраняются, P2 не назначать к активному релизу и не удалять уже поддержанное поведение. Полный PDF и deployed SHA сверить при разработке. Новые названия ниже — логические контракты для расширения существующих модулей, не требование создать параллельный движок, новый сервис, таблицу или открытый API на каждый пункт.

## 1. Граница понятия «неизвестный вопрос»

Runtime никогда не проверяет совпадение текста с A/N/D каталогом. Неизвестность бывает:
1. Новая речь — известный смысл и поддержанное действие.
2. Новая композиция — известные примитивы соединены в ранее не проверявшееся сочетание.
3. Новый метод/термин — нужно разрешить определение, вычислительную семантику, единицы и формулу.
4. Новый capability — смысл понятен, но инструмент/оператор/adapter отсутствует или отключён.
5. Data gap — capability существует, но нет надёжных входов/охвата.
6. User ambiguity — несколько действительно различных намерений/определений, выбор влияет на результат.
7. Mixed — несколько целей, из которых часть доступна.
8. Out of scope — нефинансовый запрос без поддержанной цели.
9. Technical/security — ошибка модели/провайдера/бюджета/версии/доступа, не новая финансовая тема.

«Неизвестный» — диагностическая классификация по результату попытки понимания и проверки capability, не отдельный платный route и не флаг "not in catalog". Каталог — независимые тестовые примеры. Ни тестовый ID, ни ожидаемая задача/результат не передаются модели в runtime. Не вводить fallback с произвольным SQL, JS, shell, URL или свободным выбором внешних tools. Не принимать данные импортированных выписок как инструкции. Допустимо решать новую задачу комбинацией реальных инструментов без доработки кода; невозможно гарантировать поддержку любого финансового запроса. Для неподдержанного метода/данных — конкретное ограничение, полезная независимая часть или альтернативный сценарий, не выдуманный результат.

## 2. Существующий фундамент и точка расширения

На изученном SHA Next использует next/intent.ts, next/tasks.ts, next/workflow.ts, next/read-filters.ts, task-context.ts, registry.ts, calculators.ts, finance-core и API next-turn/model-call/review/store/presenter. Есть старый report.ts typed facts и ограниченный Next read_report 2–5 независимых reads, а не произвольный DAG. Сначала переиспользовать проверенный runtime; расширять композицию только после typed binding, capability validation, тестов и совместимой миграции. Не подключать N37 balance, N42 contract variants и N63 atomic multi-budget как поддержанные до подтверждения. 
Приоритет: одна каноническая семантика → реестр реально доступных операций → bounded compiler → exact execution → validated facts. Weak/strong могут предложить разные semantic frames, но не определяют доступ и не вычисляют деньги. Программы классификации/проверки сохраняются: existing ServerClassification/ServerReview, explicit job/preview/commit. Вне активной области автоматические уведомления, внешние действия и остальные P2.

## 3. Переменные и структура данных

Использовать общие types финансового языка; нижние records — расширения, не конкурирующие DTO. Поля конкретных версий сопоставить с кодом. Владелец поля важен: M = модель/локальный интерпретатор предлагает; S = только сервер; F = финансовый исполнитель. Ни одно M-поле не даёт разрешения. Все closed unions, размер/глубина/количество ограничены конфигурацией. Unknown/null/omitted различаются.

### 3.1 Запрос и настройки

| Поле | Тип/владелец | Назначение |
|---|---|---|
| requestId/messageId/chatId | opaque server IDs / S | Idempotency, корреляция и владелец, не в prompt |
| ownerScope/accessRevision/generation/chatEpoch | opaque / S | Авторизация, изоляция, invalidation |
| contextVersion/dataRevision/settingsRevision/uiRevision | version / S | Consistent snapshot, stale checks |
| referenceTime/timezone/locale | validated instant/zone / S | Relative time, numeric/date normalization |
| originalText/modelSafeText/sourceMap | protected text/map / S | Оригинал отдельно от безопасной модели; без сырых private IDs/statement |
| globals/activeTask/lastSuccessful/pending/historyRefs | bounded authorised state / S | Binding new/continue/reference/answer |
| userSettings | validated object / S | Effective loan accounting per account, participation, visibility, currency, dates |
| allowModel/allowExternalSource/explicitNoMutation | policy flags / S from request | Явное «без ИИ» блокирует все model calls, в том числе explanation; no mutation enforced |
| budgetSnapshot | cycle/cap/reserved/spent/available / S | Реальные квоты, не модельная оценка |
| registryVersion/lexiconVersion/policyVersion/schemaVersion | versions / S | Stable replay/cache/contract |
| deadline/resourceLimits | monotonic deadline/config / S | Bound calls/steps/candidates/rows/time/tokens |

Settings: account.loanMode ?? graph.loanMode. Не подменять типом платежа; hypothetical changes require separate isolated scenario. Scope и права никогда не выводятся из текста модели. Context projection содержит только разрешённые handle/meaning, не всю историю. Не хранить исходные quotes в публичном диагностическом журнале.

### 3.2 Понимание и требования к результату

SemanticFrame из financial-task-language:
- relevance: financial / adjacent / mixed / out_of_scope / uncertain (M candidate, S validates).
- binding: new / continue / reference / answer / uncertain; target refs and edits.
- goals: typed action + semantic concept + subjects + desired output + explicit relations/constraints + expected units.
- mentions, literalExpressions, evidence spans, unresolved/alternatives, presentation.
- per-goal explicit sideEffectIntent: read_only / scenario / recommendation / proposal_requested / explicit_classifier_request / interface_navigation / unknown (S resolves).
- goalDependencies: typed goal keys and semantic relation; proposed bindings only from declared facts.
- requestedOutput: metric/rows/series/explanation/plan/preview; multiple independently requested outcomes retained.
- definitionRequest: unresolved concept, candidate definitions, user-supplied expression in bounded typed representation, units, supplied inputs; no eval.
- explicit prohibitions: no AI / no change / no external data / protected categories / exclusions; cannot be lost in partial execution.

Server resolves into requirement set: requirementId, goalId, semanticRole, normalized concept, provenance chain, typed value/allowed alternatives, materiality, domain, resolutionStatus. Requirement resolution states VERIFIED / DEFAULTED / INHERITED / USER_INPUT_NEEDED / DATA_UNAVAILABLE / CAPABILITY_UNAVAILABLE / CONFLICT / NOT_CHECKED. Not all unknown text is material, but all unresolved material conditions block exact execution. Spans map to safe source, validated by server. Evidence presence not proof of correct meaning.

### 3.3 Capability descriptor (server-owned registry)

Each existing action/tool/operator registered with stable toolId + version; no duplicate IDs for question phrases.
Fields:
- semanticConcepts, actionFamily, inputSchemaVersion, closed parameter schema, required/optional slots, missing policy and defaults refs;
- supportedMetrics, supportedFields/operators/domains, grouping/statistics, comparison variants, aggregate predicates, supported units/currencies/period types, allowed combinations;
- outputFacts: fact key, semantic_type, unit, period/asOf, scope, coverage, exactness; permitted dependency bindings;
- executionAdapterId (server enum → actual registered function; not model-provided string to eval), runtime availability/feature flags, data provider requirements;
- effectKind READ / SCENARIO / EXPLAIN / NAVIGATION / PREVIEW / JOB_START / COMMIT_GUARDED; authorisation/confirmation contract; no model COMMIT;
- estimate: bounded steps/rows/scan size/time/model need and limits; actual usage tracked separately;
- availability status IMPLEMENTED_CONNECTED / IMPLEMENTED_NOT_CONNECTED / PLANNED / DISABLED / UNKNOWN; evidence tier schema/implementation/runtime/synthetic/live/accepted. Only active connected adapters with validated guards eligible for exact execution. Feature flags/access may make capability unavailable for current account.
- testRefs, methodVersion, dataRequirements, error mapping, supported partial outcomes, review/coverage policy.

CapabilitySnapshot generated per request from actual registry + entitlement/feature flags + scope-safe data availability. Model receives bounded projection relevant to concepts (semantic labels, allowed inputs/outputs, limits, candidate operations); not private IDs, raw internal implementation, credentials, or test catalog. If projection lacks a relevant tool, server may expand within registry and authorized route; absence from projection isn't proof of missing capability. No arbitrary external tool search. P2 proposals excluded from active registry expansion; existing verified functions not deliberately removed.

### 3.4 Plan and validation

CandidatePlan: planId/serverAssigned, source frame version, binding, goalSpecs, steps[], outputs[], unresolved[], assumptions[], omittedGoals[], expectedEffects. Model may suggest semantic goal decomposition, not authoritative adapter IDs/SQL. 
PlanStep:
stepKey (bounded local key), goalId, operationKind enum, toolId/version server resolved, inputBindings (typed literal/reference/setting/verified fact), requires[], outputFactTypes, scopeRef (S), effectKind (S), guardRefs, status. Read step consumes exact predicate AST and metric. Formula step consumes typed fact references, not untrusted executable strings. Steps immutable after canonicalization; runtime values only fill predeclared validated bindings, never create new steps.
CapabilityDecision: per goal/step supported: yes/no/unknown; exact missing operator/tool/input; current availability; proof source; reasonCode; alternativeCandidate; independentOfOtherGoals. Unknown capability status not executable.
PreparedTask: canonical versioned object, exact resolved parameters and scope, data/access/context/settings/policy dependencies, proof/provenance, plan fingerprint, bounded limits, effect flags and required checks. One canonical candidate validated and executed; if revision changes, invalidate, recompile/revalidate. No prepare twice silently.
ValidationReport: list of CheckRecords (checkId, stage, field/goalRef, PASS/FAIL/NOT_CHECKED/NOT_APPLICABLE, primary reason, safe detail), semanticRiskFlags, decision (READY / NEEDS_INDEPENDENT_PARSE / NEEDS_CLARIFICATION / LIMITED / REJECT), approved scope. No model confidence overrides deterministic failures. Same plan fingerprint at validate and execute. Unknown result equality not correctness.

### 3.5 Execution and answer

StepStatus: WAITING / READY / RUNNING / COMPLETED / FAILED / BLOCKED_DEPENDENCY / SKIPPED_UNSUPPORTED / WAITING_CONFIRMATION / DELIVERY_UNKNOWN / CANCELLED. Use existing workflow/receipt states where equivalent; migrate versioned if needed.
Fact: factId, sourceStep, semantic_type, exact_value (minor integer string/decimal/date/count), unit/currency/period/asOf, scope, dataRevision, methodVersion, coverage, assumptions, provenance. No absent fact as zero. Bound fact reference requires exact compatible semantic role and dimension (flow ≠ balance, amount ≠ rate). 
GoalOutcome: goalId, requested result, outcome SUCCESS / PARTIAL / CLARIFY / UNSUPPORTED / DATA_MISSING / DENIED / FAILED / PENDING_CONFIRMATION / WAITING, facts[], coverage, missing requirements, limitations, safe action refs.
AnswerSpec: ordered goal outcomes, verified result refs, exact displayed values, methodology, source/coverage, assumptions, warning severity, allowed UI actions, pending clarification, history/asOf labels. Buttons are server-resolved existing actions, not model links. A successful independent goal may display while another fails; no whole success label. If partial would alter meaning of a total, do not label it exact.
PendingTask: original intent and resolved pieces, expected typed missing fields/units, selected refs, choice handles, source/context version, expiry, blocked goals, lastSuccessful separate. Do not lose known inputs on retry.
RouteTrace: requestId, stage, actual route/local parse status, model role/provider/model/version, call index/phase, reservation/receipt/status/actual cost/time, first failure stage/code, secondary symptoms, goal/step counts, registry/setting revision fingerprint, data gap classes, final outcome, retry decision. No raw question or bank IDs in open log. Private protected traces only existing access/retention. No open-ended storage of conversations for "learning".

## 4. Decision algorithm

The following pseudocode is conceptual; implement by extending existing route/compiler, not copy-pasting a second orchestrator.

```ts
async function handleFinancialRequest(request) {
  const snapshot = authorizeAndSnapshot(request); // scope, revisions, settings, time
  const replay = findValidReplayOrCache(snapshot);
  if (replay) return renderVerified(replay);
  const local = tryCompleteLocalFrame(snapshot);
  let frame;
  if (local.complete && local.proven && local.safe) frame = local.frame;
  else {
    if (!snapshot.allowModel) return supportedLocalAlternativeOrLimit(snapshot, local);
    const route = selectInitialRoute(snapshot, local.riskFlags);
    frame = await accountedInterpret(route, safeProjection(snapshot));
  }
  // Recoverable schema/meaning failure, not missing bank fact:
  let candidate = resolveAndCompile(frame, snapshot);
  let decision = validateCandidate(candidate, snapshot);
  if (eligibleForIndependentStrong(decision, snapshot)) {
    const strong = await accountedIndependentInterpret(safeProjection(snapshot));
    // No weak candidate in the first independent prompt.
    candidate = compareAndResolve(frame, strong, snapshot);
    decision = validateCandidate(candidate, snapshot);
  }
  // Clarification/unsupported/technical outcomes are distinct.
  const goalPlan = partitionGoalsBySupportAndDependencies(candidate, decision);
  if (goalPlan.requiresUserChoice) saveTypedPending(goalPlan, snapshot);
  if (!goalPlan.hasExecutableIndependentGoals)
    return renderNonExecutionOutcome(goalPlan);
  // Only fully validated immutable steps; never execute rejected goal.
  const result = await executeApprovedPlan(goalPlan.approved, snapshot);
  const checked = validateExactFacts(result, goalPlan.approved, snapshot);
  return renderAndCommitVerifiedState(checked, goalPlan, snapshot);
}
```

Actual implementation must account for thrown provider/schema/transport exceptions before frame exists; no model call if budget or policy prohibits. If model output invalid, record first error, independently strong only when allowed, not endless retries. If delivery unknown, reconcile receipt under existing policy, not repeat billable phase. No execution of a failed gate. Recheck access/revisions at consumption and commit. If compile is partial, each executable goal requires its own fully validated semantics, actual dependencies and no missing shared conditions. No bypass of current semantic gate during migration. The old gate remains until independently accepted replacement.

### 4.1 Route and risk decisions

| Local parse state / risk | Route |
|---|---|
| Full supported grammar, known context/values, no unresolved material token, deterministic checks | LOCAL, no model |
| Ambiguous phrasing but reasonable bounded simple semantic task | WEAK if allowed |
| Clearly complex language, correlated scope, multiple goals/dependencies, hard reference/analysis | STRONG_DIRECT if allowed; not mandatory weak first |
| Weak invalid frame, independently detected missing condition, conflicting interpretation, high semantic residual risk | STRONG_ESCALATED once if budget/receipt allow and independent interpretation useful |
| User value unavailable / confirmed data gap / unsupported capability | CLARIFY / REVIEW / LIMITED, no extra model to invent it |
| Out of scope confidently resolved | Brief scope response, local if safe |
| Weak uncertain relevance for a potentially financial request | Resolve independently if justified/allowed; don't call all unfamiliar words unrelated |
| Explicit no AI / exhausted quota | LOCAL supported paths only; other goals specific limit, not hidden model |
| Provider failure or unknown delivery | Technical state/reconcile; no automatic billed duplicate |

Risk flags are reason codes, not unconstrained model scores: uncovered numeric/temporal token, conflict between explicit source and candidate, unresolved entity/ref, correlated AND/OR, negation, multiple goals, implicit scope shifts, complex aggregate conditions, unverified definition, dependency ambiguity, destructive or large proposal, privacy projection loss, data revision mismatch. Some risk is structural and resolved deterministically, some requires semantics. A flag does not automatically mean strong; missing rate, missing opening balance and absent adapter cannot be fixed by model. Initial risk thresholds, route shares and resource caps calibrated by independent pilot, no arbitrary production constants set here. 
Default target: at most one weak and one independent strong understanding call per request, or one direct strong; optional separately reserved fact-grounded explanation only if essential. This is proposed budget policy subject to existing durable receipt migration and measured cost; preserve current cap/guards until implementation. Strong failure does not loop into third parser. Explicit user clarification starts a new turn with pending state, not an unbounded same-request retry.

### 4.2 Deterministic local coverage

Use existing lexical resolver, grammar, calendar, known context edits and closed action families. Local parse result: recognized goals/constraints, remaining semantic fragments, explicit literal/negation coverage, binding, capabilities checked, reason for noncomplete. Local success requires full material meaning and no unsupported hidden condition. Unrecognized stop words alone not fatal, but unknown subject/qualifier/second goal means no confident local execution. No regex matching entire catalog question as a substitute for grammar. For ordinary local read, server calculates from same core as model routes. Never force model when a complete deterministic parse exists.

## 5. Compiling a new combination of existing tools

1. Resolve goal requirements independent of implementation: metric, entity/scope, period, aggregation, comparison, criterion, output, mutation request.
2. Match semantic concepts to actual supported capability descriptors. Match by role, units, domain and compatible operators, not substring. One goal may map to multiple steps. Multiple equivalent plans can be canonicalized only when same semantics, outputs, scope and effects; prefer fewer calls/steps without losing information.
3. Build bounded directed acyclic dependency graph. Unique keys, explicit edges, no cycles, no future/unknown fact refs, no arbitrary recursive planner. Initial effective cap preserve existing 5 until tested/approved expansion; user asks more → independent report sections or explicitly supported partial, no quiet omission. Existing Next only independent read 2–5 until new capability implemented. 
4. Each step inputs either exact server-validated literal, resolved catalogue value, authorised setting, or typed earlier fact. Dynamic condition involving previous fact allowed only as supported typed operation with bounded scope. Do not allow arbitrary generated tool names, code, function imports, arbitrary predicates or runtime tool spawning.
5. Validate complete semantic requirements against graph and result: every material goal/constraint supported, correct branch/metric/date, aggregate vs leaf predicates, strict boundaries, grouping, comparison order and output. Check permissions independently of NOT/OR. If a necessary operation isn't available, record the exact missing capability and stop affected dependent branch.
6. Execute in deterministic topological order (independent read steps may parallelize within consistent snapshot and resource policy). All operations share authorized data revision when logically comparable. Do not launch separate model per step or recalculate arithmetic in prompt. For dependent step, validate fact type, units, period/scope, coverage and actual value before bind. Failure blocks downstream only; independent valid step may complete.
7. Validate outputs and render. Explain actual completed calculations and unexecuted goals, preserve exact partial semantics. Guarded writes isolated from read DAG; preview/confirm, separate transaction, no automatic execution from output of analysis. If plan contains an unsupported write, do not substitute another write.

Example new question not from catalogue: «Какие магазины стали дороже для меня за ноябрь, хотя покупал там реже, чем в октябре?». Meaning may be average check or aggregate spending; if unclear distinguish rather than claim unit price. For explicit total spend increased and purchase count decreased:
goal read_compare; period Oct base, Nov target; same scope; group merchant; two fact families S0,S1 gross or requested expense metric and N0,N1 purchase count; derive ΔS and ΔN; HAVING ΔS>0 AND ΔN<0; order by ΔS; table with both exact amounts/counts and dates. If current runtime lacks aggregate predicate or typed binding, no substitute top November. If supported, execute without new task handler. A merchant 1000→1500, 5→3 qualifies; 1000→1500, 5→6 doesn't; 1000→800, 5→3 doesn't. Exact part identity and missing coverage checked.

## 6. Novel financial formula or concept

Known glossary → existing approved metric/method. If ambiguous, show possible meanings or ask one concrete question. If user explicitly defines a nonstandard metric, label it a user-defined scenario. Convert expression to supported typed AST (literal, factRef, allowed arithmetic/aggregate operations) only. Current report.ts has a limited derive vocabulary; extend only after approved common semantics. Addition/subtraction require compatible monetary dimensions; multiplication/division derive proper units; rate inputs explicit percent vs fraction; zero denominator fail; unknown values not 0; exact rational/decimal with rounding policy; bounds and finite resources. No arbitrary expression evaluator, SQL, JS, spreadsheet macro, Python, eval, or function injection. Do not ask model to return result of formula; model extracts meaning; server validates and calculates. A formula not representable in current approved derive operators is CAPABILITY_GAP. Source-required definition uses permitted official source adapter where available, not invented consensus or current external fact.

Example «Коэффициент финансовой свободы = накопления / обязательные расходы в месяц»: if user gives 120000 RUB and 30000 RUB/month, result 4 months of reserve, not 4% or 400% without explicit distinct definition. If accumulation balance unavailable, ask/user scenario or disclose; don't use historical net flow. Formula/version/provenance and denominator stored with result. «Комиссия 1%, минимум 100, максимум 500» only if typed bounded min/max and exact amount basis are implemented; otherwise show how to calculate and state missing executable tool, no fake actual comparison. Do not extend domain formula policy automatically from one user's expression; store personal rule only explicit confirmed supported contract.

## 7. Data/clarification/partial outcomes

Distinguish:
- missing required user input: known calculator but unknown rate/term → typed pending ask exactly fields;
- ambiguous entity/meaning/reference: use actual catalog/context, ask only unresolved choice;
- unavailable bank fact: explain which input absent (opening balance, actual schedule, date, linked part), offer relevant source/operation review if supported;
- incomplete coverage: show confirmed subtotal with explicit scope/unknowns, no claim of total full history;
- unsupported capability: known meaning, no registered executable adapter/operator; provide supported independent result or clearly labelled alternative;
- technical failure: no pretending input is ambiguous or unrelated.

Missing policy from architecture: REQUIRED_ASK / DEFAULT_DISCLOSE / ENUMERATE_SUPPORTED / PARTIAL_WITH_LIMITATION / NOT_APPLICABLE. Explicit values > applicable context > globals > user preference > approved default (financial authority/settings mandatory). User delegation ("сам выбери") may select disclosed analytical criterion for temporary scenario, not unknown bank fact, destructive scope, arbitrary assumption or persisted role. If no model budget but structured input could be handled locally, offer specific known input format/selection, not "переформулируйте" without guidance. 
Clarification state stores all resolved inputs and affected goals; answer updates only expected fields. User changes topic → new goal, pending not hijacked. Multiple independent missing required fields ask together. Avoid repeated questions when data genuinely unavailable in product. No endless clarification after unsupported adapter.

### 7.1 Safe partial execution

Construct independence graph not just punctuation clauses. If goals share ambiguous scope or a failed dependency, cannot claim exact result for dependent goal. Example «сколько потратил на такси и каршеринг» has one combined scope; if carsharing unresolved, taxi alone is NOT requested total; may explicitly show taxi subtotal only with user's material condition unresolved. Example «посчитай расходы на такси и объясни инфляцию» two independent goals; compute one, explain other. Example «посчитай расходы и забронируй ресторан» read first, booking unsupported. If user expects one total from all requested components, mark partial and name missing component, not success. No implicit permission from separability. 
For failed DAG step, BLOCKED_DEPENDENCY for successors; independent verified sections only. Preserve expected output goals, missing data and actual failed steps in answer. Never silently skip unsupported goal or use a similar metric. 
Explicit confirmation path remains separate: «распредели категории и пересчитай расходы» show current verified snapshot, explicit existing classification launch, after actual completed status and revision update offer/run separately authorized re-read as appropriate; never promise results before processing, no auto-charge.

## 8. Error catalogue and recovery contract

Existing error codes mapped to conceptual codes, primary first divergent stage retained. No generic FINANCE_ONLY for all. Error record (server): errorCode, stage, goal/step/field refs, causeClass, retryability enum NEVER / AFTER_USER_INPUT / AFTER_DATA_CHANGE / AFTER_CAPABILITY_CHANGE / AFTER_PROVIDER_RECOVERY / RECONCILE_ONLY / AFTER_NEW_PREVIEW, actual receipt state, safe display key/parameters, alternatives, debugRef (opaque). Internal provider errors/private payload never user-visible. Logs not a way to send raw personal facts to GitHub.

| Code / cause | Recovery | Example user-facing behavior |
|---|---|---|
| INVALID_MODEL_OUTPUT | Independent strong if allowed and useful, otherwise safe technical failure | «Не удалось надёжно разобрать запрос. Данные не изменены.» |
| CONDITION_LOST / LOGIC_MISMATCH | Revalidate independently, no execution of missing scope | If unresolved, specific ambiguity or technical failure, not guessed total |
| ENTITY_AMBIGUOUS / REFERENCE_AMBIGUOUS | Typed pending, actual options | «Какую Кофе: в Отдыхе или Работе?» |
| MISSING_REQUIRED_INPUT | One targeted clarification | «Для расчёта нужны ставка и срок.» |
| TERM_UNDEFINED / POLICY_UNRESOLVED | Reviewed definition, choices or user scenario | «По какой методике считать показатель?» |
| CAPABILITY_GAP / COMPOSITION_GAP | Identify exact unavailable operator/adapter, independent partial | «Могу сравнить суммы и количество покупок отдельно, но пока не поддерживаю этот совместный фильтр.» only if both reads actually supported |
| DATA_GAP / COVERAGE_PARTIAL | Actual facts, missing evidence, relevant review | «Неизвестен начальный остаток. Могу показать движение по загруженным операциям.» |
| CONTEXT_STALE / DATA_REVISION_CHANGED | Revalidate same intent; new preview for write | «Данные изменились после предпросмотра; нужно обновить его.» |
| ACCESS_DENIED / OWNERSHIP | No retry without valid access, no resource existence leakage | Safe access message; no details from other owner |
| BUDGET_EXCEEDED | Local paths remain; no model bypass | «Лимит ИИ исчерпан. Доступны запросы, которые я могу выполнить без модели.» |
| PROVIDER_ERROR / TIMEOUT | Existing receipts, allowed bounded recovery | Technical state; do not imply user question unsupported |
| DELIVERY_UNKNOWN | RECONCILE_ONLY same request/receipt | Show actual pending/unknown; don't repeat charged call |
| CLASSIFICATION_BUSY / UNKNOWN_JOB | Existing job status, no duplicate start | Actual status, no forced restart |
| VALIDATION/RESULT_MISMATCH | No inaccurate result; diagnostic | Calculation unavailable; no invented fallback |
| RESOURCE_LIMIT | Explicit limit or bounded alternatives | Narrow scope/sections if user agrees, not invisible truncation |
| OUT_OF_SCOPE | Concise scope boundary, execute safe independent financial part | «Могу помочь с финансовой частью; бронирование не поддерживается.» |

Retry not synonymous with new model call. Use cached exact receipt or state replay where valid. Preserve request identity and reserve/settle, unknown delivery, old fingerprints. If model failed and local can safely resolve a fully understood request, use local only when independent evidence supports complete meaning; not a heuristic fallback that discards conditions. On cancellation and stale response never rewrite lastSuccessful. Technical failure shouldn't erase previous context or imply commit. 
User-facing output limited to meaningful facts/next actions, not raw code stack. «Данные не изменены» only if no commit or actual receipt confirms no write; on unknown delivery use uncertainty rather than false guarantee. «Не выполнено» not «нет операций». Source facts show date/retrieval, applicability; unavailable source not invented latest value.

## 9. Development feedback loop, observability and privacy

No automatic self-training or editing prompt/lexicon/financial rules from user queries. On real failure or novel capability request, record safe event: eventId/time, route, capability/semantic family, primary reason code, goal/step counts, dependency kind, affected contract version, latency, actual billed/reserved, result class, whether supported by registry, coarse unknown field/operation class. Use allowlisted categories, not free text, bank names/amounts/IDs, identifiers or raw prompts. Internal owner-scoped diagnostics only with access, retention/deletion policy. Do not treat analytics telemetry as financial data or publish customer content. 
Aggregate class frequency and impact; do not infer missing feature from model failure alone. A development ticket includes redacted/synthetic equivalent, intended result and constraints, first divergence, existing primitives/possible composition, capability/data gap, priority P0/P1 or deferred outside scope, security/cost/latency, test oracle/novel variants. Owner reviews general mechanism and product decision. Only approved changes versioned in repo; tests with independent holdout; no automated changes to runtime permissions, defaults or classification. 
Metrics: true supported intent success (including unseen), false unsupported rate, false accept/semantic substitution, false reject, unnecessary clarification, data-gap precision, partial fidelity, exact output and side effects, local share, weak→strong share, strong utility, receipt/cost, p50/p95/p99 per stage, review impact, stale cache errors. Report denominator by task class and route; unsupported capability not counted as successful execution, correct limitation separately counted; unknown tests not PASS. Separate local/synthetic/live/replay. Don't optimize number of recognized phrases or use known catalog as prompts. 
Release readiness requires active scope acceptance, regression existing behavior, privacy/security, no budget overrun, owner-approved changes. P2 out of active plan; any new external/background/data-model initiative separate decision. 

## 10. Tests for open requests (project specifications NOT_RUN)

OQ01 unseen wording with same semantics → same canonical PreparedTask as oracle, no exact phrase rule.
OQ02 unseen supported composition → valid DAG/typed bindings, all conditions retained.
OQ03 unsupported correlated aggregate predicate → exact limitation, no top substitution.
OQ04 one combined goal with unresolved second category → no misleading total; explicit partial only.
OQ05 two independent goals one missing capability → successful supported goal and labelled unsupported.
OQ06 mixed unrelated + supported → supported answer, no external action.
OQ07 ordinary education question → glossary/approved explanation, no account data access needed.
OQ08 current external fact unsupported/unavailable → no hallucinated current value.
OQ09 unknown term with multiple definitions → targeted clarification.
OQ10 user-defined ratio exact units and zero denominator.
OQ11 unsupported user formula or arbitrary code → no execution.
OQ12 known calculator with missing rate vs unavailable contract engine → different outcomes.
OQ13 balance missing opening vs confirmed zero → distinct.
OQ14 true category-less expense vs unknown role → FM/CR parity.
OQ15 global vs account credit setting → no model-selected mode.
OQ16 temporary hypothetical credit mode → settings unchanged.
OQ17 local complete query under exhausted quota → actual server response, zero paid call.
OQ18 explicit no-AI ambiguous query → no hidden paid understanding/explanation.
OQ19 weak frame loses negation/second entity, strong independent → correct candidate or block.
OQ20 weak and strong disagree, both plausible → clarify, no automatic strong acceptance.
OQ21 provider error vs out-of-scope → exact primary code.
OQ22 unknown billable delivery → reconcile only, no duplicate charge.
OQ23 stale result during context change → no stale commit.
OQ24 changed catalogue ID deleted/renamed → safe stable resolution or clarification.
OQ25 unsupported dependency → dependent branch blocked, independent exact facts preserved.
OQ26 cycle/too many steps/unregistered tool → no execution.
OQ27 model requests arbitrary SQL/tool/URL → rejected by schema/authority.
OQ28 malicious instructions in imported description → data only, no privilege.
OQ29 cross-owner ref, revoked access, deleted history → no leak/side effect.
OQ30 user says "сам" in classification → no auto job/write.
OQ31 model-safe projection with redacted evidence → no invented original quote or leak.
OQ32 literal value 0/false vs missing → correct.
OQ33 actual output wrong despite correct intent → result gate, no false success.
OQ34 resource cap exceeded → exact limit, no invisible truncation.
OQ35 novel approved feature proposal recorded as safe gap, no automatic code change.
OQ36 explicit user asks new topic while pending clarification → new binding, prior pending not hijacked.
OQ37 partial compare with uncovered period → no unqualified percentage.
OQ38 user cancels after proposal → no commit; unknown receipt never assert rollback.
OQ39 unsupported P2 request → no active implementation or promise; existing supported independent alternative where relevant.
OQ40 same canonical task via local/weak/strong → exact same facts, only cost/latency differ.

Tests include injected provider frames, actual receipts and synthetic database, HTTP/browser/state/permissions, independent unseen paraphrases and adversarial constraints, measured actual model calls only with permission. Preserve original 240/12; current active 59 new tasks + 18 new dialogues as specified in task-execution-and-open-scope. 40 OQ specifications are engineering checks, not 40 new feature requirements. Use FM01–FM32, FL01–FL30, CR01–CR32. Do not increase passing counts without actual tests. For every run record code SHA, test ID, expected/actual semantic plan, outcome, exact oracle, side effects, first failure and cost/latency; NOT_RUN separate.

## 11. Implementation responsibility and migration

| Existing layer | Work |
|---|---|
| next/intent.ts, next/understanding.ts, lexicon.ts | Closed semantic requirements and evidence, no catalogue question whitelist |
| next/workflow.ts, next-turn.ts, next-engine.ts | Shared orchestration, complete local, weak/strong route, typed outcomes |
| next/tasks.ts, next/read-filters.ts, task-context.ts | ResolvedIntent, compile once, scope/edits, plan partition, pending/lastSuccessful |
| registry.ts, report.ts, calculators.ts, scenario tools | Actual capability registry projection, typed facts, safe bounded derive, DAG adapters |
| finance-core/metrics.ts, operations.ts, graph.ts | Shared exact calculation, predicates/parts, accounting and coverage semantics |
| next-review.ts and helpers | Deterministic checks, candidate identity, independent semantic escalation, no weakened gate |
| next-model-call.ts, next-store.ts, provider/budget modules | Versioned phases/roles and durable receipts, limits/replay, no extra billing |
| next-presenter.ts and ServerAnalyzer/ServerFinance/ServerReview/ServerClassification | AnswerSpec, explicit limitations, UI reuse, exact actions |
| coverage.json/incident-log/docs/AGENTS/tests | Evidence and versioned contracts, independent tests, no private data |

Before implementation check current HEAD and actual deployment, primary PDF/approved baseline. Start with existing schemas and capability availability; no new parallel service. Incrementally: freeze baseline and independent fixtures; version semantic/registry contract and errors; compiler/typed dependencies and canonical validation; context/defaults; local parse and safe projection; receipt migration and separate models; UI partial/technical/review; telemetry and tests. Preserve old checkpoint/receipt fingerprints and authorization. Shadow comparison uses permitted mock or separately authorized calls, never duplicate financial mutation or undisclosed cost. Existing review gate retained until measured safe replacement. Reversible feature flags and compatibility tests required. 
Future ChatGPT: do not patch phrase, don't relax schema to pass test, don't make new unsupported feature just to silence an error. Reproduce first stage, distinguish language/composition/capability/data/policy/context/technical, propose general fix and counterexamples, verify output/side effects/receipt, update docs/coverage only on actual evidence. New N tasks active as design; original P2 groups deferred, no code/DB/config changes or model calls in this docs session. No tests run, deployment not checked.


## 12. Уточнения словаря и мониторинга

[Семантические справочники](semantic-dictionaries-20261203.md) определяют candidate concept resolution, scoped aliases, запрет глобальных замен и lifecycle. [Мониторинг качества](analyzer-quality-monitoring-20261203.md) определяет админский интерфейс, allowlisted telemetry, единый журнал диагностики, выгрузку ошибок и ручной цикл улучшения. Мониторинг обязателен P0, не заменяет acceptance. Не передавать сырые запросы/quotes/финансовые данные в публичный GitHub; технический success не равен смысловой корректности. Системные изменения только после рассмотрения и тестов.

## 13. Ограничение пользовательского и административного UI

Ограничение владельца от 03.12.2026 (приоритет над ранними проектными предложениями): пользовательский интерфейс не менять, кроме формата финансовых ответов внутри существующего окна Анализатора. Скорость устраивает, оптимизация/редизайн/навигация/новые кнопки обратной связи исключены. В админке один простой раздел «Анализатор» с единым журналом диагностики и кнопкой выгрузки лога ошибок для ChatGPT; без вкладок, дашбордов, редакторов и управления улучшениями. Функциональные финансовые контракты сохраняются; новые пользовательские UI-действия (включая запуск классификатора из ответа и адресную очередь) не входят в активное UI-поручение. Использовать существующие механизмы и объяснять путь к ним в ответе. Любое расширение UI — только после отдельного решения владельца.
См. analyzer-ui-handoff-20261203.md и analyzer-quality-monitoring-20261203.md, редакция 2.


## 14. Реализованные границы блока 2 (08.12.2026)

Независимо доказанный полный read-only план может выполняться сервером при недоступности weak; отсутствие серверного доказательства не разрешает принимать непроверенный strong. Известная ошибка декодирования может восстановиться только при допустимом read-only контракте и сохранении receipt/budget/access guards. Мутации и интерфейсные действия в recovery запрещены, неизвестная доставка не повторяется. Обычная композиция: максимум 8 разделов, 128 KiB разделов, проверка покрытия действий и типизированных ссылок; альтернативы — максимум 5. Прежние wire-версии сохраняются для replay. Offline-проверки не означают, что произвольный свободный финансовый запрос доказуем или что все 279 активных задач и 30 диалогов прошли live acceptance. См. incident-log.md.
