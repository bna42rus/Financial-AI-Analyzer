#!/usr/bin/env bash
# The owner executes this pinned, foreground command. No deployment of tool-only HEAD.
set -Eeuo pipefail; umask 077
test "$#" -eq 6; repo=$1; tool=$2; shift 2
[[ "$1" == --max-rub && "$2" == 100 && "$3" == --confirm && "$4" == public-model-dialogues-v1 ]] || { echo EXACT_PACKAGE_AND_TOTAL_CAP_REQUIRED >&2; exit 2; }
test -t 0 && test -t 1 || { echo USE_FOREGROUND_SSH_TERMINAL >&2; exit 2; }
candidate=5b0f49b6241c7a9bbb42c9f8471511e52d51d9be
base=76b1295011de6d0201d6d1fd2c45a6a7bb7a5e93
legacy=1c0466437098a2af6db58fb2ea56daf94d1e0bfa
[[ "$tool" =~ ^[0-9a-f]{40}$ ]]
test "$(git -C "$repo" rev-parse "$tool^{commit}")" = "$tool"
test "$(git -C "$repo" rev-parse "$tool^")" = "$candidate"
test "$(git -C "$repo" rev-parse "$candidate^{tree}")" = 997710df5c75bc6d23070f3db189c2054f7c3f17
git -C "$repo" merge-base --is-ancestor "$legacy" "$candidate"
live=$(systemctl show --no-pager cashneuro-staging-api@finance.service --property=WorkingDirectory --value)
[[ "$live" == "/srv/cashneuro/staging/backend-releases/$base/apps/api" || "$live" == "/srv/cashneuro/staging/backend-releases/$candidate/apps/api" ]] || { echo STAGING_RELEASE_CHANGED; exit 1; }
d=$(sudo mktemp -d /run/cashneuro-transfer.XXXXXXXX); shell=$(mktemp)
trap 'rm -f -- "$shell"; sudo rm -f -- "$d/retire.py" "$d/legacy.py"; sudo rmdir -- "$d"' EXIT
if [[ "$live" == "/srv/cashneuro/staging/backend-releases/$base/apps/api" ]]; then
 git -C "$repo" show "$legacy:tools/native-dialogue-campaign/operator.py" | sudo tee "$d/legacy.py" >/dev/null
 git -C "$repo" show "$tool:tools/native-dialogue-campaign/retire-prior.py" | sudo tee "$d/retire.py" >/dev/null
 sudo chmod 600 "$d/legacy.py" "$d/retire.py"
 printf '%s  %s\n' 02a1afbbda43b368041727cf4e2aa7d569e23a0752e768b5c9e778e06d3a1969 "$d/legacy.py" 1fdcbc9d19d1dc37ca2ddc4d71bb737f9e49886b487aa24916662824d2b51655 "$d/retire.py" | sudo sha256sum -c --status
 sudo /usr/bin/python3 -IB "$d/retire.py"
 git -C "$repo" show "$candidate:scripts/update-source-directory-staging.sh" >"$shell"
 bash "$shell" "$repo" "$candidate"
fi
git -C "$repo" show "$tool:tools/native-dialogue-campaign/staging.sh" >"$shell"
bash "$shell" "$repo" "$tool" --prepare-free
bash "$shell" "$repo" "$tool" --resume-campaign "$@"
