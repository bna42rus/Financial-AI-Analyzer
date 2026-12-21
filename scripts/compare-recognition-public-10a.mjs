/** Historical comparison of the open local diagnostic corpus, not evidence
 * accepted by either checkout's runner/validator. Never touches their index. */
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual as same} from 'node:util';
import {lstatSync,readdirSync,realpathSync} from 'node:fs';
import {basename,isAbsolute,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readAcceptanceBytes} from './analyzer-acceptance-input.ts';
import {withPinned10AInputs} from './run-recognition-public-10a.mjs';
import {preparePlan,rowsFromPublic,checkReport} from './plan-recognition-public-10a.mjs';
import {public10aReadiness} from './recognition-public-10a-readiness.mjs';
import {local10aIndexLockName,withLocal10aIndexLock} from './recognition-public-10a-local-index.mjs';

const version='cashneuro-comparable-public-diagnostics/3';
const closed='NOT_ACCESSED_SEPARATE_OPERATOR_ONLY';
const local='LOCAL_HTTP_PG_ELIGIBLE';
const notAvailable='CANDIDATE_DRIVER_NOT_AVAILABLE';
const freshLane='CANDIDATE_FRESH_TOPIC_PERCENT_HTTP_DIAGNOSTIC_ONLY';
const sha40=x=>typeof x==='string'&&/^[a-f0-9]{40}$/u.test(x);
const sha64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/u.test(x);
const batchId=x=>typeof x==='string'&&/^B[0-9]{3}$/u.test(x);
const record=x=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>record(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const digest=x=>sha(JSON.stringify(x));
const canonical=x=>JSON.stringify(x,null,2)+'\n';
const stableKey=(id,turn)=>JSON.stringify([id,turn]);
const fail=code=>{throw Error('PUBLIC_10A_COMPARE_'+code);};
const need=(v,code)=>v||fail(code);
const ordered=(a,b)=>a<b?-1:a>b?1:0;
const increment=(x,k,n=1)=>{x.set(k,(x.get(k)??0)+n);};
const toObject=m=>Object.fromEntries([...m.entries()].sort(([a],[b])=>ordered(a,b)));

function verifiedPlan(ref,input){
 const wrap=input.planFile,p=wrap?.plan,t=p?.target;
 need(exact(wrap,['planSha256','plan'])&&sha64(input.expected)&&record(p)&&wrap.planSha256===input.expected&&digest(p)===input.expected,
  'PLAN_PIN_MISMATCH');
 need(exact(t,['sha','tree'])&&sha40(t.sha)&&sha40(t.tree)&&Array.isArray(p.batches),'INVALID_PLAN');
 // The currently archive-proved fresh literal lane can also appear in its
 // historical unavailable state. This is the only allowed lane variation;
 // arbitrary migration lanes/sources/whole-dialogue memberships stay fixed.
 const lanes=new Map();
 for(const b of p.batches){
  need(b&&Array.isArray(b.caseIds),'INVALID_PLAN');
  for(const id of b.caseIds){
   need(typeof id==='string'&&!lanes.has(id),'DUPLICATE_PLAN_CASE');
   lanes.set(id,b.lane);
  }
 }
 const rows=ref.rows.map(r=>r.kind==='cases'&&r.lane===freshLane&&lanes.get(r.id)===notAvailable?
  {...r,lane:notAvailable}:r);
 const rebuilt=preparePlan({...ref,rows},t);
 need(same(p,rebuilt),'PLAN_ARCHIVE_SCOPE_CHANGED');
 return {plan:p,scope:{target:t,planSha256:input.expected},rows,elig:p.batches.filter(b=>b.kind==='migration'&&b.lane===local)};
}

function basisFor(b){
 // Never use Bnnn as an identity between revisions: adding a candidate-only
 // lane shifts arbitrary ordinals even when all runnable cohorts stay exact.
 return JSON.stringify([b.dataset,b.capability,b.kind,b.caseIds,b.turnsByCase,b.sourceHashes,b.oldChecks,b.links]);
}
const observed=state=>state!=='HTTP_UNAVAILABLE'&&state!=='PRIOR_TURN_UNAVAILABLE';
function viewOf(o,b){
 const state=o.outcome==='BLOCKED'?(o.reason==='NO_VERIFIED_LOCAL_ROUTE'?'CAPTURED_WITHOUT_VERIFIED_ROUTE':o.reason):
  o.route==='local'?'VERIFIED_LOCAL_ROUTE':o.reason;
 return {family:b.capability,state,observed:observed(state),local:state==='VERIFIED_LOCAL_ROUTE',
  failed:o.failed?new Set(o.failed):null,findings:o.diagnostic?.findings??[],witness:o.diagnostic?.witness??null};
}

function verifiedSnapshot(ref,s,input){
 const p=s.plan,idx=input.indexFile,received=input.readinessFile;
 need(idx?.version==='cashneuro-public-10a-local-index/1'&&same(idx.target,s.scope.target)&&idx.planSha256===s.scope.planSha256&&
  Array.isArray(idx.rows)&&idx.rows.length<=s.elig.length&&Array.isArray(input.receipts)&&input.receipts.length===idx.rows.length,
  'INDEX_SCOPE_MISMATCH');
 const byId=new Map(s.elig.map(b=>[b.id,b])),inIndex=new Map();
 for(const row of idx.rows){
  need(row&&batchId(row.batch)&&byId.has(row.batch)&&sha64(row.sha256)&&!inIndex.has(row.batch),'INVALID_INDEX_BATCH');
  inIndex.set(row.batch,row);
 }
 const ready=public10aReadiness(p,s.scope.planSha256,ref.details),localTurns=new Map(),indexRows=[],seen=new Set(),pins=new Set();
 for(const entry of [...input.receipts].sort((a,b)=>ordered(a.filename,b.filename))){
  const {receipt:r,filename,sha256}=entry,b=byId.get(r?.batch);
  need(b&&filename===b.id+'.json'&&!seen.has(b.id)&&!pins.has(sha256)&&inIndex.get(b.id)?.sha256===sha256&&
   r.version==='cashneuro-public-10a-batch-observation/1'&&same(r.target,s.scope.target)&&r.planSha256===s.scope.planSha256&&
   r.dataset===b.dataset&&r.status==='OBSERVED_NOT_ACCEPTED'&&r.admission==='BLOCKED'&&r.paidCalls===0&&
   sha(canonical(r))===sha256,'RECEIPT_SCOPE_MISMATCH');
  checkReport(r.report,b,s.scope.target,p.sources);
  ready.addHttp(r,b,sha256);
  const {runtime,joined}=r.report;
  indexRows.push({batch:b.id,dataset:b.dataset,plannedTurns:b.turns,observedTurns:runtime.observedTurns,
   legacyChecks:{PASS:joined.migration.legacyChecks.PASS,FAIL:joined.migration.legacyChecks.FAIL},sha256});
  for(const o of runtime.outcomes){
   const key=stableKey(o.caseId,o.turn);
   need(!localTurns.has(key),'DUPLICATE_RECEIPT_TURN');
   localTurns.set(key,viewOf(o,b));
  }
  seen.add(b.id);pins.add(sha256);
 }
 const observedOnIndex=indexRows.reduce((n,r)=>n+r.observedTurns,0);
 const index={version:'cashneuro-public-10a-local-index/1',...s.scope,admission:'BLOCKED',paidCalls:0,recorded:null,
  recordedBatches:indexRows.length,eligibleBatches:s.elig.length,nextBatch:s.elig.find(b=>!seen.has(b.id))?.id??null,
  allPublicTurns:p.coverage.allTurns,observedPublicTurns:observedOnIndex,unobservedPublicTurns:p.coverage.allTurns-observedOnIndex,rows:indexRows,
  modelAcceptance:'NOT_RUN',closed10B:closed};
 need(same(idx,index),'INDEX_RECEIPTS_MISMATCH');
 const readyReport=JSON.parse(JSON.stringify(ready.report()));
 need(same(received,readyReport),'READINESS_RECEIPTS_MISMATCH');
 return {localTurns,index,readyReport,
  summary:{...s.scope,recordedBatches:indexRows.length,observedLocalHttpTurns:observedOnIndex,
   canonicalReceiptTurns:localTurns.size,recordedButNotObserved:localTurns.size-observedOnIndex,localTurnsWithoutReceipt:s.elig.reduce((n,b)=>n+b.turns,0)-localTurns.size,
   plannedNonlocalTurnsByLane:toObject(new Map(Object.entries(p.coverage.lanes).filter(([lane])=>lane!==local).map(([lane,v])=>[lane,v.turns]))),
   recordedRouteStates:readyReport.observation.httpRoutes,
   originalAssertions:{...readyReport.originalAssertions.local,notCharged:readyReport.originalAssertions.notCharged}}};
}

// Shared exact local snapshot intake for a targeted diagnostic. Do not mix
// these rows with another target or expose archive/result values.
export function verifiedPublic10aHistoricalSnapshot(ref,input){
 const scope=verifiedPlan(ref,input);
 return {scope,snapshot:verifiedSnapshot(ref,scope,input)};
}

const counters=()=>({pairedReceiptTurns:0,jointlyObserved:0,previousObserved:0,currentObserved:0,observationGains:0,observationLosses:0,
 previousVerifiedLocal:0,currentVerifiedLocal:0,verifiedLocalGains:0,verifiedLocalLosses:0,
 comparableAssertionTurns:0,failedToMet:0,metToFailed:0});
function addPair(c,a,b){
 c.pairedReceiptTurns++;c.jointlyObserved+=Number(a.observed&&b.observed);
 c.previousObserved+=Number(a.observed);c.currentObserved+=Number(b.observed);
 c.observationGains+=Number(!a.observed&&b.observed);c.observationLosses+=Number(a.observed&&!b.observed);
 c.previousVerifiedLocal+=Number(a.local);c.currentVerifiedLocal+=Number(b.local);
 c.verifiedLocalGains+=Number(!a.local&&b.local);c.verifiedLocalLosses+=Number(a.local&&!b.local);
 if(a.failed&&b.failed){
  c.comparableAssertionTurns++;
  c.failedToMet+=[...a.failed].filter(id=>!b.failed.has(id)).length;
  c.metToFailed+=[...b.failed].filter(id=>!a.failed.has(id)).length;
 }
}

export function comparePublic10aDiagnostics(reference,previousInput,currentInput){
 const p=verifiedPlan(reference,previousInput),q=verifiedPlan(reference,currentInput),eligible=new Set(p.elig.map(basisFor));
 need(p.scope.target.sha!==q.scope.target.sha&&p.scope.target.tree!==q.scope.target.tree,'DISTINCT_TARGETS_REQUIRED');
 need(eligible.size===p.elig.length&&eligible.size===q.elig.length&&q.elig.every(b=>eligible.has(basisFor(b))),
  'LOCAL_COHORT_CHANGED');
 const moved=new Map(),priorRows=new Map(p.rows.map(r=>[r.id,r]));
 for(const r of q.rows){
  const before=priorRows.get(r.id);
  if(before.lane!==r.lane){
   need(r.kind==='cases'&&before.lane===notAvailable&&r.lane===freshLane,'UNSAFE_LANE_CHANGE');
   increment(moved,JSON.stringify([before.lane,r.lane]),r.turns);
  }
 }
 const a=verifiedSnapshot(reference,p,previousInput),b=verifiedSnapshot(reference,q,currentInput);
 const counts=counters(),families=new Map(),lossStates=new Map(),previousPairedStates=new Map(),currentPairedStates=new Map();
 let previousReceiptOnly=0,currentReceiptOnly=0;
 for(const [key,x] of a.localTurns){
  const y=b.localTurns.get(key);
  if(!y){previousReceiptOnly++;continue;}
  need(x.family===y.family,'INCOMPARABLE_TURN_FAMILY');
  const group=families.get(x.family)??{counts:counters(),findings:new Map()};
  families.set(x.family,group);
  addPair(counts,x,y);addPair(group.counts,x,y);
  increment(previousPairedStates,x.state);increment(currentPairedStates,y.state);
  if(x.local&&!y.local)increment(lossStates,y.state);
  if((x.local&&!y.local)||y.state==='CAPTURED_WITHOUT_VERIFIED_ROUTE')for(const f of y.findings)increment(group.findings,f);
 }
 for(const key of b.localTurns.keys())if(!a.localTurns.has(key))currentReceiptOnly++;
 const localEligibleTurns=q.elig.reduce((n,x)=>n+x.turns,0);
 return {version,analysisOnly:'NOT_ACCEPTANCE_EVIDENCE',admission:'BLOCKED',formal10A:'NOT_RUN',formalT8:'NOT_RUN',closed10B:closed,paidCalls:0,
  comparableBasis:'EXACT_SAME_OPEN_ARCHIVE_AND_CANONICAL_LOCAL_COHORTS',sources:p.plan.sources,
  historical:a.summary,current:b.summary,eligibleLocal:{batches:q.elig.length,turns:localEligibleTurns,allRecordedOnBoth:a.index.recordedBatches===p.elig.length&&b.index.recordedBatches===q.elig.length},
  pairing:{status:!counts.pairedReceiptTurns?'NO_PAIRED_RECEIPTS':!counts.jointlyObserved?'NO_JOINTLY_OBSERVED_TURNS':'OBSERVED_COMPARISON_ONLY',
   previousReceiptOnly,currentReceiptOnly,neitherReceipt:localEligibleTurns-counts.pairedReceiptTurns-previousReceiptOnly-currentReceiptOnly,
   counts,previousPairedStates:toObject(previousPairedStates),currentPairedStates:toObject(currentPairedStates),localProofLossByState:toObject(lossStates)},
  candidateDiagnosticOnlyMoves:[...moved.entries()].map(([key,turns])=>{const [from,to]=JSON.parse(key);return {from,to,turns};}),
  capabilities:[...families.entries()].sort(([a],[b])=>ordered(a,b)).map(([capability,x])=>
   ({capability,counts:x.counts,currentUnprovedOrLostRouteFindings:toObject(x.findings)}))};
}

function safeJson(path){
 need(isAbsolute(path??''),'INPUT_PATH');
 const by=readAcceptanceBytes(path,4_000_000,'PUBLIC_10A_COMPARE_INPUT_UNAVAILABLE');
 need(by.canonical===path&&by.uid===BigInt(process.getuid())&&(by.mode&0o077n)===0n,'INPUT_PRIVACY');
 let json;try{json=JSON.parse(by.text);}catch{fail('INPUT_JSON');}
 need(canonical(json)===by.text,'INPUT_NOT_CANONICAL');
 return {json,sha256:sha(by.bytes)};
}
export function readPublic10aComparisonSnapshot([expected,planPath,indexPath,readinessPath,dir]){
 need(sha64(expected)&&isAbsolute(dir??'')&&basename(dir)===expected,'RECEIPT_DIRECTORY_SCOPE');
 const planFile=safeJson(planPath).json,indexFile=safeJson(indexPath).json,readinessFile=safeJson(readinessPath).json;
 const st=lstatSync(dir);
 need(st.isDirectory()&&realpathSync(dir)===dir&&st.uid===process.getuid()&&(st.mode&0o077)===0,'RECEIPT_DIRECTORY_SCOPE');
 const receipts=withLocal10aIndexLock(dir,locked=>readSnapshotReceipts(dir,indexFile,locked),{readOnly:true});
 return {expected,planFile,indexFile,readinessFile,receipts};
}
function readSnapshotReceipts(dir,indexFile,locked){
 const entries=()=>readdirSync(dir).filter(name=>!locked||name!==local10aIndexLockName).sort();
 const names=entries();
 need(names.length<=999&&names.every(s=>/^B[0-9]{3}\.json$/u.test(s)),'RECEIPT_DIRECTORY_NOT_IDLE');
 // Do not open even a well-named unrelated file. Only entries in this
 // canonical index may be read, with a bound on total snapshot memory.
 need(Array.isArray(indexFile?.rows)&&indexFile.rows.length===names.length&&indexFile.rows.every(r=>batchId(r?.batch))&&
  same(names,indexFile.rows.map(r=>r.batch+'.json').sort()),'RECEIPT_DIRECTORY_MEMBERSHIP_MISMATCH');
 let bytes=0n;
 const receipts=names.map(filename=>{
  const path=join(dir,filename),before=lstatSync(path,{bigint:true});
  need(before.isFile()&&before.nlink===1n,'RECEIPT_FILE_SCOPE');
  bytes+=before.size;
  need(bytes<=32_000_000n,'RECEIPT_SNAPSHOT_TOO_LARGE');
  const {json:receipt,sha256}=safeJson(path),after=lstatSync(path,{bigint:true});
  need(after.nlink===1n&&before.ino===after.ino&&before.dev===after.dev&&before.ctimeNs===after.ctimeNs&&
   before.mtimeNs===after.mtimeNs&&before.size===after.size,'RECEIPT_DIRECTORY_CHANGED');
  return {filename,receipt,sha256};
 });
 need(same(names,entries()),'RECEIPT_DIRECTORY_CHANGED');
 return receipts;
}
export function parsePublic10aCompareArgs([packageFlag,archive,priorFlag,...args]){
 need(packageFlag==='--package'&&isAbsolute(archive??'')&&priorFlag==='--previous'&&args.length===11&&args[5]==='--current','USAGE');
 const previous=args.slice(0,5),current=args.slice(6);
 for(const side of [previous,current])need(sha64(side[0])&&side.slice(1).every(p=>isAbsolute(p)),'USAGE');
 return {archive,previous,current};
}
export function assertLocalCommit(t){
 need(exact(t,['sha','tree'])&&sha40(t.sha)&&sha40(t.tree),'TARGET_GIT_OBJECT_MISMATCH');
 const repository=fileURLToPath(new URL('../',import.meta.url));
 try{
  const git=(suffix)=>execFileSync('git',['--no-optional-locks','-C',repository,'rev-parse','--verify',t.sha+suffix],{
   env:{...process.env,GIT_NO_REPLACE_OBJECTS:'1',GIT_NO_LAZY_FETCH:'1',GIT_TERMINAL_PROMPT:'0'},stdio:['ignore','pipe','ignore'],encoding:'utf8',
  }).trim();
  need(git('^{commit}')===t.sha&&git('^{tree}')===t.tree,'TARGET_GIT_OBJECT_MISMATCH');
 }catch{fail('TARGET_GIT_OBJECT_MISMATCH');}
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const args=parsePublic10aCompareArgs(process.argv.slice(2));
  const result=withPinned10AInputs(args.archive,base=>{
   const previous=readPublic10aComparisonSnapshot(args.previous),current=readPublic10aComparisonSnapshot(args.current);
   assertLocalCommit(previous.planFile?.plan?.target);
   assertLocalCommit(current.planFile?.plan?.target);
   return comparePublic10aDiagnostics(rowsFromPublic(base),previous,current);
  });
  console.log(canonical(result).trimEnd());
 }catch(e){
  console.error(JSON.stringify({version,analysisOnly:'NOT_ACCEPTANCE_EVIDENCE',admission:'BLOCKED',paidCalls:0,
   reason:/^PUBLIC_10A_[A-Z0-9_]+$/u.test(e?.message)?e.message:'PUBLIC_10A_COMPARE_FAILED'}));
  process.exitCode=2;
 }
}
