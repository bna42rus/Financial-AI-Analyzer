# C04/C06: несколько отсутствующих условий гипотетического кредита

Слой локального распознавания и проверки ответа (C04/C06) сам по себе не меняет обычный HTTP, `analyzer-next-store.ts`, модель, обычный загрузчик, старые форматы квитанций и правила допуска. Не считать B055 пройденным.

## Граница контракта

- `proveRecognitionLoanTermsGap` переиспользует существующий целый C04-калькуляторный разбор. Выдаёт только версионированный draft с доказанными слотами и точным упорядоченным набором недостающих обязательных P/R/N. Не производит Plan, узел, банковскую операцию или средство выхода на модель. Вопрос просит именно недостающие данные. Если назван срок, он остаётся в исходных единицах свидетельства и как точное нормализованное число месяцев. Метод платежа не спрашивается вместо отсутствующего обязательного условия.
- `recognitionFixedProductGapSlots` закрепляет версию, путь, единицу и digest зарегистрированного дескриптора. Этот общий механизм уже сверяет адреса `deposit.months` и `deposit.annualRate` со старым контрактом, но не открывает новых deposit writer и не переопределяет deposit `/1`, savings `/2` или отдельное подтверждение периода известной ненулевой ставки.
- `proposeRecognitionLoanTermsGapReply` проверяет ту же активную область и выданные оригинал/ответ, обязательные поля, всю реплику и ограниченный набор точных назначений. Порядок значений не решает роль. Ненулевая ставка требует явной годовой единицы. В простой фиксированной модели ровно 0% не меняется от периодичности; исходная единица остаётся процентом. Ранее известный срок меняется только явно указанной заменой этого поля; неполный ответ не создаёт новый Plan. В этом срезе нет сохранения частичного ответа или его срока жизни в HTTP.
- Ответы `500к, 0%` и `…сумма кредита 120к, ставка 0%` не доказывают RUB, поэтому выдают `explicit_currency_required`, без суммы или окончательного результата. Первоначальные публичные ожидания не изменены. Варианты с явными рублями дают 500 000 ₽ / 180 месяцев и 120 000 ₽ / 24 месяца, 0% в обоих.
- Готовый C06 результат несёт один общий P/R/N в wire-единицах (копейки, проценты годовых, месяцы), ссылку на исходный frame и доказательства. Явно выбранная схема сохраняется. В отсутствие выбора отмечается существующая политика `loan_payment_enumeration/1`: строго аннуитет и дифференцированные платежи в этом порядке; это не выбор за пользователя и не два пользовательских намерения. Отдельный C09 адаптер компилирует реальные варианты. Этот C06 их не рассчитывает.

## Что обязан делать C10

Обособленный writer должен подписать planless-уточнение под владельцем, чатом, эпохой, поколением, версиями доступа/данных/удаления и исходным digest. В активном reader `matchesRecognitionLoanTermsGapShape` проверяет форму, но не выдаёт разрешения. После подтверждения реальной активной квитанции, исходного basis и scope C10 переиздаёт exact original source и вызывает `reissueRecognitionLoanTermsGapSource`: сохранённый JSON без новой выдачи не работает. Оба source handle живут до проверки и выполнения; их отзыв закрывает и выданный C06 proof. Перед атомарным использованием C10 заново проверяет текущий активный head, подпись, digest и авторизацию. Старые reader и требование маркированного ответа у старых протоколов остаются прежними. Для двух вариантов потребуется отдельная строгая верификация двух реальных C09 результатов и отчёта, а не ослабление проверки одного расчёта или подписи.

Локальные unit-проверки работают без PostgreSQL и провайдера; Изначальный срез C04/C06 отдельно не подтверждает HTTP или допуск; ниже приведена отдельная проверка синтетического C10.

## C10 на отдельном синтетическом HTTP-профиле

Привязка доступна в явно собранном локальном детерминированном API без провайдера и в отдельно разрешённом синтетическом HTTP-профиле. Обычная загрузка, ENV, заголовок, Staging и Production её не включают. В новом пустом чате общий дешёвый отбор по названиям операций и продуктов пропускает к полному C04 только возможное начало условия кредита; сам по себе этот отбор ничего не разрешает. Для продолжения используется подписанный непосредственный вопрос, а не новый поиск по названиям. Неизвестный или чужой маркер области делает квитанцию непригодной независимо от появления новых адаптеров.

Ожидающий вопрос подписывается, становится единственной активной вершиной и не создаёт план или платный вызов. Ответ без валюты на том же активном вопросе получает отдельный подписанный planless-вопрос о валюте, без изменения активной вершины. Для точных условий штатный C09 исполняет одну выбранную схему либо два независимых display-only расчёта; C10 проверяет окно и владельца, исходный digest, оба текущих источника, подписанного непосредственного родителя, полного владельца заявки, точный lease, число и порядок выходов, полные ряды и отсутствие внешних/денежных квитанций. В одной транзакции записывает подписанный результат и потребляет только именно этот вопрос. Два конкурента не могут потребить его оба. Повтор того же завершённого ID читает квитанцию при совпадающем актуальном состоянии и живом родителе, не пересчитывает графики. Удаление исходного вопроса, отзыв доступа/эрозия и потеря точной активной вершины блокируют повтор и выдачу таблиц из истории. История открывает этот срез только в том же проверенном локальном режиме или в явно допущенном синтетическом профиле. Открытие не пересчитывает графики.

После **завершённого** уточнения локальный API принимает явно обозначенную новую расчётную задачу в том же чате. Перед началом проверяются действительность непосредственного родителя, текущая область, исходные данные новой реплики и независимость её полного условия. Например, «Теперь новый вопрос: 10% от 9000 ₽» даёт 900 ₽, независимо от суммы предыдущего кредита. «10% от предыдущей суммы» не является новой независимой задачей. Повторный ответ на уже закрытый вопрос, оборванная история или ещё открытое уточнение не заменяют текущую вершину. Это не общая обработка ссылок на прошлые денежные результаты и не подтверждение произвольного диалога.

Отдельный прогон (из `apps/api` на свежей одноразовой loopback PostgreSQL 18):

    node --import tsx --test test/analyzer-recognition-loan-terms-postgres.test.ts

На обоих публичных B055-входах без валюты результатом является уточнение. На двух вариантах с явными рублями проверяются две полные нативные таблицы, ровно два исполнения и ноль вызовов модели, затрат и финансовых записей. Это обычное испытание тестовой полосы, не 10A, не 10B, не Chromium и не выпуск.

### Read-only explanation while a /1 question is open

In the explicitly enabled loan-clarification lane, a question about the current
missing inputs is not a patch to the loan. The parser shares the whole-message
information intent with the existing pending-question engine. The signed /1
draft supplies the missing roles, in descriptor order. Requests about a role
that is already known, a quoted request, changes, or extra instructions are not
treated as explanations. No bank data is fetched and no interest, principal,
currency or cadence is inferred.

The isolated C10 retains the original active question, as for the existing
currency follow-up. A planless explanation has its own versioned branch ID;
only the ordered missing role names are encoded, not their values. The reader
reconstructs the text from the actual message and matches this branch to the
exact current /1 parent. It has no execution, payment rows, quota reservation
or provider call. Replay is available only while the same question remains
active and authorized. Only a subsequent compatible answer consumes it.
Stored currency replies and the separate two-confirmation protocol keep their
original meanings. Ordinary deployment defaults do not change.

The public diagnostic may send the next original utterance after verifying this
signed child and its still-current parent. The explanatory turn is only
`VERIFIED_CLARIFICATION_ONLY`, never credited as a calculation. The ordered
four-turn dialogue's final comparison, other missing-field families, T8, and
formal admission require their own evidence.

### Проверка сохранённого объяснения в собранном Finance

Только локально: запустить один профиль за раз на свежей одноразовой loopback
PostgreSQL 18, с уже установленными зависимостями и Chromium. Путь
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` при необходимости указывает на локальный
Chromium; браузер не скачивается. `SECURITY_TEST_DATABASE_URL` принимает
только локальный тестовый `/postgres` на выделенном порту `56xxx`.

```sh
export PNPM_CONFIG_OFFLINE=true PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false
pnpm --filter @finance/api exec node --import tsx test/run-recognition-loan-chart-browser-diagnostic.ts --information-compiled
# На новой одноразовой БД тот же сценарий, эмуляция сенсорного телефона:
pnpm --filter @finance/api exec node --import tsx test/run-recognition-loan-chart-browser-diagnostic.ts --information-compiled-mobile
```

Диагностика использует первые три неизменённые реплики исходного
`loan-missing-rate-dialogue-boundary`, а не изменённый эталон. До
явного «Ставка 0%» нет Plan, таблицы или диаграммы; ответ на «почему» не
заменяет подписанного вопроса и обязан читаться после полной перезагрузки,
пока вопрос открыт. После ставки обе 12-месячные таблицы сверяются
по суммам строк; повтор объяснения закрытого вопроса, чужой владелец и
удаление исходного вопроса проверяются отдельно. Внешние браузерные
запросы блокируются. Четвёртая реплика исходного сценария не выполняется;
это не формальная приёмка 10A/T8 или независимая 10B.

Исходный дефект воспроизведён на `13500da6` с одним диагностическим изменением
`d481faae64e58b31e7991184bad01da03405f64c`, дерево
`0dd94c4953e1137483df1db240d1b5cdeb8292af`: desktop Chromium показал
`HISTORICAL_UNAVAILABLE` для объяснения после перезагрузки. При этом две
диаграммы, оба графика из 12 строк, два запрета чужому владельцу и отказ
после удаления родителя подтверждены. Код диагностического процесса 2;
этот исторический результат не переносится на последующие SHA.

### Evidence for a completed /1 continuation

Before the graph, the current issued /1 resolution binds every decoded
Semantic occurrence to the reply, the exact authorized parent, or the
registered payment-enumeration policy. Current reply spans and inherited
parent spans remain separately identified. For the two payment alternatives,
each task uses the same verified terms; the branch-specific payment comes from
the explicit selection or the registered pair, never from a guessed term.
Schema or provenance mismatch stops before the native executor.

The optional isolated observer records that binding, the actual sealed plan
at execution admission and the coordinator trace after C10 commit. Refusals,
pending questions, replays or stale attempts do not deliver this bundle. This
does not extend the independent native acceptance grader to the signed
two-root continuation, nor retrofit an obligation record onto the separate
two-confirmation resolver. The default profile and formal gates are unchanged.

While the original question remains live, transcript reload can also display
the latest separately verified text-only explanation of that exact question.
It does not replace the active head, restore other non-head answers, or open
plans from the transcript. Completion, deletion or a stale scope stops
disclosure of the auxiliary explanation. Same-ID replay rules are unchanged.

### Четвёртая исходная реплика: сравнение двух подписанных графиков

Браузерная диагностика может также отправить четвёртую реплику исходного
`loan-missing-rate-dialogue-boundary` без изменения текста, входных данных
и эталона. Используйте `--comparison-compiled` или
`--comparison-compiled-mobile` вместо `--information-compiled`; отдельная
свежая локальная БД на каждый запуск по-прежнему обязательна.

На продуктовых исходниках `5abbce80` (дерево
`8ea3c2c3f09cf4a06b4d5982f62169275284d4b1`) диагностический запрос в настоящем
собранном Finance вернул HTTP 409 `AI_STATE_CHANGED`. Предыдущие графики
остались текущими; новый ответ не появился. Диагностический процесс завершился
с кодом 2, а первые три неизменённые реплики по-прежнему отработали.

Положительная проверка требует двух тех же подтверждённых графиков (не
нового расчёта), объяснения равенства при заданной ставке и отсутствующих
сведений о комиссиях и страховке, а также отказа после удаления исходного
условия. Проверка отдельно перечисляет отсутствующие поля старого
`result.outcome`, если вывод сделан через подписанный просмотр. Текст и
таблица не заменяют эти поля старого эталона. Это диагностическое
наблюдение, не оценка формальной 10A/T8 или независимой 10B.

### Comparing the existing two schemes

An explicit whole-message request to compare these two results can view the
current signed /1 pair. The existing saved-result descriptor stores only the
request, exact parent checkpoint and plan digest. It does not duplicate
payment schedules or persist their comparison. The view and its readback
require the same owner, chat, revision, global snapshot, billing cycle, loan
question lineage and both exact signed native outputs. The ordinary route may
not issue this view.

The renderer compares stored totals only; it shows both unchanged schedules
and explains that commissions, insurance and other mandatory charges are
missing. This does not imply the complete contract costs are equal; no rates,
fees or strategy are inferred. There is no new plan, execution, provider
call or financial change. The old prototype's separate `result.outcome` is
not part of this Recognition view protocol and is not invented for the oracle.
