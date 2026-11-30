#!/usr/bin/env bash
set -euo pipefail
umask 077
repo=$(realpath "${1:?checkout required}")
sha=${2:?commit required}
[[ $# = 2 && "$sha" =~ ^[0-9a-f]{40}$ ]]
test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
work=$(mktemp -d /tmp/cashneuro-a14-a19-XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
git -C "$repo" archive "$sha" scripts | tar --no-same-owner -x -C "$work"
if sudo /usr/bin/python3 -B "$work/scripts/update-staging-release.py" --inspect-next-release "$sha"; then
  echo 'Нужная сборка уже активна на Staging.'
else
  status=$?
  test "$status" = 3 || exit "$status"
  bash "$work/scripts/prepare-staging-release.sh" "$repo" "$sha" --preserve-active-ai --analyzer-next-all
fi
release="/srv/cashneuro/staging/backend-releases/$sha"
CASHNEURO_SMOKE_SUITE=a14-a19 bash "$release/scripts/check-analyzer-live.sh"
