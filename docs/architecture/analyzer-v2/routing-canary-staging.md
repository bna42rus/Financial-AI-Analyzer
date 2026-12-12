# Приёмка маршрутов на Staging

Этот порядок предназначен для отдельного согласованного живого прогона после установки проверяемого коммита. Используется выделенный синтетический аккаунт с пустой финансовой книгой, без сохранённых счетов, контрагентов, бюджетов и правил, с уже выданным правом на Анализатор. Списания и проектные ограничения берутся из действующего профиля.

1. Проверьте здоровье Finance API. Режим `CASHNEURO_ANALYZER_NEXT_ALL=1` включает Анализатор для подтверждённых аккаунтов с действующим финансовым доступом на staging.
2. Strong включается одним серверным переключателем `CASHNEURO_ANALYZER_DEEPSEEK=1` для всего staging. При смене тестового аккаунта менять настройки и перезапускать API не требуется. Значение `0` выключает Strong, в том числе для отдельного сравнения с отключённой сильной моделью. Историческая переменная `CASHNEURO_ANALYZER_DEEPSEEK_EMAIL` больше не используется.
3. Для приёмочного запуска передайте email тестового аккаунта через `CASHNEURO_ROUTING_ACCOUNT` и совпадающую учётную запись в защищённом stdin. Используйте пустую тестовую книгу или соответствующий seal для подготовленных данных. Seal проверяет приёмочный инструмент. Обычная маршрутизация анализатора доступна с любыми разрешёнными данными самого аккаунта.
4. Запустите сначала `--preflight-only`. Он проверяет точный активный SHA, модельную готовность, учётную запись в сессии, право, пустую книгу, открытые резервы, возможность покрыть наибольший резерв одного выбранного запроса и места для чатов. Для группы `strong` достаточно готовности DeepSeek, остальные группы проверяют нужные им модели. Запросов к моделям и создания чатов на этом шаге нет.

```bash
(
  set +x
  set -euo pipefail
  repo="$HOME/cashneuro-staging-src"
  branch=feature/analyzer-r11-concurrency-20261205
  git -C "$repo" fetch --quiet origin "$branch"
  read -r -p 'SHA утверждённого активного релиза: ' sha
  git -C "$repo" merge-base --is-ancestor "$sha" FETCH_HEAD
  runner=$(git -C "$repo" show "$sha:scripts/check-analyzer-routing-staging.sh")
  read -r -p 'Email синтетического аккаунта Staging: ' account
  read -r -s -p 'Пароль: ' password
  printf '\n' >&2
  printf '%s\0%s\0' "$account" "$password" |
    CASHNEURO_SMOKE_STOP_RUB=20 bash -c "$runner" runner "$repo" "$sha" "$sha" "$account" canary --group=strong --preflight-only
)
```

После отдельного разрешения на живой расход уберите `--preflight-only`. Сначала выполните `canary --group=strong` для одного отчёта. Затем исходный набор `comparison` без селектора с отключённым DeepSeek. `canary` сохраняет семь исторических формулировок. `--cases=recovery-one-weak-report` проверяет один вызов GPT-OSS и условное восстановление при реальной ошибке разбора. `--group=recovery` запускает дополнительные сценарии, `--cases=recovery-direct-report` выбирает конкретный. `--resume-results=/path/run.log` повторяет проваленные и невыполненные запросы с необходимыми предыдущими шагами в новых чатах. `NOT_OBSERVED` оставляет условную эскалацию непроверенной в живом прогоне. Порог `CASHNEURO_SMOKE_STOP_RUB` проверяется между запросами. Текущий запрос ограничен существующим резервом и серверными лимитами.

Если меняли общий переключатель ради отдельного сравнения, после прогона верните его исходное значение. Если создавали его для прогона, допустимо отключить переключатель значением `CASHNEURO_ANALYZER_DEEPSEEK=0`. Повторите `daemon-reload` и перезапуск только Finance API, затем проверьте `models={weak:ready,strong:disabled}` и здоровье обоих сервисов. При неуспешном запуске не повторяйте включение до выяснения причины. Неизвестная доставка проходит штатную операторскую сверку, без повторного POST.

Миграция 0060 добавляет только проекцию диагностики, индекс и две политики чтения для владельца миграции. Схема квитанций и финансовые строки не меняются. Откат раздела с предыдущим API выполняется отдельной транзакцией владельца БД:

```sql
BEGIN;
DROP FUNCTION control.analyzer_diagnostics(integer,boolean);
DROP INDEX finance.analyzer_task_diagnostics_created;
DROP POLICY diagnostics_owner_read ON finance.assistant_run;
DROP POLICY diagnostics_owner_read ON finance.analyzer_task_request;
COMMIT;
```


### Миграции R11

Обновление выполняется отдельной одобренной операцией на Staging. Перед переключением остановить приём новых запросов Анализатора и заданий категоризации, дождаться завершения отправленных пакетов, сверить открытые резервы. Запускать Finance API и классификатор с одной версии. Миграция 0061 добавляет срок владения и маркер активного резерва. Миграция 0062 обновляет проекцию журнала и сохраняет формат предыдущего API.

При откате безопаснее вернуть предыдущий код и оставить добавленные поля. Старый код использует их значения по умолчанию. Открытые резервы сохраняются до оплаты или сверки. Для удаления 0062 владелец БД восстанавливает определение `control.analyzer_diagnostics` из 0060 через `CREATE OR REPLACE FUNCTION`, затем удаляет `control.analyzer_diagnostic_dispatch_version()`. Для физического отката 0061 после остановки всех работников и разрешения всех открытых резервов выполните транзакцию ниже. Для перехода к версии перед 0060 сначала убрать изменения 0062, затем выполнить откат 0060 выше.

```sql
BEGIN;
DROP FUNCTION commerce.analyzer_project_admission(text,timestamptz,timestamptz);
DROP INDEX commerce.ai_cost_project_dispatch;
DROP INDEX commerce.ai_cost_unsettled_dispatch;
DROP POLICY dispatch_projection_owner ON commerce.ai_cost_reservation;
DROP POLICY dispatch_projection_owner ON commerce.ai_project_budget;
DROP TRIGGER fixed_dispatch_until ON commerce.ai_cost_reservation;
DROP FUNCTION commerce.fixed_dispatch_until();
ALTER TABLE commerce.ai_cost_reservation DROP COLUMN dispatch_until;
ALTER TABLE finance.classification_dispatch DROP COLUMN execution_token, DROP COLUMN execution_until;
ALTER TABLE finance.analyzer_task_request DROP COLUMN execution_token, DROP COLUMN execution_until;
COMMIT;
```
