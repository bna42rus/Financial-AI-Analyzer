/** Single offline operator entry point. Uses only public 10A exact archive
 * bytes, a local disposable PostgreSQL fixture, and the unchanged oracle.
 * No deployments, live providers or access to closed acceptance data. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {public10aGapResultVersion,validPublic10aGapResult} from './recognition-public-10a-gap-contract.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const approved='e5f68ef0ed1c51155596038478a75ebdefc388e131c2d54a121174f74caa964d';
const ref=/^[a-z0-9][a-z0-9-]{0,59}\/[a-z0-9][a-z0-9-]{0,59}$(?![\s\S])/u;
// Public pinned migration IDs already individually proven in the native source,
// graph, execution and read-only review lane. Never route by these names.
const publicNativeBrowserIds=new Set([
 'annuity-zero','differentiated-zero','deposit-base','deposit-no-capitalization',
 'goal-monthly','saving-goal-baseline','saving-goal-conversational','saving-goal-structural','saving-goal-boundary',
 'goal-term-baseline','goal-term-conversational','goal-term-structural','goal-term-boundary',
].map(id=>'empty-calculators-and-routes/'+id));
export const publicNativeBrowserOriginal=(id)=>typeof id==='string'&&publicNativeBrowserIds.has(id);
export const publicIsolatedRefreshCase='standard-ledger-isolated-read-refresh/revision-preserve-bank';
export const publicCashBrowserFirstTurnCase='empty-finance-deep-variants/cash-plan-and-shortage-baseline';
export function publicBrowserThroughCase(id,profile,firstTurnOnly=false){
 return firstTurnOnly?profile==='desktop'&&id===publicCashBrowserFirstTurnCase:publicNativeBrowserOriginal(id);
}
export function matchesPublicBrowserThroughSlice(report,firstTurnOnly=false){
 if(!report||typeof report!=='object')return false;
 if(!firstTurnOnly)return !Object.hasOwn(report,'scope')&&!Object.hasOwn(report,'followUps');
 const rows=report.followUps,b=report.browser;
 return report.scope==='first_turn_only'&&report.caseId===publicCashBrowserFirstTurnCase&&report.turn===1&&
  report.oldChecks===8&&b?.runtimeTaskCount===1&&matchesPublicBrowserThroughProfile(b,'desktop')&&
  b.nativeKind==='cash_schedule'&&b.scheduleUnit==='day'&&b.chart==='required_absence_verified'&&
  b.scheduleTable==='verified'&&Number.isSafeInteger(b.scheduleRows)&&b.scheduleRows>0&&b.scheduleRows<=64&&
  Array.isArray(rows)&&rows.length===2&&[rows[0],rows[1]].every((r,i)=>r&&Object.keys(r).length===2&&
    Object.hasOwn(r,'turn')&&Object.hasOwn(r,'status')&&r.turn===i+2&&r.status==='NOT_RUN');
}
export const publicNativeMobileCustomer=Object.freeze({
 descriptor:'iPhone 13',viewportWidth:390,viewportHeight:664,screenWidth:390,screenHeight:844,devicePixelRatio:3,
 touch:true,coarsePointer:true,
});
export function matchesPublicBrowserThroughProfile(browser,profile){
 if(!browser||Object.getPrototypeOf(browser)!==Object.prototype||browser.engine!=='chromium'||browser.profile!==profile)return false;
 if(profile==='desktop')return !Object.hasOwn(browser,'customerDevice');
 if(profile!=='mobile')return false;
 const device=browser.customerDevice;
 return !!device&&Object.getPrototypeOf(device)===Object.prototype&&
  Object.keys(device).length===Object.keys(publicNativeMobileCustomer).length&&
  Object.entries(publicNativeMobileCustomer).every(([k,v])=>Object.hasOwn(device,k)&&device[k]===v);
}

const datasets=new Set(['standard_ledger','credit_ledger','goal_history','empty_workspace']);
const dig=/^[a-f0-9]{64}$/u;
const reason=/^(?:(?:PUBLIC_10A|ACCEPTANCE|OFFLINE_RECOGNITION)_[A-Z0-9_]+|CHECKOUT_CHANGED|CLEAN_CHECKOUT_REQUIRED)$/u;
const error=(message)=>{throw Error(message);};
const extract=String.raw`
import hashlib, io, json, os, re, stat, sys, zipfile
filename, target, approved=sys.argv[1:]
def sha(value): return hashlib.sha256(value).hexdigest()
info=os.stat(filename)
if not stat.S_ISREG(info.st_mode) or info.st_size<=0 or info.st_size>64*1024*1024: raise ValueError()
with open(filename,'rb') as f: content=f.read(64*1024*1024+1)
if sha(content)!=approved: raise ValueError()
def exact_read(z,name,maxsize):
    xs=[i for i in z.infolist() if i.filename==name]
    if len(xs)!=1 or xs[0].file_size<=0 or xs[0].file_size>maxsize or stat.S_ISLNK(xs[0].external_attr>>16):
        raise ValueError()
    return z.read(xs[0])
def put(name,value):
    path=os.path.join(target,*name.split('/'))
    os.makedirs(os.path.dirname(path),mode=0o700,exist_ok=True)
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'wb') as f: f.write(value)
def pinned(z,name,maximum,expected):
    value=exact_read(z,name,maximum)
    if sha(value)!=expected: raise ValueError()
    return value
with zipfile.ZipFile(io.BytesIO(content)) as outer, zipfile.ZipFile(io.BytesIO(exact_read(outer,'CashNeuro_acceptance_10A_complete_package.zip',32*1024*1024))) as public:
    index=pinned(public,'migration-index.json',4000000,'970485b86214b3143ec292667de35138b2f34d8a8571ef9697941de4ca86a061')
    cases=json.loads(index)['cases']
    if len(cases)!=1479: raise ValueError()
    rows={}
    for c in cases:
        fixture, digest=c['fixture'],c['fixtureSha256']
        if not re.fullmatch(r'docs/architecture/analyzer-v2/fixtures/[a-z0-9-]{1,120}\.json',fixture) or not re.fullmatch(r'[a-f0-9]{64}',digest): raise ValueError()
        if fixture in rows and rows[fixture]!=digest: raise ValueError()
        rows[fixture]=digest
    if len(rows)!=70: raise ValueError()
    result={'migration-index.json':index}
    for path, digest in rows.items():
        name='legacy/'+path
        value=pinned(public,name,2000000,digest)
        if json.loads(value).get('corpus')!='public_dev': raise ValueError()
        result[name]=value
    for name, maximum, digest in [
        ('public-candidate-corpus.json',500000,'94ccd2cc79370b88289fce0a1e77af30daced1206df527b5a443adce7f268319'),
        ('candidate-datasets.json',16000,'7cf38884f4e751c6f0ec6ac3cace9984312ccf8a4de3e9b3c17f4bcfee6693b2'),
        ('candidate-fact-map.json',65536,'27f9f3fab4fd0173c9c2a93be11037ab73c9b0b731fdcada26920d8d6ae7b5f5'),
        ('reference/acceptance_contract.py',16000,'401f4a6a12a3d7506d75a54aebd182eaef2df29229939874e522d98aa28d97ae'),
        ('architecture/semantic.schema.json',65536,'1a061e00c5ff5334468d113b7e6dd35d6ba52251df09dbf4f3e6362ce2da8df0'),
        ('architecture/plan.schema.json',65536,'2ac4430b29a3a53baa36753c219a613490328c772cef731c4cf30f78a24801ee')]:
        result[name]=pinned(public,name,maximum,digest)
    for name,value in result.items(): put(name,value)
`;
export function parseRecognitionOfflineArguments(args){
 if(args.length<3||args[0]!=='--package'||!isAbsolute(args[1]??''))return error('PUBLIC_10A_OPERATOR_USAGE');
 const [,,...rest]=args;
 const dataset=rest[0]?.startsWith('--dataset=')?rest.shift().slice('--dataset='.length):'standard_ledger';
 if(rest[0]==='--isolated-bank-refresh'){
  if(dataset!=='standard_ledger'||rest.length!==2||rest[1]!==publicIsolatedRefreshCase)return error('PUBLIC_10A_OPERATOR_USAGE');
  return {filename:args[1],dataset,cases:[rest[1]],isolatedBankRefresh:true};
 }
 if(['--observe-owned-output-choice','--observe-gap-results'].includes(rest[0])){
  const cases=rest.slice(1);
  if(dataset!=='standard_ledger'||!cases.length||cases.length>16||cases.some(id=>!ref.test(id))||new Set(cases).size!==cases.length)
   return error('PUBLIC_10A_OPERATOR_USAGE');
  return {filename:args[1],dataset,cases,...(rest[0]==='--observe-owned-output-choice'?{ownedOutputDiagnostic:true}:{gapDiagnostic:true})};
 }
 const browserProfile=rest[0]==='--browser-through=mobile'?'mobile':rest[0]==='--browser-through'?'desktop':undefined;
 const browserThrough=browserProfile!==undefined;if(browserThrough)rest.shift();
 const firstTurnOnly=browserThrough&&rest[0]==='--first-turn-only';if(firstTurnOnly)rest.shift();
 const replayDirectory=rest[0]?.startsWith('--browser-replay=')?rest.shift().slice('--browser-replay='.length):undefined;
 if(replayDirectory!==undefined&&(!isAbsolute(replayDirectory)||dataset!=='empty_workspace'))return error('PUBLIC_10A_OPERATOR_USAGE');
 if(browserThrough&&(replayDirectory!==undefined||dataset!=='empty_workspace'||rest.length!==1||!publicBrowserThroughCase(rest[0],browserProfile,firstTurnOnly)))
  return error('PUBLIC_10A_OPERATOR_USAGE');
 if(!datasets.has(dataset)||rest.length<1||rest.length>64||rest.some(x=>!ref.test(x))||new Set(rest).size!==rest.length)
  return error('PUBLIC_10A_OPERATOR_USAGE');
 return {filename:args[1],dataset,cases:rest,...(replayDirectory?{replayDirectory}:{}),...(browserThrough?{browserThrough,browserProfile}:{}),
  ...(firstTurnOnly?{firstTurnOnly}:{})};
}
export function localRecognitionPostgres(value){
 try{const u=new URL(value);return ['postgres:','postgresql:'].includes(u.protocol)&&['127.0.0.1','localhost'].includes(u.hostname)&&u.pathname==='/postgres'&&Number(u.port)>0&&!u.search&&!u.hash;}
 catch{return false;}
}
const run=(bin,args,options)=>spawnSync(bin,args,{...options,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:600000,maxBuffer:4_000_000});
const privateChild=(base,value,name)=>typeof value==='string'&&basename(value)===name&&relative(base,value)===name&&realpathSync(value)===value;
const json=(value,expected)=>{try{const p=JSON.parse(value);return p?.version===expected?p:null;}catch{return null;}};
const failure=(child,stage)=>{
 const known=json((child.stderr??'').trim().split('\n').at(-1),'cashneuro-public-10a-runtime/1')?.reason;
 return error(typeof known==='string'&&reason.test(known)?known:stage);
};

// Keep planning and execution on one archive boundary. The callback is local
// application code only, never provided through the CLI; paths die on return.
export function withPinned10AInputs(filename, callback){
 const base=realpathSync(mkdtempSync(join(tmpdir(),'cashneuro-public-10a-')));
 try{
  if(!relative(root,base).startsWith('..'+sep))error('PUBLIC_10A_OPERATOR_PRIVATE_ROOT');
  const fixtures=join(base,'public');
  mkdirSync(fixtures,{mode:0o700});
  const unpack=run('python3',['-I','-S','-B','-c',extract,filename,fixtures,approved],{cwd:root});
  if(unpack.status!==0)error('PUBLIC_10A_APPROVED_ARCHIVE_REQUIRED');
  return callback(fixtures,base);
 }finally{rmSync(base,{recursive:true,force:true});}
}

export function matchesPublicIsolatedRefreshReport(report,sha,tree){
 const h=/^[a-f0-9]{40}$/u, turns=report?.originalTurns,c=report?.independentPositiveControl;
 return !!report&&report.caseId===publicIsolatedRefreshCase&&report.dataset==='standard_ledger'&&report.admission==='BLOCKED'&&
  report.lane==='DIAGNOSTIC_ONLY_ORIGINAL_SPECIAL_REMAINS_HELD'&&report.formal10A==='NOT_RUN'&&report.formalT8==='NOT_RUN'&&
  report.independent10B==='NOT_ACCESSED'&&report.realStatementCompleteness==='NOT_ATTESTED'&&
  h.test(sha)&&h.test(tree)&&report.target?.sha===sha&&report.target?.tree===tree&&
  report.paidCalls===0&&report.providerCalls===0&&report.baselineSealVerified===true&&report.originalSealStillCurrent===true&&
  report.mutation==='NOT_ATTEMPTED'&&report.originalDiagnostic==='FIRST_TURN_NO_VERIFIED_LOCAL_ROUTE_SECOND_NOT_RUN'&&
  Array.isArray(turns)&&turns.length===2&&turns[0]?.turn===1&&turns[0].transport==='AUTHENTIC_LOCAL_HTTP'&&
  turns[0].status==='NO_VERIFIED_LOCAL_ROUTE'&&turns[0].originalAssertionsNotEvaluated===6&&
  turns[0].signedPublicationObserved===true&&turns[0].protectedReadEffects==='NO_DURABLE_WRITE_OBSERVED'&&
  turns[1]?.turn===2&&turns[1].status==='NOT_RUN_PRIOR_ORIGINAL_TURN_UNAVAILABLE'&&turns[1].originalAssertionsNotEvaluated===11&&
  turns.every(t=>!Object.hasOwn(t,'originalAssertions'))&&!Object.hasOwn(report,'joined')&&
  c?.origin==='AUTHORED_EXPLICIT_SUM_SEPARATE_CHAT'&&c.transport==='AUTHENTIC_LOCAL_HTTP'&&c.originalAssertionsCredited===0&&
  c.signedNativeStatus==='partial'&&c.bankScopeAndAmountVerified===true&&c.protectedReadEffects==='NO_DURABLE_WRITE_OBSERVED'&&
  ['MATCHED','NOT_EVALUATED_NO_C09_SELECTION_RECEIPT'].includes(c.selection);
}

export function matchesPublicOwnedOutputDiagnostic(report,sha,tree,cases){
 if(!report||report.version!=='cashneuro-public-10a-owned-output-opening/1'||report.status!=='OWNED_OUTPUT_OPENING_DIAGNOSTIC_NOT_ACCEPTED'||
   report.scope!=='FIRST_TURN_ONLY'||report.transport!=='LOOPBACK_HTTP_TCP'||report.dataset!=='standard_ledger'||
   !/^[a-f0-9]{40}$/u.test(sha)||!/^[a-f0-9]{40}$/u.test(tree)||report.target?.sha!==sha||report.target?.tree!==tree||
   report.admission!=='BLOCKED'||report.paidCalls!==0||report.providerCalls!==0||report.formal10A!=='NOT_RUN'||report.formalT8!=='NOT_RUN'||
   report.closed10B!=='NOT_ACCESSED_SEPARATE_OPERATOR_ONLY'||report.localPlanTurns!==0||report.legacyAssertionsCredited!==0||
   Object.hasOwn(report,'joined')||Object.hasOwn(report,'evidence')||
   !Array.isArray(cases)||!cases.length||cases.length>16||new Set(cases).size!==cases.length||
   !Array.isArray(report.outcomes)||report.outcomes.length!==cases.length||new Set(report.outcomes.map(x=>x?.caseId)).size!==cases.length)return false;
 const base=['caseId','turn','heldFollowUpTurns','originalAssertionsCredited','status'], exact=(o,keys)=>Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
 let held=0,signed=0;
 for(const x of report.outcomes){
  if(!x||!cases.includes(x.caseId)||x.turn!==1||x.originalAssertionsCredited!==0||
     !Number.isSafeInteger(x.heldFollowUpTurns)||x.heldFollowUpTurns<0||x.heldFollowUpTurns>=25)return false;
  held+=x.heldFollowUpTurns;
  if(x.status==='SIGNED_CLARIFICATION_ONLY'){
   if(!exact(x,[...base,'httpStatus','protectedStateUnchanged','ownReplay','anonymousReplayDenied','currentHeadVerified','liveFifteenMinuteLifetime'])||
      x.httpStatus!==200||x.protectedStateUnchanged!==true||x.ownReplay!==true||x.anonymousReplayDenied!==true||
      x.currentHeadVerified!==true||x.liveFifteenMinuteLifetime!==true)return false;
   signed++;
  }else if(x.status==='NOT_SUBMITTED'){
   if(!exact(x,[...base,'reason'])||!['ORIGINAL_SPECIAL_DRIVER_REQUIRED','ORIGINAL_FIRST_TURN_NOT_READ_ONLY','UNSCOPED_EXPLICIT_DATE_CHOICE_UNPROVED'].includes(x.reason))
    return false;
  }else if(x.status==='HTTP_NOT_CAPTURED'){
   if(!exact(x,[...base,'httpStatus','protectedStateUnchanged'])||x.protectedStateUnchanged!==true||
      !Number.isSafeInteger(x.httpStatus)||x.httpStatus<400||x.httpStatus>599)return false;
  }else if(x.status==='SIGNED_CHOICE_NOT_PROVED'){
   if(!exact(x,[...base,'reason','httpStatus','protectedStateUnchanged'])||x.httpStatus!==200||x.protectedStateUnchanged!==true||
      !['PLANLESS_WITHOUT_OWNED_OUTPUT_NOTICE','DIFFERENT_EXECUTION_SHAPE'].includes(x.reason))return false;
  }else return false;
 }
 return signed===report.signedClarificationTurns&&held===report.heldFollowUpTurns;
}

function runApproved({filename,dataset,cases,replayDirectory,browserThrough,browserProfile,firstTurnOnly,isolatedBankRefresh,ownedOutputDiagnostic,gapDiagnostic}){
 if(!localRecognitionPostgres(process.env.SECURITY_TEST_DATABASE_URL))error('PUBLIC_10A_LOCAL_DISPOSABLE_PG_REQUIRED');
 const api=join(root,'apps','api');
 return withPinned10AInputs(filename,(fixtures,base)=>{
  const output=join(base,'result');
  mkdirSync(output,{mode:0o700});
  if(browserThrough){
   const browser=run(process.execPath,['--import','tsx','test/run-recognition-public-10a-browser.ts',
    fixtures,output,cases[0],browserProfile,...(firstTurnOnly?['--first-turn-only']:[])],{cwd:api});
   if(browser.status!==0)failure(browser,'PUBLIC_10A_BROWSER_THROUGH_FAILED');
   const report=json(browser.stdout,'cashneuro-public-10a-browser-through/1');
   if(!report||report.caseId!==cases[0]||report.turn!==1||report.admission!=='BLOCKED'||
     report.presentation!=='NOT_RUN'||report.paidCalls!==0||!matchesPublicBrowserThroughProfile(report.browser,browserProfile)||
     !matchesPublicBrowserThroughSlice(report,firstTurnOnly)||report.browser?.requestSigned!==true||
     report.control?.sanitizedDownload!==true||report.verifiedNativeProfile!==true||
     report.control?.financeOnlyDenied!==true||report.browser?.sameSignedAnswerAfterReload!==true||report.browser?.clockMatchesSignedAnswer!==true)error('PUBLIC_10A_BROWSER_THROUGH_UNATTESTED');
   return report;
  }
  const rendered=run(process.execPath,['--import','tsx','test/run-recognition-public-10a.ts',
   fixtures,output,'--dataset='+dataset,...(isolatedBankRefresh?['--isolated-bank-refresh']:ownedOutputDiagnostic?['--observe-owned-output-choice']:gapDiagnostic?['--observe-gap-results']:[]),...cases],{cwd:api});
  if(rendered.status!==0)failure(rendered,'PUBLIC_10A_OFFLINE_RUNTIME_FAILED');
  if(gapDiagnostic){
   const report=json(rendered.stdout,public10aGapResultVersion);
   const head=run('git',['rev-parse','--verify','HEAD^{commit}'],{cwd:root});
   const tree=run('git',['rev-parse','--verify','HEAD^{tree}'],{cwd:root});
   if(head.status!==0||tree.status!==0||!validPublic10aGapResult(report,{sha:head.stdout.trim(),tree:tree.stdout.trim()},cases))
    error('PUBLIC_10A_GAP_RESULT_UNATTESTED');
   return report;
  }
  if(ownedOutputDiagnostic){
   const report=json(rendered.stdout,'cashneuro-public-10a-owned-output-opening/1');
   const head=run('git',['rev-parse','--verify','HEAD^{commit}'],{cwd:root});
   const tree=run('git',['rev-parse','--verify','HEAD^{tree}'],{cwd:root});
   if(head.status!==0||tree.status!==0||!matchesPublicOwnedOutputDiagnostic(report,head.stdout.trim(),tree.stdout.trim(),cases))
    error('PUBLIC_10A_OWNED_OUTPUT_UNATTESTED');
   return report;
  }
  if(isolatedBankRefresh){
   const diagnostic=json(rendered.stdout,'cashneuro-public-10a-isolated-refresh/1');
   const head=run('git',['rev-parse','--verify','HEAD^{commit}'],{cwd:root});
   const tree=run('git',['rev-parse','--verify','HEAD^{tree}'],{cwd:root});
   if(head.status!==0||tree.status!==0||!matchesPublicIsolatedRefreshReport(diagnostic,head.stdout.trim(),tree.stdout.trim()))
    error('PUBLIC_10A_ISOLATED_REFRESH_UNATTESTED');
   return diagnostic;
  }
  const observed=json(rendered.stdout,'cashneuro-public-10a-runtime/1');
  if(!observed||observed.paidCalls!==0||observed.admission!=='BLOCKED')error('PUBLIC_10A_INVALID_RUNTIME_REPORT');
  const {evidence,...report}=observed;
  if(replayDirectory&&(observed.observedTurns!==cases.length||observed.outcomes?.length!==cases.length||
    observed.outcomes.some(o=>o.turn!==1||o.outcome!=='CAPTURED_NOT_GRADED')||
    [...new Set(observed.outcomes.map(o=>o.caseId))].sort().join()!==[...cases].sort().join()))
   error('PUBLIC_10A_NATIVE_REPLAY_UNATTESTED');
  if(!evidence){
   if(observed.observedTurns!==0)error('PUBLIC_10A_EVIDENCE_REQUIRED');
   return {version:'cashneuro-public-10a-operator/1',admission:'BLOCKED',paidCalls:0,runtime:report,joined:null};
  }
  if(!dig.test(evidence.manifestSha256)||!dig.test(evidence.indexSha256)||
     !privateChild(output,evidence.capturePath,'capture')||!privateChild(output,evidence.manifestPath,'manifest.json'))
   error('PUBLIC_10A_INVALID_CAPTURE_BOUNDARY');
  const graded=run(process.execPath,['--import','tsx','../../scripts/check-recognition-10a-evidence.mjs','--capture',
   fixtures,evidence.capturePath,evidence.indexSha256,evidence.manifestPath,evidence.manifestSha256,...(replayDirectory?[replayDirectory]:[])],{cwd:api});
  const checked=json(graded.stdout,'cashneuro-public-10a-joined-evidence/1');
  if(graded.status!==2||!checked||checked.admission!=='BLOCKED'||checked.sha!==report.target?.sha||checked.tree!==report.target?.tree)
   error('PUBLIC_10A_ORIGINAL_GRADER_UNAVAILABLE');
  if(replayDirectory&&(checked.browserReplay?.turns!==cases.length||!dig.test(checked.browserReplay.fileSha256)||
     checked.browserReplay.presentation!=='NOT_RUN'))error('PUBLIC_10A_NATIVE_REPLAY_UNATTESTED');
  return {version:'cashneuro-public-10a-operator/1',admission:'BLOCKED',paidCalls:0,runtime:report,joined:checked};
 });
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{console.log(JSON.stringify(runApproved(parseRecognitionOfflineArguments(process.argv.slice(2))),null,2));}
 catch(e){console.error(JSON.stringify({version:'cashneuro-public-10a-operator/1',admission:'BLOCKED',
   paidCalls:0,reason:reason.test(e?.message)?e.message:'PUBLIC_10A_OPERATOR_FAILED'}));}
 process.exitCode=2;
}
