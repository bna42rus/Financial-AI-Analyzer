#!/usr/bin/env bash
# One bounded iteration with no automatic retry or formal gate.
set -Eeuo pipefail;umask 077
[[ $# == 7 && $4 == --max-rub && $6 == --confirm && $7 == targeted-smoke-v1 ]]
repo=$1; sha=$2; tree=$3; cap=$5; trial=diag-smoke-02
[[ $sha =~ ^[0-9a-f]{40}$ && $tree =~ ^[0-9a-f]{40}$ && $cap =~ ^(0|[1-9][0-9]?)(\.[0-9]{1,2})?$ ]]
python3 -I -c 'import sys;from decimal import Decimal as D;sys.exit(0 if 0<D(sys.argv[1])<=D("97.46") else 2)' "$cap"
test "$(git -C "$repo" rev-parse "$sha^{tree}")" = "$tree";git -C "$repo" merge-base --is-ancestor bbe1b647f908c090a21fa55324695a8d21983238 "$sha"
stage(){ local mode=$1; shift; git -C "$repo" show "$sha:tools/financial-agent-native/staging.sh" | bash -s -- "$mode" "$repo" "$sha" "$tree" --package smoke-v1 --trial "$trial" --slots 3 --max-rub "$cap" "$@"; }
wd=$(systemctl show --no-pager -p WorkingDirectory --value cashneuro-staging-api@finance.service)
before=2a9d00e01c50099d00ce2c51ebf8e9db8603f7ca
[[ $wd == "/srv/cashneuro/staging/backend-releases/$before/apps/api" || $wd == "/srv/cashneuro/staging/backend-releases/$sha/apps/api" ]] || { echo STAGING_BASE_CHANGED;exit 2; }
state="/var/lib/cashneuro-agent-native/$sha/smoke-v1/$trial/campaign.json"
present=$(sudo /usr/bin/python3 -IB -c 'import os,sys;print(int(os.path.lexists(sys.argv[1])))' "$state")
if [[ $present == 1 ]];then
 echo EXISTING_TRIAL_REPORT_ONLY_NO_RESEND
 stage targeted-status; stage quality; exit
fi
[[ $present == 0 ]]
log=$(mktemp);trap 'rm -f -- "$log"' EXIT
stage update-and-targeted-prepare --update-from "$before" --confirm targeted-smoke-v1 --renew-existing-test-seals | tee "$log"
python3 -IB -c 'import json,sys
with open(sys.argv[1]) as f: last=next((line for line in reversed(f.readlines()) if line.strip()),"")
s=json.loads(last)
if not all(s.get(k) is True for k in ("targetedVerified","allDatasetsReady","fullOfflineNotRequested")) or s.get("paidCalls")!=0 or s.get("formalAcceptance") is not False:raise SystemExit("AGENT_DIAGNOSTIC_NOT_READY")' "$log"
if stage targeted-run --confirm targeted-smoke-v1;then rc=0;else rc=$?;fi
if [[ $rc == 0 || $rc == 3 || $rc == 4 ]];then
 if stage quality;then qc=0;else qc=$?;fi
 if ((rc));then exit "$rc";else exit "$qc";fi
fi
echo "STOP_NO_RESEND stage=targeted-run exit=$rc" >&2;exit "$rc"
