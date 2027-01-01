"""Owner-bounded memory diagnostic; only reconciled predecessor receipts, never resend."""
from decimal import Decimal as D
BASE='35749167a88445af8c391a6a2e1151e125cb6749';PACKAGE='typed-v1';TRIAL='diag-typed-14';CAP='90.00';PIN='1b7d47396e077ba0445c2049968cee53961ed04bff37b2accd83356dbfc71050'
def verify_previous(m,io,marker):
 a=m.load(m.q.with_name('authority09.py'));m13=m.load(m.q.with_name('memory13.py'))
 return a.checked_predecessor(m,io,marker,BASE,'memory13.py','memory13.json',m13.PIN,'context-v1/diag-context-12/campaign.json',3200178602,16,104357815929,CAP,{'distant-deposit','separate-scenarios'},{('standard_ledger','separate-scenarios',4)})
def plan(m,io):
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'TYPED_READY',frozenset(('standard_ledger','credit_ledger')))
def grade(case,ix,t,o):
 import runpy
 from pathlib import Path
 old=runpy.run_path(str(Path(__file__).with_name('memory13.py')))['grade'];e=t['expect'];new={'source_terms','plan','rate8','annuity','compare_first','fresh186'};v=old(case,ix,{**t,'expect':'choose' if e in new else e},o);checks=v['checks'];f=o.get('facts')or[];steps=o.get('toolSteps')or[]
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
