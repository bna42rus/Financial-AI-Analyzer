# Что доказывает проверка представления 10A

Источник: неизменённый публичный `acceptance_spec.md`, SHA-256 `6378f9c8d4b188fe7248dd1176dddb8ecc1a6bb30d9b7100b937a4d4b68e873d`, §1, матрица T8 в §2 и общий gate в §3; продуктовые требования `analyzer-ui-handoff-20261203.md`, F01–F08, A01–A05. Этап 7 отделяет запрошенную форму/детализацию от вычислительного `result.display`. Доказанный расчёт не подтверждает отображение.

## Что было и не было измерено

У девяти проверенных сценариев накопления и четырёх сценариев вклада/кредита исходные проверки проверяют `answer.calculation.*` и отсутствие `answer.proposal`. В них нет требования `answer.presentation.format` или `answer.result.chart`. Существующий оценщик умеет обнаружить расхождение, если **явный** формат или тип диаграммы закреплён в исходном эталоне; он не присваивает положительной оценки из HTTP JSON. Во всех 13 сценариях действует `presentation=NOT_RUN`. Цель, которая уже достигнута (`goal-term-boundary`), имеет корректный срок 0 месяцев и пустой график. Нулевой взнос (`saving-goal-boundary`) — действительное значение, а не пропуск или отсутствие информации. Не требовать график при пустых данных, не выдавать пустой график за доказательство ни одного случая.

Отдельный конкретный дефект наблюдаемости: прежняя SQL-проекция админки читает только старые `result.status` и `result.timings`. У нового сохранённого C10 ответа фактический успешный статус `ok`, а legacy-полей маршрута и времени нет. Поэтому запрос показывался как `unknown`/ошибка без маршрута. Миграция `0071` сопоставляет только точно связанный успешный результат с `completed`; помечает `server` только при независимом локальном доказательстве всех ветвей, пустом журнале вызовов и подтверждённом отсутствии записей отправки и резервов. Текст, ответы, суммы финансовых данных, идентификаторы и печати не входят в возвращаемый JSON. Длительность и недоказанный маршрут остаются `null`. Старый формат и его права не меняются. Эта поправка не является испытанием T8 или подтверждением полной диагностики C06: другие маршруты, частичные/неплановые исходы и недоступные замеры требуют отдельных доказательств, не выдуманных значений.

## Минимальный доказуемый T8 (следующая реализация)

1. Один изолированный синтетический прогон без внешних вызываемых сервисов. На одном закреплённом SHA/tree собрать реальное web и admin, поручить Playwright отправить **неизменённую** исходную реплику через действующий пользовательский UI. Не заменять ответ `route.fulfill`, fixture-render или воспроизведением HTML. Привязать actual ответ сети к текущему protected HTTP/DB наблюдению: request ID, scope/сессия/версия, basisDigest, Plan и сохранённый результат. Не публиковать эти исходные артефакты.
2. Снять scoped DOM строки ответа (по связи с настоящим запросом, не по совпадению текста). Проверить реальные aria/visible подписи, значения с валютой/единицей, отдельно принятые допущения и гипотетический статус, полноту доступных строк раскрываемого графика и их порядок, отсутствие лишних действий над счётом/операциями. При пагинации раскрыть всё и сравнить строки. Для требуемой формы или существующего полезного графика сверить показываемые измерения и последовательность с сохранёнными фактами, а не только наличие SVG; соблюдать явный формат. Для case без явного формата не придумывать ожидаемый вид: проверять режим принятой политики и обязательные значения. Сырые JSON/SQL/технические идентификаторы и лишний служебный текст не считаются представлением требуемых фактов.
3. Реальный авторизованный control API и admin DOM/файл экспорта в том же изолированном наборе. До запроса зафиксировать безопасную сводку; после единственного активного запроса проверить точный прирост статуса/маршрута и отсутствие роста подтверждённых вызовов и расходов. Проверить раскрываемый статус, известные замеры или явно отсутствующее значение и загруженный экспорт (строгое сравнение его закрытого состава; никаких исходных запросов/результатов/внутренних идентификаторов, токенов, секретов и stack trace). Не вводить request ID в ответ admin ради теста. Проверить отказ для finance-only роли. Объединять несколько реплик в одном browser прогоне допустимо только при однозначном сопоставлении строк через измеренные до/после состояния.
4. Независимо закрепить хеши наблюдений web/admin и того же защищённого HTTP-снимка с версией дескрипторов. Совпадение DOM/экспорта проверять тестовым адаптером от фиксированных исходных значений и подписанных фактов, а не от `PASS` браузерного скрипта. В `presentation` записывать `PASS` только при наличии полного привязанного свидетельства T8; конкретное расхождение — `FAIL`; отсутствие требуемого CLI/DOM/admin-экспорта — `NOT_RUN`. Не менять исходные expected, 10B, остальные gates или допуск.

Уже существующие Playwright-тесты web/admin с подменённым API полезны для регрессии компонентов; их нельзя использовать как свидетельство конкретной реплики 10A. Ни `0071`, ни успешная проверка `execution_facts`, ни запуск через публичный API без браузера не закрывают T8.

### Отдельная браузерная регрессия до настоящего T8

`apps/web/e2e/analyzer-connected.spec.ts --grep 'synthetic T8 web'` проверяет в Chromium на двух размерах окна рабочий пользовательский интерфейс, а не только HTML компонента. Подменён лишь локальный HTTP-сервис: он передаёт типизированные результаты родных калькуляторов с синтетическим конвертом, не настоящий подписанный ответ API/БД. Проверки связывают отрисованную реплику с ID отправленного браузером запроса и значениями тестового конверта. Они сравнивают итоговые показатели, валюты, все строки после раскрытия и догрузки, доступность клавиатурой, допустимый график и его доступные крайние значения, отсутствие финансовых кнопок/переходов, отказ от устаревшего ответа. Это не административный экспорт и не основание повысить `presentation` ни у одной исходной реплики 10A.

### Привязка браузерного воспроизведения к действительной записи PostgreSQL

Оператор `run-recognition-public-10a.mjs` может сохранить защищённый файл для отдельного браузерного прогона. Это не свойство обычных синтетических браузерных тестов и не открытие сайта. Пример для локального одноразового PostgreSQL и уже созданного каталога оператора `0700` **вне репозитория**:

```sh
pnpm --filter @finance/api exec node --import tsx ../../scripts/run-recognition-public-10a.mjs \
  --package /absolute/public-approval-package.zip --dataset=empty_workspace \
  --browser-replay=/absolute/private-run empty-calculators-and-routes/deposit-base
```

Сохраняются только успешные однорепличные публичные примеры четырёх родных калькуляторов с действительной авторизованной квитанцией, нулём отправок, полностью сопоставленными старым ответом, Plan, финансовыми фактами и отсутствием эффектов. Если выпала хотя бы одна запрошенная реплика, файл не создаётся. Оригинальный `TaskReply` не меняется. Защищённый конверт связывает SHA/tree, версии схем, хеши зафиксированного манифеста/индекса, печать пустого набора, ID и область синтетической реплики с каноническими хешами ответа и подписанного результата. На стороне оператора публикуются только число записей, хеш файла и `presentation: NOT_RUN`. В файл не копируются актор, cookies, MAC, исходный Plan, SQL, выписки, внутренние записи провайдера и данные реальных пользователей; сам файл с локальными синтетическими ID и ответами не передаётся наружу.

В том же чистом checkout передать `CASHNEURO_PUBLIC_10A_REPLAY_FILE=/absolute/private-run/native-browser-replay.json` и `CASHNEURO_PUBLIC_10A_REPLAY_SHA=<fileSha256>` в `pnpm --filter @finance/web exec playwright test e2e/analyzer-connected.spec.ts --grep 'protected native browser replay' --workers=1`, с `--output` в отдельную приватную папку (ошибочные трассы браузера не публиковать). Нельзя подставлять `--browser-replay` для других наборов и изменять ответ, чтобы он понравился интерфейсу. Перед запуском сверяются SHA/tree, хеш файла и четыре закреплённых отпечатка локальных контрактов. Для режима воспроизведения трассировка Playwright выключена, браузер ограничен адресами локального Vite и тестового HTTP-адаптера. Браузер показывает перепроверенный клиентским C10-обработчиком результат и не повторяет HTTP-вычисление; учебный хост полностью замкнут на loopback и запрещает действия над финансами. Данные в этом режиме восходят к реальной авторизации и завершённой операции в отдельном PG-прогоне. Сессия браузера, воспроизводящая ответ, остаётся локальной синтетической сессией, а не новым доказательством реальной браузерной авторизации. Браузер не перепроверяет серверный MAC и не получает ключ: происхождение устанавливает защищённый авторизованный capture и независимо закреплённый хеш оператора.

Проверка отображения сохранённого ответа не доказывает отправку запроса из настоящего авторизованного интерфейса UI → API в той же сессии, реальные права control API, фактическое состояние admin DOM и приватность файла, скачанного из админки. Эти отдельные этапы по-прежнему нужны до `presentation: PASS`; gate и первоначальные ожидания не меняются.

### True browser-origin path: one exact native case per isolated run

The following opt-in proof is independent of the protected read-only replay.
Run from the clean pinned checkout, with a new isolated PostgreSQL 18 cluster
and the already installed Chromium. The PostgreSQL URL must end in
`/postgres`, use an explicit local port and specify the disposable test cluster.
Do not use a normal development or staging database.

```bash
node scripts/run-recognition-public-10a.mjs \
  --package /absolute/CashNeuro_Codex_final_package.zip \
  --dataset=empty_workspace --browser-through \
  empty-calculators-and-routes/annuity-zero
```

Run separate invocations (fresh disposable database each time) for
`empty-calculators-and-routes/deposit-base` and
`empty-calculators-and-routes/goal-term-boundary` to exercise a positive
schedule with capitalized interest and the already-funded goal's exact empty
schedule. The id allowlist is limited to 13 exact public standalone native
profiles with a frozen read-only and completed oracle. It is not a dispatch
table: the server's signed native result and independently verified source,
schemas, registered Plan and typed facts select what the browser must show.
No original records are changed, and absent or unsupported proofs stop the run.

The operator still returns 2 (`admission: BLOCKED`). A partial success is not a
successful release: require a `cashneuro-public-10a-browser-through/1` report
with one actual signed browser-origin turn, matching stored request and
answer clock, passing original assertions and independent structure/native
facts/terminal votes, an exact authenticated reload of the same single
current answer without a new task, unchanged protected finance/commerce
across both send and reload, zero provider calls, and
`control.sanitizedDownload: true`. The process relies on real browser sessions;
it does not preload cookies or assign privileged session records and it
does not synthesize the task or control response. The actual desktop
browser sends the original composer POST to the loopback API. The control
browser logs in separately, proves password-only access denied, verifies a
synthetic authenticator code in the real UI, then renders and downloads
the exact same single-row sanitized diagnostics projection from the protected
journal. A real finance-only browser session attempting the control endpoint
is also denied; the original finance session cookie is present in that request
and there is no control cookie. There is no case ID or user/request ID in that download; a fresh
database, empty diagnostic baseline, one exact durable row, and actual
database hour bucket are the evidence link. The local test provider has no
release label in admin; the report records the exact checkout instead.
Token/timing breakdown is not
invented. No browser trace, screenshot, archive, bytes of the synthetic
credentials or `download` are published or retained.

This checks supported single-turn native hypotheses with actual web
composition and real zero-cost control disclosure, not the complete presentation gate. Full T8 still needs
the applicable default and explicitly requested formats; ledger coverage and
correct drill/actions; blocked, partial, recovery, and real model diagnostics
(including latency and costs); and the full frozen public suite. There is no
change to the original evaluator or standards.

For the opt-in touch profile, use this separate one-case command:

```bash
node scripts/run-recognition-public-10a.mjs \
  --package /absolute/CashNeuro_Codex_final_package.zip \
  --dataset=empty_workspace --browser-through=mobile \
  empty-calculators-and-routes/goal-term-boundary
```

All prior authenticated finance, reload, protected effects and control export
checks still apply. The customer uses real taps at the Playwright iPhone 13
viewport (390×664 CSS px, emulated screen 390×844, coarse pointer, touch);
the control UI stays desktop. The report verifies the customer device from
the active browser document before and after the reload, not from a label.
This is Chromium touch emulation, not testing a physical iPhone or Safari.
The default `--browser-through` report stays desktop and unchanged in shape.
Neither customer profile is a formal T8 pass.

### Кассовый план: отдельно первая реплика

Для одного исходного трёхрепликового сценария есть закрытый режим
первой реплики, только для Chromium desktop:

```bash
node scripts/run-recognition-public-10a.mjs \
  --package /absolute/CashNeuro_Codex_final_package.zip \
  --dataset=empty_workspace --browser-through --first-turn-only \
  empty-finance-deep-variants/cash-plan-and-shortage-baseline
```

Эта команда отправляет в штатном интерфейсе только исходный кассовый план.
Кроме подписанного HTTP/PG-результата, авторизованной перезагрузки, запрета
доступа в админку из финансовой сессии и безопасного экспорта после TOTP,
проверяется таблица по фактическим датам: чистое движение, отрицательный
остаток и порядок строк, а также отдельная сумма резерва. Месячный график не требуется и не
должен появиться. Нулевые вызовы модели и неизменность защищённых данных
подтверждаются тем же наблюдением, что и у 13 одиночных сценариев.

В отчёте `scope: first_turn_only`, `scheduleUnit: day`, обе последующие
реплики `NOT_RUN`. Старые ожидания сценария не меняются; код 2,
`admission: BLOCKED` и `presentation: NOT_RUN` сохраняются.

### Изолированный диагностический срез A09-10: четыре исходных диалога

`apps/api/test/run-recognition-a09-10-browser-slice.ts` не является режимом публичного CLI. Он выбирает ровно один из четырёх исходных `goal-price-change-*` из побайтово закреплённого публичного файла репозитория и только desktop Chromium; без аргумента используется baseline. Запускать после сохранения изменений на чистом checkout, с **отдельным свежим локальным PostgreSQL 18** (обычные роли fixture ещё не существуют), установленным Chromium и пустым приватным каталогом вне checkout:

```bash
cd apps/api
out=$(mktemp -d)
node --import tsx test/run-recognition-a09-10-browser-slice.ts "$out" goal-price-change-baseline
```

Переменная `SECURITY_TEST_DATABASE_URL` должна указывать на одноразовый loopback `/postgres`; при необходимости абсолютный путь к локальному Chromium указывается в `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. Утилита не принимает произвольный корпус, сценарии, flags активации или профиль деплоя. Playwright не подменяет запросы/ответы DOM: приложение отправляет два исходных вопроса, существующие закрытые серверные fixture получают только соответствующие UUID реальных запросов. Через интерфейс синтетический владелец выставляет начальный период «Всё время», чтобы перезагрузка сохраняла исходную область без ручного изменения фильтра. Первый ответ проверяется и после перезагрузки до второго; после изменения цели перезагрузка должна вернуть тот же текущий ответ и скрыть старый расчёт. Проверяются точные исходные assertions, текущий подписанный результат/отложенная публикация, доступимый график и строки вычисления, отсутствие суммы из старого ответа в сохранённой копии и отказ для второго активного allowlisted владельца. Подтверждение относится к disposable web/HTTP/PostgreSQL-пути, а не к устройству iPhone, админскому журналу, архивному restore или продакшену.

Отложенная запись второго ответа намеренно `planless`; обычный T8 capture/CLI требует прямого равенства видимого ответа и сохранённой исполнимой публикации. Этот сценарий не переименовывает отложенную запись в доказанный исполнимый граф и не выдаёт фиктивную диагностическую аттестацию. Отчёт отдельной версии всегда оставляет `presentation: NOT_RUN` и `admission: BLOCKED`. Все четыре исходных A09-10 диалога имеют ровно два хода: ходов 3+ нет. По одному изолированному запуску подтверждены baseline, conversational, structural и boundary. Мобильная проверка и отдельная валидированная админская проекция не закрываются.

### Кассовый план: просмотр продолжения в браузере

Доступна неизменяющая данные проверка baseline на реальном desktop Chromium, Fastify и отдельном свежем PostgreSQL. Первый ответ — исходный ручной график, второй — просмотр дней дефицита по действующему подписанному графику. При просмотре счёт не подставляется и новый график не сохраняется. Обе исходные реплики и обе перезагрузки проходят через обычный интерфейс; повтор выполняется в режиме только чтения. Третий ход, мобильный интерфейс и формальный T8 этой командой не проверяются.

```bash
cd apps/api
out=$(mktemp -d)
node --import tsx test/run-recognition-cash-two-turn-browser-diagnostic.ts "$out"
```

Без дополнительного аргумента третий ход остаётся `NOT_RUN`. Для проверки трёх исходных реплик добавить `--three-turn=baseline`, `--three-turn=conversational`, `--three-turn=structural` или `--three-turn=boundary`. Запускать по одному варианту на чистой рабочей копии с `SECURITY_TEST_DATABASE_URL` одноразовой loopback PostgreSQL, Chromium и пустым приватным каталогом. Как и в проверке A09, допустим абсолютный `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

Третий ответ показывает минимум начального остатка именно **по введённому плану**, проверенный после отправки и перезагрузки. Сравниваются все исходные поля каждого хода, независимо проверяются первая видимая фраза, права текущего владельца, отказ другому активному пользователю, запрет устаревшего отображения и отсутствие числовых копий у дочерних ответов. Модель не вызывается, счёт и обязательства из реального мира не подставляются.

Два продолжения проверенно показывают результат подписанного родителя, а не исполняют новый калькулятор. Диагностика не выдаёт формальный допуск: `admission: BLOCKED`, `presentation: NOT_RUN`. Исходные ожидания и терминальный валидатор не изменены. См. [решение владельца](recognition-cash-balance-scope-proposal.md).
