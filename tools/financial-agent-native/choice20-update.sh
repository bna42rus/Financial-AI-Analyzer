#!/bin/bash
# Owner-facing M20 launcher. Never guess the previous release, buy an old
# campaign, or wait in the paid worker on an interactive shell/terminal.
set -Eeuo pipefail; umask 077
repo=${1:?};sha=${2:?};tree=${3:?}
[[ $# == 3 && $sha =~ ^[0-9a-f]{40}$ && $tree =~ ^[0-9a-f]{40}$ ]]
[[ $(git -C "$repo" rev-parse "$sha^{tree}") == "$tree" ]]
old=eb0f7885fc36d8c5eb4a878b19320f0b96f60453
last=9d08443a4d4aa281f5eb7d2f499f73963020e19e
root=/srv/cashneuro/staging/backend-releases
current=$(systemctl show --no-pager -p WorkingDirectory --value cashneuro-staging-api@finance.service)
case "$current" in
 "$root/$old/apps/api") from=$old;;
 "$root/$last/apps/api"|"$root/$sha/apps/api") from=$last;;
 *) echo 'Неизвестный активный релиз. Ничего не устанавливали и не запускали.' >&2;exit 2;;
esac
git -C "$repo" show "$sha:tools/financial-agent-native/staging.sh" | bash -s -- update-and-targeted-choice "$repo" "$sha" "$tree" --update-from "$from" --package choice-v1 --trial diag-choice-20 --slots 3 --max-rub 26.50 --confirm targeted-choice-v1
