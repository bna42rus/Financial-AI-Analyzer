#!/usr/bin/env bash
# Owner-operated single retest. Check the original live read-only report before the
# staging switch; never re-run, relabel or delete any old case. Caller pins git tree.
set -Eeuo pipefail
umask 077
trap 'echo "Остановлено на строке $LINENO. Не запускайте повторно без сверки отчёта." >&2' ERR
repo=${1:?existing checkout required}; sha=${2:?exact candidate SHA required}
old=6d94d2c9ee593f4884ac6c7aac519984dcb7d57f; root=/srv/cashneuro/staging/backend-releases
id=expense-category-share-conversational
[[ "$sha" =~ ^[a-f0-9]{40}$ && "$sha" != "$old" ]]
test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
active(){ systemctl show cashneuro-staging-api@finance.service -p WorkingDirectory --value; }
test "$(active)" = "$root/$old/apps/api"
before=$(mktemp "$HOME/cashneuro-prior-347.XXXXXXXX"); trap 'rm -f -- "$before"' EXIT
rc=0
sudo /usr/bin/python3 -IB "$root/$old/scripts/staging-ledger-batch.py" --report remaining-public-ledger-v1 >"$before" || rc=$?
test "$rc" = 1 || { echo PREVIOUS_RESULT_CHANGED; exit 1; }
/usr/bin/python3 -I - "$before" "$id" <<'PY'
import json,sys
from decimal import Decimal
rows=[json.loads(line) for line in open(sys.argv[1]) if line.strip()]
x=rows[-1]; t=x.get('totals',{}); target=sys.argv[2]; rr=[r for r in rows[:-1] if r.get('case')==target]
if not (x.get('status')=='PREVIOUS_BATCH_NO_RESEND' and x.get('batchStatus')=='COMPLETE_WITH_FAILURES' and x.get('stopReason') is None
        and x.get('historicalPassSha')=='58f41623e87959d4637d82c518e84c459b199499' and x.get('historicalPassed')==173
        and x.get('campaignScenarios')==347 and x.get('currentReleaseCases')==174 and x.get('passed')==173 and x.get('failed')==1 and x.get('notRun')==[]
        and [f.get('case') for f in x.get('failures',[])]==[target] and t.get('modelCallsConfirmed')==0 and t.get('serverOnlyVerified')==174
        and len(rr)==1 and rr[0].get('status')=='FAIL' and rr[0].get('requestId')=='9211a0ed-d0b3-4bc2-b615-e30777f89f6f'
        and rr[0].get('runId')=='97cc9ac6-2cfe-440b-9198-98ad72968c01'
        and Decimal(x['combinedConfirmedRub'])==Decimal(x['priorSettledRub'])==Decimal('0.54280484') and Decimal(x['combinedOwnerCapRub'])==10):
    sys.exit('PREVIOUS_RECEIPTS_OR_COST_CHANGED')
print('READY: 346 успешных на предыдущих версиях; один повтор; подтверждённый расход 0.54280484 ₽.')
PY
git -C "$repo" show "$sha:scripts/update-source-directory-staging.sh" | bash -s -- "$repo" "$sha"
test "$(active)" = "$root/$sha/apps/api"
out=$(mktemp "$HOME/cashneuro-share-${sha:0:8}.XXXXXXXX.jsonl"); echo "Отчёт: $out"
rc=0
# Existing one-case admission requires one full provider reserve even for a
# server-only expected route. 0.54280484 + 2.22520192 < the campaign's 10 RUB.
sudo /usr/bin/python3 -IB "$root/$sha/scripts/staging-ledger-batch.py" --run "$id" --max-rub 2.22520192 --confirm-run "$id" </dev/tty | tee "$out" || rc=$?
/usr/bin/python3 -I - "$out" "$id" "$sha" "$rc" <<'PY'
import json,sys
from decimal import Decimal
rows=[json.loads(line) for line in open(sys.argv[1]) if line.strip()]
s=rows[-1] if rows else {}; result=[r for r in rows if r.get('case')==sys.argv[2]]
t=s.get('totals') or {}
if len(result)!=1 or t.get('processedCases')!=1 or t.get('finalConfiguredCostRub') is None:
    sys.exit('RESULT_OR_COST_UNCONFIRMED; не повторять до сверки отчёта.')
cost=Decimal(t['finalConfiguredCostRub']); total=Decimal('0.54280484')+cost
if not (0<=cost<=Decimal('2.22520192') and total<=10):sys.exit('COST_SCOPE_CHANGED')
r=result[0]
ok=(sys.argv[4]=='0' and s.get('batchStatus')=='PASS' and r.get('status')=='PASS' and r.get('ok') is True and r.get('observedRoute')=='server'
    and t.get('serverOnlyVerified')==1 and t.get('modelCallsConfirmed')==0 and cost==0 and r.get('datasetUnchanged') is True
    and s.get('checksFailed')==0 and s.get('checksPassed',0)>0)
print(json.dumps({'status':'PASS' if ok else 'NOT_PASSED','sha':sys.argv[3],'case':sys.argv[2],'historicalPassed':346,
                  'currentReleasePassed':int(ok),'combinedConfirmedRub':str(total),'campaignCapRub':'10','formalAcceptance':False}))
sys.exit(0 if ok else 1)
PY
