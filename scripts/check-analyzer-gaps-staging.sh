#!/usr/bin/env bash
# Launch one pinned batch. The private journal makes reconnects idempotent.
set -euo pipefail
repo=${1:?checkout required}
sha=${2:?commit required}
batch=${3:?batch 1-9 required}
[[ "$sha" =~ ^[0-9a-f]{40}$ && "$batch" =~ ^[1-9]$ ]]
test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
unit=cashneuro-analyzer-gaps
log="$HOME/cashneuro-gaps-20261202-$batch.log"

if systemctl is-active --quiet "$unit.service"; then
  printf 'Уже идёт партия. Журнал выбранной партии %s\n' "$log"
  if [[ -f "$log" ]]; then tail -n 10 -- "$log"; fi
  exit 0
fi
if [[ -f "$log" ]] && grep -q '^GAP_SUMMARY ' "$log"; then
  grep -E '^(GAP_RESULT |GAP_REVIEW |GAP_METRICS |GAP_SUMMARY |STOP:)' "$log"
  exit 0
fi

systemctl is-active --quiet cashneuro-staging-api@finance.service
sudo -v
umask 077
if [[ -e "$log" || -L "$log" ]]; then
  [[ -f "$log" && -O "$log" && ! -L "$log" ]]
else
  (set -o noclobber; : >"$log")
fi
chmod 600 -- "$log"
runner_dir=$(sudo -n mktemp -d /var/tmp/cashneuro-gap-pilot.XXXXXXXX)
started=false
trap 'if [[ "$started" == false ]]; then sudo -n rm -rf -- "$runner_dir"; fi' EXIT
git -C "$repo" show "$sha:scripts/run-analyzer-next-pilot.py" |
  sudo -n tee "$runner_dir/pilot.py" >/dev/null
sudo -n systemd-run --collect --service-type=exec --expand-environment=no --unit="$unit" \
  --property="StandardOutput=append:$log" --property=StandardError=inherit \
  /bin/bash -euo pipefail -c '
    runner_dir=$1
    trap '\''rm -rf -- "$runner_dir"'\'' EXIT
    /usr/bin/python3 -B "$runner_dir/pilot.py" --source "$2" --sha "$3" --suite gaps --gap-batch "$4" --live
  ' cashneuro-gaps "$runner_dir" "$repo" "$sha" "$batch"
started=true
printf 'Партия %s запущена. Журнал %s\n' "$batch" "$log"
tail -n 10 -- "$log"
