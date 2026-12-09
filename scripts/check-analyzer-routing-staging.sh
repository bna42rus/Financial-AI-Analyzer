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
test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
test "$(git -C "$repo" rev-parse "$active_sha^{commit}")" = "$active_sha"
if ! git -C "$repo" diff --quiet "$active_sha" "$sha" -- . ':!scripts' ':!docs' ':!apps/api/test'; then
  echo 'ROUTING_RUNNER_RELEASE_MISMATCH' >&2
  exit 1
fi
work=$(mktemp -d /tmp/cashneuro-routing-XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
git -C "$repo" archive "$sha" scripts packages docs/architecture/analyzer-v2/fixtures | tar --no-same-owner -x -C "$work"
# Built-in fixtures come from the same immutable commit, not a dirty checkout.
for i in "${!selector[@]}"; do
  case "${selector[$i]}" in
    --acceptance-fixture=builtin:empty-calculators-and-routes)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/empty-calculators-and-routes.json" ;;
    --acceptance-fixture=builtin:standard-ledger-functional-variants)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/standard-ledger-functional-variants.json" ;;
    --acceptance-fixture=builtin:standard-ledger-calendar)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/standard-ledger-calendar.json" ;;
    --acceptance-fixture=builtin:credit-ledger-variants)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/credit-ledger-variants.json" ;;
    --acceptance-fixture=builtin:standard-ledger-followups)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/standard-ledger-followups.json" ;;
    --acceptance-fixture=builtin:standard-ledger-variants)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/standard-ledger-variants.json" ;;
    --acceptance-fixture=builtin:goal-history-advice)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/goal-history-advice.json" ;;
    --acceptance-fixture=builtin:empty-financial-variants)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/empty-financial-variants.json" ;;
    --acceptance-fixture=builtin:empty-goal-advice)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/empty-goal-advice.json" ;;
    --acceptance-fixture=builtin:empty-advanced-dialogues)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json" ;;
    --acceptance-fixture=builtin:standard-ledger-model-routes)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/standard-ledger-model-routes.json" ;;
    --acceptance-fixture=builtin:empty-context-and-explanations)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/empty-context-and-explanations.json" ;;
    --acceptance-fixture=builtin:standard-ledger-dialogues)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/standard-ledger-dialogues.json" ;;
    --acceptance-fixture=builtin:standard-ledger-deep-analytics)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/standard-ledger-deep-analytics.json" ;;
    --acceptance-fixture=builtin:empty-planning-deep-variants)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/empty-planning-deep-variants.json" ;;
    --acceptance-fixture=builtin:empty-finance-deep-variants)
      selector[$i]="--acceptance-fixture=$work/docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json" ;;
    --acceptance-fixture=builtin:*) echo ACCEPTANCE_FIXTURE_UNKNOWN >&2; exit 2 ;;
  esac
done
sudo -v
sudo /usr/bin/python3 -B "$work/scripts/update-staging-release.py" --inspect-next-release "$active_sha"
server_limit=$(sudo /usr/bin/python3 -B "$work/scripts/diagnose-analyzer-cost-staging.py" --server-limit)
printf 'Using the existing %s RUB server cap.\n' "$server_limit"
# The preceding root inspection verifies backend, frontend and health in Staging.
# Explicit evidence is needed because git archive has no .git.
status=0
CASHNEURO_ROUTING_ACCOUNT="$account" CASHNEURO_ACCEPTANCE_RUNNER_SHA="$sha" \
  CASHNEURO_ACCEPTANCE_ACTIVE_SHA="$active_sha" /usr/bin/node --experimental-transform-types \
  "$work/scripts/check-analyzer-live.ts" --live "--within-server-cap-rub=$server_limit" "$flag" --credentials-stdin "${selector[@]}" || status=$?
if ! sudo -n /usr/bin/python3 -B "$work/scripts/update-staging-release.py" --inspect-next-release "$active_sha"; then
  echo 'ACCEPTANCE_RELEASE_POSTCHECK_FAILED: do not accept this batch as version-verified' >&2
  exit 1
fi
printf 'ACCEPTANCE_RELEASE_POSTCHECK %s\n' "$active_sha"
printf 'ACCEPTANCE_RUNNER_EXIT %s\n' "$status"
exit "$status"
