#!/usr/bin/env bash
# Verify the ordinary authenticated HTTP route with the staging GPT-OSS provider.
set -euo pipefail
umask 077
repo=$(realpath "${1:?checkout required}")
sha=${2:?commit required}
[[ $# = 2 && "$sha" =~ ^[a-f0-9]{40}$ ]]
test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
work=$(mktemp -d /tmp/cashneuro-routing-XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
git -C "$repo" archive "$sha" scripts packages | tar --no-same-owner -x -C "$work"
sudo -v
if sudo /usr/bin/python3 -B "$work/scripts/update-staging-release.py" --inspect-next-release "$sha"; then
  echo 'Нужная сборка уже активна на Staging.'
else
  status=$?
  test "$status" = 3 || exit "$status"
  bash "$work/scripts/prepare-staging-release.sh" "$repo" "$sha" --preserve-active-ai --analyzer-next-all
fi
sudo /usr/bin/python3 -B "$work/scripts/update-staging-release.py" --inspect-next-release "$sha"
echo 'Войдите в пустой тестовый аккаунт Staging, допущенный к Анализатору.'
CASHNEURO_SMOKE_SUITE=routing bash "$work/scripts/check-analyzer-live.sh" </dev/tty
