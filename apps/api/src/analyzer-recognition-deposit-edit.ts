import {isDeepStrictEqual as same} from 'node:util';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {NextRecognitionStaged,NextRecognitionPublicationReply} from './analyzer-next-store.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {readRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {isRecognitionCheckpoint,recognitionCheckpointVersion,recognitionDepositEditVersion} from './analyzer-recognition-read-contract.ts';
import type {RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {matchesCurrentRecognitionNativeParentBasis} from './analyzer-recognition-native-view-parent.ts';
import type {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';

const native=()=>recognitionNativeCalculator('deposit')!;
const role='deposit.capitalization';
const fields=['deposit.principal','deposit.annualRate','deposit.months',role] as const;
const addition='deposit.monthlyAddition';
const noModel=recognitionDigest(null);
// A bare interrogative might inspect the previous method instead of editing
// it. Only an explicit temporal correction or recalculate verb authorizes
// the hypothetical change when the user ends with a question mark.
const form=/^(?:а[ \t\u00a0\u202f]+)?(?:(?<directive>теперь|пересчитай(?:те)?)[ \t\u00a0\u202f]+)?(?<setting>без[ \t\u00a0\u202f]+капитализации)[ \t\u00a0\u202f]*(?<end>[.!?])?$(?![\s\S])/idu;
const speech=(text:string)=>{
 if(text.length>96)return null;
 const body=text.trimStart(),matched=form.exec(body);
 if(!matched?.groups||!matched.indices?.groups?.setting)return null;
 const {directive,end}=matched.groups;
 const intent=!directive&&end==='?'?'question':!directive&&end==='!'?'outside':'edit';
 const [start,finish]=matched.indices.groups.setting,offset=text.length-body.length;
 return {intent,start:start+offset,end:finish+offset} as const;
};
const one=<T>(x:readonly T[]|undefined)=>Array.isArray(x)&&x.length===1?x[0] as T:undefined;
const object=(x:unknown):x is JsonObject=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x:unknown,keys:readonly string[])=>object(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export const potentialRecognitionDepositEdit=(text:string)=>speech(text)?.intent==='edit';
export const ambiguousRecognitionDepositEditQuestion=(text:string)=>speech(text)?.intent==='question';

type Prior=NonNullable<Awaited<ReturnType<ReturnType<typeof recognitionPublicationReader>['readPublicationHead']>>>;

/** Read the sealed native inputs, not formatted values from the reply. Standard
 * C09 already independently verified the arithmetic. In this one-hop edge
 * recheck the signed plan/fact/DTO binding without a second calculation. */
export function exactRecognitionDeposit(staged:NextRecognitionStaged,answer:Answer,basisDigest:string,capitalization:boolean,
 budget:RecognitionWorkBudget){
 const cap=native(),branch=one(staged.outcomes),n=one(branch?.nodes),p=n?.parameters;
 const output=recognitionResultKey,execution=staged.execution,root=one(execution?.outputs),selected=one(root?.outputs),fact=selected?.fact;
 if(!p||!exact(branch,['id','status','nodes'])||branch?.id!=='request'||branch.status!=='semantic_ready'||
  !same(n,{id:'calculator',...cap.leaf,visible:true,variant:cap.variant,proof:'true',parameters:p})||
  !exact(p,Object.hasOwn(p,addition)?[...fields,addition]:fields)||p[role]!==capitalization||
  !exact(execution,['status','outputs','nodeStates','metrics'])||execution?.status!=='ok'||
  !same(execution.metrics,{invocations:1,materializations:0})||!same(execution.nodeStates,[[n!.id,'ok']])||
  !exact(root,['id','status','outputs'])||root?.status!=='ok'||root.id!==n!.id||
  !exact(selected,['key','fact'])||selected?.key!==output||fact?.quality!=='exact'||!object(fact.value))return null;
 const step={id:n!.id,action:cap.leaf.action,operation:cap.key,inputs:p};
 const digest=recognitionDigest({steps:[step],outputs:[{ref:n!.id,output}]});
 const calculation=fact.value;
 if(staged.planDigest!==digest||answer.registryVersion!==registryVersion||answer.mode!=='deterministic'||
  typeof answer.text!=='string'||!answer.text.trim()||answer.text.length>100_000||
  !exact(calculation,['version','kind','input','contributedMinor','interestMinor','endingMinor','rows','assumptions'])||
  calculation.version!=='cashneuro-calculator/1'||calculation.kind!=='deposit'||!same(calculation,answer.calculation)||
  !same(fact,{quality:'exact',type:'display_result',role:'display',referenceEligible:false,value:calculation,
   producer:n!.id,output,basisDigest,provenance:{basisDigest,planDigest:digest,registryHash:recognitionWire.registryHash,
    stepId:n!.id,owner:cap.owner,variant:cap.variant,inputDigest:recognitionDigest(step),
    calculatorVersion:calculation.version,sourceReceipts:[],locator:'native_result'}}))return null;
 const params=readRecognitionStandaloneCalculatorInput(cap.key,cap.variant,p,budget);
 if(!same(calculation.input,params))return null;
 return {node:n!,parameters:p,planDigest:digest};
}

export function exactRecognitionDepositReply(staged:NextRecognitionStaged,reply:NextRecognitionPublicationReply,basis:JsonObject,
 digest:string,capitalization:boolean,budget:RecognitionWorkBudget){
 if(!exact(reply,['id','answer','quota','result'])||
  !exact(reply.answer,['registryVersion','generation','revision','computedAt','mode','text','calculation'])||
  reply.answer.generation!==basis.generation||reply.answer.revision!==basis.dataRevision||reply.answer.computedAt!==basis.asOf||
  !same(reply.result,{version:recognitionCheckpointVersion,status:'ok',planDigest:staged.planDigest,replayed:false,
   asOfRevision:basis.dataRevision,historical:false,understandingCalls:0}))return null;
 return exactRecognitionDeposit(staged,reply.answer,digest,capitalization,budget);
}

export function depositEditPin(basis:JsonObject){
 const pin={version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac};
 return basis.depositEdit===recognitionDepositEditVersion&&basis.certificate===noModel&&isRecognitionCheckpoint(pin)?pin:null;
}

export function currentRecognitionDepositEditParent(prior:Prior,pin:RecognitionCheckpoint,basis:JsonObject,budget:RecognitionWorkBudget){
 const {depositEdit,...base}=basis;
 if(depositEdit!==recognitionDepositEditVersion||!same(depositEditPin(basis),pin)||
  !matchesCurrentRecognitionNativeParentBasis(prior,pin,base)||prior.recordedBasis.checkpointHead!==null||
  prior.recordedBasis.checkpointMac!==null||!exact(prior.stored,['reply','staged'])||
  prior.stored.reply.id!==pin.head)return null;
 return exactRecognitionDepositReply(prior.stored.staged,prior.stored.reply,prior.recordedBasis,
  prior.recordedBasisDigest,true,budget);
}

export function depositEditDelta(before:VerifiedRecognitionNode):VerifiedRecognitionNode{
 return {...before,parameters:{...before.parameters,[role]:false}};
}
const issued=new WeakMap<object,RecognitionExtractionSource>();
export type RecognitionDepositEdit=NonNullable<ReturnType<typeof prepareRecognitionDepositEdit>>;

export function prepareRecognitionDepositEdit(source:RecognitionExtractionSource,basis:JsonObject,pin:RecognitionCheckpoint,
 parent:NonNullable<ReturnType<typeof currentRecognitionDepositEditParent>>,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
  source.frame.requestId===pin.head||source.evidence.syntax.length||source.evidence.incomplete.length)return null;
 const parsed=speech(source.evidence.text);
 if(parsed?.intent!=='edit')return null;
 const {start,end}=parsed;
 budget.tick(source.evidence.lexical.length+source.evidence.text.length);
 const lex=source.evidence.lexical;
 if(!lex.some(l=>l.kind==='enum'&&l.key==='deposit.capitalization.none'&&!l.quoted&&l.start===start&&l.end===end)||
  lex.some(l=>l.kind==='entity'))return null;
 const node=depositEditDelta(parent.node),{id,parameters}=node,cap=native();
 const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{id,...cap.surface,parameters}]}));
 const proof=freezeRecognitionValue({status:'proven' as const,mode:'deposit_capitalization_edit' as const,frame:{...source.frame},node,
  semantic,expectedTask:semantic.tasks[0]!,obligations:[{id:'deposit-edit:capitalization',start,end,atom:{branch:id,owner:'deposit',
   kind:'parameter' as const,path:['parameters',role],role,unit:null,normalized:false,polarity:'positive' as const,scope:'hypothetical' as const}}],
  parent:{pin:{...pin},planDigest:parent.planDigest}});
 issued.set(proof,source);return proof;
}

export const recognitionDepositEditLive=(proof:RecognitionDepositEdit,source:RecognitionExtractionSource)=>
 issued.get(proof)===source&&isIssuedRecognitionExtractionSource(source);
