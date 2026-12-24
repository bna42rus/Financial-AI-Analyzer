# CashNeuro Dot Gateway

Шлюз размещён в существующем публичном `bna42rus/Financial-AI-Analyzer` отдельным служебным каталогом. Код приложения, ветка анализатора и действующий доступ Codex не изменяются.
Один manual workflow → временная GitHub-hosted машина → Tailscale tag
`cashneuro-dot-ci` → существующий SSH на сервер → root-owned закрытый
gateway → три уже предусмотренных staging-сокета.

## Что поддержано

17 видов операции: status, preflight, четыре readiness, sources, release
status, deploy/rollback по SHA, статусы этих двух заданий, offline start/status
по SHA, paid start/status/pause по UUID. Деплой подчиняется существующей
серверной проверке approved release и CI; paid start требует отдельного
разрешения владельца и действующего серверного permit. Новых механизмов
оплаты или обхода текущих разрешений нет.
Нет произвольных команд, root, туннелей, доступа к Production, БД или
персональным данным. Отдельная учётная запись и отдельный SSH-ключ.
При несовпадении контракта, SHA, UUID, ключа хоста или ответа результат
не считается проверенным.

## Разовая настройка

- В существующем публичном репозитории создать GitHub Environment `dot-staging-gateway` только для ветки main (не для тегов или PR). Использовать environment secrets/variables, не общие секреты. Не выдавать long-lived runner credentials. Публичный workflow не выводит UUID платных задач, billing, подробности источников, ключи или исходный ответ сервера.
  Убедиться, что есть включённые минуты GitHub Actions; не включать
  расходы сверх тарифа. Workflow manual-only, один запуск максимум 5 мин,
  параллельность 1. Не запускать по расписанию.
- Tailscale: сохранить существующее правило codex без изменений и
  добавить `tag:cashneuro-dot-ci` с owner autogroup:admin и **только**
  grant src tag:cashneuro-dot-ci, dst tag:cashneuro-server, ip tcp:22.
  Не давать этот tag другим рабочим процессам, не разрешать 443,
  PostgreSQL, subnet/exit router; не включать Tailscale SSH.
- Trust credentials: federated identity для GitHub Actions OIDC,
  scope **auth_keys** только для tag:cashneuro-dot-ci, issuer
  https://token.actions.githubusercontent.com, точный subject для
  текущего репозитория и environment `dot-staging-gateway`. Для репозиториев с неизменяемым subject это
  `repo:OWNER@OWNER-ID/REPO@REPO-ID:environment:dot-staging-gateway`. Привязать числовой repository_id, workflow_ref, ref=refs/heads/main, event_name=workflow_dispatch. Не использовать wildcard или доверие к остальным workflow. Сверить правила claims
  в интерфейсе Tailscale. Значения client ID и audience указать в
  Actions variables TS_FEDERATED_CLIENT_ID, TS_FEDERATED_AUDIENCE.
  Не создаём долгоживущий Tailscale auth key.
- Выполнить [серверную установку](server/install-readme.md) в
  административной сессии владельца. Закрытый SSH-ключ и доверенный
  known_hosts в environment secrets; не в чате или файлах репозитория. Для платного задания после подтверждения владельца ввести UUID только в environment secret DOT_APPROVED_PAID_RUN_ID, никогда в workflow input. Публичные логи показывают только общие состояния. При переводе репозитория в Private нужно повторно проверить доступность Environments на выбранном тарифе и доверие OIDC.
- Проверить штатный workflow по status и preflight. По завершении
  Tailscale удаляет временный узел. Платные и деплой-задания не
  запускать во время первоначальной проверки.

Первая проверка в GitHub должна идти с main, без identifier для status.
Дальнейшие команды используют точный публичный SHA или действующий отдельный secret с approved UUID. Простой ответ queued
не доказывает результат фонового задания. paidCalls:0 отражает вызов
шлюза; для платного фонового job нужно читать подтверждённую billing-сводку.

## Проверки без реального доступа

```sh
python3 -m unittest discover -s tools/dot-staging-gateway/tests -v
```

Локальные тесты проверяют общий протокол, ограничения shell, маршруты
сокетов (mock), ошибки, формы квитанций и конфигурацию workflow. Они
не подтверждают серверную установку или GitHub/Tailscale/OIDC.
Никакие внешние вызовы, платные запросы и выкаты в проверке не выполняются.

Документация: [Tailscale GitHub Action](https://tailscale.com/docs/integrations/github/github-action),
[OIDC](https://docs.github.com/en/actions/reference/security/oidc),
[workflow_dispatch](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_dispatch).
