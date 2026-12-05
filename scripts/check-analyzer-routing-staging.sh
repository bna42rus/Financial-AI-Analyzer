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
git -C "$repo" archive "$sha" scripts packages | tar --no-same-owner -x -C "$work"
sudo -v
sudo /usr/bin/python3 -B "$work/scripts/update-staging-release.py" --inspect-next-release "$active_sha"
server_limit=$(sudo /usr/bin/python3 -B "$work/scripts/diagnose-analyzer-cost-staging.py" --server-limit)
if [[ "$suite" == canary ]]; then
  runtime_environment=$(sudo systemctl show cashneuro-staging-api@finance.service --property=Environment --value)
  if [[ " $runtime_environment " != *" CASHNEURO_ANALYZER_DEEPSEEK=1 "* ||
        " $runtime_environment " != *" CASHNEURO_ANALYZER_DEEPSEEK_EMAIL=${account,,} "* ]]; then
    echo 'ROUTING_STRONG_CANARY_NOT_ENABLED_FOR_ACCOUNT' >&2
    exit 1
  fi
  unset runtime_environment
fi
printf 'Using the existing %s RUB server cap.\n' "$server_limit"
CASHNEURO_ROUTING_ACCOUNT="$account" /usr/bin/node --experimental-transform-types \
  "$work/scripts/check-analyzer-live.ts" --live "--within-server-cap-rub=$server_limit" "$flag" --credentials-stdin "${selector[@]}"
