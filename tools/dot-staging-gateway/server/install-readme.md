# Однократная установка на Timeweb (административная сессия владельца)

Timeweb содержит staging и Production на одной машине. Нельзя менять
Production; перед установкой подтвердить существующие CashNeuro staging-сокеты. Не включайте Tailscale SSH командой
`tailscale set --ssh`: используем обычный SSH на существующем порту.
Установка не меняет sshd_config, authorized_keys Codex, сервисы, БД или релиз.

## Перед установкой

1. Убедиться, что пользователь `codex-staging` существует, не root и уже
   обслуживает фиксированные staging-сокеты:
   `/run/cashneuro-ssh-status.sock`,
   `/run/cashneuro-ssh-preflight.sock`,
   `/run/cashneuro-staging-operations.sock`. Проверить владельцев root,
   группу codex-staging, режим 0660 и systemd socket units. Если чего-либо нет,
   остановиться и сверить установленный контроллер, не запускать обновление.
2. Создать отдельную пару Ed25519 для Dot в доверенной административной
   среде (не передавать приватный ключ в чат, Git или журналы). В
   GitHub Environment `dot-staging-gateway` (только main) сохранить закрытый ключ как environment
   secret `DOT_STAGING_SSH_KEY`. Открытый ключ передать установщику файлом.
   В `DOT_STAGING_KNOWN_HOSTS` сохранить строку с 100.99.125.41 и
   типом/телом публичного ключа из `/etc/ssh/ssh_host_ed25519_key.pub`
   непосредственно из доверенной сессии сервера. Не доверять ssh-keyscan.
3. Выбрать неизменяемый проверенный комплект gateway.py и sudoers. Проверить
   локальные тесты и сравнить хеши комплекта. Установка стопорится при
   существующем пользователе/файлах, а не переиспользует неизвестные права.
4. До разрешения ключа проверить `sshd -T -C user=cashneuro-dot-staging,host=localhost,addr=100.64.0.10`.
   Нужны разрешённый publickey auth, обычный SSH, отсутствие чужого
   ForceCommand, внешнего AuthorizedKeysCommand и доверенного CA для
   аккаунта, отсутствие пользовательской SSH-среды; authorized_keys ищется
   в защищённом домашнем каталоге. Проверить AllowUsers/DenyUsers,
   AllowGroups/DenyGroups и PAM, при несовместимости ничего не менять без
   отдельной проверки. Кодекс должен сохранить свои действия и сетевое правило.

## Установка

Следующие шаги исполняются владельцем в существующей административной сессии,
после проверки именно этой версии файлов. Файлы gateway.py и
server/sudoers.cashneuro-dot-staging лежат в проверенном комплекте.
Не используйте общий root-доступ для Dot.

```bash
set -euo pipefail
if getent passwd cashneuro-dot-staging >/dev/null || getent group cashneuro-dot-staging >/dev/null; then
  echo "Имя уже занято, остановка" >&2; exit 1
fi
for path in /usr/local/sbin/cashneuro-dot-shell /usr/local/sbin/cashneuro-dot-agent /var/lib/cashneuro-dot-staging /etc/sudoers.d/cashneuro-dot-staging; do
  sudo test ! -e "$path" && sudo test ! -L "$path" || { echo "Путь уже существует, остановка" >&2; exit 1; }
done
getent passwd codex-staging >/dev/null
for path in /run/cashneuro-ssh-status.sock /run/cashneuro-ssh-preflight.sock /run/cashneuro-staging-operations.sock; do
  sudo test -S "$path"
done
sudo visudo -cf server/sudoers.cashneuro-dot-staging
sudo install -o root -g root -m 0755 gateway.py /usr/local/sbin/cashneuro-dot-shell
sudo install -o root -g root -m 0755 gateway.py /usr/local/sbin/cashneuro-dot-agent
sudo useradd --system --user-group --no-create-home \
  --home-dir /var/lib/cashneuro-dot-staging \
  --shell /usr/local/sbin/cashneuro-dot-shell cashneuro-dot-staging
sudo passwd -l cashneuro-dot-staging
sudo install -d -o root -g root -m 0755 /var/lib/cashneuro-dot-staging
sudo install -d -o root -g root -m 0755 /var/lib/cashneuro-dot-staging/.ssh
sudo visudo -cf server/sudoers.cashneuro-dot-staging
sudo install -o root -g root -m 0440 server/sudoers.cashneuro-dot-staging \
  /etc/sudoers.d/cashneuro-dot-staging
sudo visudo -c
sudo -l -U cashneuro-dot-staging
```

**До добавления ключа**: убедиться, что UID нового аккаунта не 0, пароль
заблокирован, только его собственная группа и ни одной из групп Codex,
sudo/docker и т. п.; sudo разрешает ОДИН helper, как codex-staging, без
аргументов; файлы и домашний каталог root-owned и не доступны на запись
аккаунту. Проверить точные effective SSH settings, как описано выше.
Убедиться, что не было ранее одноимённых файлов/аккаунта/широких sudo-прав.

Только после этих проверок добавить одну специально сгенерированную
публичную Ed25519-строку из файла DOT_PUBKEY. Точный префикс:
```
restrict,from="100.64.0.0/10",command="/usr/local/sbin/cashneuro-dot-ssh-gate" ssh-ed25519 <открытый-ключ>
```
Служебное имя forced command здесь намеренно строковое: его не запускает
shell, а распознаёт root-owned gateway. Файл authorized_keys — root:root,
0644; домашний каталог и .ssh — root:root, 0755. Никаких других ключей.
Не выдавать общий shell, root, пароли, agent forwarding, доступ к
production и прямые права на сокеты. Вызов только через точный helper.

## Приёмка

Сначала из административной сессии сверить, что `sudo -l -U cashneuro-dot-staging`
не содержит других команд; проверить отрицательные вызовы shell и sudo,
не отправляя ни одной команды деплоя/оплаты. Далее с GitHub workflow
вручную только `status`, затем `preflight`, затем оговорённые readiness.
Проверить отрицательный запрос с запрещённой строкой и отсутствие открытого
терминала. Для ошибочного host key ожидается отказ. Сверить active SHA,
не считать queued или running успехом. Запуск deploy/rollback только после
согласованного точного SHA/готовности и штатного разрешения релиза;
оплата — только отдельный утверждённый run UUID, действующий permit и
лимит. Не создавать permit автоматически. Проверить сохранность доступа
Codex без запуска его мутирующих операций.

Для отключения: удалить **только** выделенный authorized_keys Dot (после
подтверждения владельцем), отозвать его Tailscale federated identity,
убрать его секреты из выделенного Environment и при необходимости убрать
только добавленный tag/grant из tailnet. Кодекс и текущий релиз не меняются.
