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
part=${3:?part 1-4 or probe required}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
case "$part" in
  1|probe) blocks=(1 2) ;;
  2) blocks=(3 4) ;;
  3) blocks=(5 6 7) ;;
  4) blocks=(8 9) ;;
  *) exit 2 ;;
esac

log_dir=${4:-"$HOME"}
unit=cashneuro-analyzer-gaps
mode=()
suffix=
if [[ "$part" == 1 ]]; then
  mode=(--gap-recheck)
  suffix=-ledger
elif [[ "$part" == probe ]]; then
  mode=(--gap-recheck --gap-probe)
  suffix=-ledger-probe
fi
part_log="$log_dir/cashneuro-gaps-20261202$suffix-part-$part.log"

block_log() {
  printf '%s/cashneuro-gaps-20261202%s-%s.log\n' "$log_dir" "$suffix" "$1"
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
      --suite gaps --gap-batch "$block" --live "${mode[@]}" >>"$log" 2>&1 || status=$?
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
part_complete() {
  local block
  for block in "${blocks[@]}"; do block_complete "$block" || return 1; done
}

show_report() {
  local view=${1:-full} log block files=()
  for block in "${blocks[@]}"; do
    log=$(block_log "$block")
    if [[ -f "$log" ]]; then files+=("$log"); fi
  done
  /usr/bin/python3 - "$view" "${files[@]}" <<'REPORT_PY'
import json
import sys
from decimal import Decimal
from math import ceil
from pathlib import Path

totals = dict.fromkeys(("passed", "review", "failed", "blocked", "notRun"), 0)
amount = Decimal(0)
calls = input_tokens = output_tokens = 0
monthly = None
view, *filenames = sys.argv[1:]
duration = {name: [] for name in ("endToEnd", "understandMs", "reviewMs")}
for filename in filenames:
    results, reviews = {}, {}
    summary, metrics, stop = None, [], None
    with Path(filename).open() as journal:
        for line in journal:
            tag, _, payload = line.partition(" ")
            if tag in ("STOP:", "TRANSPORT_DIAGNOSTIC"):
                stop = line.strip()
            if tag not in ("GAP_RESULT", "GAP_REVIEW", "GAP_METRICS", "GAP_SUMMARY"):
                continue
            try:
                record = json.loads(payload)
            except ValueError:
                continue
            if tag == "GAP_RESULT" and not record.get("setup"):
                results[record["id"]] = record
            elif tag == "GAP_REVIEW":
                reviews[record["id"]] = record.get("answer", "")
            elif tag == "GAP_METRICS":
                metrics.append(record)
            elif tag == "GAP_SUMMARY":
                summary = record
    for result in results.values():
        if result.get("route") == "model" and isinstance(result.get("ms"), int):
            duration["endToEnd"].append(result["ms"])
        for phase in ("understandMs", "reviewMs"):
            if isinstance(result.get(phase), int):
                duration[phase].append(result[phase])
        if view == "summary":
            continue
        status, key = result["status"], result["id"]
        reason = result.get("code") or result.get("reason") or ""
        print(f'{status} {key} {reason} {result.get("ms", "—")} мс'.strip())
        if status == "REVIEW" and key in reviews:
            print("  " + " ".join(reviews[key].split())[:250])
        for item in result.get("mismatches", [])[:2]:
            print(f'  {item["path"]} ожидалось {item["expected"]}, получено {item["actual"]}')
    calls += sum(item.get("newCalls", 0) for item in metrics)
    input_tokens += sum(item.get("newInputTokens", 0) for item in metrics)
    output_tokens += sum(item.get("newOutputTokens", 0) for item in metrics)
    if summary:
        for key in totals:
            totals[key] += summary[key]
        amount += Decimal(summary["batchSpentOrHeldRub"])
        monthly = summary["monthlyAvailableRub"]
    if stop and (not summary or summary["notRun"]):
        print(stop)
if filenames:
    print(f'Итог по готовым журналам. PASS {totals["passed"]}, REVIEW {totals["review"]}, '
          f'FAIL {totals["failed"]}, BLOCKED {totals["blocked"]}, не запущено {totals["notRun"]}.')
    for label, phase in (("Запросы с ИИ целиком", "endToEnd"), ("Разбор модели", "understandMs"), ("Проверка модели", "reviewMs")):
        values = sorted(duration[phase])
        if values:
            print(f'{label} ({len(values)}) p50 {values[ceil(len(values)*.5)-1]} мс, p95 {values[ceil(len(values)*.95)-1]} мс')
    print(f'Новых вызовов {calls}, токены {input_tokens:,}/{output_tokens:,}, расход с резервом {amount:.2f} ₽')
    if monthly is not None:
        print(f'Доступно по месячному лимиту {Decimal(monthly):.2f} ₽')
sys.exit(any(totals[key] for key in ("review", "failed", "blocked", "notRun")))
REPORT_PY
}

finish() {
  local status=0
  show_report summary || status=$?
  if ! part_complete; then
    if [[ -f "$part_log" ]]; then tail -n 25 -- "$part_log"; fi
    return 1
  fi
  return "$status"
}

wait_for_worker() {
  local block logs=()
  for block in "${blocks[@]}"; do logs+=("$(block_log "$block")"); done
  /usr/bin/python3 -u - "$unit.service" "${logs[@]}" <<'PROGRESS_PY'
import json
import subprocess
import sys
import time
from pathlib import Path

unit, *journals = sys.argv[1:]
positions = dict.fromkeys(journals, 0)
seen = set()
last_update = time.monotonic()
while True:
    running = subprocess.run(["systemctl", "is-active", "--quiet", unit]).returncode == 0
    for filename in journals:
        try:
            journal = Path(filename).open("rb")
        except FileNotFoundError:
            continue
        with journal:
            journal.seek(positions[filename])
            while line := journal.readline():
                if not line.endswith(b"\n"):
                    break
                positions[filename] = journal.tell()
                tag, _, payload = line.partition(b" ")
                if tag == b"PRECHECK:":
                    print("Проверки перед запуском")
                    last_update = time.monotonic()
                if tag in (b"DIAGNOSTIC", b"REVIEW_DIAGNOSTIC"):
                    key, _, payload = payload.partition(b" ")
                    if key.decode() not in seen:
                        continue
                    if tag == b"DIAGNOSTIC":
                        code, _, payload = payload.partition(b" ")
                        if code != b"INTENT_PROTOTYPE_INVALID":
                            continue
                    try:
                        details = json.loads(payload)
                    except ValueError:
                        continue
                    if tag == b"REVIEW_DIAGNOSTIC" and details.get("uncoveredSourceConditions"):
                        print("  Не учтено " + " / ".join(details["uncoveredSourceConditions"])[:220])
                    elif tag == b"DIAGNOSTIC":
                        fields = ("versionMatches", "action", "bindingMode", "metric", "grouping", "comparison",
                                  "missingReadFields", "invalidPresentationOptionNames", "unknownParameterCount", "unknownOptionCount")
                        print("  План " + json.dumps({key: details[key] for key in fields if key in details}, ensure_ascii=False))
                    continue
                if tag != b"GAP_RESULT":
                    continue
                try:
                    record = json.loads(payload)
                except ValueError:
                    continue
                if record.get("setup"):
                    continue
                key = record["id"]
                seen.add(key)
                reason = record.get("code") or record.get("reason") or ""
                print(f'{len(seen)}. {record["status"]} {key} {record.get("ms", "—")} мс {reason}'.rstrip())
                for item in record.get("mismatches", [])[:2]:
                    print(f'  {item["path"]} ожидалось {item["expected"]}, получено {item["actual"]}')
                last_update = time.monotonic()
    if not running:
        break
    if time.monotonic() - last_update >= 15:
        print(f"Прогон продолжается. Получено результатов: {len(seen)}")
        last_update = time.monotonic()
    time.sleep(2)
PROGRESS_PY
}

if systemctl is-active --quiet "$unit.service"; then
  printf 'Дожидаемся текущего прогона. Журнал %s\n' "$part_log"
  wait_for_worker
  finish
  exit
fi
if part_complete; then
  show_report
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
wait_for_worker
finish
