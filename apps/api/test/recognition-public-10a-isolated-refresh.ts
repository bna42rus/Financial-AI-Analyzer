/** Read-only observation of one original isolated-revision case. It cannot
 * authorize the frozen mutation when the original opening yields no local Plan. */
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import type {loadRecognitionRegression} from '../../../scripts/analyzer-recognition-regression.ts';
import type {AcceptanceWorkspace} from '../src/analyzer-acceptance-seal.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import type {RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';
import type {installPublic10aReadEffectsObserver} from './recognition-public-10a-effects.ts';
import type {postgresFixture} from './postgres.ts';

export const isolatedRefreshOriginal='standard-ledger-isolated-read-refresh/revision-preserve-bank';
const fixturePin='66ba8c95f7f5ddc1108eff3469501386a2b542f006bfbe92005addcced632d33';
const selection=[1,2,8],failure=(code:string):never=>{throw Error('PUBLIC_10A_ISOLATED_REFRESH_'+code);};
function need(v:unknown,code:string):asserts v{if(!v)failure(code);}
type Turn=ReturnType<typeof loadRecognitionRegression>[number];
type Pg=Awaited<ReturnType<typeof postgresFixture>>;
type Response=Parameters<Awaited<ReturnType<typeof beginLocalRecognitionHttpObservation>>>[0];
type Observer=Awaited<ReturnType<typeof installPublic10aReadEffectsObserver>>;
const admission=new WeakSet<object>();
export function admitPublic10aIsolatedRefresh(rows:readonly Turn[],held:string|null,dataset:string){
 // Pin the original scenario and the mutation to be held; this does not
 // authorize a change from the fixture, arguments or legacy oracle.
 need(held==='SPECIAL_EXECUTION_NOT_SUPPORTED'&&dataset==='standard_ledger'&&rows.length===2,'LANE_NOT_ADMITTED');
 const [base,refresh]=rows;
 need(base&&refresh&&base.scenario===refresh.scenario&&base.fixture===refresh.fixture&&base.fixture.corpus==='public_dev'&&
  base.fixture.execution==='isolated_revision'&&base.fixture.sha256===fixturePin&&base.fixture.dataSet===dataset&&
  base.scenario.id==='revision-preserve-bank'&&base.scenario.turns.length===2&&same(base.scenario.links,['N48'])&&
  rows.every((t,i)=>t.caseId===isolatedRefreshOriginal&&t.turn===i+1&&t.expected===t.scenario.turns[i]&&t.expected.route==='server'&&
   t.expected.status==='completed'&&same(t.expected.selection,selection)&&
   Object.keys(t.expected).every(k=>['text','route','status','checks','selection','revisionMutation'].includes(k)))&&
  base.expected.revisionMutation===undefined&&same(refresh.expected.revisionMutation,{kind:'amount',label:2,minor:'-70000'})&&
  base.expected.checks.length===6&&refresh.expected.checks.length===11,'ORIGINAL_CASE_OR_MUTATION_CHANGED');
 const permit=Object.freeze({base,refresh});admission.add(permit);return permit;
}
type Permit=ReturnType<typeof admitPublic10aIsolatedRefresh>;
type Payload=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
const noControls=(v:NextRecognitionPublicationReply['answer'])=>!['result','widget','proposal','report','calculation'].some(k=>Object.hasOwn(v,k));

export async function observePublic10aIsolatedRefresh(x:Readonly<{
 permit:Permit;pg:Pg;actor:string;workspace:Extract<AcceptanceWorkspace,{dataSet:'standard_ledger'}>;globalRevision:number;key:Uint8Array;
 within:<T>(fn:(db:PoolClient)=>Promise<T>)=>Promise<T>;call:(path:string,body:Record<string,unknown>)=>Promise<Response>;
 inspectOriginal:()=>Promise<AcceptanceWorkspace|null>;stages:Map<string,readonly RecognitionHttpStageObservation[]>;readEffects:Observer;
}>){
 const {permit,pg,actor,workspace,globalRevision,key,within,call,stages,readEffects}=x;
 need(admission.delete(permit)&&/^public-10a-[a-f0-9-]{36}$/u.test(actor)&&workspace.labels.length===20&&
  new Set(workspace.labels).size===20&&same(await x.inspectOriginal(),workspace),'SOURCE_SEAL_NOT_CURRENT');
 const createChat=async()=>{
  const rr=await call('/finance/analyzer-chat',{id:randomUUID(),create:true});
  const chat=rr.json() as {id:string;chatEpoch:string};
  need(rr.statusCode===200&&typeof chat?.id==='string'&&typeof chat.chatEpoch==='string','CHAT_UNAVAILABLE');
  return chat;
 };
 async function send(chat:Awaited<ReturnType<typeof createChat>>,text:string){
  const b:Payload={id:randomUUID(),chatId:chat.id,chatEpoch:chat.chatEpoch,generation:workspace.generation,globalRevision,text};
  const noEffects=await readEffects.begin(actor,b),before=await beginLocalRecognitionHttpObservation(pg.owner,actor,b);
  const rr=await call('/finance/analyzer-task',b);need(rr.statusCode===200,'READ_HTTP_REFUSED');
  const receipt=await before(rr,stages.get(b.id));stages.delete(b.id);
  const e=receipt.evidence,v=e.visibleResponse.body;
  need(receipt.financialBeforeHash===receipt.financialAfterHash&&e.stageJournal.observedCallReceipts===0&&
   e.stageJournal.observedReservations===0&&v.result.understandingCalls===0&&e.request.timezone==='Europe/Moscow'&&
   Number.isFinite(Date.parse(e.request.clock)),'READ_FINANCE_CHANGED_OR_CONTEXT_MISSING');
  await within(async db=>{
   const scope={ownerId:actor,chatId:chat.id,chatEpoch:chat.chatEpoch,generation:workspace.generation};
   const head=await readCandidateDialogueHead(db,scope);need(head&&head.head===b.id,'SIGNED_HEAD_NOT_CURRENT');
   const reader=recognitionPublicationReader(scope,key),p=await reader.readPublicationHead(db,head);
   need(p&&!p.callState&&p.recordedSourceDigest===recognitionDigest(text)&&p.expected.globalRevision===globalRevision&&
    p.expected.checkpointHead==null&&p.expected.checkpointMac==null&&same(p.stored.reply,v),'SIGNED_SOURCE_MISMATCH');
   await reader.guardGlobal(db,p.expected,p.inputGlobal);
  });
  return {e,v,noEffects};
 }
 const originalChat=await createChat();
 const {e,v,noEffects}=await send(originalChat,permit.base.expected.text);
 // Don't accept this as refusal unless the signed read had no execution,
 // monetary result, materialized selection or protected-domain writes.
 need(!e.semantic&&!e.plan&&!e.execution&&!e.selectionCoverage&&!e.stageJournal.localRouteTrace&&v.result.planDigest===null&&
  v.answer.query===undefined&&v.answer.analysis===undefined&&noControls(v.answer)&&await noEffects.refusalLeftProtectedStateUnchanged(),
  'ORIGINAL_HOLD_NOT_ATTESTED');
 // One read-only control, not a replacement original and never a mutation.
 // It distinguishes the ambiguous output form from a missing bank/data set.
 const controlChat=await createChat();need(controlChat.id!==originalChat.id,'CONTROL_CHAT_NOT_ISOLATED');
 const control=await send(controlChat,'Покажи сумму расходов по Т-Банку за октябрь 2026');
 const a=await control.noEffects(control.e);
 need(a&&same(a.before,a.after)&&a.journal.messages===1&&Object.entries(a.journal).every(([k,n])=>k==='messages'||n===0)&&
  control.e.stageJournal.localRouteTrace?.path==='local'&&control.v.result.status==='partial'&&
  control.v.result.asOfRevision===workspace.revision&&control.v.answer.query?.metric==='expenses'&&
  same(control.v.answer.query.filter,{from:'2026-10-01',through:'2026-10-31',bankId:'tbank'})&&
  control.v.answer.analysis?.value==='350000'&&noControls(control.v.answer)&&
  same(await x.inspectOriginal(),workspace),'CONTROL_SIGNED_BANK_SCOPE_NOT_PROVED');
 const observedSelection=control.e.selectionCoverage?.operationIds.map(id=>workspace.labels.indexOf(id)+1).sort((a,b)=>a-b);
 need(!observedSelection||same(observedSelection,selection),'CONTROL_SELECTION_MISMATCH');
 return {version:'cashneuro-public-10a-isolated-refresh/1',caseId:isolatedRefreshOriginal,fixtureSha256:fixturePin,
  dataset:'standard_ledger',lane:'DIAGNOSTIC_ONLY_ORIGINAL_SPECIAL_REMAINS_HELD',admission:'BLOCKED',formal10A:'NOT_RUN',formalT8:'NOT_RUN',
  independent10B:'NOT_ACCESSED',paidCalls:0,providerCalls:0,baselineSealVerified:true,originalSealStillCurrent:true,
  mutation:'NOT_ATTEMPTED',realStatementCompleteness:'NOT_ATTESTED',
  originalDiagnostic:'FIRST_TURN_NO_VERIFIED_LOCAL_ROUTE_SECOND_NOT_RUN',
  originalTurns:[
   {turn:1,transport:'AUTHENTIC_LOCAL_HTTP',status:'NO_VERIFIED_LOCAL_ROUTE',originalAssertionsNotEvaluated:6,
    signedPublicationObserved:true,protectedReadEffects:'NO_DURABLE_WRITE_OBSERVED'},
   {turn:2,status:'NOT_RUN_PRIOR_ORIGINAL_TURN_UNAVAILABLE',originalAssertionsNotEvaluated:11},
  ],
  independentPositiveControl:{origin:'AUTHORED_EXPLICIT_SUM_SEPARATE_CHAT',transport:'AUTHENTIC_LOCAL_HTTP',
   signedNativeStatus:'partial',bankScopeAndAmountVerified:true,protectedReadEffects:'NO_DURABLE_WRITE_OBSERVED',
   selection:observedSelection?'MATCHED':'NOT_EVALUATED_NO_C09_SELECTION_RECEIPT',originalAssertionsCredited:0},
 };
}
