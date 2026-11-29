#!/usr/bin/env bash
# Replay saved replies, or explicitly retest the four original interpretation failures.
set -euo pipefail
repo=${1:?checkout required}
sha=${2:?commit required}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
[[ $# = 2 || ( $# = 3 && "$3" = --retest-connected ) ]]
temporary=$(mktemp -d /tmp/cashneuro-connected-check-XXXXXXXX)
trap 'rm -rf -- "$temporary"' EXIT
git -C "$repo" archive "$sha" scripts | tar --no-same-owner -x -C "$temporary"
if [[ $# = 3 ]]; then
  bash "$temporary/scripts/enable-analyzer-next-staging.sh" "$repo" "$sha" --suite connected --resume b90a896b41061f2ddf0526f9588a37107874c1d6 --retest-connected
  exit
fi
bash "$temporary/scripts/enable-analyzer-next-staging.sh" "$repo" "$sha" --resume 27dc6a314ea63bf3d7e17321400a5aba54b8fdac --refresh-changed-review --replay-only
echo 'CONNECTED: воспроизводим сохранённые ответы первого запуска. Новые вызовы модели отключены.'
sudo /usr/bin/python3 -B "$temporary/scripts/run-analyzer-next-pilot.py" --source "$repo" --sha "$sha" --suite connected --resume b90a896b41061f2ddf0526f9588a37107874c1d6 --replay-only
