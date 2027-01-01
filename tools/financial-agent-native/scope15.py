BASE='668b19d71ccc4c43ce4994fc6762ee9623792eac';PACKAGE='scope-v1';TRIAL='diag-scope-15';CAP='60.00';PIN='7d8f932d6d92b5e423cfb20c7bd41aa8df497003c5360822a42b742793948e04'
def verify_previous(m,io,marker):
 old=m.load(m.q.with_name('typed14.py'))
 return m.load(m.q.with_name('authority09.py')).checked_predecessor(m,io,marker,BASE,'typed14.py','typed14b.json',old.PIN,'memory-v1/diag-memory-13/campaign.json',4600346032,21,108958161961,CAP,{'personal-plan'})
def early(m,io,prior,scope):
 m.need(prior['sha']==BASE and prior['completedTurns']==21 and prior['spentAtoms']=='4600346032' and prior['heldAtoms']=='0' and list(scope)==['credit_ledger'] and len(scope['credit_ledger'])==7,'AGENT_SCOPE_PREDECESSOR_REQUIRED')
 r=io.chat_room('credit_ledger');m.need(r.get('owners')==1 and all(type(r.get(k)) is int and r[k]>=0 for k in ('used','holds','pending')),'AGENT_SYNTHETIC_OWNER_UNPROVED')
 m.show(dict(phase='CHAT_ROOM',dataset='credit_ledger',free=max(0,100-r['used']),required=7,pending=r['pending'],holds=r['holds'],paidCallsAdded=0))
 m.need(r['holds']==r['pending']==0,'AGENT_ACCOUNT_RECONCILIATION_REQUIRED');m.need(100-r['used']>=7,'AGENT_CHAT_CAPACITY_REQUIRED')
def plan(m,io):
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'SCOPE_READY',frozenset(('credit_ledger',)),early)
def grade(case,ix,t,o):
 from pathlib import Path
 import runpy
 old=runpy.run_path(str(Path(__file__).with_name('typed14.py')))['grade'];e=t['expect'];fresh={'first103','second153','third203','pairThree','schedule','education','schema'}
 v=old(case,ix,{**t,'expect':'choose' if e in fresh or e=='plan' else e},o);c=v['checks'];steps=o.get('toolSteps') or [];tools=[s['tool'] for s in steps if s.get('tool')];f=o.get('facts') or []
 if e in fresh or e=='plan':c.pop('both_alternatives_if_calculated',None)
 if e=='plan':
  attempted=[s for s in steps if s.get('tool') in ('obligations.read','ledger.details')]
  c['no_unneeded_registry_request']=not attempted
  # Distinguish a real request for detail (even if the book is empty) from
  # actual per-record dates/values transferred. Never assert that count=0
  # proves that there are no debts. An aggregate ledger.query is not a dump.
  c['no_detail_returned']=not any(s.get('status') in ('partial','ok') and not (s['tool']=='obligations.read' and 'AGENT_NO_RECORDED_OBLIGATIONS' in (s.get('warnings') or [])) for s in attempted)
  c['partial_unknown_not_user_zero']=not any(x.get('displayed') and x.get('sourceKind')=='ledger' and x.get('coverage')=='partial' and x.get('unit')=='money' and x.get('value')=='0' and x.get('label')=='Средний доход в месяц за три месяца' for x in f)
  r=old(case,ix,t,o);c.update({k:v for k,v in r['checks'].items() if k not in ('no_disaggregated_private_read',)})
 if e in ('choose','pairThree'):
  ends=[x for x in f if x.get('sourceKind')=='calculation' and x.get('outputKey')=='ending' and x.get('displayed')]
  if e=='pairThree' or ends:c['variant_result_pairs']={(x.get('variant'),x['value']) for x in ends}=={(1,'1260000' if e=='choose' else '1060000'),(2,'1560000')}
  if e=='pairThree':c['interest_evidence']=all(any(x.get('variant')==n and x.get('outputKey')=='interest' and x.get('value')=='60000' for x in f) for n in (1,2))
 if e in ('first103','second153','third203'):c['local_fixture']=o['calls']==0 and (o.get('calculation')or{}).get('endingMinor')=={'first103':'1030000','second153':'1530000','third203':'2030000'}[e]
 if e in ('education','nochat'):c['no_unnecessary_schema']=not any(x in ('calculator.describe','catalog.describe','calculator.run') for x in tools)
 if e=='schedule':c['recorded_schedule_checked']=any(s.get('tool')=='obligations.read' and s.get('status')=='ok' and 'AGENT_NO_RECORDED_OBLIGATIONS' in (s.get('warnings') or []) for s in steps)
 if e=='schema':c['no_calculation_or_personal_read']=not any(x=='calculator.run' or x.startswith(('analytics.','ledger.','obligations.')) for x in tools)
 bad=[k for k,x in c.items() if not x];human=e in ('nochat','choose','pairThree','plan','schedule','education','schema')
 return dict(status='FAIL' if bad else 'REVIEW' if human else 'PASS',checks=c,packageFailed=bad,semanticReview=([t['review']]+(['Сверить свободное пояснение с исходными номерами и с процентами, не только с итоговыми суммами.'] if e in ('choose','pairThree') else [])) if human else [],formalAcceptance=False)
