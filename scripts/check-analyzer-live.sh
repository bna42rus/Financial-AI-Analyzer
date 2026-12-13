#!/usr/bin/env bash
set +x
set -euo pipefail
repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
# The active backend owns all reservations and spend. Do not create another cap.
trusted=/usr/local/lib/cashneuro-ssh-status-v1/scripts
server_limit=$(sudo /usr/bin/python3 -I "$trusted/diagnose-analyzer-cost-staging.py" --server-limit)
printf 'Using the existing %s RUB server cap.\n' "$server_limit"
smoke_email=${CASHNEURO_SMOKE_EMAIL:-}
smoke_password=${CASHNEURO_SMOKE_PASSWORD:-}
unset CASHNEURO_SMOKE_EMAIL CASHNEURO_SMOKE_PASSWORD
if [[ -z "$smoke_email" ]]; then read -r -p 'Email аккаунта CashNeuro: ' smoke_email; fi
if [[ -z "$smoke_password" ]]; then read -r -s -p 'Пароль аккаунта: ' smoke_password; printf '\n'; fi
suite=${CASHNEURO_SMOKE_SUITE:-extended}
extra=()
case "$suite" in focused) extra+=(--focused);; efficiency) extra+=(--efficiency);; extended) extra+=(--extended);; a14-a19|a20-a24|routing) extra+=("--$suite");; basic) ;; *) echo 'Unknown test suite'; exit 2;; esac
status=0
CASHNEURO_SMOKE_EMAIL="$smoke_email" CASHNEURO_SMOKE_PASSWORD="$smoke_password" node --experimental-transform-types "$repo/scripts/check-analyzer-live.ts" --live "--within-server-cap-rub=$server_limit" "${extra[@]}" || status=$?
if ((status)); then sudo /usr/bin/python3 -I "$trusted/diagnose-analyzer-account-staging.py" --email "$smoke_email" || true; fi
unset smoke_password smoke_email
exit "$status"
