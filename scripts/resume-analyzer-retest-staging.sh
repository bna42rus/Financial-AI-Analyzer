#!/usr/bin/env bash
set -euo pipefail

repo=$1
sha=$2
request=$3
email=$4
mode=${5:-}
unit=cashneuro-analyzer-retest-41
log="$HOME/cashneuro-retest-41.$request.log"
prior=
if [[ "$mode" == --remaining ]]; then
  prior=$log
  [[ -f "$prior" ]] && grep -q '^RESULT: 29/41; tested 33, failures 4, not run 8;' "$prior" || {
    printf '%s\n' RETEST_RESULT_LOG_INVALID
    exit 1
  }
  unit=cashneuro-analyzer-retest-12
  log="$HOME/cashneuro-retest-12.$request.log"
elif [[ -n "$mode" ]]; then
  exit 2
fi

if systemctl is-active --quiet "$unit.service"; then
  printf 'Прогон уже работает. Журнал %s\n' "$log"
  tail -n 25 "$log"
  exit 0
fi
if [[ -f "$log" ]] && grep -q '^RESULT:' "$log"; then
  printf 'Прогон завершён. Журнал %s\n' "$log"
  grep -E '^(RECONCILIATION |RETEST_RESUME |RETEST_TARGETS |FAIL |SKIP |TRANSPORT_DIAGNOSTIC |RESULT:|RUN_COST:|LATENCY |ACCOUNTING:|[A-Z_]{3,80}$)' "$log"
  exit 0
fi

systemctl is-active --quiet cashneuro-staging-api@finance.service
sudo -v
umask 077
source_dir=
credential=
started=false
cleanup() {
  unset account_password
  if [[ -n "$credential" ]]; then rm -f -- "$credential"; fi
  if [[ "$started" == false && -n "$source_dir" ]]; then sudo -n rm -rf -- "$source_dir"; fi
}
trap cleanup EXIT
credential=$(mktemp /dev/shm/cashneuro-retest.XXXXXXXX)
read -r -s -p 'Пароль аккаунта CashNeuro: ' account_password </dev/tty
printf '\n'
[[ -n "$account_password" ]]
printf '%s\0%s\0' "$email" "$account_password" >"$credential"
unset account_password

source_dir=$(sudo -n mktemp -d /var/tmp/cashneuro-retest.XXXXXXXX)
git -C "$repo" archive "$sha" scripts packages |
  sudo -n tar -xf - -C "$source_dir" --no-same-owner --no-same-permissions
if [[ -n "$prior" ]]; then sudo -n install -m 0600 -- "$prior" "$source_dir/previous.log"; fi
touch -- "$log"
sudo -n systemd-run --collect --service-type=exec --expand-environment=no --unit="$unit" \
  --property="LoadCredential=account:$credential" \
  --property="StandardOutput=append:$log" --property=StandardError=inherit \
  /bin/bash -euo pipefail -c '
    src=$1
    request=$2
    email=$3
    trap '\''rm -rf -- "$src"'\'' EXIT
    export CASHNEURO_SMOKE_STOP_RUB=50
    if [[ -f "$src/previous.log" ]]; then
      export CASHNEURO_RETEST_RESULT_LOG="$src/previous.log"
    else
      receipt=$(/usr/bin/python3 -B "$src/scripts/reconcile-analyzer-retest-staging.py" \
        --operator-confirms-unbilled --request "$request" --email "$email")
      printf "RECONCILIATION %s\n" "$receipt"
      chat=$(/usr/bin/python3 -c "import json,sys,uuid; print(uuid.UUID(json.load(sys.stdin)[\"chatId\"]))" <<<"$receipt")
      export CASHNEURO_RETEST_REQUEST="$request" CASHNEURO_RETEST_CHAT="$chat"
    fi
    limit=$(/usr/bin/python3 -B "$src/scripts/diagnose-analyzer-cost-staging.py" --server-limit)
    /usr/bin/node --disable-warning=ExperimentalWarning --experimental-transform-types \
      "$src/scripts/check-analyzer-live.ts" --live "--within-server-cap-rub=$limit" --novel-retest --credentials-stdin \
      <"$CREDENTIALS_DIRECTORY/account"
  ' cashneuro-retest "$source_dir" "$request" "$email"
started=true
printf 'Прогон запущен. Журнал %s\n' "$log"
tail -n 20 "$log"
