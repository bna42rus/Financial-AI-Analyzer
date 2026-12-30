#!/usr/bin/env bash
# Exact operator-only recovery. Run in a transient system service when SSH is unreliable.
set -Eeuo pipefail; umask 077
repo=${1:?}; sha=${2:?}; tree=${3:?}
old=e3d19f7fd0522607adf72b2bf5c226577b367374
oldtree=bb34c9a85de5ba8cd6a861a49dd9ae40116f64d1
[[ $# == 4 && $4 == confirm-recover-remaining && $sha =~ ^[0-9a-f]{40}$ && $tree =~ ^[0-9a-f]{40}$ ]]
[[ $(git -C "$repo" rev-parse "$sha^") == "$old" && $(git -C "$repo" rev-parse "$sha^{tree}") == "$tree" && $(git -C "$repo" rev-parse "$old^{tree}") == "$oldtree" ]]
# A package release is necessary for the new trusted root operator. Refuse any
# financial/runtime/deployment changes (including the old rubric and test texts).
mapfile -t changed < <(git -C "$repo" diff --name-only "$old" "$sha")
(( ${#changed[@]} > 0 ))
for f in "${changed[@]}";do case "$f" in
 tools/financial-agent-native/recovery05.py|tools/financial-agent-native/recovery05-inspect.mjs|tools/financial-agent-native/recover-advice-05.sh|tools/financial-agent-native/staging.sh|tools/financial-agent-native/staging_owner.py|tools/financial-agent-native/quality-report.py|tools/financial-agent-native/targeted_owner.py|tools/financial-agent-native/test_recovery05.py|tools/financial-agent-native/test_recovery05_inspect.mjs|docs/architecture/analyzer-v2/financial-agent/diag-advice-05-recovery.md) ;;
 *)echo UNEXPECTED_CHANGE_NO_RECOVERY;exit 2;;esac;done
stage(){ local rev=$1 tr=$2 mode=$3 cap=$4;shift 4;git -C "$repo" show "$rev:tools/financial-agent-native/staging.sh" | bash -s -- "$mode" "$repo" "$rev" "$tr" --package advice-v1 --trial diag-advice-05 --slots 3 --max-rub "$cap" "$@"; }
active=$(systemctl show --no-pager -p WorkingDirectory --value cashneuro-staging-api@finance.service)
if [[ "$active" == "/srv/cashneuro/staging/backend-releases/$old/apps/api" ]];then
 # Check exact accounting, then take the native campaign lock during the stock
 # revocation. An active writer blocks this repair before any revocation.
 base=/var/lib/cashneuro-agent-native
 # Stock cancel/status manage their own markers; run only when no native
 # operator owns the lane. Old resume is denied, and cancelled is durable.
 report=$(stage "$old" "$oldtree" targeted-status 33.05)
 printf '%s\n' "$report" | python3 -I -c 'import json,sys; v=json.loads(sys.stdin.read().splitlines()[-1]); assert v["reconciled"] and v["spentRub"]=="5.262309285" and v["heldRub"]=="0" and v["modelCalls"]==17 and [j["run"] for j in v["jobs"]][-1]=="669adb6d-971f-4156-9899-3503d17b0685" and len(v["closed"])==10 and all(not j["uncertain"] for j in v["jobs"])'
 sudo /usr/bin/flock -n -x "$base/campaign.lock" /usr/bin/python3 -IB "/srv/cashneuro/staging/backend-releases/$old/tools/financial-agent-native/staging_owner.py" targeted-cancel "$old" --package advice-v1 --trial diag-advice-05 --slots 3 --max-rub 33.05 --confirm targeted-advice-v1
 stage "$old" "$oldtree" targeted-status 33.05
elif [[ "$active" != "/srv/cashneuro/staging/backend-releases/$sha/apps/api" ]];then echo UNEXPECTED_ACTIVE_RELEASE;exit 2;fi
rc=0
stage "$sha" "$tree" update-and-targeted-recover 27.78 --update-from "$old" --confirm targeted-advice-v1 --retain-prior-unknown || rc=$?
if [[ "$rc" == 0 || "$rc" == 3 || "$rc" == 4 ]];then stage "$sha" "$tree" targeted-status 27.78; stage "$sha" "$tree" quality 27.78 || exit $?;fi
exit "$rc"
