# CashNeuro: resolve cash balance scope before choosing any calculation

**Superseded for the current manual-plan dialogue (owner decision, 2026-12-20).** A follow-up about a reserve with no separately identified account or outside events continues the current verified manual plan. The answer starts with the scope («По введённому плану…») and gives the minimum at the start of that plan. It does not claim a real balance or use a manual amount for a real-account request. No frozen 10A assertion was amended. The proposal below is historical; a real account still requires its own current account, period, balances and covered obligations.

## Действующий локальный путь по введённому плану

Полный сценарий `cash_schedule` принимает один явно заданный начальный
остаток, две включительные календарные границы и отдельные датированные
поступления и списания. Дата может быть ISO или полностью указана словами
с днём, месяцем и годом. Год, валюта и принадлежность денег не
подставляются. Два одинаковых события, введённых отдельно, остаются двумя
событиями с разными координатами исходного текста. В подписанном входе
сохраняется порядок ввода, а строки расчёта упорядочены по датам и
агрегируют сумму за конец дня; нулевой итог указанного дня не исчезает.
Порядок списаний и поступлений внутри дня не предполагается.

Начальный расчёт и оба просмотра начинаются с «По введённому плану».
Они не показывают остаток реального счёта, не используют операции или
сохранённые в отдельном «Плане платежей» серии и не добавляют к
плану фактические платежи или обязательства. Минимальный начальный
остаток нужен для покрытия именно введённых событий. Повтор
продолжения заново открывает собственный подписанный исходный расчёт,
проверяет текущую область и не записывает вторую копию суммы или графика.

В синтетическом примере два явно введённых списания по 750 ₽ на
29 февраля учитываются оба. При введённом остатке 1 000 ₽ и остальных
введённых событиях итог равен 300 ₽, дефицит на указанных датах —
700 ₽, необходимый остаток в начале — 1 700 ₽. Отдельная изменяемая
ежемесячная запись в пользовательском «Плане платежей» на ту же дату
и операция на учебном счёте не меняют этот расчёт.

Автоматически разворачивать повтор «ежемесячно» из текста или выбирать
сохранённую серию для этого вычислителя нельзя: `calendar.events` содержит
только конкретные события. Для прогноза **из сохранённого плана** нужен
отдельный утверждённый типизированный источник C04/C09/C10 с точным
снимком серий, исключений, границ и текущими правами на повторное чтение.
Даже такой план не становится выпиской или доказательством оплаты. Ни
нового доступа, ни формального допуска 10A/10B или публикации этот шаг не
устанавливает.

## Историческое предложение другого режима

Design only. This note grants no runtime, model, data, or production access. The original, unchanged public `cash-plan-and-shortage-*` third question is ambiguous: an account and upcoming obligations can mean real, owned sources, while the current answer is a hypothetical manual plan. Treating the second as the first can give a confident but incorrect financial result. The frozen third-turn oracle expects an immediate native cash calculation; do not mark it as passed or change the assertion without the owner's explicit decision. The separate desktop diagnostic only covers turns 1–2 and leaves formal admission/presentation and turn 3 unclaimed.

## One bounded planless clarification

- Use an independently verified, fully covered source and a closed scoped ambiguity proof: one cash-needed intent, explicitly present account/obligation scope signals, and an available manual scenario as the other candidate. Consume original source spans, not a fixture ID or one full localized phrase. Do not select either candidate, discard clauses, infer a time horizon, or start a model call for this fully understood ambiguity. Unknown/uncovered fragments stay unresolved under existing policy. A clearly explicit manual or real request is not this ambiguity.
- Ask only: «Речь о введённом кассовом плане или о реальном счёте и сохранённых обязательствах?» in `mode:'clarification'`, with a closed notice code and no amounts, date rows, calculator output, result references or links. No calculation, extra AI call, data-source query, attachment or change proposal. Server workflow journaling, if enabled, is distinct from any write to financial sources.
- Keep an independently versioned planless scope descriptor, e.g. `cashneuro-recognition-cash-scope-gap/1` with exact source frame, fixed `manual_plan` / `owned_account_obligations` choices, and opaque bounded native-parent pin. Reuse the existing fresh authorization / atomic C10 publication patterns, not the current deposit/savings/loan scalar draft decoder. Never persist free-form interpretation, amounts, labels, dates, result copies, or a runnable recipe in the scope descriptor. No cache authority is created; replay is active/current owner-only. Keep raw independently audited C10 provenance private.

## Explicit selection, then proof

- Manual selection: accept one explicit scope answer to the current signed question, not «да», silence, or an unrelated number. Resolve a fixed-depth pin chain (scope question -> exact latest cash view if present -> signed native manual parent), exact owner/chat/epoch/generation, basis, access, confirmed quota cycle, current global/data/erasure revisions and original Plan/provenance. Reauthorize in the existing source lock, then reuse the existing explicit minimum-opening projection. Never turn a display value into a generic financial Reference; do not rerun or persist the parent calculation.
- Real scope: native hypothetical input is not a real account balance or a source for an obligation. Resolve an exact owned account/currency and a bounded period/horizon from explicit context; ask for the first genuinely missing input (one question). Actual calculation stays disabled until owned account balances, selected obligation revisions and settlement/completeness lineage are verified together under one current snapshot. Never convert stale, partial, missing, other-owner or observed-only obligations to zero or assume they are unpaid; never reuse an old hypothetical amount. Scope selection does not authorize an account/operation write.
- Cross-scope choices, mixed intent, unrecognizable or unaddressed replies, stale replacement, erased parent, generation/access/data/global changes, different chat, or foreign/replayed owner may not silently switch mode or issue a figure. Re-assess under ordinary rules or return controlled unavailable, with zero financial fallback.

## Acceptance before enabling anything

1. Unchanged baseline third text and varied equivalent fully covered role phrasing ask one scope question; explicit manual/real requests and maliciously injected/mixed clauses do not trigger the wrong gap. No calculation/provider/rows/financial source reads for ambiguity.
2. Authenticated fixture: scope question survives only as an active data-free current answer/descriptor. Verified manual choice reuses the exact parent event schedule and amount transiently; other active browser, replaced head, erased source, revision change or stale replay never discloses a value.
3. Real-choice path either asks for its own missing account/horizon or denies unverified coverage. Only a separate owner-current actual account/safe obligation fixture may later verify amounts. Unknown/partial/stale linkage or insufficient funds are distinct states.
4. Desktop/mobile transcript, exact own vs foreign replay, erasure and accounting regression; no old structured answer, token reservations, browser cache or durable copies. Compare any proposed public acceptance change separately from this design; do not repurpose the old immediate-calculation oracle as a clarification pass.
