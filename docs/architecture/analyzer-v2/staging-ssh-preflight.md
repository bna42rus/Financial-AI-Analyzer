# Бесплатный preflight анализатора по SSH

Установку выполняет администратор Timeweb из своей сессии. После установки учётная запись `codex-staging` принимает ровно `preflight`. Ответ `ANALYZER_PREFLIGHT_OK` отличает полную проверку от прежнего ответа `PREFLIGHT_OK`, который подтверждает лишь доступность staging и API.

## Однократная установка

Нужны существующий зарегистрированный публичный ключ SSH и отдельный синтетический аккаунт приложения с действующим seal `standard_ledger`, `goal_history` или `credit_ledger`. Для подготовки книги используйте штатное администраторское провижининговое действие на staging. Оно принимает email проверяемой учётной записи, а seal хранится для её идентификатора. Общий Strong-переключатель не меняется при регистрации. Укажите число требуемых свободных чатов. Для одного пакета берите максимум одновременно нужных чатов. Секрет приложения запрашивается скрыто.

Выполните из checkout проекта на Timeweb. Укажите полный SHA проверенного коммита с файлами этой инструкции. Снимок для установки читается из указанного коммита. Каталог для временной распаковки доступен только оператору, а каталог запуска принадлежит root.

```bash
(
  set -euo pipefail
  umask 077
  read -r -p 'SHA проверенного установочного коммита: ' bundle_sha
  [[ $bundle_sha =~ ^[0-9a-f]{40}$ ]]
  git fetch origin refs/heads/feature/analyzer-r11-independent-composition-20261205
  test "$(git --no-replace-objects rev-parse "$bundle_sha^{commit}")" = "$bundle_sha"
  git --no-replace-objects merge-base --is-ancestor "$bundle_sha" FETCH_HEAD
  bundle=$(mktemp -d)
  trap 'rm -rf -- "$bundle"' EXIT
  git --no-replace-objects archive "$bundle_sha" packages scripts | tar -xf - -C "$bundle"
  test -z "$(find "$bundle" -type l -print -quit)"
  target=/usr/local/lib/cashneuro-ssh-preflight-v2
  if ! sudo test -e "$target"; then
    incoming=$(sudo mktemp -d /usr/local/lib/.cashneuro-preflight-v2.XXXXXXXX)
    chmod -R u=rwX,go=rX "$bundle/packages" "$bundle/scripts"
    sudo cp -a --no-preserve=ownership "$bundle/packages" "$bundle/scripts" "$incoming/"
    sudo chmod 0755 "$incoming"
    sudo mv -T --no-clobber "$incoming" "$target"
  fi
  sudo diff -qr "$bundle/packages" "$target/packages"
  sudo diff -qr "$bundle/scripts" "$target/scripts"
  sudo /usr/bin/python3 -I "$target/scripts/staging-ssh-preflight/install.py"
)
```

Установщик сверяет эффективные настройки `sshd` для `codex-staging`, ключи с `restrict,from="100.64.0.0/10"` и действующий `ForceCommand /usr/local/sbin/cashneuro-codex-preflight`. Он проверяет учётную запись в локальном preflight, затем запускает службу и проверяет новый обработчик от имени `codex-staging`. Только после успешной проверки он атомарно заменяет содержимое файла, на который указывает `ForceCommand`. Конфигурация `sshd` и `authorized_keys` сохраняются. Повторите тот же блок после прерывания. Идентичный установочный снимок и проверенная конфигурация аккаунта переиспользуются.

Ожидаемая строка установки — `PREFLIGHT_SSH_INSTALLED`. Пароли, cookie и закрытые ключи в вывод не включайте.

## Проверки и границы

- Фактический SHA берётся из рабочего каталога Finance API в systemd. Штатный инспектор проверяет окружение и БД staging, API, каталог фронтенда Caddy и сборочный манифест. Сверка выполняется до и после. Сравните выведенный `ACTIVE_SHA` с точным SHA, который должен быть на сервере.
- Проверяются готовность обеих моделей, аутентифицированная сессия выделенного аккаунта, seal, ревизия книги, базовая категория, фильтры, места чатов, открытые резервы и ёмкость на верхнюю границу одного маршрута с восстановлением. Код использует общие проверки существующего preflight и фиксированные маршруты чтения. Тестовые чаты и модельные задачи не создаются.
- SSH принимает только точную строку `preflight`. Команда не получает аргументы, пути, URL, сценарии и учётные данные от SSH-клиента. Запрос к локальному сокету не содержит командного текста. Сокет доступен группе выделенной SSH-учётной записи, принимает один запрос одновременно и закрывает долгий запуск по тайм-ауту.
- Установочный снимок и systemd-конфигурация принадлежат root. Чтение активного релиза и бюджетной диагностики выполняют фиксированные команды из этого снимка. Бюджетная диагностика выполняет запрос только для чтения в `finance_staging`. HTTP-проверки работают от отдельного системного пользователя без дополнительных групп, с доступом к фиксированному адресу Finance API на loopback. Список HTTP-методов и путей закрыт. Среди них отсутствуют отправка задачи, подтверждение изменения и вызов провайдера.
- Секрет синтетического аккаунта хранится в серверном файле root `0600` и попадает только в stdin дочернему процессу. Ответы приложения, секреты, операции, чаты и заголовки не печатаются. Установка не добавляет `sudo` для `codex-staging`. Закреплённый ключ сохраняет `restrict` с запретом PTY, пользовательского RC и перенаправления.

Выполните с прежними закреплённым ключом хоста и `StrictHostKeyChecking=yes`: точный `preflight` должен вернуть `ACTIVE_SHA`, `ANALYZER_PREFLIGHT_OK` и `PREFLIGHT_OK`. Отдельно проверьте `bash` и `preflight --live` на `ACCESS_DENIED`, затем подтвердите отказ PTY и TCP-проброса в обе стороны. Полноценный платный прогон по-прежнему отдельная процедура.

Для отката из административной сессии выполните:

```bash
sudo /usr/bin/python3 -I /usr/local/lib/cashneuro-ssh-preflight-v2/scripts/staging-ssh-preflight/install.py --rollback
```

Команда восстанавливает прежний обработчик из резервной копии и отключает сокет. Если обработчик был изменён другим оператором, команда останавливается. Повторный откат допустим.

## SSH-ключ в новых задачах

При переподключении той же облачной машины используйте существующий закрытый файл в каталоге вне репозитория с правами `0700` на каталог и `0600` на ключ. Для новой машины организуйте личную доставку SSH-идентичности из доверенного хранилища в отдельный файл с правами `0600` или через доверенный SSH-агент. Это требует поддержки исходящей SSH-идентичности или личного секретного файла. HTTPS-подстановка секретов прокси выполняет другую задачу. Храните настройки подключения и проверенный публичный ключ сервера отдельно от закрытого ключа. Общий публикуемый снимок, GitHub и чат используйте только для несекретных данных. При утрате ключа замените соответствующий публичный ключ на сервере.


С рабочего checkout запустите клиент, передав уже подготовленные файлы вне репозитория:

```bash
python3 -I scripts/check-staging-ssh-preflight.py \
  --host "$STAGING_TAILNET_IP" --key "$STAGING_SSH_KEY_FILE" \
  --known-hosts "$STAGING_KNOWN_HOSTS_FILE" --expected-sha "$STAGING_EXPECTED_SHA" --audit
```

Клиент использует только HTTP CONNECT через `proxy:8088` и закреплённый ключ сервера. Для обычной проверки аккаунта и SHA опустите `--audit`. На управляемой облачной машине TCP-прокси должен быть доступен выбранному исполнителю.

## Расширение для проверки релиза и наборов данных

Установите расширение один раз из административной сессии Timeweb. Используйте полный SHA проверенного установочного коммита с успешным CI. Перед установкой сверяйте именно активный SHA staging, который может отличаться от SHA установщика. Команда повторяема для того же снимка. Установка расширения не требует нового SSH-ключа, изменения sshd или повторной настройки существующего аккаунта.

```bash
(
  set -euo pipefail
  umask 077
  read -r -p 'SHA проверенного установочного коммита: ' bundle_sha
  read -r -p 'Текущий проверенный SHA staging: ' active_sha
  [[ $bundle_sha =~ ^[0-9a-f]{40}$ && $active_sha =~ ^[0-9a-f]{40}$ ]]
  git fetch origin refs/heads/feature/analyzer-r11-independent-composition-20261205
  test "$(git --no-replace-objects rev-parse "$bundle_sha^{commit}")" = "$bundle_sha"
  git --no-replace-objects merge-base --is-ancestor "$bundle_sha" FETCH_HEAD
  bundle=$(mktemp -d)
  incoming=
  cleanup() {
    rm -rf -- "$bundle"
    if [[ -n "$incoming" ]]; then sudo rm -rf -- "$incoming"; fi
  }
  trap cleanup EXIT
  git --no-replace-objects archive "$bundle_sha" packages scripts | tar --no-same-owner -xf - -C "$bundle"
  test -z "$(find "$bundle" ! -type d ! -type f -print -quit)"
  target=/usr/local/lib/cashneuro-ssh-status-v1
  if ! sudo test -e "$target"; then
    incoming=$(sudo mktemp -d /usr/local/lib/.cashneuro-ssh-status-v1.XXXXXXXX)
    chmod -R u=rwX,go=rX "$bundle/packages" "$bundle/scripts"
    sudo cp -a --no-preserve=ownership "$bundle/packages" "$bundle/scripts" "$incoming/"
    sudo chmod 0755 "$incoming"
    sudo mv -T --no-clobber "$incoming" "$target"
  fi
  sudo test ! -L "$target"
  sudo diff --no-dereference -qr "$bundle/packages" "$target/packages"
  sudo diff --no-dereference -qr "$bundle/scripts" "$target/scripts"
  sudo /usr/bin/python3 -I "$target/scripts/staging-ssh-preflight/install-status.py" "$active_sha"
)
```

Установщик проверяет прежние ограничения SSH, новый статус и прежний расширенный preflight через временный launcher от имени `codex-staging`. Только после успешной проверки он атомарно переключает установленный ForceCommand. При сбое до переключения остаётся доступен v2. Для отката расширения выполните:

```bash
sudo /usr/bin/python3 -I /usr/local/lib/cashneuro-ssh-status-v1/scripts/staging-ssh-preflight/install-status.py --rollback
```

Разрешённые команды расширения: `status`, `readiness standard_ledger`, `readiness goal_history`, `readiness credit_ledger`, `readiness empty_workspace`. Команда `preflight` сохраняет прежний протокол v2. Статус сверяет health, realm staging, активный backend, frontend и манифест. Проверка каждого набора дополнительно подтверждает выделенный аккаунт, состояние книги, фильтры, места чатов, резервы и готовность моделей. Для `empty_workspace` проверяются синтетический режим, нулевой размер книги и отсутствие seal другого набора.

Если конкретный подготовленный аккаунт ещё не зарегистрирован, администратор может добавить его один раз:

```bash
sudo /usr/bin/python3 -I /usr/local/lib/cashneuro-ssh-status-v1/scripts/staging-ssh-preflight/install-status.py --add-account goal_history
```

Для `credit_ledger` и `empty_workspace` используется тот же режим с соответствующим именем. Параметр выбирает только фиксированный слот. Секрет вводится скрыто, проверяется до записи, сохраняется с правами `0600`. Существующий `account.json` применяется как запасная конфигурация только для его собственного набора. Seal для заполненных книг создаётся действующим provisioning из [runbook](live-batch-runbook.md).

### Проверка из новой задачи

Используйте ранее проверенный публичный ключ хоста из доверенного источника. Установите `CASHNEURO_KNOWN_HOSTS` в абсолютный путь к этому файлу, а `CASHNEURO_ACTIVE_SHA` в ожидаемый активный SHA. В новой задаче клиент получает закрытый ключ из личной переменной, сверяет отпечаток, использует временный файл `0600` вне checkout и удаляет файл при завершении.

```bash
check_staging() {
  python3 -I scripts/check-staging-ssh-preflight.py \
    --host 100.99.125.41 \
    --personal-key-fingerprint SHA256:lAUdL2uk+CSs1nE/rfXFLpXX9xsh8DQdr+hXXgm7ui0 \
    --known-hosts "$CASHNEURO_KNOWN_HOSTS" --expected-sha "$CASHNEURO_ACTIVE_SHA" "$@"
}
check_staging --audit
check_staging --status
for dataset in standard_ledger goal_history credit_ledger empty_workspace; do
  check_staging --dataset "$dataset"
done
```

Ответ `STAGING_STATUS_EXTENSION_NOT_INSTALLED` означает, что v2 отвечает, а расширение ещё не подключено. `PREFLIGHT_ACCOUNT_NOT_CONFIGURED` указывает на отсутствующую конфигурацию выбранного набора.

### Граница доверия

Параметры SSH совпадают с одной из точных команд. Второй локальный сокет принимает ограниченную строку, обслуживает один запрос одновременно и возвращает JSON с полями фиксированной формы. Изменяемая ветка GitHub сама по себе не даёт прав на изменение службы. Администратор вручную устанавливает проверенный снимок в каталог root. Дочерний HTTP-клиент работает от отдельного непривилегированного пользователя и обращается к закрытому списку локальных маршрутов. Сокеты и systemd-юниты назначены только staging. В ответах отсутствуют содержимое HTTP, пути секретов, адреса аккаунтов и финансовые данные.

Действующий `prepare-staging-release.sh` выполняет Python из кандидата с `sudo`. Сам `update-staging-release.py` также импортирует TypeScript кандидата в привилегированном процессе и исполняет скрипт из релиза. Допуск ветки, успешный CI и хэш архива не заменяют разделение полномочий. Для SSH-развёртывания нужен отдельный установленный доверенный переключатель, который получает проверенный артефакт из непривилегированной сборки, управляет фиксированным набором staging-служб и принимает только совместимый набор миграций по отдельно проверенному механизму. Платные пакеты, удалённое развёртывание и откат релиза через этот сокет не подключены.

## Управление совместимыми релизами и бесплатными испытаниями

Пакет операций устанавливается поверх работающих preflight и SSH status. Для установки нужен проверенный коммит рабочей ветки с двумя успешными R11 workflow и административная сессия Timeweb. Для загрузки релизов нужен fine-grained GitHub token с правами **Contents: read** и **Actions: read** только на этот репозиторий. Для бесплатных HTTP-испытаний на Timeweb нужны штатные исполняемые файлы PostgreSQL 18 в `/usr/lib/postgresql/18/bin`. Работа PostgreSQL внутри службы ограничена отдельным сетевым пространством имён. Действующий серверный PostgreSQL не используется.

```bash
(
  set +x
  set -euo pipefail
  umask 077
  read -r -p 'SHA проверенного пакета управления: ' bundle_sha
  read -r -p 'Текущий активный SHA staging: ' active_sha
  [[ $bundle_sha =~ ^[0-9a-f]{40}$ && $active_sha =~ ^[0-9a-f]{40}$ ]]
  git fetch origin refs/heads/feature/analyzer-r11-independent-composition-20261205
  test "$(git --no-replace-objects rev-parse "$bundle_sha^{commit}")" = "$bundle_sha"
  git --no-replace-objects merge-base --is-ancestor "$bundle_sha" FETCH_HEAD
  target=/usr/local/lib/cashneuro-staging-operations-v1
  work=$(mktemp -d)
  incoming=
  cleanup() {
    rm -rf -- "$work"
    if [[ -n "$incoming" ]]; then sudo rm -rf -- "$incoming"; fi
  }
  trap cleanup EXIT
  git --no-replace-objects archive "$bundle_sha" scripts packages apps/api/src .github/workflows |
    tar --no-same-owner -xf - -C "$work"
  test -z "$(find "$work" ! -type d ! -type f -print -quit)"
  chmod -R u=rwX,go=rX "$work"
  if ! sudo test -e "$target"; then
    incoming=$(sudo mktemp -d /usr/local/lib/.cashneuro-staging-operations-v1.XXXXXXXX)
    sudo cp -a --no-preserve=ownership "$work/." "$incoming/"
    sudo chmod 0755 "$incoming"
    sudo mv -T --no-clobber "$incoming" "$target"
  fi
  sudo test ! -L "$target"
  sudo diff --no-dereference -qr "$work" "$target"
  sudo /usr/bin/python3 -I "$target/scripts/staging-operations/install.py" \
    "$active_sha" --configure-github-token
)
```

Команда сохраняет GitHub token в root-файле `0600`. Уберите `--configure-github-token`, если нужны только готовность, источники и бесплатные испытания уже установленных релизов. Команда отката обработчика SSH сохраняет существующее расширение готовности:

```bash
sudo /usr/bin/python3 -I /usr/local/lib/cashneuro-staging-operations-v1/scripts/staging-operations/install.py --rollback
```

Добавьте `--operation 'release status'` к вызову Python-клиента из новой задачи. Для остальных действий передайте одну из точных команд.

| Команда | Результат |
|---|---|
| `release status` | Последняя транзакция переключения |
| `deploy SHA` | Верификация CI и артефакта, установка, перезапуск API и проверка. При сбое — откат |
| `rollback SHA` | Откат последнего запущенного переключения, относящегося к указанному SHA |
| `release job deploy-SHA` или `release job rollback-SHA` | Состояние фоновой операции по её идентификатору |
| `offline start SHA` | Фоновый публичный HTTP-набор для установленного SHA |
| `offline status SHA` | Состояние и итог бесплатного набора. Успешный запуск переиспользуется |
| `release sources` | Предпроверка официальных источников с маршрута Timeweb |
| `paid start RUN_ID` | Запуск только заранее утверждённого владельцем пакета |
| `paid status RUN_ID` | Состояние пакета и сводка доступных квитанций |
| `paid pause RUN_ID` | Остановка дальнейших отправок с сохранением квитанций |

Команды релиза и испытаний, принимающие ревизию, требуют полный SHA. После обрыва SSH состояние сохраняется в службе и журнале. При повторном запуске бесплатного набора для того же SHA и московской даты создаётся чистая БД и запускаются только незавершённые группы. Итоговое свидетельство заново сверяет весь комплект. Проверки подменённых путей, архивов и SSH-операций запускаются в CI. На новую схему выката распространяется требование совместимости: миграции, lockfile, инфраструктура и входы связанных служб должны совпадать с действующим релизом. Для этих изменений требуется отдельная проверенная процедура. Перед обслуживанием платных пакетных заданий проверяйте seal по версии развёрнутого приложения.

Подтверждение артефакта приходит из GitHub по привязанному SHA. Загрузчик сверяет ветку, успешный первый запуск обоих workflow, байты доверенных определений и упаковщика, хэш ZIP и его размер. Код кандидата распаковывается как данные. Существующий root-хук доставки учётных данных переключается на фиксированный проверенный файл. Служба Finance должна работать с `DynamicUser=yes` и `NoNewPrivileges=yes`. Перед изменением Caddy проверяется совпадение конфигурации за пределами подстановки одного staging-каталога. Контроллер не применяет SQL кандидата и не восстанавливает старую копию поверх записей БД. Ограничения SSH сохраняются.

### Три оставшихся синтетических набора

Запустите команду из домашнего каталога в административной сессии Timeweb. Она скачивает проверенный коммит в собственный временный репозиторий. Выполните bootstrap до первого нового развёртывания. Требуется активный Finance Staging `6fd082a62bfa70b32d5bafba9daee322e27fcef4`, установленный контроллер операций `eddd8411` и ранее установленный SSH status.

```bash
(
  set +x
  set -euo pipefail
  umask 077
  sha=7b7f39a2a3d6d42045fb0fbb5568a3713e505e38
  base=6fd082a62bfa70b32d5bafba9daee322e27fcef4
  if [[ $(systemctl show cashneuro-staging-api@finance.service -p WorkingDirectory --value) != "/srv/cashneuro/staging/backend-releases/$base/apps/api" ]]; then
    printf 'Для установки требуется активный Finance Staging %s\n' "$base" >&2
    exit 1
  fi
  target=/usr/local/lib/cashneuro-staging-account-bootstrap-v1
  work=$(mktemp -d)
  incoming=
  cleanup() {
    rm -rf -- "$work"
    if [[ -n $incoming ]]; then sudo rm -rf -- "$incoming"; fi
  }
  trap cleanup EXIT
  git init -q "$work/repo"
  git -C "$work/repo" fetch --no-tags https://github.com/bna42rus/Financial-AI-Analyzer.git \
    refs/heads/feature/analyzer-r11-independent-composition-20261205
  git --no-replace-objects -C "$work/repo" merge-base --is-ancestor "$sha" FETCH_HEAD
  for file in bootstrap.py prepare.sql register.cjs; do
    git --no-replace-objects -C "$work/repo" show "$sha:scripts/staging-account-bootstrap/$file" > "$work/$file"
  done
  if ! sudo test -e "$target"; then
    incoming=$(sudo mktemp -d /usr/local/lib/.cashneuro-staging-account-bootstrap-v1.XXXXXXXX)
    sudo install -o root -g root -m 0644 "$work/"{bootstrap.py,prepare.sql,register.cjs} "$incoming/"
    sudo chmod 0755 "$incoming"
    sudo mv -T --no-clobber "$incoming" "$target"
  fi
  sudo test ! -L "$target"
  for file in bootstrap.py prepare.sql register.cjs; do
    sudo cmp -- "$work/$file" "$target/$file"
  done
  sudo /usr/bin/python3 -I "$target/bootstrap.py"
)
```

Команда выпускает отдельные staging-учётные данные для `goal_history`, `credit_ledger` и `empty_workspace`. Штатная серверная регистрация хеширует пароли, активирует доступ `Test` на 30 дней и выделяет по 100 ₽ внутреннего клиентского лимита. Адреса находятся в зарезервированном домене `.invalid`. Административные одноразовые доказательства используются только для этих адресов. Защита очереди в БД staging отбрасывает уведомления только при точном совпадении получателя и идентификатора с синтетическим аккаунтом, выданным bootstrap. Это охватывает проверки readiness, которые входят с паролем. Настройки обычной регистрации, production, глобальные лимиты проекта и `standard_ledger` сохраняются.

Команда запускает штатный провижининг заполненных книг, проверяет пустую книгу и регистрирует каждый готовый аккаунт в действующем контроллере. Для каждого набора ожидается `"state": "ready"` и `"paidCalls": 0`. Учетные данные хранятся в файлах контроллера с правами `0600`. После прерывания выполните ту же команду. Root-журнал позволяет найти уже активированную учётную запись и продолжить с сохранёнными данными. После успешной проверки журнал сохраняет только отметку о завершении.

После истечения seal, смены московского месяца для `goal_history` или истечения доступа потребуется проверенная процедура обновления. При совместимом переключении релиза контроллер заново связывает действующие seal с runtime и сверяет исходные снимки. При откате контроллер восстанавливает прежние seal.
