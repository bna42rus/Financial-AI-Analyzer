#!/usr/bin/env bash
# The owner executes this pinned, foreground command. No deployment of tool-only HEAD.
set -Eeuo pipefail; umask 077
test "$#" -eq 6; repo=$1; tool=$2; shift 2
[[ "$1" == --max-rub && "$2" == 100 && "$3" == --confirm && "$4" == public-model-dialogues-v1 ]] || { echo EXACT_PACKAGE_AND_TOTAL_CAP_REQUIRED >&2; exit 2; }
test -t 0 && test -t 1 || { echo USE_FOREGROUND_SSH_TERMINAL >&2; exit 2; }
candidate=e3097890a2c6b248ae8f2e02a1587cfe538567d8
base=5b0f49b6241c7a9bbb42c9f8471511e52d51d9be
legacy=e3aee3d021f2092bfeb775915cc0b1f222b1df22
[[ "$tool" =~ ^[0-9a-f]{40}$ ]]
test "$(git -C "$repo" rev-parse "$tool^{commit}")" = "$tool"
test "$(git -C "$repo" rev-parse "$tool^")" = "$candidate"
test "$(git -C "$repo" rev-parse "$candidate^{tree}")" = 16c64190419699ec33c848108099571038033423
git -C "$repo" merge-base --is-ancestor "$legacy" "$candidate"
live=$(systemctl show --no-pager cashneuro-staging-api@finance.service --property=WorkingDirectory --value)
[[ "$live" == "/srv/cashneuro/staging/backend-releases/$base/apps/api" || "$live" == "/srv/cashneuro/staging/backend-releases/$candidate/apps/api" ]] || { echo STAGING_RELEASE_CHANGED; exit 1; }
d=$(sudo mktemp -d /run/cashneuro-transfer.XXXXXXXX); shell=$(mktemp)
trap 'rm -f -- "$shell"; sudo rm -f -- "$d/retire.py" "$d/legacy.py" "$d/current.py"; sudo rmdir -- "$d"' EXIT
if [[ "$live" == "/srv/cashneuro/staging/backend-releases/$base/apps/api" ]]; then
 git -C "$repo" show "$legacy:tools/native-dialogue-campaign/operator.py" | sudo tee "$d/legacy.py" >/dev/null
 git -C "$repo" show "$tool:tools/native-dialogue-campaign/retire-prior.py" | sudo tee "$d/retire.py" >/dev/null
 git -C "$repo" show "$tool:tools/native-dialogue-campaign/operator.py" | sudo tee "$d/current.py" >/dev/null
 sudo chmod 600 "$d/legacy.py" "$d/retire.py" "$d/current.py"
 printf '%s  %s\n' 9956ec91ebac3f0f6813c340b4d2c79649739e55735acaa8d683c460193e5bcc "$d/legacy.py" 5feb07170410d7e7044a012ad8af2942ccb0e356f68eb75b3d41ec34a8cc27c9 "$d/current.py" 2d4de132a4711a1a107d87ab26aba97004624945ddb589a0e5b67da8e20821b1 "$d/retire.py" | sudo sha256sum -c --status
 sudo /usr/bin/python3 -IB "$d/retire.py"
 git -C "$repo" show "$candidate:scripts/update-source-directory-staging.sh" >"$shell"
 bash "$shell" "$repo" "$candidate"
fi
git -C "$repo" show "$tool:tools/native-dialogue-campaign/staging.sh" >"$shell"
bash "$shell" "$repo" "$tool" --prepare-free
bash "$shell" "$repo" "$tool" --resume-campaign "$@"
