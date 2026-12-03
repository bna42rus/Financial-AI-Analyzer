#!/usr/bin/env bash
# Four operator runs reuse the original block journals and reservations.
set -euo pipefail

if [[ ${1:-} == --worker ]]; then
  shift
  worker=true
else
  worker=false
fi

repo=${1:?checkout required}
sha=${2:?commit required}
part=${3:?part 1-4 required}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
case "$part" in
  1) blocks=(1 2) ;;
  2) blocks=(3 4) ;;
  3) blocks=(5 6 7) ;;
  4) blocks=(8 9) ;;
  *) exit 2 ;;
esac

log_dir=${4:-"$HOME"}
unit=cashneuro-analyzer-gaps
part_log="$log_dir/cashneuro-gaps-20261202-part-$part.log"

block_log() {
  printf '%s/cashneuro-gaps-20261202-%s.log\n' "$log_dir" "$1"
}

block_complete() {
  local log
  log=$(block_log "$1")
  [[ -f "$log" ]] || return 1
  /usr/bin/python3 - "$log" "$1" <<'PY'
import json
import sys
from decimal import Decimal
from pathlib import Path

summary = None
with Path(sys.argv[1]).open() as journal:
    for line in journal:
        if line.startswith("GAP_SUMMARY "):
            summary = line.removeprefix("GAP_SUMMARY ")
if summary is None:
    sys.exit(1)
try:
    result = json.loads(summary)
    complete = (result["batch"] == int(sys.argv[2]) and result["notRun"] == 0
                and result["tested"] + result["blocked"] == result["total"]
                and Decimal(result["monthlyHeldRub"]) == 0)
except (KeyError, ValueError, TypeError, ArithmeticError):
    complete = False
sys.exit(not complete)
PY
}

if "$worker"; then
  runner_dir=${5:?runner directory required}
  trap 'rm -rf -- "$runner_dir"' EXIT
  for block in "${blocks[@]}"; do
    if block_complete "$block"; then
      printf 'Блок %s уже завершён. Используем его отчёт.\n' "$block"
      continue
    fi
    log=$(block_log "$block")
    printf 'Партия %s, блок %s. Журнал %s\n' "$part" "$block" "$log"
    status=0
    /usr/bin/python3 -B "$runner_dir/pilot.py" --source "$repo" --sha "$sha" \
      --suite gaps --gap-batch "$block" --live >>"$log" 2>&1 || status=$?
    if ! block_complete "$block"; then
      printf 'Партия остановлена на блоке %s.\n' "$block"
      tail -n 25 -- "$log"
      exit "$((status == 0 ? 1 : status))"
    fi
  done
  printf 'Партия %s завершена.\n' "$part"
  exit 0
fi

test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
if systemctl is-active --quiet "$unit.service"; then
  printf 'Уже идёт прогон. Журнал выбранной партии %s\n' "$part_log"
  if [[ -f "$part_log" ]]; then tail -n 12 -- "$part_log"; fi
  exit 0
fi

complete=true
for block in "${blocks[@]}"; do
  if ! block_complete "$block"; then complete=false; fi
done
if "$complete"; then
  for block in "${blocks[@]}"; do
    grep -E '^(GAP_RESULT |GAP_REVIEW |GAP_METRICS |GAP_SUMMARY |STOP:)' "$(block_log "$block")"
  done
  exit 0
fi

systemctl is-active --quiet cashneuro-staging-api@finance.service
sudo -v
umask 077
logs=("$part_log")
for block in "${blocks[@]}"; do logs+=("$(block_log "$block")"); done
for log in "${logs[@]}"; do
  if [[ -e "$log" || -L "$log" ]]; then
    [[ -f "$log" && -O "$log" && ! -L "$log" ]]
  else
    (set -o noclobber; : >"$log")
  fi
  chmod 600 -- "$log"
done

runner_dir=$(sudo -n mktemp -d /var/tmp/cashneuro-gap-pilot.XXXXXXXX)
started=false
trap 'if [[ "$started" == false ]]; then sudo -n rm -rf -- "$runner_dir"; fi' EXIT
git -C "$repo" show "$sha:scripts/run-analyzer-next-pilot.py" |
  sudo -n tee "$runner_dir/pilot.py" >/dev/null
git -C "$repo" show "$sha:scripts/check-analyzer-gaps-staging.sh" |
  sudo -n tee "$runner_dir/runner.sh" >/dev/null
sudo -n systemd-run --collect --service-type=exec --expand-environment=no --unit="$unit" \
  --property="StandardOutput=append:$part_log" --property=StandardError=inherit \
  /bin/bash "$runner_dir/runner.sh" --worker "$repo" "$sha" "$part" "$log_dir" "$runner_dir"
started=true
printf 'Партия %s запущена. Журнал %s\n' "$part" "$part_log"
tail -n 10 -- "$part_log"
