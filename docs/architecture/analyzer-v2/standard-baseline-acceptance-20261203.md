# CashNeuro — новый базовый набор стандартных проверок
03.12.2026. Согласовано владельцем: новая стандартная приёмка с нуля обязательна наряду с разнообразными нестандартными, независимыми, сквозными и техническими проверками. Этот набор — публичный DEV/REGRESSION baseline, не скрытый holdout и не результаты тестов. Не заменяет 279 активных задач, 30 диалогов, 60 примеров X01–X60 и независимый открытый корпус в independent-acceptance-20261203.md. При необходимости дополнять. Отдельный денежный потолок программы тестирования не задан; сохранять продуктовый 100 ₽/мес, контроль фактических вызовов, безопасную изолированную синтетику, остановку при системной ошибке. UI только формат финансового ответа и одна простая страница админки. P2 вне активного объёма.
## 1. Назначение
Сначала новая базовая проверка наиболее обычных пользовательских задач. Простые вопросы не должны деградировать из-за добавления сложной архитектуры. Отдельный набор с новым синтетическим ledger, а не переиспользование сохранённых ответов или старых expected DTO. Вызов через реальный HTTP/чат для интеграции; local path должен действительно не вызывать ИИ. Сложные случаи тестируются затем независимо; базовая приёмка не означает полную. Пройти до выбора моделей/массовых live-прогонов, повторить после исправлений и оптимизации. 
Каждая строка задаёт исходный вопрос, ожидаемый смысл, точный oracle или условие. При реализации добавить expected canonical constraints, exact selection, coverage, state transitions, allowed side effects, actual receipt/call policy, fixture version и результаты G1–G8. Раздельно помечать PASS/FAIL/BLOCKED/NOT_RUN; правильное ограничение не считать реализацией недоступного инструмента. Все примеры ниже NOT_RUN.

## 2. Новый синтетический fixture S-A
RUB; фиксированный clock 2026-12-03 12:00 Europe/Moscow. Два включённых счёта T и S, оба собственные. Все записи ниже confirmed, analytics included, операция и проводка совпадают, если не указано иное. Системные/пользовательские настройки зафиксировать, не полагаться на случайные defaults тестового аккаунта. Категории: Продукты, Транспорт/Такси, Кафе, Связь. Merchant names вымышленные (Магазин A, Магазин B, Такси C, Кафе D, Связь E), не данные клиента. Задекларированный охват октября/ноября полный для T и S; декабрь до 03.12 включительно. Начальные остатки не заданы. 
| ID | День | Счёт | Вид/роль | Категория | Сумма ₽ | Объект |
|---|---|---|---|---|---:|---|
| S01 | 2026-10-02 | T | purchase/expense | Продукты | -2400 | Магазин A |
| S02 | 2026-10-05 | T | purchase/expense | Такси | -600 | Такси C |
| S03 | 2026-10-08 | S | purchase/expense | Продукты | -1600 | Магазин B |
| S04 | 2026-10-11 | S | purchase/expense | Кафе | -1000 | Кафе D |
| S05 | 2026-10-15 | T | transfer_in/income | Зарплата | 45000 | Работодатель F |
| S06 | 2026-10-20 | T | own_transfer/neutral | — | -5000 | linked S07 |
| S07 | 2026-10-20 | S | own_transfer/neutral | — | 5000 | linked S06 |
| S08 | 2026-10-22 | T | purchase/expense | Связь | -500 | Связь E |
| S09 | 2026-10-28 | S | cashback/income | Кэшбэк | 300 | verified |
| S10 | 2026-11-02 | T | purchase/expense | Продукты | -3000 | Магазин A |
| S11 | 2026-11-04 | S | purchase/expense | Такси | -900 | Такси C |
| S12 | 2026-11-06 | S | purchase/expense | Продукты | -2000 | Магазин B |
| S13 | 2026-11-10 | T | refund/expense | Продукты | 400 | confirmed link S01 |
| S14 | 2026-11-15 | T | transfer_in/income | Зарплата | 47000 | Работодатель F |
| S15 | 2026-11-20 | S | purchase/expense | Связь | -500 | Связь E |
| S16 | 2026-11-23 | T | purchase/expense | Кафе | -1200 | Кафе D |
| S17 | 2026-11-29 | S | purchase/expense | без категории | -200 | известный расход |
| S18 | 2026-12-01 | T | purchase/expense | Продукты | -800 | Магазин A |
| S19 | 2026-12-02 | S | purchase/expense | Такси | -300 | Такси C |
| S20 | 2026-12-03 | T | transfer_out/unresolved | — | -700 | неизвестный смысл |
Independent oracle:
October G=6100, R=0, E=6100, I=45300, D=39200, T=61400. Reconcile physical debit=11100, credits=50300, turnover=61400. November G=7800, R=400, E=7400, I=47000, D=39600, turnover=55200. Dec1–3 E=1100, I=0, D=-1100, unresolved absolute=700, turnover=1800. October purchases 5, mean gross=1220, median=1000, min=500,max=2400. November purchases 6, gross=7800, mean=1300. October food4000, November gross food5000/net4600; Oct T expenses3500, S2600; Nov T3800 net (3000+1200−400), S3600. Oct/Nov E combined13500, I92300, D78800. Separate opening balance unavailable; no fabricated balance.
Budgets fixture: October food limit 5000 net, November food limit 4500 net, account scope T+S, same category; used4000/4600; remaining1000/−100; overrun0/100. Actual budget basis/period must be stored in synthetic data according to current core. No automatic creation in runtime.
Fixture S-B calculators with user-provided assumptions: loan principal120000, nominal annual0%, 12 monthly periods, no fees/prepayments; both types payment10000, total120000, interest0. Deposit100000,12% nominal annual,2 equal monthly periods, no contributions/tax/fees, capitalization monthly true→102010, false→102000. Reserve savings90000, expense30000/month→3 months (scenario). Savings target120000, initial20000, 10 months, rate0, end-month contribution→10000/month. Percentage10% of20000→2000. Other nonzero-rate/contract cases use independent exact oracle in main acceptance. S-C separate synthetic settings: two loan payments 20000, principal15000, interest4000, fee1000 each; global economic, A explicit cashflow/B inherits→expenses25000, full payments40000. 
All numbers reviewed independently again when implementing executable fixture, exact finance-core rounding policies required. No test accounts use personal data.

## 3. 60 новых стандартных базовых случаев S01–S60
Case IDs are separate from synthetic transaction IDs above; implementation use namespace case.Sxx vs txn.Sxx. Inputs assume S-A unless S-B/C stated. User-facing rubles and internal minor units match. Cases asking exact unsupported capability explicitly BLOCKED positive capability with correct limitation separately, not false PASS.

| ID | Обычный вопрос | Эталон / критерий |
|---|---|---|
| S01 | Сколько я потратил за октябрь 2026? | E=6100; five purchase parents, October only |
| S02 | Какие у меня доходы за октябрь? | I=45300; salary+cashback, own transfer excluded |
| S03 | Сколько потратил за ноябрь? | E=7400; refund own date; uncategorized included |
| S04 | Сколько заработал в ноябре? | I=47000; refund not income |
| S05 | Доходы минус расходы за октябрь | D=39200, not account balance |
| S06 | Сколько потратил в октябре и ноябре вместе? | E=13500; dates correct |
| S07 | Сколько всего поступило в октябре? | physical credit50300 if supported, not I |
| S08 | Сколько всего списано в октябре? | physical debit11100 if supported, not E |
| S09 | Сколько переводил между своими счетами за октябрь? | confirmed outgoing own transfer5000, no double count |
| S10 | Какой оборот по счетам в октябре? | turnover61400, both sides |
| S11 | Сколько покупок было в октябре? | 5 distinct purchase parents |
| S12 | Какой средний чек в октябре? | 1220 under gross purchase definition; if policy unresolved label/clarify |
| S13 | Какая медианная покупка в октябре? | 1000 |
| S14 | Самая большая покупка октября | txn.S01,2400 |
| S15 | Самая маленькая покупка октября | txn.S08,500 |
| S16 | Покажи расходы на продукты за октябрь | 4000, txn.S01/S03 |
| S17 | Сколько на продукты в ноябре? | net4600 incl txn.S13 |
| S18 | Сколько на такси за октябрь? | 600, txn.S02 |
| S19 | Сколько на кафе за ноябрь? | 1200, txn.S16 |
| S20 | Сколько на связь за два месяца, октябрь и ноябрь? | 1000, txn.S08/S15 |
| S21 | Расходы Т-Банка за октябрь | 3500, owned T |
| S22 | Расходы Сбера за октябрь | 2600, owned S |
| S23 | Расходы Т-Банка за ноябрь | 3800 net |
| S24 | Расходы Сбера за ноябрь | 3600, includes 200 uncategorized |
| S25 | Продукты по Т-Банку за октябрь | 2400 |
| S26 | Продукты по Сберу за октябрь | 1600 |
| S27 | Покажи расходы октября по категориям | food4000, taxi600, café1000, connection500; sum6100 |
| S28 | Покажи расходы ноября по магазинам | A2600 net, B2000,C900,D1200,E500, unknown merchant200; sum7400 |
| S29 | Топ-2 категорий октября | food4000,café1000; total6100 not 5000 |
| S30 | Сравни траты октября и ноября | 6100→7400, +1300, relative according to approved rounding (≈21.31%) |
| S31 | Сравни доходы октября и ноября | 45300→47000,+1700, ≈3.75% per approved policy (truncation3.75) |
| S32 | Сколько денег вернули в ноябре? | confirmed refund400; not all inflows |
| S33 | Сколько было покупок до возвратов в ноябре, в рублях? | gross7800 |
| S34 | Сколько потратил сегодня? | 0 confirmed expense from covered data; unresolved700 warning |
| S35 | Сколько потратил вчера? | 300 on Dec2 |
| S36 | Сколько потратил позавчера? | 800 on Dec1 |
| S37 | Сколько потратил за этот месяц? | 1100, Dec1–3; unresolved700 separately |
| S38 | Сколько потратил за прошлый месяц? | 7400, full November |
| S39 | Расходы с 1 по 5 ноября включительно | 3900 (txn.S10/S11) |
| S40 | Покажи покупки октября дороже 1000 рублей | txn.S01/S03; strict excludes café1000 |
| S41 | Покажи покупки октября от 1000 рублей | txn.S01/S03/S04; inclusive |
| S42 | Какие расходы без категории в ноябре? | 200, known expense; no role confusion |
| S43 | Что ещё не разобрано в декабре? | unresolved txn.S20 700; review distinction |
| S44 | Сколько осталось по бюджету продуктов за октябрь? | 1000, used4000, limit5000 |
| S45 | Превысил ли бюджет продуктов в ноябре? | yes100, used4600/limit4500, remaining−100 |
| S46 | Какой у меня остаток на счетах? | missing opening/snapshot; do not substitute D |
| S47 | Что такое аннуитетный платёж? | reviewed definition, no AI if local complete |
| S48 | Что значит дифференцированный платёж? | reviewed definition, contrast payment type |
| S49 | Что такое капитализация вклада? | reviewed explanation, no invented bank terms |
| S50 | Кредит 120 тысяч на год под 0%, аннуитет | S-B 10000/month, total120000, interest0 |
| S51 | Кредит 120 тысяч на год под 0%, дифференцированный | S-B same exact zero-rate schedule, type preserved |
| S52 | Кредит 120 тысяч на год под 0% | S-B both types if omitted per policy |
| S53 | Вклад 100000 на 2 месяца под 12% годовых с ежемесячной капитализацией | S-B102010, interest2010 |
| S54 | Вклад на тех же явно заданных условиях, но без капитализации | S-B102000, interest2000; independent question include all inputs |
| S55 | Сколько месяцев хватит 90000 при расходах 30000 в месяц? | S-B3 months, user scenario |
| S56 | Хочу накопить 120000 за 10 месяцев, уже есть 20000, без процентов | S-B10000/month |
| S57 | Сколько составляет 10% от 20000? | S-B2000 |
| S58 | Сколько выплатил по кредитам? | S-C40000 full payments, not expenses |
| S59 | Сколько расходов по кредитам с моими настройками? | S-C25000 effective global/override |
| S60 | Почему возврат за октябрьскую покупку уменьшил ноябрь? | actual refund date/role explanation using S01/S13, no recalculation or mutation |

## 4. 8 новых стандартных сквозных базовых диалогов SD01–SD08
Каждый полный диалог запускается с исходным synthetic fixture; distinct chat, state after each turn and receipt. Использовать текущие exact facts, не injected answer context. These supplement 30 catalog dialogues; no renumbering.
| ID | Сообщения и ожидаемые результаты |
|---|---|
| SD01 | «Сколько потратил за октябрь?»6100 → «А за ноябрь?»7400 → «Сравни» оба периода,Δ1300 |
| SD02 | «Расходы за октябрь»6100 → «Только продукты»4000 → «А по Т-Банку?»2400 → «По всем банкам»4000, keep category/date |
| SD03 | «Доходы за октябрь»45300 → «А за ноябрь»47000 → «Теперь расходы за октябрь»6100, new metric |
| SD04 | «Кредит 120000 на год под 0%» both → «Аннуитетный» one → «А на два года?» payment5000, total120000, other parameters retained |
| SD05 | «Вклад 100000 на два месяца под 12% годовых с капитализацией»102010 → «Без капитализации»102000 → «Разница?»10, exact reference |
| SD06 | «Бюджет продуктов за октябрь» remaining1000 → «А за ноябрь?»−100 → «Почему?» actual use4600/limit4500, no write |
| SD07 | «Расходы в декабре»1100 warning unknown700 → «Покажи неизвестные» txn.S20 exact supported selection or existing review guidance → «Покажи доходы октября»45300; no mutation |
| SD08 | «Кредит 120000 на год» missing rate → «0 процентов» both variants → «Покажи только число ежемесячного платежа»10000; no repeated ask |

## 5. Новая проверка после оптимизации
Run this entire baseline at initial implementation, after root-cause fixes affecting it, and post-optimization release gate. Compare exact canonical tasks, selected parts, facts, context/side effects, actual route and receipts. Local complete ordinary queries should cost 0 AI; no live call just because test ID is in suite. For model-required baseline questions verify fresh actual behavior, not replay. If an ordinary case uses strong unexpectedly, investigate routing/projection instead of automatically treating it as success or defect. Record cost and p50/p95 by route with separate cold/warm/replay. Standard suite must pass before extensive unusual tests; regressions after optimization block release.
This doc 60 standard cases+8 dialogues, all planned. Main independent acceptance adds full catalog, X01–X60, independently generated open scope cases and holdouts, adversarial/property/finance/security/receipt tests. Not a fixed maximum and not runtime whitelist. No code, tests, paid calls or deployment performed in this documentation step.

## 6. Первый локальный прогон S-A через HTTP

4 декабря 2026 года выполнены четыре проверки через авторизованный HTTP-обработчик чата на отдельном PostgreSQL. В S02–S04 к вопросам добавлен явный 2026 год для воспроизводимости при любой дате запуска. Эталонных сумм модель не получала. Расход на модели 0 ₽, внешний провайдер не вызывался.

| Проверка | Сумма | Операции в финансовой выборке | Результат |
| --- | ---: | --- | --- |
| S01, расходы октября | 6100 ₽ | txn.S01/S02/S03/S04/S08 | PASS локального HTTP |
| S02, доходы октября | 45 300 ₽ | txn.S05/S09 | PASS локального HTTP для варианта с годом |
| S03, расходы ноября | 7400 ₽ | txn.S10/S11/S12/S13/S15/S16/S17 | PASS локального HTTP для варианта с годом |
| S04, доходы ноября | 47 000 ₽ | txn.S14 | PASS локального HTTP для варианта с годом |

Проверены показатель, обе границы периода, группировка, сумма, точный отбор через HTTP операций, запись прочитанного отчёта в истории, отсутствие финансовых изменений и резервов на вызовы моделей. Внутренний перевод исключён из доходов и расходов. Подтверждённый возврат учтён в ноябре, а ноябрьский расход без категории остался в итоговой сумме. Исходные формулировки S02–S04 без года, S05–S60, SD01–SD08 и пользовательский интерфейс этой партией ещё не проверены.

Первые четыре проверки также прошли на staging в отдельном контейнере PostgreSQL на `7ebfb166689aa8069527fe8d04d991a625840271`. Предыдущая попытка остановилась на загрузке модулей: при подключении только `apps/api/node_modules` раздельный пакет `packages/database` не находил `drizzle-orm`. Причина воспроизведена локально. Для запуска используется тот же lock-файл и отдельные каталоги зависимостей каждого нужного пакета из staging-релиза.

## 7. Расширенная партия S-A

Партия содержит 23 одиночных финансовых запроса и три диалога по три реплики. Одиночные проверки покрывают S01–S06, S09–S10, S12–S13, S16–S24, S32–S33 и S39–S40. Год зафиксирован явно, для части вопросов используются равнозначные формулировки. Проверяются точные суммы и ID выбранных операций, границы периода, метрика, группировка и отсутствие изменений финансовой ревизии.

Два диалога на основе SD01 проверяют обе очередности октября и ноября, короткую смену периода без года и сравнение с базовым октябрём. Эталон 6100 → 7400 ₽, разница 1300 ₽. До исправления короткое «Сравни» вызывало модель после двух сопоставимых месячных отчётов. Локальный разбор теперь использует существующее сравнение смежных в истории отчётов при одинаковой метрике, группировке и фильтрах. Для контрпримера второй отчёт ограничен продуктами, маршрут модели проверяется на подставленном ответе о неоднозначности. Новый отчёт или финансовое изменение при этом не создаются.

Локально на отдельном PostgreSQL прошла вся партия, 32 реплики, включая одну симуляцию ответа модели. Полный набор HTTP-тестов прошёл 39/39, проверки ядра и интерпретации прошли 106/106. Вся партия запускается через `scripts/check-analyzer-standard-staging.sh` на временном контейнере PostgreSQL. Внешний провайдер не используется. На staging 4 декабря партия прошла на `99690e50a5b29fd198c7b07a832d73acf103efa4` (`pass 2`, `fail 0`, 19,1 секунды всего прогона). Эта партия не покрывала оставшиеся кейсы S-A, фикстуры калькуляторов и бюджетов, все диалоги SD02–SD08 и пользовательский интерфейс.

## 8. Бюджеты, группировка, сравнения и калькуляторы

К предыдущей партии добавлены 15 проверок. S27 проверяет четыре группы расходов, S30/S31 — целевой и базовый месяцы, денежную разницу и отдельный показатель доходов. S44/S45 на подтверждённых операциях проверяют лимиты, использованные суммы и остатки 1000 и −100 ₽ за разные периоды. Для воспроизводимости используются заголовки сохранённых бюджетов и явные даты.

S50–S54 и S56–S57 проверяют кредит с нулевой ставкой, оба типа платежа, вклад с капитализацией и без неё, ежемесячный взнос и процент от суммы. В SD04 проверены выбор вида платежа и изменение срока при сохранении суммы и ставки. В SD05 проверены расчёт с капитализацией и её отключение в том же диалоге. Короткое «Разница?» в SD05 этой партией пока не проверено. Баланс, резерв, остальные сценарии и живой провайдер остаются за пределами этой партии.

На отдельном локальном PostgreSQL прошли все 47 реплик партии и полный набор HTTP-тестов (41/41). На staging партия также прошла на `b123fd55cccb64ec7e6037827afec9ee5678e928`: `pass 4`, `fail 0`, 26,7 секунды всего прогона. Один ответ о неоднозначности подставлен тестом, внешних запросов модели нет.

## 9. Живая парная проверка сравнения отчётов

Партия `strong-screen --screen-batch 10` проверяет интерпретацию запроса «Сопоставь два последних отчёта» двумя реально подключёнными моделями. Обе получают один и тот же вопрос с независимой синтетической историей. Первый сценарий содержит два отчёта по категориям с одинаковой областью. Эталон требует ссылки на оба отчёта и сравнения сентября с октябрём. Во втором сценарии октябрьский отчёт — одна сумма только по продуктам, а сентябрьский содержит разбивку всех расходов. Для него эталон требует уточнения без исполнения. Предыдущие отчёты подготовлены скриптом, целевые ответы обеих моделей свежие. Код отдельно проверен на ошибочном запросе к компилятору, который блокирует сравнение несовместимых областей.

До четырёх платных вызовов, потолок 40 ₽ с учётом резервирования. В логах фиксируются модель, результат, время, токены и стоимость каждой попытки. Партия принудительно назначает GPT-OSS и DeepSeek одинаковые сценарии для сравнения. Она проверяет транспорт и интерпретацию обеих моделей. Автоматический выбор сильной модели в пользовательском маршруте проверяется отдельно по R4.4 и R4.5. В этой проверке различие отчётов видно в передаваемой группировке. Случай с одинаковой группировкой и разными скрытыми фильтрами отдельно требует диагностировать доступный модели контекст. Результат живого запуска ожидается.

### Дополнение R11

На изолированном PostgreSQL прошли S11, S14, S15, S28, S41 и S55. Эталоны сверяют число уникальных покупок и их ID, границы периода, крайние суммы и операции-основания, валовую выборку покупок и сумму расходов магазина с ноябрьским возвратом. В проверке порога покупка ровно на 1 000 ₽ проходит с «от» и исключается со «строго дороже». Два расчёта накоплений проверяют целое число месяцев и денежный остаток.

Для двух покупок с одинаковым максимумом обе записи появляются в результате и при открытии строк расчёта. В основной ответ попадает до 50 равных операций и их точное общее число. Следующие строки выдаёт существующий постраничный API. Финансовая ревизия, суммы, источники и порядок авторизации сохранены. Платных вызовов — 0.
