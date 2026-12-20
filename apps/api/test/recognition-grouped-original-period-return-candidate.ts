/** Nonactive first-edit return proposal. The existing grouped C06 writer
 * deliberately cannot issue a head after an edit; no application import. */
import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {NextRecognitionStoreContext} from '../src/analyzer-next-store.ts';
import {recognitionExecutionKey,recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {executeRecognitionPlan} from '../src/analyzer-recognition-execute.ts';
import {isIssuedRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {isRecognitionGroupedPeriodEdit} from '../src/analyzer-recognition-grouped-period-edit.ts';
import {recognitionLedgerCategoryMetadata} from '../src/analyzer-recognition-ledger-category.ts';
import {recognitionLedgerExecutionPorts} from '../src/analyzer-recognition-ledger-execution.ts';
import {ledgerRefreshParentPin} from '../src/analyzer-recognition-ledger-refresh.ts';
import {ledgerMerchantRegroupKeepsBasis} from '../src/analyzer-recognition-ledger-regroup.ts';
import {recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from '../src/analyzer-recognition-plan.ts';
import {isAuthenticatedRecognitionPublication,recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {readRecognitionLedgerRows,recognitionHasUnfilteredLedgerScope,pgRevision} from '../src/analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import {HttpError} from '../src/types.ts';
import type {AssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';

export const draftGroupedReturnVersion='cashneuro-proposal-grouped-original-period/1' as const;
const root='draft-grouped-original-period',signature={action:'compute',subject:'report',operation:'sum'} as const;
const key=recognitionExecutionKey(signature);
const space=String.raw`[ \t\u00a0\u202f]+`;
const returns=new RegExp('^'+space.replace('+','*')+'(?:а'+space+')?(?:теперь'+space+')?'+
 '(?:(?<go>вернись|вернитесь|возвращайся|возвращайтесь|верни'+space+'меня)'+space+'к'+space+
 '(?<origin>(?:исходному|первоначальному)'+space+'периоду(?:'+space+'отч[её]та)?)|'+
 '(?<recompute>пересчитай|пересчитайте|рассчитай'+space+'заново)'+space+'за'+space+
 '(?<target>(?:исходный|первоначальный)'+space+'период(?:'+space+'отч[её]та)?))[.!?]?'+space.replace('+','*')+'$','diu');

/** A whole explicit period role, not an old report name, public ID or
 * bare 'previous'. A source/basis check alone never authorizes a read. */
export function bindDraftGroupedReturnSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
  !ledgerRefreshParentPin(basis)||basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
  !pgRevision(basis.erasureRevision)||basis.certificate!==recognitionDigest(null)||basis.registryHash!==recognitionWire.registryHash)return null;
 const {text,lexical,syntax,incomplete}=source.evidence;
 if(text.length>160||syntax.length||incomplete.length||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
 budget.tick(text.length+lexical.length);
 if(lexical.some(x=>x.quoted||x.kind==='entity'))return null;
 const match=returns.exec(text)?.indices?.groups,verb=match?.go??match?.recompute,period=match?.origin??match?.target;
 return verb&&period?{version:draftGroupedReturnVersion,verb:{start:verb[0],end:verb[1]},period:{start:period[0],end:period[1]}}:null;
}

type Context=Pick<NextRecognitionStoreContext,'basis'|'within'|'readRecognitionExtraction'|'readExactLedgerCalendar'>;
const scopeFrom=(b:JsonObject)=>{
 const {ownerId,chatId,chatEpoch,generation}=b;
 return typeof ownerId==='string'&&typeof chatId==='string'&&typeof chatEpoch==='string'&&typeof generation==='string'?
  {ownerId,chatId,chatEpoch,generation}:null;
};

/** Only existing signed C10 records give the recipe. A 3rd-turn basis
 * supplies the only possible current child; its recorded parent supplies
 * the only possible original. No history scans, arbitrary IDs or values. */
export async function inspectDraftGroupedReturn(source:RecognitionExtractionSource,context:Context,publicationKey:Uint8Array,
 provider:AssistantProvider,budget:RecognitionWorkBudget){
 const basis=context.basis,proof=bindDraftGroupedReturnSource(source,basis,budget),scope=scopeFrom(basis),pin=ledgerRefreshParentPin(basis);
 if(!proof||!scope||!pin||!context.readExactLedgerCalendar)return null;
 const trust=recognitionCalendarTrust(provider);
 if(!trust)return null;
 // Same read verifier as the existing certificate-free synthetic writer;
 // this invocation cannot grant or publish anything in this new turn.
 const reader=recognitionPublicationReader(scope,publicationKey,trust,undefined,undefined,false,false,false,undefined,undefined,false,undefined,false,true);
 const live=()=>isIssuedRecognitionExtractionSource(source)&&source.frame.basisDigest===recognitionDigest(context.basis);
 const read=async()=>{
  if(!live())return null;
  try{return await context.within(async db=>{
   if(!live()||!same(await readCandidateDialogueHead(db,scope),pin))return null;
   const edited=await reader.readPublicationHead(db,pin);
   if(!edited||!isAuthenticatedRecognitionPublication(edited)||!edited.currentLedgerWindowPolicy||edited.callState||
    edited.stored.reply.result.understandingCalls!==0||edited.stored.reply.result.status!=='ok'||
    !isRecognitionGroupedPeriodEdit(edited.stored.staged)||!ledgerMerchantRegroupKeepsBasis(edited.recordedBasis,basis))return null;
   await reader.guardGlobal(db,edited.expected,edited.inputGlobal);
   // Explicitly document and verify why the active application cannot
   // admit this preflight: the edited result is never a first grouped head.
   if(reader.groupedPeriodRecipeFromPublication(edited,basis)!==null)return null;
   const origin=ledgerRefreshParentPin(edited.recordedBasis);
   if(!origin||origin.head===pin.head||origin.head===source.frame.requestId)return null;
   const original=await reader.readPublicationHead(db,origin);
   if(!original||!isAuthenticatedRecognitionPublication(original)||!ledgerMerchantRegroupKeepsBasis(original.recordedBasis,basis)||
    isRecognitionGroupedPeriodEdit(original.stored.staged))return null;
   const recipe=reader.groupedPeriodRecipeFromPublication(original,edited.recordedBasis);
   if(!recipe||recipe.bankId||recipe.merchantRegroup||!recipe.groupedDimension||recipe.metric!=='income'&&recipe.metric!=='expenses')return null;
   await reader.guardGlobal(db,original.expected,original.inputGlobal);
   const node=edited.stored.staged.outcomes[0]?.nodes?.[0],target=readRecognitionLedgerRows(node?.conditions?.rows);
   if(!target||target.bank||same(target.period,recipe.period)||
    !same(node?.parameters,{'analysis.metric':recipe.metric,'analysis.grouping':recipe.groupedDimension}))return null;
   if(!live()||!same(await readCandidateDialogueHead(db,scope),pin))return null;
   return freezeRecognitionValue({metric:recipe.metric,period:recipe.period,dimension:recipe.groupedDimension,edited:target.period,
    chainDigest:recognitionDigest([origin,pin]),originalFilesDigest:original.statementDependencyDigest,
    originalTransactionsDigest:original.transactionDependencyDigest});
  });}catch(error){
   if(error instanceof HttpError&&[401,403,404,409].includes(error.status))return null;
   throw error;
  }
 };
 const recipe=await read();if(!recipe)return null;
 const node={id:root,...signature,visible:true,proof:'true' as const,requestedOutputs:[recognitionResultKey],
  parameters:{'analysis.metric':recipe.metric,'analysis.grouping':recipe.dimension},
  conditions:{rows:{field:'period',op:'eq',value:recipe.period}}};
 const ledger=recognitionLedgerExecutionPorts(context),denied=async()=>false;
 const current=async()=>live()&&await context.within(async()=>true)&&live();
 const {envelope}=await compileRecognitionPlan({...source.frame,basis,nodes:[node],bindings:[]},{current,verifyBinding:denied,
  async verifyNode(actual,d,frame){
   return d.owner==='ledger'&&d.key===key&&same(actual,node)&&frame.requestId===source.frame.requestId&&
    frame.sourceDigest===source.frame.sourceDigest&&frame.basisDigest===source.frame.basisDigest&&same(await read(),recipe);
  }},budget);
 if(!envelope)return null;
 const step=envelope.plan.steps[0]!,descriptor=recognitionStepDescriptor(envelope,step);
 const execution=await executeRecognitionPlan(envelope,{...ledger,current,claimExecution:async p=>p===envelope&&same(await read(),recipe),verifyResultBinding:denied,
  async materialize(){throw new TypeError('DRAFT_GROUPED_RETURN_HAS_NO_REFERENCE');},
  async validateMaterialized(actual,d,links,p){return p===envelope&&d===descriptor&&!links.length&&same(step,actual);},
  classifyError:async()=> 'global'},budget);
 const output=execution.outputs[0]?.outputs[0];
 const fresh=output?.fact.quality==='exact'&&recognitionLedgerCategoryMetadata(output,recipe.dimension);
 if(execution.status!=='ok'||execution.metrics.invocations!==1||execution.metrics.materializations!==0||!fresh||
  fresh.display.metric!==recipe.metric||fresh.display.sourceCoverage!=='reconciled')return null;
 return Object.freeze({metrics:execution.metrics,async verifyFreshSource(){
  if(!same(await read(),recipe))return null;
  const lineage=(await ledger.readVerifiedRootLineages(envelope,[root]))?.get(root);
  if(!lineage||!lineage.statements.length||recognitionDigest([...lineage.statements].sort())!==recipe.originalFilesDigest||
   recognitionDigest([...lineage.transactions].sort())!==recipe.originalTransactionsDigest||!same(await read(),recipe))return null;
  // Output is private test evidence, never buckets/Answer/access or an old
  // financial fact. Digests below come only from the fresh invocation.
  return {version:draftGroupedReturnVersion,status:'recomputed_preflight_only' as const,
   period:recipe.period,editedPeriod:recipe.edited,metric:recipe.metric,dimension:recipe.dimension,
   totalDigest:recognitionDigest(fresh.display.totalMinor),groupsDigest:recognitionDigest(fresh.display.groups),statementCount:lineage.statements.length};
 }});
}
