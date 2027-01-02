#!/bin/bash
# Owner-facing M20 launcher. Never guess the previous release, buy an old
# campaign, or wait in the paid worker on an interactive shell/terminal.
set -Eeuo pipefail; umask 077
repo=${1:?};sha=${2:?};tree=${3:?}
[[ $# == 3 && $sha =~ ^[0-9a-f]{40}$ && $tree =~ ^[0-9a-f]{40}$ ]]
[[ $(git -C "$repo" rev-parse "$sha^{tree}") == "$tree" ]]
last=ba81a3cbbb199caadd45ed4b1fa3b747fff05c5c
root=/srv/cashneuro/staging/backend-releases
current=$(systemctl show --no-pager -p WorkingDirectory --value cashneuro-staging-api@finance.service)
case "$current" in
 "$root/$last/apps/api"|"$root/$sha/apps/api") from=$last;;
 *) echo 'Неизвестный активный релиз. Ничего не устанавливали и не запускали.' >&2;exit 2;;
esac
git -C "$repo" show "$sha:tools/financial-agent-native/staging.sh" | bash -s -- update-and-targeted-recipe "$repo" "$sha" "$tree" --update-from "$from" --package recipe-v1 --trial diag-recipe-22 --slots 3 --max-rub 32.00 --confirm targeted-recipe-v1
