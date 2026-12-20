/** Public regression-opening diagnostic only. This verifier observes a
 * current signed question; it does not mint a pending choice or run a reply. */
import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import type {postgresFixture} from './postgres.ts';
import {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';
import type {loadPublic10ALedgerCases} from './recognition-public-10a-selection.ts';
import type {installPublic10aReadEffectsObserver} from './recognition-public-10a-effects.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {ownedChoiceClockUs,ownedChoiceQuestionReceiptVersion} from '../src/analyzer-recognition-owned-choice.ts';
import {recognitionLedgerOutputChoice} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import type {PublicDiagnosticHttpPath,PublicDiagnosticHttpResponse} from './recognition-public-10a-loopback.ts';
import {randomUUID} from 'node:crypto';

type Entry=ReturnType<typeof loadPublic10ALedgerCases>['cases'][number];
type Capture=Awaited<ReturnType<Awaited<ReturnType<typeof beginLocalRecognitionHttpObservation>>>>;
type Payload=Parameters<typeof beginLocalRecognitionHttpObservation>[2];
type Selector={metric:'expenses'|'income';period:{start:string;end:string}};
const month='январь февраль март апрель май июнь июль август сентябрь октябрь ноябрь декабрь'.split(' ');
const genitive='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
const opening='^покажи(?:те)? (расходы|доходы) ',day='([1-9]|[12][0-9]|3[01])',year='(20[0-9]{2})',tail='(?: года)?[.!?]?$(?![\\s\\S])';
const monthForm=new RegExp(opening+'за ('+month.join('|')+') '+year+tail,'iu');
const rangeForm=new RegExp(opening+'с '+day+'(?: ('+genitive.join('|')+'))? по '+day+' ('+genitive.join('|')+') '+year+tail,'iu');
const date=(yr:number,mon:number,dy:number)=>{
 const text=[String(yr),String(mon).padStart(2,'0'),String(dy).padStart(2,'0')].join('-');
 return Number.isFinite(Date.parse(text))&&new Date(text).toISOString().slice(0,10)===text?text:null;
};
const nextDay=(d:string)=>new Date(Date.parse(d)+86_400_000).toISOString().slice(0,10);
export function independentPublicOwnedOutputChoice(text:string):Selector|null{
 if(typeof text!=='string'||text.length>128)return null;
 const noun=(s:string)=>s.toLowerCase()==='расходы'?'expenses':'income';
 const named=monthForm.exec(text);
 if(named){
  const n=month.indexOf(named[2]!.toLowerCase())+1,y=Number(named[3]);
  const start=date(y,n,1),end=date(n===12?y+1:y,n===12?1:n+1,1);
  return start&&end?{metric:noun(named[1]!),period:{start,end}}:null;
 }
 const r=rangeForm.exec(text);
 if(!r)return null;
 const n=genitive.indexOf(r[5]!.toLowerCase())+1,m=r[3]?genitive.indexOf(r[3].toLowerCase())+1:n,y=Number(r[6]);
 const start=date(y,m,Number(r[2])),through=date(y,n,Number(r[4]));
 if(!start||!through||through<start)return null;
 return {metric:noun(r[1]!),period:{start,end:nextDay(through)}};
}
type Hold='ORIGINAL_SPECIAL_DRIVER_REQUIRED'|'ORIGINAL_FIRST_TURN_NOT_READ_ONLY'|'UNSCOPED_EXPLICIT_DATE_CHOICE_UNPROVED';
export function publicOwnedOutputOpening(entry:Entry):{source:string;selector:Selector}|{hold:Hold}{
 const t=entry.turns[0],x=t?.expected;
 if(entry.blocked==='SPECIAL_EXECUTION_NOT_SUPPORTED'||t?.fixture.execution)return {hold:'ORIGINAL_SPECIAL_DRIVER_REQUIRED'};
 if(entry.blocked||!t||t.turn!==1||!x||t.fixture.corpus!=='public_dev'||t.fixture.dataSet!=='standard_ledger'||
  x.route!=='server'||x.revisionMutation||x.revisionQuery||x.proposalOracle||x.transportFault||x.replayFault)
  return {hold:'ORIGINAL_FIRST_TURN_NOT_READ_ONLY'};
 const selector=independentPublicOwnedOutputChoice(x.text);
 return selector?{source:x.text,selector}:{hold:'UNSCOPED_EXPLICIT_DATE_CHOICE_UNPROVED'};
}
const fail=():never=>{throw Error('PUBLIC_10A_OWNED_OUTPUT_UNATTESTED');};
const notice={kind:'clarification',code:'ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED'};
const answerKeys=['computedAt','generation','mode','notice','registryVersion','revision','text'];
const questionText='Нужна общая сумма или список операций? Ответьте «сумму» или «список операций».';
const duration=900_000_000n;
const micro=(v:unknown):v is string=>typeof v==='string'&&/^[1-9][0-9]{14,18}$/u.test(v);
export function provesOwnedOutputLifetime(issued:unknown,expires:unknown,before:unknown,observed:unknown){
 return micro(issued)&&micro(expires)&&micro(before)&&micro(observed)&&BigInt(expires)-BigInt(issued)===duration&&
  BigInt(before)<=BigInt(issued)&&BigInt(observed)>=BigInt(issued)&&BigInt(observed)<BigInt(expires);
}
export function authenticOwnedOutputQuestion(reply:NextRecognitionPublicationReply){
 const {answer,result}=reply;
 return answer.mode==='clarification'&&answer.text===questionText&&same(answer.notice,notice)&&
  same(Object.keys(answer).sort(),answerKeys)&&result.status==='planless'&&result.planDigest===null&&
  result.understandingCalls===0&&result.historical===false;
}
async function inspectOwnedOutput(db:PoolClient,key:Uint8Array,c:Capture,selector:Selector,before:string){
 const e=c.evidence,{request:r,visibleResponse:{body},stageJournal:j}=e;
 if(!authenticOwnedOutputQuestion(body)||body.result.replayed||c.requestId!==body.id||c.requestId!==r.httpRequestId||
  c.paidCalls||c.financialBeforeHash!==c.financialAfterHash||e.plan||e.semantic||e.execution||e.selectionCoverage||
  j.observedLane!=='local'||j.requestState!=='completed'||j.observedCallReceipts||j.observedReservations||j.localRouteTrace||
  j.verifiedSavedView||j.publication.planDigest!==null||j.publication.sourceDigest!==recognitionDigest(r.text))return fail();
 const scope={ownerId:r.actor,chatId:r.chatId,chatEpoch:r.chatEpoch,generation:r.generation};
 const head=await readCandidateDialogueHead(db,scope);
 if(!head||head.head!==c.requestId||head.mac!==j.publication.mac)return fail();
 const fence=await db.query(`SELECT 1 FROM finance.analyzer_task_request t JOIN finance.analyzer_chat c
  ON (c.user_id,c.id,c.epoch)=(t.user_id,t.chat_id,t.chat_epoch)
  JOIN finance.workspace w ON (w.user_id,w.generation)=(t.user_id,t.generation)
  JOIN identity.security_state s ON s.user_id=t.user_id JOIN finance.assistant_profile p ON p.user_id=t.user_id
  WHERE (t.user_id,t.id,t.chat_id,t.chat_epoch,t.generation)=($1,$2,$3,$4,$5)
  AND t.expected->>'accessRevision'=s.epoch::text AND t.expected->>'erasureRevision'=c.erasure_revision::text
  AND t.expected->>'dataRevision'=w.revision::text AND t.expected->>'timezone'=p.timezone AND t.expected->>'globalRevision'=$6
  FOR SHARE OF t,c,w,s,p`,[r.actor,c.requestId,r.chatId,r.chatEpoch,r.generation,String(r.globalRevision)]);
 if(fence.rowCount!==1)return fail();
 const reader=recognitionPublicationReader(scope,key,undefined,undefined,undefined,false,false,false,undefined,undefined,false,undefined,true);
 const child=await reader.readPublicationHead(db,head);
 if(!child||!await reader.ownedChoiceDisclosureCurrent(db,child)||child.callState||child.hasDependencies||
  child.expected.ownedChoiceVersion!==recognitionLedgerOutputChoice||child.expected.checkpointHead!==null||child.expected.checkpointMac!==null||
  child.expected.globalRevision!==r.globalRevision||child.expected.ownedChoiceTargetDigest!==undefined||
  child.expected.ownedChoiceStandalone!==undefined||child.recordedSourceDigest!==j.publication.sourceDigest||
  child.recordedBasisDigest!==j.publication.basisDigest||!same(child.stored.reply,body)||
  child.stored.staged.planDigest!==null||child.stored.staged.execution!==null||
  !same(child.stored.staged.outcomes,[{id:'request',status:'clarify',nodes:[]}]))return fail();
 await reader.guardGlobal(db,child.expected,child.inputGlobal);
 const parent=reader.ownedChoiceParent(child);
 if(!parent||parent.question.version!==ownedChoiceQuestionReceiptVersion||parent.draft.version!==recognitionLedgerOutputChoice||
  !same(parent.checkpoint,head)||parent.text!==r.text||!same(parent.draft.selector,selector)||
  !same(parent.draft.frame,{requestId:c.requestId,sourceDigest:j.publication.sourceDigest,basisDigest:j.publication.basisDigest})||
  !provesOwnedOutputLifetime(parent.question.issuedAtUs,parent.question.expiresAtUs,before,await ownedChoiceClockUs(db)))return fail();
 return head;
}

type Options=Readonly<{entries:readonly Entry[];pg:Awaited<ReturnType<typeof postgresFixture>>;
 actor:string;generation:string;globalRevision:number;key:Uint8Array;cookie:string;
 post:(path:PublicDiagnosticHttpPath,payload:Record<string,unknown>,cookie?:string)=>Promise<PublicDiagnosticHttpResponse>;
 within:<T>(fn:(db:PoolClient)=>Promise<T>)=>Promise<T>;stages:Map<string,readonly RecognitionHttpStageObservation[]>;
 readEffects:Awaited<ReturnType<typeof installPublic10aReadEffectsObserver>>;
 sealCurrent:()=>Promise<boolean>;attempts:()=>number;}>;
export async function observePublicOwnedOutputChoices(o:Options){
 const outcomes=[];
 for(const entry of o.entries){
  const base={caseId:entry.caseId,turn:1,heldFollowUpTurns:entry.turns.length-1,originalAssertionsCredited:0};
  const admitted=publicOwnedOutputOpening(entry);
  if('hold'in admitted){outcomes.push({...base,status:'NOT_SUBMITTED',reason:admitted.hold});continue;}
  const chat=await o.post('/finance/analyzer-chat',{id:randomUUID(),create:true},o.cookie);
  if(chat.statusCode!==200)return fail();
  const c=chat.json() as {id:string;chatEpoch:string};
  const scope={ownerId:o.actor,chatId:c.id,chatEpoch:c.chatEpoch,generation:o.generation};
  const payload:Payload={id:randomUUID(),chatId:c.id,chatEpoch:c.chatEpoch,generation:o.generation,globalRevision:o.globalRevision,text:admitted.source};
  if(await o.within(db=>readCandidateDialogueHead(db,scope))!==null)return fail();
  const effects=await o.readEffects.begin(o.actor,payload);
  const observe=await beginLocalRecognitionHttpObservation(o.pg.owner,o.actor,payload);
  const before=await o.within(ownedChoiceClockUs);
  const response=await o.post('/finance/analyzer-task',payload,o.cookie);
  if(o.attempts()||!await effects.refusalLeftProtectedStateUnchanged()||!await o.sealCurrent())return fail();
  if(response.statusCode!==200){
   outcomes.push({...base,status:'HTTP_NOT_CAPTURED',httpStatus:response.statusCode,protectedStateUnchanged:true});continue;
  }
  const captured=await observe(response,o.stages.get(payload.id));o.stages.delete(payload.id);
  const first=captured.evidence.visibleResponse.body;
  if(!authenticOwnedOutputQuestion(first)){
   outcomes.push({...base,status:'SIGNED_CHOICE_NOT_PROVED',
    reason:first.result.planDigest===null?'PLANLESS_WITHOUT_OWNED_OUTPUT_NOTICE':'DIFFERENT_EXECUTION_SHAPE',
    httpStatus:200,protectedStateUnchanged:true});continue;
  }
  const head=await o.within(db=>inspectOwnedOutput(db,o.key,captured,admitted.selector,before));
  const journal=async()=>(await o.pg.owner.query(`SELECT count(*)::int AS messages,
   bool_and(id=$3 AND action_id IS NULL AND context IS NULL) AS read_only,
   (SELECT count(*)::int FROM finance.analyzer_task_request t WHERE (t.user_id,t.chat_id)=($1,$2)) AS requests,
   (SELECT count(*)::int FROM finance.assistant_run r JOIN finance.analyzer_task_request t ON
     (r.user_id,r.request_id)=(t.user_id,t.id) WHERE (t.user_id,t.chat_id)=($1,$2)) AS runs
   FROM finance.analyzer_message WHERE (user_id,chat_id)=($1,$2)`,[o.actor,c.id,payload.id])).rows[0];
  const initialJournal=await journal();
  if(!same(initialJournal,{messages:1,read_only:true,requests:1,runs:1}))return fail();
  const retryGuard=await o.readEffects.begin(o.actor,payload),repeat=await o.post('/finance/analyzer-task',payload,o.cookie);
  if(repeat.statusCode!==200||!await retryGuard.refusalLeftProtectedStateUnchanged())return fail();
  const replay=repeat.json() as NextRecognitionPublicationReply;
  if(!authenticOwnedOutputQuestion(replay)||!replay.result.replayed||replay.id!==payload.id||!same(replay.answer,first.answer)||o.stages.has(payload.id))
   return fail();
  const deniedGuard=await o.readEffects.begin(o.actor,payload),denied=await o.post('/finance/analyzer-task',payload);
  if(denied.statusCode!==401||!same(denied.json(),{code:'AUTH_REQUIRED'})||!await deniedGuard.refusalLeftProtectedStateUnchanged()||
     o.stages.has(payload.id)||o.attempts()||!await o.sealCurrent()||!same(await journal(),initialJournal)||
     !same(await o.within(db=>inspectOwnedOutput(db,o.key,captured,admitted.selector,before)),head))return fail();
  outcomes.push({...base,status:'SIGNED_CLARIFICATION_ONLY',httpStatus:200,protectedStateUnchanged:true,
   ownReplay:true,anonymousReplayDenied:true,currentHeadVerified:true,liveFifteenMinuteLifetime:true});
 }
 return {status:'OWNED_OUTPUT_OPENING_DIAGNOSTIC_NOT_ACCEPTED',scope:'FIRST_TURN_ONLY',transport:'LOOPBACK_HTTP_TCP',
  formal10A:'NOT_RUN',formalT8:'NOT_RUN',closed10B:'NOT_ACCESSED_SEPARATE_OPERATOR_ONLY',admission:'BLOCKED',paidCalls:0,providerCalls:0,
  localPlanTurns:0,legacyAssertionsCredited:0,signedClarificationTurns:outcomes.filter(x=>x.status==='SIGNED_CLARIFICATION_ONLY').length,
  heldFollowUpTurns:outcomes.reduce((sum,x)=>sum+x.heldFollowUpTurns,0),outcomes} as const;
}
