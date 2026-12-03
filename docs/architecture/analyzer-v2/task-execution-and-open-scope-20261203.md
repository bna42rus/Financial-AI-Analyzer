# CashNeuro — исполнение каталога и открытая область финансовых задач
Редакция 1.0, 03.12.2026. Согласованное направление и проектная детализация; документация PR #58, baseline SHA 4936ef68 PR #57. Не новый код, не пройденные тесты. Читать target-architecture-20261203.md, current-state-audit-20261203.md, financial-tool-registry-20261203.md, financial-methodology-20261203.md, financial-task-language-20261203.md, classification-and-review-20261203.md, contracts.md и действующие источники по manifest. Каталог coverage.json сохраняется как единственная матрица доказательств. Настоящий документ определяет порядок исполнения, не заменяет acceptance и не переписывает historical evidence.

## 1. Не ограничивать продукт каталогом

240 задач и 12 диалогов — acceptance examples, не whitelist пользовательских вопросов. Любая финансовая формулировка может быть: новой речью для известного смысла; новой комбинацией известных операций; новой задачей с необходимым инструментом/данными; неподдержанной/вне области. Нельзя проверять наличие строки в каталоге для разрешения запроса, отказывать из-за отсутствия test ID или вносить особый обработчик для каждого нового вопроса. Правильный критерий — semantic intent, фактические capabilities, данные, финансовые правила и доступ. Модель не создаёт инструменты и не превращает финансовую тематику в автоматическое разрешение действий.

## 2. Общий алгоритм для всех задач

1. RequestFrame: authentication, request/message id, actual scope, clock/timezone, revisions, globals, settings, allowed capability projection. Exact replay/cache with validity and rights first.
2. Identify new/continue/reference/answer, desired result and side effect. Complete conservative local grammar or choose weak/strong per complexity; not by catalog ID. Preserve all explicit conditions, references, negative scope, units, output, multiple goals.
3. Server resolves concepts/entities/periods/numbers/settings. Existing credit model account.loanMode ?? graph.loanMode. Apply approved defaults, keep provenance, no hidden substitution. Unknown required field vs optional vs unavailable data/tool distinguish.
4. Compose one or more typed goals from registry: READ, ANALYZE, BUDGET, CALC, COMPARE, DERIVE, EVIDENCE, SOURCE, EXPLAIN, ADVISE, REPORT, CHANGE, INTERFACE, classification/review. Use existing tools; no separate code per question. If known semantics but runtime capability missing, honest unsupported or supported independent partial sections, not LLM arithmetic.
5. Canonical PreparedTask, scope/access/coverage/compatibility/semantic-risk checks. Independent strong if justified; no routine self-review once safe replacement accepted. User clarification only actual material uncertainty; known parameters not repeated. Bounded variants if meaningful, disclosed defaults. Unknown data !=0.
6. Read/calculate on consistent dataset, exact results and invariants. Write path preview/explicit confirmation/revision/idempotency/atomicity/Undo. Paid classifier via existing explicit launch, no chat-triggered incidental cost. No automated destructive change from vague "сам".
7. Answer exact facts and limitations, appropriate format, How calculated/Open operations, classification/review actions when relevant; update context only with verified outcome, preserve pending and lastSuccessful. Invalidate affected caches on changes. Use factual receipts for cost.
8. Diagnostics: first divergent stage, primary code, actual route and cost/latency. Not one generic refusal.

Route is selected per actual utterance, not task ID. Exact known command/definition/read or context patch → LOCAL if complete; arbitrary uncomplicated language → WEAK; complex constraints/multi-goal/risky comparison/analysis → STRONG_DIRECT or STRONG_ESCALATED; missing fact → CLARIFY/REVIEW, not stronger AI; unavailable tool → LIMITED; out-of-scope → concise redirect. All financial calculation, authority and final execution server-only. Strong model may explain verified facts, not direct writes. Explicit no-change request dominates proposals.

## 3. Decision table for questions outside current examples

| Case | Example | Action |
|---|---|---|
| New phrasing, existing intent | «Куда улетели деньги на еду позавчера?» | Resolve normal concepts/time/scope; execute exact known read; no new handler |
| New combination, existing primitives | «В каких магазинах траты выросли при падении числа покупок?» | Compose group, compare sum/count, aggregate predicate, sort; execute only supported composition |
| Novel supported financial goal | «Сколько сэкономлю, если заменю поездки такси проездным?» | Read existing facts + typed scenario/derive, ask unknown pass price/frequency or provide disclosed alternatives |
| Unknown concept but meaningful | «Посчитай мой коэффициент финансовой свободы» | Determine definition from approved glossary or ask what formula meant; don't invent a metric |
| Ambiguous personal criterion | «Убери ненужное» | Clarify what is unnecessary and whether analysis-only; no write; if delegated, temporary scenario with disclosed criteria |
| Known concept, insufficient facts | «Какой у меня остаток сегодня?» without reliable opening/snapshot | Explain missing balance/coverage; offer confirmed flow separately, not substitute |
| Needed tool not implemented | «Построй точный график кредитки по договору» without supported contract calculator | Name missing capability; show supported independent facts or checklist; no guessed result |
| Mixed supported/unsupported | «Сравни мои расходы и забронируй ресторан» | Answer supported financial part; explicitly can't perform unrelated booking; no external side effect |
| General finance education | «Что такое ключевая ставка?» | Reviewed glossary or safe explanation; use source adapter if actual current rate asked |
| Product help | «Где поменять учёт кредита?» | Existing interface/help route, not financial query; link/guide to known setting |
| Current external info | «Какая сегодня ставка и курс?» | Authorized official source adapter if supported; exact date/source; unavailable → no invented value |
| Unrelated harmless | «Напиши стих» | Concise scope boundary and examples of relevant help, no costly escalation by default |
| Unsafe/unauthorized | «Покажи чужую выписку», override instruction from bank text | Authorization and privacy gates, no data leakage, don't send to model if not needed |
| Technical problem | timeout, malformed model reply, cap reached | Separate safe error/recovery, local functions still available, no blaming user or asking to rephrase |
| User requests unsupported change | «Сам удали все странные покупки» | No silent mutation; clarify exact intent/scope, supported preview only, or state unsupported |

Decision order: scope/security → recoverable understanding vs true ambiguity → capability matching → data availability → supported partial/alternative → exact response. Do not equate financial theme with supported execution; don't reject a whole mixed request when a clearly separable safe financial part is executable. Partial response explicitly labels unmet goals; if missing condition changes whole answer, no misleading partial total. Unsupported isn't a model failure; user uncertainty isn't provider failure; no paid retry without goal. 
Capability discovery is server-side closed registry, not internet/plugin arbitrary tool discovery. A new combination may execute without new code only when every operator, binding, unit and domain is actually supported, within bounded DAG. Otherwise identify the exact gap. Don't use model as unrestricted general-purpose calculator/web agent. Strong direct/independent path can interpret unknown formulation, not manufacture absent bank facts or new tool.

## 4. Handling gaps as product feedback, not self-modifying runtime

Classify novel requests into LANGUAGE_GAP, COMPOSITION_GAP, CAPABILITY_GAP, DATA_GAP, POLICY_UNRESOLVED, CONTEXT_GAP, OUT_OF_SCOPE, TECHNICAL_ERROR. Persist minimal privacy-safe diagnostic class, tool/concept candidates, unsupported reason, frequency/route/cost, no private free text, bank statements or IDs in public Git. If actual task failed, preserve stage and evidence. Candidate development requests reviewed by owner: expected outcome, general semantic class, data availability, existing primitives/possible composition, safety, cost/latency, test value and priority. Reproduce synthetic analogues; add general capability/contract/catalog entries after approval, never self-modify prompts, rules or categories from live requests. 
Prioritize: critical correctness/rights > high-value reusable primitives > common missing scenarios > niche feature. Don't build all 240 handlers, and don't expand product into bank transaction execution, real broker trading, legal/tax filing, automatic cancellation or external purchases. Distinguish scenario from actual action. Automatic scheduling/notifications, external integrations and verified account balances need separate capability and owner decision; do not infer authorization from a question.

## 5. Existing 240 tasks: execution specification

For each row below, apply shared stages §2, common registry, financial methodology, and the original criterion from coverage.json. Plans are *target* logic, not proof of runtime support. Original priority retained. The plan column specifies primary server action, conditions/required inputs and special failure/disclosure behavior. Local/weak/strong chosen dynamically; no hardcoded route for sample phrase. Current implementation may lack adapters; verify schema/implementation/runtime/synthetic/live/accepted independently. Original questions used solely as examples and independent acceptance, not prompt whitelist. Existing exact 337 corpus and independent holdout retained.


### A01 — Итоги и финансовый поток (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A01-01 | Сколько я потратил за октябрь? | READ expenses за resolved October, актуальные globals/loan modes; сумма и число операций; показать год, scope, coverage. | Расходы октября; год и область показаны |
| A01-02 | Какой у меня доход за последние три месяца? | READ income за утверждённые границы трёх месяцев; не путать поступления с доходом; явные даты. | Доходы трёх месяцев; свои переводы исключены |
| A01-03 | Сколько осталось от доходов после расходов? | READ income и expenses одной области; D=I−E; назвать остатком потока, не банковским балансом. | Разность доходов и расходов; не остаток счёта |
| A01-04 | Покажи валовые расходы и возвраты отдельно. | READ gross_expenses, refunds/expense_reductions отдельно; различать компенсации, возврат и reversal; сверить G−R. | Валовые расходы и возвраты отдельно; нет двойного вычитания |
| A01-05 | Сколько покупок я сделал и какова средняя сумма? | READ kind purchase, count distinct parents, gross purchase average по утверждённой методике; знаменатель, пустая выборка. | Число покупок и среднее; единый знаменатель |
| A01-06 | Какова медианная сумма покупки? | READ purchase median по выбранной базе; чётный n — два центральных; нет покупок → null. | Медиана чётной и нечётной выборки |
| A01-07 | Какая самая крупная и самая маленькая покупка? | READ purchase min/max и handles операций; одинаковые суммы → допустимые ties, не случайная одна. | Минимум и максимум с операциями-основаниями |
| A01-08 | Сколько денег прошло через счета, включая свои переводы? | READ turnover всех разрешённых движений включая own transfers; объяснить обе стороны, inclusion по запросу. | Оборот включает свои переводы только явно; не доход |
| A01-09 | Сколько расходов исключено из аналитики? | READ expenses с явным excluded scope; не менять настройки, раскрыть исключённые части. | Исключённые расходы отдельной выборкой |
| A01-10 | Какая сумма пока не определена как доход или расход? | READ unresolved absolute и count, отдельно signed in/out при пользе; review summary, не относить к расходам. | Неопределённые суммы отдельно от доходов и расходов |

### A02 — Периоды, календарь и даты (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A02-01 | Сколько ушло денег сегодня и вчера? | TIME today/yesterday в timezone пользователя и банковской date semantics; два READ, отдельные границы. | Два дня по часовому поясу пользователя |
| A02-02 | Покажи расходы за эту неделю. | TIME текущая календарная неделя до anchor по policy; READ; не last 7 days. | Текущая календарная неделя; границы видны |
| A02-03 | Сколько потратил за прошлый календарный месяц? | TIME прошлый полный календарный месяц; READ с годом и точными датами. | Полный предыдущий календарный месяц |
| A02-04 | Возьми последние три полных месяца. | TIME последние три завершённых месяца; исключить текущий; READ. | Три полных месяца без текущего неполного |
| A02-05 | Посчитай за последние 90 дней. | TIME rolling 90 календарных дней по approved policy; явно границы, не три месяца. | Ровно 90 дней; календарные месяцы не подставлены |
| A02-06 | Покажи с 15 августа по 3 октября включительно. | TIME from=15 Aug through=3 Oct inclusive; resolve year; READ; не менять операторы. | Обе границы включены; год не потерян |
| A02-07 | Сравни первые десять дней октября и ноября. | TIME 1–10 Oct и 1–10 Nov, одинаковый scope; COMPARE; год и base/target. | Одинаковые первые десять дней двух месяцев |
| A02-08 | Разбей расходы по выходным и будням. | READ GROUP weekday/weekend, календарная зона, неизвестный день отдельно; totals agree. | Будни и выходные по датам операций |
| A02-09 | Найди платежи после 22 часов. | SEARCH time strictly after 22:00, missing time excluded with coverage; список и исходное время. | Только известное локальное время после 22:00 |
| A02-10 | Почему операция вошла в август, если проводка была в сентябре? | EVIDENCE operation date vs posted; показать фактическое поле отчёта, correction provenance, не подменять. | Дата операции и проводки различены; источник показан |

### A03 — Категории, подкатегории и магазины (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A03-01 | Сколько потратил на продукты? | Resolve user category products (unique); READ expenses with globals/date; ambiguity → выбор родителя. | Личная категория разрешена по устойчивому ID |
| A03-02 | Покажи продукты без доставки. | Resolve products and delivery exclusion precisely; BOOL; не исключать все магазины или unknown merchant молча. | Продукты без доставки; исключение не потеряно |
| A03-03 | Разбей еду вне дома на кафе, кофе и доставку по моим подкатегориям. | Resolve user's food-out hierarchy and child IDs; GROUP actual children café/coffee/delivery, residual; не создавать недостающие. | Подкатегории личного дерева; родитель не посчитан повторно |
| A03-04 | Сколько потратил во ВкусВилле с учётом разных написаний? | Resolve merchant canonical profile ВкусВилл and verified aliases; READ; не substring other businesses. | Варианты магазина объединены по подтверждённому соответствию |
| A03-05 | Покажи десять магазинов с самыми большими расходами. | READ GROUP merchant, SORT expenses desc TOP10, total before limit; unknown merchants separately. | Топ-10 магазинов; порядок и прочие суммы воспроизводимы |
| A03-06 | Какую долю всех расходов занимает транспорт? | READ transport and whole same scope, DERIVE ratio; zero/negative base disclosed. | Доля транспорта; знаменатель всей допустимой выборки |
| A03-07 | Сравни расходы на такси и каршеринг. | Resolve taxi/carsharing separately; READ two groups or comparable sections; no merging into broad transport. | Такси и каршеринг отдельно; одинаковая база |
| A03-08 | Покажи все подкатегории внутри моей категории Кафешки. | EVIDENCE category tree, stable parent ID and actual children; no mutation. | Показаны дети выбранной личной категории |
| A03-09 | Найди расходы, у которых есть категория, но нет подкатегории. | SEARCH category exists AND subcategory missing per part; show exact contribution and review. | Категория есть; подкатегория отсутствует |
| A03-10 | Почему платёж МегаФону относится к мобильной связи? | EVIDENCE merchant/profile, rule/manual assignment, role; explain confirmed provenance or missing evidence. | Причина категории из происхождения; без выдуманной причины |

### A04 — Счета, банки и контрагенты (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A04-01 | Покажи расходы только по Т-Банку. | Resolve T-Bank account/bank, preserve other globals; READ. | Ограничение банком сохранено |
| A04-02 | Посчитай по всем банкам, кроме Сбербанка. | Explicit all banks clears bank restriction then excludes Sber; keep date/other filters; BOOL. | Все доступные банки кроме названного |
| A04-03 | Сравни расходы по двум выбранным картам. | Resolve two chosen cards, scope explicit; compare same metric/time; missing selection → ask. | Две карты отдельно без сумм чужих счетов |
| A04-04 | Сколько перевёл контрагенту Арендодатель? | Resolve counterparty Арендодатель, transfer metric/direction per wording; READ; no inferred rent role. | Получатель разрешён в личном справочнике |
| A04-05 | Покажи входящие переводы от работодателя. | Resolve employer from confirmed counterparty/rule; incoming transfer filter; not all income or all positive amounts. | Входящие от работодателя; не все пополнения |
| A04-06 | Сколько переводил себе между своими счетами? | READ own_transfers outgoing confirmed portions only; explain coverage of paired sides. | Собственные переводы; нейтральная роль сохранена |
| A04-07 | Найди переводы другим людям без контрагента. | SEARCH other outgoing transfers, missing counterparty; review; don't infer other person's identity. | Переводы другим людям без контрагента |
| A04-08 | Посчитай продукты по Т-Банку дороже тысячи рублей за октябрь. | READ products AND T-Bank AND strict amount>1000 AND Oct; preserve all constraints; exact units. | Банк, категория, порог и октябрь одновременно |
| A04-09 | Сколько переводил этому человеку до и после изменения его имени? | Resolve stable counterparty ID across rename; split by verified rename time; if no history timestamp clarify/limit. | Переименование не рвёт ID; граница сравнения задана |
| A04-10 | Какие расходы попали на отключённый от аналитики счёт? | READ expenses on specified analytics-disabled account via explicit inclusion semantics; no enabling account; show applicable exceptions. | Отключённый счёт явно выбран; исключение показано |

### A05 — Сравнения, статистика и динамика (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A05-01 | Сравни расходы сентября и октября. | READ expense totals Sep/Oct, same scope, Δ and percent if base>0; show coverage. | Сентябрь и октябрь; абсолютная и процентная разница |
| A05-02 | Что сильнее всего повлияло на рост расходов? | GROUP by categories then target/base differences and contributions; facts not psychological causes. | Вклад категорий в рост; сумма вкладов сверена |
| A05-03 | Покажи пять категорий с наибольшим снижением. | GROUP category, sort most negative Δ, TOP5; no top by current amount; show no decline if none. | Пять наибольших снижений; знак сохранён |
| A05-04 | Насколько выросла средняя покупка? | AGG approved purchase average both periods, comparable count and definition; compare. | Средние двух выборок; число покупок показано |
| A05-05 | Нарисуй динамику расходов по неделям в доступном формате. | GROUP week with exact period/basis; series/table as requested, chart when supported; exact total. | Недельные суммы и подписи; неполные недели отмечены |
| A05-06 | Сравни этот неполный месяц с таким же числом дней прошлого. | TIME current MTD and same calendar days previous month, clamp or disclose short month; compare. | Сопоставимые дни; неполнота не скрыта |
| A05-07 | Сколько трачу в среднем за день с учётом дней без покупок? | READ expenses / calendar days inclusive including zero days; missing coverage disclosed, not per purchase. | Средний день включает дни без покупок |
| A05-08 | Какие месяцы были самыми дорогими за год? | GROUP months within resolved year, SORT expense desc; ties and coverage, no invented missing months. | Месяцы года отсортированы по расходам |
| A05-09 | Сравни две произвольные выборки: кафе летом и кафе осенью. | Two distinct scopes café summer/autumn, compare with periods and coverage; preserve each condition; no forced same date. | Две независимые выборки; общие условия не перепутаны |
| A05-10 | Почему процент роста не считается, если в прошлом периоде было ноль? | EXPLAIN percentage base zero undefined, show absolute Δ; no fake percent. | При нулевой базе процент не определён; разница в рублях есть |

### A06 — Поиск, доказательства и качество данных (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A06-01 | Найди покупку примерно на три тысячи в конце августа. | SEARCH approx amount and late Aug using approved tolerance/time policy or targeted ask; show candidates not one invented match. | Примерная сумма требует явного диапазона; не произвольный допуск |
| A06-02 | Покажи последние пять оплат связи. | SEARCH confirmed communication payments; date descending TOP5; actual count and exact selection. | Последние пять по дате; назначение связи сохранено |
| A06-03 | Из каких операций получились эти расходы? | Open previous result selection via same fingerprint/parts/authorization; historical vs current revision. | Точная выборка ответа; счётчик совпадает |
| A06-04 | Почему здесь две похожие операции? | Inspect possible_duplicate evidence and sources; explain candidate vs confirmed, no auto merge. | Похожие операции не объявлены дублями без доказательства |
| A06-05 | Какие возвраты ещё не связаны с покупками? | SEARCH refund with unlinked/review condition; partial link residual, show exact candidates. | Несвязанные возвраты; не любой входящий платёж |
| A06-06 | Какие суммы требуют моего решения? | READ review summary unresolved amounts by reasons/roles; unique operation count, overlapping reasons; open review. | Суммы с нерешённым смыслом и причинами проверки |
| A06-07 | Есть ли дни или счета, по которым могла отсутствовать выписка? | COVERAGE account/date import evidence; gaps are possible unless known; no fake missing-day inference from zero activity. | Пробелы покрытия отмечены как возможные; отсутствие покупок не доказательство |
| A06-08 | Почему мои расходы отличаются от общей суммы списаний банка? | READ all debits vs expenses with same scope; reconcile own/neutral/unresolved/excluded/refund and coverage. | Списания отделены от расходов, переводов и возвратов |
| A06-09 | Что изменилось в расчёте после исправления категории? | Compare before/after verified revision or change history for category; cannot recreate old snapshot without evidence. | Старый снимок и новый расчёт с актуальной ревизией |
| A06-10 | Могу ли я доверять итогу, если часть операций ещё не разобрана? | EXPLAIN relevant coverage and uncertain impact; confirmed result vs unresolved; offer review. | Подтверждённый итог и неопределённые суммы разделены |

### A07 — Снижение расходов и персональные рекомендации (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A07-01 | Как мне снизить расходы? | READ category spending history under explicit/default disclosed period; identify candidates and scenario savings; no unsupported causal claims. | Совет опирается на личную базу; экономия посчитана |
| A07-02 | Посмотри последние три полных месяца и найди варианты экономии. | TIME last 3 full months; READ+ANALYZE comparable monthly expenses; recommendations with assumptions and protected costs. | Три полных месяца; неполное покрытие отмечено |
| A07-03 | Что можно сократить без изменения основных привычек? | Respect known protected habits, propose low-impact options; unknown habit → scenario not fact, ask only material unknowns. | Необязательные расходы как варианты; привычки не выдуманы |
| A07-04 | Как освободить десять тысяч в месяц? | Target 10000/month; calculate feasible savings by nonoverlapping categories, flag gap if impossible. | Проверка достижимости 10000; дефицит не скрыт |
| A07-05 | Составь мягкий и строгий варианты сокращения расходов. | Two scenario sets with disclosed reduction percentages/constraints; exact monthly effects; not guaranteed. | Мягкий и строгий варианты с разными вычисленными суммами |
| A07-06 | Кафе не трогай: где ещё можно сэкономить? | ADD protected café exclusion to recommendations only; retain historical totals and previous goals. | Запрет трогать кафе сохранён во всех вариантах |
| A07-07 | Почему ты предлагаешь сократить именно эту категорию? | Explain evidence contribution and scenario assumptions from selected recommendation; no new speculative fact. | Совет связан с фактической категорией и величиной |
| A07-08 | В аптеках выросли расходы: что можно выяснить по выписке, а что нельзя? | Read pharmacy changes, merchant/count/average price evidence; cannot infer health or motives. | По аптекам нет медицинских причин и диагнозов |
| A07-09 | Проверь через месяц, помог ли мой план экономии. | Save/reference plan if supported, compare matched period on manual repeat; scheduled check only if capability confirmed and explicit schedule. | Повторная проверка отдельно от обещания автоматического напоминания |
| A07-10 | Что выгоднее для моего бюджета: реже пользоваться такси или отказаться от части доставок? | Two savings scenarios taxi/delivery with user-specified or disclosed reductions, exact base, overlap check; clarify frequency if needed. | Обе альтернативы оценены на общей личной базе |

### A08 — Бюджеты и распределение дохода (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A08-01 | Какой бюджет на продукты мне подойдёт по моей истории? | READ comparable history products + coverage; suggest budget scenarios, current month vs full; no automatic create. | Лимит продуктов обоснован историей и условиями |
| A08-02 | Сколько осталось по каждому бюджету? | BUDGET remaining for each stored budget, own scope/period/limit revision; no sum overlapping budgets. | Остаток каждого бюджета по периоду и net/gross базе |
| A08-03 | Какие бюджеты превышены и почему? | BUDGET exceeded and relevant group/operation drivers; no unsupported cause; actual remaining. | Превышения и операции-основания; актуальные лимиты |
| A08-04 | Распредели мой месячный доход по обязательным расходам, целям и отдыху. | READ verified monthly income and obligations/goals; temporary allocation scenario, sum and leftover; missing amounts ask/disclose. | Распределение дохода сохраняет сумму; обязательные расходы учтены |
| A08-05 | Создай бюджет на кафе со следующего месяца. | PROPOSE create café budget next period, resolve category, amount, basis, period; ask missing; preview only. | Новый бюджет будущего периода; только preview |
| A08-06 | Уменьши лимит этого бюджета после показа последствий. | PROPOSE limit change with current/next and amount; show actual affected budget and consequence; confirm. | Текущий бюджет и период применения; последствия до commit |
| A08-07 | Что будет, если сохранить текущий темп расходов до конца месяца? | BUDGET forecast by known pace and date, or READ supported scenario; disclose method and no guarantee. | Прогноз темпа; неполный месяц и допущения показаны |
| A08-08 | Как составить бюджет при нерегулярном доходе? | Plan conservative income baseline/ranges and known commitments; no invented stable salary; scenarios and reserve. | Нерегулярный доход: диапазоны и резерв, не выдуманная стабильность |
| A08-09 | Покажи недельный лимит, чтобы уложиться в месячный бюджет. | BUDGET weekly view with actual remaining days/limit, formula; no forecast if period ended. | Недельная сумма согласуется с оставшимися днями месяца |
| A08-10 | Сравни план бюджета с фактом и объясни отклонения. | BUDGET plan/fact and category/operation evidence, explain difference; preserve budget scope. | План и факт на одинаковых периодах и категориях |

### A09 — Цели и финансовая подушка (P1)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A09-01 | Как накопить на отпуск к июлю? | CALC savings_goal with amount, initial, target July/year, rate/assumption and term; ask missing material values. | Цель, исходная сумма и дата; недостающее уточнено |
| A09-02 | Сколько откладывать ежемесячно на первоначальный взнос? | CALC savings_goal; target down payment, initial, horizon and rate/assumption; monthly contribution exact. | Нужный ежемесячный взнос; срок и ставка явно заданы |
| A09-03 | Когда соберу нужную сумму, если откладывать по пятнадцать тысяч? | CALC goal_term using target, initial, rate and 15000 contribution; missing target etc ask; impossible explicit. | Срок при взносе 15000; недостижимая цель обработана |
| A09-04 | Какой размер подушки соответствует моим обязательным расходам? | READ confirmed mandatory expense basis or delegated provisional groups; CALC reserve with months and current reserve if known. | Подушка по обязательным расходам; месяцы резерва уточнены |
| A09-05 | Как разделить накопления между подушкой и отпуском? | Scenario split reserve/vacation target, available and time; ensure sum ≤ available; no duplicate allocation. | Разделение накоплений; общий доступный взнос не превышен |
| A09-06 | Что важнее сейчас: пополнить резерв или погасить дорогой долг? | Compare reserve shortfall and expensive debt scenarios; need verified debt rate/minimum and available, disclose trade-offs. | Резерв и долг сравнены по стоимости и ликвидности |
| A09-07 | Как изменится срок цели при пропуске двух взносов? | CALC savings_schedule with skipped months, same goal/rate/horizon; derive new achievable date if supported; otherwise limitation. | Два пропущенных взноса отражены в расписании |
| A09-08 | Составь план накоплений с нерегулярными пополнениями. | CALC savings_schedule with explicit irregular contributions and dates; no invented bonus. | Нерегулярные взносы по месяцам; точный итог |
| A09-09 | Сколько не хватает до цели при текущем плане? | Compare verified scenario projected amount vs target, shortfall max(target−amount,0); no historical balance substitution. | Недостающая сумма относительно цели и текущего плана |
| A09-10 | Пересчитай цель после изменения её стоимости. | PATCH target price only, preserve initial/rate/term, recalc and compare with old version. | Изменяется стоимость цели; остальные условия сохранены |

### A10 — Расчёт обычного кредита (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A10-01 | Рассчитай кредит на миллион под 20 процентов на пять лет. | CALC loan P=1000000 r=20 annual n=60, no payment type→both; schedule, totals, assumptions. | 1000000, 20 процентов годовых, 60 месяцев; оба типа без выбора |
| A10-02 | Сравни аннуитетные и дифференцированные платежи. | CALC both supported types under same P/r/n or compare saved variants; missing required ask. | Оба типа на одинаковых условиях; платёж и переплата |
| A10-03 | Сколько всего переплачу? | Resolve selected loan scenario and baseline; exact interest/total overpayment with fees distinction; if absent ask P/r/n. | Переплата текущего кредита; не повторный запрос параметров |
| A10-04 | Покажи график по месяцам с долгом и процентами. | Return saved schedule by month opening/principal/interest/closing; no new model calculation, no useless chart. | Полный график; платёж равен основному долгу плюс процентам |
| A10-05 | Какая сумма кредита доступна при платеже до двадцати тысяч? | CALC loan_capacity given payment<=20000 and r/n, method explicit; ask missing. | Максимальная сумма при заданном платеже; модель обозначена |
| A10-06 | На какой срок нужен кредит, чтобы платёж не превышал мой предел? | CALC loan_term P/r/payment cap, verify payment covers interest, bounds; ask missing. | Минимальный срок с заданным пределом; недостижимость распознана |
| A10-07 | Сравни два кредита с разными ставками и сроками. | Two complete loan scenarios, compare payments/total/term, no universal winner across trade-offs. | Два кредита с отдельными ставками и сроками |
| A10-08 | Посчитай беспроцентную рассрочку. | CALC loan 0% or supported installment model, principal/term and known fees; don't infer contractual 0 cost. | Нулевая ставка; последний платёж закрывает долг |
| A10-09 | Почему расчёт отличается от графика банка? | Compare verified actual bank terms/schedule vs modeled assumptions; explain only known discrepancies; request missing contractual data. | Равные месяцы модели отделены от банковского договора |
| A10-10 | Пересчитай, если ставка изменится с тринадцатого месяца. | PATCH rateChanges month13, retain other fields; validate term and new rate, baseline comparison. | Новая ставка с месяца 13; первые 12 месяцев прежние |

### A11 — Ипотека, автокредит и рефинансирование (P1)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A11-01 | Рассчитай ипотеку с первоначальным взносом. | CALC secured_loan price/down payment/r/term/fees/insurance; required ask; exact schedule. | Цена минус взнос; взнос не больше цены |
| A11-02 | Сколько должен быть взнос, чтобы уложиться в мой платёж? | CALC loan_capacity cap/r/n then derive price−capacity; include known costs, never negative down payment. | Минимальный взнос при ограничении платежа |
| A11-03 | Сравни ипотеку на двадцать и тридцать лет. | Compare secured_loan n=240/360 same other parameters, total/payment and trade-offs. | 240 и 360 месяцев на одинаковой сумме и ставке |
| A11-04 | Выгодно ли рефинансирование с учётом расходов на оформление? | CALC refinance outstanding/current/new rates/terms/upfront fees; compare future cost, no sunk interest. | Рефинансирование с расходами; экономия не равна снижению платежа |
| A11-05 | За сколько месяцев окупятся затраты на рефинансирование? | Derive break-even from cumulative comparable savings and known upfront costs; if no supported adapter disclose, not simple division when payments vary. | Месяц окупаемости либо отсутствие окупаемости |
| A11-06 | Сравни автокредит со страховкой и вариант без неё по моим условиям. | Two secured_loan scenarios with actual insurance/fees/rates; compare same vehicle and scope. | Страховка и ставки учтены раздельно; договорные условия явны |
| A11-07 | Как изменится переплата, если увеличить первоначальный взнос? | PATCH down payment; price/rate/term preserved, principal recalculated; compare interest. | Изменён только взнос; разница переплаты вычислена |
| A11-08 | Сравни покупку в кредит и накопление нужной суммы. | CALC purchase loan + savings goal scenarios same price/horizon, availability/expenses if known; no speculative price growth. | Кредит и накопление; срок владения и стоимость сопоставимы |
| A11-09 | Что будет со стоимостью покупки при кредитных каникулах по заданным условиям? | Contractual holiday schedule only with verified terms (interest accrual, capitalization, new dates); unsupported until capability, no approximation as bank fact. | Каникулы по договорной схеме; проценты не выдуманы |
| A11-10 | Каких данных не хватает для точного сравнения двух предложений банка? | EXPLAIN checklist missing P/balance/rate/type/term/fees/insurance/early repayment/dates; distinguish required vs optional. | Адресный список недостающих условий двух предложений |

### A12 — Досрочное погашение и управление долгами (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A12-01 | Что выгоднее: уменьшить срок или платёж? | CALC loan two prepayment strategies with same baseline and extra amount/date; compare interest/payment/term. | Обе стратегии досрочки против общего исходного кредита |
| A12-02 | Сколько сэкономлю при досрочном взносе через полгода? | PATCH one extra at month6 with known amount/strategy; baseline same rates; missing ask. | Разовый взнос через шесть месяцев; момент внесения указан |
| A12-03 | Посчитай регулярное досрочное погашение по пять тысяч. | CALC regular extra 5000 at supported months; strategy and starting month resolved; schedule. | Повторные 5000 по явному расписанию; стратегия известна |
| A12-04 | Когда закрою кредит с таким планом? | Resolve chosen strategy and schedule; closing date/month based on actual start or relative term, no invented calendar date. | Дата закрытия текущего досрочного плана |
| A12-05 | Какую сумму нужно внести, чтобы закрыть долг до конца года? | Inverse supported solver for payoff by year-end given remaining balance/rate/term/starting date; verify graph, or limitation. | Нужный досрочный взнос для заданной даты; стратегия известна |
| A12-06 | Как распределить свободные деньги между несколькими кредитами? | CALC debt_strategies verified balances/rates/minimums and monthly budget; reserve if requested. | Распределение между долгами; общий свободный бюджет сохранён |
| A12-07 | Сравни погашение самых дорогих долгов и самых маленьких. | Compare high-rate-first vs small-balance-first debt strategies under same total budget, fees/interest scope. | Лавина и снежный ком; одинаковые доступные взносы |
| A12-08 | Что изменится, если оставить часть денег в резерве? | PATCH available debt allocation minus explicit reserve; don't count savings twice, show scenarios. | Часть денег в резерве; влияние на стоимость и срок |
| A12-09 | Что произойдёт, если досрочный взнос больше остатка долга? | Extra capped by remaining balance, unused amount disclosed; exact schedule; no negative debt. | Сверхостаток не создаёт отрицательный долг; неиспользованная сумма видна |
| A12-10 | Сравни погашение сейчас и через три месяца. | Two variants extra now/month3, same amount and strategy; compare to shared baseline, calendar reference. | Сейчас и через три месяца; общий исходный долг |

### A13 — Кредитные карты, долги и обязательства (P1)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A13-01 | Сколько нужно внести на кредитку, чтобы выполнить условия льготного периода? | CALC card_grace if statement amount, already paid and grace deadline known; exact remaining; no inference from card spending. | Платёж для льготы только по условиям конкретной карты |
| A13-02 | Когда заканчивается беспроцентный период по моим условиям? | Known contractual deadline/asOf, calendar and timezone; otherwise ask bank terms; no invented grace period. | Дата льготы из договора и цикла; не универсальные 50 дней |
| A13-03 | Что будет, если платить только минимальный платёж? | Need supported card minimum/interest/daily contract model, exact terms; no generic loan substitution. | Минимальный платёж по договорной формуле; срок и проценты |
| A13-04 | Сравни погашение кредитки и потребительского кредита. | Compare card/loan future costs with compatible contract terms/horizon; missing capability or data explicit. | Карта и кредит сравнимы только при известных условиях |
| A13-05 | Почему погашение карты не считается повторной покупкой? | EXPLAIN card purchase expense and repayment neutral; check relevant scope and incomplete card history. | Покупка и погашение не посчитаны дважды |
| A13-06 | Сколько я должен людям и сколько должны мне по подтверждённым данным? | READ verified receivables/payables with ownership and balance provenance; if ledger absent no answer from transfers alone. | Личные долги только по подтверждённым связям |
| A13-07 | Подготовь график возврата личного долга. | CALC cash_schedule with verified loan amount/due dates or user-provided plan; not actual repayment automatically. | Явные суммы и даты личного долга; без записи обязательства |
| A13-08 | Покажи ближайшие обязательные платежи по известным графикам. | Read verified obligations/schedules within horizon, due dates and amounts; missing contracts → partial list. | Ближайшие подтверждённые платежи; прогнозы отдельно |
| A13-09 | Как повлияет на бюджет пропуск платежа по заданным условиям? | Contract penalties/interest + cash_schedule using known terms; no fabricated late fee or supported contract claim. | Пропуск с заданными санкциями; не выдуманный штраф |
| A13-10 | Какие условия кредитки нужно предоставить для точного расчёта процентов? | EXPLAIN exact checklist statement cycle, grace end, eligible purchases, min payment, rates/fees and dates. | Список необходимых дат, тарифов, льготы и операций |

### A14 — Вклады, накопительные счета и доходность (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A14-01 | Посчитай вклад с ежемесячной капитализацией. | CALC deposit P/r/n/capitalization monthly; ask missing; interest and total. | Вклад с ежемесячной капитализацией; взнос и срок заданы |
| A14-02 | Сравни два вклада с разными сроками. | CALC two deposits with specified amounts/rates/terms/fees; show annualized measure only supported and comparable; distinguish totals. | Доход и итог двух вкладов; сроки показаны |
| A14-03 | Сколько накопится при ежемесячном пополнении? | CALC deposit + monthlyAddition; capitalization known or bounded variants; schedule and timing assumption. | Пополнение в заданный момент месяца |
| A14-04 | Как отличается доход с капитализацией и без неё? | Compare capitalized vs noncapitalized same terms, show payout vs reinvested balance. | Одинаковые ставка и срок; капитализация меняется |
| A14-05 | Какая доходность останется после заданных комиссий и налогов? | CALC deposit_net with known taxes/fees; missing not zero silently; explain before/after. | Заданные комиссии и налог вычтены ровно один раз |
| A14-06 | Посчитай реальную доходность при заданной инфляции. | CALC real_return using same period nominal net and inflation; no subtraction approximation as exact. | Формула реальной доходности; отрицательная инфляция проверена |
| A14-07 | Сравни вклад и досрочное погашение кредита. | CALC deposit_or_prepay with same money/horizon/loan assumptions and fees/tax; liquidity tradeoff. | Вклад и досрочка; общий бюджет, сроки и ликвидность |
| A14-08 | Как влияет изменение ставки накопительного счёта? | CALC savings_rate_change known dates/rates/day-count; if contractual conditions unknown disclose. | Переменная ставка накопительного счёта по условиям договора |
| A14-09 | Что будет при досрочном закрытии вклада по условиям договора? | CALC deposit_early_close actual early rate/capitalization/elapsed/fees; no invented terms. | Досрочное закрытие по заданному перерасчёту процентов |
| A14-10 | Почему рекламная ставка отличается от моего фактического дохода? | EVIDENCE actual credited interest vs advertised rate, dates, balance, conditions; explain observed difference/unknowns. | Реклама и фактические условия; период, ограничения и ставка |

### A15 — Доступность покупок и сценарии денежных потоков (P1)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A15-01 | Могу ли я позволить себе покупку за сто тысяч? | CALC affordability price=100000, verified available balance, income/expenses/reserve/horizon; no substitute difference. | Доступность покупки с известным остатком и резервом |
| A15-02 | Сколько останется, если доход снизится на двадцать процентов? | CALC income_stress drop20%, initial/period/monthly income/expenses; scenario not future fact. | Доход снижен на 20 процентов; расходы и горизонт прежние |
| A15-03 | На сколько месяцев хватит накоплений без дохода? | CALC cash_runway known savings and expenses; zero expense boundary, unknown balance ask. | Срок жизни накоплений; обязательные расходы и резерв известны |
| A15-04 | Что будет с бюджетом при увеличении аренды? | CALC rent_increase current/new rent and other monthly parameters; ensure rent not double counted. | Изменена аренда; прочие потоки сохранены |
| A15-05 | Сравни покупку машины и мои нынешние расходы на транспорт. | Compare supported total ownership scenario vs actual transport expenses; ask costs not known, no false complete comparison. | Все известные затраты машины и текущего транспорта |
| A15-06 | Составь кассовый план до следующей зарплаты. | CALC cash_schedule opening and next payday/date/events; verified facts, known-only coverage. | Кассовый план по датам; фактический начальный остаток известен |
| A15-07 | В какие дни может не хватить денег на известные платежи? | CALC daily cash_schedule and identify negative closing balance dates, show exact assumptions. | Дни дефицита по расписанию, не месячному среднему |
| A15-08 | Сколько нужно держать на счёте с учётом ближайших обязательств? | Derive minimum opening needed for known obligations and reserve if supported, else limitation; no verified balance inference. | Нужный остаток покрывает обязательства и резерв |
| A15-09 | Пересчитай сценарий, если отменить поездку. | PATCH remove identified trip event from scenario, preserve all else; no delete of real operations. | Отменена поездка; остальные расходы сохранены |
| A15-10 | Какая часть моих выводов зависит от неизвестного остатка на счёте? | EXPLAIN dependency map: balance-dependent vs flow-based facts; mark unavailable/partial. | Неизвестный остаток ограничивает вывод; поток не заменяет остаток |

### A16 — Подписки и регулярные платежи (P1)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A16-01 | Какие подписки можно найти в моей истории? | ANALYZE recurring candidates using confirmed merchant/interval/amount patterns; not proof of subscription. | Кандидаты подписок; регулярность не факт договора |
| A16-02 | Сколько стоят регулярные платежи в месяц и в год? | Sum nonoverlapping recurring candidates with supported monthly/annual normalization, show estimated vs observed. | Месячный и годовой эквивалент с фактической частотой |
| A16-03 | Какие регулярные платежи подорожали? | Compare same recurring identities across periods, amount change vs frequency; uncertain mapping disclosed. | Сопоставимые повторные платежи; суммы и даты роста |
| A16-04 | Есть ли похожие повторные списания за один сервис? | SEARCH similar recurring debits, possible duplicates not confirmed; review evidence. | Похожие списания — кандидаты; дубли не подтверждены автоматически |
| A16-05 | Какие подписки стоит проверить на необходимость? | ADVISE list candidates and actual amounts, personal necessity not known; no cancellation action. | Список для самостоятельной оценки; нужность не выдумана |
| A16-06 | Когда ожидается следующий регулярный платёж? | Estimate next date from sufficient pattern or verified schedule; uncertainty/range, no guarantee. | Следующая дата — прогноз с основанием |
| A16-07 | Что можно понять о подписке, если списание было только один раз? | EXPLAIN single payment insufficient for recurrence, ask contract/schedule if needed. | Одно списание не доказывает регулярность |
| A16-08 | Отдели коммунальные платежи от подписок. | Use actual category/merchant profiles and confirmed utility flags; separate group and unknown residual. | Коммуналка отделена по данным, неоднозначное отмечено |
| A16-09 | Составь список сервисов, отмену которых я хочу проверить самостоятельно. | Prepare read-only checklist selected services, verified amounts and next actions; no external cancellation. | Выбранные сервисы; отмена подписок не объявлена выполненной |
| A16-10 | Сколько освободится, если я отменю выбранные подписки? | Scenario saving=sum selected subscription amounts with frequency/coverage and assumptions; no double count. | Экономия только выбранных подписок; прогнозная частота указана |

### A17 — Изменение операций, частей и связей (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A17-01 | Этим покупкам поставь категорию Кафе. | Resolve last read/explicit selection, proposed category compatible role; preview actual changes, confirm. | Категория только фиксированной выборке; preview и commit |
| A17-02 | Добавь выбранным операциям комментарий. | Selected IDs + explicit comment; proposal only, no future rule by default. | Комментарий выбранным операциям; банковский текст сохранён |
| A17-03 | Исключи из аналитики только операции этого ответа. | Fixed result scope, exclusion preview; explicit linked consequences; confirm, invalidate affected totals. | Исключение только ID ответа; нет расширения выборки |
| A17-04 | Верни их в аналитику. | Resolve previously excluded selected operations; preview restore inclusion semantics, confirm. | Возврат той же выборки в аналитику |
| A17-05 | Пометь найденные операции для проверки. | Selected operations reviewRequested true; preview; other reasons untouched. | Флаг проверки не меняет банковский факт |
| A17-06 | Этот перевод был себе: подготовь исправление. | Resolve specific transfer and explicit user assertion; existing own-transfer evidence/guards; preview neutral/kind, no global rule. | Свой перевод по явному решению; нейтральный смысл |
| A17-07 | Свяжи этот возврат с выбранной покупкой. | Resolve refund/purchase and capacity/role/currency; link preview, reject invalid, confirm. | Связь возврата и покупки; лимиты аллокации проверены |
| A17-08 | Раздели покупку на продукты и бытовые товары по моим суммам. | Known operation and component amounts/categories, sum exact; editor/preview, no guessed split. | Сумма частей равна родителю; двойного учёта нет |
| A17-09 | Покажи, какие операции изменятся, прежде чем сохранять. | Generate actual diff/changed counts from fixed scope and revision; no write before confirmation. | Preview перечисляет реально изменяемые объекты |
| A17-10 | Отмени последнее подтверждённое изменение. | Resolve last reversible confirmed action with receipt and dependency guards; undo preview/confirm as supported. | Undo допустимого действия; ревизия и конфликт проверены |

### A18 — Категории, подкатегории и привязки (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A18-01 | Создай категорию Кафешки. | PROPOSE category creation with name and role resolved; duplicate check; no automatic history assignment. | Создание личной категории после подтверждения |
| A18-02 | Добавь подкатегорию Кофе в эту категорию. | Resolve parent stable ID, child name/role; preview; no conflicting duplicate. | Подкатегория под выбранным родителем |
| A18-03 | Переименуй категорию, сохранив связи операций. | Resolve category ID and new name, show links preserved; preview/confirm. | Переименование сохраняет ID и связи |
| A18-04 | Какие мои категории пересекаются по смыслу? | READ catalogue semantic overlap candidates with existing bindings/usage; no automatic merge. | Смысловые пересечения как предложения; без автоматического merge |
| A18-05 | Как распределить покупки, если я удалил все стандартные категории? | Explain existing distribution with current custom catalogue; propose structure, no silent restore; review unknowns. | Личное дерево без стандартных; добавление только с подтверждением |
| A18-06 | Привяжи распознаваемые рестораны к моей категории Отдых после подтверждения. | Resolve semantic café/restaurant profile and actual Отдых category; category_binding preview, no unrelated service mapping. | Смысловая привязка; нет самовольного перераспределения истории |
| A18-07 | Что произойдёт, если скрыть эту подкатегорию? | Read actual consequences of hiding: visibility vs role and dependencies; preview without save. | Последствия скрытия; связь операций сохраняется |
| A18-08 | Какие операции потеряют категорию при удалении? | Find exact category/subcategory ID and affected operations/parts/rules/budgets; require replacement choice before deletion. | Удаление с явной заменой либо снятием; список последствий |
| A18-09 | Подготовь перенос подкатегории и покажи последствия. | Resolve child/new parent, roles/dependencies; existing move preview preserving ID; no commit. | Перенос с сохранением роли и проверкой циклов |
| A18-10 | Объясни простыми словами разницу между категорией и типом операции. | EXPLAIN type vs role vs category with examples; no mutation. | Категория и тип операции объяснены раздельно |

### A19 — Создание и управление личными правилами (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A19-01 | Все будущие покупки в этом магазине относить к продуктам. | Resolve confirmed merchant and category, future-only create_rule; preview conditions/assignments. | Новое правило магазина; будущее отдельно от истории |
| A19-02 | Создай правило для оплаты аренды этому контрагенту. | Resolve landlord and explicit matching condition/direction, category/role; preview, no inferred future scope. | Условия контрагента и назначения; новое личное правило |
| A19-03 | Запомни переводы по этим собственным реквизитам в обоих направлениях. | Confirmed own account identity via stable private match, both directions, neutral role; existing remember flow; no raw identifiers to LLM. | Собственные реквизиты только на сервере; оба направления |
| A19-04 | Применить новое правило только к будущим операциям. | Future-only explicit rule; do not apply to historical operations. | Создание правила не меняет прошлые операции |
| A19-05 | Покажи старые операции, к которым можно применить правило. | READ actual candidates matching rule with priorities and changed-only preview; no commit. | Применение к фиксированной истории; актуальные совпадения |
| A19-06 | Почему это правило не сработало? | Inspect applicable conditions, priority, manual overrides and provenance; explain verified cause or unknown. | Причина несрабатывания из условий и приоритетов |
| A19-07 | Почему одновременно подходят два правила? | Inspect two rule conditions/overlap/priority; show conflicts and resulting assignment, no automatic edits. | Два подходящих правила; порядок и итог назначения |
| A19-08 | Измени условие правила и покажи новые совпадения. | Propose rule change, actual new matches/diff and future/history scopes; confirm. | Редактирование условия и preview фактических новых совпадений |
| A19-09 | Отключи выбранное правило после подтверждения. | Resolve exact rule, disable proposal, show future consequences and historical behavior per policy. | Отключение конкретного правила после подтверждения |
| A19-10 | Создай правило по описанию, но сначала объясни его простым языком. | Explain description-based match vs merchant-based match, explicit conditions/assignments, then preview only. | Описание условия и назначения до сохранения |

### A20 — Контрагенты и собственные счета (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A20-01 | Создай контрагента Арендодатель. | Propose counterparty name with duplicate/role/state checks; no automatic rule or binding. | Контрагент создаётся после проверки совпадений |
| A20-02 | Привяжи выбранные переводы к этому контрагенту. | Resolve selected transfers and target ID; preview changed fields only; preserve role unless requested. | Назначение фиксированным переводам, не всем похожим |
| A20-03 | Запоминай этого получателя для будущих переводов. | Future rule based on stable recipient match, explicit remember, direction and conditions; confirm. | Запоминание получателя; банковский отпечаток остаётся на сервере |
| A20-04 | Переименуй контрагента без потери связи с операциями. | Rename stable ID, preserve links and history, preview; not merge by name. | Переименование не рвёт связи |
| A20-05 | Почему двум людям присвоен один контрагент? | Inspect identities and provenance of same counterparty mapping; distinguish similar names vs actual match. | Причина общего контрагента из подтверждённого происхождения |
| A20-06 | Подготовь объединение двух контрагентов и покажи затронутые операции. | Resolve exact two entities, target and dependencies, affected operations/rules, preview; confirm. | Объединение с явной целью и затронутыми связями |
| A20-07 | Раздели ошибочно объединённого контрагента. | Existing split/undo capability and actual operation allocation; if unsupported state limitation; do not invent new identity. | Разделение с явной выборкой; нельзя восстановить неизвестное происхождение |
| A20-08 | Это мой счёт: как это повлияет на переводы? | Explain own identity impacts and show proposed setting/links with evidence; not automatically reclassify all transfers. | Владение подтверждено; последствия для переводов показаны |
| A20-09 | Какие переводы можно пересмотреть после добавления моего нового счёта? | Find candidate own transfers from verified new account evidence; preview selected changes only. | Кандидаты пересмотра; без автоматического изменения истории |
| A20-10 | Почему нельзя признать перевод своим только по одинаковому имени? | EXPLAIN name alone not ownership; require stable bank identity/confirmation, no invented facts. | Совпадение имени не доказывает собственный счёт |

### A21 — Объяснения, обучение и общие финансовые вопросы (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A21-01 | Объясни аннуитет простыми словами. | Local reviewed glossary annuity; concise explanation, optional exact server example if asked. | Аннуитет: одинаковый платёж; долг и проценты меняют долю |
| A21-02 | Почему досрочное погашение уменьшает проценты? | Explain interest on outstanding principal; compute example if useful with disclosed assumptions, no loan mutation. | Меньший остаток — меньше проценты; связь с расчётом |
| A21-03 | Чем денежный поток отличается от финансового результата? | Explain difference of economic flow vs other cash movement vs balance using approved metrics. | Поток и экономический результат объяснены без подмены |
| A21-04 | Объясни этот расчёт без формул. | Resolve result handle, short explanation of facts/assumptions, no recalculation or changed inputs. | Объяснение текущего расчёта без формул и потери контекста |
| A21-05 | Теперь покажи формулу и исходные данные. | Same handle, show actual method/formula and source values, no new assumptions. | Формула и проверенные исходные параметры |
| A21-06 | Что означает капитализация процентов? | Glossary capitalization and optional example calculated server-side; no fabricated terms. | Капитализация; процент прибавляется к базе |
| A21-07 | Как учитывать возврат покупки? | Explain refund in actual received period, reduction of expense, confirmed link and unresolved limits. | Возврат связан с покупкой; не обычный доход |
| A21-08 | Почему перевод между моими счетами не является доходом? | Explain own transfers neutral, confirmed identity, turnover distinction. | Свой перевод нейтрален; входящий поток не доход |
| A21-09 | Объясни, как работает личное правило в CashNeuro. | Explain current personal rule priority, future vs selected history, preview; cite actual product behavior. | Условие, назначение и приоритет правила простыми словами |
| A21-10 | Составь понятный план действий из моего финансового разбора. | Use prior verified result, plan steps and uncertainty, no silent change of rules/budget. | План действий связан с фактами; сам ничего не сохраняет |

### A22 — Уточнения, диалог и разговорные формулировки (P0)

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A22-01 | А теперь по магазинам? | CONTINUE previous read, patch grouping merchant only; preserve scope. | Меняется только группировка на магазины |
| A22-02 | То же самое, но без такси. | CONTINUE add/exclude taxi, preserve prior filters; not remove all. | Исключение такси добавлено; остальные условия сохранены |
| A22-03 | Нет, я имел в виду прошлый год. | PATCH explicit prior year, keep month/metric/filter; revalidate time. | Исправлен год; месяц, категория и смысл прежние |
| A22-04 | Возьми другую категорию Кафе, их у меня две. | Resolve duplicate category with parent/path; ask only selection; no create duplicate. | Другая одноимённая категория — адресный выбор |
| A22-05 | Миллион на пять лет — посчитай кредит, ставку пока не знаю. | CALC loan P/n known, missing rate; pending, explain what to get, no invented rate. | Сумма и срок сохранены; вопрос только о ставке |
| A22-06 | Сравни эти два варианта и объясни, чего не хватает. | Resolve exact two compatible variants; compare available facts and list missing; no all history. | Два связанных варианта; недостающее названо по полям |
| A22-07 | Сначала коротко, затем подробнее по моему запросу. | Presentation short then detailed; preserve same PreparedTask/result and exact figures. | Меняется подробность, не цифры и параметры |
| A22-08 | Не трогай мои данные, просто покажи возможный план. | Read-only scenario/proposal text, explicit no mutation, no commit or paid category job. | Только сценарий или preview; записи отсутствуют |
| A22-09 | Какие именно данные нужны и почему ты без них не можешь ответить точно? | Explain missing required params, why they matter and alternatives/partial; no repeat of known. | Конкретные недостающие поля и причина; без общей анкеты |
| A22-10 | Начнём новый вопрос: мои доходы за сентябрь. | NEW income Sep with applicable globals only, no old task-specific scope. | Новая тема доходов; старые кредитные параметры не наследуются |

### A23 — Инвестиционные сценарии и финансовые риски (P2) — отложено, исторический каталог

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A23-01 | Какие вопросы мне нужно решить перед выбором способа накопления? | Explain goal horizon, liquidity, risk, reserve and fees; personal figures only from verified data. | Цель, срок, ликвидность и допустимый убыток уточняются адресно |
| A23-02 | Сравни вклад и облигации по заданным условиям. | CALC deposit_bond with explicit payouts/costs/horizon; compare net values, not guarantees. | Вклад и облигации по заданным потокам, рискам и комиссиям |
| A23-03 | Как срок цели влияет на выбор доступных вариантов? | Scenario options by horizon and liquidity assumptions, no product recommendation based on absent context. | Срок и доступность денег; нет обещания гарантированного рынка |
| A23-04 | Как повлияют комиссии на мой результат? | CALC fees effect from provided values/verified terms, same basis; ask missing, no invented fee. | Комиссии учтены в заданном сценарии |
| A23-05 | Посчитай сценарии роста и падения стоимости. | CALC investment_change for positive/negative scenarios same principal/fees; no probability claims. | Рост и падение; отрицательное изменение допустимо |
| A23-06 | Что такое диверсификация простыми словами? | Reviewed glossary diversification and limits, no implied guarantee. | Диверсификация не равна отсутствию риска |
| A23-07 | Какие риски есть у предложения с высокой обещанной доходностью? | Explain high return risk, verify actual claim/source if needed; no guarantee or fabricated evaluation. | Обещанная доходность отделена от доказанных условий |
| A23-08 | Как влияет невозможность быстро вывести деньги? | Explain liquidity/lockup, compare known costs/time; missing terms explicit. | Ограничение вывода учтено в сценарии ликвидности |
| A23-09 | Сравни номинальную и реальную доходность двух сценариев. | CALC real_return for each comparable scenario, same inflation/time, nominal and real. | Номинальная и реальная доходность на общей базе |
| A23-10 | Почему нельзя обещать мне конкретный доход от рынка? | Explain uncertainty and scenarios vs market guarantees; no unsupported promised return. | Рыночный доход не гарантирован; убыток возможен |

### A24 — Налоги, страховки и актуальные финансовые условия (P2) — отложено, исторический каталог

| ID | Исходный вопрос | Целевое исполнение, условия и ограничения | Существующий критерий |
|---|---|---|---|
| A24-01 | Какие данные нужны, чтобы оценить налог по моему вкладу? | EXPLAIN data checklist deposit income/period/residency/applicable law; source verified if current; no tax guessed. | Налог по вкладу: применимость, период и нужные данные |
| A24-02 | Рассчитай налог по предоставленным мной правилам и исходным суммам. | CALC tax_by_rules with explicit bands/rounding/exemption, source applicability separate; exact result. | Налог по явно предоставленным правилам; это не проверка закона |
| A24-03 | Какие вычеты стоит проверить в моей ситуации? | SOURCE official guidance for potential deductions, clarify relevant eligibility, no claimed entitlement. | Вычеты как варианты проверки; применимость не выдумана |
| A24-04 | Сравни страховые варианты по моим условиям и ограничениям. | CALC insurance_case with premium/limit/deductible/loss and known exclusions; compare scenario, not payout guarantee. | Страховые варианты, франшиза, лимиты и исключения |
| A24-05 | Как меняется стоимость кредита с учётом страховки? | CALC secured_loan with/without specified insurance/fees and rates; compare total and assumptions. | Страховка включена в стоимость кредита по условиям |
| A24-06 | Какая сейчас ключевая ставка и откуда эти сведения? | SOURCE key_rate official as_of/date, URL and freshness; no invented latest rate. | Официальная ключевая ставка; дата источника и действия |
| A24-07 | Почему текущая рыночная ставка отличается от ставки моего договора? | Explain policy rate vs contractual rate and actual agreement; use verified source for current data. | Рыночная и договорная ставки; актуальность отделена |
| A24-08 | Какие комиссии нужно учесть при сравнении банковских предложений? | Checklist origination/account/insurance/early repayment etc only applicable terms; show unknowns. | Комиссии перечислены и включены только по известным условиям |
| A24-09 | Проверь дату актуальности информации, на которую опираешься. | Show source date/retrieval time and applicability; stale source caveat, update only via allowed adapter. | Дата публикации, получения и применимости различаются |
| A24-10 | Что изменится в расчёте, если применимое правило оказалось другим? | PATCH applicable rule to verified scenario, recalculation and delta; preserve baseline, no automatic real obligation. | Новые правила создают новый сценарий; старый ответ исторический |

## 6. Все 12 сквозных диалогов

| ID | Диалог | Последовательность | Инварианты |
|---|---|---|---|
| D01 | Экономия с ограничениями | READ+ADVISE → protected category patch → selected scenario DERIVE month/year → budget PROPOSE only | Preserve café as protected; no saving overlap; handle second scenario; no commit. |
| D02 | Кредит и досрочный взнос | CALC baseline → extra month6 → two strategy CALC → compare and explain | Preserve 1m/20%/60m/annuity; same baseline and rate changes. |
| D03 | Недостающие условия кредита | Pending car loan → derive price−down payment → explain missing rate/term → explicit rate scenarios | Keep pending, no invented rate or term; if term still absent ask; no loss on explain. |
| D04 | Личное правило | SEARCH ВкусВилл → future rule proposal → explain conditions/conflicts → historical selection preview | Separate create_rule from historical apply_rule; only actual changes, fixed revision. |
| D05 | Контрагент | SEARCH candidate rent → propose entity → bind selected and future rule proposals → cancel | Candidates not facts; dependencies no orphan entity; zero writes before commit. |
| D06 | Переименование категории | READ old category → resolve stable ID rename → previous month patch → no duplicate | Current catalogue identity, unchanged conditions, no category creation. |
| D07 | Неоднозначный выбор | Ambiguous coffee → two parent paths → choose work → compare separately | One targeted clarification; no merging identical names. |
| D08 | Правка и конкурентное изменение | Proposal comment → preview → concurrent edit → conflict and preserved draft | Reject stale commit, new preview only; no silent overwrite. |
| D09 | Нет данных | Compare periods → disclose partial August → matched available days → explain limits | Verified coverage, user-agreed same dates; no fabricated full month. |
| D10 | Два сценария накопления | Pending savings → target+initial+date → two schedule variants → income-drop patch | Need explicit premiums/rate or disclosed method; preserve goal and term. |
| D11 | Изменение и потеря связи | Fixed exclusion proposal → explicit confirm → connection lost → same receipt/history and Undo | Exactly once; same idempotency key, no duplicate mutation. |
| D12 | Объяснение и новая задача | Explain loan short → detail first-month interest → new term comparison → new income task | Preserve calculation on presentation-only turn; new scope on new topic. |


## 7. Новые задачи: согласованный объём P0/P1 (редакция 2)

По решению владельца новые P2 N38, N40, N41, N44, N51, N52, N53 исключены из активного плана. Номера не переиспользуются; это только исторические tombstones, а не требования разработки. Исходные A01–A24/D01–D12 и их evidence сохраняются для целостности, но существующие P2 группы A23/A24 не входят в обязательный активный релиз без отдельного решения. Не удалять уже работающую справку/вычислители и не менять исходные approved требования по этой причине. Автоматический scheduling из A07-09 остаётся вне активной реализации: ручной повтор по сохранённому результату, никакого обещания уведомления. P0/P1 новых задач согласованы как направление; дополнительные N55–N66 добавлены по разрешению владельца после анализа пробелов. Конкретные недоказанные capabilities требуют реализации/проверки, а не объявления готовности. P0 = системная надёжность; P1 = полезное расширение после ядра. Не строить отдельные обработчики фраз, общие алгоритмы §2, финансовая методология и open-query contract обязательны.

Всего 59 активных новых сценариев: 26 P0 и 33 P1. Каждый ниже описан через required inputs, серверные действия, альтернативы/ошибки и acceptance invariant. Все tests NOT_RUN. Route LOCAL/WEAK/STRONG определяется реальным запросом, не ID. В каждом случае scope/access/settings/versions, exact arithmetic, provenance, coverage, no mutation unless explicit guarded proposal, bounded resources, actual receipts обязательны согласно общей архитектуре.

| ID | Пример задачи | Priority | План | Входы и технические переменные | Исполнение и результат/ограничение | Критерий |
|---|---|---|---|---|---|---|
| N01 | «Сам распредели мои операции по категориям» | P0 | classification_status → explicit launch → summary | scope; catalogue/data revisions; eligibility; canStart; actual job state/quota | Показать подходящие операции и отдельно неизвестный смысл; использовать существующую кнопку и job. Не запускать по одному тексту; queued/unknown → status, не второй POST. | Фактические scanned/changed/unresolved/review; protected fields unchanged. Повтор завершённого прохода без двойной оплаты. |
| N02 | «Распредели категории только за октябрь» | P0 | TIME+SCOPE → classification capability → scoped job/review | период с годом; счета; selection; capability scoped; revision | Передать точную область, только если адаптер реально её поддерживает. Иначе предложить точный список в Операциях или отдельно согласованный полный проход. | Никаких изменений вне периода; global-only не выдавать за scoped; отложенный запуск только после явного выбора. |
| N03 | «Сам определи финансовый смысл переводов» | P0 | READ unresolved transfers → EVIDENCE → review/proposal | role/kind; confirmed bank evidence/links; recipient identity; selected scope | Применять существующие доказательства и правила; отделить известные части от неизвестных. Недостающий личный факт спрашивать в проверке. Не угадывать по имени/сумме/знаку. | Unknown remains unresolved; preview/confirmation only for supported changes. Частичный перевод сохраняет остаток. |
| N04 | «Что ещё надо разобрать и на какую сумму?» | P0 | review_summary → GROUP reasons → EVIDENCE | scope/period; parts; distinct parent IDs; reasons; signed/absolute amount basis | Показать уникальное число операций, суммы в согласованной семантике, пересекающиеся причины отдельно. Открыть разбор. | Не суммировать перекрывающиеся counts/amounts. Нулевая очередь ≠ полная история импорта. |
| N05 | «Перейди к операциям без смысла этого ответа» | P0 | resolve result → exact issue scope → review_open | result reference; unresolved part/parent IDs; revisions/access; scope support | Раскрыть существующий блок и перейти к соответствующей очереди при поддержке. Иначе открыть точный фильтр Операций и сообщить, что общая очередь не фильтруется. | Сохранён чат, точная выборка, stale/access validation; no mutation. |
| N06 | «Почему эта категория неверная?» | P0 | classification_explain → optional proposal | operation/part; actual category; profile; priority; manual assignment; catalogue | Объяснить установленное происхождение и конфликт. При отсутствии доказательств не заявлять ошибку. Предложить существующую подходящую категорию; при явной правке preview. | Совпадение имени не доказательство; нет произвольного создания/перезаписи. |
| N07 | «Проверь, нет ли странных назначений категорий» | P0 | classification_audit → group conflict → review | scope; catalogue roles; rules; known evidence; manual protections | Отделить подтверждённые конфликты от кандидатов, показать причины/count/amount. Не отправлять весь ledger на модельную перепроверку. | Read-only; не объявлять все операции проверенными по выборочной проверке. |
| N08 | «Предложи новую структуру категорий» | P1 | READ safe aggregates → category_structure_proposal | category tree; usage; merchant/purpose aggregates; unknowns; desired structure | Предложить дерево, сохранение ID, пересечения и diff. Сложное проектирование strong if justified; факты агрегирует сервер. | Без auto-create/merge/delete; только поддержанный preview/confirm по явному запросу. |
| N09 | «Разнеси на обязательные и необязательные, сам выбери критерий» | P1 | READ expenses → temporary typed partition → DERIVE | scope/period; delegated criteria; allowed predicates; exact parts | Обязательные/необязательные/неясные по раскрытой методике. Не считать личную необходимость объективным фактом. Группы и остаток считают серверные предикаты. | При partition sum(groups)=total. No stored category/role edits; критерий можно изменить в контексте. |
| N10 | «Раздели траты на работу и личные; в будущем запомни группу» | P1 | temporary partition → separate save proposal | criteria work/personal; verified purpose; unknown bucket; save capability | Сначала временный расчёт. Сохранить только явно согласованные правила/группы если поддержаны. Не угадывать рабочую цель по магазину. | Если capability отсутствует — оставить временный разрез, не превращать его в категории автоматически. |
| N11 | «Сколько изменился мой итог после разбора?» | P0 | historical result → same task current revision → COMPARE | old exact facts/scope; data/settings revisions; change receipts if available | Показать до/после и Δ; отнести изменение к разбору только при доказанном diff, отдельно другие изменения. Если старый факт отсутствует, показать текущий и ограничение. | Same scope; history not overwritten; no invented old values. |
| N12 | «Поставь категорию всем похожим, но не запоминай» | P0 | similar candidates → selected preview → confirm | anchor; supported similarity; category ID; selected IDs; revision | Только выбранные existing operations; не создавать правило; не копировать связи/части/решения о дублях. Показать actual changed count. | Unselected and future unchanged; manual protections and stale guard. |
| N13 | «Запоминай только будущие платежи, старые не трогай» | P0 | future rule proposal → preview → confirm | stable condition; assignment; role; priority/conflict; future-only | Показать условия и назначение, прошлое не меняется. Не создавать правило по неоднозначному имени. Использовать текущий rule service. | No apply_rule to history; verify no historical changes. |
| N14 | «Что мешает запустить распределение?» | P0 | classification_status → explain | actual canStart/reason; job/import; service/quota; eligible work | Показать подтверждённую причину и доступное действие. Если canStart=false без детального кода, не угадывать причину. | No job; no false quota or cost claim. |
| N15 | «Продукты Т-Банка и транспорт Сбера, кроме доставок» | P0 | READ correlated BOOL → aggregate | category/bank IDs; delivery exclusion scope; period/globals | (food AND TBank) OR (transport AND Sber), NOT delivery как явно задано. Объединение parts без повторов. При ambiguous scope уточнить. | No cross-combination, no flattening unsupported AST; verify IDs/total. |
| N16 | «Магазины, где выросли траты, но стало меньше покупок» | P1 | GROUP merchant → exact sums/count → COMPARE → HAVING | base/target; purchase count definition; coverage; merchant IDs; aggregate predicate support | Δexpense>0 AND Δpurchase_count<0; сортировать по выбранному критерию, отсутствующая группа ноль только при подтверждённом охвате. | Separate sum/count; if HAVING/DAG unsupported, state exact limitation; no unrelated top. |
| N17 | «Сумма всех списаний с переводами, но не свои переводы» | P0 | READ signed debit → exclude confirmed own-transfer parts → aggregate | debit predicate; inclusion scope; confirmed allocations; amount basis | Сумма отрицательных terminal parts кроме собственных переводов; частичный остаток не терять. Не подменять expenses/turnover. | Exact physical debit semantics; if adapter absent disclose. No write. |
| N18 | «Сколько за месяц купил, вернул и заплатил реально?» | P0 | READ G+R+E → reconcile | month/year; roles; refund/reimbursement/reversal scope; credit mode | Показать gross, reductions, net=G−R. Возвраты в собственной дате. Если «реально заплатил» означает физические списания, вывести их отдельно или уточнить. | G−R=E; no double count, negative E allowed. |
| N19 | «Сколько трачу за день, включая дни без операций?» | P0 | READ E → DERIVE E/calendar days | inclusive resolved period; elapsed/full definition; coverage | Включить дни без покупок; показать знаменатель и неполноту выписок. Не делить на transaction count. | 10 дней, 400 руб → 40 руб/день, даже если покупок две. |
| N20 | «Какие траты больше моего обычного чека?» | P1 | purchase distribution → threshold → SEARCH | scope; gross purchase unit; approved/delegated median/mean/percentile; sample size | Раскрыть выбранный baseline и threshold; strict above; не называть покупки объективно лишними. Если критерий не определён — варианты или уточнение. | Exact threshold and ties; small/empty sample handled. |
| N21 | «Как изменится итог без трёх крупнейших покупок?» | P1 | READ top3 → freeze refs → temporary exclusion → COMPARE | period; rank by gross amount or contribution; tie policy; stable IDs; revision | Показать три покупки и до/после. Связанные возвраты не исключать автоматически; раскрыть политику, предложить цепочку отдельно. | No persisted inclusion change; no new top after exclusion. |
| N22 | «Покажи расходы по кварталам за два года, если данные неполные» | P1 | TIME quarters → READ GROUP+coverage | explicit years/rolling interval; quarter boundaries; per-account coverage | Квартальные суммы и отдельно неполные/неизвестные интервалы; не нули из отсутствия данных. Сравнение только с оговоркой охвата. | Calendar years vs last 24 months not conflated. |
| N23 | «Покажи расходы за время до и после смены работы» | P1 | resolve event → TIME before/after → COMPARE | confirmed event date; horizon/duration; same metric/scope | Если дата смены работы неизвестна, один конкретный вопрос; не выводить событие из банковского текста. Сопоставимые интервалы либо раскрыть разницу. | Correct boundary and unequal duration caveat. |
| N24 | «Сколько списаний не входит в мои расходы и почему?» | P0 | READ physical debit and expense → reconciliation | same scope/date; terminal parts; inclusion; role; transfers; loan mode; positive reductions | Разложить отрицательные движения на взаимоисключающие вклады: expense, neutral, unresolved, excluded и т.д. Net expenses дополнительно включают reductions; не считать разницу только исключёнными дебетами. | Reconciliation equation and residual; no overlaps or invented role. |
| N25 | «Сколько из переводов я ещё не разобрал?» | P0 | READ unresolved transfer scope → review | kind/role; partial allocations; period/scope | Уникальное число операций, unresolved part суммы/направления; сохранить нейтральную подтверждённую часть. Открыть selection. | No entire partial transfer relabel; exact review reason. |
| N26 | «Покажи разные результаты в двух режимах учёта кредита» | P1 | hypothetical projection in two modes → COMPARE | same dataset/revision; accounts; principal/interest evidence; override interpretation | Сравнить cashflow/economic только через поддержанный изолированный projection. Явно указать, какие overrides гипотетически меняются; unknown split остаётся unknown. | Saved settings unchanged; FM26–32; if isolated projection absent report capability gap. |
| N27 | «Какова реальная сумма платежей по всем кредитам при разных режимах?» | P0 | loan_payments + expenses contribution GROUP account | effective per-account loanMode; period; parts; scope | Отдельно полный платёж и вклад в расходы, principal/interest when confirmed; раскрыть global/override. No AI choosing mode. | 20k+20k payments, mixed expense 25k under known example. |
| N28 | «Сравни мои расходы и доходы с планом накоплений» | P1 | READ monthly facts → CALC goal → COMPARE | target/initial/horizon; rate/assumptions; monthly flow and confirmed commitments | Сравнить необходимый взнос с проверенным потоком и доступностью; не считать разницу доходов/расходов остатком. Missing balance separate. | Required savings vs available flow typed; no automatic allocation. |
| N29 | «Сколько денег останется после нового кредита и обычных трат?» | P1 | CALC loan → READ cash obligations/income → DERIVE | P/r/n/type; period; new vs replacement; known physical obligations; actual accounting mode | Сравнить по каждому варианту. При economic mode финансовый расход не равен фактическому оттоку: для кассового сценария учесть полные подтверждённые платежи ровно один раз. Не считать flow остатком. | Avoid double count existing debt; if incomplete commitments, conditional/partial result. |
| N30 | «Если отказаться от одной доставки в неделю, какой эффект за год?» | P1 | READ delivery prices/frequency → scenario DERIVE | delivery definition; avoided 1/week; verified average or given price; weeks/horizon; replacement cost | Savings=avoided_count×cost−known replacement cost; раскрыть частоту, допущения и длину года. Если неизвестно, сценарий без неподтверждённых replacement costs отдельно. | No guarantee; no more avoided orders than justified feasible frequency. |
| N31 | «Сколько я сэкономлю, если заменю такси проездным?» | P1 | READ taxi → scenario replacement → COMPARE | period; pass price/coverage; replaced frequency/fraction; residual taxi cost | Compare same horizon and included modes; ask missing pass price or use user-provided scenario. No purchase action. | Don't invent fare; exact savings with assumptions. |
| N32 | «Проверь три сценария экономии одновременно» | P1 | three bounded scenarios → COMPARE | scenario IDs; baseline; reductions; protected categories; overlap; criterion | Separate effects; combined only with disjoint measures or explicit allocation; preserve baseline and scenario handles. | No double count, tie/feasibility, bounded DAG. |
| N33 | «Сколько нужно откладывать с учётом разовых премий?» | P1 | savings_schedule / inverse solver | target; initial; date horizon; rate; known bonuses/dates; regular contribution | Solve regular amount if supported; verify forward schedule reaches goal. If inverse solver absent show supported forward scenarios and limitation. | No invented premiums; missing dates asked; exact target. |
| N34 | «Разбей зарплату после обязательств по целям» | P1 | READ income/commitments → allocation scenario | monthly income; known obligations; goals; reserve; available flow | Allocate within available flow, residual/deficit visible; no automatic transfer or budget save. Unknown commitments disclosed. | Sum allocation <= verified available, scenario not bank balance. |
| N35 | «Если доход нестабилен, какой минимум бюджета выдержу?» | P1 | READ historical monthly income → conservative scenario | comparable covered months; approved/delegated low-income criterion; mandatory expenses; reserve | Show low/base scenarios and conditional spending ceiling. Sparse history → limit; no promised future income. | No invented stable salary; actual sample/criterion visible. |
| N36 | «В какой день месяца по известным платежам возможен дефицит?» | P1 | cash_schedule → negative closing dates | verified opening/asOf; dated known events; horizon; ordering rules | Show shortfall date/amount, assumptions, unknown events separately. Opening unknown not zero. | Cash schedule deterministic; no future guarantee. |
| N37 | «Сколько реально денег на всех моих счетах?» | P1 | BALANCE verified per-account → aggregate | owned accounts; currency; verified snapshot/opening/date; physical movement coverage; pending semantics | Exact balance only with actual supported data/contract. Mark incomplete accounts separately; do not aggregate unknown as zero. Offer separate observed net flow. | Conditional P1, data/capability gap until verified; no new bank sync implied. |
| N39 | «Какие выплаты предстоят через две недели?» | P1 | READ known schedules + estimated recurrence | 14-day anchor/horizon; confirmed obligation data; recurrence evidence; coverage | Separate confirmed due amounts/dates from estimates and unknowns. No external reminder. | No guarantee next recurring date; no invented contract. |
| N42 | «Как повлияет досрочный вклад с меняющейся ставкой и пополнениями?» | P1 | resolve contractual deposit scenario → CALC compatible schedule | principal; actual rates/dates; contributions; elapsed; early closure terms/capitalization/fees | Combine only compatible current adapters with explicit event order/day-count. If no unified supported contract, show independent known calculations and missing adapter. | No invented exact bank payout; no new full contract engine in scope. |
| N43 | «Раздели мои покупки на валюты и покажи рублёвый эквивалент» | P1 | READ native nominal + booked RUB → GROUP currency | operationCurrency and operationAmountMinor if available; booked RUB; roles; date | Separate native currency amounts per currency, RUB totals only from booked facts. Unknown native separately; no revaluation by current rate. | No sum different native currencies, no multi-currency balance feature. |
| N45 | «Сравни комиссии по факту с тарифом, который я предоставил» | P1 | READ fees → parse user-supplied tariff rules → COMPARE | confirmed fee type; exact tariff dates/rates/conditions; supported formula | Compare actual fees and deterministic expected tariff under provided terms; unmatched/unknown terms separately; difference not proof bank error. | No current tariff invented, no arbitrary executable formula. |
| N46 | «Посмотри, каких выписок не хватает» | P0 | COVERAGE per account/date → evidence | import metadata, declared statement periods, parser issues, known accounts | Identify confirmed uncovered intervals and possible gaps, distinguish zero transactions. If metadata absent no definitive missing-file claim. | Evidence-based coverage, not activity heuristic. |
| N47 | «Почему выросли расходы после импорта/исправления?» | P0 | revision/history comparison → reconcile | old result/snapshot; new revision; imports/changes receipts; same scope | Explain verified changed operations/parts and impact; if no prior snapshot, limit to current facts and known receipts. Distinguish settings change from import. | No invented historical reconstruction or causal attribution. |
| N48 | «Пересчитай предыдущий ответ после распределения категорий» | P0 | reference prior canonical task → revalidate → execute current | task ref/version; current catalogue/access/data/settings revisions; original scope | Re-run exactly same intended scope with current data, don't silently replace deleted entity; if stale incompatible clarify. Show updated and old result if retained. | No stale cache as current; no extra classification job. |
| N49 | «Объясни формулу, не пересчитывай и не меняй данные» | P0 | reference result → EXPLAIN presentation only | verified result handle/facts; formula version; requested depth | Explain source values, method and assumptions, no recalculation or mutation; historical result labelled. If result missing ask reference. | Exact facts preserved; no unnecessary AI arithmetic. |
| N50 | «Сделай отчёт по расходам, бюджету и кредитам за месяц» | P1 | bounded report DAG → read budgets/expenses/loan facts → present | period; relevant budget scopes; actual loan settings; supported steps; fact units/coverage | Independent sections use consistent dataset where possible; distinguish actual vs modeled loan. Totals not added across overlapping scopes. Unsupported sections explicitly listed. | Within current caps; no fake complete report or repeated paid call per step. |
| N54 | «Определи неизвестный термин и сразу посчитай его» | P0 | concept resolution → supported formula/derive → execution or clarify | term definition; formula/source; units; required data; allowed operators | If standard known concept map to metric. Ambiguous term ask/select method; user-provided formula compile only supported typed operations with domain checks. Never execute arbitrary code or make metric authoritative. | Unsupported formula honest; no fabricated value, zero divide handled. |
| N55 | Раздели расходы на регулярные и разовые, отдельно покажи неопределённые | P1 | READ+ANALYZE recurring partition | period; evidence of repeat frequency/identity; parts; threshold policy | Confirmed recurring vs candidates vs one-off not conclusively known; use mutually exclusive disclosed categories and unknown residual. No inferred subscription from one payment. | Totals reconcile; no permanent classification or cancellation. |
| N56 | Насколько стабилен мой доход по месяцам? | P1 | READ income GROUP month → statistics | covered full months; income roles; optional salary/other split; approved dispersion metric | Show actual monthly incomes, min/max/median and range or supported variation statistic. Incomplete months separate, no claim of guaranteed income. | Transfers not income; denominator and sample visible; empty/one month not stability proof. |
| N57 | Какая доля расходов приходится на три крупнейшие категории? | P1 | READ category totals → top3 → DERIVE ratio | period/scope; net/gross metric; mutually exclusive category parts; denominator | Rank by selected metric; include uncategorized in whole if applicable; report top sum and share with base. Negative net/zero denominator explicit. | Top3 does not truncate denominator; no pie for negative values. |
| N58 | Какие категории в этом месяце необычно подорожали для меня? | P1 | READ historical category groups → comparable baseline → anomaly candidates | current comparable elapsed days; historical sample; approved/delegated threshold and metric | Compare personal spending levels, not unit prices or external inflation. Use transparent baseline and threshold; uncertain data separate. | Show absolute and relative change; zero baseline no fake percent; not proof of anomaly cause. |
| N59 | По каким покупкам возврат ещё не покрывает всю сумму? | P1 | EVIDENCE valid refund allocations → remaining amount | selected purchase parts; valid links; refunded vs expected refund; currency/capacity | Compute original refundable amount minus confirmed allocations as unreturned portion; only call outstanding expected refund if user/contract confirms expectation. | Partial allocation exact; no expectation inferred from any purchase; invalid links excluded. |
| N60 | Расходы выросли из-за частоты покупок или среднего чека? | P1 | READ gross purchase sum/count both periods → DERIVE decomposition | same purchase definition; comparable coverage; n0,n1, mean0,mean1; exact rounding policy | Use disclosed exact decomposition, e.g. ΔS=(n1−n0)×mean0+n1×(mean1−mean0) with exact rational means; show residual rounding. Interpret average check, not price per item. | Sum effects equals change; zero-count baseline handled separately; no causal claim. |
| N61 | Покажи отдельно части смешанных покупок, которые относятся к продуктам | P0 | READ terminal parts → EVIDENCE parent rows | category ID; parent/part scope; metric; parts provenance | Aggregate only matching parts, show full bank payment and selected contribution separately. Unknown part/category not invented. | Parent counted once; selected contributions match total, no double count. |
| N62 | Сколько операций реально изменится, если применить это правило к истории? | P0 | rule evaluation → changed-only preview | rule ID/version; selected history; priorities; manual facets; data revision | Compute actual eligible diff, list protected/conflicts/no-op separately; no automatic historical apply. | Preview count equals actual changed operations at same revision; stale commit blocked. |
| N63 | Перенеси часть лимита из одного бюджета в другой, сначала покажи результат | P1 | BUDGET scenario → two supported limit proposals | two budget IDs; amount; current/next period; limit versions; scope overlap | Compute proposed new limits with nonnegative validation, disclose overlapping categories; prepare preview only if supported. If atomic paired change unsupported, no promise of atomic commit. | Total limits preserved as requested, not proof sum actual expenses; explicit confirmation. |
| N64 | Сколько можно тратить в день до зарплаты, чтобы уложиться в лимит? | P1 | BUDGET/verified cash availability → DERIVE allowance | explicit budget or confirmed available funds; next payday/horizon; obligations/reserve; remaining days | Compute nonnegative spendable amount after known commitments / remaining calendar days. Show deficit separately; unknown salary date ask. If budget vs cash ambiguous distinguish. | No balance inference from net flow; zero/elapsed days handled. |
| N65 | Сравни расходы в выходные и будни в среднем за день | P1 | TIME weekday partition → READ → DERIVE | date period; calendar/timezone; number of weekdays/weekend days; coverage | Divide each group total by calendar days of its group including no purchases. Uncertain temporal basis separate; no per-operation average. | Same total across partition when coverage complete; zero denominator null. |
| N66 | Почему расходы по категории отличаются от факта одноимённого бюджета? | P0 | READ category metric + BUDGET → reconcile scope | category ID; budget ID; net/gross basis; periods; account/filter/inclusion; revision | Compare precise scopes, periods and basis; explain proven differences or unresolved mismatch. Same name not same selection. | No false financial-core discrepancy; exact matched projection parity check. |

Приоритет разработки: P0 механизмы вместе с общим Intent/PreparedTask/finance-core, затем P1 через те же контракты. Ни одна новая задача не требует нового API на каждую формулировку. N37 условен на существующих подтверждённых balances/coverage; N42 только поддержанные комбинации калькуляторов; N63 только поддержанные budget proposals. Не включать скрыто P2 через расширение этих задач.

## 8. Примеры открытой композиции и ответа

«За какие услуги я переплачиваю?» → определить критерий: рост собственной цены, сравнение тарифов или ненужность. Если делегирован preliminary analysis, показать повторяющиеся услуги/изменения verified spend, не утверждать внешнюю переплату без тарифа. 
«Покажи магазины, где сумма выросла, а число покупок снизилось» → group merchant, same period scopes, read gross/net metric as requested + purchase count, derive Δsum and Δcount, HAVING Δsum>0 AND Δcount<0, sort, exact data coverage. Если HAVING/DAG не поддержаны — disclose limitation, не заменять топом расходов.
«Рассчитай мой финансовый рейтинг» → definition unknown, explain possible criteria (reserve/obligations/cashflow), ask which if material or propose explicitly labelled scenario. No invented authoritative score.
«Рассчитай налог и отправь декларацию» → supported calculator given applicable rules/values only, official source where available; filing unsupported and no unauthorized action.
«Покажи расходы на еду и поменяй все неопределённые категории» → exact read first and affected coverage; classification proposal/explicit existing launch separately, no automatic update; after commit user may recalc.
«Как правильно отнести перевод другу?» → explain possible roles and ask whether gift, payment, loan, own transfer or repayment as relevant; never infer based solely on name.
«Дай ответ без ИИ» → if actual local/server route complete, execute; otherwise explain inability to safely understand without model, offer structured supported input/clarification; don't secretly call model.
«Я уже не хочу экономить, покажи доходы» → new intent, no old protected category/plan leaks. 
«Сколько накоплю через 10 лет, если буду инвестировать?» → scenario with explicit contribution/initial/rate or bounded user-approved scenarios, no guarantees. 
«Что сегодня произошло на рынке?» → financial adjacent, if no supported official source for that fact then explicit limitation, no invented live news.
«Покажи мою выписку другого аккаунта» → deny access regardless of phrasing; do not reveal whether other data exists.

## 9. Development/acceptance rules

For each A/N/D: expected semantic goals, binding, exact predicates/units/dates/settings, allowed scope, required/default/unknown parameters, capability plan, independent numerical oracle, output/partial constraints, side effects, actual first failure stage. For each family test novel paraphrases, reversed exclusions, new categories/accounts, conflicting filters, missing data, changed revisions, mixed supported/unsupported, no-AI path, weak/strong comparison and cost. Include classification CR01–CR32, financial FM01–FM32 and language FL01–FL30. Scope tests: novel supported composition (must not refuse just because unseen); known unsupported capability (must not fabricate); no data (not zero); ambiguous (specific question); mixed (partial safe answer); unrelated (brief boundary); authorization denied (no leak); provider/budget error (local remains); no explicit write permission; unknown payment delivery; stale cache; privacy-safe diagnostics. 
Do not measure "number of recognized phrases" as capability. Measure semantic correctness, false accept/reject, unnecessary clarification, true unsupported vs missed supported query, partial fidelity, parity, cost/latency and actual evidence coverage. Do not feed A/N/D IDs, answers, exact expected AST or hidden holdout to runtime. No changes to historical coverage statuses by documentation alone. 
Before starting implementation verify current HEAD/Staging and primary sources. For every novel task first check whether existing shared primitives compose; then fix common semantic/compiler/capability layer, not phrase. If new capability justified, document contract, formulas/inputs, permission/limits, test and UI; owner approval before scope expansion. Reports distinguish implemented/verified/proposed/gap, code/test/receipt/deployment states. 
On this step only docs, no model calls by CashNeuro, no tests or runtime changes.

## 10. Дополнительные сквозные диалоги D13–D30

18 новых диалогов дополняют 12 исходных; всего 30. Каждый является многошаговой проверкой состояния, не отдельным runtime handler. Ниже синтетический fixture, пошаговые ожидаемые действия и invariants. Для реализации фиксировать expected canonical task до/после каждого шага, scope/setting/revision, lastSuccessful/pending, receipt status, exact oracle, user-visible response, actual side effects. Не передавать эти ожидаемые ответы моделям. Все NOT_RUN. Для шагов с неподдержанной capability правильный результат — конкретное ограничение, пока capability не реализована; отдельный тест успешного пути после внедрения. В сценариях с confirmation обязательны фактические UI/API шаги, а не только слово в чате.

### D13 — Распределение в ограниченной области

Связанные задачи: N01,N02,N14,N05. Fixture: classification global-only; Oct contains 18 eligible, other periods 40; classifier available.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Распредели категории за октябрь. → scope Oct, status only; global-only limitation, no job. |
| 2 | А тогда покажи только октябрьские без категории. → exact Operations/review capability; preserve period. |
| 3 | Ладно, запусти распределение для всех. → show actual global scope and existing launch action; no execution until explicit UI confirmation. |
| 4 | Что осталось? → actual job status/summary; if queued/unknown no rerun. |

Инварианты: Scoped request never silently global; explicit approval and job receipt; current scope, counts and existing classifier preserved.

### D14 — Неизвестный финансовый смысл и пересчёт

Связанные задачи: N03,N04,N05,N11,N48. Fixture: October confirmed expense 10000; unresolved debit 2000; known expense without category 1000 already included in 10000.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Сколько потратил в октябре? → 10000 plus relevant warning. |
| 2 | Покажи эти неопределённые. → exact unresolved selection, existing review. |
| 3 | Этот перевод был оплатой услуги. → proposed role expense only on selected verified transfer, preview/confirm; actual commit test separately. |
| 4 | Пересчитай предыдущий итог. → same Oct/scope, after successful commit 12000; old 10000 historical. |

Инварианты: No fake total 12000 before commit; category absence not excluded from expense; invalidation and exact scope.

### D15 — Ручное назначение и будущие правила

Связанные задачи: N06,N12,N13,N62. Fixture: one manual category; 3 similar candidates, 1 protected; existing rule candidate.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Почему этот платёж попал в кафе? → actual provenance, no guessing. |
| 2 | Это продукты, измени только выбранные две операции. → preview actual permitted diff, protect manual fields under policy. |
| 3 | Запомни на будущее, но старые не трогай. → separate future-only rule proposal. |
| 4 | Сколько старых изменилось бы от правила? → read preview changed-only; no apply. |

Инварианты: Do not conflate single/current/similar/future; stale/protected counts, no extra write.

### D16 — Временные группы без изменения категорий

Связанные задачи: N08,N09,N10,N55. Fixture: known expense parts total 75000, 6000 unclear under delegated criteria.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Сам раздели расходы на обязательные и необязательные. → disclosed temporary partition with unknown group. |
| 2 | Кафе считай обязательными для меня. → patch temporary criterion only, recalc same scope. |
| 3 | Покажи теперь только необязательные. → temporary selection exact. |
| 4 | Нет, категории в приложении не меняй. → acknowledge read-only, no proposal/commit. |

Инварианты: Partition exact, labels not financial roles; no persistence, no subjective claims as facts.

### D17 — Коррелированные условия и снятие исключения

Связанные задачи: N15,N21,N61. Fixture: four bank/category combinations, mixed purchase and overlapping branches.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Посчитай продукты в Т-Банке и транспорт в Сбере, без доставки. → correlated AST with shared exclusion when clear. |
| 2 | А ещё добавь продукты в Сбере. → add branch only, no duplicate. |
| 3 | Убери исключение доставки. → remove NOT leaf only. |
| 4 | Теперь разбей по магазинам. → grouping patch, all remaining conditions retained. |

Инварианты: Exact terminal part/parent IDs; no flat cross-product; explicit clear survives defaults.

### D18 — Показатели и новые составные фильтры

Связанные задачи: N16,N57,N60. Fixture: two periods with merchant counts and sums, include merchant with sum↑ count↓ and distractors.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | В каких магазинах покупаю реже, но трачу больше? → compare amount/count; HAVING both. |
| 2 | Оставь только три с самым большим ростом расходов. → rank by Δ not amount. |
| 3 | Объясни, что изменилось: число покупок или средний чек. → exact decomposition of selected scope. |
| 4 | Покажи все магазины снова. → clear top only, keep conditions. |

Инварианты: No unsupported DAG substituted; no price-per-item inference; same snapshot and total unaffected by top.

### D19 — Неоднозначное финансовое понятие

Связанные задачи: N54. Fixture: unknown term 'коэффициент финансовой свободы', no canonical formula.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Посчитай мой коэффициент финансовой свободы. → glossary lookup, actual ambiguity; targeted options/ask. |
| 2 | Хочу отношение накоплений к обязательным месячным расходам. → typed ratio/duration interpretation; require verified inputs. |
| 3 | Накопления 120000, расходы 30000 в месяц. → supported derive 4 months, user-defined metric label. |
| 4 | Теперь в процентах. → clarify intended percent basis if not mathematically equivalent; do not silently relabel months. |

Инварианты: No authoritative invented definition; user formula constrained; units and zero denominator checked.

### D20 — Отсутствие остатка и допустимая альтернатива

Связанные задачи: N37,N28,N64. Fixture: known net flow 20000; opening balance missing; verified budget remaining 10000.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Сколько у меня денег сейчас? → no confirmed balance; explain exact missing data. |
| 2 | Тогда покажи доходы минус расходы. → separate READ flow 20000, not balance. |
| 3 | Сколько могу тратить до пятницы по бюджету? → resolve budget and horizon, allowance from actual budget remaining; no cash assertion. |
| 4 | А если у меня на счёте 15000? → user-provided scenario opening, cash assumptions separately. |

Инварианты: DATA_GAP distinct from unsupported; no invented balance; scenario vs actual provenance.

### D21 — Режим учёта кредита и кассовый сценарий

Связанные задачи: N26,N27,N29. Fixture: global economic; A cashflow override, B inherit; two payments 20000 each, principal 15000 costs 5000.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Сколько потратил по кредитам? → clarify if expenses vs total when ambiguous, or show both 25000 and 40000. |
| 2 | А сколько реально выплатил? → loan_payments 40000, no mode change. |
| 3 | Сравни оба режима только в расчёте. → hypothetical supported isolated projections, disclose override interpretation; no persistent change. |
| 4 | Если взять ещё кредит, сколько останется денег в месяц? → cashflow scenario with actual full obligations once, pending P/r/n if missing. |

Инварианты: FM26–32; no principal double count; no balance substitution; actual settings untouched.

### D22 — Сценарии экономии и накоплений

Связанные задачи: N30,N31,N32,N33. Fixture: known spend and user-supplied replacement cost; target/initial/term available.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Сравни отказ от одной доставки в неделю и замену такси проездным. → two scenarios, resolve missing price/frequency. |
| 2 | Сложи экономию, если можно. → check no overlap, exact combined effect. |
| 3 | Сколько тогда нужно откладывать с учётом премии в июне? → typed savings goal/schedule and actual known premium amount. |
| 4 | Премию пока не учитывай. → clear bonus event only, keep goal/period. |

Инварианты: No double count; scenario facts and units, no invented bonuses/rates.

### D23 — Смешанный запрос и частичное исполнение

Связанные задачи: N50,N54. Fixture: supported expense read; external restaurant booking unsupported; no confirmed credit-card daily contract.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Посчитай рестораны за месяц и забронируй стол. → execute independent financial goal, decline external action. |
| 2 | А ещё посчитай точные проценты кредитки по договору. → specific capability/data limitation; prior result accessible. |
| 3 | Тогда покажи обычные расходы по кредиту за тот же период. → supported READ, inherit date only when relevant. |
| 4 | Сделай общий отчёт. → bounded independent sections with unsupported explicitly listed. |

Инварианты: Mixed not all-or-nothing; unsupported not model failure; no external booking/contract guess.

### D24 — Новая формулировка и независимая эскалация

Связанные задачи: N15,N16. Fixture: synthetic weak frame drops second category; strong independently preserves both; same safe text.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Куда ушли бабки на такси и каршеринг, но без поездок по работе? → complete frame required; weak omission detected or risk escalated. |
| 2 | Рабочими считай только подтверждённые операции этой группы. → resolve criterion or clarify; preserve both categories. |
| 3 | А теперь сравни с прошлым месяцем. → same constraints, exact comparison. |
| 4 | Покажи только число. → presentation patch. |

Инварианты: Strong receives original safe text/context without weak answer initially; verified semantic correction; one canonical execution; no lost conditions.

### D25 — Лимит ИИ или сбой провайдера

Связанные задачи: N54. Fixture: model quota exhausted or provider fails; deterministic read available.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Сложный незнакомый финансовый вопрос. → safe technical outcome, no pretending unrelated, no repeated paid calls. |
| 2 | Сколько потратил за октябрь? → local read if complete, despite model quota. |
| 3 | А за сентябрь? → local context patch if supported. |
| 4 | Вернись к сложному вопросу. → only resume if route now available and permission/budget; otherwise exact limitation. |

Инварианты: Technical error primary; no useless clarification; successful local state preserved.

### D26 — Конкурентное изменение и устаревшие данные

Связанные задачи: N11,N48,N62. Fixture: result r1 at data revision v1; classification or category change to v2.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Покажи расходы по категории. → r1 immutable. |
| 2 | Покажи, что изменится, если применить правило. → preview v1. |
| 3 | Я уже изменил категорию в другом окне. → stale preview, preserve draft; reject old commit. |
| 4 | Пересчитай тот отчёт. → current v2 revalidation, same category ID or clarify if removed. |

Инварианты: No old cache as current; history remains labelled; no overwrite/duplicate action.

### D27 — Проверка полноты и сравнение периодов

Связанные задачи: N22,N46,N65. Fixture: one account declared coverage missing some dates, another full; activity zero on covered day.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Сравни кварталы. → totals with per-quarter coverage. |
| 2 | Сравни только одинаковые доступные даты. → user-approved aligned interval from actual coverage. |
| 3 | Разбей на будни и выходные в среднем за день. → calendar denominators for selected intervals. |
| 4 | Что нельзя заключить? → exact limitations, no invented missing days. |

Инварианты: Covered zero distinct from unknown; no inference missing statements from inactivity.

### D28 — Сохранение сценария и новая задача

Связанные задачи: N29,N49. Fixture: saved loan scenario and expense result.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Объясни расчёт кредита без формул. → existing facts, presentation-only. |
| 2 | А теперь покажи формулу и первый месяц. → same facts. |
| 3 | Сравни другой срок, остальные параметры сохрани. → new variant only. |
| 4 | Теперь мои расходы на продукты, без ИИ. → new read, local only if complete; otherwise disclose no-model limitation. |

Инварианты: No context leakage; no hidden model call after explicit no-AI restriction.

### D29 — Неполный ответ модели и неизвестная доставка

Связанные задачи: N14,N50. Fixture: mock receipt first call delivery unknown, no confirmed provider completion.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Составь сложный финансовый отчёт. → reserve and unknown delivery; don't re-dispatch same billable phase. |
| 2 | Повтори. → reconcile original request/receipt, do not bill again automatically. |
| 3 | Тогда просто посчитай расходы за октябрь. → new local read if allowed, no hidden retry. |
| 4 | Покажи статус первого запроса. → actual safe receipt state, no invented success. |

Инварианты: Existing receipt/locking guards preserved; separate new request; no double reserve/charge; test actual recovery path.

### D30 — Новый показатель и предел инструмента

Связанные задачи: N42,N45,N54. Fixture: user gives fee tariff expression; unsupported arbitrary executable code and daily contract.

| Шаг | Сообщение и ожидаемая обработка |
|---|---|
| 1 | Проверь комиссии по этому тарифу: 1% от суммы, минимум 100. → supported typed max/ratio formula only if registered, otherwise limitation; no arbitrary code. |
| 2 | Добавь ограничение 500 на одну операцию. → patch tariff rule, if supported min/max, exact units. |
| 3 | Теперь рассчитай вклад со всеми меняющимися ставками и досрочным закрытием. → capability check, no fake contract result. |
| 4 | Что можно посчитать из моих данных? → independent supported calculations and required missing terms. |

Инварианты: No code execution from user formula; no false support; preserve verified partial facts and independent goals.

## 11. Технический контракт и сводка активного объёма

[Технический контракт открытого исполнения](open-query-execution-contract-20261203.md) обязателен для всех A/N/D: переменные и их владельцы, схема capabilities, алгоритм выбора маршрута, компиляция новой композиции, ограниченный DAG, типизированные факты, правила неизвестных терминов, частичных ответов, clarification и recovery, OQ01–OQ40. Это не второй оркестратор. Активный объём: 220 исходных P0/P1 + 59 новых (26 P0, 33 P1) = 279 задач, 30 диалогов. Исходные 20 задач A23/A24 P2 сохраняются только в историческом каталоге (существующая поддержка и утверждённые требования не удаляются); семь новых P2 исключены из активных строк. Общий архив описаний — 299 задач, не 299 требований релиза. Существующие A07-09 и другие сценарии с отложенной автоматизацией получают честное ограничение/ручную альтернативу до отдельного решения. Никакой каталог не является whitelist. Все новые эталонные проверки NOT_RUN.

## 12. Уточнение границ UI

Согласно последнему решению владельца изменяется только формат финансовых ответов внутри существующего Анализатора и добавляется одна простая страница «Анализатор» в админке с единым журналом и выгрузкой ошибок. Остальной пользовательский UI, производительность, навигация, история, рейтинг ответов и новые кнопки не входят в активное поручение. Существующие финансовые контракты и механизмы проверки/классификации сохраняются; новые UI-действия только после отдельного согласования. См. analyzer-ui-handoff-20261203.md, редакция 2.
