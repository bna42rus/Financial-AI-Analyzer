#!/usr/bin/env bash
# One bounded iteration with no automatic retry or formal gate.
set -Eeuo pipefail;umask 077
phase=arguments
trap 'rc=$?; echo "ADVICE_CYCLE_STOP phase=$phase line=$LINENO exit=$rc" >&2' ERR
echo ADVICE_CYCLE_CHECKING_RELEASE
[[ $# == 7 && $4 == --max-rub && $6 == --confirm && $7 == retain-unknown-and-targeted-advice-v1 ]]
repo=$1; sha=$2; tree=$3; cap=$5; trial=diag-advice-04
[[ $sha =~ ^[0-9a-f]{40}$ && $tree =~ ^[0-9a-f]{40}$ && $cap =~ ^(0|[1-9][0-9]?)(\.[0-9]{1,2})?$ ]]
python3 -I -c 'import sys;from decimal import Decimal as D;sys.exit(0 if 0<D(sys.argv[1])<=D("44.86") else 2)' "$cap"
test "$(git -C "$repo" rev-parse "$sha^{tree}")" = "$tree";git -C "$repo" merge-base --is-ancestor bbe1b647f908c090a21fa55324695a8d21983238 "$sha"
stage(){ local mode=$1; shift; git -C "$repo" show "$sha:tools/financial-agent-native/staging.sh" | bash -s -- "$mode" "$repo" "$sha" "$tree" --package advice-v1 --trial "$trial" --slots 3 --max-rub "$cap" "$@"; }
wd=$(systemctl show --no-pager -p WorkingDirectory --value cashneuro-staging-api@finance.service)
before=d9cc3ffa957e1065ceaa86bcffd26d14e9591247
[[ $wd == "/srv/cashneuro/staging/backend-releases/$before/apps/api" || $wd == "/srv/cashneuro/staging/backend-releases/$sha/apps/api" ]] || { echo STAGING_BASE_CHANGED;exit 2; }
state="/var/lib/cashneuro-agent-native/$sha/advice-v1/$trial/campaign.json"
present=$(sudo /usr/bin/python3 -IB -c 'import os,sys;print(int(os.path.lexists(sys.argv[1])))' "$state")
if [[ $present == 1 ]];then
 echo EXISTING_TRIAL_REPORT_ONLY_NO_RESEND
 stage targeted-status; stage quality; exit
fi
[[ $present == 0 ]]
log=$(mktemp);trap 'rm -f -- "$log"' EXIT
phase=prepare; echo ADVICE_PREPARING_TARGETED_GATE
prep=(update-and-targeted-prepare --update-from "$before")
for attempt in 1 2 3;do
 if stage "${prep[@]}" --confirm targeted-advice-v1 --retain-prior-unknown --renew-existing-test-seals | tee "$log";then break;else rc=$?;fi
 # Retry metadata preparation only on the exact pre-dispatch transient lock.
 # Never retry deployment, authentication, failed proof or paid dispatch.
 [[ $rc == 2 && $attempt -lt 3 ]] || exit "$rc"
 if ! python3 -IB - "$log" <<'LOCK'
import json,sys
rows=[json.loads(s) for s in open(sys.argv[1]) if s.startswith('{')]
b=[r for r in rows if 'blocked' in (r.get('renewal'),r.get('state'),r.get('offline'))]
assert rows and rows[-1].get('targetedVerified') is True and rows[-1].get('allDatasetsReady') is False and rows[-1].get('paidCalls')==0
locked={r['dataset'] for r in b if r.get('renewal')=='blocked' and r.get('code')=='STAGING_PROMOTION_LOCK_BUSY'}
assert locked and all(r.get('dataset') in locked and r.get('code') in ('STAGING_PROMOTION_LOCK_BUSY','AGENT_SYNTHETIC_SEAL_NOT_READY') for r in b)
LOCK
 then exit "$rc";fi
 [[ "$(sudo /usr/bin/python3 -IB -c 'import os,sys;print(int(os.path.lexists(sys.argv[1])))' "$state")" == 0 ]] || exit 2
 echo WAITING_FOR_FIXTURE_LOCK_NO_DISPATCH; sleep 6
 prep=(targeted-prepare)
done
python3 -IB -c 'import json,sys
with open(sys.argv[1]) as f: last=next((line for line in reversed(f.readlines()) if line.strip()),"")
s=json.loads(last)
if not all(s.get(k) is True for k in ("targetedVerified","allDatasetsReady","fullOfflineNotRequested")) or s.get("paidCalls")!=0 or s.get("formalAcceptance") is not False:raise SystemExit("AGENT_DIAGNOSTIC_NOT_READY")' "$log"
# Another owner terminal might have started this trial during preparation.
present=$(sudo /usr/bin/python3 -IB -c 'import os,sys;print(int(os.path.lexists(sys.argv[1])))' "$state")
if [[ $present == 1 ]];then echo EXISTING_TRIAL_REPORT_ONLY_NO_RESEND;stage targeted-status;stage quality;exit;fi
[[ $present == 0 ]]
phase=paid; echo ADVICE_STARTING_BOUNDED_28_TURNS
if stage targeted-run --confirm targeted-advice-v1 --retain-prior-unknown;then rc=0;else rc=$?;fi
if [[ $rc == 0 || $rc == 3 || $rc == 4 ]];then
 if stage quality;then qc=0;else qc=$?;fi
 if ((rc));then exit "$rc";else exit "$qc";fi
fi
echo "STOP_NO_RESEND stage=targeted-run exit=$rc" >&2;exit "$rc"
