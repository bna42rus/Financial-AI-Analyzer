#!/usr/bin/python3
"""Read-only inventory or owner-operated, resumable preparation of native weak-only jobs.
Never the model client: every live request is made by the installed original worker.
"""
import argparse
import contextlib
import datetime as dt
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile
import time
import uuid
from decimal import Decimal

PREVIOUS_SHA='5b0f49b6241c7a9bbb42c9f8471511e52d51d9be'
SHA='e3097890a2c6b248ae8f2e02a1587cfe538567d8'
CARRY_ATOMS=2004729620
PACK='public-model-dialogues-v1'
ROOT=Path('/srv/cashneuro/staging/backend-releases')/SHA
OPS=Path('/usr/local/lib/cashneuro-staging-operations-v1')
JOBS=Path('/var/lib/cashneuro-staging-promotion/paid')
PERMITS=Path('/etc/cashneuro-analyzer-acceptance')
STATE=Path('/var/lib/cashneuro-native-model-dialogues')/SHA
ACCOUNTING=Path('/etc/cashneuro/ai/assistant-staging.json')
ENV={'PATH':'/usr/sbin:/usr/bin:/sbin:/bin','LANG':'C.UTF-8'}
EACH=2225201920
PER_TURN=3*EACH
MODEL='openai/gpt-oss-120b'
PINS={
 'empty-calculators-and-routes':'fd2797cd8f24ad3241fa8ce20edf9ac4e0e989ccb70d01d3cae28551c6941a48',
 'standard-ledger-model-routes':'94ecf6058c2c00cf1d34d2684fd05fea9c42bffce81e1310dcd3f2a3b0c286dd',
 'empty-advanced-dialogues':'2edbff70133cd53b4a56fcec8018224e3d216cbc2f825e07fab3ac9f0f9868eb',
 'empty-goal-advice':'c6527548eb1118df348725c6909ee774fda30e31284e41aaa5ccf7a51aabfea1',
 'goal-history-advice':'fe55bbc39632d92dfab968341a9d4ffb28dfb815501a12a9d8fb035fcc3f5e79'}
MANIFEST='257dc358f8e12ebdbf246747c097d7f7cd9487514e5cd28ba8352a7dfb32c110'
def require(ok,code):
    if not ok: raise ValueError(code)
def show(v):print(json.dumps(v,ensure_ascii=False,separators=(',',':')),flush=True)
def digest(b):return hashlib.sha256(b).hexdigest()
def rub(a):return str(Decimal(a)/10**9)
def bounded(x):return type(x) is int and x>=0
def capvalue(v):
    require(isinstance(v,str) and re.fullmatch(r'[0-9]{1,4}(?:\.[0-9]{1,9})?',v),'EXPLICIT_CAP_REQUIRED')
    n=int(Decimal(v)*10**9);require(PER_TURN<=n<=1000*10**9,'CAMPAIGN_CAP_OUT_OF_RANGE');return n
def native(path):
    sp=importlib.util.spec_from_file_location(path.stem.replace('-','_'),path);m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m);return m
def command(args,stdin=None,timeout=60,ok=(0,),cwd='/'):
    v=subprocess.run(args,input=stdin,capture_output=True,env=ENV,timeout=timeout,cwd=cwd)
    if v.returncode not in ok:
        codes=re.findall(rb'(?m)^(?:Error: )?((?:STAGING_|ACCEPTANCE_|OFFLINE_|BENCH_|PREFLIGHT_|ROUTING_)[A-Z_0-9]{2,100})\s*$',v.stderr[-5000:])
        raise ValueError(codes[-1].decode() if codes else 'NATIVE_COMMAND_FAILED')
    require(len(v.stdout)<=20_000_000,'NATIVE_OUTPUT_LIMIT');return v.stdout
def load_catalog(root):
    cases=[];manifest=[]
    for f,h in PINS.items():
        raw=(root/'docs/architecture/analyzer-v2/fixtures'/(f+'.json')).read_bytes()
        require(digest(raw)==h,'REGISTERED_FIXTURE_CHANGED');v=json.loads(raw)
        require(v['corpus']=='public_dev' and not v.get('execution') and v['id']==f,'REGISTERED_SCOPE_INVALID')
        for s in v['scenarios']:
            ts=s['turns']
            if not any(t['route']!='server' for t in ts) or (v['dataSet']=='standard_ledger' and len(ts)==1):continue
            require(all(any(c['path']=='answer.proposal' and c['op']=='absent' for c in t['checks']) and not any(k in t for k in ('proposalOracle','revisionMutation','transportFault','replayFault')) for t in ts),'NO_WRITE_PROOF_REQUIRED')
            cases.append({'fixture':f,'dataset':v['dataSet'],'id':s['id'],'turns':ts})
            manifest.append([f,h,s['id'],len(ts)])
    require(len(cases)==40 and len({c['id'] for c in cases})==40 and sum(len(c['turns']) for c in cases)==159
        and digest(json.dumps(manifest,separators=(',',':')).encode())==MANIFEST,'CAMPAIGN_MANIFEST_CHANGED')
    # Start with open financial dialogues, not the two short historical routing probes.
    order=['empty-advanced-dialogues','goal-history-advice','empty-goal-advice','standard-ledger-model-routes','empty-calculators-and-routes']
    return sorted(cases,key=lambda c:order.index(c['fixture']))
def next_job(cases,closed,remaining):
    pending=[s for s in cases if s['id'] not in closed]
    maxturns=min(25,remaining//PER_TURN)
    if not pending:return []
    eligible=[s for s in pending if len(s['turns'])<=maxturns]
    if SHA!=PREVIOUS_SHA:
        prior={ds:sum(c['id'] in closed for c in cases if c['dataset']==ds) for ds in ('empty_workspace','standard_ledger','goal_history')}
        eligible.sort(key=lambda c:prior[c['dataset']])
    first=next(iter(eligible),None)
    require(first is not None,'NEXT_WHOLE_DIALOGUE_WORST_CASE_EXCEEDS_BALANCE')
    job=[];size=0
    for s in pending:
        n=len(s['turns'])
        if s['fixture']==first['fixture'] and n+size<=maxturns:
            job.append(s);size+=n
    return job
def planned(cases,limit):
    closed=set();groups=[]
    while len(closed)<len(cases):
        job=next_job(cases,closed,limit);groups.append(job);closed.update(s['id'] for s in job)
    return groups
def summary(cases,limit=None):
    v={'package':PACK,'activeSha':SHA,'manifestSha256':MANIFEST,'scenarios':len(cases),'turns':sum(len(s['turns']) for s in cases),
       'originalPredicates':sum(len(t['checks']) for s in cases for t in s['turns']),'dialogues':sum(len(s['turns'])>1 for s in cases),'modelExpectedTurns':sum(t['route']!='server' for s in cases for t in s['turns']),
       'fixtureCounts':{f:{'scenarios':sum(s['fixture']==f for s in cases),'turns':sum(len(s['turns']) for s in cases if s['fixture']==f)} for f in PINS},
       'weakModelOnly':MODEL,'mandatoryProviderCalls':0,'maxPerTurn':3,'oneFullReserveRub':rub(EACH),'oneWholeTurnMaxRub':rub(PER_TURN),
       'allTurnsAbsoluteUpperRub':rub(159*PER_TURN),'paidCalls':0,'chatDeletion':False,'originalOracles':True,'formalAcceptance':False}
    if limit:v.update(campaignCapRub=rub(limit),jobsIfZeroCost=len(planned(cases,limit)) if limit>=9*PER_TURN else None)
    return v
def safe_file(path,maxsize=16_000_000,root=True):
    with os.fdopen(os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as f:
        st=os.fstat(f.fileno());require(stat.S_ISREG(st.st_mode) and st.st_nlink==1 and 0<st.st_size<=maxsize and (not root or st.st_uid==0 and not st.st_mode&0o022),'UNTRUSTED_EVIDENCE_FILE')
        b=f.read(maxsize+1);require(len(b)==st.st_size,'EVIDENCE_SIZE_CHANGED');return b
def atomic_json(path,v):
    raw=json.dumps(v,sort_keys=True,ensure_ascii=False).encode()+b'\n';require(len(raw)<=12_000_000,'CAMPAIGN_JOURNAL_CAPACITY_REQUIRED')
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        tmp=Path(f.name);os.fchmod(f.fileno(),0o600);f.write(raw);f.flush();os.fsync(f.fileno())
    try:os.replace(tmp,path);fd=os.open(path.parent,os.O_RDONLY|os.O_DIRECTORY);os.fsync(fd);os.close(fd)
    finally:tmp.unlink(missing_ok=True)
def validate_price(settings):
    p=settings['cost']['price'];require(settings.get('realm')=='staging/finance' and settings.get('monthly',{}).get('version')=='cashneuro-staging-monthly/3'
      and p.get('currency')=='RUB' and p.get('version')=='cloud-261015-oss120' and (p.get('inputRubPerMillion'),p.get('outputRubPerMillion'))==('15.86','61'),'PRICE_OR_REALM_CHANGED')
    return p
# One already-observed, rejected-before-admission native attempt. This does not
# grant automatic retry rights for any other run, exception, or missing receipt.
REJECT_RUN_HASH='695b641fab72363c0d819e2c75ecadd54da396e33bdcfb10b37d97f32d0345db'
REJECT_REQUEST_HASH='abea21ee73c8337cca5e06c69e9ae8ccbad0703c399728ad3ba3081487786f60'
FIXTURE_ZONE='Europe/Moscow'
def verify_rejection(draft,descriptor,journal,log,status,group,owner,evidence,source):
    run=draft['runId'];first=draft['requests'][0]['id'];fixture='empty-advanced-dialogues'
    require(str(uuid.UUID(run))==run and digest(run.encode())==REJECT_RUN_HASH and digest(first.encode())==REJECT_REQUEST_HASH,'OLD_ATTEMPT_ID_CHANGED')
    ps=paired(group);names=[s['id']+'-t'+str(i).zfill(2) for s,i,t in ps]
    scenarios=[s['id'] for s in group];reqs=draft['requests'];ids=[r['id'] for r in reqs]
    require(draft.get('version')=='cashneuro-staging-acceptance-authorization/1' and draft.get('runId')==run and draft['dataset']=='empty_workspace' and draft['userId']==owner
      and draft['sourceSha256']==source and draft['quoteAtoms']==str(14*PER_TURN) and len(ids)==len(set(ids))==len(ps)==14 and ids[0]==first
      and all(str(uuid.UUID(i))==i for i in ids) and [r['questionSha256'] for r in reqs]==[digest_request(t['text']) for s,i,t in ps],'OLD_PERMIT_CHANGED')
    require(descriptor=={'version':'cashneuro-staging-acceptance-job/1','runId':run,'sha':SHA,'fixture':fixture,'scenarios':scenarios,'evidenceSha256':evidence,'corpus':'public_dev','fixtureSha256':PINS[fixture]},'OLD_PLAN_CHANGED')
    require(status.get('runId')==run and status.get('sha')==SHA and status.get('phase')=='reconciliation_required' and status.get('requests')==14 and status.get('submitted')==1
       and all(str(n)=='0' for n in status.get('billing',{}).values()),'OLD_CHECKPOINT_CHANGED')
    require(journal==[{'version':'cashneuro-acceptance-journal/1','runId':run,'runnerSha':SHA,'deployedSha':SHA,'fixtureSha':PINS[fixture],'evidenceSha':evidence,'planned':names,'scenarios':scenarios},
      {'event':'request','case':names[0],'requestId':first},{'event':'runner_exit','outcome':'stopped'}],'OLD_NATIVE_JOURNAL_CHANGED')
    rows=values(log,'ACCEPTANCE_CASE ')
    require(len(rows)==len(names) and [r.get('case') for r in rows]==names and all(r.get('runId')==run for r in rows)
      and rows[0].get('status')=='BLOCKED' and rows[0].get('requestId')==first and rows[0].get('reason')=='REQUEST_OR_RECEIPT_INCOMPLETE'
      and all(r.get('status')=='NOT_RUN' and r.get('reason')=='BATCH_INCOMPLETE' and r.get('requestId') is None for r in rows[1:])
      and all(r.get('calls') is None and r.get('spentAtoms') is None and r.get('heldAtoms') is None for r in rows),'OLD_TRANSCRIPT_CHANGED')
    lines=log.splitlines()
    require(log.endswith('\n') and [l for l in lines if re.fullmatch('[A-Z][A-Z_0-9]+',l)]==['ASSISTANT_TIMEZONE_REQUIRED','COST_DIAGNOSTIC_FAILED']
      and lines[-2:]==['ACCEPTANCE_RELEASE_POSTCHECK '+SHA,'ACCEPTANCE_RUNNER_EXIT 1'] and not any(l.startswith('STOP: ') for l in lines),'UNPROVED_TIMEZONE_REJECTION')
    return ids

def read_worker_journal(run):
    # Read only one regular private file from this stopped worker, without
    # following unprivileged directory entries or returning stored account data.
    import pwd
    uid=pwd.getpwnam('cashneuro-acceptance-runner').pw_uid
    base=Path('/var/lib/cashneuro-staging-paid-workers')
    require(uid>0 and all(p.lstat().st_uid==0 and stat.S_ISDIR(p.lstat().st_mode) and not p.lstat().st_mode&0o022 for p in (base,*base.parents)),'UNTRUSTED_WORKER_ROOT')
    fd=os.open(base/run,os.O_DIRECTORY|os.O_NOFOLLOW)
    try:
        s=os.fstat(fd);require(s.st_uid==uid and not s.st_mode&0o077,'UNTRUSTED_WORKER_DIR')
        with os.fdopen(os.open(run+'.jsonl',os.O_RDONLY|os.O_NONBLOCK|os.O_NOFOLLOW,dir_fd=fd),'rb') as f:
            s=os.fstat(f.fileno());require(s.st_uid==uid and stat.S_ISREG(s.st_mode) and s.st_nlink==1 and not s.st_mode&0o077 and 0<s.st_size<=131072,'UNTRUSTED_WORKER_JOURNAL')
            b=f.read(131073);require(len(b)==s.st_size and b.endswith(b'\n'),'INCOMPLETE_WORKER_JOURNAL')
            return b
    finally:os.close(fd)

def empty_admission(db,ids,run):
    # Check every permitted UUID, including a misbound owner/project; no names,
    # balances or user data are queried across accounts. One read-only snapshot.
    require(ids and len(ids)==len(set(ids)) and all(str(uuid.UUID(i))==i for i in ids),'INVALID_PERMIT_IDS')
    k=','.join("'"+i+"'::uuid" for i in ids);p=as_text('staging/acceptance/'+run)
    q=f"""SELECT json_build_array(
       (SELECT count(*) FROM finance.analyzer_task_request WHERE id IN ({k}) OR request#>>'{{binding,project}}'={p}),
       (SELECT count(*) FROM finance.assistant_run WHERE request_id IN ({k})),
       (SELECT count(*) FROM finance.analyzer_message WHERE id IN ({k})),
       (SELECT count(*) FROM commerce.ai_cost_reservation WHERE request_id IN ({k}) OR project_id={p}))"""
    require(json.loads(sql(db,q))==[0,0,0,0],'OLD_ADMISSION_OR_COST_NOT_EMPTY')

def close_rejected_timezone(st,meta,ctl,db,group,owner,evidence,source):
    require(st['cap']==100*10**9 and len(st['jobs'])==1 and st.get('evidence')==evidence,'ORIGINAL_CAMPAIGN_REQUIRED')
    j=st['jobs'][0];run=j['run']
    require(digest(run.encode())==REJECT_RUN_HASH and j['phase']=='start_requested' and j['quote']==14*PER_TURN and j['ids']==[s['id'] for s in group],'ORIGINAL_PENDING_JOB_REQUIRED')
    work=STATE/run;folder=JOBS/run
    draft=json.loads(safe_file(work/'draft.json',16384));descriptor=json.loads(safe_file(folder/'job.json',16384))
    require(draft==json.loads(safe_file(PERMITS/('authorization-'+run+'.json'),16384)) and descriptor==json.loads(safe_file(work/('job-'+run+'.json'),16384))
      and digest(safe_file(folder/'evidence.json'))==evidence,'OLD_JOB_FILES_CHANGED')
    status=json.loads(safe_file(folder/'status.json',8192));log=safe_file(folder/'http.log',8_000_000)
    require(command(['/usr/bin/systemctl','show','cashneuro-staging-paid@'+run+'.service','-p','ActiveState','--value']).strip() in (b'inactive',b'failed'),'OLD_WORKER_STILL_LIVE')
    b=read_worker_journal(run);journal=[json.loads(l) for l in b.splitlines()]
    ids=verify_rejection(draft,descriptor,journal,log.decode(),status,group,owner,evidence,source)
    empty_admission(db,ids,run)
    require(ctl.root_request('paid pause '+run).get('phase')=='paused' and safe_file(PERMITS/('paused-'+run),16)==b'1\n','OLD_GRANT_STILL_OPEN')
    empty_admission(db,ids,run)
    proof={'version':'native-timezone-preclaim-rejection/1','run':run,'request':ids[0],'nativeJournalSha256':digest(b),'nativeLogSha256':digest(log),
       'requestCount':len(ids),'nativeSubmitted':1,'rejectedBeforeClaim':1,'settledRub':'0','heldRub':'0','modelCalls':0,'oldPermitPaused':True}
    atomic_json(work/'closed-timezone-rejection.json',proof)
    j.update(phase='finished',result={'closed':{},'turns':[],'spentAtoms':0,'calls':0,'nativeLogSha256':digest(log),'preclaimRejection':proof})
    atomic_json(meta,st);show({'previousAttempt':proof})

def owner_zone(db,owner):
    v=json.loads(sql(db,"SELECT COALESCE((SELECT to_json(timezone) FROM finance.assistant_profile WHERE user_id="+as_text(owner)+"),'null'::json)"))
    if v is not None:
        from zoneinfo import ZoneInfo
        require(isinstance(v,str) and len(v)<=128,'INVALID_SAVED_TIMEZONE')
        try:ZoneInfo(v)
        except (ValueError,KeyError):raise ValueError('INVALID_SAVED_TIMEZONE') from None
    return v

def initialize_fixture_zone(pf,db,dataset,owner,session=None,profile_post=None):
    require(dataset in ('empty_workspace','standard_ledger','goal_history') and pf.active_sha()==SHA,'SYNTHETIC_DATASET_OR_SHA_CHANGED')
    acc=pf.dataset_account(dataset);require(owner_for(db,acc)==owner,'SYNTHETIC_OWNER_CHANGED')
    if owner_zone(db,owner) is not None:return 'existing_preserved'
    # Reuse the stock narrow staging login. The extra endpoint accepts ONLY the
    # same insert-only initialization used by ServerFinance; no arbitrary route,
    # host, owner override, financial data, analyzer dispatch, or auth headers.
    sess=session or native(ROOT/'scripts/staging-ledger-diagnostic.py').Session()
    def init():
        import http.client
        c=http.client.HTTPConnection('127.0.0.1',3000,timeout=15)
        try:
            c.request('POST','/finance/profile',json.dumps({'timezone':FIXTURE_ZONE,'initialize':True}).encode(),
                {'Origin':'https://test.cashneuro.ru','Content-Type':'application/json','Cookie':'; '.join(f'{k}={v}' for k,v in sess.cookies.items())})
            resp=c.getresponse();data=resp.read(4097)
            require(resp.status==200 and len(data)<=4096,'FIXTURE_PROFILE_INIT_REJECTED')
            return json.loads(data)
        finally:c.close()
    try:
        h=sess.request('/health');require(h.get('status')=='ok' and h.get('profile')=='finance' and h.get('analyzerNext')=='all-staging','STAGING_HEALTH_REQUIRED')
        auth=sess.request('/auth/sign-in/email',{'email':acc['email'],'password':acc['password']})
        s=sess.request('/session');require(auth.get('status')=='authenticated' and s.get('scope')=='active' and 'finance' in s.get('capabilities',[]) and s.get('email','').lower()==acc['email'].lower(),'WRONG_SYNTHETIC_SESSION')
        require(owner_for(db,acc)==owner and pf.active_sha()==SHA,'SYNTHETIC_OWNER_CHANGED')
        # A concurrent explicit selection wins, just like in the website.
        saved=(profile_post or init)()
        require(isinstance(saved.get('timezone'),str) and owner_zone(db,owner)==saved['timezone'],'TIMEZONE_READBACK_REQUIRED')
        return 'initialized' if saved['timezone']==FIXTURE_ZONE else 'concurrent_choice_preserved'
    finally:
        if sess.cookies:sess.request('/auth/sign-out',{})


def owner_for(db,account):
    e=account['email'].lower().encode().hex()
    u=db.run(['/usr/bin/docker','exec','-i',db.database(),'sh','-c','exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'],
      "BEGIN READ ONLY; SET LOCAL statement_timeout='5s'; SELECT user_id FROM commerce.account_directory WHERE status='active' AND lower(email)=convert_from(decode('"+e+"','hex'),'UTF8'); ROLLBACK;").strip()
    require(re.fullmatch(r'[A-Za-z0-9_-]{1,256}',u),'SYNTHETIC_OWNER_UNPROVED');return u
def sql(db,q):
    return db.run(['/usr/bin/docker','exec','-i',db.database(),'sh','-c','exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'],
      "BEGIN READ ONLY; SET LOCAL statement_timeout='10s'; "+q+"; ROLLBACK;").strip()
def as_text(s):return "convert_from(decode('"+s.encode().hex()+"','hex'),'UTF8')"
def offline_root():
    p=Path('/var/lib')/('cashneuro-staging-tests-'+SHA);real=p.resolve()
    require(real in (p,Path('/var/lib/private')/p.name),'OFFLINE_PATH_CHANGED')
    return real
def pick_evidence(ctl):
    status=ctl.root_request('offline status '+SHA);require(status.get('phase')=='passed' and status.get('checks')==2220,'OFFLINE_CURRENT_SHA_REQUIRED')
    root=offline_root()
    # systemd DynamicUser owns its own report, not any other release's.
    fs=[f for f in root.glob('*/http.evidence.json') if re.fullmatch('[a-f0-9]{64}',f.parent.name) and not f.parent.is_symlink()]
    matching=[]
    for f in fs:
        b=safe_file(f,root=False);v=json.loads(b)
        if v.get('commit')==SHA and v.get('planned')==2220 and v.get('status')=='PASS':matching.append((f.stat().st_mtime_ns,b))
    require(matching,'NO_CURRENT_OFFLINE_REPORT');return max(matching,key=lambda a:a[0])[1]
JS=r"""
import {loadPublicAcceptanceFixtures} from './scripts/analyzer-v2-coverage.mjs';
import {verifyOfflineAcceptanceEvidence} from './scripts/analyzer-offline-evidence.mjs';
import {selectAcceptanceScenarios,assertRegisteredPublicAcceptanceFixture} from './scripts/analyzer-acceptance-fixture.ts';
import {acceptanceBatchQuote,parseStagingAcceptancePermit,acceptanceQuestionHash} from './apps/api/src/analyzer-staging-acceptance-authorization.ts';
import {assistantRuntimeManifest} from './apps/api/src/analyzer-assistant-manifest.ts';
import {createHash,randomUUID} from 'node:crypto';import {readFileSync} from 'node:fs';
const x=JSON.parse(readFileSync(0,'utf8')),F=await loadPublicAcceptanceFixtures();
verifyOfflineAcceptanceEvidence(F,x.evidence,x.sha);
if(!x.fixture){console.log(JSON.stringify({ok:true,planned:x.evidence.planned}));}
else{
 const f=selectAcceptanceScenarios(F.find(f=>f.id===x.fixture),x.ids);assertRegisteredPublicAcceptanceFixture(f,F);
 if(f.execution||f.corpus!=='public_dev'||f.sha256!==x.fixtureHash||f.dataSet!==x.dataset)throw Error('DRAFT_SCOPE');
 const source=(await assistantRuntimeManifest()).sourceSha256;if(source!==x.source)throw Error('RUNTIME_CHANGED');
 const requests=f.scenarios.flatMap(s=>s.turns.map(t=>({id:randomUUID(),questionSha256:acceptanceQuestionHash(t.text)})));
 const draft=parseStagingAcceptancePermit({version:'cashneuro-staging-acceptance-authorization/1',runId:randomUUID(),userId:x.owner,sourceSha256:source,dataset:f.dataSet,startsAt:new Date(Date.now()-1000).toISOString(),expiresAt:new Date(Date.now()+3600e3).toISOString(),quoteAtoms:String(acceptanceBatchQuote(requests.length,{price:x.price,inputTokens:131072,outputTokens:2400},'weak_only')),requests});
 console.log(JSON.stringify(draft));
}"""
def gate(evidence,**kwargs):
    return node_json(JS,{'evidence':json.loads(evidence),'sha':SHA,**kwargs})
def digest_request(text):
    # All selected public originals are already clean. Verify against native TS hashes too.
    return digest(text.encode())
def paired(scenarios):
    return [(s,i,t) for s in scenarios for i,t in enumerate(s['turns'],1)]
def make_job(cases,settings,owner,evidence,dir):
    ids=[s['id'] for s in cases];f=cases[0]['fixture'];ds=cases[0]['dataset'];ps=paired(cases)
    p=gate(evidence,fixture=f,ids=ids,fixtureHash=PINS[f],dataset=ds,owner=owner,source=settings['sourceSha256'],price=validate_price(settings))
    require(p['userId']==owner and p['dataset']==ds and p['sourceSha256']==settings['sourceSha256'] and int(p['quoteAtoms'])==len(ps)*PER_TURN and
      [r['questionSha256'] for r in p['requests']]==[digest_request(t['text']) for _,_,t in ps] and len(set(r['id'] for r in p['requests']))==len(ps),'NATIVE_DRAFT_CHANGED')
    run=str(uuid.UUID(p['runId']));folder=dir/run;folder.mkdir(mode=0o700)
    job={'version':'cashneuro-staging-acceptance-job/1','runId':run,'sha':SHA,'fixture':f,'scenarios':ids,'evidenceSha256':digest(evidence),'corpus':'public_dev','fixtureSha256':PINS[f]}
    atomic_json(folder/'draft.json',p);atomic_json(folder/('job-'+run+'.json'),job)
    return {'run':run,'ids':ids,'quote':int(p['quoteAtoms']),'phase':'draft'}

AUDIT_JS=r"""
import {loadPublicAcceptanceFixtures} from './scripts/analyzer-v2-coverage.mjs';
import {liveAcceptanceEvidence} from './scripts/analyzer-live-evidence.mjs';
import {selectAcceptanceScenarios} from './scripts/analyzer-acceptance-fixture.ts';
import {routingLedgerSafe,stopsRoutingRun} from './scripts/analyzer-routing-selection.ts';
import {readFileSync} from 'node:fs';
const x=JSON.parse(readFileSync(0,'utf8')),F=await loadPublicAcceptanceFixtures(),f=selectAcceptanceScenarios(F.find(f=>f.id===x.fixture),x.ids);
const out=liveAcceptanceEvidence(f,x.log,{runnerSha:x.sha,deployedSha:x.sha,offlineEvidenceSha:x.evidence,modelMode:'weak_only'});
const rows=x.log.split(/\r?\n/u).filter(l=>l.startsWith('ACCEPTANCE_CASE ')).map(l=>JSON.parse(l.slice(16)));
if(rows.some(r=>['PASS','FAIL'].includes(r.status)&&(!routingLedgerSafe(r,false,x.price)||stopsRoutingRun(r.code)||r.replayed!==false||r.billingChecked!==true||r.checks?.billing!==true)))throw Error('UNSAFE_RECEIPT');
console.log(JSON.stringify(out));"""
def node_json(js,obj):
    return json.loads(command(['/usr/bin/unshare','--net','--','/usr/sbin/runuser','-u','cashneuro-acceptance-runner','-g','cashneuro-staging-code','--','/usr/bin/env','-i','PATH=/usr/bin:/bin','/usr/bin/node','--disable-warning=ExperimentalWarning','--experimental-transform-types','--input-type=module','-e',js],json.dumps(obj).encode(),90,cwd=ROOT))
def values(log,prefix):return [json.loads(l[len(prefix):]) for l in log.splitlines() if l.startswith(prefix)]
def linked_records(db,u,run,reqs):
    # No free-form request or chat search. Load only immutable original sent IDs for this
    # owner and project; output preparation projects the answer and never prints receipt bodies.
    for i in [run,*reqs]:require(str(uuid.UUID(i))==i,'REQUEST_IDENTIFIER_INVALID')
    ids=','.join("'"+i+"'::uuid" for i in reqs)
    q=f"""SELECT coalesce(json_agg(json_build_object('id',t.id,'chat',t.chat_id,'epoch',t.chat_epoch,'text',t.request#>>'{{body,text}}',
     'storedQuestion',m.question,'count',(SELECT count(*) FROM finance.analyzer_task_request z WHERE z.user_id=t.user_id AND z.chat_id=t.chat_id),
     'answer',t.reply->'answer','result',t.reply->'result','calls',a.receipt->'calls','project',t.request#>>'{{binding,project}}',
     'noAction',m.action_id IS NULL,'same',m.answer=t.reply->'answer','title',h.title)), '[]'::json)
     FROM finance.analyzer_task_request t JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(t.user_id,t.id)
     JOIN finance.analyzer_message m ON (m.user_id,m.chat_id,m.id)=(t.user_id,t.chat_id,t.id)
     JOIN finance.analyzer_chat h ON (h.user_id,h.id,h.epoch)=(t.user_id,t.chat_id,t.chat_epoch)
     WHERE t.user_id={as_text(u)} AND t.id IN ({ids}) AND t.state='completed' AND t.request#>>'{{binding,project}}'={as_text('staging/acceptance/'+run)}"""
    return {r['id']:r for r in json.loads(sql(db,q))}
def bill_rows(db,run):
    require(str(uuid.UUID(run))==run,'RUN_INVALID')
    q="""SELECT coalesce(json_agg(json_build_object('request',request_id,'owner',user_id,'step',step,'state',state,
      'model',quoted_model_version,'reported',reported_model_version,'reserved',reserved_atoms::text,'spent',settled_atoms::text,
      'input',reported_input_tokens,'output',reported_output_tokens,'version',price->>'version') ORDER BY request_id,step),'[]'::json)
      FROM commerce.ai_cost_reservation WHERE project_id="""+as_text('staging/acceptance/'+run)
    return json.loads(sql(db,q))
def safe_cost(rows,owner,allowed):
    seen=set();spent=0
    for b in rows:
        key=(b['request'],b['step'])
        require(key not in seen and b['request'] in allowed and b['owner']==owner and b['step'] in ('assistant_0','assistant_1','assistant_2')
           and b['state']=='settled' and b['reported']==b['model']==MODEL and b['version']=='cloud-261015-oss120' and int(b['reserved'])==EACH
           and bounded(b['input']) and bounded(b['output']) and b['input']<=131072 and b['output']<=2400
           and int(b['spent'])==b['input']*15860+b['output']*61000<=EACH,'BILLING_RECONCILIATION_REQUIRED')
        spent+=int(b['spent']);seen.add(key)
    return spent
def pretty(x,depth=0):
    # Only public synthetic fixture-derived financial results are eligible. No internal IDs,
    # transport metadata, tokens/credentials or private model deliberation in human output.
    if depth>8:return '[глубина сокращена]'
    if x is None or type(x) in (bool,int,float):return x
    if isinstance(x,str):
        x=re.sub(r'[\w.+-]+@[\w.-]+|https?://\S+|\b[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}\b|\d{12,}|[A-Za-z0-9_=-]{64,}','[скрыто]',x,flags=re.I)
        return x[:2400]+('…' if len(x)>2400 else '')
    if isinstance(x,list):return [pretty(v,depth+1) for v in x[:25]]
    if isinstance(x,dict):return {k:pretty(v,depth+1) for k,v in x.items() if isinstance(k,str) and not re.search(r'(?:token|secret|password|handle|reasoning|thought|fingerprint|email|^id$|Ids?$)',k,re.I)}
    return None
def lookup(obj,path):
    for k in path.split('.'):
        if isinstance(obj,dict) and k in obj:obj=obj[k]
        elif isinstance(obj,list) and k.isdigit() and int(k)<len(obj):obj=obj[int(k)]
        else:return '[нет поля]'
    return obj
def model_fields(call):
    v=call.get('value') if isinstance(call.get('value'),dict) else {}
    i=v.get('intent') if isinstance(v.get('intent'),dict) else {}
    p=i.get('parameters') if isinstance(i.get('parameters'),dict) else {}
    return pretty({'phase':call.get('phase'),'state':call.get('state'),'code':call.get('code'),'relevance':v.get('relevance'),
                  'action':i.get('action'),'parameters':p,'calculator':i.get('calculator'),'edits':i.get('edits'),'reviewDecision':v.get('decision'),'reviewConditions':v.get('conditions'),'added':v.get('add'),'missing':v.get('missing'),
                  'reviewAccepted':v.get('accepted') if isinstance(v.get('accepted'),bool) else None})
def schema_outcome(r,g,doc,billing):
    # This is intentionally a FAIL, never a successful route equivalence.
    # No transport retry: the native request returned one persisted model
    # value and final DB/accounting receipts must prove the same settled slot.
    calls=doc.get('calls') if isinstance(doc,dict) else None
    result=doc.get('result',{}) if isinstance(doc,dict) else {}
    notice=(doc.get('answer',{}).get('notice') or {}) if isinstance(doc,dict) else {}
    return (r.get('status')==g.get('status')=='FAIL' and r.get('actualRoute')==g.get('actualRoute')=='unclassified'
     and r.get('code')=='PROVIDER_REPLY_INVALID' and 'PROVIDER_REPLY_INVALID' in (result.get('code'),notice.get('code'))
     and r.get('actualStatus')==result.get('status')=='failed' and r.get('failureClass')=='OUTCOME_MISMATCH'
     and r.get('billingChecked') is True and r.get('checks',{}).get('billing') is True and r.get('replayed') is False
     and r.get('heldAtoms')=='0' and r.get('calls')==1 and isinstance(calls,list) and len(calls)==len(billing)==1
     and calls[0].get('state')=='received' and calls[0].get('phase')=='understand' and 'value' in calls[0]
     and billing[0].get('state')=='settled' and billing[0].get('step')=='assistant_0' and int(billing[0]['spent'])>0)
def analyze_job(cases,job,draft,evidence,log,report,docs,rows,dbrows,*,release=None):
    ps=paired(cases);run=job['run'];u=draft['userId']
    require(report.get('runId')==run and report.get('runnerSha')==report.get('deployedSha')==(release or SHA) and report.get('modelMode')=='weak_only'
        and report.get('fixtureSha')==PINS[cases[0]['fixture']] and report.get('offlineEvidenceSha')==evidence and report.get('planned')==len(ps),'EVIDENCE_SCOPE_CHANGED')
    # A native first functional failure terminates THIS job. Only this known stop allows
    # unsubmitted independent scenarios to be offered as a fresh owner-approved job.
    stops=[l for l in log.splitlines() if l.startswith('STOP:')]
    failed=report['counts']['FAIL']>0
    require((not failed and report['status']=='PASS' and not report['violations'] and not stops) or
     (failed and report['violations']==['RUNNER_FAILED'] and stops==['STOP: ACCEPTANCE_FIRST_FAILURE'] and report['counts']['FAIL']==1),
     'NATIVE_JOB_RECONCILIATION_REQUIRED')
    require(report['counts']['BLOCKED']==0,'UNPROVED_REQUEST_BLOCKED')
    rr={r['case']:r for r in rows}
    require(len(rr)==len(rows)==len(ps) and len(draft['requests'])==len(ps) and len(report['rows'])==len(ps),'TURN_SET_CHANGED')
    actual=[];closed={};sent=set();failed_at=None;chats={};chatids=set()
    for (s,i,t),p,g in zip(ps,draft['requests'],report['rows']):
        name=s['id']+'-t'+str(i).zfill(2);r=rr[name];req=p['id']
        require(g['case']==name and g['status']==r['status'] and p['questionSha256']==digest_request(t['text']),'TURN_BINDING_CHANGED')
        if r['status']=='NOT_RUN':
            require(failed_at is not None and r.get('requestId') is None and req not in docs,'UNEXPECTED_UNSENT_TURN')
            if s['id']==failed_at:actual.append({'scenario':s['id'],'turn':i,'question':t['text'],'status':'BLOCKED_DEPENDENCY','calls':0})
            continue
        invalid=schema_outcome(r,g,docs.get(req,{}),[b for b in dbrows if b['request']==req])
        require(failed_at is None and req==r.get('requestId') and req not in sent and r['status'] in ('PASS','FAIL') and (invalid or g['actualRoute'] in
         ('server','weak_one','weak_review','weak_recovery_proof','weak_recovery_review')) and r.get('replayed') is False,'UNSUPPORTED_ROUTE_OR_DUPLICATE')
        require(g['actualRoute']==r['actualRoute'] and r['checks'].get('billing') is True and r['billingChecked'] is True and r.get('scenario')==s['id']
          and r.get('turn')==i and r.get('expectedRoute')==t['route'],'BILLING_OR_ORIGINAL_ROUTE_PROOF_MISSING')
        doc=docs[req];a=doc['answer'];result=doc['result'];billing=[b for b in dbrows if b['request']==req]
        require(doc['text']==doc['storedQuestion']==t['text'] and doc['project']=='staging/acceptance/'+run and doc['noAction'] is True and doc['same'] is True
           and doc['title']=='Автопроверка: '+s['fixture']+' / '+s['id'] and isinstance(a,dict) and 'proposal' not in a and result.get('replayed') is False
           and result.get('status')==r.get('actualStatus') and len(doc['calls'])==len(billing)==r['calls']
           and all(c.get('state')=='received' and c.get('phase') in ('understand','check_changes') for c in doc['calls'])
           and int(r['heldAtoms'])==0 and sum(int(b['spent']) for b in billing)==int(r['spentAtoms'])
           and sum(b['input'] for b in billing)==r['inputTokens'] and sum(b['output'] for b in billing)==r['outputTokens'],'SYNTHETIC_REPLY_OR_BILLING_CHANGED')
        chat=(doc['chat'],doc['epoch']);require(chat==chats.get(s['id'],chat),'CONVERSATION_CHANGED')
        if s['id'] not in chats:require(chat not in chatids,'CROSS_SCENARIO_CHAT');chats[s['id']]=chat;chatids.add(chat)
        sent.add(req)
        checks=[]
        for c in t['checks']:
            val=lookup({'answer':a,'result':result},c['path']);op=c['op']
            if op=='length':val=len(val) if isinstance(val,list) else None
            if op=='absent':val='absent' if val=='[нет поля]' else 'present'
            if op=='point_values' and isinstance(val,list):val=[lookup(z,'values.'+c['value']['metric']) for z in val]
            checks.append({'check':c['id'],'op':op,'expected':pretty(c.get('value','absent')),'actual':pretty(val),
             'ok':not any(f['check']==c['id'] and f['path']==c['path'] for f in r.get('failedAssertions',[]))})
        actual.append({'scenario':s['id'],'turn':i,'requestId':req,'question':t['text'],'status':r['status'],
         'expectedStatus':t['status'],'actualStatus':result.get('status'),'answerText':pretty(a.get('text')),
         'code':r.get('code'),'failureClass':r.get('failureClass'),'failedAssertions':r.get('failedAssertions',[]),'checks':checks,**({'wordingCriterion':r.get('wordingCriterion'),'originalYieldLiteral':r.get('originalYieldLiteral')} if r.get('wordingCriterion') else {}),
         'expectedRoute':t['route'],'observedRoute':r['actualRoute'],**({'diagnosticClassification':'RECEIVED_INVALID_PLAN_SETTLED'} if invalid else {}),'reviewRisk':r.get('reviewRisk'),'conditionProof':r.get('conditionProof'),'originalRouteMatches':r['originalRouteOk'],
         'nativeModelOutput':[model_fields(c) for c in doc['calls']],'calls':r['calls'],'inputTokens':r['inputTokens'],'outputTokens':r['outputTokens'],
         'ms':r['ms'],'spentRub':rub(int(r['spentAtoms'])),'heldRub':'0'})
        if r['status']=='FAIL':failed_at=s['id'];closed[s['id']]='FAIL'
        elif i==len(s['turns']):closed[s['id']]='PASS'
    require(set(docs)==sent and all(d['count']==sum(z['chat']==d['chat'] for z in docs.values()) for d in docs.values()),'UNSCOPED_CHAT_OR_EXTRA_REQUEST')
    total=safe_cost(dbrows,u,sent);require(str(total)==report['measurements']['finalSpentAtoms'] and report['measurements']['finalHeldAtoms']=='0'
       and sum(a['calls'] for a in actual)==len(dbrows)==report['measurements']['finalCalls'] and total<=job['quote'],'FINAL_COST_MISMATCH')
    require(closed,'NO_SAFELY_COMPLETED_SCENARIO');return {'closed':closed,'turns':actual,'spentAtoms':total,'calls':len(dbrows)}
def capture(db,cases,job,draft,evidence,settings):
    run=job['run'];folder=JOBS/run
    log=safe_file(folder/'http.log',8_000_000).decode()
    report=node_json(AUDIT_JS,{'fixture':cases[0]['fixture'],'ids':job['ids'],'sha':SHA,'log':log,'evidence':evidence,'price':validate_price(settings)})
    rows=values(log,'ACCEPTANCE_CASE ');sent=[r['requestId'] for r in rows if r.get('status') in ('PASS','FAIL') and r.get('requestId')]
    require(sent and len(sent)==len(set(sent)) and set(sent)<=set(r['id'] for r in draft['requests']),'RECEIPT_SCOPE_UNKNOWN')
    result=analyze_job(cases,job,draft,evidence,log,report,linked_records(db,draft['userId'],run,sent),rows,bill_rows(db,run))
    result['nativeLogSha256']=digest(log.encode())
    return result

def environment():
    require(os.geteuid()==0,'OWNER_SUDO_REQUIRED')
    # The helper itself is separately pinned by digest in a private root directory
    # (or installed under its exact root-owned release), never executed from owner git as root.
    mod=Path(__file__).absolute()
    for path in [*reversed(mod.parents),mod]:
        st=path.lstat();require(st.st_uid==0 and not st.st_mode&0o022 and (stat.S_ISDIR(st.st_mode) if path!=mod else stat.S_ISREG(st.st_mode) and st.st_nlink==1),'UNTRUSTED_OPERATOR_PATH')
    ctl=native(OPS/'scripts/staging-operations/ssh.py');pf=native(OPS/'scripts/staging-ssh-preflight.py')
    require(pf.active_sha()==SHA,'ACTIVE_SHA_CHANGED')
    db=native(OPS/'scripts/diagnose-analyzer-account-staging.py')
    settings=json.loads(safe_file(ACCOUNTING,65536));validate_price(settings)
    return ctl,pf,db,settings
def state_summary(st):
    closed={i:'PASS' for i in st.get('coveredOnPreviousRelease',[])};spent=st.get('previousSettledAtoms',0);turns=[]
    for j in st['jobs']:
        if j['phase']!='finished':continue
        r=j['result'];require(not (set(closed)&set(r['closed'])),'DUPLICATE_SCENARIO_RECEIPT')
        closed.update(r['closed']);spent+=r['spentAtoms'];turns+=r['turns']
    return closed,spent,turns
def status(st,cases):
    closed,spent,turns=state_summary(st);attempted=[r for r in turns if r['status'] in ('PASS','FAIL')]
    v={'campaignStatus':'COMPLETE_WITH_FAILURES' if len(closed)==len(cases) and 'FAIL' in closed.values() else 'COMPLETE' if len(closed)==len(cases) else 'INCOMPLETE',
       'scenariosPassed':sum(v=='PASS' for v in closed.values()),'scenariosFailed':sum(v=='FAIL' for v in closed.values()),'coveredOnPreviousRelease':st.get('coveredOnPreviousRelease',[]),'currentReleaseScenariosPassed':sum(v=='PASS' for v in closed.values())-len(st.get('coveredOnPreviousRelease',[])),'notRunScenarios':[s['id'] for s in cases if s['id'] not in closed],
       'attemptedTurns':len(attempted),'passedTurns':sum(r['status']=='PASS' for r in turns),'failedTurns':sum(r['status']=='FAIL' for r in turns),'dependentTurnsNotSent':sum(r['status']=='BLOCKED_DEPENDENCY' for r in turns),
       'serverOnlyTurns':sum(r['calls']==0 for r in attempted),'modelTurns':sum(r['calls']>0 for r in attempted),'modelCalls':sum(r['calls'] for r in turns),
       'modelExpectedButLocalTurns':sum(r['expectedRoute']!='server' and r['calls']==0 for r in attempted),'modelCoverage':'OBSERVED' if any(r['calls'] for r in turns) else 'NO_PROVIDER_EXERCISED',
       'priorReleaseSettledRub':rub(st.get('previousSettledAtoms',0)),'thisReleaseSettledRub':rub(spent-st.get('previousSettledAtoms',0)),'settledRubReconciled':rub(spent),'totalRequestMs':sum(r['ms'] for r in attempted),'inputTokens':sum(r['inputTokens'] for r in attempted),'outputTokens':sum(r['outputTokens'] for r in attempted),
       'capRub':rub(st['cap']),'pendingJob':next(({'run':j['run'],'phase':j['phase'],'quoteRub':rub(j['quote'])} for j in st['jobs'] if j['phase']!='finished'),None),
       'failures':[{'case':r['scenario'],'turn':r['turn'],'reason':r['code'] or r['failureClass']} for r in attempted if r['status']=='FAIL'],'formalAcceptance':False,'attestedPreclaimRejections':[j['result']['preclaimRejection'] for j in st['jobs'] if j['phase']=='finished' and 'preclaimRejection' in j['result']]}
    return v
def ensure_seal(pf,ds,renew):
    if ds=='empty_workspace':return
    acc=pf.dataset_account(ds);cmd=['/usr/bin/python3','-IB',str(ROOT/'scripts/provision-analyzer-standard-staging.py'),'--sha',SHA,'--account-stdin','--dataset',ds]
    def invoke(flag):return subprocess.run([*cmd,flag],input=(acc['email']+'\n').encode(),capture_output=True,env=ENV,cwd='/',timeout=150)
    check=invoke('--verify')
    if check.returncode:
        require(renew and check.stdout.strip()==b'ACCEPTANCE_SEAL_NOT_READY' and invoke('--renew-existing').returncode==0 and invoke('--verify').returncode==0,'EXISTING_SEAL_NOT_VERIFIED_'+ds.upper())
def output_job(j):
    for r in j['result']['turns']:show(r)
def pending_preview(j,cases):
    # A partial transcript is a clue, not reconciled money or acceptance. Report only
    # stable status codes for original, known scenario/request pairs; no raw stdout.
    p=JOBS/j['run']/'http.log'
    if not p.exists():return
    try:
        log=safe_file(p,8_000_000).decode()
        if not log.endswith('\n'):log=log.rsplit('\n',1)[0]+'\n'
        draft=json.loads(safe_file(STATE/j['run']/'draft.json',16384));by={s['id']:s for s in cases}
        wanted={s['id']+'-t'+str(i).zfill(2):(s['id'],i,t['text'],d['id']) for (s,i,t),d in zip(paired([by[k] for k in j['ids']]),draft['requests'])}
        for r in values(log,'ACCEPTANCE_CASE '):
            if r.get('status') not in ('FAIL','BLOCKED') or r.get('runId')!=j['run'] or r.get('case') not in wanted:continue
            case,turn,q,rid=wanted[r['case']]
            if r.get('requestId') not in (None,rid):continue
            reason=r.get('code') or r.get('reason') or r.get('failureClass')
            show({'kind':'UNRECONCILED_NATIVE_DIAGNOSTIC','scenario':case,'turn':turn,'question':q,'requestId':r.get('requestId'),
                  'nativeStatus':r['status'],'reason':reason if isinstance(reason,str) and re.fullmatch('[A-Z_0-9]{2,100}',reason) else None})
        stops=[l[6:] for l in log.splitlines() if l.startswith('STOP: ') and re.fullmatch('[A-Z_0-9]{2,100}',l[6:])]
        if stops:show({'unreconciledStopReasons':stops})
    except (OSError,ValueError,TypeError,KeyError):show({'kind':'INCOMPLETE_NATIVE_TRANSCRIPT','paidCallsConfirmed':None})
def external_overlap(cases,known_runs):
    # Existing matching native jobs on this same SHA could include starts not visible
    # to this campaign; do not silently repeat. Do not read any unrelated job transcript.
    for path in JOBS.glob('*/job.json'):
        if path.parent.name in known_runs:continue
        v=json.loads(safe_file(path,16384))
        if v.get('sha')==SHA and v.get('fixture') in PINS and set(v.get('scenarios',[])) & {c['id'] for c in cases}:
            raise ValueError('PREEXISTING_NATIVE_CASE_REQUIRES_RECONCILIATION')
# The owner grants this single attached process authority for the frozen campaign,
# NOT a reusable credential. Child permits are still issued by the native owner
# authorization program and all of its legacy validations remain in the path.
RESUME_RUN_HASH='5529d5d5d5c36d18812ffa582a936011a9f57a35dbef2e9787d71b5238cf552f'
CAMPAIGN_TTL=6*3600
def campaign_origins(st):
    if SHA!=PREVIOUS_SHA:
        require(st.get('previousSettledAtoms')==CARRY_ATOMS and st.get('sha')==SHA and st.get('cap')==100*10**9 and st.get('pack')==PACK
         and st.get('manifest')==MANIFEST and re.fullmatch('[a-f0-9]{64}',st.get('transfer','')),'PAID_CAMPAIGN_TRANSFER_REQUIRED')
        return
    js=st['jobs']
    require(st['pack']==PACK and st['sha']==SHA and st['manifest']==MANIFEST and st['cap']==100*10**9
       and len(js)>=3 and digest(js[0]['run'].encode())==REJECT_RUN_HASH and js[0]['phase']=='finished'
       and js[1]['phase']=='finished' and js[1]['result']['closed']=={'deposit-free-edit-and-compare':'FAIL'}
       and js[1]['result']['spentAtoms']==272973780 and js[1]['result']['calls']==2
       and digest(js[2]['run'].encode())==RESUME_RUN_HASH,'ORIGINAL_BOUNDED_CAMPAIGN_REQUIRED')
def grant_record(st,owners,evidence,source,pid,now):
    campaign_origins(st)
    return dict(version='native-owner-campaign/1',package=PACK,sha=SHA,manifest=MANIFEST,capAtoms=100*10**9,
        pid=pid,expires=now+CAMPAIGN_TTL,evidence=evidence,source=source,owners=owners,model=MODEL)
def grant_check(g,st,owners,evidence,source,pid,now):
    require(type(g.get('expires')) is int and now<g['expires']<=now+CAMPAIGN_TTL and
      g==grant_record(st,owners,evidence,source,pid,g['expires']-CAMPAIGN_TTL),'CAMPAIGN_AUTHORITY_CHANGED_OR_EXPIRED')
def initial_transfer(db,owners,cases,prev,target,carry):
    old=STATE.parent/prev
    b=safe_file(old/('retired-for-'+target+'.json'),16384);v=json.loads(b);history=safe_file(old/'campaign.json',12_000_000);st=json.loads(history)
    require(v.get('version')=='cashneuro-campaign-transfer/1' and v.get('manifest')==MANIFEST and v.get('oldSha')==st.get('sha')==prev
     and v.get('nextSha')==target and v.get('spentAtoms')==carry and v.get('heldAtoms')==0 and v.get('campaignSha256')==digest(history)
     and v.get('evidenceSha256')==st['evidence']==digest(safe_file(old/'offline.json')) and st['cap']==100*10**9,'TRANSFER_EVIDENCE_CHANGED')
    by_id={s['id']:s for s in cases};total=0;count=0;old_ids=set()
    for j in st['jobs']:
        run=j['run'];draft=json.loads(safe_file(old/run/'draft.json',16384))
        ids={r['id'] for r in draft['requests']};owner=owners[by_id[j['ids'][0]]['dataset']]
        require(draft.get('runId')==run and draft['userId']==owner and len(ids)==len(draft['requests']) and not old_ids.intersection(ids)
         and all(str(uuid.UUID(i))==i for i in ids) and safe_file(PERMITS/('paused-'+run),16)==b'1\n','PRIOR_SCOPE_OR_GRANT_CHANGED');old_ids.update(ids)
        charged=safe_cost(bill_rows(db,run),owner,ids);total+=charged
        if j['phase']=='finished':
            require(charged==j['result']['spentAtoms'] and digest(safe_file(JOBS/run/'http.log',8_000_000))==j['result']['nativeLogSha256'],'PRIOR_NATIVE_COST_CHANGED')
        else:
            require(j['phase']=='start_requested' and j['run']==v['pendingRun'] and len(ids)==v['notDispatched']==7 and charged==0,'PRIOR_PENDING_SCOPE_CHANGED')
            absent_worker(run);empty_admission(db,list(ids),run);count+=1
    require(count==1 and total==carry,'PRIOR_COST_OR_PENDING_CHANGED');return digest(b),total,old_ids

# Finalized live outcomes on the immediate parent may be carried only for
# unaffected complete dialogues. Never carry failed/partial turns as PASS.
PRIOR_OK={'open-concept-pending-loan','goal-role-disambiguation','goal-history-optimize','goal-history-budget-adopt','goal-ledger-incomplete'}
PRIOR_BASE='76b1295011de6d0201d6d1fd2c45a6a7bb7a5e93'
FIRST_ATOMS=1064352400
def carried_budget(db,owners,cases):
    first,old_spent,ids=initial_transfer(db,owners,cases,PRIOR_BASE,PREVIOUS_SHA,FIRST_ATOMS)
    old=STATE.parent/PREVIOUS_SHA;raw=safe_file(old/('retired-for-'+SHA+'.json'),32768);v=json.loads(raw)
    hb=safe_file(old/'campaign.json',12_000_000);st=json.loads(hb);known=set();closed={};cost=0
    require(v['version']=='cashneuro-comparison-transfer/1' and st['cap']==100*10**9 and v['oldSha']==st['sha']==PREVIOUS_SHA and
      v['nextSha']==SHA and v['manifest']==st['manifest']==MANIFEST and v['campaignSha256']==digest(hb) and
      v['firstTransfer']==st['transfer']==first and st['previousSettledAtoms']==old_spent and v['heldAtoms']==0 and
      v['evidenceSha256']==st['evidence']==digest(safe_file(old/'offline.json')),'TRANSFER_CHAIN_CHANGED')
    by={c['id']:c for c in cases}
    for j in st['jobs']:
        run=j['run'];f=old/run;dp=json.loads(safe_file(f/'draft.json',16384));qs={r['id'] for r in dp['requests']};owner=owners[by[j['ids'][0]]['dataset']]
        require(dp==json.loads(safe_file(PERMITS/('authorization-'+run+'.json'),16384)) and dp['runId']==run and dp['userId']==owner
          and len(qs)==len(dp['requests']) and all(str(uuid.UUID(i))==i for i in qs) and not qs.intersection(ids)
          and run not in known and safe_file(PERMITS/('paused-'+run),16)==b'1\n','TRANSFER_SCOPE_OR_PERMIT_CHANGED')
        ids.update(qs);known.add(run)
        if j['phase']=='finished':r=j['result']
        else:
            require(j['phase']=='start_requested' and j['run']==v['reconciledRun'],'TRANSFER_PENDING_RUN_CHANGED')
            ab=safe_file(f/'verified-received-failure.json',12_000_000)
            require(digest(ab)==v['archiveSha256'],'TRANSFER_ARCHIVE_CHANGED')
            r=json.loads(ab)
        require(not set(r['closed']).intersection(closed) and safe_cost(bill_rows(db,run),owner,qs)==r['spentAtoms'] and
         r['nativeLogSha256']==digest(safe_file(JOBS/run/'http.log',8_000_000)),'TRANSFER_NATIVE_RESULT_CHANGED')
        closed.update(r['closed']);cost+=r['spentAtoms']
    require(set(k for k in closed if closed[k]=='PASS')==PRIOR_OK and sorted(PRIOR_OK)==v['covered']
      and cost==v['releaseSpentAtoms'] and old_spent+cost==v['spentAtoms']==CARRY_ATOMS,'TRANSFER_COUNT_OR_COST_CHANGED')
    return digest(raw),old_spent+cost,ids

def wait_login_headroom(db,owner,required=3):
    # The ordinary API admits five sign-ins per owner in a fixed 300s window.
    # A sliding window over successful sign-ins with a 10s margin is conservative.
    # Failed/unrecorded requests can still surface as HTTP 429 -> bounded cooldown.
    require(1<=required<=5,'LOGIN_BUDGET_INVALID')
    q="SELECT coalesce(ceil(extract(epoch from (x.created_at+interval '310 seconds'-clock_timestamp())))::int,0) FROM (SELECT (SELECT created_at FROM identity.security_event WHERE user_id="+as_text(owner)+" AND action='password_login' AND created_at>clock_timestamp()-interval '310 seconds' ORDER BY created_at DESC OFFSET "+str(5-required)+" LIMIT 1) AS created_at)x"
    for _ in range(4):
        delay=int(sql(db,q));require(-1<=delay<=311,'LOGIN_CLOCK_INVALID')
        if delay<=0:return
        show({'phase':'WAITING_FOR_LOGIN_WINDOW','seconds':delay+1,'paidCallsAdded':0});time.sleep(delay+1)
    raise ValueError('LOGIN_WINDOW_BUSY_NO_SEND')
def authorization_result(args):
    a=subprocess.run(args,env=ENV,cwd='/',stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=240)
    out=a.stdout.decode('utf8','replace')
    if a.returncode==0:return
    allow=re.findall(r'(?m)^((?:PREFLIGHT|STAGING|ROUTING|AI_COST)_[A-Z_0-9]{2,90})$',out)
    raise ValueError(allow[-1] if allow else 'NATIVE_AUTHORIZATION_FAILED')
def announce_grant(st,owners,evidence,source):
    require(sys.stdin.isatty() and os.geteuid()==0,'FOREGROUND_OWNER_REQUIRED')
    grant=grant_record(st,owners,evidence,source,os.getpid(),int(time.time()))
    path=Path(__file__).parent/'owner-grant.json'
    with path.open('x') as out:
        os.fchmod(out.fileno(),0o600);json.dump(grant,out,sort_keys=True);out.flush();os.fsync(out.fileno())
    show({'phase':'BOUNDED_CAMPAIGN_APPROVED','scenarios':40,'turns':159,'capRub':'100','previousSettledRub':rub(state_summary(st)[1]),'additionalOwnerInputs':0,'nativeChildPermits':True})
    return grant
def prove_group(st,cases,j,draft,descriptor,owners,source,evidence):
    closed,spent,_=state_summary(st);group=next_job(cases,closed,st['cap']-spent);names=[s['id'] for s in group]
    require(group and j['ids']==names and [x['run'] for x in st['jobs'] if x['phase']!='finished']==[j['run']],'REGISTERED_NEXT_GROUP_REQUIRED')
    ds=group[0]['dataset'];fx=group[0]['fixture'];run=j['run']
    require(str(uuid.UUID(run))==draft['runId']==run and draft['dataset']==ds and draft['userId']==owners[ds]
       and draft['sourceSha256']==source and j['quote']==int(draft['quoteAtoms'])==len(paired(group))*PER_TURN<=st['cap']-spent
       and [r['questionSha256'] for r in draft['requests']]==[digest_request(t['text']) for _,_,t in paired(group)]
       and descriptor==dict(version='cashneuro-staging-acceptance-job/1',runId=run,sha=SHA,fixture=fx,scenarios=names,evidenceSha256=evidence,corpus='public_dev',fixtureSha256=PINS[fx]),'CHILD_SCOPE_OR_BUDGET_CHANGED')
    ids=[r['id'] for r in draft['requests']]
    require(len(ids)==len(set(ids)) and all(str(uuid.UUID(i))==i for i in ids),'INVALID_PERMIT_IDS')
    return ids
def no_holds(db,owners):
    u=','.join(as_text(v) for v in owners.values())
    require(int(sql(db,"SELECT count(*) FROM commerce.ai_cost_reservation WHERE user_id IN ("+u+") AND (state NOT IN ('settled','released') OR settled_atoms IS NULL)"))==0,'SYNTHETIC_OWNER_HAS_UNRESOLVED_CHARGES')
def draft_report(j):
    # A plan is not a native job. Report artifacts, not inferred dispatch/cost.
    run=j['run'];require(str(uuid.UUID(run))==run,'RUN_INVALID')
    permit=os.path.lexists(PERMITS/('authorization-'+run+'.json'));job=os.path.lexists(JOBS/run)
    if j['phase']!='draft' or permit and job:return None
    dp=json.loads(safe_file(STATE/run/'draft.json',16384));require(dp['runId']==run,'DRAFT_ID_CHANGED')
    return {'runId':run,'phase':'authorization_incomplete' if permit or job else 'draft',
      'expired':dt.datetime.now(dt.timezone.utc)>=dt.datetime.fromisoformat(dp['expiresAt']),
      'permitPresent':permit,'nativeJobPresent':job,'dispatchVerified':False}

def draft_proof(st,cases,j,owners,source,evidence):
    # Reproduce exactly the group that was eligible at THIS point in the journal,
    # even when later groups have already completed. Include predecessor spend.
    run=j['run'];require(str(uuid.UUID(run))==run and j.get('ownerCampaign')==MANIFEST,'BOUNDED_DRAFT_REQUIRED')
    loc=[i for i,x in enumerate(st['jobs']) if x['run']==run];require(len(loc)==1,'DUPLICATE_DRAFT')
    earlier=st['jobs'][:loc[0]];require(all(x['phase']=='finished' for x in earlier),'PARALLEL_GRANTS_DENIED')
    prefix={**st,'jobs':[*earlier,{**j,'phase':'draft'}]};folder=STATE/run
    raw=safe_file(folder/'draft.json',16384);d=json.loads(raw);desc=safe_file(folder/('job-'+run+'.json'),16384)
    require(set(d)==set('version runId userId sourceSha256 dataset startsAt expiresAt quoteAtoms requests'.split())
      and d['version']=='cashneuro-staging-acceptance-authorization/1' and all(set(q)=={'id','questionSha256'} for q in d['requests'])
      and st['evidence']==evidence,'DRAFT_SOURCE_CHANGED')
    ids=prove_group(prefix,cases,prefix['jobs'][-1],d,json.loads(desc),owners,source,evidence)
    require(d['quoteAtoms']==str(j['quote']) and re.fullmatch('[0-9a-f]{64}',source),'DRAFT_SOURCE_CHANGED')
    start,end=(dt.datetime.fromisoformat(d[k]) for k in ('startsAt','expiresAt'))
    require(start.tzinfo is not None and end.tzinfo is not None and dt.timedelta(0)<end-start<=dt.timedelta(days=1)
      and end<=dt.datetime.now(dt.timezone.utc),'DRAFT_NOT_EXPIRED')
    require(not any(set(ids).intersection(q['id'] for q in json.loads(safe_file(STATE/o['run']/'draft.json',16384))['requests']) for o in earlier),'NATIVE_REQUEST_ID_REUSED')
    return ids,dict(version='native-expired-unissued-draft/1',run=run,sha=SHA,evidence=evidence,manifest=MANIFEST,
      capAtoms=st['cap'],settledBeforeAtoms=state_summary(prefix)[1],quoteAtoms=j['quote'],draftSha256=digest(raw),
      descriptorSha256=digest(desc),requestCount=len(ids),admissionCounts=[0,0,0,0],spentAtoms=0)

def no_native_draft(run):
    require(not os.path.lexists(PERMITS/('authorization-'+run+'.json')) and not os.path.lexists(JOBS/run),'DRAFT_NATIVE_ARTIFACT_EXISTS')
    absent_worker(run)
    unit='cashneuro-staging-paid@'+run+'.service'
    out=command(['/usr/bin/systemctl','show','--all','--no-pager',unit,'-p','ActiveState,MainPID,InvocationID']).decode()
    v=dict(l.split('=',1) for l in out.splitlines() if '=' in l)
    require(v.get('ActiveState')=='inactive' and v.get('MainPID')=='0' and v.get('InvocationID') in ('','0'*32)
      and not any(unit in row.split() for row in command(['/usr/bin/systemctl','list-jobs','--no-legend','--no-pager','--full']).decode().splitlines()),'DRAFT_UNIT_NOT_UNUSED')

def archived_result(proof):
    return dict(closed={},turns=[],spentAtoms=0,calls=0,expiredUnissuedDraft=proof)

def archive_expired_draft(st,meta,cases,j,owners,source,evidence,db,pf):
    run=j['run'];require(st['jobs'][-1] is j and j['phase']=='draft' and not any(k in j for k in ('result','startedAt','retriedPrestart')),'UNISSUED_DRAFT_REQUIRED')
    ctl=native(OPS/'scripts/staging-operations/release.py')
    # The campaign lock is already exclusive. This second lock covers the native
    # worker and final permit publication. Its permanent pause marker also fences
    # an already-running, older authorizer; never create a permit to cancel one.
    with ctl.lock():
        require(pf.active_sha()==SHA,'ACTIVE_SHA_CHANGED')
        ids,proof=draft_proof(st,cases,j,owners,source,evidence)
        pause=PERMITS/('paused-'+run);record=STATE/run/'expired-unissued.json'
        no_native_draft(run);empty_admission(db,ids,run);no_holds(db,owners)
        if os.path.lexists(record):require(json.loads(safe_file(record,16384))==proof,'DRAFT_ARCHIVE_CHANGED')
        else:
            require(not os.path.lexists(pause),'UNEXPLAINED_DRAFT_PAUSE')
            atomic_json(record,proof)
        if os.path.lexists(pause):require(safe_file(pause,16)==b'1\n','DRAFT_PAUSE_CHANGED')
        else:ctl.atomic(pause,b'1\n',0o644)
        require(safe_file(pause,16)==b'1\n' and pf.active_sha()==SHA,'DRAFT_PAUSE_OR_SHA_CHANGED')
        no_native_draft(run);empty_admission(db,ids,run);no_holds(db,owners)
        j.update(phase='finished',result=archived_result(proof));atomic_json(meta,st)
    show({'phase':'EXPIRED_UNISSUED_DRAFT_ARCHIVED','run':run,'requestsNotSent':len(ids),'costRub':'0','scenariosClosed':0})

def verify_archived_draft(st,cases,j,owners,source,evidence,db):
    run=j['run'];ids,proof=draft_proof(st,cases,j,owners,source,evidence)
    require(j['result']==archived_result(proof) and proof==json.loads(safe_file(STATE/run/'expired-unissued.json',16384))
      and safe_file(PERMITS/('paused-'+run),16)==b'1\n','DRAFT_ARCHIVE_CHANGED')
    no_native_draft(run);empty_admission(db,ids,run)

def verify_known_finished(st,db,owners,cases):
    by={s['id']:s for s in cases}
    for j in st['jobs']:
        if j['phase']!='finished':continue
        run=j['run'];dp=json.loads(safe_file(STATE/run/'draft.json',16384));r=j['result'];owner=owners[by[j['ids'][0]]['dataset']]
        if 'expiredUnissuedDraft' in r:
            verify_archived_draft(st,cases,j,owners,dp['sourceSha256'],st['evidence'],db);continue
        require(dp['userId']==owner and safe_file(PERMITS/('paused-'+run),16)==b'1\n' and
          safe_cost(bill_rows(db,run),owner,{q['id'] for q in dp['requests']})==r['spentAtoms'],'PREVIOUS_JOB_COST_CHANGED')
        if 'prestartNoDispatch' in r:
            require(r['closed']=={} and not r['turns'] and not r['calls'] and not r['spentAtoms']
             and r['prestartNoDispatch']==json.loads(safe_file(STATE/run/'closed-prestart.json',16384)),'PRESTART_PROOF_CHANGED')
            absent_worker(run);empty_admission(db,[q['id'] for q in dp['requests']],run)
        else:
            require(digest(safe_file(JOBS/run/'http.log',8_000_000))==r['nativeLogSha256'],'PRIOR_TRANSCRIPT_CHANGED')
def validate_native_child(draft_path,evidence_path,permit,source,staging):
    # Invoked by the fixed-path native authorizer after its own account/quote
    # checks. Its parent must be precisely our attached foreground root process.
    here=Path(__file__).absolute();ppid=os.getppid()
    require(staging==SHA and re.fullmatch(r'/run/cashneuro-dialogue\.[a-zA-Z0-9]{8}/operator\.py',str(here))
     and all(p.lstat().st_uid==0 and not p.lstat().st_mode&0o022 and stat.S_ISDIR(p.lstat().st_mode) for p in here.parents),'CAMPAIGN_OPERATOR_TRUST_REQUIRED')
    require(Path('/proc',str(ppid),'cmdline').read_bytes().split(b'\0')[:-1]==[b'/usr/bin/python3',b'-IB',os.fsencode(here),b'--resume-campaign',b'--max-rub',b'100',b'--confirm',PACK.encode()]
      and os.isatty(0),'LIVE_OWNER_COMMAND_REQUIRED')
    st=json.loads(safe_file(STATE/'campaign.json',12_000_000));run=permit['runId']
    require(draft_path==STATE/run/'draft.json' and evidence_path==STATE/'offline.json' and st['jobs'][-1]['phase']=='draft'
         and st['jobs'][-1]['run']==run,'ORIGINAL_PENDING_DRAFT_REQUIRED')
    cfg=json.loads(safe_file(ACCOUNTING,65536));validate_price(cfg)
    evidence=digest(safe_file(evidence_path));ctl,pf,db,_=environment()
    owners={ds:owner_for(db,pf.dataset_account(ds)) for ds in ('standard_ledger','empty_workspace','goal_history')}
    require(len(set(owners.values()))==3 and cfg['sourceSha256']==source and st['evidence']==evidence,'OWNER_OR_EVIDENCE_CHANGED')
    g=json.loads(safe_file(here.parent/'owner-grant.json',4096));grant_check(g,st,owners,evidence,source,ppid,int(time.time()))
    cases=load_catalog(ROOT)
    if SHA!=PREVIOUS_SHA:
        tr,carry,prior_ids=carried_budget(db,owners,cases)
        require(st['transfer']==tr and st['previousSettledAtoms']==carry and st.get('coveredOnPreviousRelease')==sorted(PRIOR_OK) and not prior_ids.intersection(r['id'] for r in permit['requests']),'PRIOR_SPEND_OR_IDS_CHANGED')
    external_overlap(cases,{j['run'] for j in st['jobs']})
    verify_known_finished(st,db,owners,cases);no_holds(db,owners)
    desc=json.loads(safe_file(draft_path.with_name('job-'+run+'.json'),16384))
    ids=prove_group(st,cases,st['jobs'][-1],permit,desc,owners,source,evidence)
    for old in st['jobs'][:-1]:
        prev=json.loads(safe_file(STATE/old['run']/'draft.json',16384))
        require(not set(ids).intersection(r['id'] for r in prev['requests']),'NATIVE_REQUEST_ID_REUSED')
    empty_admission(db,ids,run)
    require(not os.path.lexists(JOBS/run) and not os.path.lexists(PERMITS/('authorization-'+run+'.json'))
       and not os.path.lexists(PERMITS/('paused-'+run)),'NATIVE_CHILD_ALREADY_EXISTS')
def absent_worker(run):
    require(str(uuid.UUID(run))==run and not any(os.path.lexists(p) for p in (JOBS/run/'status.json',JOBS/run/'http.log',Path('/var/lib/cashneuro-staging-paid-workers')/run)),'WORKER_OR_CHECKPOINT_ALREADY_EXISTS')
def failed_before_worker(unit):
    fields='ActiveState,Result,ExecMainStatus,MainPID,Job,InvocationID'
    raw=command(['/usr/bin/systemctl','show','--all','--no-pager',unit,'-p',fields+',FragmentPath,DropInPaths']).decode()
    v=dict(l.split('=',1) for l in raw.splitlines() if '=' in l)
    require(v.get('ActiveState')=='failed' and v.get('Result')=='exit-code' and v.get('ExecMainStatus')=='1'
     and v.get('MainPID')=='0' and not any(unit in row.split() for row in command(['/usr/bin/systemctl','list-jobs','--no-legend','--no-pager','--full']).decode().splitlines()) and re.fullmatch('[a-f0-9]{32}',v.get('InvocationID','')),'NATIVE_START_FAILURE_NOT_PROVED')
    require(v.get('DropInPaths')=='' and v.get('FragmentPath') in ('/etc/systemd/system/cashneuro-staging-paid@.service','/usr/lib/systemd/system/cashneuro-staging-paid@.service')
     and digest(safe_file(Path(v['FragmentPath']),8192))=='68aff0e1ce562b246eff12ad457cd540c8c5e86cafb93d428a6151b9cf754c45'
     and digest(safe_file(OPS/'scripts/staging-operations/paid.py',65536))==('c5de0811e19b0c5b6ba095e57cdc84c68bbd404bd0879fe31b499456137cedb7' if SHA==PREVIOUS_SHA else ('cd0ce5bf1d6340a36a13e4d34f6fd21b7b13d5ae835ad705cf73c7c5c9d3447f' if SHA=='e3097890a2c6b248ae8f2e02a1587cfe538567d8' else digest(safe_file(ROOT/'scripts/staging-operations/paid.py',65536)))),'NATIVE_CHECKPOINT_ORDER_NOT_VERIFIED')
    return v['InvocationID']
def reconcile_unstarted(st,meta,ctl,db,pf,cases,j,draft,owners,evidence,source):
    run=j['run'];unit='cashneuro-staging-paid@'+run+'.service';work=STATE/run
    require(digest(run.encode())==RESUME_RUN_HASH or j.get('ownerCampaign')==MANIFEST,'UNKNOWN_START_NOT_RETRIED')
    controller=native(OPS/'scripts/staging-operations/release.py')
    with controller.lock(): # same lock the service must acquire before its first durable checkpoint
        invocation=failed_before_worker(unit);absent_worker(run)
        desc=json.loads(safe_file(JOBS/run/'job.json',16384));ids=prove_group(st,cases,j,draft,desc,owners,source,evidence)
        require(ctl.root_request('paid status '+run).get('phase')=='approved' and draft==json.loads(safe_file(PERMITS/('authorization-'+run+'.json'),16384))
         and desc==json.loads(safe_file(work/('job-'+run+'.json'),16384)) and digest(safe_file(JOBS/run/'evidence.json'))==evidence
         and pf.active_sha()==SHA,'OLD_NATIVE_APPROVAL_CHANGED')
        empty_admission(db,ids,run);no_holds(db,owners)
        paused=PERMITS/('paused-'+run)
        expired=dt.datetime.now(dt.timezone.utc)>=dt.datetime.fromisoformat(draft['expiresAt'])
        if j.get('retriedPrestart'):raise ValueError('REPEATED_START_FAILURE_REQUIRES_DIAGNOSIS')
        if SHA!=PREVIOUS_SHA:
            lines=command(['/usr/bin/journalctl','--no-pager','-o','cat','--lines=30','_SYSTEMD_INVOCATION_ID='+invocation]).decode(errors='replace').splitlines()
            codes=[l for l in lines if re.fullmatch(r'(?:STAGING|ROUTING|AI_COST|PREFLIGHT)_[A-Z_0-9]{2,90}',l)]
            require(codes and codes[-1]=='PREFLIGHT_HTTP_SIGN_IN_RATE_LIMITED',codes[-1] if codes else 'UNKNOWN_WORKER_PRESTART_NO_RETRY')
        if expired:
            require(ctl.root_request('paid pause '+run).get('phase')=='paused' and safe_file(paused,16)==b'1\n','OLD_GRANT_STILL_OPEN')
            absent_worker(run);empty_admission(db,ids,run)
            proof={'version':'native-expired-before-worker/1','run':run,'permitSha256':digest(safe_file(work/'draft.json',16384)),'unitInvocation':invocation,'permitted':len(ids),'sent':0,'calls':0,'spentRub':'0','paused':True}
            atomic_json(work/'closed-prestart.json',proof);j.update(phase='finished',result={'closed':{},'turns':[],'spentAtoms':0,'calls':0,'prestartNoDispatch':proof})
        else:
            require(not os.path.lexists(paused) and not j.get('retriedPrestart'),'REPEATED_START_FAILURE_REQUIRES_DIAGNOSIS')
            j.update(phase='approved',retriedPrestart=invocation,loginAfter=int(time.time())+311 if SHA!=PREVIOUS_SHA else 0)
        atomic_json(meta,st);show({'phase':'EXPIRED_UNSENT_GRANT_CLOSED' if expired else 'VERIFIED_NO_DISPATCH_REUSE_EXACT_PERMIT','run':run,'permitted':len(ids),'sent':0,'spentRub':'0'})

def future_session_host(stack,pf,db,owners):
    # This source is prepared for the NEXT exact release. Old immutable runners,
    # evidence and in-flight grants cannot be upgraded to the new transport.
    if SHA in (PREVIOUS_SHA,PRIOR_BASE,'e3097890a2c6b248ae8f2e02a1587cfe538567d8'):return None
    for name in ('scripts/staging-operations/paid.py','scripts/staging-operations/campaign_session.py','scripts/staging-ssh-preflight.py'):
        require(digest(safe_file(OPS/name))==digest(safe_file(ROOT/name)),'PINNED_SESSION_STACK_REQUIRED')
    scoped=native(OPS/'scripts/staging-operations/campaign_session.py')
    paid=native(OPS/'scripts/staging-operations/paid.py')
    def validate_owner(ds,account):
        require(owner_for(db,account)==owners[ds],'SYNTHETIC_OWNER_CHANGED')
    return stack.enter_context(scoped.Host(SHA,owners,pf.dataset_account,paid.bridge_http,validate_owner=validate_owner).listen())

def register_session_scope(host,j,group,draft):
    if host is None:return
    run=j['run'];marker=STATE/run/'session-mode.json';expected={'version':'cashneuro-test-client-session/1','sha':SHA,'run':run}
    if os.path.lexists(marker):require(json.loads(safe_file(marker,4096))==expected,'STAGING_CAMPAIGN_MODE_CHANGED')
    else:
        require(j['phase']=='draft' and not os.path.lexists(JOBS/run) and not os.path.lexists(PERMITS/('authorization-'+run+'.json')),'EXISTING_NATIVE_JOB_MUST_KEEP_ITS_RUNNER')
        atomic_json(marker,expected)
    # On a new owner invocation, observe an existing started worker by its
    # original journal only. Never reconnect a fresh session for unknown work.
    if j['phase'] in ('start_requested','verified') and not(host.scope and host.scope['draft']==draft):return
    title=lambda s:'Автопроверка: '+s['fixture']+' / '+s['id']
    host.bind(draft,[s['id'] for s in group],[title(s) for s in group],[title(s) for s,i,t in paired(group)])

def run_campaign(args,cases,ctl,pf,db,settings,limit):
    if args.report and not STATE.exists():show({'campaignStatus':'NOT_STARTED','paidCalls':0});return 0
    if not args.report:
        require(sys.stdin.isatty() and args.confirm==PACK,'INTERACTIVE_NATIVE_OWNER_REQUIRED')
        for d in (STATE.parent,STATE):
            if not d.exists():d.mkdir(mode=0o700)
    for d in (STATE.parent,STATE):
        st=d.lstat();require(stat.S_ISDIR(st.st_mode) and st.st_uid==0 and not st.st_mode&0o077,'PRIVATE_CAMPAIGN_DIR_REQUIRED')
    meta=STATE/'campaign.json'
    if args.report and not meta.exists():show({'campaignStatus':'NOT_STARTED','paidCalls':0});return 0
    with os.fdopen(os.open(STATE/'lock',(os.O_RDONLY if args.report else os.O_RDWR|os.O_CREAT)|os.O_NOFOLLOW,0o600),'r' if args.report else 'r+') as lock, contextlib.ExitStack() as stack:
        fcntl.flock(lock,(fcntl.LOCK_SH if args.report else fcntl.LOCK_EX)|fcntl.LOCK_NB)
        if meta.exists():
            st=json.loads(safe_file(meta,12_000_000))
            require(st['sha']==SHA and st['manifest']==MANIFEST and st['pack']==PACK and (args.report or st['cap']==limit),'ORIGINAL_CAP_AND_PLAN_REQUIRED')
        else:
            st={'sha':SHA,'manifest':MANIFEST,'pack':PACK,'cap':limit,'jobs':[]}
        if args.report:
            for j in st['jobs']:
                if j['phase']=='finished':output_job(j)
                else:
                    report=draft_report(j)
                    if report is not None:show({'pendingNativeStatus':report})
                    else:show({'pendingNativeStatus':ctl.root_request('paid status '+j['run'])});pending_preview(j,cases)
            show(status(st,cases));return 0
        # The signed-off full-SHA gate is mandatory even if a different release was tested.
        evidence=pick_evidence(ctl);evidence_id=digest(evidence)
        require(gate(evidence)=={'ok':True,'planned':2220} and st.get('evidence',evidence_id)==evidence_id,'ORIGINAL_VERIFIED_OFFLINE_REQUIRED')
        st['evidence']=evidence_id;ep=STATE/'offline.json'
        if ep.exists():require(digest(safe_file(ep))==evidence_id,'ORIGINAL_VERIFIED_OFFLINE_REQUIRED')
        else:
            with ep.open('xb') as f:f.write(evidence);f.flush();os.fsync(f.fileno())
        atomic_json(meta,st)
        by_id={s['id']:s for s in cases}
        accounts={};owners={}
        for ds in ('standard_ledger','empty_workspace','goal_history'):
            acc=pf.dataset_account(ds);accounts[ds]=acc;owners[ds]=owner_for(db,acc)
        require(len(set(owners.values()))==3,'DATASET_OWNERS_NOT_DISTINCT')
        if SHA!=PREVIOUS_SHA:
            require(args.resume_campaign and limit==100*10**9,'BOUNDED_RELEASE_APPROVAL_REQUIRED')
            tr,carry,_=carried_budget(db,owners,cases)
            require((not st['jobs'] and 'transfer' not in st or st.get('transfer')==tr and st.get('previousSettledAtoms')==carry),'TRANSFER_CHANGED')
            require(st.get('coveredOnPreviousRelease',sorted(PRIOR_OK))==sorted(PRIOR_OK),'TRANSFER_REMAINING_CASES_CHANGED')
            st.update(transfer=tr,previousSettledAtoms=carry,coveredOnPreviousRelease=sorted(PRIOR_OK));atomic_json(meta,st)
        if args.recover_timezone:
            require(limit==100*10**9 and st['jobs'] and digest(st['jobs'][0]['run'].encode())==REJECT_RUN_HASH,'RECOVERY_IS_ONE_EXISTING_RUN_ONLY')
            if st['jobs'][0]['phase']!='finished':
                group=[by_id[i] for i in st['jobs'][0]['ids']]
                close_rejected_timezone(st,meta,ctl,db,group,owners['empty_workspace'],evidence_id,settings['sourceSha256'])
            else:require(st['jobs'][0]['result'].get('preclaimRejection',{}).get('run')==st['jobs'][0]['run'],'RECOVERY_RECEIPT_REQUIRED')
        for ds,u in owners.items():
            zone=initialize_fixture_zone(pf,db,ds,u);show({'dataset':ds,'profileTimezone':zone})
        if not st['jobs'] or all(j.get('result',{}).get('preclaimRejection') for j in st['jobs']):
            for ds,u in owners.items():
                used=int(sql(db,'SELECT count(*) FROM finance.analyzer_chat WHERE user_id='+as_text(u)))
                require(0<=used<=100-sum(c['dataset']==ds for c in cases if c['id'] not in st.get('coveredOnPreviousRelease',[])),'INSUFFICIENT_TOTAL_CHAT_SLOTS_NO_DELETION')
        # Never start another native permit until older grants are paused and actual costs
        # rechecked. Reports remain tied to the original immutable SHA and owner.
        for j in st['jobs']:
            if j['phase']=='finished':
                dp=json.loads(safe_file(STATE/j['run']/'draft.json',16384));ds=by_id[j['ids'][0]]['dataset']
                if 'expiredUnissuedDraft' in j['result']:
                    verify_archived_draft(st,cases,j,owners,settings['sourceSha256'],evidence_id,db);continue
                if 'prestartNoDispatch' in j['result']:
                    verify_known_finished(st,db,owners,cases);continue
                if 'preclaimRejection' in j['result']:
                    proof=j['result']['preclaimRejection']
                    require(digest(j['run'].encode())==REJECT_RUN_HASH and proof==json.loads(safe_file(STATE/j['run']/'closed-timezone-rejection.json',16384)) and proof.get('nativeJournalSha256')==digest(read_worker_journal(j['run'])) and j['result']['closed']=={} and not j['result']['turns'] and not j['result']['spentAtoms'],'OLD_REJECTION_PROOF_CHANGED')
                    empty_admission(db,[r['id'] for r in dp['requests']],j['run'])
                require((PERMITS/('paused-'+j['run'])).is_file() and dp['userId']==owners[ds] and digest(safe_file(JOBS/j['run']/'http.log',8_000_000))==j['result']['nativeLogSha256'] and
                    safe_cost(bill_rows(db,j['run']),owners[ds],{r['id'] for r in dp['requests']})==j['result']['spentAtoms'],'PREVIOUS_JOB_COST_CHANGED')
        authority=None
        if args.resume_campaign:
            require(limit==100*10**9,'ORIGINAL_CAP_AND_PLAN_REQUIRED')
            verify_known_finished(st,db,owners,cases);no_holds(db,owners)
            authority=announce_grant(st,owners,evidence_id,settings['sourceSha256'])
        session_host=future_session_host(stack,pf,db,owners) if authority else None
        while True:
            if authority:grant_check(authority,st,owners,evidence_id,settings['sourceSha256'],os.getpid(),int(time.time()))
            pf_sha=pf.active_sha();require(pf_sha==SHA,'ACTIVE_SHA_CHANGED')
            closed,spent,_=state_summary(st);external_overlap(cases,{j['run'] for j in st['jobs']});current=[j for j in st['jobs'] if j['phase']!='finished'];require(len(current)<=1,'PARALLEL_GRANTS_DENIED')
            if not current:
                if len(closed)==len(cases):
                    show(status(st,cases));return 0 if all(x=='PASS' for x in closed.values()) else 1
                try:group=next_job(cases,closed,limit-spent)
                except ValueError:show(status(st,cases));raise
                ds=group[0]['dataset'];ensure_seal(pf,ds,bool(authority and SHA!=PREVIOUS_SHA))
                recent=max((x.get('startedAt',0) for x in st['jobs']),default=0)
                gap=0 if session_host is not None else 1 if authority and SHA!=PREVIOUS_SHA else 125 if authority else 35
                time.sleep(min(gap,max(0,gap-(time.time()-recent))))
                used=int(sql(db,'SELECT count(*) FROM finance.analyzer_chat WHERE user_id='+as_text(owners[ds])))
                require(0<=used<=100-len(group),'CHAT_SLOTS_INSUFFICIENT_NO_DELETION')
                j=make_job(group,settings,owners[ds],evidence,STATE)
                newids={x['id'] for x in json.loads(safe_file(STATE/j['run']/'draft.json',16384))['requests']}
                for old in st['jobs']:
                    require(not newids.intersection(x['id'] for x in json.loads(safe_file(STATE/old['run']/'draft.json',16384))['requests']),'NATIVE_REQUEST_ID_REUSED')
                if authority:j['ownerCampaign']=MANIFEST
                st['jobs'].append(j);atomic_json(meta,st)
            else:
                j=current[0];group=[by_id[i] for i in j['ids']];ds=group[0]['dataset']
            require(j['phase'] in ('draft','approved','start_requested','verified'),'UNKNOWN_CAMPAIGN_JOURNAL_PHASE')
            run=j['run'];folder=STATE/run;draft=json.loads(safe_file(folder/'draft.json',16384))
            require(str(uuid.UUID(run))==draft['runId']==run and ds==draft['dataset'] and draft['userId']==owners[ds] and
               not(set(j['ids'])&set(closed)) and sum(len(s['turns']) for s in group)*PER_TURN==int(draft['quoteAtoms'])==j['quote']<=limit-spent,'FROZEN_BUDGET_OR_OWNER_CHANGED')
            pp=PERMITS/('authorization-'+run+'.json')
            register_session_scope(session_host,j,group,draft)
            if j['phase']=='draft':
                show({'phase':'ISSUING_NATIVE_CHILD_PERMIT' if authority else 'AWAITING_NATIVE_OWNER_APPROVAL','dataset':ds,'run':run,'cases':j['ids'],'turns':len(draft['requests']),
                      'quoteRub':rub(j['quote']),'alreadySettledRub':rub(spent),'overallCapRub':rub(limit),'previousAuthorizationNotReused':True})
                if not os.path.lexists(pp) and authority and dt.datetime.now(dt.timezone.utc)>=dt.datetime.fromisoformat(draft['expiresAt']):
                    archive_expired_draft(st,meta,cases,j,owners,settings['sourceSha256'],evidence_id,db,pf);continue
                if not os.path.lexists(pp):
                    require(not (JOBS/run).exists(),'INCOMPLETE_AUTHORIZATION_RECONCILE')
                    require(dt.datetime.now(dt.timezone.utc)<dt.datetime.fromisoformat(draft['expiresAt']),'DRAFT_EXPIRED_NO_SEND')
                    role=['approve-campaign-child',str(folder/'draft.json'),str(ep),str(Path(__file__).absolute())] if authority else ['approve',str(folder/'draft.json'),str(ep)]
                    cmd=['/usr/bin/python3','-IB',str(OPS/'scripts/staging-operations/authorize-acceptance.py'),*role]
                    if authority:
                        ensure_seal(pf,ds,True)
                        if session_host is None:wait_login_headroom(db,owners[ds])
                        if dt.datetime.now(dt.timezone.utc)>=dt.datetime.fromisoformat(draft['expiresAt']):continue
                        try:authorization_result(cmd)
                        except ValueError as exc:
                            if str(exc)=='STAGING_ACCEPTANCE_WINDOW_INVALID' and dt.datetime.now(dt.timezone.utc)>=dt.datetime.fromisoformat(draft['expiresAt']) and not os.path.lexists(pp) and not os.path.lexists(JOBS/run):continue
                            if session_host is not None or str(exc)!='PREFLIGHT_HTTP_SIGN_IN_RATE_LIMITED' or j.get('authCooldownUsed'):raise
                            require(not os.path.lexists(pp) and not os.path.lexists(JOBS/run),'INCOMPLETE_AUTHORIZATION_RECONCILE')
                            empty_admission(db,[r['id'] for r in draft['requests']],run);no_holds(db,owners)
                            j['authCooldownUsed']=True;atomic_json(meta,st);show({'phase':'WAIT_AUTH_RATE_LIMIT','seconds':311});time.sleep(311)
                            continue # Recheck evidence, expiry and login headroom before the next attempt.
                    else:
                        a=subprocess.run(cmd,env=ENV,cwd='/');require(a.returncode==0,'OWNER_DID_NOT_APPROVE')
                require(json.loads(safe_file(pp,16384))==draft and json.loads(safe_file(JOBS/run/'job.json',16384))==json.loads(safe_file(folder/('job-'+run+'.json'),16384))
                        and digest(safe_file(JOBS/run/'evidence.json'))==evidence_id,'PUBLISHED_PERMIT_CHANGED')
                j['phase']='approved';atomic_json(meta,st)
            if j['phase']=='start_requested' and authority and ctl.root_request('paid status '+run).get('phase')=='approved':
                reconcile_unstarted(st,meta,ctl,db,pf,cases,j,draft,owners,evidence_id,settings['sourceSha256'])
                if j['phase']=='finished':continue
            if j['phase']=='approved':
                require(ctl.root_request('paid status '+run)['phase']=='approved','NATIVE_STATE_REQUIRES_RECONCILIATION')
                require(dt.datetime.now(dt.timezone.utc)<dt.datetime.fromisoformat(draft['expiresAt']),'PERMIT_EXPIRED_NO_SEND')
                if authority and SHA!=PREVIOUS_SHA and session_host is None:
                    wait=max(0,j.get('loginAfter',0)-int(time.time()));require(wait<=312,'LOGIN_CLOCK_INVALID')
                    if wait:show({'phase':'WAIT_WORKER_RATE_LIMIT','seconds':wait});time.sleep(wait)
                    wait_login_headroom(db,owners[ds],2)
                    require(dt.datetime.now(dt.timezone.utc)<dt.datetime.fromisoformat(draft['expiresAt']),'PERMIT_EXPIRED_NO_SEND')
                j['phase']='start_requested';j['startedAt']=int(time.time());atomic_json(meta,st)
                start=ctl.root_request('paid start '+run);require(start['phase'] in ('queued','running'),'NATIVE_START_NOT_CONFIRMED')
            if j['phase']=='start_requested':
                # Never submit a second start after a lost response. Follow same run ID only.
                end=time.monotonic()+3600;seen=None
                while time.monotonic()<end:
                    progress=ctl.root_request('paid status '+run);ph=progress['phase'];sub=progress.get('submitted',0)
                    if (ph,sub)!=seen:show({'phase':ph,'run':run,'submitted':sub,'planned':len(draft['requests'])});seen=(ph,sub)
                    if ph in ('runner_complete','reconciliation_required'):break
                    require(ph in ('approved','running','queued'),'NATIVE_PAUSED_OR_INTERRUPTED')
                    if ph=='approved' and end-time.monotonic()<3540:
                        if not authority:raise ValueError('START_REQUEST_NOT_CONFIRMED_NO_RESEND')
                        reconcile_unstarted(st,meta,ctl,db,pf,cases,j,draft,owners,evidence_id,settings['sourceSha256'])
                        break
                    time.sleep(3)
                else:raise ValueError('NATIVE_MONITOR_TIMEOUT_NO_RESEND')
                if j['phase']!='start_requested':continue
                require(pf.active_sha()==SHA,'ACTIVE_SHA_CHANGED')
                # Cost/scope/format/infra stops never get recast as functional failures.
                try:result=capture(db,group,j,draft,evidence_id,settings)
                except (KeyError,ValueError,OSError,TypeError):
                    pending_preview(j,cases);show(status(st,cases));raise
                require(spent+result['spentAtoms']<=limit and progress.get('submitted')==sum(r['status'] in ('PASS','FAIL') for r in result['turns']),'JOB_COUNT_OR_CAP_MISMATCH')
                j['result']=result;j['phase']='verified';atomic_json(meta,st)
            if j['phase']=='verified':
                # Close unused *already verified native* requests after a scenario FAIL;
                # no old permit becomes extra spend headroom for the next job.
                pause=ctl.root_request('paid pause '+run);require(pause['phase']=='paused' and (PERMITS/('paused-'+run)).is_file(),'OLD_GRANT_STILL_OPEN')
                require(safe_cost(bill_rows(db,run),owners[ds],{r['id'] for r in draft['requests']})==j['result']['spentAtoms'],'FINAL_COST_CHANGED')
                j['phase']='finished';atomic_json(meta,st);output_job(j)
def calendar_wait(now):
    from zoneinfo import ZoneInfo
    local=now.astimezone(ZoneInfo('Europe/Moscow'));day=local.date()+dt.timedelta(days=1)
    left=(dt.datetime.combine(day,dt.time(),tzinfo=local.tzinfo)-local).total_seconds()
    return int(left)+2 if 0<left<=5400 else 0
def free_gate(ctl):
    # At most one explicit start for this invocation; never retry a blocked or
    # interrupted gate, never accept an earlier SHA or a fresh empty checkpoint.
    read=lambda:ctl.root_request('offline status '+SHA)
    state=read();started=state.get('phase')=='missing'
    if started:
        delay=calendar_wait(dt.datetime.now(dt.timezone.utc))
        if delay:
            show({'phase':'WAIT_EXACT_GATE_MOSCOW_CALENDAR','seconds':delay,'paidCalls':0});time.sleep(delay)
            state=read();started=state.get('phase')=='missing'
        if started:state=ctl.root_request('offline start '+SHA)
    deadline=time.monotonic()+5400;previous=None;queued=time.monotonic()
    while True:
        require(state.get('sha')==SHA and type(state.get('paidCalls')) is int and state['paidCalls']==0,'FREE_GATE_IDENTITY_CHANGED')
        phase=state.get('phase');require(phase in ('queued','missing','running','interrupted','blocked','passed'),'FREE_GATE_STATUS_UNKNOWN')
        progress=(phase,state.get('completedBatches'),state.get('batches'))
        if previous!=progress:show({'freeGate':state,'modelRequests':0});previous=progress
        if phase in ('interrupted','blocked','passed'):return state
        if phase=='missing' and (not started or time.monotonic()-queued>=90):return state
        if time.monotonic()>=deadline:return state
        time.sleep(10);state=read()
def main():
    sys.dont_write_bytecode=True;os.umask(0o077)
    ap=argparse.ArgumentParser(description=__doc__);mode=ap.add_mutually_exclusive_group(required=True)
    for k in ('plan','preflight','prepare-free','run','report','recover-timezone','resume-campaign'):mode.add_argument('--'+k,action='store_true')
    ap.add_argument('--max-rub');ap.add_argument('--confirm');args=ap.parse_args()
    args.run=args.run or args.recover_timezone or args.resume_campaign
    require((args.run and args.max_rub and args.confirm==PACK) or (not args.run and not args.confirm and not args.max_rub),'EXPLICIT_MODE_AND_CAP_REQUIRED')
    if args.run and SHA!=PREVIOUS_SHA:require(args.resume_campaign and args.max_rub=='100','NEW_RELEASE_REQUIRES_BOUNDED_COMMAND')
    # --plan only needs local, hash-verified fixture bytes; standalone Timeweb operator uses ROOT.
    if args.plan:
        cases=load_catalog(ROOT if ROOT.is_dir() else Path(__file__).resolve().parents[2]);show(summary(cases));return 0
    ctl,pf,db,settings=environment();cases=load_catalog(ROOT)
    if args.preflight or args.prepare_free:
        v=summary(cases);v['offline']=free_gate(ctl) if args.prepare_free else ctl.root_request('offline status '+SHA);v['datasets']={}
        for ds in ('empty_workspace','standard_ledger','goal_history'):
            account=pf.dataset_account(ds);u=owner_for(db,account);used=int(sql(db,'SELECT count(*) FROM finance.analyzer_chat WHERE user_id='+as_text(u)))
            try:
                ensure_seal(pf,ds,args.prepare_free)
                # Same native no-generation account gate used before a weak-only paid job.
                pf.verify_account(account,isolated_quote=str(PER_TURN*9),request_count=9);ok='READY'
            except (ValueError,RuntimeError,subprocess.SubprocessError) as e:
                reason=str(e);ok=reason if re.fullmatch('[A-Z_a-z0-9]{2,100}',reason) else 'NATIVE_ACCOUNT_PREFLIGHT_BLOCKED'
            if ok=='READY' and owner_zone(db,u) is None:ok='FIXTURE_TIMEZONE_INITIALIZATION_REQUIRED'
            v['datasets'][ds]={'state':ok,'freeChatSlots':100-used,'totalNewChatsNeeded':sum(s['dataset']==ds for s in cases)}
        if v['offline']['phase']=='passed':
            evidence=pick_evidence(ctl);v['offlineExactReceipt']=gate(evidence)
        v['ready']=v['offline'].get('phase')=='passed' and all(x['state']=='READY' and x['freeChatSlots']>=x['totalNewChatsNeeded'] for x in v['datasets'].values())
        show(v);return 0 if v['ready'] else 2
    return run_campaign(args,cases,ctl,pf,db,settings,capvalue(args.max_rub) if args.run else None)
if __name__=='__main__':
    try:sys.exit(main())
    except KeyboardInterrupt:print('Прервано. Проверьте --report. Не создавайте другой пакет.',file=sys.stderr);sys.exit(1)
    except Exception as e:
        msg=str(e);show({'campaignStatus':'STOP_NO_BLIND_RETRY','code':msg if re.fullmatch('[A-Z_a-z0-9]{2,120}',msg) else 'NATIVE_OR_EVIDENCE_CHECK_FAILED','type':type(e).__name__});sys.exit(1)
