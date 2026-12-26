"""One-way zero-dispatch closure of the previous release, never launches a job."""
import fcntl, hashlib,importlib.util,json,os,stat,sys
from pathlib import Path
CANDIDATE='5b0f49b6241c7a9bbb42c9f8471511e52d51d9be'
LEGACY='02a1afbbda43b368041727cf4e2aa7d569e23a0752e768b5c9e778e06d3a1969'
OLD='76b1295011de6d0201d6d1fd2c45a6a7bb7a5e93'
EXPECTED=1064352400
# Bind the sole pending incident by hash, not a stored user identifier.
PENDING='ea715b387c766dd118e077d901fcf3902f3dd43e63060c80810a8e1128fd4105'
def check(b,code):
 if not b:raise ValueError(code)
def close(m):
 ctl,pf,db,settings=m.environment();cases=m.load_catalog(m.ROOT)
 wd=m.STATE;meta=wd/'campaign.json';target=wd/('retired-for-'+CANDIDATE+'.json')
 owners={ds:m.owner_for(db,pf.dataset_account(ds)) for ds in ('standard_ledger','empty_workspace','goal_history')}
 check(len(set(owners.values()))==3,'SYNTHETIC_OWNERS_NOT_DISTINCT')
 with os.fdopen(os.open(wd/'lock',os.O_RDWR|os.O_NOFOLLOW),'r+') as lock:
  fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
  st=json.loads(m.safe_file(meta,12_000_000))
  m.campaign_origins(st);m.verify_known_finished(st,db,owners,cases);m.no_holds(db,owners)
  closed,spent,turns=m.state_summary(st);attempted=[x for x in turns if x['status'] in ('PASS','FAIL')]
  check(sum(z=='PASS' for z in closed.values())==1 and sum(z=='FAIL' for z in closed.values())==4 and len(attempted)==14 and sum(x['calls'] for x in attempted)==10 and spent==EXPECTED,'PRIOR_CAMPAIGN_RESULTS_CHANGED')
  m.external_overlap(cases,{j['run'] for j in st['jobs']})
  pending=[j for j in st['jobs'] if j['phase']!='finished'];check(len(pending)==1,'PRIOR_PENDING_SET_CHANGED')
  j=pending[0];run=j['run']
  check(j['phase']=='start_requested' and j.get('retriedPrestart') and m.digest(run.encode())==PENDING,'PRIOR_PENDING_RUN_CHANGED')
  dp=json.loads(m.safe_file(wd/run/'draft.json',16384));folder=m.JOBS/run
  ds=dp['dataset'];ev=m.digest(m.safe_file(wd/'offline.json'))
  check(st['evidence']==ev,'PRIOR_EVIDENCE_CHANGED')
  desc=json.loads(m.safe_file(folder/'job.json',16384));ids=m.prove_group(st,cases,j,dp,desc,owners,settings['sourceSha256'],ev)
  check(len(ids)==7 and dp==json.loads(m.safe_file(m.PERMITS/('authorization-'+run+'.json'),16384)) and desc==json.loads(m.safe_file(wd/run/('job-'+run+'.json'),16384)) and m.digest(m.safe_file(folder/'evidence.json'))==ev,'PRIOR_JOB_CHANGED')
  # The exact legacy service checkpoints before opening the bridge or calling
  # any financial endpoint. A generic failed unit without DB/receipt proof is insufficient.
  controller=m.native(m.OPS/'scripts/staging-operations/release.py')
  with controller.lock():
   if target.exists():
    receipt=json.loads(m.safe_file(target,16384));check(receipt.get('campaignSha256')==m.digest(m.safe_file(meta,12_000_000)),'PRIOR_RETIREMENT_CHANGED')
    # A previous invocation may have already installed a new approved worker.
    check(receipt.get('spentAtoms')==spent and receipt.get('nextSha')==CANDIDATE and receipt.get('pendingRun')==run and receipt.get('oldSha')==OLD,'PRIOR_RETIREMENT_CHANGED')
   else:
    invocation=m.failed_before_worker('cashneuro-staging-paid@'+run+'.service')
    check(ctl.root_request('paid status '+run).get('phase')=='approved','PRIOR_WORKER_STATE_CHANGED')
   m.absent_worker(run);m.empty_admission(db,ids,run);m.no_holds(db,owners)
   if not (m.PERMITS/('paused-'+run)).exists():check(ctl.root_request('paid pause '+run).get('phase')=='paused','PRIOR_PERMIT_STILL_ACTIVE')
   check(m.safe_file(m.PERMITS/('paused-'+run),16)==b'1\n','PRIOR_PERMIT_STILL_ACTIVE')
   m.absent_worker(run);m.empty_admission(db,ids,run)
   if not target.exists():
    receipt=dict(version='cashneuro-campaign-transfer/1',oldSha=OLD,nextSha=CANDIDATE,manifest=m.MANIFEST,spentAtoms=spent,heldAtoms=0,
     completedScenarios=len(closed),attemptedTurns=len(attempted),modelCalls=sum(x['calls'] for x in attempted),pendingRun=run,notDispatched=len(ids),unitInvocation=invocation,
     campaignSha256=m.digest(m.safe_file(meta,12_000_000)),evidenceSha256=ev)
    m.atomic_json(target,receipt)
  m.show(dict(priorCampaign='RETIRED',previousSpentRub=m.rub(spent),remainingRub=m.rub(100*10**9-spent),oldUnsent=len(ids),paidCalls=0))
def main():
 check(os.geteuid()==0,'ROOT_OWNER_REQUIRED')
 here=Path(__file__).absolute();p=here.parent/'legacy.py'
 for node in [*here.parents,here,p]:
  st=node.lstat();check(st.st_uid==0 and not st.st_mode&0o022 and (stat.S_ISDIR(st.st_mode) if node in here.parents else stat.S_ISREG(st.st_mode) and st.st_nlink==1),'UNTRUSTED_TOOL')
 check(hashlib.sha256(p.read_bytes()).hexdigest()==LEGACY,'LEGACY_OPERATOR_CHANGED')
 sp=importlib.util.spec_from_file_location('legacy',p);m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m);check(m.SHA==OLD,'LEGACY_SHA_CHANGED');close(m)
if __name__=='__main__':
 try:main()
 except Exception as e:
  import re
  msg=str(e);print(msg if re.fullmatch('[A-Z_0-9]{2,100}',msg) else 'PRIOR_CAMPAIGN_RECONCILIATION_REQUIRED',file=sys.stderr);sys.exit(1)
