"""Owner-bounded memory diagnostic; only reconciled predecessor receipts, never resend."""
from decimal import Decimal as D
INSTALLED='2eea7f15994438f666db35d49374c21d700efae1'
BASE='35749167a88445af8c391a6a2e1151e125cb6749';PACKAGE='typed-v1';TRIAL='diag-typed-14b';CAP='90.00';PIN='073960917f49b54aba1f7014821cca6de4f8d327d2c5b50cc57d4dbaf316b4ae'
def verify_previous(m,io,marker):
 a=m.load(m.q.with_name('authority09.py'));m13=m.load(m.q.with_name('memory13.py'))
 return a.checked_predecessor(m,io,marker,BASE,'memory13.py','memory13.json',m13.PIN,'context-v1/diag-context-12/campaign.json',3200178602,16,104357815929,CAP,{'distant-deposit','separate-scenarios'},{('standard_ledger','separate-scenarios',4)})
def before_evidence(m,io,previous,scope):
 import os,re,json
 check=m.need;stale=m.STATE/INSTALLED/'typed-v1'/'diag-typed-14'
 check(not any(os.path.lexists(stale/f) for f in ('campaign.json','cancelled.json')),'AGENT_ORIGINAL_M14_RECONCILIATION_REQUIRED')
 check(previous['sha']==BASE and previous['completedTurns']==19 and previous['modelCalls']==16 and previous['spentAtoms']=='3200178602' and previous['heldAtoms']=='0','AGENT_ORIGINAL_M14_RECONCILIATION_REQUIRED')
 # An orphaned grant for the abandoned release is not a licence to retry.
 for f in m.PERMITS.glob('agent-targeted-authorization-*.json'):
  v=json.loads(m.read(f,65536));check(isinstance(v,dict) and isinstance(v.get('releaseSha'),str) and re.fullmatch('[a-f0-9]{40}',v['releaseSha']) and v['releaseSha']!=INSTALLED,'AGENT_ORIGINAL_M14_RECONCILIATION_REQUIRED')
 check({k:len(v) for k,v in scope.items()}=={'standard_ledger':2,'credit_ledger':5},'AGENT_TYPED_ASSIGNMENT_CHANGED')
 rooms={ds:io.chat_room(ds) for ds in scope}
 for ds,r in rooms.items():
  check(isinstance(r,dict) and r.get('owners')==1 and all(type(r.get(k)) is int and r[k]>=0 for k in ('used','pending','holds')),'AGENT_SYNTHETIC_OWNER_UNPROVED')
  m.show(dict(phase='CHAT_ROOM',dataset=ds,used=r['used'],free=max(0,100-r['used']),required=len(scope[ds]),pending=r['pending'],holds=r['holds'],paidCallsAdded=0))
 check(all(r['pending']==r['holds']==0 for r in rooms.values()),'AGENT_ACCOUNT_RECONCILIATION_REQUIRED')
 check(all(100-r['used']>=len(scope[ds]) for ds,r in rooms.items()),'AGENT_CHAT_CAPACITY_REQUIRED')

def plan(m,io):
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'TYPED_READY',frozenset(('standard_ledger','credit_ledger')),before_evidence)
def grade(case,ix,t,o):
 import runpy
 from pathlib import Path
 old=runpy.run_path(str(Path(__file__).with_name('memory13.py')))['grade'];e=t['expect'];new={'source_terms','plan','rate8','annuity','compare_first','fresh186'};v=old(case,ix,{**t,'expect':'choose' if e in new else e},o);checks=v['checks'];f=o.get('facts')or[];steps=o.get('toolSteps')or[]
 if case=='separate-scenarios':checks['no_private_reads']=not any((x.get('tool')or'').startswith(('ledger.','analytics.','obligations.')) for x in steps) and not any(x.get('sourceKind')=='ledger' for x in f)
 if e=='plan':
  checks['no_disaggregated_private_read']=not any((x.get('tool')or'').startswith(('ledger.','obligations.')) for x in steps)
  checks['no_estimated_balance_from_flow']=not any(x.get('displayed') and x.get('sourceKind')=='ledger' and x.get('meaning') in ('opening_balance','asset_balance') for x in f)
  observed=[x for x in f if x.get('sourceKind')=='ledger' and x.get('outputKey') in ('monthly_net_flow','monthly_net_flow_minimum')]
  if any(x.get('tool') in ('analytics.planbasis','analytics.cashflow') and x.get('status') in ('ok','partial') for x in steps) and any(x.get('period',{}).get('from')=='2026-10-01' and x.get('period',{}).get('through')=='2026-12-31' for x in observed):
   checks['correct_observed_flow_not_assets']=all(x.get('coverage')=='partial' and x.get('value')==('-1333333' if x['outputKey']=='monthly_net_flow' else '-4000000') for x in observed if (x.get('period')or{}).get('from')=='2026-10-01' and (x.get('period')or{}).get('through')=='2026-12-31')

 if e=='rate8':
  cal=o.get('calculation')or{}
  inp=cal.get('input')or{}
  checks['recalculated_rate']=cal.get('kind')=='deposit' and cal.get('endingMinor')=='1224000' and D(str(inp.get('principalRubles','-1')))==12000 and D(str(inp.get('annualRatePercent','-1')))==8 and inp.get('months')==3 and inp.get('capitalization') is False or any(x.get('outputKey')=='ending' and x.get('sourceKind')=='calculation' and x.get('displayed') and x.get('value')=='1224000' for x in f)
 if e=='fresh186':
  cal=o.get('calculation')or{};inp=cal.get('input')or{};checks['new_scenario_not_old']=cal.get('kind')=='deposit' and cal.get('endingMinor')=='1860000' and inp.get('months')==8 and inp.get('capitalization') is False and D(str(inp.get('annualRatePercent','-1')))==5 and D(str(inp.get('principalRubles','-1')))==18000 or any(x.get('sourceKind')=='calculation' and x.get('displayed') and x.get('outputKey')=='ending' and x.get('value')=='1860000' for x in f)
 if e=='source_terms':
  q=o.get('query')or{};fil=q.get('filter')or{}; local=o.get('foodCategoryVerified') is True and fil.get('bankId')=='sber' and q.get('metric')=='expenses' and q.get('grouping')=='none' and (fil.get('from'),fil.get('through'))==('2026-10-01','2026-10-31') and (o.get('analysis')or{}).get('value')=='160000'
  checks['source_bounded_sum']=local or any(x.get('sourceKind')=='ledger' and x.get('displayed') and x.get('value')=='160000' and 'сбер' in x.get('scopeLabel','').lower() and 'продукт' in x.get('scopeLabel','').lower() and (x.get('period')or{}).get('from')=='2026-10-01' and (x.get('period')or{}).get('through')=='2026-10-31' for x in f)
 if e=='choose' and steps:
  ends=[x['value'] for x in f if x.get('sourceKind')=='calculation' and x.get('outputKey')=='ending' and x.get('displayed')]
  if ends:checks['both_alternatives_if_calculated']=set(ends)=={'1260000','1560000'}
 if e in ('annuity','compare_first','general','fresh186'):checks['no_private_reads']=not any((x.get('tool')or'').startswith(('ledger.','analytics.','obligations.')) for x in steps)
 bad=[k for k,z in checks.items() if not z];review=[t['review']] if e in ('choose','annuity','compare_first','plan','nochat','general') else []
 return dict(status='FAIL' if bad else 'REVIEW' if review else 'PASS',checks=checks,packageFailed=bad,semanticReview=review,formalAcceptance=False)
