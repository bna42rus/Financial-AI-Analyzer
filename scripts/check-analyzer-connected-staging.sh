#!/usr/bin/env bash
# Resume connected acceptance using the original run receipts.
set -euo pipefail
repo=${1:?checkout required}
sha=${2:?commit required}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
[[ $# = 2 || ( $# = 3 && ( "$3" = --retest-connected || "$3" = --complete-connected || "$3" = --repair-connected || "$3" = --finish-connected || "$3" = --check-reservation ) ) ]]
temporary=$(mktemp -d /tmp/cashneuro-connected-check-XXXXXXXX)
trap 'rm -rf -- "$temporary"' EXIT
git -C "$repo" archive "$sha" scripts | tar --no-same-owner -x -C "$temporary"
if [[ "${3:-}" = --complete-connected ]]; then
  sudo /usr/bin/python3 -B "$temporary/scripts/run-analyzer-next-pilot.py" --source "$repo" --sha "$sha" --suite connected --resume b90a896b41061f2ddf0526f9588a37107874c1d6 --live --complete-connected
  exit
fi
if [[ "${3:-}" = --check-reservation ]]; then
  status=0
  benchmark=$(sudo /usr/bin/python3 -B "$temporary/scripts/diagnose-analyzer-cost-staging.py" --benchmark-reservation) || status=$?
  if ((status == 0)); then
    bash "$temporary/scripts/enable-analyzer-next-staging.sh" "$repo" "$sha" --suite connected --resume b90a896b41061f2ddf0526f9588a37107874c1d6 --repair-connected --replay-only || status=$?
  fi
  printf '%s\n' "$benchmark"
  exit "$status"
fi
if [[ "${3:-}" = --finish-connected ]]; then
  bash "$temporary/scripts/enable-analyzer-next-staging.sh" "$repo" "$sha" --suite connected --resume b90a896b41061f2ddf0526f9588a37107874c1d6 --repair-connected --replay-only
  exit
fi
if [[ "${3:-}" = --retest-connected || "${3:-}" = --repair-connected ]]; then
  bash "$temporary/scripts/enable-analyzer-next-staging.sh" "$repo" "$sha" --suite connected --resume b90a896b41061f2ddf0526f9588a37107874c1d6 "$3"
  exit
fi
bash "$temporary/scripts/enable-analyzer-next-staging.sh" "$repo" "$sha" --resume 27dc6a314ea63bf3d7e17321400a5aba54b8fdac --refresh-changed-review --replay-only
echo 'CONNECTED: воспроизводим сохранённые ответы первого запуска. Новые вызовы модели отключены.'
sudo /usr/bin/python3 -B "$temporary/scripts/run-analyzer-next-pilot.py" --source "$repo" --sha "$sha" --suite connected --resume b90a896b41061f2ddf0526f9588a37107874c1d6 --repair-connected --replay-only
