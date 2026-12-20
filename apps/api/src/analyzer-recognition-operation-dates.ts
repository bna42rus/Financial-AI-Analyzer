import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import {calculatorRublesMinor} from '../../../packages/analyzer/src/calculators.ts';
import {localLedgerEvidenceIntent} from '../../../packages/analyzer/src/next/ledger-evidence.ts';
import {RecognitionWorkLimit,recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {NextRecognitionPublicationContext,NextRecognitionStaged} from './analyzer-next-store.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {exactLedgerSubjectPorts} from './analyzer-recognition-exact-ledger-subject.ts';
import {pinnedLedgerSubjectBasis} from './analyzer-recognition-ledger-subject-fixture.ts';
import {operationDatesId,readOperationDatesObservation,verifiedOperationDatesDay} from './analyzer-recognition-operation-dates-read.ts';
import type {OperationDatesScope} from './analyzer-recognition-operation-dates-read.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';

export const operationDatesNodeId='ledger-operation-dates';
export const operationDatesLocator='ledger_subject.operation_dates/1';
const signature={action:'read',subject:'report',operation:'operation_dates'} as const;
const owner='ledger_source:operation_dates',unconfirmed='ledger_operation_dates_unconfirmed';
const dateRole='analysis.source.dateQuote',amountRole='analysis.source.amountQuote';
const money=/^([0-9][0-9 ]{0,31}(?:[.,][0-9]{1,2})?)\s*(?:₽|рубл(?:ей|я|ь))$(?![\s\S])/iu;
const digest=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(v);
const obj=(v:JsonValue|undefined):v is JsonObject=>!!v&&typeof v==='object'&&!Array.isArray(v);
const nodeFor=(day:string,amount:string):VerifiedRecognitionNode=>({id:operationDatesNodeId,...signature,visible:true,proof:'true',
 parameters:{[dateRole]:day,[amountRole]:amount},requestedOutputs:[recognitionResultKey]});
function rubles(value:unknown){
 if(typeof value!=='string')return null;
 const raw=money.exec(value)?.[1]?.trimEnd();if(!raw)return null;
 try{const parsed=calculatorRublesMinor(raw);return BigInt(parsed)>0n&&BigInt(parsed)<=9223372036854775808n?parsed:null;}catch{return null;}
}
export type OperationDatesGrant=Readonly<{source:RecognitionExtractionSource;scope:OperationDatesScope;node:VerifiedRecognitionNode;
 proof:Readonly<{kind:'dates'}>}>;
const grants=new WeakSet<OperationDatesGrant>();
const current=(source:RecognitionExtractionSource,basis:JsonObject)=>pinnedLedgerSubjectBasis(basis)&&isIssuedRecognitionExtractionSource(source)&&
 source.frame.basisDigest===recognitionDigest(basis);

/** Bind the closed existing intent and its exact original roles. No bank or
 * merchant filter was mentioned, no year/currency is guessed, and parsed
 * scalars alone are not authorization for the registered read. */
export function bindRecognitionOperationDates(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):OperationDatesGrant|null{
 if(!current(source,basis)||typeof basis.asOf!=='string'||typeof basis.timezone!=='string')return null;
 try{
  const {text,syntax,lexical,incomplete}=source.evidence;
  budget.tick(text.length+lexical.length+1);
  if(text.length>512||syntax.length||incomplete.length||/[\p{Cc}\p{Cf}]/u.test(text))return null;
  const intent=localLedgerEvidenceIntent(text),subject=intent?.action==='explain'?intent.parameters.subject:null;
  if(subject?.kind!=='operation_dates'||!verifiedOperationDatesDay(subject.dateQuote))return null;
  const {dateQuote,amountQuote}=subject,booked=rubles(amountQuote);
  const dayStart=text.indexOf(dateQuote),amountStart=text.lastIndexOf(amountQuote);
  if(!booked||dayStart<0||amountStart<dayStart+dateQuote.length||text.indexOf(dateQuote,dayStart+dateQuote.length)>=0||
    !lexical.some(x=>x.kind==='unit'&&x.key==='RUB'&&!x.quoted&&x.start>=amountStart&&x.end===amountStart+amountQuote.length))return null;
  const today=profileCalendar(new Date(basis.asOf),basis.timezone).currentDate;
  if(!verifiedOperationDatesDay(today)||dateQuote>today)return null;
  const node=nodeFor(dateQuote,amountQuote),{proof:_proof,visible:_visible,requestedOutputs:_outputs,...task}=node;
  if(!same(decodeRecognitionSemantic(JSON.stringify({tasks:[task]})).tasks,[task]))return null;
  const grant=freezeRecognitionValue({source,scope:{day:dateQuote,minor:booked,today},node,proof:{kind:'dates'}} as const);
  grants.add(grant);return grant;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof RangeError)return null;throw error;}
}
export function operationDatesGrantCurrent(g:OperationDatesGrant,basis:JsonObject){return grants.has(g)&&current(g.source,basis);}

function stageFact(stage:NextRecognitionStaged,expected?:OperationDatesGrant){
 const o=stage.outcomes.length===1?stage.outcomes[0]:undefined,n=o?.nodes?.length===1?o.nodes[0]:undefined,e=stage.execution;
 const root=e?.outputs.length===1?e.outputs[0]:undefined,out=root?.outputs.length===1?root.outputs[0]:undefined;
 if(!o||!n||!e||!root||!out||!digest(stage.planDigest)||n.id!==operationDatesNodeId||o.id!==n.id||o.status!=='semantic_ready'||
   !same(Object.keys(o).sort(),['id','nodes','status'])||root.id!==n.id||out.key!==recognitionResultKey||e.status!==root.status||
   !same(e.nodeStates,[[n.id,root.status]])||e.metrics.invocations!==1||e.metrics.materializations!==0||expected&&!same(expected.node,n))return null;
 const day=n.parameters?.[dateRole],amount=n.parameters?.[amountRole];
 if(!verifiedOperationDatesDay(day)||typeof amount!=='string'||!rubles(amount)||!same(n,nodeFor(day,amount)))return null;
 const f=out.fact;
 if(e.status==='unavailable'&&same(f,{quality:'unavailable',reason:unconfirmed}))return {kind:'unconfirmed' as const};
 if(e.status!=='ok'||f.quality!=='exact'||f.type!=='display_result'||f.role!=='display'||f.referenceEligible||
   !('basisDigest' in f)||!('output' in f)||f.output!==recognitionResultKey||!('producer' in f)||f.producer!==n.id||!obj(f.value))return null;
 const {operationDay,postedDay,correctedOperation,correctedPosted}=f.value;
 const value={operationDay,postedDay,correctedOperation,correctedPosted};
 if(operationDay!==day||postedDay!==null&&!verifiedOperationDatesDay(postedDay)||
   expected&&postedDay!==null&&postedDay>expected.scope.today||typeof correctedOperation!=='boolean'||typeof correctedPosted!=='boolean'||!same(f.value,value))return null;
 const pr=f.provenance;
 if(!digest(pr.sourceFactDigest)||!digest(pr.dependencyDigest)||!digest(pr.fileDigest)||!digest(f.basisDigest)||
    !same(pr,{locator:operationDatesLocator,owner,source:'current_owned_operation_dates',planDigest:stage.planDigest,
      basisDigest:f.basisDigest,registryHash:recognitionWire.registryHash,stepId:n.id,sourceFactDigest:pr.sourceFactDigest,
      dependencyDigest:pr.dependencyDigest,fileDigest:pr.fileDigest}))return null;
 return {kind:'proved' as const,value,basisDigest:f.basisDigest,sourceFactDigest:pr.sourceFactDigest,
   dependencyDigest:pr.dependencyDigest,fileDigest:pr.fileDigest};
}
const reportRule='В отчёте по умолчанию отбор идёт по дате операции. Дата проводки используется при явном выборе этого признака.';
export function recognitionOperationDatesAnswer(stage:NextRecognitionStaged,expected?:OperationDatesGrant):Answer|null{
 const fact=stageFact(stage,expected);if(!fact)return null;
 if(fact.kind==='unconfirmed')return {registryVersion,mode:'unavailable',text:`${reportRule} По дате и сумме не удалось однозначно найти покупку.`};
 const {operationDay,postedDay,correctedOperation,correctedPosted}=fact.value;
 const posted=postedDay===null?'Дата проводки не сохранена.':`Дата проводки — ${postedDay}.`;
 const corrected=correctedOperation||correctedPosted?' Даты учитывают сохранённые исправления.':'';
 return {registryVersion,mode:'deterministic',text:`Дата операции — ${operationDay}. ${posted}${corrected} ${reportRule}`};
}
export function verifiesOperationDatesDependencies(stage:NextRecognitionStaged,transactions:readonly string[],files:readonly string[],basis:JsonObject){
 const fact=stageFact(stage);if(!fact||!pinnedLedgerSubjectBasis(basis))return false;
 if(fact.kind==='unconfirmed')return !transactions.length&&!files.length;
 return transactions.length===1&&operationDatesId.test(transactions[0]!)&&files.length<=100&&files.every(id=>operationDatesId.test(id))&&
  same(files,[...new Set(files)].sort())&&fact.basisDigest===recognitionDigest(basis)&&fact.dependencyDigest===recognitionDigest(transactions)&&fact.fileDigest===recognitionDigest(files);
}
export async function activeRecognitionOperationDates(db:PoolClient,ownerId:string,g:OperationDatesGrant,basis:JsonObject,stage:NextRecognitionStaged){
 const fact=stageFact(stage,g);
 if(!fact||!operationDatesGrantCurrent(g,basis))return false;
 const live=await readOperationDatesObservation(db,ownerId,g.scope,basis,recognitionWorkBudget(performance.now()+5000,()=>performance.now()));
 if(!operationDatesGrantCurrent(g,basis))return false;
 if(fact.kind==='unconfirmed')return live===null;
 return !!live&&fact.sourceFactDigest===live.sourceFactDigest&&same(fact.value,live.value)&&
  fact.dependencyDigest===recognitionDigest(live.transactions)&&fact.fileDigest===recognitionDigest(live.statements);
}
export function operationDatesExecutionPorts(context:NextRecognitionPublicationContext,g:OperationDatesGrant){
 return exactLedgerSubjectPorts(context,g.source,g.node,{owner,locator:operationDatesLocator,sourceLabel:'current_owned_operation_dates',unconfirmed,
  current:()=>operationDatesGrantCurrent(g,context.basis),read:(db,userId,budget)=>readOperationDatesObservation(db,userId,g.scope,context.basis,budget)});
}
