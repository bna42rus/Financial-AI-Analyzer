#!/usr/bin/env bash
# Synthetic data, ordinary analyzer engine and its existing Staging ledger.
set -euo pipefail
umask 077
repo=$(realpath "${1:?checkout required}")
sha=${2:?commit required}
mode=${3:---live}
background=false
repair=()
if [[ "$mode" == --repair-background ]]; then repair=(--stress-repair); mode=--background; fi
if [[ "$mode" == --background ]]; then background=true; mode=--live; fi
[[ $# -le 3 && "$sha" =~ ^[0-9a-f]{40}$ && ( "$mode" = --live || "$mode" = --replay-only ) ]]
[[ "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha" ]]
work=$(mktemp -d "$HOME/cashneuro-stress-XXXXXXXX")
source=$(mktemp -d /tmp/cashneuro-stress-src-XXXXXXXX)
trap 'rm -rf -- "$source"' EXIT
printf 'REPORT_DIR %s\n' "$work"
git -C "$repo" archive "$sha" scripts apps/api/src packages docs/architecture/analyzer-v2/coverage.json |
  tar --no-same-owner -xf - -C "$source"

node --disable-warning=ExperimentalWarning --experimental-transform-types "$source/scripts/analyzer-stress-report.mjs" --list "$work/questions.csv"
node --disable-warning=ExperimentalWarning --experimental-transform-types "$source/scripts/analyzer-stress-report.mjs" --offline "$work/offline.json" |
  tee "$work/offline.log"

if sudo /usr/bin/python3 -B "$source/scripts/update-staging-release.py" --inspect-next-release "$sha"; then
  printf 'Staging release is ready.\n'
else
  status=$?
  if [[ "$status" != 3 || "$mode" != --live ]]; then exit "$status"; fi
  bash "$source/scripts/prepare-staging-release.sh" "$repo" "$sha" --preserve-active-ai --analyzer-next-all 2>&1 |
    tee "$work/deployment.log"
fi

if "$background"; then
  unit="cashneuro-analyzer-stress-${sha:0:12}"
  release="/srv/cashneuro/staging/backend-releases/$sha"
  sudo systemd-run --unit="$unit" --collect /usr/bin/python3 -B "$release/scripts/run-analyzer-next-pilot.py" \
    --source "$repo" --sha "$sha" --suite stress --live "${repair[@]}"
  printf 'JOURNAL_UNIT %s.service\n' "$unit"
  exit
fi

set +e
sudo /usr/bin/python3 -B "$source/scripts/run-analyzer-next-pilot.py" --source "$repo" --sha "$sha" --suite stress "$mode" 2>&1 |
  tee "$work/paid.log"
statuses=("${PIPESTATUS[@]}")
set -e
node --disable-warning=ExperimentalWarning --experimental-transform-types "$source/scripts/analyzer-stress-report.mjs"   --summary "$work/summary.json" "$work/paid.log" | tee "$work/summary.log"
printf 'REPORT_DIR %s\n' "$work"
if ((statuses[1] != 0)); then exit "${statuses[1]}"; fi
exit "${statuses[0]}"
