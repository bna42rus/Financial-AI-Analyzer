#!/usr/bin/env bash
set -euo pipefail
umask 077
repo=$(realpath "${1:?checkout required}")
sha=${2:?commit required}
active_sha=$sha
check_only=false
if [[ ${3:-} = --check-only && $# -le 4 ]]; then
  check_only=true
  active_sha=${4:-$sha}
else
  [[ $# = 2 ]]
fi
[[ "$sha" =~ ^[0-9a-f]{40}$ && "$active_sha" =~ ^[0-9a-f]{40}$ ]]
test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
suite=${CASHNEURO_SMOKE_SUITE:-a14-a19}
[[ "$suite" = a14-a19 || "$suite" = a20-a24 ]]
work=$(mktemp -d /tmp/cashneuro-catalogue-check-XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
git -C "$repo" archive "$sha" scripts packages | tar --no-same-owner -x -C "$work"
if sudo /usr/bin/python3 -B "$work/scripts/update-staging-release.py" --inspect-next-release "$active_sha"; then
  echo 'Нужная сборка уже активна на Staging.'
else
  status=$?
  test "$status" = 3 || exit "$status"
  if $check_only; then
    echo 'На Staging активна другая сборка. Проверка остановлена.' >&2
    exit "$status"
  fi
  bash "$work/scripts/prepare-staging-release.sh" "$repo" "$sha" --preserve-active-ai --analyzer-next-all
fi
CASHNEURO_SMOKE_SUITE="$suite" bash "$work/scripts/check-analyzer-live.sh"
