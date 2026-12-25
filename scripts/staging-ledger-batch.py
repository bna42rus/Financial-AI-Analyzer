"""Owner-approved, diagnostic-only bounded batch for fd562c4. Uses the published public gold, not generated test data."""
import argparse, datetime as dt, fcntl, hashlib, importlib.util, json, os, re, stat, subprocess, sys, time, uuid
from decimal import Decimal
from pathlib import Path
sys.dont_write_bytecode=True
LIVE='fd562c45c8b79b442a037a597459ac73507e982a'
BASE_HASH='ce256659f6850058ceb1e27821fa8935a4800327cde13542fdc6370d130ff7e0'
CATALOG='26114928cd831ba99ad3f5f845a796a150edd9e934a80614e05a579f742e09e1'
RELEASES=Path('/srv/cashneuro/staging/backend-releases')
HERE=Path(__file__).absolute()
INSTALLED=(HERE.name=='staging-ledger-batch.py' and HERE.parent.name=='scripts' and HERE.parent.parent.parent==RELEASES
           and bool(re.fullmatch('[a-f0-9]{40}',HERE.parent.parent.name)))
if INSTALLED:
    LIVE=HERE.parent.parent.name
    BASE_HASH='8f4b7cdfdd9f4fe17d534a7a3e22b15b12ceb158bd53528a48e3b797ec9d17f2'
ROOT=RELEASES/LIVE
PRESET='ledger-boundaries-v1'
FIRST=['food-bank-threshold-base','food-bank-upper-strict','food-bank-upper-inclusive']
# A separate opt-in prompt-quality probe, not a row of the unchanged 360-case catalog.
PROMPT_ID='prompt-gap-period-v1'
PROMPT_QUESTION='Покажи расходы в категории «Продукты» за тот период.'
def cases_for(selector,ids,release,data_node):
    if PROMPT_ID not in ids:return data_node(release,{'op':'plan','ids':ids})
    require(selector==PROMPT_ID and ids==[PROMPT_ID],'PROMPT_PROBE_MUST_RUN_ALONE')
    fingerprint=hashlib.sha256((PROMPT_ID+'\0'+PROMPT_QUESTION+'\0period/weak_one/no_read/no_write/retained').encode()).hexdigest()
    return [{'id':PROMPT_ID,'fixture':'supplemental-prompt-quality','sha':fingerprint,'expected':{'text':PROMPT_QUESTION}}]

def judge_prompt(response,b,r,detail):
    a=response.get('answer') or {};result=response.get('result') or {}
    checks=[]
    def add(k,e,v):checks.append({'check':k,'expected':e,'actual':v,'ok':e==v})
    add('status','ambiguous',result.get('status') if result.get('status') in ('ambiguous','completed','failed','waiting','unsupported') else None)
    add('fresh',True,result.get('replayed') is False)
    add('one_confirmed_model',True,b.get('receiptVerified') is True and b.get('providerExercised') is True and b.get('modelCalls')==1
        and r.get('calls')==1 and (r.get('timings') or {}).get('route')=='primary')
    add('missing','period',detail.get('missingField'));add('typed_reply','clarify',detail.get('relevance'))
    add('saved_original',True,(a.get('clarificationDraft') or {}).get('question')==PROMPT_QUESTION)
    add('user_question',True,a.get('mode')=='clarification' and (a.get('notice') or {}).get('code')=='TASK_CLARIFICATION_REQUIRED' and 'период' in str(a.get('text','')).lower())
    add('no_calculation_or_change',True,all(k not in a for k in ('query','result','analysis','report','calculation','proposal')))
    return {'ok':all(c['ok'] for c in checks),'checks':checks,'proofScope':'PROMPT_CLARIFICATION_ONLY','formalAcceptance':False}

NODE=r"""
import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {loadPublicAcceptanceFixtures} from './scripts/analyzer-v2-coverage.mjs';
import {evaluateFixtureTurn,weakOnlyRouteMatches,acceptanceValueAt} from './scripts/analyzer-acceptance-fixture.ts';
import {calendarExpected} from './scripts/analyzer-calendar-oracle.ts';
const input=JSON.parse(readFileSync(0,'utf8'));
const fs=(await loadPublicAcceptanceFixtures()).filter(f=>!f.execution&&f.corpus==='public_dev'&&f.dataSet==='standard_ledger');
const rows=fs.flatMap(f=>f.scenarios.filter(s=>s.turns.length===1&&s.turns[0].checks.some(c=>c.path==='answer.proposal'&&c.op==='absent')).map(s=>({fixture:f.id,sha:f.sha256,id:s.id,links:s.links,variant:s.variant,expected:s.turns[0]})));
if(rows.length!==360||new Set(rows.map(r=>r.id)).size!==rows.length||createHash('sha256').update(JSON.stringify(rows.map(r=>[r.fixture,r.sha,r.id]))).digest('hex')!==input.catalog)throw Error('CATALOG_CHANGED');
if(input.op==='list')console.log(JSON.stringify(rows.map(r=>({id:r.id,fixture:r.fixture,expectedRoute:r.expected.route}))));
else if(input.op==='plan')console.log(JSON.stringify(input.ids.map(id=>{const r=rows.find(x=>x.id===id);if(!r)throw Error('UNKNOWN_CASE');return r;})));
else if(input.op==='judge'){
 const r=rows.find(x=>x.id===input.id);if(!r)throw Error('UNKNOWN_CASE');const t=r.expected;
 const rowLabels=new Map(input.labels.map((id,i)=>[id,i+1])),ss=new Map(Object.entries(input.sections));
 const verdict=evaluateFixtureTurn({expected:t,scenario:r.id,links:r.links,variant:r.variant,turn:1},input.response,input.receipt,input.selection??undefined,ss,rowLabels,input.anchor??undefined);
 const checks=[];const add=(check,expected,actual,ok)=>checks.push({check,expected,actual,ok});
 add('status',t.status,verdict.statusOk?t.status:(/^[a-z_]{1,30}$/.test(input.response?.result?.status)?input.response.result.status:null),verdict.statusOk);
 add('fresh',true,input.response?.result?.replayed!==true,input.response?.result?.replayed!==true);
 for(const c of t.checks){
  const v=acceptanceValueAt(input.response,c.path),ok=!verdict.checks.some(x=>x.check===c.id&&x.path===c.path);
  let actual=c.op==='absent'?(v===undefined?'absent':'present'):c.op==='length'?(Array.isArray(v)?v.length:null):c.op==='contains'?(ok?'contains':'missing'):
   c.op==='point_values'?(Array.isArray(v)?v.slice(0,40).map(x=>{const n=x?.values?.[c.value.metric];return typeof n==='string'&&/^-?\d{1,32}$/.test(n)?n:null;}):null):
   ok?c.value:typeof v==='string'&&/^[a-zA-Z0-9._-]{1,36}$/.test(v)?v:typeof v==='number'||typeof v==='boolean'?v:'missing_or_different';
  add(c.id,c.op==='absent'?'absent':c.value,actual,ok);
 }
 if(t.selection)add('exact-selection',t.selection,input.selection,!verdict.checks.some(x=>x.check==='exact-selection'));
 for(const item of t.sectionSelections??[])add('exact-section-selection:'+item.path,item.labels,input.sections[item.path],!verdict.checks.some(x=>x.check==='exact-section-selection'&&x.path===item.path));
 for(const item of t.rowSelections??[]){const values=acceptanceValueAt(input.response,item.path);add('exact-displayed-rows:'+item.path,item.labels,Array.isArray(values)?values.map(v=>rowLabels.get(v.operationId)??-1):null,!verdict.checks.some(x=>x.check==='exact-displayed-rows'&&x.path===item.path));}
 if(t.calendarOracle){const g=input.anchor?calendarExpected(t.calendarOracle,input.anchor):null;add('calendar',g?{from:g.from,through:g.through,minor:g.value,labels:g.labels}:null,{anchor:input.anchor,labels:input.selection},!!g&&!verdict.checks.some(x=>x.check.startsWith('calendar-')));}
 const path=verdict.actualRoute==='server'||verdict.actualRoute==='weak_one';
 const diagnosticRoute=path&&weakOnlyRouteMatches(t.route,verdict.actualRoute);
 console.log(JSON.stringify({ok:checks.every(x=>x.ok)&&verdict.checks.length===0&&diagnosticRoute,checks,
  originalExpectedRoute:t.route,observedRoute:verdict.actualRoute,originalRouteMatches:verdict.routeOk,diagnosticRouteMatches:diagnosticRoute,failedAssertions:verdict.checks}));
}else throw Error('UNKNOWN_OPERATION');
"""


def require(value,code):
    if not value:raise ValueError(code)


def trust(path,private_dir=False):
    for p in [*reversed(path.parents),path]:
        st=p.lstat()
        require(st.st_uid==0 and not st.st_mode&0o022 and
                (stat.S_ISDIR(st.st_mode) if p!=path else stat.S_ISREG(st.st_mode) and st.st_nlink==1),'UNTRUSTED_PATH')
    if private_dir:require(not path.parent.stat().st_mode&0o077,'PRIVATE_OPERATOR_DIRECTORY_REQUIRED')


def core():
    here=Path(__file__).absolute();base=ROOT/'scripts/staging-ledger-diagnostic.py'
    require(os.geteuid()==0 and (INSTALLED or here.parent.parent==Path('/run') and
            re.fullmatch(r'cashneuro-smoke\.[A-Za-z0-9]{8}',here.parent.name) and here.name=='runner.py'),'ROOT_OPERATOR_REQUIRED')
    trust(here,not INSTALLED);trust(base)
    require(hashlib.sha256(base.read_bytes()).hexdigest()==BASE_HASH,'DEPLOYED_RUNNER_CHANGED')
    s=importlib.util.spec_from_file_location('deployed_runner',base);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m


def node(release,data,exe='/usr/bin/node'):
    call=subprocess.run([exe,'--experimental-transform-types','--input-type=module','-e',NODE],cwd=release,
        input=json.dumps({**data,'catalog':CATALOG},ensure_ascii=False).encode(),capture_output=True,timeout=30,
        env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8'})
    require(not call.returncode and 0<len(call.stdout)<2_000_000,'ORACLE_OR_CATALOG_UNAVAILABLE')
    return json.loads(call.stdout)


def choose(selector):
    ids=FIRST[:] if selector==PRESET else selector.split(',')
    require(1<=len(ids)<=3 and len(set(ids))==len(ids) and all(re.fullmatch('[a-z0-9-]{1,96}',i) for i in ids),'SELECT_1_TO_3_DISTINCT_CASES')
    return ids


def cap_atoms(raw,quote,n):
    require(isinstance(raw,str),'EXPLICIT_CAP_REQUIRED')
    raw=raw.replace(',','.')
    require(re.fullmatch(r'(?:0|[1-9]\d?)(?:\.\d{1,9})?',raw),'EXPLICIT_CAP_REQUIRED')
    cap=int(Decimal(raw)*10**9)
    require(0<quote*n<=cap<=10*10**9,'AGGREGATE_BUDGET_NOT_APPROVED')
    return cap


def rub(atoms):return str(Decimal(atoms)/10**9)


def printj(obj):print(json.dumps(obj,ensure_ascii=False,separators=(',',':')),flush=True)


def path_value(r,path):
    for piece in path.split('.'):
        if isinstance(r,list) and piece.isdecimal() and int(piece)<len(r):r=r[int(piece)]
        elif isinstance(r,dict) and piece in r:r=r[piece]
        else:return None
    return r


def load_billing(m,cost,settings,email,j):
    b=m.billing(cost,settings,email,j)
    # Original route verifier additionally requires matching phase/reservation metadata.
    r=json.loads(m.sql(cost.account,cost.query(settings,[j['request']],account_email=email,diagnostic=j)))['requests'][0]
    require(int(r['calls'])==b['modelCalls'] and int(r['heldAtoms'])==int(Decimal(b['heldRub'])*10**9)
            and int(r['spentAtoms'])==int(Decimal(b['settledRub'])*10**9),'RECEIPT_CHANGED')
    return b,{k:r[k] for k in ('calls','billing','heldAtoms','timings')}


def failure_projection(m,cost,j,question):
    # Only this authenticated synthetic owner and request, never history, raw messages,
    # account IDs or provider output. Names are echoed only if attested by this public question.
    user=j['user'];req=j['request']
    require(isinstance(user,str) and re.fullmatch('[A-Za-z0-9_-]{1,256}',user) and
            re.fullmatch('[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',req),'INVALID_DIAGNOSTIC_SCOPE')
    sql="""BEGIN READ ONLY; SET LOCAL statement_timeout='5s';
    SELECT json_build_object('codes',(SELECT json_agg(DISTINCT v) FROM jsonb_path_query(
      jsonb_build_array(t.reply->'result',a.receipt#>'{result,result}',t.reply#>'{answer,notice}'),'lax $.**.code') v
      WHERE v#>>'{}' ~ '^[A-Z][A-Z_0-9]{2,100}$'),
      'relevance',a.receipt#>>'{calls,0,value,relevance}','missingField',a.receipt#>>'{calls,0,value,missing,field}',
      'intent',jsonb_build_object('action',CASE WHEN a.receipt#>>'{calls,0,value,relevance}'='ledger_delta' THEN 'read' ELSE a.receipt#>>'{calls,0,value,intent,action}' END,
      'metric',coalesce(a.receipt#>>'{calls,0,value,intent,parameters,metric}',a.receipt#>>'{calls,0,value,intent,metric}',a.receipt#>>'{calls,0,value,add,metric}'),
      'grouping',coalesce(a.receipt#>>'{calls,0,value,intent,parameters,grouping}',a.receipt#>>'{calls,0,value,intent,grouping}',a.receipt#>>'{calls,0,value,add,grouping}'),
      'conditions',(SELECT jsonb_agg(jsonb_build_object('field',left(j->>'field',30),'op',left(j->>'op',16),
      'expression',left(j->>'expression',100))) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(a.receipt#>'{calls,0,value,intent,parameters,conditions}')='array'
      THEN a.receipt#>'{calls,0,value,intent,parameters,conditions}' WHEN jsonb_typeof(a.receipt#>'{calls,0,value,intent,conditions}')='array'
      THEN a.receipt#>'{calls,0,value,intent,conditions}' WHEN a.receipt#>>'{calls,0,value,relevance}'='ledger_delta' AND jsonb_typeof(a.receipt#>'{calls,0,value,add,conditions}')='array'
      THEN a.receipt#>'{calls,0,value,add,conditions}' ELSE '[]'::jsonb END) j)))
      FROM finance.analyzer_task_request t JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(t.user_id,t.id)
      WHERE t.user_id=convert_from(decode('%s','hex'),'UTF8') AND t.id='%s'::uuid; ROLLBACK;""" % (user.encode().hex(),req)
    x=json.loads(m.sql(cost.account,sql));return scrub_failure(x,question)

def scrub_failure(x,question):
    fields={'period','postedPeriod','accounts','categories','bank','counterparties','merchant','amount','kind','role'}
    r=x.get('intent') or {};q=question.casefold().replace('ё','е')
    conditions=[]
    for c in (r.get('conditions') or [])[:12]:
        f=c.get('field');v=c.get('expression');normalized=v.casefold().replace('ё','е') if isinstance(v,str) else ''
        # Letter/number labels must already be public in this *specific* fixture. A common
        # normalized bank nominative may be a prefix of its explicit inflected form.
        ok=bool(normalized and normalized in q and len(v)<=80)
        if f=='amount' and isinstance(v,str) and re.fullmatch(r'(?:[<>]=?|[≥≤=])\s*\d{1,9}(?:[.,]\d{1,2})?',v):
            n=re.search(r'\d+(?:[.,]\d+)?',v).group();ok=bool(re.search(r'(?<!\d)'+re.escape(n)+r'(?!\d)',q))
        conditions.append({'field':f if f in fields else 'other','op':c.get('op') if c.get('op') in ('set','clear','use_current') else 'other','expression':v if ok else '[not a verified public literal]'})
    closed=lambda k,allowed:r.get(k) if r.get(k) in allowed else None
    return {'codes':[v for v in x.get('codes') or [] if isinstance(v,str) and re.fullmatch('[A-Z][A-Z_0-9]{2,100}',v)][:8],
      'relevance':x.get('relevance') if x.get('relevance') in ('financial','ambiguous','unrelated','clarify','ledger_delta') else None,
      'missingField':x.get('missingField') if x.get('missingField') in ('metric','period','amount','grouping','entity','reference','unit','dependency','task') else None,
      'modelIntent':{'action':closed('action',('read','report','calculate','clarify','explain')),
        'metric':closed('metric',('expenses','income','operation_count','refunds','gross_expenses')),
        'grouping':closed('grouping',('none','category','merchant','bank','account','time','operation')),
        'conditions':conditions}}


def totals(rows):
    bs=[r.get('totals') for r in rows];known=[b for b in bs if b is not None]
    cost=sum((Decimal(b['settledRub']) for b in known),Decimal(0))
    return {'processedCases':len(rows),'modelCallsConfirmed':sum(b['modelCalls'] for b in known),
      'serverOnlyVerified':sum(bool(b['receiptVerified'] and not b['providerExercised']) for b in known),
      'inputTokens':sum(b['inputTokens'] for b in known),'outputTokens':sum(b['outputTokens'] for b in known),
      'knownSettledRub':str(cost),'knownHeldRub':str(sum((Decimal(b['heldRub']) for b in known),Decimal(0))),
      'finalConfiguredCostRub':str(cost) if len(known)==len(bs) and all(b['receiptVerified'] for b in known) else None,
      'totalRequestMs':sum(r.get('elapsedMs') or 0 for r in rows)}


def run_serial(cases,one):
    results=[]
    for case in cases:
        try:r=one(case)
        except Exception as e:
            # Even a late journal I/O exception must never lead to a retry or a guessed zero charge.
            code=str(e);r={'case':case['id'],'status':'STOP_NO_RETRY','code':code if re.fullmatch('[A-Z_0-9]{2,100}',code) else 'NOT_CONFIRMED','totals':None,'elapsedMs':None}
            printj(r)
        results.append(r)
        if r['status']!='PASS':break
    return results


def execute():
    ap=argparse.ArgumentParser(description=__doc__);op=ap.add_mutually_exclusive_group(required=True)
    op.add_argument('--run',metavar='PRESET_OR_CASE_IDS');op.add_argument('--report',metavar='PRESET_OR_CASE_IDS');op.add_argument('--list',action='store_true')
    ap.add_argument('--max-rub');ap.add_argument('--confirm-run');args=ap.parse_args()
    m=core();m.active(LIVE);os.umask(0o077)
    if args.list:
        require(not args.max_rub and not args.confirm_run,'READ_ONLY_FLAGS_REQUIRED')
        printj({'catalogSha256':CATALOG,'cases':node(ROOT,{'op':'list'}),'supplementalDiagnostics':[PROMPT_ID],'paidCalls':0});return 0
    selector=args.run or args.report;ids=choose(selector);cases=cases_for(selector,ids,ROOT,node)
    require([c['id'] for c in cases]==ids,'CATALOG_MISMATCH')
    conf=Path('/etc/cashneuro/ai/assistant-staging.json');m.safe(conf,private=True)
    require(conf.stat().st_size<=65536,'INVALID_CONFIGURATION')
    settings=json.loads(conf.read_bytes());quote=m.rate_quote(settings)
    plan_key=hashlib.sha256(json.dumps([LIVE,CATALOG,ids],separators=(',',':')).encode()).hexdigest()
    m.WORK.mkdir(mode=0o700,exist_ok=True);m.safe(m.WORK,True,True)
    batch=m.WORK/('batch-'+plan_key+'.json');jp=lambda id:m.WORK/(LIVE+'-'+id+'.json')
    ops=m.load(ROOT/'scripts/staging-ssh-preflight.py');cost=m.load(ROOT/'scripts/diagnose-analyzer-cost-staging.py')
    a=ops.dataset_account('standard_ledger');email=a['email']
    with os.fdopen(os.open(m.WORK/'lock',os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW,0o600),'r+') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if args.report or batch.exists():
            require(batch.is_file(),'BATCH_NOT_FOUND');m.safe(batch,private=True)
            rows=[]
            for id in ids:
                if jp(id).is_file():
                    m.safe(jp(id),private=True);j=json.loads(jp(id).read_bytes());r={**j.get('result',{'status':'NOT_CONFIRMED','elapsedMs':None}),'case':id,'requestId':j['request']}
                    try:r['totals']=m.billing(cost,settings,email,j)
                    except Exception:r['totals']=None
                    rows.append(r);printj(r)
            printj({'status':'PREVIOUS_BATCH_NO_RESEND','notRun':ids[len(rows):],'totals':totals(rows)});return 0
        require(sys.stdin.isatty() and args.confirm_run==selector,'EXPLICIT_OPERATOR_APPROVAL_REQUIRED')
        cap=cap_atoms(args.max_rub,quote,len(ids))
        require(all(not jp(id).exists() for id in ids),'CASE_ALREADY_JOURNALED_NO_RESEND')
        # Refuse a new diagnostic after an interrupted or still-unreconciled prior
        # run, even if the caller changes case IDs. Never clear or rewrite old receipts.
        for prev in m.WORK.glob('[0-9a-f]'*40+'-*.json'):
            m.safe(prev,private=True);h=json.loads(prev.read_bytes())
            settled=(h.get('result') or {}).get('totals') or {}
            require(h.get('result') and settled.get('finalConfiguredCostRub') is not None and
                    Decimal(settled.get('heldRub','1'))==0,'PREVIOUS_DIAGNOSTIC_NEEDS_RECONCILIATION')
        printj({'kind':'diagnostic_only_NOT_ACCEPTANCE','sha':LIVE,'catalogSha256':CATALOG,'cases':ids,
          'ownerCapRub':rub(cap),'maximumConfiguredRub':rub(quote*len(ids)),'maxCalls':len(ids),'maxPerCase':1,'stopAtFirstFailure':True})
        # Verify/rebind only an existing exact synthetic snapshot. Never seed.
        provision=ROOT/'scripts/provision-analyzer-standard-staging.py';m.safe(provision)
        cmd=['/usr/bin/python3','-I',str(provision),'--sha',LIVE,'--dataset','standard_ledger','--account-stdin']
        def provision_mode(mode):return subprocess.run([*cmd,mode],input=(email+'\n').encode(),capture_output=True,env=m.ENV,timeout=140)
        proof=provision_mode('--verify')
        if proof.returncode:
            require(proof.stdout.strip()==b'ACCEPTANCE_SEAL_NOT_READY' and provision_mode('--renew-existing').returncode==0
                    and provision_mode('--verify').returncode==0,'STANDARD_SEAL_NOT_VERIFIED')
        m.active(LIVE)
        orig=json.loads(m.sql(cost.account,cost.query(settings,[],account_email=email)))
        require(orig['accountFound'] and int(orig['heldAtoms'])==0,'UNRESOLVED_PRIOR_BILLING')
        ids_owner=m.sql(cost.account,"BEGIN READ ONLY; SELECT user_id FROM commerce.account_directory WHERE status='active' AND lower(email)=convert_from(decode('"+email.encode().hex()+"','hex'),'UTF8'); ROLLBACK;").splitlines()
        require(len(ids_owner)==1 and re.fullmatch('[A-Za-z0-9_-]{1,256}',ids_owner[0]),'ACCOUNT_CHANGED')
        sess=m.Session()
        try:
            health=sess.request('/health');require(health.get('profile')=='finance' and health.get('analyzerNext')=='all-staging' and health.get('models',{}).get('weak')=='ready','STAGING_NOT_READY')
            auth=sess.request('/auth/sign-in/email',{'email':email,'password':a['password']});s=sess.request('/session')
            require(auth.get('status')=='authenticated' and s.get('scope')=='active' and 'finance' in s.get('capabilities',[]) and s.get('email','').lower()==email.lower(),'WRONG_SESSION')
            def sealed():
                state=sess.request('/finance/analyzer-state',{});v=state.get('syntheticAcceptance') or {}
                require(state.get('syntheticStrongEligible') is True and v.get('dataSet')=='standard_ledger' and v.get('workspaceTotal')==20 and
                        isinstance(v.get('labels'),list) and len(v['labels'])==len(set(v['labels']))==20 and re.fullmatch('[a-f0-9]{64}',v.get('sealSha256','')),'WRONG_SEAL')
                return v
            seal=sealed();summary=sess.request('/finance/summary',{'compact':True});ctx=sess.request('/finance/analyzer-context',{'generation':summary['generation']})
            require(seal['generation']==summary['generation'] and seal['revision']==summary['revision'] and ctx.get('filter')=={},'WRONG_SCOPE')
            permit_dir=m.PERMITS;permit_dir.mkdir(mode=0o755,exist_ok=True);m.safe(permit_dir,True);os.chmod(permit_dir,0o755)
            m.write(batch,{'sha':LIVE,'ids':ids,'cap':str(cap),'quote':str(quote),'catalog':CATALOG},exclusive=True)
            debited=0
            def one(c):
                nonlocal debited
                m.active(LIVE);id=c['id'];require(sealed()==seal and debited+quote<=cap,'BATCH_CAP_OR_SEAL_CHANGED')
                turn=c['expected'];text=turn['text'];run=str(uuid.uuid4());req=str(uuid.uuid4());chat=str(uuid.uuid4())
                opened=sess.request('/finance/analyzer-chat',{'id':chat,'create':True})
                body={'id':req,'chatId':chat,'chatEpoch':opened['chatEpoch'],'generation':summary['generation'],'globalRevision':ctx['revision'],'text':text}
                stamp=dt.datetime.now(dt.timezone.utc);anchor=lambda:(dt.datetime.now(dt.timezone.utc)+dt.timedelta(hours=3)).date().isoformat()
                grant={'version':'cashneuro-staging-diagnostic/1','run':run,'request':req,'user':ids_owner[0],'source':settings['sourceSha256'],'sha':LIVE,
                    'bodyHash':hashlib.sha256(json.dumps(body,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest(),
                    'seal':seal['sealSha256'],'start':m.ISO(stamp),'end':m.ISO(stamp+dt.timedelta(minutes=4)),'capAtoms':str(quote)}
                j={**{k:grant[k] for k in ('run','request','user','start','end')},'quote':str(quote),'plan':plan_key}
                permit=permit_dir/(run+'.json');m.write(jp(id),j,exclusive=True)
                res={'case':id,'status':'STOP_NO_RETRY','requestId':req,'runId':run,'fixture':c['fixture'],'fixtureSha256':c['sha'],'question':text,'totals':None,'elapsedMs':None}
                try:
                    m.write(permit,grant,exclusive=True,mode=0o644);debited+=quote;before=anchor();began=time.monotonic()
                    try:response=sess.request('/finance/analyzer-diagnostic',body,grant=run)
                    finally:res['elapsedMs']=round((time.monotonic()-began)*1000)
                    after=anchor()
                    b,r=load_billing(m,cost,settings,email,j);res['totals']=b
                    require(b['receiptVerified'] and Decimal(b['heldRub'])==0,'UNCERTAIN_BILLING')
                    def selected(path):
                        q=path_value(response,path)
                        if not isinstance(q,dict) or not isinstance(q.get('filter'),dict) or not isinstance(q.get('metric'),str):return None
                        v=sess.request('/finance/operations-selection',{'generation':summary['generation'],'revision':summary['revision'],'query':{'filter':{**q['filter'],'metric':q['metric']}}})
                        return sorted(seal['labels'].index(i)+1 if i in seal['labels'] else -1 for i in v['operationIds'])
                    selection=selected('answer.query') if 'selection' in turn or 'calendarOracle' in turn else None
                    sections={x['path']:selected(x['path']) for x in turn.get('sectionSelections',[])}
                    if id==PROMPT_ID:
                        detail=failure_projection(m,cost,j,text);res['diagnosis']=detail
                        verdict=judge_prompt(response,b,r,detail)
                    else:verdict=node(ROOT,{'op':'judge','id':id,'response':response,'receipt':r,'labels':seal['labels'],'selection':selection,'sections':sections,'anchor':before if before==after else None})
                    unchanged=sealed()==seal
                    res.update(verdict);res['datasetUnchanged']=unchanged;res['status']='PASS' if unchanged and verdict['ok'] else 'FAIL'
                    if res['status']=='FAIL' and 'diagnosis' not in res:
                        try:res['diagnosis']=failure_projection(m,cost,j,text)
                        except Exception:res['diagnosis']={'code':'STORED_DETAIL_UNAVAILABLE'}
                except Exception as e:
                    code=str(e);res['code']=code if re.fullmatch('[A-Z_0-9]{2,100}',code) else 'NOT_CONFIRMED'
                    try:res['totals']=m.billing(cost,settings,email,j)
                    except Exception:pass
                finally:permit.unlink(missing_ok=True)
                m.write(jp(id),{**j,'result':res});printj(res);return res
            rows=run_serial(cases,one);ok=len(rows)==len(ids) and all(r['status']=='PASS' for r in rows)
            printj({'batchStatus':'PASS' if ok else 'STOP','notRun':ids[len(rows):],'totals':totals(rows),'formalAcceptance':False})
            return 0 if ok else 1
        finally:
            if sess.cookies:
                try:sess.request('/auth/sign-out',{})
                except Exception:pass


if __name__=='__main__':
    try:sys.exit(execute() or 0)
    except Exception as e:
        msg=str(e);printj({'batchStatus':'STOP_NO_RETRY','code':msg if re.fullmatch('[A-Z_0-9]{2,100}',msg) else 'PREFLIGHT_OR_RECONCILIATION_REQUIRED'});sys.exit(1)
