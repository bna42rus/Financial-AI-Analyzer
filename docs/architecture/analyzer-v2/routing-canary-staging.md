# Приёмка маршрутов на Staging

Этот порядок предназначен для отдельного согласованного живого прогона после установки проверяемого коммита. Используется выделенный синтетический аккаунт с пустой финансовой книгой и уже выданным правом на Анализатор. Списания и проектные ограничения берутся из действующего профиля.

1. Проверьте здоровье Finance API и Control API. Для исходного набора `comparison` оставьте DeepSeek выключенным.
2. Для `canary` проверьте, что отдельный drop-in `98-analyzer-deepseek.conf` отсутствует или содержит исходное ожидаемое состояние. Не заменяйте чужие настройки. Только после этого выполните `sudo systemctl edit --drop-in=98-analyzer-deepseek.conf cashneuro-staging-api@finance.service` и добавьте следующее, подставив email аккаунта строчными буквами.

   ```ini
   [Service]
   Environment=CASHNEURO_ANALYZER_DEEPSEEK=1
   Environment=CASHNEURO_ANALYZER_DEEPSEEK_EMAIL=synthetic@example.test
   ```

3. Выполните `sudo systemctl daemon-reload` и `sudo systemctl restart cashneuro-staging-api@finance.service`. Дождитесь `status=ok`, `profile=finance`, `models.weak=ready`, `models.strong=ready` в ответе `http://127.0.0.1:3000/health`. Проверку ограничьте по времени.

   ```bash
   timeout 45 bash -c '
     until curl --fail --silent --max-time 2 http://127.0.0.1:3000/health |
       python3 -c "import json,sys; p=json.load(sys.stdin); assert p[\"status\"]==\"ok\" and p[\"profile\"]==\"finance\" and p[\"models\"]=={\"weak\":\"ready\",\"strong\":\"ready\"}" 2>/dev/null
     do sleep 2; done
   '
   ```

4. Запустите сначала `--preflight-only`. Он проверяет точный активный SHA, модельную готовность, учётную запись в сессии, право, пустую книгу, открытые резервы, действующий бюджет и места для чатов. Запросов к моделям и создания чатов на этом шаге нет.

```bash
(
  set +x
  set -euo pipefail
  repo="$HOME/cashneuro-staging-src"
  branch=feature/analyzer-v2-resilience-20261205
  git -C "$repo" fetch --quiet origin "$branch"
  read -r -p 'SHA утверждённого активного релиза: ' sha
  git -C "$repo" merge-base --is-ancestor "$sha" FETCH_HEAD
  runner=$(git -C "$repo" show "$sha:scripts/check-analyzer-routing-staging.sh")
  read -r -p 'Email синтетического аккаунта Staging: ' account
  read -r -s -p 'Пароль: ' password
  printf '\n' >&2
  printf '%s\0%s\0' "$account" "$password" |
    CASHNEURO_SMOKE_STOP_RUB=10 bash -c "$runner" runner "$repo" "$sha" "$sha" "$account" canary --group=strong --preflight-only
)
```

После отдельного разрешения на живой расход уберите `--preflight-only`. `comparison` воспроизводит исходные десять вопросов, `canary` сохраняет семь исторических сценариев. `--group=strong` выбирает сложные запросы и включает отдельный готовый отчёт. `--group=recovery` запускает дополнительные сценарии, `--cases=recovery-direct-report` выбирает конкретный. `--resume-results=/path/run.log` повторяет проваленные и невыполненные запросы с необходимыми предыдущими шагами в новых чатах. `NOT_OBSERVED` оставляет условную эскалацию непроверенной в живом прогоне. Порог `CASHNEURO_SMOKE_STOP_RUB` проверяется между запросами. Текущий запрос ограничен существующим резервом и серверными лимитами.

После прогона верните исходный drop-in. Если создавали его для прогона, допустимо отключить переключатель значением `CASHNEURO_ANALYZER_DEEPSEEK=0`. Повторите `daemon-reload` и перезапуск только Finance API, затем проверьте `models={weak:ready,strong:disabled}` и здоровье обоих сервисов. При неуспешном запуске не повторяйте включение до выяснения причины. Неизвестная доставка проходит штатную операторскую сверку, без повторного POST.

Миграция 0060 добавляет только проекцию диагностики, индекс и две политики чтения для владельца миграции. Схема квитанций и финансовые строки не меняются. Откат раздела с предыдущим API выполняется отдельной транзакцией владельца БД:

```sql
BEGIN;
DROP FUNCTION control.analyzer_diagnostics(integer,boolean);
DROP INDEX finance.analyzer_task_diagnostics_created;
DROP POLICY diagnostics_owner_read ON finance.assistant_run;
DROP POLICY diagnostics_owner_read ON finance.analyzer_task_request;
COMMIT;
```
