#!/usr/bin/env bash
# A05–A13, bounded synthetic cases with a durable 5 RUB cumulative limit.
set -euo pipefail
umask 077
repo=$(realpath "${1:?checkout required}")
sha=${2:?commit required}
mode=${3:---replay-only}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
[[ $# -le 3 && ( "$mode" = --live || "$mode" = --replay-only ) ]]
test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
work=$(mktemp -d /tmp/cashneuro-catalogue-XXXXXXXX)
echo "Журнал прогона в $work/staging.log"
git -C "$repo" archive "$sha" scripts | tar --no-same-owner -x -C "$work"
if sudo /usr/bin/python3 -B "$work/scripts/update-staging-release.py" --inspect-next-release "$sha"; then
  echo 'Нужная сборка уже активна на Staging.'
else
  status=$?
  test "$status" = 3 || exit "$status"
  bash "$work/scripts/prepare-staging-release.sh" "$repo" "$sha" --preserve-active-ai --analyzer-next-all
fi
sudo /usr/bin/python3 -B "$work/scripts/run-analyzer-next-pilot.py" --source "$repo" --sha "$sha" --suite catalogue "$mode" | tee "$work/staging.log"
