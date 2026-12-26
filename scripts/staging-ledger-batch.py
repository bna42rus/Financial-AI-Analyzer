"""Owner-approved single-turn diagnostics. All financial expectations come from the frozen public catalog."""
import argparse, datetime as dt, fcntl, hashlib, importlib.util, json, os, re, stat, subprocess, sys, time, uuid, shutil
from decimal import Decimal
from pathlib import Path
sys.dont_write_bytecode=True
# Portable copy of this script is explicitly pinned to the installed release.
LIVE='37788a7e503b74a256f05d881deed99ad9dac7e7'
BASE_HASH='8f4b7cdfdd9f4fe17d534a7a3e22b15b12ceb158bd53528a48e3b797ec9d17f2'
PORTABLE_FILES={'staging-ledger-batch.py':'4840eaff35c80ae5c0a5c7e7d884bfc7d012751e886ab41d53f9da30dcc1c4c9',
 'analyzer-acceptance-fixture.ts':'59e09d15ad84edf7c2528e3ca9d3db40c572cdfb85284b1e6025cf6f8e9fe6e0',
 'analyzer-v2-coverage.mjs':'964a425cac389964fff4edf07e6d83f439db74bb5cc9ae252e42431f2beba949',
 'analyzer-calendar-oracle.ts':'f43791efa7745bc476eceb3b7d2ba8e6ad603b686a924fb62885ee21bd4712ab',
 'staging-ssh-preflight.py':'d580881c6349e53d4262c39285249284f1fa2a42c8fe5fecfaf9696c841580b8',
 'diagnose-analyzer-cost-staging.py':'1efd4761393769332b1fe0656a815bbd58d1ce08cb1b04f18e6e6ba849290d15',
 'diagnose-analyzer-account-staging.py':'c47d0302c8b67344b11514a28a48e745b1058abeffd4507826c09ce838d5eef2',
 'provision-analyzer-standard-staging.py':'b4745ddb11733af700f97add30ff1faae17dbeaa3269c75b050911d24d1af9fa'}
CATALOG='26114928cd831ba99ad3f5f845a796a150edd9e934a80614e05a579f742e09e1'
RELEASES=Path('/srv/cashneuro/staging/backend-releases')
HERE=Path(__file__).absolute()
INSTALLED=(HERE.name=='staging-ledger-batch.py' and HERE.parent.name=='scripts' and HERE.parent.parent.parent==RELEASES
           and bool(re.fullmatch('[a-f0-9]{40}',HERE.parent.parent.name)))
if INSTALLED:
    LIVE=HERE.parent.parent.name
    BASE_HASH='c0b3c2268ecfa654683f7ccde50e66aaa7fd91c708be19eeb1da3e84d242ee93'
ROOT=RELEASES/LIVE
PRESET='ledger-boundaries-v1'
FIRST=['food-bank-threshold-base','food-bank-upper-strict','food-bank-upper-inclusive']
REMAINING='remaining-public-ledger-v1'
TESTED=frozenset(FIRST+['weak-october-ledger','food-bank-threshold-spoken','weak-october-refund-expenses','weak-november-income-expenses',
 'expense-category-share-baseline','expenses-two-accounts-baseline','mean-purchase-comparison-baseline',
 'weekly-chart-baseline','recurring-evidence-baseline','clock-unknown-baseline'])
START15=['food-bank-threshold-structural','weak-november-refund-expenses','food-bank-equality','unlinked-refund-period-baseline',
 'expense-subcategory-breakdown-baseline','expenses-two-categories-baseline','daily-calendar-mean-baseline','previous-month-baseline',
 'excluded-expense-period-baseline','matched-calendar-month-baseline','bank-category-strict-amount-structural','observed-recurring-scope-baseline',
 'n24-debit-bridge-baseline','partial-refund-baseline','income-stability-baseline']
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
    if not INSTALLED:
        for name,digest in PORTABLE_FILES.items():
            f=ROOT/'scripts'/name;trust(f);require(hashlib.sha256(f.read_bytes()).hexdigest()==digest,'PINNED_RELEASE_CHANGED')
        manifest=ROOT/'apps/web/dist/release.json';trust(manifest)
        mf=json.loads(manifest.read_bytes());require(mf.get('revision')==LIVE and mf.get('mode')=='connected' and mf.get('profile')=='finance','RELEASE_MANIFEST_MISMATCH')
    s=importlib.util.spec_from_file_location('deployed_runner',base);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m


def node(release,data,exe='/usr/bin/node'):
    call=subprocess.run([exe,'--experimental-transform-types','--input-type=module','-e',NODE],cwd=release,
        input=json.dumps({**data,'catalog':CATALOG},ensure_ascii=False).encode(),capture_output=True,timeout=30,
        env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8'})
    require(not call.returncode and 0<len(call.stdout)<2_000_000,'ORACLE_OR_CATALOG_UNAVAILABLE')
    return json.loads(call.stdout)


def choose(selector,all_rows=None):
    if selector==REMAINING:
        all_ids=[r['id'] for r in all_rows or []]
        require(len(all_ids)==len(set(all_ids))==360 and len(TESTED)==13 and TESTED<=set(all_ids) and len(START15)==len(set(START15))==15 and set(START15)<=set(all_ids)-TESTED,'FROZEN_REMAINING_PLAN_CHANGED')
        return START15+[id for id in all_ids if id not in TESTED and id not in START15]
    ids=FIRST[:] if selector==PRESET else START15[:] if selector=='diverse-ledger-15-v1' else selector.split(',')
    require(1<=len(ids)<=20 and len(set(ids))==len(ids) and all(re.fullmatch('[a-z0-9-]{1,96}',i) for i in ids),'SELECT_1_TO_20_DISTINCT_CASES')
    return ids


def cap_atoms(raw,quote,n,rolling=False):
    require(isinstance(raw,str),'EXPLICIT_CAP_REQUIRED')
    raw=raw.replace(',','.')
    require(re.fullmatch(r'(?:0|[1-9]\d?)(?:\.\d{1,9})?',raw),'EXPLICIT_CAP_REQUIRED')
    cap=int(Decimal(raw)*10**9)
    require(0<quote*(1 if rolling else n)<=cap<=10*10**9,'AGGREGATE_BUDGET_NOT_APPROVED')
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
      'finalConfiguredCostRub':str(cost) if len(known)==len(bs) and all(b['receiptVerified'] and Decimal(b['heldRub'])==0 for b in known) else None,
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


def confirmed_atoms(b,quote):
    # m.billing() independently reconciles provider/model/slot/reserve/actual cost with PG.
    if not isinstance(b,dict) or b.get('receiptVerified') is not True or b.get('modelCalls') not in (0,1):return None
    try:
        paid=Decimal(b['settledRub'])*10**9
        if not paid.is_finite() or paid!=int(paid) or not 0<=paid<=quote or Decimal(b['heldRub'])!=0 or Decimal(b['finalConfiguredCostRub'])*10**9!=paid:return None
        if b['providerExercised']!=(b['modelCalls']==1) or bool(paid)!=bool(b['modelCalls']):return None
        return int(paid)
    except (ValueError,TypeError,KeyError,ArithmeticError):return None


def failed_execution_route(doc,j,r,quote,rejected=None):
    """Prove how the call actually completed, NOT whether its product interpretation was right.
    Accept only the independently stored final synthetic request, one confirmed primary weak
    understanding (or none), and checked arithmetic. This never changes the original verdict."""
    def refuse(code):
        if rejected is not None:rejected.append(code)
        return None
    b=r.get('totals') or {}
    if confirmed_atoms(b,quote) is None or r.get('status')!='FAIL' or not all(r.get(k) is True for k in ('datasetUnchanged','noProposal','freshReply')):return refuse('FAIL_RECEIPT_OR_SCOPE_UNCONFIRMED')
    t=doc.get('task') or {};msg=doc.get('message') or {};ch=doc.get('chat') or {};body=t.get('body') or {};answer=msg.get('answer')
    if not (t.get('id')==j['request']==msg.get('id') and t.get('project')=='staging/diagnostic/'+j['run'] and t.get('state')=='completed' and
            re.fullmatch('[a-f0-9]{64}',t.get('grant') or '') and re.fullmatch('[a-f0-9]{64}',doc.get('receiptHash') or '') and
            ch.get('id')==body.get('chatId')==j['chat'] and ch.get('epoch')==body.get('chatEpoch')==j['chatEpoch'] and
            body.get('text')==msg.get('question')==r.get('question') and doc.get('taskCount')==doc.get('messageCount')==1 and
            isinstance(answer,dict) and 'proposal' not in answer and msg.get('action') is None):return refuse('FAIL_CHAT_OWNER_SCOPE_OR_WRITE_UNCONFIRMED')
    receipt=doc.get('receipt') or {};timing=(receipt.get('result') or {}).get('timings') or {};com=doc.get('commercial') or {}
    calls=receipt.get('calls');traces=timing.get('calls');costs=com.get('cost');ds=com.get('dispatch');n=b['modelCalls']
    # A refused *before-dispatch* semantic reviewer is timed by observed(). It is
    # not a second transport or a payment. Accept exactly the shape reproduced
    # through the ordinary staging API, never an unknown/reserved second call.
    if isinstance(traces,list) and len(traces)==2 and n==1:
        extra=traces[1];failed=(t.get('reply') or {}).get('result') or {}
        if not (isinstance(extra,dict) and extra.get('phase')=='check_changes' and extra.get('reserved') is False
                and extra.get('model')=='openai/gpt-oss-120b' and extra.get('contract')=='cashneuro-next-review/1'
                and timing.get('reviewDecision')=='model_review' and timing.get('failureCode')=='SEMANTIC_REVIEW_FAILED'
                and failed.get('status')=='failed' and failed.get('code')=='SEMANTIC_REVIEW_FAILED' and failed.get('replayed') is False
                and (receipt.get('result') or {}).get('result')==failed):return refuse('FAIL_REVIEW_DISPATCH_NOT_EXCLUDED')
        traces=traces[:1]
    if (timing.get('routeReason') or receipt.get('route') or not all(isinstance(xs,list) and len(xs)==n for xs in (calls,traces,costs))
         or not isinstance(ds,list) or any(row.get('state')!='completed' for row in ds)):return refuse('FAIL_TRANSPORT_COUNT_OR_RECOVERY_UNCONFIRMED')
    if n==0:return 'server' if timing.get('route')=='server' and not ds else refuse('FAIL_LOCAL_ROUTE_UNCONFIRMED')
    trace=traces[0];call=calls[0];cost=costs[0];model='openai/gpt-oss-120b'
    if (timing.get('route')!='primary' or trace.get('phase')!='understand' or trace.get('model')!=model or trace.get('reserved') is not True
         or call.get('state')!='received' or call.get('phase')!='understand' or call.get('transport') or call.get('code') or 'value' not in call
         or cost.get('project')!=t['project'] or cost.get('step')!='assistant_0' or cost.get('model')!=model or cost.get('quoted')!=model
         or cost.get('state')!='settled' or cost.get('reserved')!=str(quote) or cost.get('spent')!=str(confirmed_atoms(b,quote))
         or cost.get('input')!=b.get('inputTokens') or cost.get('output')!=b.get('outputTokens')
         or len(ds)!=1 or ds[0].get('step')!='assistant_0' or ds[0].get('usage')!='reported'):return refuse('FAIL_PRIMARY_COST_OR_TRANSPORT_UNCONFIRMED')
    return 'weak_one'


def collection_safe(r,quote):
    if confirmed_atoms(r.get('totals'),quote) is None or r.get('datasetUnchanged') is not True or r.get('status') not in ('PASS','FAIL'):return False
    if r.get('noProposal') is False or r.get('freshReply') is False:return False
    if r.get('status')=='PASS':return True
    # A product verdict may fail, but the live route itself must be proved, not
    # unknown/recovered/strong, and neither stale output nor a proposal is acceptable.
    c=r.get('checks') or []
    route=r.get('observedRoute')
    if route=='unclassified':route=r.get('verifiedExecutionRoute')
    return (route in ('server','weak_one') and r['totals']['modelCalls']==int(route=='weak_one') and
            any(x.get('check')=='fresh' and x.get('ok') is True for x in c) and
            any(x.get('expected')=='absent' and x.get('actual')=='absent' and x.get('ok') is True
                for x in c) and r.get('noProposal') is True and r.get('freshReply') is True)


def run_collection(cases,one,prior,cap,quote,collect,pause=lambda:None,started=lambda id:True):
    rows=list(prior);costs=[confirmed_atoms(r.get('totals'),quote) for r in rows]
    if any(n is None for n in costs) or any(not collection_safe(r,quote) for r in rows):return rows,'RECONCILIATION_REQUIRED'
    spent=sum(costs);done={r['case'] for r in rows}
    require(len(done)==len(rows),'DUPLICATE_JOURNAL')
    if spent>cap:return rows,'CAP_ALREADY_SPENT'
    if any(r['status']!='PASS' for r in rows) and not collect:return rows,'FIRST_FAILURE'
    for case in cases:
        if case['id'] in done:continue
        # Reserve the FULL price bound logically before any call. There is exactly
        # one in-flight request, a process-wide lock and a durable exclusive case journal.
        if spent+quote>cap:return rows,'NEXT_FULL_RESERVE_EXCEEDS_CAP'
        pause()
        try:r=one(case)
        except Exception as e:
            code=str(e);code=code if re.fullmatch('[A-Z_0-9]{2,100}',code) else 'OPERATOR_ERROR_NO_RETRY'
            if started(case['id']):rows.append({'case':case['id'],'status':'STOP_NO_RETRY','code':code,'totals':None,'elapsedMs':None})
            return rows,code
        rows.append(r);charge=confirmed_atoms(r.get('totals'),quote)
        if charge is None or not collection_safe(r,quote):return rows,r.get('routeProofBlocker') or r.get('code') or 'RECEIPT_SCOPE_OR_ROUTE_GUARD'
        # Release only the *verified* unused amount; unknown/held never becomes zero.
        spent+=charge
        if r['status']!='PASS' and not collect:return rows,'FIRST_FAILURE'
    return rows,None


def batch_summary(ids,rows,reason):
    done={r['case'] for r in rows};reason=reason or ('BILLING_UNCONFIRMED' if any(not (r.get('totals') or {}).get('receiptVerified') or (r.get('totals') or {}).get('finalConfiguredCostRub') is None for r in rows) else None);fail=[r for r in rows if r.get('status')!='PASS']
    return {'batchStatus':'STOP' if reason else ('COMPLETE_WITH_FAILURES' if fail else 'PASS'),
            'stopReason':reason,'passed':sum(r.get('status')=='PASS' for r in rows),'failed':sum(r.get('status')=='FAIL' for r in rows),
            'checksEvaluated':sum(len(r.get('checks') or []) for r in rows),
            'checksPassed':sum(sum(1 for c in r.get('checks') or [] if c.get('ok') is True) for r in rows),
            'checksFailed':sum(sum(1 for c in r.get('checks') or [] if c.get('ok') is False) for r in rows),
            'failures':[{'case':r['case'],'status':r.get('status'),'code':r.get('code') or next(iter((r.get('diagnosis') or {}).get('codes') or []),None),'failedChecks':[c.get('check') for c in r.get('checks',[]) if not c.get('ok')]} for r in fail],
            'notRun':[i for i in ids if i not in done],'totals':totals(rows),'formalAcceptance':False}


def archive_path(m,j):
    require(re.fullmatch(r'[a-z0-9-]{1,96}',j['case']) and re.fullmatch('[a-f0-9]{40}',j['sha']),'ARCHIVE_ID_INVALID')
    return m.WORK/('evidence-'+j['sha']+'-'+j['case']+'.json')


def snapshot(m,cost,j):
    # Only one synthetic request; the SQL never selects other messages or user content.
    raw=(ROOT/'apps/api/src/diagnostic-chat-snapshot.sql');m.safe(raw)
    sql=raw.read_text();uid=j['user']
    require(isinstance(uid,str) and re.fullmatch('[A-Za-z0-9_-]{1,256}',uid),'ARCHIVE_OWNER_INVALID')
    for pos,key in [(2,'chat'),(3,'chatEpoch'),(4,'request')]:
        v=j[key];require(isinstance(v,str) and str(uuid.UUID(v))==v,'ARCHIVE_ID_INVALID')
        sql=sql.replace('$'+str(pos),"'"+v+"'")
    sql=sql.replace('$1',"convert_from(decode('"+uid.encode().hex()+"','hex'),'UTF8')")
    raw=m.sql(cost.account,"BEGIN READ ONLY; SET LOCAL statement_timeout='5s'; "+sql+"; ROLLBACK;").strip()
    require(1<len(raw.encode())<=5000000,'ARCHIVE_SNAPSHOT_INVALID')
    return raw


def archived(m,j):
    p=archive_path(m,j);m.safe(p,private=True)
    require(p.stat().st_size<=10000000,'ARCHIVE_TOO_LARGE')
    raw=p.read_bytes()
    require(hashlib.sha256(raw).hexdigest()==j.get('archive'),'ARCHIVE_DIGEST_CHANGED')
    v=json.loads(raw);require(v['sha']==j['sha'] and v['case']==j['case'] and v['plan']==j['plan'] and v['request']==j['request'] and
        v['run']==j['run'] and v['result']==j['result'] and hashlib.sha256(v['snapshot'].encode()).hexdigest()==j['snapshot'],'ARCHIVE_IDENTITY_CHANGED')
    return json.loads(v['snapshot'])


def archived_billing(m,cost,j):
    past=archived(m,j);raw=snapshot(m,cost,j);live=json.loads(raw)
    # Settled money and customer units must survive ordinary financial-chat erasure.
    require(live['commercial']==past['commercial'],'COMMERCIAL_EVIDENCE_CHANGED')
    if live['chat'] is None:
        require(live['task'] is None and live['receipt'] is None and live['taskCount']==live['messageCount']==0,'INCOMPLETE_RETIREMENT')
        return j['result']['totals'],True
    require(hashlib.sha256(raw.encode()).hexdigest()==j['snapshot'],'RETIRED_CHAT_CHANGED')
    return j['result']['totals'],False


def with_lifecycle(m,sess,j,phase,seal,settings,do):
    permit=m.PERMITS/(j['run']+'.json')
    now=dt.datetime.now(dt.timezone.utc)
    grant={'version':'cashneuro-diagnostic-chat/1','phase':phase,'run':j['run'],'request':j['request'],'user':j['user'],'chat':j['chat'],
        'epoch':j.get('chatEpoch'),'sha':LIVE,'source':settings['sourceSha256'],'seal':seal['sealSha256'],'plan':j['plan'],
        'generation':seal['generation'],'revision':seal['revision'],'start':m.ISO(now),'end':m.ISO(now+dt.timedelta(minutes=3)),
        'capAtoms':j['quote'],'spentAtoms':None if phase=='open' else str(confirmed_atoms(j['result']['totals'],int(j['quote']))),
        'archive':j.get('archive'),'snapshot':j.get('snapshot'),'receipt':j.get('receipt')}
    m.write(permit,grant,exclusive=True,mode=0o644)
    try:return do(sess.request('/finance/analyzer-diagnostic-chat',{'phase':phase,'chat':j['chat'],'request':j['request']},lifecycle=j['run']))
    finally:permit.unlink(missing_ok=True)


def retire_archived(m,cost,sess,j,jp,seal,settings):
    b,gone=archived_billing(m,cost,j)
    require(confirmed_atoms(b,int(j['quote'])) is not None,'UNCERTAIN_BILLING')
    if not gone:
        response=with_lifecycle(m,sess,j,'retire',seal,settings,lambda v:v)
        require(response.get('id')==j['chat'] and response.get('deleted') is True and response.get('archived')==j['archive'],'RETIREMENT_NOT_CONFIRMED')
        require(archived_billing(m,cost,j)[1],'RETIREMENT_NOT_CONFIRMED')
    m.write(jp(j['case']),{**j,'retired':True})


def save_evidence(m,cost,j,jp):
    raw=snapshot(m,cost,j);doc=json.loads(raw);result=j['result']
    require(doc.get('chat',{}).get('epoch')==j['chatEpoch'] and doc.get('task',{}).get('id')==j['request'] and
        doc.get('taskCount')==doc.get('messageCount')==1 and doc.get('message',{}).get('question')==result['question'] and
        re.fullmatch('[a-f0-9]{64}',doc.get('receiptHash','')),'ARCHIVE_INCOMPLETE')
    p=archive_path(m,j)
    v={'version':'synthetic-case-archive/1','sha':LIVE,'case':j['case'],'plan':j['plan'],'request':j['request'],'run':j['run'],'snapshot':raw,'result':result}
    if p.exists():
        m.safe(p,private=True);require(p.stat().st_size<=10000000 and json.loads(p.read_bytes())==v,'ARCHIVE_CHANGED')
    else:m.write(p,v,exclusive=True)
    m.safe(p,private=True)
    out={**j,'archive':hashlib.sha256(p.read_bytes()).hexdigest(),'snapshot':hashlib.sha256(raw.encode()).hexdigest(),'receipt':doc['receiptHash']}
    m.write(jp(j['case']),out);archived(m,out)
    return out


# This is an explicit single-case retest across a published change, NOT a resume
# (which remains SHA-bound). Carry over the old verified charge; no old case is
# credited as a PASS of the new release and no old journal/chat is changed.
PREDECESSOR='ace4f435a4fe218b1547571161a04823d6a4876f'
def carry_single_failure(m,cost,settings,email,ids,quote,from_sha,owner_cap):
    require(from_sha==PREDECESSOR and LIVE!=from_sha and len(ids)==347,'CARRY_RELEASE_INVALID')
    pk=hashlib.sha256(json.dumps([from_sha,CATALOG,ids],separators=(',',':')).encode()).hexdigest()
    f=m.WORK/('batch-'+pk+'.json');m.safe(f,private=True);meta=json.loads(f.read_bytes())
    require(meta.get('sha')==from_sha and meta.get('ids')==ids and meta.get('catalog')==CATALOG and meta.get('quote')==str(quote)
        and meta.get('cap')==str(owner_cap) and meta.get('retireCreated') is True and meta.get('collectAll') is True,'CARRY_PLAN_CHANGED')
    path=m.WORK/(from_sha+'-'+ids[0]+'.json');m.safe(path,private=True)
    require(set(m.WORK.glob(from_sha+'-*.json'))=={path},'CARRY_REQUIRES_EXACTLY_ONE_PRIOR_CASE')
    j=json.loads(path.read_bytes());r=j.get('result') or {}
    require(j.get('sha')==from_sha and j.get('plan')==pk and j.get('quote')==str(quote) and
        j.get('case')==ids[0] and r.get('case')==ids[0] and r.get('status')=='FAIL' and
        j.get('request')==r.get('requestId') and j.get('run')==r.get('runId') and not j.get('retired') and not j.get('archive'),
        'CARRY_OLD_EVIDENCE_CHANGED')
    money=m.billing(cost,settings,email,j)
    require(money==r.get('totals'),'CARRY_BILLING_CHANGED')
    n=confirmed_atoms(money,quote)
    require(n is not None and failed_execution_route(json.loads(snapshot(m,cost,j)),j,r,quote) is not None,'CARRY_PREVIOUS_EXECUTION_UNCONFIRMED')
    require(n+quote<=owner_cap,'NEXT_FULL_RESERVE_EXCEEDS_CAP')
    return {'sha':from_sha,'case':ids[0],'requestId':j['request'],'runId':j['run'],'settledAtoms':str(n),'remainingAtoms':str(owner_cap-n)}

# Earlier PASS is diagnostic evidence on its actual SHA, never a PASS of LIVE.
COLLECTION_SOURCE='58f41623e87959d4637d82c518e84c459b199499'
COLLECTION_RETEST={'november-cafe','savings-explicit-net-baseline'}
def campaign_plan(sha,ids):
    return hashlib.sha256(json.dumps([sha,CATALOG,ids],separators=(',',':')).encode()).hexdigest()

def verified_history(m,cost,settings,email,cases,quote,from_sha,cap):
    ids=[c['id'] for c in cases]
    require(from_sha==COLLECTION_SOURCE and len(ids)==347 and len(set(ids))==347 and cap==10**10,'CAMPAIGN_SCOPE_CHANGED')
    old=carry_single_failure(m,cost,settings,email,ids,quote,PREDECESSOR,cap)
    pk=campaign_plan(from_sha,ids)
    path=m.WORK/('batch-'+pk+'.json');m.safe(path,private=True);meta=json.loads(path.read_bytes())
    require(meta=={'sha':from_sha,'ids':ids,'cap':str(cap),'carry':old,'quote':str(quote),'catalog':CATALOG,
                   'collectAll':True,'retireCreated':True},'CAMPAIGN_ANCESTRY_CHANGED')
    expected=cases[:175]
    require({p.name for p in m.WORK.glob(from_sha+'-*.json')}=={from_sha+'-'+c['id']+'.json' for c in expected},'CAMPAIGN_CASE_SET_CHANGED')
    users=m.sql(cost.account,"BEGIN READ ONLY; SELECT user_id FROM commerce.account_directory WHERE status='active' AND lower(email)=convert_from(decode('"+email.encode().hex()+"','hex'),'UTF8'); ROLLBACK;").splitlines()
    require(len(users)==1 and bool(re.fullmatch('[A-Za-z0-9_-]{1,256}',users[0])),'CAMPAIGN_OWNER_CHANGED')
    total=int(old['settledAtoms']);done=[];fails=[];samples=[];seen={old['requestId'],old['runId']}
    for c in expected:
        id=c['id'];p=m.WORK/(from_sha+'-'+id+'.json');m.safe(p,private=True);j=json.loads(p.read_bytes());r=j.get('result') or {}
        require(j.get('sha')==from_sha and j.get('case')==r.get('case')==id and j.get('plan')==pk and j.get('quote')==str(quote)
                and j.get('user')==users[0] and j.get('request')==r.get('requestId') and j.get('run')==r.get('runId') and r.get('fixture')==c['fixture']
                and r.get('fixtureSha256')==c['sha'] and r.get('question')==c['expected']['text']
                and all(v not in seen and str(uuid.UUID(v))==v for v in (j['request'],j['run'],j['chat'])) and len({j['request'],j['run'],j['chat']})==3,'CAMPAIGN_JOURNAL_CHANGED')
        seen.update((j['request'],j['run'],j['chat']))
        if j.get('archive'):
            b,gone=archived_billing(m,cost,j);require(gone and j.get('retired') is True,'CAMPAIGN_PRIOR_RETIREMENT_UNCONFIRMED')
            doc=archived(m,j)
        else:
            require(id=='savings-explicit-net-baseline' and not j.get('retired'),'CAMPAIGN_PRIOR_ARCHIVE_MISSING')
            b=m.billing(cost,settings,email,j);doc=json.loads(snapshot(m,cost,j))
        t=doc.get('task') or {};ch=doc.get('chat') or {};msg=doc.get('message') or {};body=t.get('body') or {}
        require(t.get('id')==j['request']==msg.get('id') and t.get('project')=='staging/diagnostic/'+j['run'] and t.get('state')=='completed'
                and ch.get('id')==body.get('chatId')==j['chat'] and ch.get('epoch')==body.get('chatEpoch')==j['chatEpoch']
                and doc.get('taskCount')==doc.get('messageCount')==1 and body.get('text')==msg.get('question')==r['question']
                and isinstance(msg.get('answer'),dict) and 'proposal' not in msg['answer'] and msg.get('action') is None
                and b==r.get('totals') and all(r.get(k) is True for k in ('noProposal','datasetUnchanged','freshReply')),'CAMPAIGN_RECEIPT_SCOPE_CHANGED')
        n=confirmed_atoms(b,quote);require(n is not None,'CAMPAIGN_BILLING_CHANGED')
        if id in COLLECTION_RETEST:
            reason=[]
            if r.get('status')!='FAIL' or failed_execution_route(doc,j,r,quote,reason) is None:
                printj({'priorCase':id,'blockedBy':next(iter(reason),'CAMPAIGN_FAILED_ROUTE_UNPROVED'),'paidCalls':0})
                raise ValueError('CAMPAIGN_FAILED_ROUTE_UNPROVED')
            fails.append(id)
        else:
            require(r.get('status')=='PASS' and r.get('ok') is True and r.get('checks') and all(x.get('ok') is True for x in r['checks'])
                    and r.get('observedRoute')=='server' and n==0,'CAMPAIGN_PREVIOUS_PASS_CHANGED')
            done.append(id)
        total+=n;samples.append([id,j['request'],j['run'],j.get('archive'),doc['receiptHash'],n])
    require(set(fails)==COLLECTION_RETEST and len(done)==173 and total==542804840,'CAMPAIGN_PRIOR_RESULT_OR_COST_CHANGED')
    return {'sha':from_sha,'ancestor':old,'settledAtoms':str(total),'remainingAtoms':str(cap-total),'retest':fails,'historicalPassed':done,
            'evidenceSha256':hashlib.sha256(json.dumps(samples,separators=(',',':')).encode()).hexdigest()}

def historical_summary(summary,carry,cap):
    earlier=Decimal(carry['settledAtoms'])/10**9;fresh=summary['totals']['finalConfiguredCostRub']
    summary.update(priorSettledRub=str(earlier),combinedConfirmedRub=str(earlier+Decimal(fresh)) if fresh is not None else None,combinedOwnerCapRub=rub(cap))
    if 'historicalPassed' in carry:
        summary.update(historicalPassSha=carry['sha'],historicalPassed=len(carry['historicalPassed']),explicitRetests=carry['retest'],
                       campaignScenarios=347,currentReleaseCases=347-len(carry['historicalPassed']))
    return summary

def execute():
    ap=argparse.ArgumentParser(description=__doc__);op=ap.add_mutually_exclusive_group(required=True)
    op.add_argument('--run',metavar='PRESET_OR_CASE_IDS');op.add_argument('--report',metavar='PRESET_OR_CASE_IDS');op.add_argument('--list',action='store_true');op.add_argument('--check-continuation',action='store_true',help='Read-only verification of the known earlier 175-case campaign before staging requests.')
    ap.add_argument('--max-rub');ap.add_argument('--confirm-run');ap.add_argument('--collect-all',action='store_true',
        help='Continue after verified product assertion failures, never after integrity/billing/route uncertainty.')
    ap.add_argument('--resume',action='store_true',help='Only unjournaled cases; use the same total cap, not a new allowance.')
    ap.add_argument('--retire-created-test-chats',action='store_true',help='Only newly issued temporary synthetic chats of this exact batch, after an archived complete result and known bill.')
    ap.add_argument('--retest-on-new-sha-from',metavar='PREVIOUS_SHA',help='Explicitly retest the first old FAIL, not other completed cases, after revalidating and charging its old receipt against the SAME total cap.')
    ap.add_argument('--continue-campaign-from',metavar='PREVIOUS_SHA',help='Retest two proved faults and run 172 untested cases, charging both previous releases.')
    args=ap.parse_args()
    require(not args.check_continuation or args.continue_campaign_from==COLLECTION_SOURCE and not any((args.collect_all,args.resume,args.confirm_run,args.retire_created_test_chats,args.retest_on_new_sha_from)),'CAMPAIGN_CHECK_FLAGS_INVALID')
    require(not args.continue_campaign_from or INSTALLED and args.continue_campaign_from==COLLECTION_SOURCE and not args.retest_on_new_sha_from and
            (args.check_continuation or args.run==REMAINING and args.collect_all and args.retire_created_test_chats),'CAMPAIGN_FLAGS_INVALID')
    require(not args.retest_on_new_sha_from or INSTALLED and args.collect_all and args.retire_created_test_chats and args.run==REMAINING,'CARRY_SCOPE_DENIED')
    require(not args.retire_created_test_chats or INSTALLED and args.collect_all and args.run==REMAINING,'RETIREMENT_SCOPE_DENIED')
    m=core();m.active(LIVE);os.umask(0o077)
    if args.list:
        require(not args.max_rub and not args.confirm_run and not args.resume and not args.collect_all,'READ_ONLY_FLAGS_REQUIRED')
        printj({'catalogSha256':CATALOG,'cases':node(ROOT,{'op':'list'}),'supplementalDiagnostics':[PROMPT_ID],'paidCalls':0});return 0
    selector=REMAINING if args.check_continuation else args.run or args.report
    require(not args.report or (not args.resume and not args.collect_all and not args.max_rub and not args.confirm_run),'READ_ONLY_FLAGS_REQUIRED')
    ids=choose(selector,node(ROOT,{'op':'list'}) if selector==REMAINING else None);cases=cases_for(selector,ids,ROOT,node)
    require([c['id'] for c in cases]==ids,'CATALOG_MISMATCH')
    conf=Path('/etc/cashneuro/ai/assistant-staging.json');m.safe(conf,private=True)
    require(conf.stat().st_size<=65536,'INVALID_CONFIGURATION')
    settings=json.loads(conf.read_bytes());quote=m.rate_quote(settings)
    plan_key=hashlib.sha256(json.dumps([LIVE,CATALOG,ids],separators=(',',':')).encode()).hexdigest()
    if not args.check_continuation:m.WORK.mkdir(mode=0o700,exist_ok=True)
    m.safe(m.WORK,True,True)
    batch=m.WORK/('batch-'+plan_key+'.json');jp=lambda id:m.WORK/(LIVE+'-'+id+'.json')
    ops=m.load(ROOT/'scripts/staging-ssh-preflight.py');cost=m.load(ROOT/'scripts/diagnose-analyzer-cost-staging.py')
    a=ops.dataset_account('standard_ledger');email=a['email']
    with os.fdopen(os.open(m.WORK/'lock',(os.O_RDONLY if args.check_continuation else os.O_RDWR|os.O_CREAT)|os.O_NOFOLLOW,0o600),'r' if args.check_continuation else 'r+') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        prior=[];pending_retire=[];existing=batch.exists();meta={}
        if existing:
            m.safe(batch,private=True);meta=json.loads(batch.read_bytes())
            require(meta.get('sha')==LIVE and meta.get('ids')==ids and meta.get('catalog')==CATALOG and meta.get('quote')==str(quote),'BATCH_IDENTITY_CHANGED')
        require(not (args.report or args.resume) or existing,'BATCH_NOT_FOUND')
        full_ids=ids
        campaign=None
        if args.continue_campaign_from or args.report and (meta.get('carry') or {}).get('sha')==COLLECTION_SOURCE:
            carry_cap=int(meta['cap']) if args.report else cap_atoms(args.max_rub,quote,len(ids),True)
            campaign=verified_history(m,cost,settings,email,cases,quote,COLLECTION_SOURCE,carry_cap)
            if existing:require(meta.get('carry')==campaign,'CARRY_ORIGINAL_RECEIPT_REQUIRED')
            skip=set(campaign['historicalPassed']);cases=[c for c in cases if c['id'] not in skip];ids=[c['id'] for c in cases]
            require(len(ids)==174 and not any(jp(id).exists() for id in skip),'CAMPAIGN_PRIOR_PASS_RESEND_DENIED')
            if args.check_continuation:
                printj({'status':'READY','readOnly':True,'paidCalls':0,'priorSHA':campaign['sha'],'historicalPass':len(skip),'retest':campaign['retest'],
                        'neverRun':len(ids)-len(campaign['retest']),'toRun':len(ids),'priorSettledRub':rub(int(campaign['settledAtoms'])),'remainingCapRub':rub(int(campaign['remainingAtoms']))});return 0
        for id in ids:
            if not jp(id).exists():continue
            m.safe(jp(id),private=True);j=json.loads(jp(id).read_bytes())
            require(existing and j.get('plan')==plan_key,'CASE_ALREADY_JOURNALED_NO_RESEND')
            r={**(j.get('result') or {'status':'NOT_CONFIRMED','elapsedMs':None}),'case':id,'requestId':j['request']}
            try:
                if j.get('archive'):
                    r['totals'],gone=archived_billing(m,cost,j)
                    if not gone or not j.get('retired'):pending_retire.append(j)
                else:
                    r['totals']=m.billing(cost,settings,email,j)
                    if meta.get('retireCreated') and j.get('result'):pending_retire.append(j)
            except Exception:r['totals']=None
            if r.get('status')=='FAIL' and r.get('observedRoute')=='unclassified' and r.get('totals'):
                doc=archived(m,j) if j.get('archive') else json.loads(snapshot(m,cost,j))
                r['verifiedExecutionRoute']=failed_execution_route(doc,j,r,quote)
            prior.append(r)
        if args.report or existing and not args.resume:
            for r in prior:printj(r)
            final=batch_summary(ids,prior,('PREVIOUS_INCOMPLETE_NO_RESEND' if len(prior)!=len(ids) else None))
            if pending_retire:final.update(batchStatus='STOP',stopReason='ARCHIVE_OR_RETIREMENT_PENDING',pendingRetirement=[j['case'] for j in pending_retire])
            if meta.get('carry'):historical_summary(final,meta['carry'],int(meta['cap']))
            printj({**final,'status':'PREVIOUS_BATCH_NO_RESEND'});return 0 if final['batchStatus']=='PASS' else 1
        require(sys.stdin.isatty() and args.confirm_run==selector,'EXPLICIT_OPERATOR_APPROVAL_REQUIRED')
        cap=cap_atoms(args.max_rub,quote,len(ids),len(ids)>3 or args.collect_all)
        old_plan=hashlib.sha256(json.dumps([PREDECESSOR,CATALOG,ids],separators=(',',':')).encode()).hexdigest()
        if LIVE not in (PREDECESSOR,COLLECTION_SOURCE) and selector==REMAINING and (m.WORK/('batch-'+campaign_plan(COLLECTION_SOURCE,full_ids)+'.json')).exists():require(campaign is not None,'EXPLICIT_CAMPAIGN_CONTINUATION_REQUIRED')
        if campaign is None and LIVE!=PREDECESSOR and selector==REMAINING and (m.WORK/('batch-'+old_plan+'.json')).exists():
            require(args.retest_on_new_sha_from==PREDECESSOR,'EXPLICIT_CARRY_AND_RETEST_REQUIRED')
        carry=campaign or (carry_single_failure(m,cost,settings,email,ids,quote,args.retest_on_new_sha_from,cap) if args.retest_on_new_sha_from else None)
        if existing:require(meta.get('carry')==carry,'CARRY_ORIGINAL_RECEIPT_REQUIRED')
        if existing:require(meta.get('cap')==str(cap) and meta.get('collectAll',False)==args.collect_all and meta.get('retireCreated',False)==args.retire_created_test_chats,'RESUME_MUST_USE_ORIGINAL_TOTAL_CAP_AND_MODE')
        if any(not collection_safe(r,quote) for r in prior):
            printj(batch_summary(ids,prior,'RECONCILIATION_REQUIRED_NO_RESEND'));return 1
        # Refuse a new diagnostic after an interrupted or still-unreconciled prior
        # run, even if the caller changes case IDs. Never clear or rewrite old receipts.
        for prev in m.WORK.glob('[0-9a-f]'*40+'-*.json'):
            m.safe(prev,private=True);h=json.loads(prev.read_bytes())
            settled=(h.get('result') or {}).get('totals') or {}
            require(h.get('result') and settled.get('finalConfiguredCostRub') is not None and
                    Decimal(settled.get('heldRub','1'))==0,'PREVIOUS_DIAGNOSTIC_NEEDS_RECONCILIATION')
        available=cap-int(carry['settledAtoms']) if carry else cap
        if carry:printj({'earlierCaseExplicitlyRetested':carry.get('retest',carry.get('case')),'priorSettledRub':rub(int(carry['settledAtoms'])),'newRunCeilingRub':rub(available),'combinedOwnerCapRub':rub(cap)})
        printj({'kind':'diagnostic_only_NOT_ACCEPTANCE','sha':LIVE,'catalogSha256':CATALOG,'cases':ids,
          'ownerCapRub':rub(cap),'maximumConfiguredRub':rub(min(available,quote*len(ids))),'retireCreatedTestChats':args.retire_created_test_chats,'oneFullReserveRub':rub(quote),'collectFunctionalFailures':args.collect_all,'previouslyJournaled':len(prior),'maxCalls':len(ids),'maxPerCase':1,'stopAtFirstFailure':not args.collect_all})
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
            if args.retire_created_test_chats and not pending_retire:
                room=sess.request('/finance/analyzer-state',{}).get('chats')
                require(isinstance(room,list) and len(room)<100,'ONE_FREE_CHAT_SLOT_REQUIRED_OLD_CHATS_UNTOUCHED')
            seal=sealed();summary=sess.request('/finance/summary',{'compact':True});ctx=sess.request('/finance/analyzer-context',{'generation':summary['generation']})
            require(seal['generation']==summary['generation'] and seal['revision']==summary['revision'] and ctx.get('filter')=={},'WRONG_SCOPE')
            permit_dir=m.PERMITS;permit_dir.mkdir(mode=0o755,exist_ok=True);m.safe(permit_dir,True);os.chmod(permit_dir,0o755)
            if not existing:m.write(batch,{'sha':LIVE,'ids':full_ids,'cap':str(cap),'carry':carry,'quote':str(quote),'catalog':CATALOG,'collectAll':args.collect_all,'retireCreated':args.retire_created_test_chats},exclusive=True)
            if args.retire_created_test_chats:
                require(shutil.disk_usage(m.WORK).free>=256*1024**2,'ARCHIVE_DISK_HEADROOM_REQUIRED')
                for j0 in pending_retire:retire_archived(m,cost,sess,j0 if j0.get('archive') else save_evidence(m,cost,j0,jp),jp,seal,settings)
            last=[0.0]
            def pace():
                if len(ids)>3:
                    time.sleep(max(0,last[0]+3-time.monotonic()));last[0]=time.monotonic()
            def one(c):
                m.active(LIVE);id=c['id'];require(sealed()==seal,'SEAL_CHANGED')
                turn=c['expected'];text=turn['text'];run=str(uuid.uuid4());req=str(uuid.uuid4());chat=str(uuid.uuid4())
                j0={'run':run,'request':req,'user':ids_owner[0],'chat':chat,'case':id,'sha':LIVE,'plan':plan_key,'quote':str(quote)}
                if args.retire_created_test_chats:
                    require(shutil.disk_usage(m.WORK).free>=64*1024**2,'ARCHIVE_DISK_HEADROOM_REQUIRED')
                    m.write(jp(id),j0,exclusive=True)
                    opened=with_lifecycle(m,sess,j0,'open',seal,settings,lambda v:v)
                    require(opened.get('id')==chat and str(uuid.UUID(opened['chatEpoch']))==opened['chatEpoch'],'TEST_CHAT_CREATION_NOT_CONFIRMED')
                else:opened=sess.request('/finance/analyzer-chat',{'id':chat,'create':True})
                body={'id':req,'chatId':chat,'chatEpoch':opened['chatEpoch'],'generation':summary['generation'],'globalRevision':ctx['revision'],'text':text}
                stamp=dt.datetime.now(dt.timezone.utc);anchor=lambda:(dt.datetime.now(dt.timezone.utc)+dt.timedelta(hours=3)).date().isoformat()
                grant={'version':'cashneuro-staging-diagnostic/1','run':run,'request':req,'user':ids_owner[0],'source':settings['sourceSha256'],'sha':LIVE,
                    'bodyHash':hashlib.sha256(json.dumps(body,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest(),
                    'seal':seal['sealSha256'],'start':m.ISO(stamp),'end':m.ISO(stamp+dt.timedelta(minutes=4)),'capAtoms':str(quote)}
                j={**{k:grant[k] for k in ('run','request','user','start','end')},'quote':str(quote),'plan':plan_key,'chat':chat,'chatEpoch':opened['chatEpoch'],'case':id,'sha':LIVE}
                permit=permit_dir/(run+'.json');m.write(jp(id),j,exclusive=not args.retire_created_test_chats)
                res={'case':id,'status':'STOP_NO_RETRY','requestId':req,'runId':run,'fixture':c['fixture'],'fixtureSha256':c['sha'],'question':text,'totals':None,'elapsedMs':None}
                issued=False
                try:
                    m.write(permit,grant,exclusive=True,mode=0o644);issued=True;before=anchor();began=time.monotonic()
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
                    unchanged=sealed()==seal;res['noProposal']='proposal' not in (response.get('answer') or {});res['freshReply']=(response.get('result') or {}).get('replayed') is False
                    res.update(verdict);res['datasetUnchanged']=unchanged;res['status']='PASS' if unchanged and verdict['ok'] else 'FAIL'
                    if res['status']=='FAIL' and 'diagnosis' not in res:
                        try:res['diagnosis']=failure_projection(m,cost,j,text)
                        except Exception:res['diagnosis']={'code':'STORED_DETAIL_UNAVAILABLE'}
                except Exception as e:
                    code=str(e);res['code']=code if re.fullmatch('[A-Z_0-9]{2,100}',code) else 'NOT_CONFIRMED'
                    try:res['totals']=m.billing(cost,settings,email,j)
                    except Exception:pass
                finally:
                    if issued:permit.unlink(missing_ok=True)
                if res['status']=='FAIL' and res.get('observedRoute')=='unclassified':
                    try:
                        rejected=[];res['verifiedExecutionRoute']=failed_execution_route(json.loads(snapshot(m,cost,j)),j,res,quote,rejected)
                        if rejected:res['routeProofBlocker']=rejected[0]
                    except (KeyError,ValueError,TypeError,AttributeError):res['verifiedExecutionRoute']=None
                j={**j,'result':res};m.write(jp(id),j);printj(res)
                if args.retire_created_test_chats and collection_safe(res,quote):
                    try:retire_archived(m,cost,sess,save_evidence(m,cost,j,jp),jp,seal,settings)
                    except Exception as e:
                        # Product result remains durably saved. Stop, preserve the chat or verify
                        # a lost retirement acknowledgement; never resend the financial request.
                        reason=str(e);res={**res,'status':'STOP_NO_RETRY','code':reason if re.fullmatch('[A-Z_0-9]{2,100}',reason) else 'ARCHIVE_OR_RETIREMENT_UNCONFIRMED'}
                return res
            rows,reason=run_collection(cases,one,prior,available,quote,args.collect_all,pace,lambda id:jp(id).exists())
            final=batch_summary(ids,rows,reason)
            if carry:historical_summary(final,carry,cap)
            m.write(m.WORK/('summary-'+plan_key+'.json'),final);printj(final)
            return 0 if final['batchStatus']=='PASS' else 1
        finally:
            if sess.cookies:
                try:sess.request('/auth/sign-out',{})
                except Exception:pass


if __name__=='__main__':
    try:sys.exit(execute() or 0)
    except Exception as e:
        msg=str(e);printj({'batchStatus':'STOP_NO_RETRY','code':msg if re.fullmatch('[A-Z_0-9]{2,100}',msg) else 'PREFLIGHT_OR_RECONCILIATION_REQUIRED'});sys.exit(1)
