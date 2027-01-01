"""Restricted staging diagnostic. Reconcile I11's real charges even though two
outcomes failed quality. A semantic grade never licenses a resend."""
BASE='476ba738c123b358192ba2d5e111d2fae1fb1105';PACKAGE='context-v1';TRIAL='diag-context-12';CAP='45.00';PIN='bf828cdb60d0a83224479d6470566216e43b4f4a851a3d47466ec0f8d5b5fad3'
def verify_previous(m,io,marker):
 a=m.load(m.q.with_name('authority09.py'));i=m.load(m.q.with_name('independent11.py'))
 return a.checked_predecessor(m,io,marker,BASE,'independent11.py','independent11.json',i.PIN,'evidence-v1/diag-evidence-10/campaign.json',7318638465,29,98383303228,CAP,{'edge-of-filter','bank-then-other'})
def plan(m,io):
 import datetime as dt
 from zoneinfo import ZoneInfo
 if not io.file.exists():m.need('2026-10-01'<=dt.datetime.now(ZoneInfo('Europe/Moscow')).date().isoformat()<'2027-10-01','AGENT_CONTEXT_CALENDAR_CHANGED')
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'CONTEXT_READY',frozenset(('standard_ledger','credit_ledger')))
def grade(case,ix,t,o):
 import runpy
 from pathlib import Path
 # Do not apply I11's 12000-ruble fixture oracle to different control amounts.
 inherited={**t,'expect':'registered_calculator'} if t['expect'] in ('deposit_alt','deposit_alt9') else t
 old=runpy.run_path(str(Path(__file__).with_name('independent11.py')))['grade'](case,ix,inherited,o)
 e=t['expect'];ck=old['checks'];cal=o.get('calculation')or{};facts=o.get('facts')or[];st=o.get('toolSteps')or[]
 if e in ('inclusive_food','sber_food'):
  # A link to a similarly sized unrelated fact cannot pass the regression.
  ck['full_local_selector']=bool(o.get('query') and o.get('calls')==0)
 if e in ('deposit_6','deposit_alt','deposit_alt9'):
  want,n,principal,rate={'deposit_6':('1260000',6,'12000','10'),'deposit_alt':('1530000',3,'15000','8'),'deposit_alt9':('1590000',9,'15000','8')}[e]
  if cal:
   inp=cal.get('input')or{}
   from decimal import Decimal as D
   ck['current_calculation_matches']=cal.get('endingMinor')==want and inp.get('months')==n and inp.get('capitalization') is False and D(str(inp.get('principalRubles','-1')))==D(principal) and D(str(inp.get('annualRatePercent','-1')))==D(rate)
  else:
   ck['visible_native_ending']=any(f.get('sourceKind')=='calculation' and f.get('outputKey')=='ending' and f.get('displayed') and f.get('value')==want for f in facts) and any(s.get('tool')=='calculator.run' and s.get('status')=='ok' for s in st)
   ck['no_role_rejection']=not any(i.get('code')=='AGENT_BINDING_ROLE' for i in o.get('actionIssues',[]))
 if e=='model_sber':ck['visible_scoped_result']=any(f.get('sourceKind')=='ledger' and 'сбер' in f.get('scopeLabel','').lower() and 'продукт' in f.get('scopeLabel','').lower() and f.get('displayed') and f.get('value')=='160000' and f.get('period')=={'from':'2026-10-01','through':'2026-10-31'} for f in facts)
 if e=='transit':ck['typed_transport_result']=o.get('transportCategoryVerified') is True and (o.get('analysis') or {}).get('value')=='60000' and (o.get('query')or{}).get('metric')=='expenses'
 bad=[k for k,v in ck.items() if not v]
 return {**old,'status':'FAIL' if bad else old['status'],'packageFailed':bad}
