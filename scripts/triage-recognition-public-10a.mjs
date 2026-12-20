/** A small, read-only triage view over validated ORIGINAL public receipts.
 * It neither regrades nor mixes data between historical/current targets. */
import {execFileSync} from 'node:child_process';
import {isAbsolute} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readinessArtifact} from './recognition-public-10a-readiness.mjs';
import {assertLocalCommit,readPublic10aComparisonSnapshot,verifiedPublic10aHistoricalSnapshot} from './compare-recognition-public-10a.mjs';
import {withPinned10AInputs} from './run-recognition-public-10a.mjs';
import {rowsFromPublic} from './plan-recognition-public-10a.mjs';
import {recognitionWire} from '../apps/api/src/analyzer-recognition-wire.ts';
import {public10aGapSourceFindings,validPublic10aGapResult} from './recognition-public-10a-gap-contract.mjs';

const local='LOCAL_HTTP_PG_ELIGIBLE';
const version='cashneuro-public-10a-targeted-triage/1';
const resultScope={version,analysisOnly:'NOT_ACCEPTANCE_EVIDENCE',admission:'BLOCKED',formal10A:'NOT_RUN',
 formalT8:'NOT_RUN',closed10B:'NOT_ACCESSED_SEPARATE_OPERATOR_ONLY',paidCalls:0};
const key=(id,turn)=>JSON.stringify([id,turn]);
const fail=reason=>{throw Error('PUBLIC_10A_TRIAGE_'+reason);};
const inc=(x,name)=>{x[name]=(x[name]??0)+1;};
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/u.test(x);

export function public10aHistoricalTriageKind(lane,turn){
 if(!turn)return lane===local?'LOCAL_BATCH_NOT_RECORDED':'HELD_OTHER_DRIVER';
 if(turn.state==='PRIOR_TURN_UNAVAILABLE')return 'HELD_PREDECESSOR';
 if(turn.state==='HTTP_UNAVAILABLE')return 'HTTP_RESULT_NOT_CAPTURED';
 if(turn.state==='VERIFIED_CLARIFICATION_ONLY')return 'HISTORICAL_VERIFIED_CLARIFICATION_ONLY';
 if(turn.state==='VERIFIED_SAVED_VIEW_PRESENTATION_ONLY')return 'HISTORICAL_VERIFIED_SAVED_VIEW_ONLY';
 if(turn.witness==='VERIFIED_COMMITTED_CAPTURE'&&turn.findings.some(f=>public10aGapSourceFindings.includes(f)))return 'HISTORICAL_SIGNED_WITHHOLDING';
 if(turn.state==='CAPTURED_WITHOUT_VERIFIED_ROUTE')return 'NO_PROVED_ROUTE';
 if(turn.state==='VERIFIED_LOCAL_ROUTE')return 'CAPTURED_LOCAL_ROUTE_RESULT_NOT_ATTESTED_HERE';
 return fail('UNKNOWN_OBSERVATION');
}
export function public10aAssertionDomain(path){
 if(/^answer\.(?:text|widget)(?:\.|$)|^answer\.result\.(?:points|title|kind)(?:\.|$)/u.test(path))return 'PRESENTATION';
 if(/^answer\.analysis\.(?:value|sum|mean|median|min(?:imum)?|max(?:imum)?|count|comparison)(?:\.|$)|^answer\.calculation\.(?:metrics|rows|regularPaymentMinor|endingMinor|principalMinor|interestMinor)(?:\.|$)/u.test(path))
  return 'VALUE_OR_RESULT_FACT';
 if(/^answer\.query(?:\.|$)/u.test(path))return 'QUERY_SELECTOR';
 return 'OTHER_CHECK';
}

export function parsePublic10aTriageArguments(args){
 const [p,archive,s,expected,plan,index,ready,receipts,...tail]=args;
 if(p!=='--package'||!isAbsolute(archive??'')||s!=='--snapshot'||!sha(expected)||
   ![plan,index,ready,receipts].every(x=>isAbsolute(x??''))||!tail.length||tail.length>11) return fail('USAGE');
 const cohorts=[];let witness;
 for(let i=0;i<tail.length;i++){
  if(tail[i]==='--cohort'){
   const name=tail[++i];if(!/^[a-z][a-z0-9-]{0,80}$/u.test(name??'')||cohorts.includes(name)||cohorts.length>=4)return fail('USAGE');
   cohorts.push(name);
  }else if(tail[i]==='--current-witness'){
   if(witness||!sha(tail[++i])||!isAbsolute(tail[i+1]??''))return fail('USAGE');
   witness={digest:tail[i],path:tail[++i]};
  }else return fail('USAGE');
 }
 if(!cohorts.length)return fail('USAGE');
 return {archive,snapshot:[expected,plan,index,ready,receipts],cohorts,witness};
}
function caseMembership(ref,selector){
 const rows=ref.rows.filter(r=>!r.kind&&selector.includes(r.capability));
 if(new Set(rows.map(r=>r.capability)).size!==selector.length)return fail('UNKNOWN_OR_NON_MIGRATION_COHORT');
 return new Map(rows.map(r=>[r.id,r]));
}
function safeFailedPaths(o,detail){
 return [...(o?.failed??[])].map(id=>{
  const c=detail.checks.find(c=>'old:'+c.id===id);
  if(!c)return fail('UNKNOWN_ASSERTION');
  return {check:c.id,path:c.path,op:c.op,domain:public10aAssertionDomain(c.path)};
 });
}

function separateCurrent(ref,cases,witness){
 if(!witness)return null;
 const {report:r,target,digest}=witness,ids=r?.outcomes?.map(o=>o?.caseId);
 if(!sha(digest)||!validPublic10aGapResult(r,target,ids))return fail('CURRENT_WITNESS_SCOPE');
 const counts={},failedByDomain={};
 const rows=r.outcomes.map(o=>{
  const original=cases.get(o.caseId),detail=ref.details.get(key(o.caseId,1));
  if(!original||!detail||original.dataset!==r.dataset||o.fixtureSha256!==detail.fixtureSha256||
    o.legacyExpectedStatus!==detail.legacyStatus||o.heldFollowUpTurns!==original.turns-1)return fail('CURRENT_ORIGINAL_SCOPE_CHANGED');
  inc(counts,o.kind);
  const failedPaths=(o.failedPaths??[]).map(f=>{
   if(!detail.checks.some(c=>c.id===f.check&&c.path===f.path&&c.op===f.op))return fail('CURRENT_ASSERTION_CHANGED');
   const domain=public10aAssertionDomain(f.path);
   inc(failedByDomain,domain+':'+f.observation);
   return {...f,domain};
  });
  return {caseId:o.caseId,turn:1,heldFollowUpTurns:o.heldFollowUpTurns,evidence:o.kind,legacyExpectedStatus:o.legacyExpectedStatus,
   ...(o.nativeStatus?{nativeStatus:o.nativeStatus,failedPaths}:{}),...(o.reason?{typedHold:o.reason}:{}),...(o.findings?{findings:o.findings}:{})};
 });
 return {provenance:'SEPARATE_EXACT_TARGET_DIAGNOSTIC_NEVER_OVERWRITES_HISTORICAL',target:r.target,digest,counts,failedByDomain,
  engineeringNext:Object.keys(failedByDomain).some(k=>k.startsWith('PRESENTATION:'))?
   'COMPARE_REGISTERED_UI_PROJECTION_AND_ORIGINAL_PRESENTATION_PATH_BEFORE_CHANGING_ADAPTER':
   counts.SIGNED_WITHHELD_SOURCE?'VERIFY_EXACT_SOURCE_COMPLETENESS_BEFORE_EXPANDING_RESULT':null,
  legacyAssertionsCredited:0,rows};
}
export function triagePublic10aDiagnostics(ref,input,cohorts,witness){
 if(!Array.isArray(cohorts)||cohorts.length<1||cohorts.length>4||new Set(cohorts).size!==cohorts.length)return fail('USAGE');
 const {scope,snapshot}=verifiedPublic10aHistoricalSnapshot(ref,input),cases=caseMembership(ref,cohorts);
 const grouped=new Map(cohorts.map(name=>[name,{capability:name,turns:0,byEvidence:{},signedFindings:{},heldByLane:{},assertionFailuresByDomain:{},examples:{}}]));
 for(const b of scope.plan.batches)for(const [i,id] of b.caseIds.entries()){
  const original=cases.get(id);if(!original)continue;
  const g=grouped.get(b.capability);if(!g)return fail('UNKNOWN_BATCH_COHORT');
  for(let turn=1;turn<=b.turnsByCase[i];turn++){
   const k=key(id,turn),o=snapshot.localTurns.get(k),detail=ref.details.get(k);
   if(!detail)return fail('UNKNOWN_ORIGINAL_TURN');
   const evidence=public10aHistoricalTriageKind(b.lane,o);g.turns++;inc(g.byEvidence,evidence);
   if(evidence==='HELD_OTHER_DRIVER')inc(g.heldByLane,b.lane);
   if(o?.witness==='VERIFIED_COMMITTED_CAPTURE')for(const finding of o.findings)inc(g.signedFindings,finding);
   const failures=safeFailedPaths(o,detail);
   for(const f of failures)inc(g.assertionFailuresByDomain,f.domain);
   const examples=g.examples[evidence]??=[];
   if(examples.length<2)examples.push({caseId:id,turn,legacyExpectedStatus:detail.legacyStatus,batch:b.id,
    ...(o?.witness?{witness:o.witness,findings:o.findings}:{}),...(failures.length?{historicalFailedPaths:failures}:{})});
  }
 }
 return {...resultScope,policy:'NO_ROOT_CAUSE_INFERRED_FROM_UNPROVED_ROUTE_OR_FAILED_PATH',
  historical:{provenance:'CANONICAL_SINGLE_SNAPSHOT_NOT_CURRENT_REPLAY',...snapshot.summary,
   failedOriginalPathPresence:'NOT_ATTESTED_IN_HISTORICAL_RECEIPTS',cohorts:[...grouped.values()]},
  currentWitness:separateCurrent(ref,cases,witness)};
}
function exactCurrentTarget(){
 const cwd=fileURLToPath(new URL('../',import.meta.url));
 const git=(...args)=>execFileSync('git',['--no-optional-locks','-C',cwd,...args],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
 if(git('status','--porcelain','--untracked-files=normal'))return fail('CURRENT_CLEAN_CHECKOUT_REQUIRED');
 return {sha:git('rev-parse','--verify','HEAD^{commit}'),tree:git('rev-parse','--verify','HEAD^{tree}')};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const args=parsePublic10aTriageArguments(process.argv.slice(2));
  const result=withPinned10AInputs(args.archive,base=>{
   const input=readPublic10aComparisonSnapshot(args.snapshot);
   assertLocalCommit(input.planFile?.plan?.target);
   let witness;
   if(args.witness){
    const target=exactCurrentTarget(),artifact=readinessArtifact(args.witness.path,args.witness.digest);
    assertLocalCommit(target);
    if(JSON.stringify(target)!==JSON.stringify(exactCurrentTarget()))return fail('CURRENT_TARGET_CHANGED');
    const measured=artifact.report?.target;
   if(!measured||['registryHash','semanticHash','planHash','promptHash'].some(k=>measured[k]!==recognitionWire[k]))
    return fail('CURRENT_RUNTIME_PINS_CHANGED');
   witness={...artifact,target};
   }
   return triagePublic10aDiagnostics(rowsFromPublic(base),input,args.cohorts,witness);
  });
  console.log(JSON.stringify(result,null,2));
 }catch(e){console.error(JSON.stringify({...resultScope,reason:/^PUBLIC_10A_[A-Z0-9_]+$/u.test(e?.message)?e.message:'PUBLIC_10A_TRIAGE_FAILED'}));process.exitCode=2;}
}
