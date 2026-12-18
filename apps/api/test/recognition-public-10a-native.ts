/** Offline acceptance projection for one exact hypothetical native leaf.
 * Rebind captured source spans to the registered variant without executing
 * any financial calculation, reading an account, or trusting a model. */
import Ajv2020 from 'ajv/dist/2020.js';
import { isDeepStrictEqual as same } from 'node:util';
import { calculatorVersion, parseCalculatorInput } from '../../../packages/analyzer/src/calculators.ts';
import { savingsGoalLexical } from '../../../packages/analyzer/src/savings-goal-lexical.ts';
import type { ScenarioResult } from '../../../packages/analyzer/src/scenario-calculators.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { evaluateChecks } from '../../../scripts/analyzer-acceptance-fixture.ts';
import { public10aCashScheduleSource } from './recognition-public-10a-cash-schedule.ts';
import { recognitionCalculatorDescriptors, recognitionExecutionKey, recognitionFamilyForOwner, recognitionResultKey }
 from '../src/analyzer-recognition-catalogue.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { proposeRecognitionScalarAt } from '../src/analyzer-recognition-literal.ts';
import { recognitionSlotLayout } from '../src/analyzer-recognition-slots.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';
import type { JsonValue } from '../src/analyzer-recognition-wire.ts';

type Obj=Record<string,unknown>;
type Span=Readonly<{start:number;end:number}>;
type Check=Parameters<typeof evaluateChecks>[1][number];
export type Native10AExpected=Readonly<{status:string;checks:readonly Check[];text?:string}>;
const obj=(x:unknown):x is Obj=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const fields=(x:Obj,ks:readonly string[])=>Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const hash=(x:unknown)=>recognitionDigest(x as JsonValue);
const signature=(x:Obj)=>[x.action,x.subject,x.operation];
const scenarioVersion:ScenarioResult['version']='cashneuro-scenario/1';
const savingsGoal='savings_goal', goalTerm='goal_term';
const owners=new Set(['deposit','loan','percentage',savingsGoal,goalTerm,'cash_schedule']), ajv=new Ajv2020({strictTypes:false,ownProperties:true});
const entries=recognitionCalculatorDescriptors().flatMap(([owner,leaf])=>{
 if(!owners.has(owner))return [];
 const variant=leaf.variants.find(v=>v.variant==='registered');
 if(!variant)return [];
 const surface=recognitionFamilyForOwner(owner)?.signature??leaf.semanticDispatch;
 return [{owner,executionKey:recognitionExecutionKey(leaf.semanticDispatch),
  leafSignature:signature(leaf.semanticDispatch),surfaceSignature:signature(surface),
  layout:recognitionSlotLayout(variant.input),validate:ajv.compile(variant.runtimeSchema)}];
});
type Entry=typeof entries[number];
export const native10ALeaf=(node:Obj)=>entries.find(m=>same(m.leafSignature,signature(node)));
export const isNative10ASurface=(entry:Entry,task:Obj)=>same(entry.surfaceSignature,signature(task));

function parts(proof:Obj,original:string){
 if(!Array.isArray(proof.obligations)||proof.obligations.length>64)return null;
 const seen=new Map<string,Span & {atom:Obj}>();
 for(const o of proof.obligations as unknown[]){
  if(!obj(o)||!obj(o.atom)||!fields(o,['id','atom','start','end'])||typeof o.id!=='string'||seen.has(o.id)||
     typeof o.start!=='number'||typeof o.end!=='number'||!Number.isSafeInteger(o.start)||!Number.isSafeInteger(o.end)||
     o.start<0||o.start>=o.end||o.end>original.length||!original.slice(o.start,o.end).trim())return null;
  seen.set(o.id,{start:o.start,end:o.end,atom:o.atom});
 }
 return seen;
}
const isSpan=(a:Span,b:Span)=>a.start===b.start&&a.end===b.end;
const label=(s:string)=>s.toLocaleLowerCase('ru').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const explicitCalculation=/^(?:(?:рас|по|под)счита(?:й(?:те)?|ть)|вычисли(?:те)?|вычислить)$/u;
const onceSeparated=/^[ \t\r\n\u00a0\u202f]*[:;,\n][ \t\r\n\u00a0\u202f]*$/u;
const roleSeparated=/^(?:[ \t\u00a0\u202f]+|[ \t\u00a0\u202f]*:[ \t\u00a0\u202f]*)$/u;

/** Independent completeness check. It audits the supplied span partition
 * rather than deriving or consulting the runtime binder's selected role order. */
function completeGoalExtents(t:string,head:Span,fields:readonly Readonly<{role:Span;value:Span}>[]){
 let at=head.end;
 for(const {role,value} of [...fields].sort((a,b)=>a.role.start-b.role.start)){
  if(at>=role.start||!onceSeparated.test(t.slice(at,role.start))||role.end>value.start||
     !roleSeparated.test(t.slice(role.end,value.start)))return false;
  at=value.end;
 }
 return /^[.?!]?\s*$/u.test(t.slice(at));
}

/** Return NOT_RUN for an unsupported profile, FAIL only for a contradiction
 * in a supported, complete and authenticated source/plan/native receipt. */
type NativePlanInput=Readonly<{
 entry:Entry;task:Obj;node:Obj;proof:Obj;request:unknown;published:Obj;plan:Obj;execution:Obj;answer:unknown;expected?:Native10AExpected;
}>;
type VerifiedResult=(owner:string,params:Obj,actual:Obj,expected:Native10AExpected)=>void;
export function grade10ANativePlan(input:NativePlanInput,verifiedResult?:VerifiedResult):'PASS'|'FAIL'|'NOT_RUN'{
 const {entry,task,node,proof,request,published,execution,expected}=input;
 const cash=entry.owner==='cash_schedule';
 if(!expected||expected.status!=='completed')return 'NOT_RUN';
 const oldKind=expected.checks.find(c=>c.path==='answer.calculation.kind'&&c.op==='eq');
 const oldLoan=entry.owner==='loan'&&!oldKind&&
  expected.checks.some(c=>c.path==='answer.calculation.input.payment'&&c.op==='eq'&&(c.value==='annuity'||c.value==='differentiated'))&&
  ['answer.calculation.principalMinor','answer.calculation.regularPaymentMinor'].every(path=>
    expected.checks.some(c=>c.path===path&&c.op==='eq'&&typeof c.value==='string'&&/^[1-9][0-9]*$/u.test(c.value)));
 if(oldKind?.value!==entry.owner&&!oldLoan)return 'NOT_RUN';
 if(node.variant!=='registered'||node.visible!==true||node.proof!=='true'||typeof node.id!=='string'||!obj(node.parameters)||
    !fields(node,['id','action','subject','operation','visible','variant','proof','parameters',...(cash?['requestedOutputs']:[])])||
    cash&&!same(node.requestedOutputs,[recognitionResultKey])||
    !fields(task,['action','subject','operation','parameters'])||!isNative10ASurface(entry,task)||!same(task.parameters,node.parameters)||
    !obj(request)||typeof request.text!=='string'||request.httpRequestId!==published.requestId||hash(request.text)!==published.sourceDigest||
    typeof published.requestId!=='string'||typeof published.sourceDigest!=='string'||typeof published.basisDigest!=='string')return 'FAIL';
 const original=request.text, params=node.parameters,id=node.id;
 if(cash){
  if(typeof expected.text!=='string')return 'NOT_RUN';
  const independent=public10aCashScheduleSource(expected.text,id);
  if(!independent)return 'NOT_RUN'; // An original follow-up is not an explicit new scenario.
  if(expected.text!==original||!same(params,independent.params)||!entry.validate(independent.native)||
     !same(execution.metrics,{invocations:1,materializations:0})||
     !same(proof.obligations,independent.obligations))
   return 'FAIL';
  return nativeReceipt(input,id,params,independent.native,scenarioVersion,expected,verifiedResult);
 }
 const obligations=parts(proof,original);
 if(!obligations||obligations.size!==3+2*Object.keys(params).length)return 'FAIL';
 const take=(suffix:string,kind:string,path:readonly string[],normalizedValue:unknown)=>{
  const o=obligations.get(id+':'+suffix);
  return o&&o.atom.branch===id&&o.atom.owner===entry.owner&&o.atom.kind===kind&&same(o.atom.path,path)&&
    same(o.atom.normalized,normalizedValue)&&o.atom.polarity==='positive'&&o.atom.scope==='hypothetical'?o:null;
 };
 const act=take('intent','intent',['action'],task.action),subject=take('subject','subject',['subject'],task.subject),
   op=take('operation','operation',['operation'],task.operation);
 if(!act||!subject||!op||!isSpan(subject,op)||subject.atom.role!=='typed_subject'||op.atom.role!=='registry_operation'||
    [act,subject,op].some(o=>o.atom.unit!==null||o.atom.normalization!==undefined))return 'FAIL';
 const frame={requestId:published.requestId,sourceDigest:published.sourceDigest,basisDigest:published.basisDigest};
 const budget=recognitionWorkBudget(1000,()=>0,65536);
 const issued=issueRecognitionExtractionSource(frame,original,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget);
 if(issued.status!=='issued')return 'NOT_RUN';
 const {source}=issued,lex=source.evidence.lexical;
 try{
  function hit(s:Span,kind:string,key:string){
   return lex.some(x=>!x.quoted&&x.kind===kind&&x.key===key&&isSpan(s,x));
  }
  if(source.evidence.syntax.length)return 'FAIL';
  const duration=entry.owner===goalTerm,goal=entry.owner===savingsGoal||duration;
  if(goal){
   const titles=duration?savingsGoalLexical.termTitles:savingsGoalLexical.titles;
   const named=titles.some(title=>title===label(original.slice(subject.start,subject.end)));
   const monthCount=duration&&lex.some(x=>x.kind==='metric'&&x.key==='goal_months'&&!x.quoted&&x.start>act.end&&
     x.end===subject.end&&/^\s+$/u.test(original.slice(act.end,x.start))&&
     lex.some(u=>u.kind==='unit'&&u.key==='month'&&!u.quoted&&u.start===x.start&&u.end<=x.end));
   const fixedOperation=hit(subject,'operation',entry.owner);
   const dictionaryHead=fixedOperation||monthCount||
     !duration&&typeof task.operation==='string'&&hit(subject,'metric',task.operation);
   if(!named&&!dictionaryHead)return 'FAIL';
   const verb=label(original.slice(act.start,act.end));
   const atStart=original.slice(0,act.start).trim()==='';
   if(act.atom.role==='complete_hypothetical_goal'){
    if(!atStart||!(named||duration&&fixedOperation)||!isSpan(act,subject))return 'FAIL';
   }else if(act.atom.role!=='arithmetic_calculation'||!atStart||!hit(act,'action','compute')||
     !(verb==='сколько'&&act.start===subject.start&&act.end<subject.end&&dictionaryHead||
       explicitCalculation.test(verb)&&act.end<subject.start&&/^\s+$/u.test(original.slice(act.end,subject.start))))
    return 'FAIL';
  }else if((act.atom.role==='arithmetic_calculation'?!hit(act,'action','compute'):
      act.atom.role!=='complete_hypothetical_product'||!isSpan(act,subject))||
     (entry.owner!=='percentage'&&!hit(subject,'subject',entry.owner)))return 'FAIL';
  const native:Obj={kind:entry.owner}, ranges=new Map<string,Span>();
  const declared:{role:Span;value:Span}[]=[];
  if(Object.keys(params).some(k=>!entry.layout.some(g=>g.key===k)))return 'FAIL';
  for(const slot of entry.layout){
   if(!Object.hasOwn(params,slot.key)){if(slot.required)return 'FAIL';continue;}
   if(slot.indexed||slot.members.length!==1)return 'NOT_RUN';
   const member=slot.members[0]!,schema=member.schema,value=params[slot.key],path=['parameters',slot.key];
   const r=take(slot.key+':role','parameter',path,value),v=take(slot.key+':value','parameter',path,value);
   if(!r||!v||r.atom.role!==slot.key||v.atom.role!==slot.key||r.atom.unit!==v.atom.unit||
      [...ranges.values()].some(s=>s.start<v.end&&v.start<s.end))return 'FAIL';
   ranges.set(slot.key,v);
   if(goal){
    const imported=savingsGoalLexical.fields[member.name as keyof typeof savingsGoalLexical.fields];
    if(!hit(r,'parameter',slot.key)&&!(typeof imported==='string'&&imported===label(original.slice(r.start,r.end))))
      return 'FAIL';
    declared.push({role:r,value:v});
   }
   if(['money','integer','percentage'].includes(schema.type??'')){
    const normalizedPrefix=original.slice(r.start,v.start).trim().toLocaleLowerCase('ru-RU');
    const normalizationScope=goal||r.end===v.end&&r.start<v.start&&normalizedPrefix==='под'?
      'complete_nominal_fixed_product':'registered_calendar_term';
    const candidate=proposeRecognitionScalarAt(source,{frame,executionKey:entry.executionKey,variant:'registered',
      path:[slot.key],mode:'hypothesis',normalizationScope,
      ...(duration&&slot.key==='savings.monthlyAddition'?{cadenceRoleSpan:r}:{})},budget,v);
    if(candidate.status!=='scalar_proposal'||!same(candidate.normalizedValue,value)||candidate.sourceUnit!==v.atom.unit||
       candidate.normalization!==v.atom.normalization||candidate.normalization!==r.atom.normalization)return 'FAIL';
    // Explicit labels, the hypothetical product's typed preposition/magnitude,
    // or the percentage grammar's exact source unit can name the same slot.
    const typeOwned=entry.owner!=='percentage'&&(isSpan(r,v)&&schema.type==='money'||
      r.end===v.end&&r.start<v.start&&((schema.type==='percentage'&&normalizedPrefix==='под')||
        (schema.type!=='percentage'&&normalizedPrefix==='на')));
    if(!goal&&!hit(r,'parameter',slot.key)&&!typeOwned&&!(entry.owner==='percentage'&&isSpan(r,candidate.spans.unit)))return 'FAIL';
    native[member.name]=candidate.legacyValue;
   }else if(schema.type==='enum'||schema.type==='boolean'){
    const variants=lex.filter(x=>!x.quoted&&x.kind==='enum'&&x.start===v.start&&x.end<=v.end&&x.key.startsWith(slot.key+'.')&&
      (x.end===v.end||slot.key==='loan.payment'&&lex.some(noun=>!noun.quoted&&noun.kind==='role'&&noun.key==='payment'&&
        noun.end===v.end&&noun.start>x.end&&/^[ \t\u00a0\u202f]+$/u.test(original.slice(x.end,noun.start)))))
      .map(x=>x.key.slice(slot.key.length+1));
    // The pinned lexicon recognizes the inflected capitalization concept;
    // a separate explicit cadence is required for the native monthly option.
    if(slot.key==='deposit.capitalization'&&lex.some(x=>!x.quoted&&x.kind==='subject'&&x.key==='capitalization'&&
       x.start>v.start&&x.end===v.end&&/^с[ \t\u00a0\u202f]+ежемесячной[ \t\u00a0\u202f]+$/iu.test(original.slice(v.start,x.start))))
      variants.push('monthly');
    const named=variants.filter(x=>schema.type==='boolean'?slot.key==='deposit.capitalization'&&['monthly','none'].includes(x):schema.values?.includes(x));
    if(new Set(named).size!==1||r.atom.unit!==null||r.atom.normalization!==undefined||v.atom.normalization!==undefined||
       (schema.type==='boolean'?value!==(named[0]==='monthly'):value!==named[0])||
       slot.key==='loan.payment'&&named[0]==='annuity'&&!/^ан+уит/iu.test(original.slice(v.start,v.end))||
       !isSpan(r,v)&&!hit(r,'parameter',slot.key))return 'FAIL';
    native[member.name]=value;
   }else return 'NOT_RUN';
  }
  if(entry.owner==='percentage'){
   const share=ranges.get('scenario.percent'),base=ranges.get('scenario.base');
   if(!share||!base||share.start!==subject.start||base.end!==subject.end||share.end>=base.start||
      original.slice(share.end,base.start).trim().toLocaleLowerCase('ru-RU')!=='от')return 'FAIL';
  }
  if(goal&&!completeGoalExtents(original,subject,declared)||duration&&params['savings.target']==='0'||
    !entry.validate(native))return 'FAIL';
  return nativeReceipt(input,id,params,parseCalculatorInput(native),
    entry.owner==='percentage'||goal?scenarioVersion:calculatorVersion,expected,verifiedResult);
 }catch{return 'FAIL';}finally{retireRecognitionExtractionSource(source);}
}

function nativeReceipt({entry,published,plan,execution,answer}:NativePlanInput,id:string,params:Obj,parsed:unknown,
 version:string,expected:Native10AExpected,verifiedResult?:VerifiedResult):'PASS'|'FAIL'|'NOT_RUN'{
 const step={id,action:'compute',operation:entry.executionKey,inputs:params};
  if(!same(plan.plan,{steps:[step],outputs:[{ref:id,output:recognitionResultKey}]})||!same(plan.visibleRoots,[id])||
     !same(execution.nodeStates,[[id,'ok']])||!Array.isArray(execution.outputs)||execution.outputs.length!==1)return 'FAIL';
  const root=execution.outputs[0];
  if(!obj(root)||root.id!==id||root.status!=='ok'||!Array.isArray(root.outputs)||root.outputs.length!==1||!obj(root.outputs[0])||
     root.outputs[0].key!==recognitionResultKey||!obj(root.outputs[0].fact))return 'FAIL';
  const f=root.outputs[0].fact,p=f.provenance,actual=f.value;
  if(f.quality==='unavailable')return 'NOT_RUN';
  if(f.quality!=='exact'||f.type!=='display_result'||f.role!=='display'||f.referenceEligible!==false||
     f.producer!==id||f.output!==recognitionResultKey||f.basisDigest!==published.basisDigest||
     !obj(p)||p.owner!==entry.owner||p.variant!=='registered'||p.locator!=='native_result'||p.stepId!==id||
     p.planDigest!==plan.planDigest||p.registryHash!==plan.registryHash||p.inputDigest!==hash(step)||
     p.basisDigest!==published.basisDigest||p.calculatorVersion!==version||!same(p.sourceReceipts,[])||
     !obj(actual)||actual.kind!==entry.owner||actual.version!==version||!same(actual.input,parsed)||
     !obj(answer)||answer.mode!=='deterministic'||!same(answer.calculation,actual)||
     ['proposal','widget','result','query','report'].some(k=>Object.hasOwn(answer,k)))return 'FAIL';
  if(entry.owner==='cash_schedule'&&(
    Object.keys(answer).some(k=>!['mode','text','calculation','registryVersion','generation','revision','computedAt','timezone'].includes(k))||
    !fields(f,['quality','type','role','referenceEligible','value','provenance','producer','output','basisDigest'])||
    !fields(p,['basisDigest','planDigest','registryHash','stepId','owner','variant','inputDigest','calculatorVersion','sourceReceipts','locator'])))
   return 'FAIL';
  const frozenArgs=expected.checks.filter(c=>c.path==='answer.calculation.kind'||c.path==='answer.calculation.input'||
    c.path.startsWith('answer.calculation.input.'));
  if(evaluateChecks({answer},frozenArgs,{orderedPointValues:true}).length)return 'FAIL';
  verifiedResult?.(entry.owner,params,actual,expected);
  return 'PASS';
}
