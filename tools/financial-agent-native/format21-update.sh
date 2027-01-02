#!/bin/bash
# Owner-facing M20 launcher. Never guess the previous release, buy an old
# campaign, or wait in the paid worker on an interactive shell/terminal.
set -Eeuo pipefail; umask 077
repo=${1:?};sha=${2:?};tree=${3:?}
[[ $# == 3 && $sha =~ ^[0-9a-f]{40}$ && $tree =~ ^[0-9a-f]{40}$ ]]
[[ $(git -C "$repo" rev-parse "$sha^{tree}") == "$tree" ]]
last=a4d472180c0c2dd1fb45919960e5a20de1727c27
root=/srv/cashneuro/staging/backend-releases
current=$(systemctl show --no-pager -p WorkingDirectory --value cashneuro-staging-api@finance.service)
case "$current" in
 "$root/$last/apps/api"|"$root/$sha/apps/api") from=$last;;
 *) echo 'Неизвестный активный релиз. Ничего не устанавливали и не запускали.' >&2;exit 2;;
esac
git -C "$repo" show "$sha:tools/financial-agent-native/staging.sh" | bash -s -- update-and-targeted-format "$repo" "$sha" "$tree" --update-from "$from" --package format-v1 --trial diag-format-21 --slots 3 --max-rub 32.00 --confirm targeted-format-v1
