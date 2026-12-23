import {isDeepStrictEqual as same} from 'node:util';
import {uuid} from '../../../packages/finance-core/src/model.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionExecutionKey,recognitionLeafSignature,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {invokeRecognitionCalculator} from './analyzer-recognition-calculators.ts';
import {foldRecognitionText} from './analyzer-recognition-extraction.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {proposeRecognitionFiniteRubleAmountAt} from './analyzer-recognition-literal.ts';
import type {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import {isRecognitionCheckpoint,isRecognitionSavingsEditVersion,pgRevision,recognitionCheckpointVersion,recognitionHasUnfilteredLedgerScope,
 recognitionSavingsAdditionsEditVersion,recognitionSavingsEditTextLimit,recognitionSavingsTargetEditVersion} from './analyzer-recognition-read-contract.ts';
import type {RecognitionCheckpoint,RecognitionSavingsEditVersion} from './analyzer-recognition-read-contract.ts';
import {parseRecognitionSavingsScheduleAdditions} from './analyzer-recognition-savings-schedule-source.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

import {isIssuedContributionHorizon,potentialContributionHorizon,proveContributionHorizon,validContributionOrigin} from './analyzer-recognition-contribution-horizon.ts';
import type {ContributionHorizonProof,ContributionOrigin} from './analyzer-recognition-contribution-horizon.ts';
import {isIssuedGoalToolSwitch,potentialGoalToolSwitch,potentialGoalReverseToolSwitch,proveGoalToolSwitch,transferGoalInputs} from './analyzer-recognition-goal-tool-switch.ts';
import type {GoalToolSwitch,GoalSwitchTarget} from './analyzer-recognition-goal-tool-switch.ts';
import {recognitionGoalToolSwitchVersion,recognitionGoalToolReverseVersion,isRecognitionGoalToolSwitchVersion,recognitionContributionHorizonEditVersion,savingsHorizonClarificationVersion,goalRateClarificationVersion} from './analyzer-recognition-read-contract.ts';

const owner='savings_schedule',variant='registered',target='savings.target';
const leaf=recognitionLeafSignature(owner),executionKey=recognitionExecutionKey(leaf);
export {recognitionSavingsTargetEditVersion} from './analyzer-recognition-read-contract.ts';
type Span=Readonly<{start:number;end:number}>;
type Prior=NonNullable<Awaited<ReturnType<ReturnType<typeof recognitionPublicationReader>['readPublicationHead']>>>;
const object=(value:unknown):value is JsonObject=>!!value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const exact=(value:unknown,names:readonly string[])=>object(value)&&Reflect.ownKeys(value).length===names.length&&
 names.every(k=>{const d=Object.getOwnPropertyDescriptor(value,k);return !!d&&d.enumerable&&Object.hasOwn(d,'value');});
const one=<T>(a:readonly T[]|undefined)=>Array.isArray(a)&&a.length===1?a[0] as T:undefined;
const stamp=(v:unknown):v is string=>typeof v==='string'&&v.length===24&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const id=(v:unknown)=>typeof v==='string'&&v.length===36&&uuid(v)===v;
const minor=(v:unknown):v is string=>typeof v==='string'&&v.length<=16&&/^(?:0|[1-9][0-9]*)$(?![\s\S])/u.test(v);
const digest=(v:unknown):v is string=>typeof v==='string'&&v.length===64&&/^[a-f0-9]+$/u.test(v);
const revision=(v:unknown)=>pgRevision(v)&&BigInt(v)<=9_223_372_036_854_775_807n;
function pinnedRegistry(basis:JsonObject){
 return basis.registryVersion===recognitionWire.registry.version&&basis.registryHash===recognitionWire.registryHash&&
  basis.semanticHash===recognitionWire.semanticHash&&basis.planHash===recognitionWire.planHash&&
  basis.promptHash===recognitionWire.promptHash&&basis.policyVersion===recognitionWire.bytePolicy.version;
}

export type RecognitionSavingsTargetEditSource=Readonly<{
 frame:RecognitionSourceFrame;operation:'replace_absolute';path:readonly [typeof target];amountMinor:string;unit:'RUB';
 spans:Readonly<{edit:Span;role:Span;value:Span;unit:Span;scale?:Span}>;
}>;
const issuedSources=new WeakMap<RecognitionSavingsTargetEditSource,RecognitionExtractionSource>();
type ParsedAdditions=NonNullable<ReturnType<typeof parseRecognitionSavingsScheduleAdditions>>;
type RecognitionSavingsAdditionsEditSource=Readonly<{
 frame:RecognitionSourceFrame;operation:'replace_list';path:readonly ['savings.additions'];
 rows:ParsedAdditions['rows'];additions:ParsedAdditions['additions'];label:Span;
}>;
export type RecognitionSavingsEditSource=RecognitionSavingsTargetEditSource|RecognitionSavingsAdditionsEditSource|ContributionHorizonProof|GoalToolSwitch;
const issuedAdditionsSources=new WeakMap<RecognitionSavingsAdditionsEditSource,RecognitionExtractionSource>();
const additionsForm=/^(?<edit>замени(?:те)?|измени(?:те)?|поменяй(?:те)?) (?<role>список (?:пополнений|пополнения|взносов) в конце месяц(?:а|ев)) *: */du;
// Compose a change marker, one target noun and one explicit RUB literal. No
// relative change, new goal, second field, condition, unrelated subject or Ref.
const role='(?<role>цель(?: накопления)?|целевая сумма|сумма цели)';
const changedRole='(?<role>цель(?: накопления)?|целевую сумму|сумму цели)';
const direct='(?: (?:составляет|будет)| ?[:—-])?';
const forms=[
 new RegExp(`^(?<edit>теперь|отныне) ${role}${direct} (?<rhs>.+)$`,'du'),
 new RegExp(`^${role} (?<edit>теперь|отныне)${direct} (?<rhs>.+)$`,'du'),
 new RegExp(`^(?<edit>измени(?:те)?|замени(?:те)?|поменяй(?:те)?) ${changedRole} на (?<rhs>.+)$`,'du'),
 new RegExp(`^(?<edit>пусть) ${role} будет (?<rhs>.+)$`,'du'),
];
export function recognitionSavingsEditVersionForText(text:string):RecognitionSavingsEditVersion|undefined{
 if(text.length>recognitionSavingsEditTextLimit(recognitionSavingsAdditionsEditVersion))return;
 if(potentialGoalReverseToolSwitch(text))return recognitionGoalToolReverseVersion;
 if(potentialGoalToolSwitch(text))return recognitionGoalToolSwitchVersion;
 if(potentialContributionHorizon(text))return recognitionContributionHorizonEditVersion;
 const {value}=foldRecognitionText(text);
 if(text.length<=recognitionSavingsEditTextLimit(recognitionSavingsTargetEditVersion)&&forms.some(form=>form.test(value)))
  return recognitionSavingsTargetEditVersion;
 if(additionsForm.test(value))return recognitionSavingsAdditionsEditVersion;
}
export function proveRecognitionSavingsEditSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):RecognitionSavingsEditSource|null{
 if(isRecognitionGoalToolSwitchVersion(basis.savingsTargetEdit))return proveGoalToolSwitch(source,basis,budget);
 if(basis.savingsTargetEdit===recognitionContributionHorizonEditVersion)return proveContributionHorizon(source,basis,budget);
 if(basis.savingsTargetEdit===recognitionSavingsTargetEditVersion)return proveRecognitionSavingsTargetEditSource(source,basis,budget);
 if(basis.savingsTargetEdit!==recognitionSavingsAdditionsEditVersion||!isIssuedRecognitionExtractionSource(source)||
  !pinnedRegistry(basis)||basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
  source.frame.basisDigest!==recognitionDigest(basis))return null;
 try{
  const {text,lexical,syntax,incomplete}=source.evidence;
  if(text.length>recognitionSavingsEditTextLimit(recognitionSavingsAdditionsEditVersion)||syntax.length||incomplete.length||
   /[\p{Cf}\p{Cs}\x00-\x08\x0a-\x1f\x7f\u2028\u2029]/u.test(text))return null;
  budget.tick(text.length+lexical.length);
  if(!id(source.frame.requestId)||lexical.some(x=>x.quoted||x.kind==='entity'||x.entityRef!==undefined))return null;
  const folded=foldRecognitionText(text),{value,spans}=folded,head=additionsForm.exec(value);
  if(!head?.indices?.groups)return null;
  let end=value.length;
  if(value.endsWith('!')||value.endsWith('.')&&!lexical.some(x=>x.kind==='unit'&&x.end===spans.at(-1)?.end))end--;
  if(end<=head[0].length)return null;
  const parsed=parseRecognitionSavingsScheduleAdditions(source,folded,{start:head[0].length,end},600,budget);
  if(!parsed)return null;
  const [startRole,endRole]=head.indices.groups.role!;
  const proof=freezeRecognitionValue({frame:source.frame,operation:'replace_list',path:['savings.additions'],
   ...parsed,label:{start:spans[startRole]!.start,end:spans[endRole-1]!.end}} satisfies RecognitionSavingsAdditionsEditSource);
  issuedAdditionsSources.set(proof,source);return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}
export function proveRecognitionSavingsTargetEditSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||!pinnedRegistry(basis)||basis.globalScope!=='unfiltered'||
  !recognitionHasUnfilteredLedgerScope(basis)||source.frame.basisDigest!==recognitionDigest(basis))return null;
 try{
  const {text,lexical,syntax,incomplete}=source.evidence;
  if(text.length>240||syntax.length||incomplete.length||/[\p{Cf}\p{Cs}\x00-\x08\x0a-\x1f\x7f\u2028\u2029]/u.test(text))return null;
  budget.tick(text.length+lexical.length);
  if(!id(source.frame.requestId)||lexical.some(x=>x.quoted||x.kind==='entity'||x.entityRef!==undefined))return null;
  const {value,spans}=foldRecognitionText(text);
  // One outer punctuation mark. A full stop within a unit abbreviation is
  // still allowed only if the existing lexical/literal verifier proves it.
  const end=spans.at(-1)?.end;
  const body=value.endsWith('!')||value.endsWith('.')&&!lexical.some(x=>x.kind==='unit'&&x.end===end)?
   value.slice(0,-1).trimEnd():value;
  const match=forms.map(re=>re.exec(body)).find(x=>x!==null);
  if(!match?.indices?.groups)return null;
  function where(k:'edit'|'role'|'rhs'){
   const [start,end]=match!.indices!.groups![k]!;
   return {start:spans[start]!.start,end:spans[end-1]!.end};
  }
  const rhs=where('rhs');
  const literal=proposeRecognitionFiniteRubleAmountAt(source,{executionKey,path:[target]},budget,rhs);
  if(!literal||!minor(literal.normalizedValue)||literal.normalizedValue==='0')return null;
  const proof:RecognitionSavingsTargetEditSource=freezeRecognitionValue({frame:source.frame,operation:'replace_absolute',path:[target],
   amountMinor:literal.normalizedValue,unit:'RUB',spans:{edit:where('edit'),role:where('role'),...literal.spans}});
  issuedSources.set(proof,source);return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

const scopeFields=['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision',
 'globalRevision','globalScope','globalSnapshotDigest','timezone','certificate','anchorAt','periodStart',
 'registryVersion','registryHash','semanticHash','planHash','promptHash','policyVersion'] as const;
const basisFields=[...scopeFields,'checkpointHead','checkpointMac','asOf'];
function sameCurrentBasis(prior:Prior,active:RecognitionCheckpoint,basis:JsonObject,verifiedHorizonParent=false){
 const recorded=prior.recordedBasis,e=prior.expected;
 const currentFields=isRecognitionSavingsEditVersion(basis.savingsTargetEdit)?[...basisFields,'savingsTargetEdit']:basisFields;
 // The marked basis is valid only on the current end of this one-hop edge.
 // An existing target edit is never reinterpreted as the original schedule.
 return isRecognitionCheckpoint(active)&&same(active,prior.checkpoint)&&exact(basis,currentFields)&&exact(recorded,verifiedHorizonParent&&(recorded.clarificationProtocol===savingsHorizonClarificationVersion||recorded.clarificationProtocol===goalRateClarificationVersion)?
   [...basisFields,'clarificationProtocol','clarificationTargetDigest']:basisFields)&&
  !Object.hasOwn(e,'savingsTargetEdit')&&
  basis.checkpointHead===active.head&&basis.checkpointMac===active.mac&&e.recognitionScopeVersion===1&&
  prior.hasDependencies===false&&prior.transactionDependencyDigest===recognitionDigest([])&&prior.callState===undefined&&
  prior.currentLedgerWindowPolicy===true&&prior.currentPeriodComparisonPolicy===true&&scopeFields.every(k=>recorded[k]===basis[k])&&
  typeof basis.ownerId==='string'&&basis.ownerId.length>0&&basis.ownerId.length<=256&&id(basis.chatId)&&id(basis.chatEpoch)&&id(basis.generation)&&
  basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&digest(basis.certificate)&&
  typeof basis.timezone==='string'&&!!basis.timezone&&typeof basis.anchorAt==='string'&&!!basis.anchorAt&&
  typeof basis.periodStart==='string'&&!!basis.periodStart&&revision(basis.dataRevision)&&revision(basis.accessRevision)&&revision(basis.erasureRevision)&&
  recorded.checkpointHead===(e.checkpointHead??null)&&recorded.checkpointMac===e.checkpointMac&&
  basis.dataRevision===e.dataRevision&&basis.accessRevision===e.accessRevision&&basis.erasureRevision===e.erasureRevision&&
  basis.globalRevision===e.globalRevision&&basis.timezone===e.timezone&&
  stamp(recorded.asOf)&&recorded.asOf===prior.recordedAt&&stamp(basis.asOf)&&recorded.asOf<=basis.asOf&&
  pinnedRegistry(basis)&&recognitionDigest(recorded)===prior.recordedBasisDigest;
}

export type RecognitionSavingsTargetEditDescriptor=Readonly<{version:RecognitionSavingsEditVersion;frame:RecognitionSourceFrame;parent:RecognitionCheckpoint;parentPlanDigest:string;tool?:GoalSwitchTarget}>;
export type PreparedRecognitionSavingsTargetEdit=Readonly<{descriptor:RecognitionSavingsTargetEditDescriptor;parameters:JsonObject}>;
const issuedPrepared=new WeakMap<PreparedRecognitionSavingsTargetEdit,RecognitionExtractionSource>();
/** Interpreter only: the trusted caller supplies the authorized active head
 * and its receipt from readPublicationHead inside its workspace lock. It must
 * never pass candidate JSON or load an arbitrary historical ID. This is not a
 * verifier of publication MACs, session scope, nor permission to execute.
 * `parameters` is transient calculation input; only the descriptor is free
 * of amounts. Original output text and values never cross the parent seam. */
export function prepareRecognitionSavingsTargetEdit(proof:RecognitionSavingsEditSource,source:RecognitionExtractionSource,
 basis:JsonObject,active:RecognitionCheckpoint|null,prior:Prior|null,budget:RecognitionWorkBudget,origin?:ContributionOrigin):PreparedRecognitionSavingsTargetEdit|null{
 try{
  const switchTool=proof.operation==='switch_tool',horizon=proof.operation==='replace_horizon'||switchTool;
  const reverse=switchTool&&proof.target==='savings_goal';
  const editVersion=switchTool?(reverse?recognitionGoalToolReverseVersion:recognitionGoalToolSwitchVersion):horizon?recognitionContributionHorizonEditVersion:proof.operation==='replace_absolute'?recognitionSavingsTargetEditVersion:recognitionSavingsAdditionsEditVersion;
  const issuedSource=switchTool?(isIssuedGoalToolSwitch(proof,source)?source:undefined):horizon?(isIssuedContributionHorizon(proof,source)?source:undefined):proof.operation==='replace_absolute'?issuedSources.get(proof):issuedAdditionsSources.get(proof);
  const family=reverse?'goal_term':horizon?'savings_goal':owner,leaf=recognitionLeafSignature(family),executionKey=recognitionExecutionKey(leaf);
  if(!active||!prior||issuedSource!==source||!isIssuedRecognitionExtractionSource(source)||
    (basis.savingsTargetEdit??recognitionSavingsTargetEditVersion)!==editVersion||
    proof.frame.requestId===active.head||proof.frame.basisDigest!==recognitionDigest(basis)||horizon&&(!validContributionOrigin(origin,prior,active,basis)||origin?.owner!==family)||!sameCurrentBasis(prior,active,basis,horizon))return null;
  const {stored}=prior,{reply,staged}=stored;
  if(!exact(stored,['reply','staged'])||!exact(staged,['planDigest','outcomes','execution'])||!exact(reply,['id','answer','quota','result'])||
    reply.id!==active.head||!exact(reply.answer,['registryVersion','generation','revision','computedAt','mode','text','calculation'])||
    reply.answer.registryVersion!==registryVersion||reply.answer.generation!==basis.generation||reply.answer.revision!==basis.dataRevision||
    reply.answer.computedAt!==prior.recordedAt||reply.answer.mode!=='deterministic'||typeof reply.answer.text!=='string'||
    !reply.answer.text.trim()||reply.answer.text.length>100_000)return null;
  const branch=one(staged.outcomes),node=one(branch?.nodes),p=node?.parameters,output=recognitionResultKey;
  const months=p?.['savings.months'],rate=p?.['savings.annualRate'],schedule=p?.['savings.additions'];
  if((reverse?months!==undefined||!minor(p?.['savings.monthlyAddition']):typeof months!=='string'||!/^[1-9][0-9]{0,2}$/u.test(months)||Number(months)>600)||
    typeof rate!=='string'||rate.length>7||!horizon&&(!Array.isArray(schedule)||schedule.length>120)||horizon&&schedule!==undefined)return null;
  const rows=Array.isArray(schedule)?schedule:[];
  budget.tick((reverse?0:Number(months))+rows.length);
  for(const entry of rows){
   if(!object(entry)||!exact(entry,['savings.additions.month','savings.additions.amount'])||
     typeof entry['savings.additions.month']!=='string'||!/^[1-9][0-9]{0,2}$/u.test(entry['savings.additions.month'])||
     !minor(entry['savings.additions.amount']))return null;
  }
  if(!p||!exact(branch,['id','status','nodes'])||branch?.id!=='request'||branch.status!=='semantic_ready'||
    !same(node,{id:'calculator',...leaf,visible:true,variant,proof:'true',parameters:p,...(!horizon||node?.requestedOutputs?{requestedOutputs:[output]}:{})})||
    !exact(p,['savings.initialCapital','savings.annualRate',reverse?'savings.monthlyAddition':'savings.months',...(horizon?[]:['savings.additions']),...(Object.hasOwn(p,target)?[target]:[])])||
    horizon&&(!minor(p[target])||!switchTool&&proof.months===months||!same(p,origin?.parameters))||
    Object.hasOwn(p,target)&&!minor(p[target])||
    proof.operation==='replace_absolute'&&(!minor(p[target])||p[target]==='0'||p[target]===proof.amountMinor)||
    proof.operation==='replace_list'&&(same(schedule,proof.additions)||proof.rows.some(row=>Number(row.month.value)>Number(months)))||
    !minor(p['savings.initialCapital']))return null;
  const step={id:node!.id,action:leaf.action,operation:executionKey,inputs:p};
  const planDigest=recognitionDigest({steps:[step],outputs:[{ref:node!.id,output}]});
  const execution=staged.execution,root=one(execution?.outputs),selected=one(root?.outputs),fact=selected?.fact;
  if(staged.planDigest!==planDigest||!same(reply.result,{version:recognitionCheckpointVersion,status:'ok',planDigest,
    replayed:false,asOfRevision:basis.dataRevision,historical:false,understandingCalls:0})||
    !exact(execution,['status','outputs','nodeStates','metrics'])||execution?.status!=='ok'||
    !same(execution.metrics,{invocations:1,materializations:0})||!same(execution.nodeStates,[[node!.id,'ok']])||
    !exact(root,['id','status','outputs'])||root?.status!=='ok'||root.id!==node!.id||
    !exact(selected,['key','fact'])||selected?.key!==output||fact?.quality!=='exact'||!object(fact.value))return null;
  const calculation=fact.value;
  if(!exact(calculation,['version','kind','input','title','metrics','rows','assumptions'])||calculation.kind!==family||
    calculation.version!=='cashneuro-scenario/1'||!same(calculation,reply.answer.calculation)||
    !same(fact,{quality:'exact',type:'display_result',role:'display',referenceEligible:false,value:calculation,
      producer:node!.id,output,basisDigest:prior.recordedBasisDigest,provenance:{basisDigest:prior.recordedBasisDigest,
       planDigest,registryHash:recognitionWire.registryHash,stepId:node!.id,owner:family,variant,inputDigest:recognitionDigest(step),
       calculatorVersion:calculation.version,sourceReceipts:[],locator:'native_result'}}))return null;
  // Independently validate the bounded native result once at admission.
  // C10 may compare the reread, authenticated parent bytes to this witness
  // rather than run the unchanged earlier calculation a second time.
  if(!same(invokeRecognitionCalculator(executionKey,variant,p,budget),calculation)||!isIssuedRecognitionExtractionSource(source))return null;
  const parameters=switchTool?transferGoalInputs(proof,source,p,budget,reverse?'goal_term':'savings_goal'):structuredClone({...p,
    [proof.path[0]]:horizon?proof.months:proof.operation==='replace_absolute'?proof.amountMinor:proof.additions});
  if(!parameters)return null;
  const prepared=freezeRecognitionValue({descriptor:{version:editVersion,frame:source.frame,parent:{...active},
    parentPlanDigest:planDigest,...(switchTool?{tool:proof.target}:{})},parameters} satisfies PreparedRecognitionSavingsTargetEdit);
  issuedPrepared.set(prepared,source);return prepared;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

export function isPreparedRecognitionSavingsTargetEdit(value:PreparedRecognitionSavingsTargetEdit,source:RecognitionExtractionSource){
 return issuedPrepared.get(value)===source&&isIssuedRecognitionExtractionSource(source);
}
