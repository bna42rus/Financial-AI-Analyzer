"""Reconcile a received, billed outcome before retiring an exact old release.
Never starts an old grant and never changes the original campaign journal."""
import fcntl, hashlib,importlib.util,json,os,re,stat,sys
from pathlib import Path
CANDIDATE='e3097890a2c6b248ae8f2e02a1587cfe538567d8'
OLD='5b0f49b6241c7a9bbb42c9f8471511e52d51d9be'
LEGACY='9956ec91ebac3f0f6813c340b4d2c79649739e55735acaa8d683c460193e5bcc'
PENDING='e92b2d6e0ffcff56753844ce4cf4c0356f2feec54cd2a4c0f1626d4212c18cba'
def check(b,code):
 if not b:raise ValueError(code)
def read_json(m,p,n=16384):return json.loads(m.safe_file(p,n))
def exact_journal(m,run,sha,fixture,ev,scenarios,plan,rows):
 wanted=[{'version':'cashneuro-acceptance-journal/1','runId':run,'runnerSha':sha,'deployedSha':sha,'fixtureSha':fixture,'evidenceSha':ev,'planned':plan,'scenarios':scenarios}]
 ended=False
 for r in rows:
  if r['status']=='NOT_RUN':
   check(ended and r.get('requestId') is None,'UNEXPECTED_UNSENT');continue
  check(not ended and r['status'] in ('PASS','FAIL'),'STOP_ORDER_CHANGED')
  base={'case':r['case'],'requestId':r['requestId']}
  wanted.extend([dict(event='request',**base),dict(event='result',status=r['status'],**base)])
  ended=r['status']=='FAIL'
 wanted.append({'event':'runner_exit','outcome':'stopped'})
 b=m.read_worker_journal(run);check(ended and [json.loads(l) for l in b.splitlines()]==wanted,'NATIVE_JOURNAL_CHANGED')
 return m.digest(b)
def close(m,new):
 ctl,pf,db,cfg=m.environment();cases=m.load_catalog(m.ROOT);by={s['id']:s for s in cases}
 owners={ds:m.owner_for(db,pf.dataset_account(ds)) for ds in ('standard_ledger','empty_workspace','goal_history')}
 check(len(set(owners.values()))==3,'SYNTHETIC_OWNERS_NOT_DISTINCT')
 meta=m.STATE/'campaign.json';target=m.STATE/('retired-for-'+CANDIDATE+'.json')
 with os.fdopen(os.open(m.STATE/'lock',os.O_RDWR|os.O_NOFOLLOW),'r+') as lock:
  fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
  with m.native(m.OPS/'scripts/staging-operations/release.py').lock():
   raw=m.safe_file(meta,12_000_000);st=json.loads(raw)
   m.campaign_origins(st);m.verify_known_finished(st,db,owners,cases);m.no_holds(db,owners)
   first,first_cost,oldids=m.carried_budget(db,owners,cases)
   check(st['transfer']==first and first_cost==st['previousSettledAtoms']==1064352400,'CHAIN_CHANGED')
   closed,spent,turns=m.state_summary(st)
   check(spent==1346196800 and len(closed)==4 and len([t for t in turns if t['status'] in ('PASS','FAIL')])==21,'OLD_RESULTS_CHANGED')
   pending=[j for j in st['jobs'] if j['phase']!='finished'];check(len(pending)==1,'OLD_PENDING_CHANGED')
   j=pending[0];run=j['run'];check(m.digest(run.encode())==PENDING and j['phase']=='start_requested','OLD_RUN_CHANGED')
   m.external_overlap(cases,{job['run'] for job in st['jobs']})
   for job in st['jobs']:
    dp=read_json(m,m.STATE/job['run']/'draft.json');ids={v['id'] for v in dp['requests']};check(len(ids)==len(dp['requests']) and not oldids.intersection(ids),'OLD_IDS_CHANGED');oldids.update(ids)
   work=m.STATE/run;f=m.JOBS/run;draft=read_json(m,work/'draft.json');desc=read_json(m,f/'job.json');group=[by[i] for i in j['ids']];ev=st['evidence']
   ids=m.prove_group(st,cases,j,draft,desc,owners,cfg['sourceSha256'],ev)
   check(len(ids)==13 and draft==read_json(m,m.PERMITS/('authorization-'+run+'.json')) and desc==read_json(m,work/('job-'+run+'.json')) and ev==m.digest(m.safe_file(f/'evidence.json'))==m.digest(m.safe_file(m.STATE/'offline.json')),'OLD_NATIVE_SCOPE_CHANGED')
   check(m.command(['/usr/bin/systemctl','show','cashneuro-staging-paid@'+run+'.service','--property=ActiveState','--value']).strip() in (b'inactive',b'failed'),'OLD_WORKER_LIVE')
   status=read_json(m,f/'status.json')
   check(status['runId']==run and status['sha']==OLD and status['phase']=='reconciliation_required' and status['submitted']==12 and status['requests']==13,'OLD_NATIVE_STATUS_CHANGED')
   log=m.safe_file(f/'http.log',8_000_000);txt=log.decode()
   report=m.node_json(m.AUDIT_JS,dict(fixture=group[0]['fixture'],ids=j['ids'],sha=OLD,log=txt,evidence=ev,price=m.validate_price(cfg)))
   rows=m.values(txt,'ACCEPTANCE_CASE ');sent=[r['requestId'] for r in rows if r.get('status') in ('PASS','FAIL')]
   check(len(sent)==len(set(sent))==12 and set(sent)<=set(ids),'OLD_SENT_IDS_CHANGED')
   docs=m.linked_records(db,draft['userId'],run,sent);bills=m.bill_rows(db,run)
   result=new.analyze_job(group,j,draft,ev,txt,report,docs,rows,bills,release=OLD)
   diag=[t for t in result['turns'] if t.get('diagnosticClassification')=='RECEIVED_INVALID_PLAN_SETTLED']
   check(len(diag)==1 and len(bills)==result['calls']==5 and result['spentAtoms']==658532820 and not set(closed).intersection(result['closed']),'OLD_SETTLED_RECEIPT_CHANGED')
   merged={**closed,**result['closed']};passed=sorted(k for k in merged if merged[k]=='PASS')
   check(set(passed)==new.PRIOR_OK and len(merged)==7 and spent+result['spentAtoms']==new.CARRY_ATOMS,'OLD_COVERAGE_CHANGED')
   # Include any misbound row under an authorized ID or unexpected row in this project;
   # all expected joins and owner/project checks have already succeeded in analyze_job.
   sqlids=','.join("'"+i+"'::uuid" for i in ids);project=m.as_text('staging/acceptance/'+run)
   def counts():
    q=f"""SELECT json_build_array((SELECT count(*) FROM finance.analyzer_task_request WHERE id IN ({sqlids}) OR request#>>'{{binding,project}}'={project}),
     (SELECT count(*) FROM finance.assistant_run WHERE request_id IN ({sqlids})),(SELECT count(*) FROM finance.analyzer_message WHERE id IN ({sqlids})),
     (SELECT count(*) FROM commerce.ai_cost_reservation WHERE request_id IN ({sqlids}) OR project_id={project}))"""
    check(json.loads(m.sql(db,q))==[12,12,12,5],'OLD_EXTRA_ADMISSION_OR_COST')
   counts()
   result['nativeLogSha256']=m.digest(log)
   result['nativeJournalSha256']=exact_journal(m,run,OLD,m.PINS[group[0]['fixture']],ev,j['ids'],[r['case'] for r in rows],rows)
   result['originalStatusSha256']=m.digest(m.safe_file(f/'status.json'));archive=work/'verified-received-failure.json'
   if not (m.PERMITS/('paused-'+run)).exists():check(ctl.root_request('paid pause '+run).get('phase')=='paused','OLD_GRANT_STILL_OPEN')
   check(m.safe_file(m.PERMITS/('paused-'+run),16)==b'1\n','OLD_GRANT_STILL_OPEN')
   counts();m.no_holds(db,owners);check(m.safe_cost(m.bill_rows(db,run),draft['userId'],set(ids))==result['spentAtoms'],'OLD_COST_CHANGED')
   if archive.exists():check(read_json(m,archive,12_000_000)==result,'OLD_ARCHIVE_CHANGED')
   else:m.atomic_json(archive,result)
   proof=dict(version='cashneuro-comparison-transfer/1',manifest=m.MANIFEST,oldSha=OLD,nextSha=CANDIDATE,firstTransfer=first,releaseSpentAtoms=940377220,spentAtoms=new.CARRY_ATOMS,heldAtoms=0,
     covered=passed,failed=sorted(k for k in merged if merged[k]=='FAIL'),reconciledRun=run,campaignSha256=m.digest(raw),evidenceSha256=ev,archiveSha256=m.digest(m.safe_file(archive,12_000_000)))
   if target.exists():check(read_json(m,target)==proof,'OLD_TRANSFER_CHANGED')
   else:m.atomic_json(target,proof)
   m.show(dict(priorCampaign='RECONCILED_RETIRED',confirmedTurns=33,completedOnPreviousSha=passed,remainingScenarios=35,previousSpentRub=m.rub(new.CARRY_ATOMS),remainingRub=m.rub(100*10**9-new.CARRY_ATOMS),paidCallsAdded=0))
def main():
 check(os.geteuid()==0,'ROOT_OWNER_REQUIRED')
 here=Path(__file__).absolute();p=here.parent/'legacy.py';q=here.parent/'current.py'
 for node in [*here.parents,here,p,q]:
  st=node.lstat();check(st.st_uid==0 and not st.st_mode&0o022 and (stat.S_ISDIR(st.st_mode) if node in here.parents else stat.S_ISREG(st.st_mode) and st.st_nlink==1),'UNTRUSTED_TOOL')
 check(hashlib.sha256(p.read_bytes()).hexdigest()==LEGACY,'LEGACY_OPERATOR_CHANGED')
 def load(name,path):
  sp=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m);return m
 m=load('legacy',p);new=load('current',q);check((m.SHA,new.SHA,new.PREVIOUS_SHA)==(OLD,CANDIDATE,OLD),'TRANSFER_SHA_CHANGED');close(m,new)
if __name__=='__main__':
 try:main()
 except Exception as e:
  msg=str(e);print(msg if re.fullmatch('[A-Z_0-9]{2,100}',msg) else 'PRIOR_CAMPAIGN_RECONCILIATION_REQUIRED',file=sys.stderr);sys.exit(1)
