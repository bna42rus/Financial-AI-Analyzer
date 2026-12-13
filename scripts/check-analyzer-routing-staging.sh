#!/usr/bin/env bash
# Verify the ordinary authenticated HTTP route with the Staging model routes.
set +x
set -euo pipefail
umask 077
repo=$(realpath "${1:?checkout required}")
sha=${2:?commit required}
active_sha=${3:?active release commit required}
account=${4:?authorized test account required}
suite=${5:-comparison}
[[ $# -ge 4 && "$sha" =~ ^[a-f0-9]{40}$ && "$active_sha" =~ ^[a-f0-9]{40}$ ]]
case "$suite" in
  comparison) flag=--routing ;;
  canary) flag=--routing-canary ;;
  *) exit 2 ;;
esac
selector=()
if [[ $# -ge 5 ]]; then
  shift 5
  selector=("$@")
fi
journal_dir=
approved_batch=false
for arg in "${selector[@]}"; do
  case "$arg" in
    --acceptance-journal-dir=*)
      [[ -z "$journal_dir" && "${arg#*=}" = /* ]]
      journal_dir=${arg#*=}
      ;;
    --acceptance-authorization=*) approved_batch=true ;;
  esac
done
if [[ -n "$journal_dir" ]]; then
  [[ -d "$journal_dir" && ! -L "$journal_dir" && -O "$journal_dir" ]]
  [[ $(stat -c '%a' -- "$journal_dir") == 700 ]]
  exec {journal_lock}<"$journal_dir"
  flock -n "$journal_lock" || { echo 'ACCEPTANCE_BATCH_ALREADY_RUNNING' >&2; exit 1; }
fi
test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
test "$(git -C "$repo" rev-parse "$active_sha^{commit}")" = "$active_sha"
if ! git -C "$repo" diff --quiet "$active_sha" "$sha" -- . ':!scripts' ':!docs' ':!apps/api/test'; then
  echo 'ROUTING_RUNNER_RELEASE_MISMATCH' >&2
  exit 1
fi
work=$(mktemp -d /tmp/cashneuro-routing-XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
git -C "$repo" archive "$sha" scripts packages docs/architecture/analyzer-v2/fixtures | tar --no-same-owner -x -C "$work"
# Resolve only registered live-safe fixture IDs from the exact archive.
for i in "${!selector[@]}"; do
  case "${selector[$i]}" in
    --acceptance-fixture=builtin:*)
      resolved=$(/usr/bin/node --experimental-transform-types "$work/scripts/resolve-analyzer-live-fixture.mjs" "${selector[$i]#--acceptance-fixture=builtin:}")
      selector[$i]="--acceptance-fixture=$resolved" ;;
  esac
done
sudo -v
trusted=/usr/local/lib/cashneuro-ssh-status-v1/scripts
sudo /usr/bin/python3 -I "$trusted/update-staging-release.py" --inspect-next-release "$active_sha"
if "$approved_batch"; then
  budget_flag=--within-approved-batch
else
  server_limit=$(sudo /usr/bin/python3 -I "$trusted/diagnose-analyzer-cost-staging.py" --server-limit)
  budget_flag=--within-server-cap-rub=$server_limit
  printf 'Using the existing %s RUB server cap.\n' "$server_limit"
fi
# The preceding root inspection verifies backend, frontend and health in Staging.
# Explicit evidence is needed because git archive has no .git.
status=0
CASHNEURO_ACCEPTANCE_SOURCE_ROOT="$repo" CASHNEURO_ROUTING_ACCOUNT="$account" CASHNEURO_ACCEPTANCE_RUNNER_SHA="$sha" \
  CASHNEURO_ACCEPTANCE_ACTIVE_SHA="$active_sha" /usr/bin/node --experimental-transform-types \
  "$work/scripts/check-analyzer-live.ts" --live "$budget_flag" "$flag" --credentials-stdin "${selector[@]}" || status=$?
if ! sudo -n /usr/bin/python3 -I "$trusted/update-staging-release.py" --inspect-next-release "$active_sha"; then
  echo 'ACCEPTANCE_RELEASE_POSTCHECK_FAILED: do not accept this batch as version-verified' >&2
  exit 1
fi
printf 'ACCEPTANCE_RELEASE_POSTCHECK %s\n' "$active_sha"
printf 'ACCEPTANCE_RUNNER_EXIT %s\n' "$status"
exit "$status"
