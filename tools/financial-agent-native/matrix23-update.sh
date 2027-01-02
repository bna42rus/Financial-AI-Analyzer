#!/bin/bash
# Owner-facing M23 launcher. Never guess the previous release, buy an old
# campaign, or wait in the paid worker on an interactive shell/terminal.
set -Eeuo pipefail; umask 077
repo=${1:?};sha=${2:?};tree=${3:?}
[[ $# == 3 && $sha =~ ^[0-9a-f]{40}$ && $tree =~ ^[0-9a-f]{40}$ ]]
[[ $(git -C "$repo" rev-parse "$sha^{tree}") == "$tree" ]]
last=ada5cb1e3c1163e8d43a2d76b1f690b2750a1491
root=/srv/cashneuro/staging/backend-releases
current=$(systemctl show --no-pager -p WorkingDirectory --value cashneuro-staging-api@finance.service)
case "$current" in
 "$root/$last/apps/api"|"$root/$sha/apps/api") from=$last;;
 "$root/7458e02afd1c956ae089d4496856d969634573bf/apps/api") from=7458e02afd1c956ae089d4496856d969634573bf;;
 *) echo 'Неизвестный активный релиз. Ничего не устанавливали и не запускали.' >&2;exit 2;;
esac
git -C "$repo" show "$sha:tools/financial-agent-native/staging.sh" | bash -s -- update-and-targeted-matrix "$repo" "$sha" "$tree" --update-from "$from" --package matrix-v1 --trial diag-matrix-23 --slots 3 --max-rub 50.00 --confirm targeted-matrix-v1
