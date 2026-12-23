import {isDeepStrictEqual as same} from 'node:util';
import {calculateFinancial,type CalculatorResult} from '../../../packages/analyzer/src/calculators.ts';
import {resolveCalendarSchedules,supportsCalendarSchedule} from '../../../packages/analyzer/src/next/calendar-schedule-bindings.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {cashflowCalendarRuntimeSchema} from '../../../packages/analyzer/src/cashflow-calendar.ts';
import type {CompositionResult} from '../../../packages/analyzer/src/next/tasks.ts';
import {calendarRuntime,issuedCalendarChain,type CalendarChain} from './analyzer-recognition-calendar-chain.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {recognitionCalculatorDescriptors,recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {recognitionStepDescriptor,type RecognitionBinding,type SealedRecognitionPlan,type compileRecognitionPlan} from './analyzer-recognition-plan.ts';
import {putRecognitionBoundValue,type RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import {recognitionDigest,freezeRecognitionValue,type JsonValue,type JsonObject} from './analyzer-recognition-wire.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
type C=Parameters<typeof compileRecognitionPlan>[1];type R=RecognitionPlanPorts;type P=SealedRecognitionPlan;type Receipt=Awaited<ReturnType<R['invoke']>>;type F=Parameters<R['verifyOutput']>[0];type B=Parameters<R['verifyResultBinding']>[1];type S=Parameters<R['invoke']>[2];
type Ports=Pick<C,'verifyNode'|'verifyBinding'>&Pick<R,'invoke'|'verifyResult'|'verifyOutput'|'verifyIndependentOutput'|'verifyResultBinding'|'materialize'|'validateMaterialized'>;
const registry=new Map(recognitionCalculatorDescriptors()).get('cashflow_calendar')!.variants.find(v=>v.variant===calendarRuntime);
if(registry?.dispatch!=='calendar runtime'||!registry.input.fields?.scheduleAnchors)throw new Error('ANALYZER_CALENDAR_RUNTIME_MAPPING');
const defaultCalendar=recognitionNativeCalculator('cashflow_calendar')!;
export const recognitionCalendarPresentation=Object.freeze({...defaultCalendar,variant:calendarRuntime,render(r:CalculatorResult){
 if(r.kind!=='cashflow_calendar'||r.input.kind!=='cashflow_calendar')throw new Error('ANALYZER_CALENDAR_RESULT');
 return 'По введённому плану и рассчитанному графику. '+defaultCalendar.render(r);
}});
const fail=():never=>{throw new TypeError('ANALYZER_CALENDAR_SCHEDULE_UNVERIFIED');};
function wire(v:unknown,b:RecognitionWorkBudget):JsonValue{b.tick();if(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isSafeInteger(v))return v;
 if(Array.isArray(v))return v.map(x=>wire(x,b));if(v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype)return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,wire(x,b)]));return fail();}
/** The producer is run once. Structured receipts are request-local proofs,
 * not client-supplied rows or display facts usable as money. Only the exact
 * sealed owner/step/domain/consumer can obtain the witnessed native stream. */
export function calendarChainPorts(w:CalendarChain):Ports{
 if(!issuedCalendarChain(w,w.source))return fail();
 const live=(f:{requestId:string;sourceDigest:string;basisDigest:string})=>issuedCalendarChain(w,w.source)&&Object.keys(w.source.frame).every(k=>(f as unknown as JsonObject)[k]===(w.source.frame as unknown as JsonObject)[k]);
 const valid=(p:P)=>live(p)&&same(p.nodes,w.nodes)&&same(p.bindings,w.bindings)&&p.plan.steps.length===2&&!p.pruned.length&&!p.blocked.length;
 const find=(e:RecognitionBinding)=>w.bindings.findIndex(x=>same(x,e));
 const issued=new WeakMap<P,Map<string,{input:string;r:Receipt}>>(),checks=new WeakMap<Receipt,P>();
 const result=new WeakMap<P,CompositionResult>(),proofs=new WeakMap<P,Map<string,F>>(),and=new WeakMap<P,Map<string,string>>();
 const verified=(b:B,e:RecognitionBinding,p:P)=>{const a=proofs.get(p)?.get(e.output);return a&&valid(p)&&a.referenceEligible&&b.quality==='exact'&&
  b.producer===e.producer&&b.output===e.output&&b.basisDigest===p.basisDigest&&same(b,{...a,producer:e.producer,output:e.output,basisDigest:p.basisDigest});};
 const permitted=(e:RecognitionBinding,p:P)=>valid(p)&&find(e)>=0&&e.consumer==='t2'&&e.producer==='t1';
 const checked=(step:JsonObject,s:S,p:P)=>{
  if(!valid(p)||s.length!==(step.id==='t1'?0:w.bindings.length))return false;
  const sealed=p.plan.steps.find(x=>x.id===step.id);if(!sealed)return false;const copy=structuredClone(sealed);
  for(const [i,x] of s.entries()){if(!same(x.binding,w.bindings[i])||!verified(x.receipt,x.binding,p))return false;putRecognitionBoundValue(copy,x.binding.path,x.receipt.value);}
  return same(copy,step);
 };
 return {
  async verifyNode(n,d,f){return live(f)&&d.adapter==='calculator'&&d.key===recognitionExecutionKey(n)&&w.nodes.some(x=>same(x,n));},
  async verifyBinding(e,o,c,f){const i=find(e);return live(f)&&i>=0&&o.key===e.output&&o.type==='calendar_schedule'&&o.reference==='conditional'&&
   c.key===defaultCalendar.key&&supportsCalendarSchedule(w.upstream,w.anchors[i]!.fact);},
  async verifyResultBinding(e,r,d,p){return permitted(e,p)&&d.key===defaultCalendar.key&&!!verified(r,e,p);},
  async materialize(e,r,d,p){if(!permitted(e,p)||d.key!==defaultCalendar.key||!verified(r,e,p))return fail();
   return {value:r.value,basisDigest:p.basisDigest,receiptDigest:recognitionDigest(r)};},
  async validateMaterialized(step,d,s,p){if(!checked(step,s,p)||d.key!==step.operation)return false;let m=and.get(p);if(!m){m=new Map();and.set(p,m);}m.set(String(step.id),recognitionDigest(step));return true;},
  async invoke(step,d,s,p,budget){
   const id=String(step.id),idx=id==='t1'?0:1,sd=p.plan.steps.find(x=>x.id===id);if(!sd||!checked(step,s,p)||recognitionStepDescriptor(p,sd)!==d||and.get(p)?.get(id)!==recognitionDigest(step))return fail();
   const node=w.nodes[idx]!,out:Record<string,Receipt['outputs'][string]>={};
   let native:CalculatorResult;
   const emit=(status:'ok'|'unavailable')=>{const r:Receipt=freezeRecognitionValue({basisDigest:p.basisDigest,stepId:id,executionKey:d.key,status,outputs:out});
    let map=issued.get(p);if(!map){map=new Map();issued.set(p,map);}map.set(id,{input:recognitionDigest(step),r});return r;};
   if(id==='t1'){
    const a=w.upstream,raw=a.kind==='loan'?a.inputs[0]:a.kind==='calculation'?a.input:null;
    if(!raw||!['loan','deposit'].includes(raw.kind)||raw.kind!==d.owner||node.variant!=='registered')return fail();
    native=calculateFinancial(raw);if(!same(native.input,raw))return fail();
    const r:CompositionResult=native.kind==='loan'?{key:id,kind:'loan',results:[native]}:native.kind==='deposit'?{key:id,kind:'calculation',result:native}:fail();result.set(p,r);
   }else{
    const r=result.get(p);if(!r||id!=='t2'||d.owner!=='cashflow_calendar'||node.variant!==calendarRuntime)return fail();
    try{
     const raw={...w.raw,scheduleAnchors:[...w.anchors]};assertClosedSchema({...raw,entries:[]},cashflowCalendarRuntimeSchema);
     const final=resolveCalendarSchedules(raw,w.anchors.map(a=>({field:'entries',step:a.step,fact:a.fact})),[w.upstream],[r],new Set([r]));
     native=calculateFinancial(final.raw);if(native.kind!==d.owner)return fail();
    }catch(error){if(!(error instanceof TypeError)||!['TASK_COMPOSITION_VALUE_INVALID','TASK_COMPOSITION_FACT_UNAVAILABLE','CALCULATOR_INPUT_INVALID','TASK_WIRE_INVALID'].includes(error.message))throw error;
     out[recognitionResultKey]={quality:'unavailable',reason:'calendar_schedule_conditions_not_met'};return emit('unavailable');}
   }
   const v=wire(native,budget),provenance={basisDigest:p.basisDigest,planDigest:p.planDigest,registryHash:p.registryHash,stepId:id,owner:d.owner,variant:node.variant!,
    inputDigest:recognitionDigest(step),calculatorVersion:native.version,sourceReceipts:s.map(x=>recognitionDigest(x.receipt))};
   out[recognitionResultKey]={quality:'exact',type:'display_result',role:'display',value:v,referenceEligible:false,provenance:{...provenance,locator:'native_result'}};
   if(id==='t1')for(const [i,e] of w.bindings.entries()){const a=w.anchors[i]!,desc=d.outputs.find(k=>k.key===e.output);
    if(desc?.reference!=='conditional'||desc.type!=='calendar_schedule'||!supportsCalendarSchedule(w.upstream,a.fact))return fail();
    out[e.output]={quality:'exact',type:'calendar_schedule',role:a.fact,referenceEligible:true,
     value:{producer:id,fact:a.fact,nativeDigest:recognitionDigest(v)},provenance:{...provenance,locator:'verified_calendar_schedule',authority:'supportsCalendarSchedule_and_verified_execution_receipt'}};
   }
   return emit('ok');
  },
  async verifyResult(r,step,d,p){const a=issued.get(p)?.get(String(step.id));if(!valid(p)||!a||a.input!==recognitionDigest(step)||r.executionKey!==d.key||!same(a.r,r))return false;checks.set(r,p);return true;},
  async verifyOutput(f,o,r,d,p){if(checks.get(r)!==p||r.outputs[o.key]!==f||f.quality!=='exact'||f.type!==o.type||f.provenance.owner!==d.owner||f.provenance.basisDigest!==p.basisDigest)return false;
   if(o.key===recognitionResultKey)return !f.referenceEligible&&f.role==='display'&&f.provenance.locator==='native_result';
   if(!w.bindings.some(e=>e.producer===r.stepId&&e.output===o.key)||o.reference!=='conditional'||o.type!=='calendar_schedule'||!f.referenceEligible||
    f.provenance.authority!=='supportsCalendarSchedule_and_verified_execution_receipt')return false;
   let m=proofs.get(p);if(!m){m=new Map();proofs.set(p,m);}m.set(o.key,f);return true;},
  verifyIndependentOutput:async()=>false,
 };
}
