# Comparison of purchase amount statistics over two closed periods

An explicit comparison of the mean or median purchase amount uses two
separately bound calendar operands and the existing registered `ledger`
statistic on `gross_expenses` with the `purchase` condition. Each original
window must be completely recognized; a year is not carried from a different
operand, an earlier chat or an unsupported date expression. The supported
paired form uses `и` (later period versus earlier) or an explicit
`относительно` (left window versus the right baseline, even if the request
orders dates backwards). The windows must not overlap. These are native
read-only leaves, not a financial `Ref` or a loan/expense aggregate.

Each leaf verifies its own eligible purchase population and contribution
amount against the same `gross_expenses` observer, not the other period's
count, grouped charts, or guessed missing transactions. The mean is rounded to
kopecks by the existing operation-statistic rule; the median is the existing
native median. Current access, registry, basis and source rows are still
verified by the ordinary C09/C10 boundaries.

Only two independently certified leaves can produce a difference. The exact
reply uses the already supported `query.options.comparisonPeriod` metadata
and `analysis.previousValue` / `analysis.comparison` (current minus base).
It emits no old `result`/widget, percentage, editable choice or reusable value.
When either source is incomplete or there are no eligible purchases, separate
labelled sections show only verified stand-alone observations or an explicit
unavailable notice. No zero mean, exact delta or coverage is inferred from a
missing side. Coverage manifests are reopened for both exact windows during
replay; loss or cancellation of a required source blocks the earlier signed
answer rather than recomputing it silently.

This path supports the current unfiltered known-workspace scope. A named
bank/category/merchant, a retained prior scope, a different statistic, a live
partial window, or overlapping periods is not silently stripped or clipped.
There is no change to registry, corpus, formal acceptance or ordinary startup.
The archived `mean-purchase-comparison-*` expects some legacy widget fields and
positive changes without exact coverage; satisfying the new safe route is not
relabelled as meeting those original predicates.

## D41: подтверждение среднего чека и корректная недоступность

Проверка неизменённого A05-04 (четыре оригинала B084/B085) отделяет три разные причины. Обе фразы с декабрём 2026 не проходят проверку закрытого календарного окна на 21 декабря. При независимом чистом разборе с датой 2 января этот календарный блок снимается; фраза не меняется. Октябрь–ноябрь и январь–октябрь доказывают два календарных операнда и единый показатель, но не полный охват выписками. В последней паре январь недоступен, октябрь — наблюдение только по сохранённым покупкам, не полный средний чек по всем счетам. Со старым оракулом в каноническом прогоне: 4 наблюдения, 2 локальных маршрута, 5 совпадений, 43 несовпадения, 0 сценариев PASS. Изменять дату оператора либо зачесть эту проверку как 10A нельзя.

В предыдущем формате недоступный лист мог сообщать «В сверенном периоде нет покупок», хотя подписанный результат сохраняет манифесты только точных листов. На отдельной PostgreSQL 18 воспроизведено: отозвали только подтверждение пустого окна, свежий запрос перестал утверждать отсутствие, а старый повтор продолжал его утверждать. Существующий контракт не хранит доказуемую пустоту для этого листа, поэтому он выдаёт только «За этот период данных для показателя недостаточно». Старый ответ с неподтверждённой фразой не проходит существующую строгую сверку текста при повторном открытии. Подтверждённый другой лист остаётся независимым, без нуля и дельты; если не подтверждён ни один показатель, чисел нет. Раздельные помеченные наблюдения по сохранённым покупкам при неполном охвате остаются наблюдениями, а не итогом периода.

В контрольной паре из отдельной синтетической книги март с двумя покупками дал 600 ₽, сентябрь с тремя — 1 000 ₽; при явной базе «относительно сентября» разница составляет −400 ₽. Вклад складывается из расходных частей той же покупки до возвратов, покупка считается один раз; нейтральная часть, перевод и возврат не включаются в знаменатель. Два сохранённых манифеста перепроверяются; потеря одного из них закрывает старую дельту. Повтор, чтение истории и отказ постороннему проверены через TCP. Нет включения обычного режима, обращений к модели, публикации или доступа к 10B.

## Реальный браузер: разделы раздельных наблюдений

На чистом checkout с одноразовой loopback PostgreSQL 18 и уже установленным Chromium, из `apps/api`:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/absolute/path/to/local/chromium \
node --import tsx test/run-recognition-ledger-xv-browser-diagnostic.ts "$(git rev-parse HEAD)" desktop all
```

`stat` и `merchant` запускают только свою группу, `mobile` — эмуляция Chromium, не реальный Safari. Вопросы в этом прогоне авторские синтетические: он не оценивает и не заменяет оригинальные публичные ожидания. Проверяются отдельно среднее и медиана по сохранённым покупкам, смешанная степень сверки двух периодов, неподтверждённое пустое окно без подстановки нуля, а также перегруппировка по продавцам после явного подписанного итога. Проверка сверяет точные ответы с текущим подписанным C10, значения и оговорки в правильных разделах, отсутствие дублирующего абзаца и старых виджетов/действий, свежую загрузку и отзыв основания. Чужой синтетический владелец входит в собственный отдельно допущенный test-инстанс. Внешних вызовов и изменений финансовых таблиц нет; отдельная формальная T8 и 10A/10B здесь не проводятся.
