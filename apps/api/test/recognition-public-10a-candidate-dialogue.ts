import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import type {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {guardPublicCandidateSignedHead,readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';
import type {CandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';
import {inspectPublicCandidateLiteralPercent,inspectPublicCandidateSameBasePercent,publicCandidateLiteralPercent} from './recognition-public-10a-candidate-percent.ts';
import {inspectPublicCandidateHistoryDifference} from './recognition-public-10a-candidate-history.ts';
import {inspectPublicCandidateLiteralZeroBase,publicCandidateLiteralZeroBase} from './recognition-public-10a-candidate-zero-base.ts';
import {gradePublic10aReadEffects,installPublic10aReadEffectsObserver} from './recognition-public-10a-effects.ts';
import type {RecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';

type Evidence=Awaited<ReturnType<Awaited<ReturnType<typeof beginLocalRecognitionHttpObservation>>>>;
type Response=Parameters<Awaited<ReturnType<typeof beginLocalRecognitionHttpObservation>>>[0];
type Observer=Awaited<ReturnType<typeof installPublic10aReadEffectsObserver>>;
type Input=Parameters<typeof beginLocalRecognitionHttpObservation>[2];
type Turn=Readonly<{caseId:string;turn:number;status:string;httpStatus?:number;prior?:string;protectedStateUnchanged?:true;
 sourceClockMatched?:boolean;contributorEvidence?:string;contributorCount?:number|null;contextAdjudicated?:false;literalEvidence?:string;sameBaseEvidence?:string;historyEvidence?:string;zeroBaseEvidence?:string;serverOutcome?:string}>;
export async function observePublicCandidateDialogue(options:Readonly<{
 caseId:string;turns:readonly string[];clock:string;timezone:string;actor:string;key:Uint8Array;
 begin:(payload:Input)=>ReturnType<typeof beginLocalRecognitionHttpObservation>;
 readEffects:Observer;request:(text:string)=>Input;
 send:(payload:Input)=>Promise<Response>;stages:(id:string)=>Parameters<Awaited<ReturnType<typeof beginLocalRecognitionHttpObservation>>>[1];
 within:<T>(fn:(db:PoolClient)=>Promise<T>)=>Promise<T>;scope:()=>Promise<void>;checkProvider:()=>void;
 inHome:(id:string)=>boolean;inOther:(id:string)=>boolean;
}>){
 const outcomes:Turn[]=[];
 let head:RecognitionCheckpoint|null=null,held=false;
 for(const [i,text] of options.turns.entries()){
  const entry={caseId:options.caseId,turn:i+1};
  if(held){outcomes.push({...entry,status:'PREDECESSOR_NOT_VERIFIED'});continue;}
  const payload=options.request(text),scope={ownerId:options.actor,chatId:payload.chatId,chatEpoch:payload.chatEpoch,generation:payload.generation};
  const prior:RecognitionCheckpoint|null=head;
  if(!same(await options.within(db=>readCandidateDialogueHead(db,scope)),prior))throw Error('DIALOGUE_HEAD_UNVERIFIED');
  const check=await options.readEffects.begin(options.actor,payload),finish=await options.begin(payload);
  const response=await options.send(payload);
  options.checkProvider();await options.scope();
  if(response.statusCode!==200){
   if(!await check.refusalLeftProtectedStateUnchanged())throw Error('UNEXPECTED_EFFECT');
   outcomes.push({...entry,status:'HTTP_NOT_CAPTURED',httpStatus:response.statusCode,protectedStateUnchanged:true});held=true;continue;
  }
  const observation=await finish(response,options.stages(payload.id));
  const {request,stageJournal,selectionCoverage,semantic,plan,execution}=observation.evidence;
  const local=!!(stageJournal.localRouteTrace&&semantic&&plan&&execution);
  if(!local){
   if(observation.financialBeforeHash!==observation.financialAfterHash||!await check.refusalLeftProtectedStateUnchanged())throw Error('UNEXPECTED_EFFECT');
   outcomes.push({...entry,status:'HTTP_CAPTURED_NO_VERIFIED_ROUTE',httpStatus:200,protectedStateUnchanged:true,
    serverOutcome:observation.evidence.visibleResponse.body.result.status==='planless'?'PLANLESS':execution?'EXECUTION_WITHOUT_WHOLE_LOCAL_PROOF':'NO_EXECUTION'});held=true;continue;
  }
  const audit=await check(observation.evidence);
  if(gradePublic10aReadEffects({...observation.evidence.effects,readOnlyAttestation:audit},
   {...observation.evidence,financialBeforeHash:observation.financialBeforeHash,financialAfterHash:observation.financialAfterHash})!=='PASS')
   throw Error('UNEXPECTED_EFFECT');
  const contributors=selectionCoverage?.operationIds;
  if(contributors?.some(id=>!options.inHome(id)||options.inOther(id)))throw Error('DATASET_CHANGED');
  const observed:CandidateDialogueHead=await options.within((db):Promise<CandidateDialogueHead>=>
   guardPublicCandidateSignedHead(db,scope,options.key,observation,prior));
  head=observed.head;
  // A bound previous checkpoint is identity/lineage evidence, not proof that
  // a context-dependent interpretation was correct. No previous money or
  // expected values are sent to the server or exported in the diagnostic.
  const sameBaseEvidence=i===1?inspectPublicCandidateSameBasePercent(options.turns[0]!,text,observation.evidence,true,
   observed.prior==='PREVIOUS_SIGNED_HEAD_BOUND'):null;
  const historyEvidence=i===2?inspectPublicCandidateHistoryDifference(options.turns,observation.evidence,true,
   observed.prior==='PREVIOUS_SIGNED_HEAD_BOUND'):null;
  const zeroBaseEvidence=i===3&&publicCandidateLiteralZeroBase(text)?inspectPublicCandidateLiteralZeroBase(text,observation.evidence,true):null;
  outcomes.push({...entry,status:'SIGNED_LOCAL_ROUTE_NOT_GRADED',httpStatus:200,prior:observed.prior,
   protectedStateUnchanged:true,contextAdjudicated:false,sourceClockMatched:Date.parse(request.clock)===Date.parse(options.clock)&&request.timezone===options.timezone,
   contributorEvidence:contributors?'ACTUAL_AUTHORIZED_ROWS_ONLY':'NOT_CAPTURED',contributorCount:contributors?.length??null,
   ...(publicCandidateLiteralPercent(text)?{literalEvidence:inspectPublicCandidateLiteralPercent(text,observation.evidence,true)}:{}),
   ...(sameBaseEvidence?{sameBaseEvidence}:{}),...(historyEvidence?{historyEvidence}:{}),...(zeroBaseEvidence?{zeroBaseEvidence}:{})});
 }
 return outcomes;
}
