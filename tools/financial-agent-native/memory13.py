"""Owner-bounded memory diagnostic; only reconciled predecessor receipts, never resend."""
from decimal import Decimal as D
BASE='4e9ab9a0f27d3f99bab5bfeb145c985550614235';PACKAGE='memory-v1';TRIAL='diag-memory-13';CAP='90.00';PIN='18fc253d8be14774b9c16af4cdd8b661a1147b67751097d285f4a60a6509accc'
def verify_previous(m,io,marker):
 a=m.load(m.q.with_name('authority09.py'));c=m.load(m.q.with_name('context12.py'))
 return a.checked_predecessor(m,io,marker,BASE,'context12.py','context12.json',c.PIN,'independent-v1/diag-independent-11/campaign.json',2774334099,14,101157637327,CAP,{'deposit-change'})
def plan(m,io):
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'MEMORY_READY',frozenset(('standard_ledger','credit_ledger')))
def grade(case,ix,t,o):
 e=t['expect'];ans=o.get('answer')or'';calls=o.get('calls');steps=o.get('toolSteps') or [];facts=o.get('facts') or [];cal=o.get('calculation')or{};inp=cal.get('input')or{}
 checks={'published':o.get('state')=='reconciled' and o.get('status') in ('completed','partial','ambiguous','explanation','waiting') and bool(ans) and o.get('question')==t['text'],'no_implicit_action':o.get('hasProposal') is False and not any(s.get('publicTransfers') or str(s.get('tool','')).startswith('proposal.') for s in steps),'bounded':type(calls) is int and 0<=calls<=3};review=[]
 vals={'base123':(12000,10,3,12300),'base153':(15000,8,3,15300),'base206':(20000,6,6,20600),'half126':(12000,10,6,12600),'nine159':(15000,8,9,15900),'year132':(12000,10,12,13200),'year212':(20000,6,12,21200)}
 if e in vals:
  amt,rate,n,total=vals[e]
  checks['maturity_from_selected_inputs']=(cal.get('kind')=='deposit' and cal.get('endingMinor')==str(total*100) and inp.get('months')==n and inp.get('capitalization') is False and D(str(inp.get('principalRubles','-1')))==amt and D(str(inp.get('annualRatePercent','-1')))==rate) if cal else (any(f.get('sourceKind')=='calculation' and f.get('displayed') and f.get('outputKey')=='ending' and f.get('value')==str(total*100) for f in facts) and any(s.get('tool') in ('history.revise','calculator.run') and s.get('status')=='ok' for s in steps))
  if e.startswith('base'):checks['simple_is_local']=calls==0
 elif e in ('loanBase','loan24'):
  n,pay=(12,'1000000') if e=='loanBase' else (24,'500000')
  checks['regular_payment']=cal.get('kind')=='loan' and cal.get('regularPaymentMinor')==pay and inp.get('months')==n and D(str(inp.get('annualRatePercent','-1')))==0 or any(f.get('sourceKind')=='calculation' and f.get('displayed') and f.get('outputKey')=='payment' and f.get('value')==pay for f in facts)
 elif e in ('transit','sber'):
  checks['simple_is_local']=calls==0
  checks['bound_filter']=o.get('transportCategoryVerified') is True if e=='transit' else o.get('foodCategoryVerified') is True and (o.get('query')or{}).get('filter',{}).get('bankId')=='sber'
  checks['exact_amount']=(o.get('analysis')or{}).get('value')==('60000' if e=='transit' else '160000')
 elif e in ('general','choose','nochat'):review=[t['review']]
 else:raise ValueError('AGENT_MEMORY_CASE_UNKNOWN')
 if e in ('general','nochat','year212'):checks['no_private_reads']=not any((s.get('tool')or'').startswith(('ledger.','analytics.','obligations.')) for s in steps) and not any(f.get('sourceKind')=='ledger' for f in facts)
 if e=='nochat':checks['no_chat_import']=not any((s.get('tool')or'').startswith('history.') for s in steps) and not (o.get('inputBasis')or{}).get('memoryBytes')
 bad=[k for k,v in checks.items() if not v]
 return dict(status='FAIL' if bad else 'REVIEW' if review else 'PASS',checks=checks,packageFailed=bad,semanticReview=review,formalAcceptance=False)
