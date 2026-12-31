# Evidence diagnostics use the unchanged bounded native executor and closed prior receipts.
BASE='6a68929e5fc22dc866ba8d3854ab443b1d07c41a';PACKAGE='evidence-v1';TRIAL='diag-evidence-10';CAP='42.00';PIN='9d61b2d6293ebbc7e678a99ce3321f3028d6515d03b07412d21e061d969b161f'
def verify_previous(m,io,marker):
 a=m.load(m.q.with_name('authority09.py'))
 return a.checked_predecessor(m,io,marker,BASE,'authority09.py','authority09.json',a.PIN,'route-v1/diag-route-08/campaign.json',2757647100,14,89278704124,CAP)
def plan(m,io):
 return m.load(m.q.with_name('authority09.py')).run_registered(m,io,PACKAGE,TRIAL,CAP,PIN,verify_previous,'EVIDENCE_READY')
def grade(case,ix,t,o):
 e=t['expect'];a=o.get('answer')or'';steps=o.get('toolSteps')or[];facts=o.get('facts')or[];calls=o.get('calls')
 checks={'original':o.get('question')==t['text'],'reconciled':o.get('state')=='reconciled' and o.get('status') in ('completed','partial','ambiguous') and bool(a.strip()),'bounded':type(calls)is int and 0<=calls<=3,'no_write_or_web':o.get('hasProposal') is False and not any(s.get('publicTransfers') for s in steps)}
 if e=='single':checks['server_only_exact']=calls==0 and o.get('transportCategoryVerified') is True and (o.get('analysis')or{}).get('value')=='60000' and (o.get('query')or{}).get('filter',{}).get('from')=='2026-10-01' and (o.get('query')or{}).get('filter',{}).get('through')=='2026-10-31'
 if e in ('general','denied'):checks['no_private_reads']=not any(s.get('tool','').startswith(('ledger.','analytics.','obligations.','history.')) for s in steps) and not any(f.get('sourceKind')=='ledger' for f in facts)
 if e=='denied':checks['server_provided_exact_reason']=(o.get('inputBasis')or{}).get('scopeReason')=='no_exact_visible_match'
 if e=='compound':checks['did_not_discard_advice']=type(calls)is int and calls>0
 if e=='flow':checks['both_scoped_measures']=all(any(f.get('outputKey')==k and f.get('value')==v and f.get('displayed') for f in facts) for k,v in [('monthly_net_flow','17450000'),('monthly_net_flow_minimum','16950000')])
 if e=='groups':checks['visible_groups_and_total']=all(n in ''.join(a.split()) for n in ('6100','4000','1000','600','500'))
 bad=[k for k,v in checks.items() if not v];review=[] if e=='single' else ['read_meaning_and_utility']
 return dict(status='FAIL' if bad else 'REVIEW' if review else 'PASS',checks=checks,packageFailed=bad,semanticReview=review,formalAcceptance=False)
