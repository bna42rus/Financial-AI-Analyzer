#!/usr/bin/env bash
# One pinned Staging update, free accepted regression, then the new 24-turn wave.
set -euo pipefail
repo=${1:?checkout required}
sha=${2:?commit required}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
[[ $# = 2 ]]
temporary=$(mktemp -d /tmp/cashneuro-connected-check-XXXXXXXX)
trap 'rm -rf -- "$temporary"' EXIT
git -C "$repo" archive "$sha" scripts | tar --no-same-owner -x -C "$temporary"
bash "$temporary/scripts/enable-analyzer-next-staging.sh" "$repo" "$sha" --resume 27dc6a314ea63bf3d7e17321400a5aba54b8fdac --refresh-changed-review --replay-only
echo 'CONNECTED: 24 новых сценария, обычный движок и review, независимые числовые ожидания. Максимум 5 ₽; пополнения и изменения финансовых данных нет.'
sudo /usr/bin/python3 -B "$temporary/scripts/run-analyzer-next-pilot.py" --source "$repo" --sha "$sha" --suite connected --live
