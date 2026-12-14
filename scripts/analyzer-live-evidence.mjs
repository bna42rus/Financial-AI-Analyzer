/** Verify a completed staging batch using only its transcript, frozen fixture
 * and operator-supplied offline evidence. No network, credentials or provider. */
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual as equal} from 'node:util';
import {observedAcceptanceRoute,fixtureRouteMatches,weakOnlyRouteMatches,selectAcceptanceScenarios,parseAcceptanceFixture,assertRegisteredPublicAcceptanceFixture} from './analyzer-acceptance-fixture.ts';
import {validOracleDay} from './analyzer-calendar-oracle.ts';
import {routingLedgerSafe} from './analyzer-routing-selection.ts';
import {verifyOfflineAcceptanceEvidence} from './analyzer-offline-evidence.mjs';
import {deepSeekStrongPilotProfile,acceptanceBatchQuote} from '../packages/analyzer/src/cloud-model-prices.ts';
import {tokenPrice} from '../packages/analyzer/src/cost.ts';
const sha=/^[a-f0-9]{64}$/u,revision=/^[a-f0-9]{40}$/u,uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u;
const integer=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const atoms=v=>typeof v==='string'&&/^\d{1,40}$/u.test(v);
const code=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{0,100}$/u.test(v)?v:null;
const statuses=['PASS','FAIL','BLOCKED','NOT_RUN'];
const digest=v=>createHash('sha256').update(v).digest('hex');
const counts=rows=>Object.fromEntries(statuses.map(s=>[s,rows.filter(r=>r.status===s).length]));
export function liveAcceptanceEvidence(fixture,log,{runnerSha,deployedSha,offlineEvidenceSha,modelMode='mixed'}){
 if(!['mixed','weak_only'].includes(modelMode))throw Error('LIVE_EVIDENCE_MODEL_MODE_INVALID');
 const weakOnly=modelMode==='weak_only';
 if(!revision.test(runnerSha)||!revision.test(deployedSha)||!sha.test(offlineEvidenceSha))throw Error('LIVE_EVIDENCE_REVISION_REQUIRED');
 const violations=new Set(),bad=x=>violations.add(x);
 const plan=fixture.scenarios.flatMap(s=>s.turns.map((t,i)=>({name:s.id+'-t'+String(i+1).padStart(2,'0'),expected:t.route,scenario:s.id,turn:i+1,links:s.links,variant:s.variant,outcome:t.status,calendarOracle:t.calendarOracle})));
 const expected=new Map(plan.map(c=>[c.name,c]));
 const records=new Map();
 for(const line of log.split(/\r?\n/u)){
  const match=/^ACCEPTANCE_(MANIFEST|PRICING|CASE|SUMMARY|FINAL_ACCOUNTING|RELEASE_POSTCHECK|RUNNER_EXIT) (.*)$/u.exec(line);
  if(!match)continue;
  const [,kind,body]=match;
  try{
   const value=['RELEASE_POSTCHECK','RUNNER_EXIT'].includes(kind)?body:JSON.parse(body);
   if(value===null||typeof value!=='object'&&!['RELEASE_POSTCHECK','RUNNER_EXIT'].includes(kind))throw Error();
   const list=records.get(kind)??[];list.push(value);records.set(kind,list);
  }catch{bad('MALFORMED_'+kind);}
 }
 const one=kind=>{const values=records.get(kind)??[];if(values.length!==1){bad('MISSING_OR_DUPLICATE_'+kind);return null;}return values[0];};
 const m=one('MANIFEST'),p=one('PRICING'),s=one('SUMMARY'),a=one('FINAL_ACCOUNTING'),post=one('RELEASE_POSTCHECK'),exit=one('RUNNER_EXIT');
 const runId=m?.runId;
 if(!uuid.test(runId??'')||m?.version!=='cashneuro-live-evidence/1'||m.kind!==(weakOnly?'staging_weak_only_comparison':'staging_live')||m.runnerSha!==runnerSha||m.deployedSha!==deployedSha||
 m.deploymentVerification!=='WRAPPER_PRECHECK_PASSED_POSTCHECK_REQUIRED'||m.offlineEvidenceSha!==offlineEvidenceSha||
 !equal(m.fixture,{id:fixture.id,sha256:fixture.sha256,corpus:fixture.corpus,independence:'DECLARED_NOT_VERIFIED',dataSet:fixture.dataSet})||
 !equal(m.planned,plan.map(({name,expected})=>({name,expected}))))bad('MANIFEST_MISMATCH');
 if(post!==deployedSha)bad('DEPLOYMENT_POSTCHECK_MISMATCH');
 if(exit!=='0')bad('RUNNER_FAILED');
 let weakPrice=null;
 try{
  if(!p||p.runId!==runId||!equal(p.strong,deepSeekStrongPilotProfile.price)||!atoms(p.serverLimitAtoms))throw Error();
  weakPrice=tokenPrice(p.weak);
  if(weakOnly&&p.serverLimitAtoms!==acceptanceBatchQuote(plan.length,{price:weakPrice,inputTokens:131072,outputTokens:2400},'weak_only').toString())throw Error();
 }catch{bad('PRICING_INVALID');}
 const byCase=new Map(),requestIds=new Set(),reportedRequests=new Map();
 for(const row of records.get('CASE')??[]){
  if(!expected.has(row.case)||row.runId!==runId){bad('UNKNOWN_CASE');continue;}
  if(byCase.has(row.case)){bad('DUPLICATE_CASE');continue;}
  byCase.set(row.case,row);
  if(row.requestId!==undefined){
   if(!uuid.test(row.requestId)||requestIds.has(row.requestId))bad('REQUEST_ID_INVALID_OR_DUPLICATE');
   requestIds.add(row.requestId);
  }
  if(row.status==='PASS'||row.status==='FAIL')reportedRequests.set(row.requestId,row);
 }
 const rows=plan.map(want=>{
  const row=byCase.get(want.name);
  const base={case:want.name,scenario:want.scenario,turn:want.turn,links:want.links,variant:want.variant,expectedRoute:want.expected,expectedOutcome:want.outcome,...(want.calendarOracle?{calendarOracle:want.calendarOracle,calendarAnchor:null}:{}),actualRoute:null,status:'NOT_RUN',reason:'MISSING_CASE',ms:null,calls:null,inputTokens:null,outputTokens:null,spentAtoms:null,heldAtoms:null};
  if(!row){bad('MISSING_CASE');return base;}
  if(row.status==='BLOCKED'||row.status==='NOT_RUN')return {...base,status:row.status,reason:code(row.reason)??'RUN_INCOMPLETE'};
  const actual=observedAcceptanceRoute(row);
  const valid=!!weakPrice&&uuid.test(row.requestId??'')&&row.replayed===false&&row.billingChecked===true&&
   [row.ms,row.calls,row.inputTokens,row.outputTokens].every(integer)&&atoms(row.spentAtoms)&&atoms(row.heldAtoms)&&
   routingLedgerSafe(row,!weakOnly,weakPrice)&&actual===row.actualRoute&&
   (weakOnly?row.modelMode==='weak_only'&&row.originalRouteOk===fixtureRouteMatches(want.expected,actual)&&weakOnlyRouteMatches(want.expected,actual):row.modelMode!=='weak_only'&&fixtureRouteMatches(want.expected,actual))&&
   row.expectedRoute===want.expected&&row.actualStatus===want.outcome&&row.scenario===want.scenario&&row.turn===want.turn&&equal(row.links,want.links)&&row.variant===want.variant&&
   (!want.calendarOracle||validOracleDay(row.calendarAnchor))&&row.checks?.answer===true&&row.checks.status===true&&row.checks.route===true&&row.checks.billing===true&&
   Array.isArray(row.failedAssertions)&&row.failedAssertions.length===0&&row.failureClass===null;
  const passed=row.status==='PASS'&&valid;
  if(row.status==='PASS'&&!valid)bad('INVALID_PASS_EVIDENCE');
  if(!['PASS','FAIL'].includes(row.status))bad('INVALID_CASE_STATUS');
  return {...base,status:passed?'PASS':'FAIL',reason:passed?null:code(row.failureClass)??'INVALID_CASE_EVIDENCE',actualRoute:actual,...(want.calendarOracle?{calendarAnchor:validOracleDay(row.calendarAnchor)?row.calendarAnchor:null}:{}),
   ms:integer(row.ms)?row.ms:null,calls:integer(row.calls)?row.calls:null,inputTokens:integer(row.inputTokens)?row.inputTokens:null,outputTokens:integer(row.outputTokens)?row.outputTokens:null,
   spentAtoms:atoms(row.spentAtoms)?row.spentAtoms:null,heldAtoms:atoms(row.heldAtoms)?row.heldAtoms:null};
 });
 const c=counts(rows);
 if(!s||s.runId!==runId||s.planned!==plan.length||statuses.some(k=>s[k]!==c[k]))bad('SUMMARY_MISMATCH');
 let finalSpend=null,finalHeld=null,finalCalls=null;
 if(!a||a.runId!==runId||!Array.isArray(a.requests)||!atoms(a.monthlySpentAtoms)||!atoms(a.monthlyHeldAtoms)||!atoms(a.limitAtoms)||a.limitAtoms!==p?.serverLimitAtoms)bad('FINAL_ACCOUNTING_INVALID');
 else{
  const seen=new Set();let spent=0n,held=0n,calls=0,complete=true;
  for(const item of a.requests){
   if(!uuid.test(item?.id??'')||seen.has(item.id)||!requestIds.has(item.id)||![item.calls,item.inputTokens,item.outputTokens].every(integer)||!atoms(item.spentAtoms)||!atoms(item.heldAtoms)){complete=false;continue;}
   seen.add(item.id);spent+=BigInt(item.spentAtoms);held+=BigInt(item.heldAtoms);calls+=item.calls;
   const row=reportedRequests.get(item.id);
   if(row&&['calls','inputTokens','outputTokens','spentAtoms','heldAtoms'].some(k=>row[k]!==item[k]))bad('FINAL_RECEIPT_MISMATCH');
  }
  if(!complete||seen.size!==requestIds.size)bad('FINAL_ACCOUNTING_REQUESTS_MISMATCH');
  else{finalSpend=spent.toString();finalHeld=held.toString();finalCalls=calls;if(held!==0n)bad('UNRESOLVED_RESERVATION');
   if(spent>BigInt(a.monthlySpentAtoms)||BigInt(a.monthlySpentAtoms)+BigInt(a.monthlyHeldAtoms)>BigInt(a.limitAtoms))bad('FINAL_BUDGET_MISMATCH');}
 }
 const ms=rows.filter(r=>r.ms!==null).map(r=>r.ms).sort((a,b)=>a-b);
 return {version:weakOnly?'cashneuro-verified-weak-only-comparison/1':'cashneuro-verified-live-batch/1',kind:'operator_supplied_staging_transcript',modelMode,runnerSha,deployedSha,fixture:fixture.id,fixtureSha:fixture.sha256,offlineEvidenceSha,
  runId:uuid.test(runId??'')?runId:null,independence:'NOT_VERIFIED',status:c.PASS===plan.length&&plan.length>0&&!violations.size?'PASS':'INCOMPLETE_OR_FAILED',planned:plan.length,counts:c,violations:[...violations],
  measurements:{finalSpentAtoms:finalSpend,finalHeldAtoms:finalHeld,finalCalls,msP50:ms.length?ms[Math.ceil(ms.length*.5)-1]:null,msP95:ms.length?ms[Math.ceil(ms.length*.95)-1]:null},rows};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),weakOnly=args.at(-1)==='--weak-only';
 if(weakOnly)args.pop();
 const [transcript,runnerSha,deployedSha,fixturePath,offlinePath,selected,...extra]=args;
 if(!transcript||!fixturePath||!offlinePath||extra.length)throw Error('LIVE_EVIDENCE_ARGUMENTS');
 const {loadPublicAcceptanceFixtures}=await import('./analyzer-v2-coverage.mjs');
 const offline=await readFile(offlinePath,'utf8');
 const registered=await loadPublicAcceptanceFixtures();
 verifyOfflineAcceptanceEvidence(registered,JSON.parse(offline),runnerSha);
 const fixture=selectAcceptanceScenarios(parseAcceptanceFixture(await readFile(fixturePath,'utf8')),selected?.split(','));
 assertRegisteredPublicAcceptanceFixture(fixture,registered);
 const report=liveAcceptanceEvidence(fixture,await readFile(transcript,'utf8'),{runnerSha,deployedSha,offlineEvidenceSha:digest(offline),modelMode:weakOnly?'weak_only':'mixed'});
 console.log(JSON.stringify(report,null,2));
 if(report.status!=='PASS')process.exitCode=2;
}
