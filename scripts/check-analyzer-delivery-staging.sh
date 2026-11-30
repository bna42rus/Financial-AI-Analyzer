#!/usr/bin/env bash
# Pinned Staging run with a 5 RUB cumulative synthetic budget.
set -euo pipefail
umask 077
repo=$(realpath "${1:?checkout required}")
sha=${2:?commit required}
mode=${3:---live}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
[[ $# -le 4 && ( "$mode" = --live || "$mode" = --replay-only ) ]]
resume=()
if (($# == 4)); then
  [[ "$4" =~ ^[a-f0-9]{40}$ ]]
  resume=(--resume "$4")
fi
test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
work=$(mktemp -d /tmp/cashneuro-delivery-XXXXXXXX)
echo "Журнал и отчёт в $work"
git -C "$repo" archive "$sha" scripts packages apps/api/src docs/architecture/analyzer-acceptance docs/architecture/analyzer-v2 docs/product/analyzer-capabilities-20261117.md |
  tar --no-same-owner -x -C "$work"
node --experimental-transform-types "$work/scripts/analyzer-full-pool.mjs" --check
node --experimental-transform-types --test "$work/scripts/test-analyzer-full-pool.mjs"
node --experimental-transform-types "$work/scripts/analyzer-local-corpus.mjs" "$work/local-scopes.json"
if sudo /usr/bin/python3 -B "$work/scripts/update-staging-release.py" --inspect-next-release "$sha"; then
  echo 'Нужная сборка уже активна на Staging.'
else
  status=$?
  test "$status" = 3 || exit "$status"
  bash "$work/scripts/prepare-staging-release.sh" "$repo" "$sha" --preserve-active-ai --analyzer-next-all
fi
set +e
sudo /usr/bin/python3 -B "$work/scripts/run-analyzer-next-pilot.py" --source "$repo" --sha "$sha" --suite delivery "$mode" "${resume[@]}" | tee "$work/staging.log"
statuses=("${PIPESTATUS[@]}")
set -e
node --experimental-transform-types "$work/scripts/analyzer-delivery-summary.mjs" "$work/staging.log" "$work/local-scopes.json" "$work/report.json"
echo "Отчёт по задачам и сценариям $work/report.json"
if ((statuses[1] != 0)); then exit "${statuses[1]}"; fi
exit "${statuses[0]}"
