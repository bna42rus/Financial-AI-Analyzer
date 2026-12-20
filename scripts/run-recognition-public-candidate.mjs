import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,isAbsolute} from 'node:path';
import {withPinned10AInputs} from './run-recognition-public-10a.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const sha=/^[a-f0-9]{40}$/u,err=code=>{throw Error('PUBLIC_10A_CANDIDATE_'+code);};
function target(){
 const git=(...args)=>execFileSync('git',['--no-optional-locks','-C',root,...args],{encoding:'utf8'}).trim();
 if(git('status','--porcelain','--untracked-files=normal'))err('CLEAN_CHECKOUT_REQUIRED');
 return {sha:git('rev-parse','HEAD^{commit}'),tree:git('rev-parse','HEAD^{tree}')};
}
export function parsePublicCandidateArguments(args){
 const [mode,flag,file,...rest]=args;
 if(!['--inventory','--observe','--archived-calendar','--observe-dialogue','--observe-closed-window'].includes(mode)||flag!=='--package'||!isAbsolute(file??'')||
    (mode==='--inventory'?rest.length!==0:rest.length<3||rest.length>9||!sha.test(rest[0])||
    !/^--dataset=candidate-[12]$/u.test(rest[1])||rest.slice(2).some(id=>!(mode==='--observe-dialogue'?/^CAN-D(?:07-0[1-3]|05-03)-[12]$/u:mode==='--observe-closed-window'?/^CAN-[OD]03-0[1-6]-[12]$/u:/^CAN-O[0-9]{2}-[0-9]{2}-[12]$/u).test(id))||
    new Set(rest.slice(2)).size!==rest.length-2||
    mode==='--observe-dialogue'&&rest.length>6||mode==='--observe-closed-window'&&rest.length>8||mode==='--archived-calendar'&&(rest.length>8||rest.slice(2).some(id=>!/^CAN-O03-0[1-6]-[12]$/u.test(id)))))err('USAGE');
 return {mode,file,rest};
}
const openingEvidence=new Set(['ARCHIVE_WINDOW_NOT_SUPPORTED','RUNTIME_AND_ARCHIVE_WINDOW_DIFFERENT',
 'SIGNED_OBSERVED_WINDOW_NOT_CAPTURED','SIGNED_OBSERVED_WINDOW_OR_ROWS_DISAGREE','SIGNED_OBSERVED_EXPENSES_NOT_GRADED']);
export function matchesPublicCandidateClosedWindowReport(r,dataset,ids){
 if(!r||r.status!=='CLOSED_EXPENSE_OPENING_DIAGNOSTIC_NOT_ACCEPTED'||r.scope!=='FIRST_TURN_ONLY'||r.formalUse!=='NONE'||
    r.dataset!==dataset||r.transport!=='LOOPBACK_HTTP_TCP'||r.model!=='NOT_RUN'||r.admission!=='BLOCKED'||r.paidCalls!==0||r.grader!=='NOT_RUN'||
    r.exactClock!=='NOT_ATTESTED'||r.coverage!=='ARCHIVED_INTERVAL_NOT_ATTESTED'||
    r.workspaceRowsBound!==true||r.foreignRowsExcludedByRls!==true||!Array.isArray(r.outcomes)||r.outcomes.length!==ids.length||
    r.admittedCases!==ids.length||new Set(r.outcomes.map(o=>o?.caseId)).size!==ids.length)return false;
 let verified=0,held=0,observed=0;
 const ticket=['caseId','turn','heldFollowUpTurns','closedExpenseEvidence','usesArchivedClock','httpStatus','status'];
 const captured=['publicationBound','sourceClockMatched','structuralEvidenceCaptured','executionCaptured','contributorEvidence','contributorCount',
  'financialTablesUnchanged','readEffectsCaptured','authenticatedReplay','unauthenticatedReplayDenied'];
 const exact=(value,keys)=>Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
 for(const o of r.outcomes){
  if(!o||!ids.includes(o.caseId)||o.turn!==1||o.heldFollowUpTurns!==(o.caseId.startsWith('CAN-D')?3:0)||
     o.usesArchivedClock!==false||!openingEvidence.has(o.closedExpenseEvidence))return false;
  held+=o.heldFollowUpTurns;
  if(o.status==='HTTP_NOT_CAPTURED'){
   if(!exact(o,ticket)||!Number.isSafeInteger(o.httpStatus)||o.httpStatus<400||o.httpStatus>599||
      o.closedExpenseEvidence!=='SIGNED_OBSERVED_WINDOW_NOT_CAPTURED')return false;
   continue;
  }
  if(!['LOCAL_ROUTE_CAPTURED_NOT_GRADED','HTTP_CAPTURED_NO_LOCAL_ROUTE'].includes(o.status)||!exact(o,[...ticket,...captured])||
     o.httpStatus!==200||o.publicationBound!==true||o.financialTablesUnchanged!==true||
     !['sourceClockMatched','structuralEvidenceCaptured','executionCaptured','readEffectsCaptured','authenticatedReplay','unauthenticatedReplayDenied']
       .every(k=>typeof o[k]==='boolean')||
     !(o.contributorEvidence==='ACTUAL_AUTHORIZED_ROWS_ONLY'&&Number.isSafeInteger(o.contributorCount)&&o.contributorCount>=0||
       o.contributorEvidence==='NOT_CAPTURED'&&o.contributorCount===null))return false;
  observed++;
  if(o.closedExpenseEvidence==='SIGNED_OBSERVED_EXPENSES_NOT_GRADED'){
   if(o.status!=='LOCAL_ROUTE_CAPTURED_NOT_GRADED'||!o.structuralEvidenceCaptured||!o.executionCaptured||!o.readEffectsCaptured||
      !o.authenticatedReplay||!o.unauthenticatedReplayDenied||o.contributorEvidence!=='ACTUAL_AUTHORIZED_ROWS_ONLY'||o.contributorCount<1)return false;
   verified++;
  }else if(o.authenticatedReplay||o.unauthenticatedReplayDenied)return false;
 }
 return r.observedTurns===observed&&r.verifiedObservedClosedExpenseTurns===verified&&r.heldFollowUpTurns===held;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const {mode,file,rest}=parsePublicCandidateArguments(process.argv.slice(2)),identity=target();
  if(mode!=='--inventory'&&identity.sha!==rest[0])err('EXACT_TARGET_REQUIRED');
  const result=withPinned10AInputs(file,input=>{
   const child=spawnSync(process.execPath,['--import','tsx',join(root,'apps/api/test/run-recognition-public-candidate.ts'),input,mode,...rest],
    {cwd:join(root,'apps/api'),encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:600000,maxBuffer:512000});
   if(child.status!==0){
    let failure;try{failure=JSON.parse((child.stderr??'').trim().split('\n').at(-1));}catch{}
    err(['INPUT_CHANGED','ISOLATED_PG_REQUIRED','AUTH_FAILED','DATASET_CHANGED','HTTP_UNAVAILABLE','UNEXPECTED_EFFECT','PROVIDER_FORBIDDEN','HARNESS_FAILED',
     'ARCHIVE_SCOPE_DENIED','MIXED_TRANSPORT','LOOPBACK_HTTP_REQUIRED','PUBLIC_10A_EFFECTS_OBSERVER_UNAVAILABLE','OFFLINE_RECOGNITION_HTTP_OBSERVATION_INVALID','DIALOGUE_HEAD_UNVERIFIED'].includes(failure?.reason)?failure.reason:'RUNNER_UNAVAILABLE');
   }
   const parsed=JSON.parse(child.stdout);
   if(parsed?.version!=='cashneuro-public-candidate-local/1'||parsed.admission!=='BLOCKED'||parsed.paidCalls!==0||
      parsed.grader!=='NOT_RUN'||(mode!=='--inventory'&&parsed.dataset!==rest[1].slice(10))||
      mode==='--observe-closed-window'&&!matchesPublicCandidateClosedWindowReport(parsed,rest[1].slice(10),rest.slice(2)))err('UNVERIFIED_REPORT');
   return parsed;
  });
  if(JSON.stringify(target())!==JSON.stringify(identity))err('TARGET_CHANGED');
  console.log(JSON.stringify({...result,target:identity},null,2));
  if(mode!=='--inventory')process.exitCode=2;
 }catch(e){console.error(JSON.stringify({version:'cashneuro-public-candidate-error/1',admission:'BLOCKED',paidCalls:0,
  reason:/^PUBLIC_10A_(?:CANDIDATE_[A-Z_]+|APPROVED_ARCHIVE_REQUIRED)$/u.test(e?.message)?e.message:'PUBLIC_10A_CANDIDATE_FAILED'}));process.exitCode=2;}
}
