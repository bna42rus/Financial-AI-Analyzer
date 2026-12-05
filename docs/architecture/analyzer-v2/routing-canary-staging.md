# Контрольное включение DeepSeek на Staging

После отдельной установки этого коммита на Staging используйте выделенный учётный аккаунт с синтетической пустой книгой. В режиме all-staging v2 явно указанный root-оператором email может использовать действующее клиентское право на Анализатор, не входя в исторический одиночный список месячного профиля. В остальных режимах сохраняется прежнее требование к списку. Переключатель не выдаёт клиентских прав и не отменяет проверку пустой книги. Требуются активный v2 API, текущий тарифный профиль и свободные места для тестовых чатов.

1. Для исходного набора `comparison` оставьте DeepSeek выключенным.
2. Для набора `canary` откройте отдельный drop-in командой `sudo systemctl edit --drop-in=98-analyzer-deepseek.conf cashneuro-staging-api@finance.service` и добавьте следующее, подставив email аккаунта строчными буквами.

   ```ini
   [Service]
   Environment=CASHNEURO_ANALYZER_DEEPSEEK=1
   Environment=CASHNEURO_ANALYZER_DEEPSEEK_EMAIL=synthetic@example.test
   ```

3. Выполните `sudo systemctl daemon-reload`, `sudo systemctl restart cashneuro-staging-api@finance.service` и `systemctl is-active cashneuro-staging-api@finance.service`. Перед включением модель сверяется с каталогом Cloud.ru по действующему защищённому ключу Staging. Если служба не запустилась, верните в отдельном drop-in значение `0` и повторите перезапуск. Записи с неизвестной доставкой проходят штатную сверку в биллинге.

Оба набора используют обычный API. Скрипт проверяет SHA релиза, cookie-сессию, пустую книгу, отсутствие активных фильтров, право на Анализатор, остаток бюджета и места для чатов. Пароль считывается с терминала без эха, затем передаётся по stdin. Запускать только после разрешения на живой расход.

```bash
(
  set +x
  set -euo pipefail
  repo="$HOME/cashneuro-staging-src"
  branch=fix/analyzer-staging-admission-20261204
  git -C "$repo" fetch --quiet origin "$branch"
  sha=$(git -C "$repo" rev-parse FETCH_HEAD)
  read -r -p 'Email синтетического аккаунта Staging: ' account
  read -r -s -p 'Пароль: ' password
  printf '\n' >&2
  suite=canary
  printf '%s\0%s\0' "$account" "$password" |
    CASHNEURO_SMOKE_STOP_RUB=10 bash <(git -C "$repo" show "$sha:scripts/check-analyzer-routing-staging.sh") \
      "$repo" "$sha" "$sha" "$account" "$suite"
)
```

Набор `comparison` сохраняет исходные десять сценариев. Исторический сценарий `route-gpt-ambiguous` теперь ожидает ноль модельных вызовов для «Сколько?» без контекста. В canary `canary-local-ambiguous` проверяет тот же локальный маршрут, а отдельный нефинансовый сценарий сохраняет проверку двух вызовов GPT-OSS. `canary` отдельно проверяет фазы, порядок моделей, запись тарифа, размер тел и итог. `SEMANTIC_ESCALATION NOT_OBSERVED` означает, что эскалация в этом прогоне не наблюдалась. Результат canary-semantic-opportunity показывает, был ли запрос выполнен одним GPT‑OSS или остался непроверенным. Аварийные случаи доставки и отказ резерва проверяются локально в PostgreSQL.

Порог запуска проверяется между запросами. Текущий вызов покрывается действующими серверными лимитами и своим резервом. Для отключения установите `CASHNEURO_ANALYZER_DEEPSEEK=0` в отдельном drop-in, затем выполните `daemon-reload` и перезапуск только Finance API Staging.
