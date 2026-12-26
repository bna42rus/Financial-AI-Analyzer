# 347 оставшихся одиночных диагностических сценариев

В один пакет включаются 347 из 360 открытых однопроходных сценариев standard_ledger с неизменными
ответами и проверками на отсутствие предложения. Тринадцать уже проведённых сценариев перечислены
в TESTED; отдельное платное уточнение периода не входит в исходные 360. Это не весь корпус,
не закрытая 10B, не доказательство формальной 10A и не выдача старой квитанции за новую версию.
Исходный ожидаемый маршрут и фактический маршрут публикуются отдельно. Сильная модель не включается.

Выполнение последовательное, не более одного слота GPT-OSS на вопрос. Для каждой отправки сначала
должна помещаться полная стоимость её максимального резерва. После квитанции подтверждённая сумма
вычитается из **общего** потолка; остаток резерва освобождается. Неопределённая доставка, незакрытый
резерв, смена среды/снимка, незарегистрированный маршрут или невозможность архивировать останавливают
цикл. Обычная ошибка значения не останавливает режим --collect-all при подтверждённых границах.
Неисполненные сценарии явно перечисляются. Цена по конфигурации, не выписка биллинга провайдера.

**Полномочие на удаление отдельно**: только --retire-created-test-chats, только для этого пакета.
Нужен хотя бы один свободный слот. Каждый чистый чат создаётся по отдельному корневому разрешению
в запечатанном standard_ledger. Только после fsync полного архива и квитанции обычный API транзакционно
проверяет владельца, срок разрешения, эпоху, маркер запуска, единственный запрос/сообщение, отсутствие
закрепления/изменения/действия, снимок и оплату. Проверка повторяется под блокировкой.
Обычный механизм удаления освобождает слот; финансовые операции и коммерческий учёт не удаляются.
Существующие/личные чаты, неопределённые ответы и незавершённые запросы остаются на месте.
Неизвестный ответ о доставке никогда не повторяется. Никаких внешних отправок архивов.

Запуск на точном активном release (root, подтверждение в TTY) с параметрами:
--run remaining-public-ledger-v1 --collect-all --retire-created-test-chats --max-rub 10 --confirm-run remaining-public-ledger-v1.
Держите SSH открытым либо заранее запустите в своей tmux-сессии. Пауза между началами сценариев
не менее трёх секунд для соблюдения штатных лимитов; полный пакет обычно займёт не меньше 17 минут.
Повтор той же команды без --resume только показывает прежний результат. --report remaining-public-ledger-v1
только читает. Для продолжения только не начатых случаев добавьте --resume с тем же общим потолком и режимом;
это не новый бюджет. Если прежний остаток не покрывает максимальный резерв, продолжения без отдельного
решения по бюджету нет. Нельзя очищать журнал, чтобы обойти это ограничение. Оператор не исправляет
вручную состояние неизвестной доставки. Отдельные закрытые архивы -- только для собственного синтетического
запроса, содержат параметры, исходный ответ, финансовую квитанцию и доказательство сравнения.

## Проверенный функциональный отказ и смена релиза

Критерии ответа и маршрута сценария остаются неизменными. В режиме `--collect-all` несовпадение маршрута/ответа сохраняется как FAIL; оно не является неопределённым списанием. Если штатный классификатор не нашёл класс маршрута, оператор отдельно сверяет конкретные id запроса/чата/эпоху, исходный вопрос, диагностический проект, завершённую задачу, отсутствие предложения, количество сообщений, хэш квитанции, фазу и тип фактически полученного ответа, модель, слот, резерв и оплаченные токены. Только обычный маршрут без модели или один подтверждённый вызов GPT-OSS допускает продолжение. При неопределённой доставке, резерве, смене владельца/данных, сильной модели, восстановительном/втором вызове или несогласованном доказательстве продолжения нет. Это не меняет FAIL на PASS.

Для перехода с ace4f435 используется отдельное явное разрешение `--retest-on-new-sha-from ace4f435a4fe218b1547571161a04823d6a4876f` на повтор **одного** исправленного первого случая. Оператор на новом релизе требует прежний манифест из 347 случаев, тот же совокупный лимит и ровно один старый полностью оплаченный FAIL первого вопроса, без второго старого случая или незакрытой оплаты. Проверяет сохранённый результат и текущую квитанцию из PostgreSQL. Ничего в старом чате или журнале не переписывает и не удаляет. Цена прежней попытки вычитается из потолка ДО нового старта: если было 0,2710901 ₽ при общем лимите 10 ₽, остаётся 9,7289099 ₽. При возобновлении нового прогона потолок и старое доказательство должны совпадать. Старый FAIL не засчитывается как результат нового SHA; 346 остальных ранее не отправлялись.

### Verified continuation from 58f41623
The pinned 347-case manifest is unchanged. The base 58f41623e87959d4637d82c518e84c459b199499
actually processed 175 cases: 173 passed, 2 failed, 172 never ran. The earlier ace4f435
charged 0.27109010 RUB and the 58f41623 run charged 0.27171474 RUB. The operator reads
the immutable case journals and archive snapshots (retired chats), cross-checks the live
commercial state, verifies the final still-present diagnostic receipt and the earlier parent
run. It never writes, deletes, replays or upgrades the status of an old chat. The new
plan explicitly retries the two failures, then runs the 172 untested ones. Historical
passes are reported on the old SHA, never current formal acceptance. The 10-RUB ceiling
includes all three releases. A failed semantic review can record exactly one received,
settled, safely scoped weak call plus one timed reviewer *denied before reservation*;
it remains a FAIL, not a second paid call. Any uncertain dispatch/hold, scope change,
integrity failure or insufficient full reserve stops. Ordinary verified failures accumulate.
Do not start a parallel operator. A repeated command without --resume only reports.
For an interruption, inspect `--report remaining-public-ledger-v1` before deciding on a
resume with the identical flags/cap and lineage; never delete a journal to get a new send.

### Final targeted share retest (from 6d94d2c9)

All 347 diagnostic scenarios were attempted, spanning two releases; one share of total expenses still requested an entity named after the operation itself. The one-case operator `scripts/retest-staging-ledger-share.sh` first reads the existing installed campaign report and reconciles the exact earlier 346 successes, failed request and combined 0.54280484 RUB. It accepts only the expected active predecessor. It then uses the standard protected staging upgrade and the existing explicit diagnostic selector for that **one** scenario on the new SHA. The per-request admission ceiling is 2.22520192 RUB, inside the original cumulative 10 RUB cap. Passing requires a genuinely server-only receipt, zero spend, unchanged dataset and every original predicate. No prior chats, receipts or daily-backup configuration are removed or rewritten; the new diagnostic chat remains available. A carried historical result is not current-SHA acceptance.
