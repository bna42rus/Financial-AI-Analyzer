/** Plan, don't rewrite: full public 10A on exact approved bytes. No external
 * provider, operator-supplied commands, raw cases/answers, or private input. */
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {storedLocalBatches} from './recognition-public-10a-local-index.mjs';
import {public10aReadiness,readinessArtifact} from './recognition-public-10a-readiness.mjs';
import {execFileSync,spawnSync} from 'node:child_process';
import {join,isAbsolute} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {withPinned10AInputs} from './run-recognition-public-10a.mjs';
import {loadRecognitionRegression} from './analyzer-recognition-regression.ts';
import {selectPublic10ALedgerCases} from '../apps/api/test/recognition-public-10a-selection.ts';
import {publicCandidateLiteralZeroBase} from '../apps/api/test/recognition-public-10a-candidate-zero-base.ts';
import {candidateReadDialogueSupported,candidateDiagnosticSupported,candidateFreshTopicPercentSupported,publicCandidatesDatasetPin,publicCandidatesFactsPin} from '../apps/api/test/recognition-public-10a-candidate-input.ts';

const dir=fileURLToPath(new URL('../',import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const digest=x=>sha(JSON.stringify(x));
const fail=code=>{throw Error('PUBLIC_10A_'+code);};
const git=(...args)=>execFileSync('git',['--no-optional-locks','-C',dir,...args],{encoding:'utf8'}).trim();
function target(){
 if(git('status','--porcelain','--untracked-files=normal'))fail('CLEAN_CHECKOUT_REQUIRED');
 return {sha:git('rev-parse','HEAD^{commit}'),tree:git('rev-parse','HEAD^{tree}')};
}
const approvedSha='e5f68ef0ed1c51155596038478a75ebdefc388e131c2d54a121174f74caa964d';
const local='LOCAL_HTTP_PG_ELIGIBLE', maxCases=64, maxTurns=240;
const compare=(a,b)=>a<b?-1:a>b?1:0;

export function rowsFromPublic(publicDir) {
 const bytes=name=>readFileSync(join(publicDir,name));
 const migration=bytes('migration-index.json'), candidates=bytes('public-candidate-corpus.json');
 const turns=loadRecognitionRegression(publicDir,migration.toString('utf8')), groups=new Map();
 for(const t of turns){if(!groups.has(t.caseId))groups.set(t.caseId,[]);groups.get(t.caseId).push(t);}
 // Reuse the runner's authoritative lane check; any special/model turn
 // holds the whole dialogue. Every original turn stays in the same batch.
 const rows=[];
 for(const [id,ts] of groups){
  const first=ts[0],ds=first.fixture.dataSet;
  const [checked]=selectPublic10ALedgerCases(ts,[id],ds);
  const links=first.scenario.links, family=first.fixture.id;
  rows.push({id,dataset:ds,capability:family,links,source: first.fixture.sha256,turns:ts.length,
   oldChecks:ts.reduce((n,t)=>n+t.expected.checks.length,0),probes:ts.filter(t=>t.probeRequired).length,
   lane:checked.blocked??local});
 }
 const can=JSON.parse(candidates),candidateRows=['cases','dialogues'].flatMap(kind=>can[kind].map(c=>({
  id:c.id,dataset:c.dataset,capability:'candidate-family-'+c.family,links:[],source:sha(candidates),turns:c.turns.length,
  oldChecks:0,probes:0,lane:candidateFreshTopicPercentSupported(kind,c)?'CANDIDATE_FRESH_TOPIC_PERCENT_HTTP_DIAGNOSTIC_ONLY':candidateReadDialogueSupported(c.id)?'CANDIDATE_DIALOGUE_HTTP_DIAGNOSTIC_ONLY':candidateDiagnosticSupported(c.id)?'CANDIDATE_HTTP_DIAGNOSTIC_ONLY':
   kind==='cases'&&c.turns.length===1&&publicCandidateLiteralZeroBase(c.turns[0].text)&&Array.isArray(c.turns[0].expect.sideEffects)&&
     c.turns[0].expect.sideEffects.length===0?'CANDIDATE_ZERO_BASE_HTTP_DIAGNOSTIC_ONLY':'CANDIDATE_DRIVER_NOT_AVAILABLE',kind})));
 if(can.cases.length!==120||can.dialogues.length!==60||new Set(candidateRows.map(r=>r.id)).size!==180)fail('CANDIDATE_INVENTORY_CHANGED');
 const details=new Map(turns.map(t=>[JSON.stringify([t.caseId,t.turn]),{fixtureSha256:t.fixture.sha256,legacyStatus:t.expected.status,checks:t.expected.checks.map(({id,path,op})=>({id,path,op}))}]));
 return {rows:[...rows,...candidateRows],details,sources:{approvedSha256:approvedSha,migrationSha256:sha(migration),
  candidatesSha256:sha(candidates),candidateDatasetsSha256:publicCandidatesDatasetPin,candidateFactMapSha256:publicCandidatesFactsPin,originalValidatorSha256:sha(bytes('reference/acceptance_contract.py')),
  stage9SemanticSha256:sha(bytes('architecture/semantic.schema.json')),stage9PlanSha256:sha(bytes('architecture/plan.schema.json'))},
  obligations:JSON.parse(migration).sourceCounts};
}

export function preparePlan({rows,sources,obligations},gitTarget){
 const buckets=new Map(),fixtureHashes=new Set(),covered=new Set(),datasets={},lanes={}; let totalTurns=0,oldChecks=0,parserProbes=0;
 for(const r of rows){
  if(covered.has(r.id)||!Number.isSafeInteger(r.turns)||r.turns<1||r.turns>maxTurns)fail('INVALID_COVERAGE');
  covered.add(r.id);if(!r.kind)fixtureHashes.add(r.source);totalTurns+=r.turns;oldChecks+=r.oldChecks;parserProbes+=r.probes;
  const key=JSON.stringify([r.dataset,r.capability,r.lane,r.kind??'migration']);if(!buckets.has(key))buckets.set(key,[]);
  buckets.get(key).push(r);
  for(const [obj,k] of [[datasets,r.dataset],[lanes,r.lane]]){
   const counters=obj[k]??={cases:0,turns:0,oldChecks:0};counters.cases++;counters.turns+=r.turns;counters.oldChecks+=r.oldChecks;
  }
 }
 const batches=[];
 for(const key of [...buckets.keys()].sort(compare)){
  const [dataset,capability,lane,kind]=JSON.parse(key);let current=[],turns=0;
  const flush=()=>{if(!current.length)return;
   batches.push({id:'B'+String(batches.length+1).padStart(3,'0'),dataset,capability,lane,kind,turns,
    caseIds:current.map(r=>r.id),turnsByCase:current.map(r=>r.turns),sourceHashes:[...new Set(current.map(r=>r.source))],
    links:[...new Set(current.flatMap(r=>r.links))].sort(compare),oldChecks:current.reduce((n,r)=>n+r.oldChecks,0),status:'NOT_RUN'});
   current=[];turns=0;};
  for(const r of buckets.get(key)){if(current.length===maxCases||turns+r.turns>maxTurns)flush();current.push(r);turns+=r.turns;}flush();
 }
 return {version:'cashneuro-public-10a-plan/1',target:gitTarget,sources,
  coverage:{allCases:rows.length,allTurns:totalTurns,legacyFixtures:fixtureHashes.size,oldChecks,primaryParserProbes:parserProbes,
   datasets,lanes,activeTaskSlots:obligations.activeTaskSlots,activeTasks:obligations.activeTasks,dialogueObligations:obligations.historicalDialogueObligations},
  batches,admission:'BLOCKED',status:'PLAN_NOT_EXECUTED',paidCalls:0,closed10B:'NOT_ACCESSED_SEPARATE_OPERATOR_ONLY'};
}
export function batchFor(plan,expected,id){
 if(!/^[a-f0-9]{64}$/.test(expected)||expected!==digest(plan))fail('PLAN_HASH_MISMATCH');
 const matches=plan.batches.filter(b=>b.id===id);
 if(matches.length!==1)fail('UNKNOWN_BATCH');
 if(matches[0].lane!==local||matches[0].kind!=='migration')fail('BATCH_NOT_OFFLINE_RUNNABLE');
 return matches[0];
}
export function checkReport(report,b,target,sources){
 const r=report?.runtime,j=report?.joined;
 if(report?.version!=='cashneuro-public-10a-operator/1'||report.admission!=='BLOCKED'||report.paidCalls!==0||
   r?.version!=='cashneuro-public-10a-runtime/1'||r.target?.sha!==target.sha||r.target?.tree!==target.tree||r.admission!=='BLOCKED'||r.paidCalls!==0||
   r.dataset?.kind!==b.dataset||!Number.isInteger(r.observedTurns)||r.observedTurns<0||r.observedTurns>b.turns||
   !Array.isArray(r.outcomes)||r.outcomes.some(o=>!b.caseIds.includes(o.caseId))||
   new Set(r.outcomes.map(o=>o.caseId)).size!==b.caseIds.length||
   !j||j.version!=='cashneuro-public-10a-joined-evidence/1'||j.sha!==target.sha||j.tree!==target.tree||
   j.measurement!=='OFFLINE_ONLY'||j.admission!=='BLOCKED'||j.migration?.observedTurns!==r.observedTurns)fail('BATCH_RESULT_NOT_VERIFIED');
 const turns=b.caseIds.flatMap((id,i)=>Array.from({length:b.turnsByCase[i]},(_,n)=>[id,n+1]));
 if(r.outcomes.length!==turns.length||r.outcomes.some((o,i)=>o.caseId!==turns[i][0]||o.turn!==turns[i][1]))fail('BATCH_TURN_SEQUENCE_CHANGED');
 const c=j.migration.legacyChecks;
 if(!c||!['PASS','FAIL'].every(k=>Number.isSafeInteger(c[k])&&c[k]>=0)||c.PASS+c.FAIL>b.oldChecks)
  fail('BATCH_GRADER_COUNTS_INVALID');
 const s=j.sources;
 if(!s||s.migration!==sources.migrationSha256||s.candidates!==sources.candidatesSha256||
    s.referenceValidator!==sources.originalValidatorSha256||s.stage9Schemas?.semantic!==sources.stage9SemanticSha256||
    s.stage9Schemas?.plan!==sources.stage9PlanSha256)fail('BATCH_GRADER_PINS_CHANGED');
 for(const k of ['registryHash','semanticHash','planHash','promptHash'])
   if(!/^[a-f0-9]{64}$/.test(j[k]??'')||j[k]!==r.target[k])fail('BATCH_RUNTIME_PINS_CHANGED');
 return report;
}
// A stock continuation is a separate observation. Never import it as a 42-batch
// receipt: the legacy operator and the stock service have different witnesses.
export function joinStockSavingsObservation(b,report,t,planSha256){
 const rows=report?.turnsByCase;
 if(b.id!=='B077'||b.dataset!=='empty_workspace'||b.capability!=='empty-goal-advice'||b.lane!==local||
    b.caseIds.length!==12||b.turns!==20||b.oldChecks!==460||b.sourceHashes.length!==1||
    report?.version!=='cashneuro-open-stock-savings-observation/1'||report.publicBatch!==b.id||
    report.target?.sha!==t.sha||report.target?.tree!==t.tree||report.fixtureSHA256!==b.sourceHashes[0]||
    report.status!=='OBSERVED_NOT_ACCEPTED'||report.admission!=='BLOCKED'||report.browser!=='NOT_RUN'||
    report.cases!==b.caseIds.length||report.turns!==b.turns||report.assertions!==b.oldChecks||
    report.paidCalls!==0||report.protectedMutations!==0||!Array.isArray(rows)||rows.length!==b.turns)
   fail('STOCK_SAVINGS_JOIN_FAILED');
 const expected=b.caseIds.flatMap((id,i)=>Array.from({length:b.turnsByCase[i]},(_,j)=>[id,j+1]));
 if(rows.some((r,i)=>r.caseId!==expected[i][0]||r.turn!==expected[i][1]||r.signedContinuation!==(r.turn===2)||
   !Number.isSafeInteger(r.caseAssertions)||r.caseAssertions<1||!Array.isArray(r.failed)||r.failed.length>r.caseAssertions)||
   rows.reduce((n,r)=>n+r.caseAssertions,0)!==report.assertions||rows.reduce((n,r)=>n+r.failed.length,0)!==report.failed||
   report.matched!==report.assertions-report.failed||report.signedContinuations!==8||report.coldHeads!==12||
   report.coldSignedDisplayOnlyHeads!==8||report.foreignDenials!==12)fail('STOCK_SAVINGS_JOIN_FAILED');
 return {...report,planSha256,storedAsCanonicalBatch:false};
}
async function cli(args) {
 const [mode,flag,file,...rest]=args;
 if(!['--plan','--summary','--run','--stock-savings','--special-inventory','--next','--run-local','--index','--readiness'].includes(mode)||flag!=='--package'||!isAbsolute(file??'')||
    (['--run','--stock-savings'].includes(mode)?(rest.length!==2||!/^B[0-9]{3}$/.test(rest[1])):['--next','--run-local','--index','--special-inventory'].includes(mode)?rest.length!==1:mode==='--readiness'?(rest.length<1||rest.length>193||(rest.length-1)%3!==0):rest.length!==0))fail('PLAN_USAGE');
 const t=target();
 const {plan,details}=withPinned10AInputs(file,root=>{const input=rowsFromPublic(root);return {plan:preparePlan(input,t),details:input.details};});
 if(JSON.stringify(target())!==JSON.stringify(t))fail('TARGET_CHANGED');
 const planSha256=digest(plan);
 if(mode==='--plan')return {planSha256,plan};
 if(mode==='--summary')return {planSha256,target:t,status:plan.status,coverage:plan.coverage,batches:plan.batches.length,
  runnableBatches:plan.batches.filter(b=>b.lane===local).map(b=>({id:b.id,dataset:b.dataset,capability:b.capability,cases:b.caseIds.length})),
  paidCalls:0,admission:'BLOCKED'};
 if(rest[0]!==planSha256)fail('PLAN_HASH_MISMATCH');
 if(mode==='--special-inventory'){
  const {publicSpecialDriverInventory}=await import('./recognition-public-special-driver-inventory.mjs');
  const inventory=withPinned10AInputs(file,root=>publicSpecialDriverInventory(plan,root,dir,planSha256));
  if(JSON.stringify(target())!==JSON.stringify(t))fail('TARGET_CHANGED');
  return inventory;
 }
 const eligible=plan.batches.filter(b=>b.lane===local);
 function validate(receipt,b){
  if(receipt?.version!=='cashneuro-public-10a-batch-observation/1'||receipt.target?.sha!==t.sha||receipt.target?.tree!==t.tree||
     receipt.planSha256!==planSha256||receipt.batch!==b?.id||receipt.dataset!==b.dataset||receipt.paidCalls!==0||
     receipt.admission!=='BLOCKED'||receipt.status!=='OBSERVED_NOT_ACCEPTED')fail('STORED_BATCH_CHANGED');
  return checkReport(receipt.report,b,t,plan.sources);
 }
 function run(b){
  const child=spawnSync(process.execPath,[join(dir,'scripts/run-recognition-public-10a.mjs'),'--package',file,'--dataset='+b.dataset,...b.caseIds],
   {cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:700000,maxBuffer:4_000_000});
  // Exit 2 is the existing fail-closed operator convention. A runtime
  // failure also exits 2, so the parsed, signed-source joined report matters.
  if(child.status!==2||!child.stdout?.trim()) {
   let reason;try{reason=JSON.parse(child.stderr.trim()).reason;}catch{}
   if(/^(?:PUBLIC_10A|ACCEPTANCE|OFFLINE_RECOGNITION)_[A-Z0-9_]+$/u.test(reason??''))throw Error(reason);
   fail('RUNNER_UNAVAILABLE');
  }
  const report=JSON.parse(child.stdout),receipt={version:'cashneuro-public-10a-batch-observation/1',target:t,
   planSha256,batch:b.id,dataset:b.dataset,status:'OBSERVED_NOT_ACCEPTED',admission:'BLOCKED',paidCalls:0,report};
  validate(receipt,b);
  if(JSON.stringify(target())!==JSON.stringify(t))fail('TARGET_CHANGED');
  return receipt;
 }
 if(mode==='--stock-savings'){
  const b=batchFor(plan,rest[0],rest[1]);
  if(b.id!=='B077'||b.dataset!=='empty_workspace'||b.capability!=='empty-goal-advice')fail('STOCK_SAVINGS_SCOPE_REQUIRED');
  const {observeStockSavings}=await import('../apps/api/test/run-recognition-stock-b077.ts');
  const observed=await observeStockSavings(file);
  if(JSON.stringify(target())!==JSON.stringify(t))fail('TARGET_CHANGED');
  return joinStockSavingsObservation(b,observed,t,planSha256);
 }
 if(mode==='--run')return run(batchFor(plan,rest[0],rest[1]));
 if(mode==='--readiness'){
  const view=public10aReadiness(plan,planSha256,details);
  storedLocalBatches({root:dir,target:t,planSha256,allTurns:plan.coverage.allTurns,eligible,validate,onValidated:view.addHttp});
  let identity;
  for(let i=1;i<rest.length;i+=3){
   const [kind,pin,path]=rest.slice(i,i+3);if(kind!=='--http'&&kind!=='--browser')fail('PLAN_USAGE');
   const artifact=readinessArtifact(path,pin);
   if(kind==='--http'){const b=batchFor(plan,planSha256,artifact.report?.batch);validate(artifact.report,b);view.addHttp(artifact.report,b,artifact.digest);}
   else{
    if(!identity){const {inspectSyntheticCandidateArtifact}=await import('../apps/api/src/analyzer-recognition-synthetic-candidate-policy.ts');identity=await inspectSyntheticCandidateArtifact();}
    view.addBrowser(artifact,identity);
   }
  }
  if(JSON.stringify(target())!==JSON.stringify(t))fail('TARGET_CHANGED');return view.report();
 }
 return storedLocalBatches({root:dir,target:t,planSha256,allTurns:plan.coverage.allTurns,eligible,validate,
  runNext:mode==='--index'?null:run,runAll:mode==='--run-local'});

}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{const value=await cli(process.argv.slice(2));console.log(JSON.stringify(value,null,2));if(['--run','--stock-savings','--next','--run-local'].includes(process.argv[2]))process.exitCode=2;}
 catch(e){console.error(JSON.stringify({version:'cashneuro-public-10a-plan-error/1',status:'NOT_RUN',admission:'BLOCKED',
  reason:/^(?:PUBLIC_10A|ACCEPTANCE|OFFLINE_RECOGNITION)_[A-Z0-9_]+$/u.test(e?.message)?e.message:'PUBLIC_10A_PREPARATION_FAILED'}));process.exitCode=2;}
}
