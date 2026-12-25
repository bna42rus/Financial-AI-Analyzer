#!/usr/bin/env bash
set -euo pipefail
repo=${1:?existing staging checkout required}; sha=${2:?exact candidate SHA required}
previous=a98c287b76f350002f51650d04c17441997ee9ad
base=9bf017c60f51fcdef357f5adc4be0921b6011f36
[[ "$sha" =~ ^[0-9a-f]{40}$ && "$sha" != "$base" && "$sha" != "$previous" ]]
test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
git -C "$repo" merge-base --is-ancestor "$previous" "$sha"
current=$(systemctl show cashneuro-staging-api@finance.service --property=WorkingDirectory --value)
if [[ "$current" == "/srv/cashneuro/staging/backend-releases/$sha/apps/api" ]]; then
 echo 'Этот SHA уже выбран на staging. Повторный запуск пропущен; состояние служб не проверялось.'; exit 0
fi
[[ "$current" == "/srv/cashneuro/staging/backend-releases/$base/apps/api" || "$current" == "/srv/cashneuro/staging/backend-releases/$previous/apps/api" ]] || { echo STAGING_BASE_CHANGED; exit 1; }
test -x /usr/bin/pdftotext
test -x /usr/bin/prlimit
test "$(node -p 'process.versions.node.split(".")[0]')" = 24
test "$(pnpm --version)" = 11.25.0
umask 077
build=$(mktemp -d "$HOME/cashneuro-ref-build.XXXXXXXX")
trap 'rm -rf -- "$build"' EXIT
git -C "$repo" archive "$sha" | tar --no-same-owner -x -C "$build"
sudo cmp -s "$build/packages/finance-core/src/catalog/merchant-dictionary.json" /var/lib/cashneuro/merchant-dictionary/active.json || { echo SHARED_DICTIONARY_CHANGED; exit 1; }
sudo cmp -s "$build/scripts/sync-merchant-dictionary.py" /usr/local/lib/cashneuro/merchant-dictionary/sync.py || { echo SHARED_DICTIONARY_TOOL_CHANGED; exit 1; }
api=$(sudo /usr/bin/python3 -B "$build/scripts/update-staging-release.py" --inspect-api-origin)
admin=$(sudo /usr/bin/python3 -B "$build/scripts/update-staging-release.py" --inspect-control-origin)
(cd "$build"; pnpm install --frozen-lockfile --ignore-scripts; VITE_API_ORIGIN="$api" node scripts/build-connected-web.mjs finance "$sha"; VITE_API_ORIGIN="$admin" VITE_FINANCE_ORIGIN="$api" node scripts/build-connected-web.mjs control "$sha")
# The existing operator enforces the deployment lock, external backup, rollback metadata and health gates.
sudo /usr/bin/python3 -B "$build/scripts/update-staging-release.py" --source "$build" --sha "$sha" --full-staging --preserve-active-ai --analyzer-next-all
