#!/usr/bin/env bash
# The owner executes this pinned, foreground command. No deployment of tool-only HEAD.
set -Eeuo pipefail; umask 077
test "$#" -eq 6; repo=$1; tool=$2; shift 2
[[ "$1" == --max-rub && "$2" == 100 && "$3" == --confirm && "$4" == public-model-dialogues-v1 ]] || { echo EXACT_PACKAGE_AND_TOTAL_CAP_REQUIRED >&2; exit 2; }
test -t 0 && test -t 1 || { echo USE_FOREGROUND_SSH_TERMINAL >&2; exit 2; }
candidate=e3097890a2c6b248ae8f2e02a1587cfe538567d8
previous_tool=b23943a747ffd2a80b1a946c86237df5fe009424
[[ "$tool" =~ ^[0-9a-f]{40}$ ]]
test "$(git -C "$repo" rev-parse "$tool^{commit}")" = "$tool"
test "$(git -C "$repo" rev-parse "$tool^")" = "$previous_tool"
test "$(git -C "$repo" rev-parse "$candidate^{tree}")" = 16c64190419699ec33c848108099571038033423
live=$(systemctl show --no-pager cashneuro-staging-api@finance.service --property=WorkingDirectory --value)
[[ "$live" == "/srv/cashneuro/staging/backend-releases/$candidate/apps/api" ]] || { echo EXACT_EXISTING_STAGING_RELEASE_REQUIRED; exit 1; }
sudo test -s "/var/lib/cashneuro-native-model-dialogues/$candidate/campaign.json"
shell=$(mktemp);trap 'rm -f -- "$shell"' EXIT
git -C "$repo" show "$tool:tools/native-dialogue-campaign/staging.sh" >"$shell"
bash "$shell" "$repo" "$tool" --resume-campaign "$@"
