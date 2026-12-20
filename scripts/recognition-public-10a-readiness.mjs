/** Read-only readiness over the existing public 10A plan and validated local
 * observations. No private captures, reruns, or release decisions here. */
import {createHash} from 'node:crypto';
import {isAbsolute} from 'node:path';
import {readAcceptanceBytes} from './analyzer-acceptance-input.ts';
import {validPublic10aBlocker} from '../apps/api/test/recognition-public-10a-blockers.ts';
const fail=code=>{throw Error('PUBLIC_10A_READINESS_'+code);};
const need=(v,code)=>v||fail(code);
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/u.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const key=(id,turn)=>JSON.stringify([id,turn]);
const exact=(x,fields)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k));
const status=['PASS','FAIL','BLOCKED','NEEDS_REVIEW'];
const counters=()=>({PASS:0,FAIL:0,BLOCKED:0,NEEDS_REVIEW:0});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const inc=(m,k)=>{m[k]=(m[k]??0)+1;};

// Only the documented diagnostic export file, not browser logs, arbitrary
// directories, protected raw captures or independent evidence inputs.
export function readinessArtifact(path,digest){
 need(isAbsolute(path??'')&&sha(digest),'ARTIFACT_ARGUMENT');
 const input=readAcceptanceBytes(path,4_000_000,'PUBLIC_10A_READINESS_ARTIFACT_UNAVAILABLE');
 need(input.canonical===path&&input.uid===BigInt(process.getuid())&&(input.mode&0o077n)===0n&&
  createHash('sha256').update(input.bytes).digest('hex')===digest,'ARTIFACT_PIN');
 let report;try{report=JSON.parse(input.text);}catch{fail('ARTIFACT_JSON');}
 return {report,digest};
}

export function public10aReadiness(plan,planSha256,details){
 const obligations=new Map(),batchBy=new Map();
 for(const b of plan.batches){
  need(!batchBy.has(b.id),'DUPLICATE_BATCH');batchBy.set(b.id,b);
  for(const [i,id] of b.caseIds.entries())for(let turn=1;turn<=b.turnsByCase[i];turn++){
   const k=key(id,turn);need(!obligations.has(k),'DUPLICATE_OBLIGATION');obligations.set(k,{batch:b,id,turn});
  }
 }
 need(obligations.size===plan.coverage.allTurns,'PLAN_COVERAGE');
 const paidCalls=0,localBatches=new Map(),http=new Map(),browser=new Map(),artifacts=new Set(),browserProfiles=new Set();
 const blockerTotals=Object.create(null),blockersByCapability=Object.create(null),blockersByObservedOutcome=Object.create(null);
 const formal={semanticSchema:counters(),planGraph:counters(),executionFacts:counters(),effects:counters(),httpPresentation:counters()};
 let localChecksMet=0,localChecksFailed=0;
 const noteDigest=d=>{need(sha(d)&&!artifacts.has(d),'DUPLICATE_ARTIFACT');artifacts.add(d);};
 function addHttp(receipt,b,digest){
  // The caller has already checked the existing operator envelope, exact
  // committed source/pins, archived intake and all expected turn ordinals.
  noteDigest(digest);need(batchBy.get(b.id)===b&&!localBatches.has(b.id),'DUPLICATE_HTTP_BATCH');
  const {runtime:r,joined:j}=receipt.report;
  let observed=0,local=0;
  for(const o of r.outcomes){
   const k=key(o.caseId,o.turn),ob=obligations.get(k);
   need(ob?.batch===b&&!http.has(k),'DUPLICATE_OR_UNKNOWN_HTTP_TURN');
   let kind;
   if(o.outcome==='BLOCKED'){
    need(!Object.hasOwn(o,'oldChecks')&&!Object.hasOwn(o,'failed')&&!Object.hasOwn(o,'route')&&
     ['HTTP_UNAVAILABLE','PRIOR_TURN_UNAVAILABLE','NO_VERIFIED_LOCAL_ROUTE'].includes(o.reason),'HTTP_BLANK_OR_FAKE_GRADE');
    const hasResponse=o.reason==='NO_VERIFIED_LOCAL_ROUTE';
    if(hasResponse)observed++;
    kind=hasResponse?'CAPTURED_WITHOUT_VERIFIED_ROUTE':o.reason;
   }else{
    const original=details.get(k);
    need(original&&['CAPTURED_NOT_GRADED','LEGACY_ASSERTIONS_FAIL'].includes(o.outcome)&&o.oldChecks===original.checks.length&&
     Array.isArray(o.failed)&&new Set(o.failed).size===o.failed.length&&o.failed.every(id=>original.checks.some(c=>'old:'+c.id===id))&&
     (o.outcome==='LEGACY_ASSERTIONS_FAIL')===(o.failed.length>0),'HTTP_BLANK_OR_FAKE_GRADE');
    need(o.route==='local'&&!o.reason||o.route===undefined&&['VERIFIED_CLARIFICATION_ONLY','VERIFIED_SAVED_VIEW_PRESENTATION_ONLY'].includes(o.reason),'HTTP_ROUTE');
    observed++;if(o.route==='local')local++;
    kind=o.route==='local'?'VERIFIED_LOCAL_ROUTE':o.reason;
   }
   if(o.diagnostic!==undefined){
    need(validPublic10aBlocker(o.diagnostic,o.outcome,o.reason,o.httpStatus),'INVALID_BLOCKER_WITNESS');
    const group=blockersByCapability[b.capability]??=Object.create(null);
    const outcome=blockersByObservedOutcome[kind]??=Object.create(null);
    for(const f of o.diagnostic.findings){inc(blockerTotals,f);inc(group,f);inc(outcome,f);}
   }
   http.set(k,kind);
  }
  need(observed===r.observedTurns&&local===r.localRouteTurns,'HTTP_AGGREGATE_MISMATCH');
  for(const [name,counts] of Object.entries({semanticSchema:j.structuralGates?.semantic_schema,planGraph:j.structuralGates?.plan_types_graph,
   executionFacts:j.executionFactsGate,effects:j.sideEffectsGate,httpPresentation:j.presentationGate})){
   need(counts&&status.every(s=>int(counts[s]))&&status.reduce((n,s)=>n+counts[s],0)<=observed,'HTTP_GATE_COUNTS');
   for(const s of status)formal[name][s]+=counts[s];
  }
  const counts=j.migration.legacyChecks;
  localChecksMet+=counts.PASS;localChecksFailed+=counts.FAIL;localBatches.set(b.id,{batch:b.id,sha256:digest,observed});
 }
 function addBrowser({report:r,digest},identity){
  noteDigest(digest);
  need(r?.version==='cashneuro-synthetic-credit-browser-diagnostic/1'&&r.releaseAdmission==='BLOCKED'&&r.formalT8==='NOT_RUN'&&
   r.formal10A==='NOT_RUN'&&r.independent10B==='NOT_ACCESSED'&&r.providerCalls===0&&r.paidCalls===0&&r.legacyEscapes===0&&
   r.actualBrowser==='CHROMIUM'&&r.loopbackHttp===true&&r.disposablePg18===true&&r.protectedCommittedStateUnchanged===true&&
   same(r.target,identity)&&identity.revision===plan.target.sha&&identity.tree===plan.target.tree&&
   r.fixtureId==='credit-ledger-accounting-modes'&&sha(r.fixtureSha256)&&['desktop','mobile'].includes(r.viewport)&&
   Array.isArray(r.turns)&&r.turns.length>0&&r.actualBrowserTasks===r.turns.length&&r.reloads===r.turns.length,
   'BROWSER_UNVERIFIED');
  need(!browserProfiles.has(r.viewport),'DUPLICATE_BROWSER_PROFILE');browserProfiles.add(r.viewport);
  const seen=new Set();
  for(const t of r.turns){
   const k=key(r.fixtureId+'/'+t.caseId,t.turn),planned=obligations.get(k),o=details.get(k),c=t.checks;
   need(!seen.has(k)&&planned&&o?.fixtureSha256===r.fixtureSha256&&t.legacyExpectedStatus===o.legacyStatus,'BROWSER_UNKNOWN_OR_DUPLICATE_TURN');seen.add(k);
   need(t.httpStatus===200&&t.reloads===1&&int(t.sourceCount)&&
    (t.route==='SIGNED_LOCAL_RESULT'&&t.nativeStatus==='partial'&&t.sourceCount>0||
     t.route==='SIGNED_LOCAL_UNAVAILABLE'&&t.nativeStatus==='unavailable'&&t.sourceCount===0)&&
    exact(c,['original','evaluated','met','failed','notEvaluated'])&&Object.values(c).every(int)&&c.original>0&&
    c.original===o.checks.length&&c.evaluated===c.original&&c.notEvaluated===0&&c.met+c.failed===c.original&&
    t.verdict===(c.failed?'ORIGINAL_ASSERTIONS_FAILED':t.nativeStatus==='partial'?'ORIGINAL_ASSERTIONS_MET_NOT_GRADED':'ASSERTIONS_ALONE_NOT_ROUTE_EVIDENCE')&&
    Array.isArray(t.failedChecks)&&t.failedChecks.length===c.failed&&new Set(t.failedChecks.map(f=>f.check)).size===c.failed&&
    t.failedChecks.every(f=>exact(f,['check','path','op'])&&o.checks.some(orig=>orig.id===f.check&&orig.path===f.path&&orig.op===f.op)),
    'BROWSER_BLANK_OR_FAKE_GRADE');
   const old=browser.get(k),fact={caseId:planned.id,turn:planned.turn,route:t.route,met:c.met,failed:c.failed,
    failureIds:t.failedChecks.map(f=>f.check).sort()};
   if(old)need(same(old.fact,fact),'BROWSER_PROFILE_DISAGREES');
   else browser.set(k,{fact,profiles:new Set()});
   browser.get(k).profiles.add(r.viewport);
  }
 }
 function report(){
  const heldByLane=Object.create(null),httpRoutes=Object.create(null),observedCases=new Set();
  let observed=0,browserOnlyMet=0,browserOnlyFailed=0,browserOverlays=0,browserProfileViews=0;
  for(const [k,o] of obligations){
   const h=http.get(k),b=browser.get(k);if(h)inc(httpRoutes,h);
   if(b){browserProfileViews+=b.profiles.size;
    // Canonical joined results reserve the old assertion charge for their
    // entire batch. Browser observations can supplement coverage and T8
    // diagnosis but cannot double-count or override its original grader.
    if(localBatches.has(o.batch.id))browserOverlays++;
    else{browserOnlyMet+=b.fact.met;browserOnlyFailed+=b.fact.failed;}
   }
   if(b||h&&!['HTTP_UNAVAILABLE','PRIOR_TURN_UNAVAILABLE'].includes(h)){observed++;observedCases.add(o.id);}
   else inc(heldByLane,h??o.batch.lane);
  }
  const met=localChecksMet+browserOnlyMet,failed=localChecksFailed+browserOnlyFailed;
  need(met+failed<=plan.coverage.oldChecks,'DUPLICATE_ASSERTION_CHARGE');
  return {version:'cashneuro-public-10a-readiness/1',target:plan.target,planSha256,admission:'BLOCKED',paidCalls,
   scope:'LOCAL_PUBLIC_DIAGNOSTIC_NOT_RELEASE_PROOF',formal10A:'NOT_RUN',formalT8:'NOT_RUN',liveModel:'NOT_RUN',closed10B:'NOT_ACCESSED_SEPARATE_OPERATOR_ONLY',
   inventory:{cases:plan.coverage.allCases,turns:plan.coverage.allTurns,oldChecks:plan.coverage.oldChecks,parserProbesNotRun:plan.coverage.primaryParserProbes},
   observation:{uniqueCases:observedCases.size,uniqueTurns:observed,notObserved:plan.coverage.allTurns-observed,heldByLane,httpRoutes,
    canonicalLocalBatches:[...localBatches.values()].sort((a,b)=>a.batch.localeCompare(b.batch))},
   originalAssertions:{met,failed,notCharged:plan.coverage.oldChecks-met-failed,local:{met:localChecksMet,failed:localChecksFailed},
    browserWithoutCanonicalBatch:{met:browserOnlyMet,failed:browserOnlyFailed},browserOverlays},
   localGradeDimensions:formal,
   blockerEvidence:{kind:'SANITIZED_FINDINGS_NOT_DISJOINT_NOT_GRADES',totals:blockerTotals,byCapability:blockersByCapability,byObservedOutcome:blockersByObservedOutcome},
   browserWitness:{kind:'CHROMIUM_DIAGNOSTIC_NOT_FORMAL_T8',uniqueTurns:browser.size,diagnosticProtectedEffectTurns:browser.size,profileViews:browserProfileViews,profiles:[...browserProfiles].sort(),
    originalFailedTurns:[...browser.values()].map(b=>b.fact).filter(f=>f.failed>0)},
   nextLocalBatches:plan.batches.filter(b=>b.kind==='migration'&&b.lane==='LOCAL_HTTP_PG_ELIGIBLE'&&!localBatches.has(b.id)).map(b=>b.id),
   artifactDigests:[...artifacts].sort()};
 }
 return {addHttp,addBrowser,report};
}
