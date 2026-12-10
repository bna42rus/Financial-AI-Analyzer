# R11: пакетный запуск и проверка свидетельств

Статус: инструменты подготовки, не разрешение на платный запуск.

1. На одном зафиксированном SHA получить успешный полный и изолированный CI. Запустить существующий check-analyzer-standard-staging.sh на одноразовой БД; сохранить полный evidence.json, а не только итоговую строку. Не использовать отчет от другого SHA.
2. Без сети и моделей получить план: `node --experimental-transform-types scripts/analyzer-acceptance-batches.mjs`. Сначала полностью серверные сценарии, затем модельные; диалоги не дробятся. Реальные суммы заранее неизвестны.
3. Для каждого пакета подготовить подходящий изолированный синтетический аккаунт и подтвердить развернутый SHA. Выполнить существующий staging wrapper с его двумя selector-аргументами и `--preflight-only`; сохранить результат. Для заполненного стандартного набора требуется root-seal; без него не запускать.
4. Только после отдельного решения владельца о начале платных проверок, готового покрытия и независимого набора повторить wrapper без preflight-only, с `--acceptance-offline-evidence=/absolute/path/evidence.json`. Пароли подавать только через существующий защищенный stdin, не в аргументах, логах или документах. Один пакет — один отдельный лог. Не повышать серверный лимит, не обходить остановку на первой ошибке.
5. Без сети проверить каждый лог:

```bash
node --experimental-transform-types scripts/analyzer-live-evidence.mjs \
  batch.log RUNNER_SHA ACTIVE_SHA \
  docs/architecture/analyzer-v2/fixtures/FIXTURE.json \
  /absolute/path/evidence.json SCENARIO_ID_1,SCENARIO_ID_2
```

Отчет сверяет манифест, точный набор реплик, хэш офлайн-свидетельства, реальные маршруты, стоимость и токены каждого запроса, итоговую сверку, код выхода и postcheck развертывания. Успешный отчет доказывает согласованность предоставленного лога; не является криптографической подписью источника или доказательством независимого авторства. Для частично завершенных пакетов статус INCOMPLETE_OR_FAILED, отсутствующие реплики не считаются успехом. Не публиковать частные fixture и необработанные логи. Не считать публичные примеры независимыми.

До полного платного допуска остается проверка готовности (`scripts/analyzer-acceptance-readiness.mjs --report`), в том числе недостающие исполняемые эталоны, независимое авторство и реальный staging preflight. Никакого автоматического запуска платных моделей этот план не выполняет.

## Дополнительные сценарии

`goal-history-advice` требует отдельного заранее выделенного пустого staging-аккаунта и root-seal `goal_history`, созданного скриптом `provision-analyzer-standard-staging.py --dataset goal_history` после проверки активного SHA. История содержит три предыдущих полных месяца по московскому календарю. При смене месяца seal не допускается. Существующий набор `standard_ledger` не перезаписывается. Настройку выделенного strong-account и активного релиза проверяет оператор; скрипт не меняет ее автоматически.

Для приватных сгенерированных кандидатов: `node --experimental-transform-types scripts/analyzer-generated-holdout.mjs /absolute/private/new-directory` (новый каталог вне репозитория). Seed и fixture сохраняются с закрытыми правами. 200 сценариев в 20 семействах; не являются независимой экспертной выборкой и не закрывают ее обязательный минимум. До запуска требуется независимая проверка эталонов. Не передавать fixture модели, не коммитить. Отдельно проверять и учитывать как generated_holdout.

`credit-ledger-variants` requires an additional dedicated account and `provision-analyzer-standard-staging.py --dataset credit_ledger`. S-C deliberately has no ordinary bank purchases, one loan in cashflow mode and one in economic mode; no changes to other sealed datasets. The original isolated S-C regression also changes accounting settings to verify economic/cashflow modes, but the live fixture is read-only.

## Защита полного бесплатного прогона и допуска

Скрипт `check-analyzer-standard-staging.sh` формирует список HTTP-тестов из точного зарегистрированного корпуса и проверяет однозначность прямых регистраций в `analyzer-next-http.test.ts` до запуска временной PostgreSQL. Отсутствующая, лишняя, дублирующая или несовместимая с набором данных регистрация останавливает прогон. Проверяются все публичные read-only и isolated-proposal фикстуры. Это отдельный синтетический прогон, не живая проверка production или реального staging API.

Публичный live-пакет обязан совпасть с зарегистрированным SHA-256 исходной фикстуры и содержать только точные сценарии из неё; подмена произвольным файлом с `public_dev` отклоняется до отправки запросов. Проверка лога использует тот же запрет. Сводные числа офлайн-отчёта заново вычисляются по каждой строке перед допуском, включая число наблюдений, p50/p95, вызовы, токены и условные расходы. Это структурная проверка, не подпись независимого аудитора. Реальные тесты и подготовка внешнего независимого набора остаются отдельными этапами.

## Команда владельца для утверждённого пакета

Предварительный план даёт два selector-аргумента для каждого пакета. Для фактического запуска нужны развернутый проверенный SHA, изолированный аккаунт с подходящим seal, свидетельство полного офлайн-прогона на том же SHA и успешный preflight этого пакета. Пароль вводится скрыто и передаётся существующему runner через stdin.

```bash
(
  set +x
  set -euo pipefail
  umask 077
  read -r -p 'Абсолютный путь к checkout staging: ' repo
  read -r -p 'Проверенный SHA активного релиза: ' sha
  read -r -p 'Email синтетического аккаунта: ' account
  read -r -p 'Идентификатор встроенного корпуса из плана: ' fixture
  read -r -p 'Идентификаторы сценариев пакета через запятую: ' scenarios
  read -r -p 'Абсолютный путь к offline evidence.json: ' evidence
  read -r -p 'Абсолютный путь к новому журналу пакета: ' log
  set -o noclobber
  exec 3>"$log"
  set +o noclobber
  runner=$(git -C "$repo" show "$sha:scripts/check-analyzer-routing-staging.sh")
  read -rs -p 'Пароль: ' password
  printf '\n' >&2
  printf '%s\0%s\0' "$account" "$password" |
    bash -c "$runner" runner "$repo" "$sha" "$sha" "$account" canary \
      "--acceptance-fixture=builtin:$fixture" "--acceptance-scenarios=$scenarios" \
      "--acceptance-offline-evidence=$evidence" >&3
)
```

Команда выполняет один ограниченный пакет. Для preflight добавьте `--preflight-only` к аргументам runner и используйте отдельный путь журнала. После каждого пакета сверьте журнал с офлайн-свидетельством перед продолжением. Независимые защищённые fixture проходят отдельную проверку готовности и передаются абсолютным путём через `--acceptance-fixture`.
