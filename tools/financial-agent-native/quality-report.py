"""Read-only diagnostic v2. Never changes v1 grades, sends requests or unpauses a job."""
import json,re,os,sys,stat
from pathlib import Path
def assess(case,idx,t):
 o=t['observed'];text=o['answer'].lower();a=o.get('advice') or {};q=o.get('query') or {};f=q.get('filter',{})
 checks={'original_predicates':t['status']=='PASS','reconciled':o['state']=='reconciled','no_write':not o.get('hasProposal')}
 if idx==1 and case=='recorded-expense':
  checks.update(no_model=o['calls']==0,exact_selection=o.get('exactLabels')==[1],category=o.get('foodCategoryVerified') is True,bank=f.get('bankId')=='tbank',strict=f.get('amountFrom')=='100001',period=(f.get('from'),f.get('through'))==('2026-10-01','2026-10-31'),total=(o.get('analysis') or {}).get('value')=='240000')
 elif case!='local-deposit':
  checks.update(useful_before_question=a.get('status') in ('complete','partial') and any(b['kind']=='recommendation' and b.get('text') for b in a.get('blocks',[])),next_step=bool(a.get('nextSteps')))
  if idx==1:
   if case=='cashflow-vs-assets':checks['flow_not_balance']=bool(re.search('поступлен|оборот',text) and re.search('остат|баланс|доступн',text))
   if case=='payment-split':checks['principal_and_interest']=bool(re.search('процент',text) and re.search('основно.{0,3} долг|тел.{0,3} (кредит|долг)',text))
   if case in ('trim-expense','saving-plan','remove-one-expense','payment-split'):checks['actual_data_read']=any(v.get('state')=='done' and v.get('tool') in ('ledger.query','ledger.details','analytics.cashflow','obligations.read') for v in o.get('toolSteps',[]))
 return [k for k,v in checks.items() if not v]
def main():
 s,p,n=sys.argv[1:];assert re.fullmatch('[a-f0-9]{40}',s) and p in ('smoke-v1','advice-v1') and re.fullmatch('[a-z][a-z0-9-]{0,40}',n)
 f=Path('/var/lib/cashneuro-agent-native')/s/p/n/'campaign.json'
 for x in [*f.parents,f]:
  z=x.lstat();assert z.st_uid==0 and not z.st_mode&0o022 and (stat.S_ISREG(z.st_mode) and z.st_nlink==1 and not z.st_mode&0o077 if x==f else stat.S_ISDIR(z.st_mode))
 assert f.stat().st_size<16000000;st=json.loads(f.read_bytes());assert [st[k] for k in ('sha','package','trial')]==[s,p,n]
 ok=bad=skipped=0;reviews=0
 for j in st['jobs']:
  for t in j['turns'].values():
   if 'observed' not in t:skipped+=1;continue
   failed=assess(t['case'],t['turn'],t);bad+=bool(failed);ok+=not failed;reviews+=bool(t['observed'].get('advice'))
   print(json.dumps(dict(case=t['case'],turn=t['turn'],v1=t['status'],v2='FAIL' if failed else 'MACHINE_PASS',failed=failed,actionIssues=t['observed'].get('actionIssues',[])),ensure_ascii=False))
 expected=14 if p=='smoke-v1' else 28
 if len(st['datasets'])!=4:expected=None
 print(json.dumps(dict(rubric='financial-agent-usefulness/2',machinePassed=ok,failed=bad,notExecutedOrUnreconciled=None if expected is None else expected-ok-bad,skippedOrPendingMarkers=skipped,recommendationsForHumanReview=reviews,formalAcceptance=False,paidCallsAdded=0)))
 return 3 if bad else 4 if expected!=ok else 0
if __name__=='__main__':sys.exit(main())
