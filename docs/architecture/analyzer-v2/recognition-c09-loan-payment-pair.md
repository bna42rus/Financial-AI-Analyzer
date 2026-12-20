# C09: два способа погашения одного гипотетического кредита

Срез B055, локальная проверка. Политика `ENUMERATE_SUPPORTED` применяется
только после отдельного доказательства C04/C06: явно заданы сумма в RUB,
номинальная годовая ставка и срок; пользователь не выбрал схему. Это не
сравнение настроек учёта действительных кредитных операций (`loan_modes`).
Калькуляторы не читают операции и настройки учёта.

## Подключение без ещё одного калькулятора

1. Получить исходный и текущий авторизованные кадры. Передать выпущенный
   C04/C06 объект `cashneuro-recognition-loan-terms-resolution/1` и его
   проверяющую функцию в `prepareRecognitionLoanPaymentPair`. Условие
   `loan_payment_enumeration/1`, канонические minor RUB / annual percent /
   months и доступ к тому же живому исходнику обязательны. Повторно
   восстановленный JSON, модельный план или одна явно выбранная схема не
   предоставляют этой паре право запуска. Если схема выбрана явно, её
   обрабатывает существующий одиночный путь.
2. Передать `pair.nodes` в обычный `compileRecognitionPlan`; связь
   `bindings: []`. На каждом узле вызвать
   `verifyRecognitionLoanPaymentPairNode(pair, node, descriptor, frame)`
   поверх актуального разрешения текущего запроса. Узлы
   `loan-payment-annuity` и `loan-payment-differentiated` имеют одинаковые
   три входа и разные enum-схемы. Запрошен только `result.display`.
3. Исполнить стандартным `executeRecognitionPlan` через
   `recognitionCalculatorExecutionPorts()`. В дополнение к проверкам
   авторизации, lease и ревизии запрос/исполнение проверяет
   `isIssuedRecognitionLoanPaymentPairPlan(pair, plan)`; Ref и
   материализация для этой пары не допускаются. Аргументы передаются ровно
   как в запечатанном плане. Передать оба подлинных native результата в
   общую подготовку отображения; метки разделов берутся из принятых enum,
   а не из суммы или позиции в текстовом ответе модели. Не заменять
   результат одной схемой, если у второй нет доказанного результата.
4. Финальная интеграция должна заново проверить актуальность в C10,
   запечатать обе ветки и показывать их как сценарные расчёты (не выписку,
   график банка или команду). Нельзя связать эту пару с историческим
   запросом только по совпадению чисел. Эта работа не включает публикацию,
   новый writer, изменение runtime/registry или приёмочное решение.

Воспроизводимая проверка из `apps/api`:

```sh
node --import tsx --test test/analyzer-recognition-loan-payment-pair.test.ts \
  test/analyzer-recognition-native-calculators.test.ts \
  test/analyzer-recognition-calculators.test.ts \
  test/analyzer-recognition-loan-rate-cadence.test.ts
```

Используются явные синтетические термы на входе C09, реальные компилятор,
native codec, исполнитель и арифметика, независимые эталоны копеек. Это не
проверка выпуска нового C04 доказательства, C10 или полной исходной реплики.

## A10-07/A12-01/A12-10: two directly stated alternatives in one request

This separate C04 envelope compares two self-contained hypothetical RUB loans of the same principal in the existing native report, without inferring the payment scheme, currency, rate cadence, shared fields, or real contractual terms. Each option retains its own original spans and explicit terms. For prepayment comparisons both base contracts and the matched prepayment amounts must agree, with exactly one axis changed: timing or strategy. The engine executes both existing native leaves in one sealed plan, uses no refs, ledger, or model, and does not publish or privately sign half a comparison if either result cannot be certified. Question-mark variants are rejected in the stated input envelope before the common loan binder can strip terminal punctuation. Report totals exclude fees and insurance and are not an offer recommendation. A fresh request does not authenticate any later continuation, rate transition, or graph.

Of the twelve original paired loan/prepayment cases, the three exact-zero boundary cases are source-complete (zero is cadence-invariant under the existing fixed-product rule). The other nine use unqualified nonzero rates and therefore remain unavailable instead of assuming annual charges. Positive tests with stated annual rates verify the same generic comparison logic. No acceptance fixture, default route, selection policy, registry, contract, or public deployment was changed.
