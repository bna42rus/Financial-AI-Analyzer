/** Observe an exact, public grouped-period opening, never certify an oracle.
 * No generated requests, follow-ups, provider calls or product changes. */
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {acceptanceValueAt,evaluateChecks} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {guardPublicCandidateSignedHead,readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';
import {independentPublicOwnedOutputChoice} from './recognition-public-10a-owned-output.ts';
import {public10aCapturedBlocker} from './recognition-public-10a-blockers.ts';
import type {loadPublic10ALedgerCases} from './recognition-public-10a-selection.ts';
import type {installPublic10aReadEffectsObserver} from './recognition-public-10a-effects.ts';
import type {postgresFixture} from './postgres.ts';
import type {PublicDiagnosticHttpPath,PublicDiagnosticHttpResponse} from './recognition-public-10a-loopback.ts';
import type {RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';

type Case=ReturnType<typeof loadPublic10ALedgerCases>['cases'][number];
export const public10aWithheldSourceFindings=Object.freeze(['SIGNED_WINDOW_NOT_CERTIFIED','SIGNED_SCOPE_SOURCE_UNPROVED',
 'SIGNED_LINEAGE_UNPROVED','SIGNED_DEPENDENCY_UNAVAILABLE'] as const);
export function independentPublicGroupedOpening(text:string){
 const whole=/^(покажи(?:те)? (?:расходы|доходы) за [а-яё]+ 20[0-9]{2}(?: года)?) по категориям[.!?]?$(?![\s\S])/iu.exec(text);
 return whole?independentPublicOwnedOutputChoice(whole[1]!):null;
}
type Check=Parameters<typeof evaluateChecks>[1][number];
export function public10aFailedPathEvidence(reply:unknown,checks:readonly Check[]){
 return evaluateChecks(reply,checks,{orderedPointValues:true}).map(f=>({...f,
  observation:acceptanceValueAt(reply,f.path)===undefined?'PATH_ABSENT' as const:'PATH_PRESENT_PREDICATE_DIFFERS' as const}));
}
type Options=Readonly<{entries:readonly Case[];pg:Awaited<ReturnType<typeof postgresFixture>>;
 actor:string;generation:string;globalRevision:number;key:Uint8Array;cookie:string;
 post:(path:PublicDiagnosticHttpPath,payload:Record<string,unknown>,cookie?:string)=>Promise<PublicDiagnosticHttpResponse>;
 within:<T>(fn:(db:PoolClient)=>Promise<T>)=>Promise<T>;stages:Map<string,readonly RecognitionHttpStageObservation[]>;
 readEffects:Awaited<ReturnType<typeof installPublic10aReadEffectsObserver>>;
 sealCurrent:()=>Promise<boolean>;attempts:()=>number;}>;
const fail=():never=>{throw Error('PUBLIC_10A_GAP_RESULT_UNATTESTED');};
export async function observePublic10aGapResults(o:Options){
 const outcomes=[];
 for(const entry of o.entries){
  const first=entry.turns[0]!,t=first.expected;
  const base={caseId:entry.caseId,turn:1,heldFollowUpTurns:entry.turns.length-1,fixtureSha256:first.fixture.sha256,legacyExpectedStatus:t.status};
  const source=independentPublicGroupedOpening(t.text);
  if(entry.blocked||first.fixture.execution||!source||t.route!=='server'||
    !t.checks.some(c=>c.path==='answer.proposal'&&c.op==='absent')){
   outcomes.push({...base,kind:'NOT_SUBMITTED',reason:entry.blocked==='SPECIAL_EXECUTION_NOT_SUPPORTED'?'DIFFERENT_ORIGINAL_DRIVER':'GROUPED_MONTH_SOURCE_NOT_ADMITTED'});continue;
  }
  const chat=await o.post('/finance/analyzer-chat',{id:randomUUID(),create:true},o.cookie);
  if(chat.statusCode!==200)return fail();
  const c=chat.json() as {id:string;chatEpoch:string};
  const scope={ownerId:o.actor,chatId:c.id,chatEpoch:c.chatEpoch,generation:o.generation};
  const input={id:randomUUID(),chatId:c.id,chatEpoch:c.chatEpoch,generation:o.generation,globalRevision:o.globalRevision,text:t.text};
  if(await o.within(db=>readCandidateDialogueHead(db,scope))!==null)return fail();
  const guard=await o.readEffects.begin(o.actor,input),finish=await beginLocalRecognitionHttpObservation(o.pg.owner,o.actor,input);
  const response=await o.post('/finance/analyzer-task',input,o.cookie);
  if(o.attempts()||!await guard.refusalLeftProtectedStateUnchanged()||!await o.sealCurrent())return fail();
  if(response.statusCode!==200){
   outcomes.push({...base,kind:'HTTP_RESULT_NOT_CAPTURED',httpStatus:response.statusCode});continue;
  }
  const captured=await finish(response,o.stages.get(input.id));o.stages.delete(input.id);
  if(captured.financialBeforeHash!==captured.financialAfterHash)return fail();
  const e=captured.evidence,{execution,stageJournal:{localRouteTrace},visibleResponse:{body}}=e;
  if(!localRouteTrace||!e.plan||!e.semantic||!execution){
   outcomes.push({...base,kind:'NO_PROVED_ROUTE',httpStatus:200});continue;
  }
  const witness=await o.within(db=>guardPublicCandidateSignedHead(db,scope,o.key,captured,null));
  if(witness.prior!=='FIRST_TURN')return fail();
  const findings=public10aCapturedBlocker(e)?.findings.filter(x=>(public10aWithheldSourceFindings as readonly string[]).includes(x))??[];
  if(execution.status==='unavailable'&&body.result.status==='unavailable'&&findings.length){
   outcomes.push({...base,kind:'SIGNED_WITHHELD_SOURCE',httpStatus:200,findings});continue;
  }
  const {answer}=body,roots=execution.outputs;
  // Only a reached, signed, current result. Local compilation or a partial
  // composition with an unavailable root cannot qualify as a result witness.
  if((execution.status!=='ok'&&execution.status!=='partial')||body.result.status!==execution.status||answer.mode!=='deterministic'||
   roots.length!==1||roots[0]?.outputs.length!==1||roots[0].status!==execution.status||roots[0].outputs[0]!.fact.quality==='unavailable'||
   !answer.categoryGroups||answer.query?.metric!==source.metric||answer.query.grouping!=='category'||
   answer.query.filter.from!==source.period.start||answer.query.filter.through!==new Date(Date.parse(source.period.end)-86_400_000).toISOString().slice(0,10)){
   outcomes.push({...base,kind:'SIGNED_EXECUTION_NOT_QUALIFIED_AS_RESULT',httpStatus:200});continue;
  }
  outcomes.push({...base,kind:'SIGNED_REACHED_RESULT',httpStatus:200,nativeStatus:execution.status,
   failedPaths:public10aFailedPathEvidence(body,t.checks)});
 }
 return {...public10aGapReportScope,outcomes};
}
export const public10aGapReportScope=Object.freeze({
 version:'cashneuro-public-10a-signed-result-gap/1',analysisOnly:'NOT_ACCEPTANCE_EVIDENCE',
 dataset:'standard_ledger',scope:'GROUPED_MONTH_OPENING_ONLY',transport:'LOOPBACK_HTTP_TCP',
 formal10A:'NOT_RUN',formalT8:'NOT_RUN',closed10B:'NOT_ACCESSED_SEPARATE_OPERATOR_ONLY',admission:'BLOCKED',
 protectedStateUnchanged:true,providerCalls:0,paidCalls:0,legacyAssertionsCredited:0,
} as const);
