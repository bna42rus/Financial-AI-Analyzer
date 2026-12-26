#!/usr/bin/env bash
# Called by finance-admin from any directory only after the pinned staging deployment.
set -Eeuo pipefail
umask 077
trap 'echo "Остановлено на строке $LINENO. Не запускайте пакет заново без сверки отчёта." >&2' ERR
sha=${1:?exact deployed SHA required}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
release="/srv/cashneuro/staging/backend-releases/$sha"
test "$(systemctl show cashneuro-staging-api@finance.service -p WorkingDirectory --value)" = "$release/apps/api"
timer=cashneuro-staging-daily-backup.timer; service=cashneuro-staging-daily-backup.service
systemctl is-enabled --quiet "$timer"; systemctl is-active --quiet "$timer"
[[ "$(systemctl show "$timer" -p Triggers --value)" == "$service" ]]
[[ "$(systemctl show "$service" -p ExecStart --value)" == *"argv[]=/usr/local/bin/cashneuro-ops backup staging --kind daily ;"* ]]
sudo /usr/bin/python3 -IB "$release/tools/staging-daily-backup/install.py" "$sha"
since=$(date -u +%s)
sudo systemctl start "$service"
test "$(systemctl show "$service" -p Result --value)" = success
sudo /usr/bin/python3 -IB "$release/tools/staging-daily-backup/verify.py" "$sha" "$since"
systemctl list-timers --all --no-pager "$timer"
old=58f41623e87959d4637d82c518e84c459b199499
runner="$release/scripts/staging-ledger-batch.py"
sudo /usr/bin/python3 -IB "$runner" --check-continuation --continue-campaign-from "$old" --max-rub 10
out="$HOME/cashneuro-347-${sha:0:8}-$(date -u +%Y%m%dT%H%M%SZ).jsonl"
echo "Отчёт: $out"
rc=0
sudo /usr/bin/python3 -IB "$runner" --run remaining-public-ledger-v1 --collect-all --retire-created-test-chats --continue-campaign-from "$old" --max-rub 10 --confirm-run remaining-public-ledger-v1 < /dev/tty | tee "$out" || rc=$?
echo "Код: $rc. Отчёт: $out"; exit "$rc"
