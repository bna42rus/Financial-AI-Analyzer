/** Hypothetical alternatives share the same executable formula registry,
 * authenticated graph, scalar role decoder and domain-error semantics.
 * Never extract a private ledger/goal/registry-bound result as free inputs. */
import {calculatorCapabilities,calculatorRublesMinor,parseCalculatorInput} from '../calculators.ts';
import type {CalculatorInput} from '../calculators.ts';
import {resolveScalarClarification} from './clarification-scalars.ts';
import type {ScalarEdit} from './clarification-scalars.ts';
import {foldSource} from './source-literals.ts';
import {scenarioCriteriaFromPhrase} from './fresh-scenarios.ts';
import type {ScenarioCriterionSelection} from './fresh-scenarios.ts';
import {intentVersion} from './intent.ts';
import type {Intent,SimpleIntent,CalculationParameters,Presentation} from './intent.ts';
import type {State,StoredTask,CompositionSection} from './tasks.ts';
import type {SavedCompositionGraph} from './composition-revision.ts';
const presentation:Presentation={format:'auto',detail:'normal'};
const pure=(input:CalculatorInput)=>input.kind!=='cashflow_calendar'||!('registrySelection'in input);
function checkedInput(input:CalculatorInput):CalculatorInput|null{
 try{return pure(input)?parseCalculatorInput(input):null;}catch{return null;}
}
export function independentScenario(task:StoredTask):CalculatorInput|null{
 if(task.kind==='calculation'&&!task.goal&&!task.obligationSource&&!task.unresolvedFields?.length&&task.input.registrySelection===undefined&&(task.calculator!=='cashflow_calendar'||task.scenarioOrigin==='manual'))
  return checkedInput({...task.input,kind:task.calculator} as CalculatorInput);
 if(task.kind==='loan'&&!task.goal&&!task.unresolvedFields?.length&&task.results.length===1)return checkedInput(task.results[0]!.input);
 return null;
}
export function graphScenarioInputs(graph:SavedCompositionGraph):CalculatorInput[]|null{
 if(!graph.alternatives||graph.sections.length<2||graph.sections.length>5)return null;
 const inputs:CalculatorInput[]=[];
 for(const s of graph.sections){
  const input=s.kind==='calculation'&&!s.obligationSource?s.input:s.kind==='loan'&&s.inputs.length===1?s.inputs[0]!:null;
  if(!input||!pure(input))return null;
  // Domain-invalid inputs (e.g. negative amortization) are retained by the
  // graph for repair. Structural shape was already checked by the compiler.
  inputs.push(structuredClone(input));
 }
 return inputs;
}
export function savedScenarioInputs(task:StoredTask):CalculatorInput[]|null{
 if(task.kind==='composed_report'&&task.graph)return graphScenarioInputs(task.graph);
 if(task.kind==='loan'&&!task.goal&&task.results.length>=2&&task.results.length<=6)
  return task.results.map(r=>structuredClone(r.input));
 if(task.kind==='deposit_comparison'||task.kind==='calculation_comparison'&&!task.goal)
  return task.variantInputs?.length&&task.variantInputs.length<=6?structuredClone(task.variantInputs):null;
 return null;
}
/** Money/rates differing only in decimal spelling do not create alternatives.
 * Stable keys ignore object insertion order, not ordered schedule events. */
export function scenarioKey(input:CalculatorInput):string{
 const normalize=(value:unknown,key=''):unknown=>{
  if(Array.isArray(value))return value.map(v=>normalize(v));
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,normalize(v,k)]));
  if(typeof value==='string'&&/(?:Rubles|Percent)$|^percent$/u.test(key)){
   try{const negative=value.startsWith('-'),n=BigInt(calculatorRublesMinor(negative?value.slice(1):value));return String(negative?-n:n);}catch{/* exact identity for nonstandard fields */}
  }
  return value;
 };
 const complete=input.kind==='deposit'?{...input,monthlyAdditionRubles:input.monthlyAdditionRubles??'0'}:input.kind==='loan'?{...input,prepayments:input.prepayments??[],rateChanges:input.rateChanges??[]}:input;
 return JSON.stringify(normalize(complete));
}
export type ScenarioRequest=
 {kind:'branch';bodies:string[]}|{kind:'revise';index:number|null;body:string}|{kind:'revise_many';changes:{index:number;body:string}[]}|{kind:'select';index:number;body:string}|{kind:'recent';count:number;criterion?:ScenarioCriterionSelection}|{kind:'rank';criterion:ScenarioCriterionSelection|null};
function ordinal(raw:string):number{
 const words:Record<string,number>={первый:1,второй:2,третий:3,четвертый:4,пятый:5,шестой:6,два:2,три:3,четыре:4,пять:5};
 return Object.hasOwn(words,raw)?words[raw]!:Number(raw);
}
/** Numbered variants are explicit boundaries, not positional money roles.
 * Unlabelled alternatives use semicolons, labelled ones may also contain
 * semicolons between their own fields. Reject gaps and duplicate numbers. */
function labelledVariants(body:string):{index:number;body:string}[]|null{
 const matches=[...body.matchAll(/(?:^|;\s*)(?:вариант|сценарий)\s+(\d+)\s*:\s*/gu)];
 if(!matches.length||matches[0]!.index!==0)return null;
 const parts=matches.map((m,i)=>({index:Number(m[1])-1,body:body.slice(m.index!+m[0].length,matches[i+1]?.index??body.length).trim()}));
 return parts.every(p=>Number.isSafeInteger(p.index)&&p.index>=0&&p.index<6&&p.body)&&new Set(parts.map(p=>p.index)).size===parts.length?parts:null;
}
export function scenarioRequest(question:string):ScenarioRequest|null{
 const q=foldSource(question).replace(/^без ии[.!?;,:]\s*/u,'').replace(/[.!?]+$/u,'');
 const branch=/^(?:сравни(?:те)?|рассчитай(?:те)?|посчитай(?:те)?) (?:(два|три|четыре|пять|[2-5]) )?(?:новые )?(?:вариант[аы]|вариантов|сценари[яи]|сценариев)(?: (?:на основе (?:текущего|предыдущего) расчета|с прежними условиями))?\s*:\s*(.+)$/u.exec(q);
 if(branch){
  if(q.length>1000)return {kind:'branch',bodies:[]};
  const text=branch[2]!,labelled=labelledVariants(text),hasLabels=/(?:^|;\s*)(?:вариант|сценарий)\s+\d+\s*:/u.test(text);
  const bodies=hasLabels?labelled&&labelled.every((p,i)=>p.index===i)?labelled.map(p=>p.body):[]:text.split(/\s*;\s*/u);
  return {kind:'branch',bodies:branch[1]&&ordinal(branch[1])!==bodies.length?[]:bodies};
 }
 const many=/^(?:пересчитай(?:те)?|измени(?:те)?|исправь(?:те)?|поменяй(?:те)?)\s+(?:варианты|сценарии)\s*:\s*(.+)$/u.exec(q);
 if(many)return {kind:'revise_many',changes:q.length<=1000?labelledVariants(many[1]!)??[]:[]};
 const rev=/^(?:пересчитай(?:те)?|измени(?:те)?|исправь(?:те)?|поменяй(?:те)?)\s+(?:все (?:варианты|сценарии)|(?:в )?(?:вариант(?:е)?|сценарий|сценарии)\s+(\d+))\s*:\s*(.+)$/u.exec(q);
 if(rev)return {kind:'revise',index:rev[1]?Number(rev[1])-1:null,body:q.length<=1000?rev[2]! :''};
 const select=/^(?:выбери(?:те)?|возьми(?:те)?|покажи(?:те)?|пересчитай(?:те)?)\s+(?:(?:(?:вариант|сценарий)\s+(\d+))|(?:(первый|второй|третий|четвертый|пятый|шестой)\s+(?:вариант|сценарий)))(?: отдельно)?(?:\s*:\s*(.+))?$/u.exec(q);
 if(select)return {kind:'select',index:q.length<=1000?ordinal(select[1]??select[2]!)-1:-1,body:select[3]??''};
 const ranking=/^сравни(?:те)? (?:эти |сохраненные )?(?:варианты|сценарии) (по [^:]+)$/u.exec(q);
 if(ranking)return {kind:'rank',criterion:scenarioCriteriaFromPhrase(ranking[1]!)};
 const recent=/^сравни(?:те)? (?:последние (два|три|четыре|пять|[2-5])|(два|три|четыре|пять|[2-5]) последних) (?:расчета|расчетов|сценария|сценариев)(?: (по [^:]+)| без выбора победителя)?$/u.exec(q);
 if(!recent)return null;
 const criterion=recent[3]?scenarioCriteriaFromPhrase(recent[3]):null;
 if(recent[3]&&!criterion)return {kind:'rank',criterion:null};
 return {kind:'recent',count:ordinal(recent[1]??recent[2]!),...(criterion?{criterion}:{})};
}
type Change={input:CalculatorInput;edits:ScalarEdit[]};
function change(input:CalculatorInput,body:string,quote:string):Change|null{
 const fields=Object.keys(calculatorCapabilities.find(c=>c.kind===input.kind)?.schema.properties??{}).filter(f=>f!=='kind'&&f!=='registrySelection');
 const proof=resolveScalarClarification('измени '+body,fields,[],input as unknown as Record<string,unknown>,input.kind);
 if(proof.kind!=='resolved'||!proof.edits.length)return null;
 const next={...structuredClone(input),...Object.fromEntries(proof.edits.map(e=>[e.field,e.value]))};
 try{
  const parsed=parseCalculatorInput(next);
  return pure(parsed)?{input:parsed,edits:proof.edits.map(e=>({...e,quote}))}:null;
 }catch{return null;}
}
function calculateIntent(input:CalculatorInput,edits:ScalarEdit[],handle:string|null):SimpleIntent{
 return {version:intentVersion,action:'calculate',binding:handle?{mode:'reference',handle,conditions:'pin'}:{mode:'new'},parameters:{calculator:input.kind,edits} as CalculationParameters,presentation};
}
type GroupPlan={kind:'group';inputs:CalculatorInput[];intent:Intent;parent:string|null;edited:number[];revision:boolean;criterion?:ScenarioCriterionSelection};
type SelectionPlan={kind:'selection';input:CalculatorInput;intent:Intent;parent:string};
export type ScenarioPlan=GroupPlan|SelectionPlan|{kind:'conflict'};
/** A local proof is rebuilt on compilation. No model is trusted to supply
 * inherited values, omitted edits, extra variants, or arbitrary references. */
export function scenarioPlan(state:State,question:string):ScenarioPlan|null{
 const req=scenarioRequest(question);
 if(!req)return null;
 const conflict:ScenarioPlan={kind:'conflict'};
 if(state.pending||state.running)return conflict;
 const active=state.history.find(t=>t.handle===state.active);
 const quote=question.trim();
 if(req.kind==='recent'){
  const recent=state.history.slice(-req.count),inputs=recent.map(independentScenario);
  if(recent.length!==req.count||recent.at(-1)?.handle!==state.active||inputs.some(i=>!i))return conflict;
  const complete=inputs as CalculatorInput[];
  if(new Set(complete.map(scenarioKey)).size!==complete.length)return conflict;
  const intent:Intent={version:intentVersion,action:'report',binding:{mode:'new'},presentation,parameters:{steps:complete.map((input,i)=>({key:'v'+(i+1),after:[],bindings:[],intent:calculateIntent(input,[],recent[i]!.handle)}))}};
  return {kind:'group',inputs:complete,intent,parent:state.active,edited:[],revision:false,...(req.criterion?{criterion:req.criterion}:{})};
 }
 if(req.kind==='branch'){
  const source=active&&independentScenario(active);
  if(!source||req.bodies.length<2||req.bodies.length>5||req.bodies.some(b=>!b))return conflict;
  const changed=req.bodies.map(body=>change(source,body,quote));
  if(changed.some(c=>!c))return conflict;
  const variants=changed as Change[],inputs=variants.map(c=>c.input);
  if(new Set(inputs.map(scenarioKey)).size!==inputs.length)return conflict;
  const intent:Intent={version:intentVersion,action:'report',binding:{mode:'new'},presentation,parameters:{steps:variants.map((c,i)=>({key:'v'+(i+1),after:[],bindings:[],intent:calculateIntent(c.input,c.edits,active.handle)}))}};
  return {kind:'group',inputs,intent,parent:active.handle,edited:[],revision:false};
 }
 if(req.kind==='rank'){
  if(!active||!req.criterion||state.failedComposition?.graph.alternatives)return conflict;
  const inputs=savedScenarioInputs(active);
  if(!inputs||inputs.length<2||inputs.length>5)return conflict;
  const intent:Intent={version:intentVersion,action:'report',binding:{mode:'new'},presentation,parameters:{steps:inputs.map((input,i)=>({key:'v'+(i+1),after:[],bindings:[],intent:calculateIntent(input,[],active.handle+'_v'+(i+1))}))}};
  return {kind:'group',inputs,intent,parent:active.handle,edited:[],revision:false,criterion:req.criterion};
 }
 const failed=state.failedComposition?.graph.alternatives&&(req.kind==='revise'||req.kind==='revise_many')?graphScenarioInputs(state.failedComposition.graph):null;
 const source=failed??(active?savedScenarioInputs(active):null);
 if(!source)return conflict;
 if(req.kind==='revise_many'?req.changes.length<2||req.changes.some(c=>c.index>=source.length):req.index!==null&&(req.index<0||!Number.isSafeInteger(req.index)||req.index>=source.length))return conflict;
 if(req.kind==='select'){
  if(!active)return conflict;
  const original=source[req.index]!,c=req.body?change(original,req.body,quote):{input:scenarioVariant(active,req.index),edits:[]};
  if(!c?.input)return conflict;
  return {kind:'selection',input:c.input,intent:calculateIntent(c.input,c.edits,active.handle+'_v'+(req.index+1)),parent:active.handle};
 }
 if(source.length>5)return conflict;
 const variants=source.map((input,i)=>{
  const body=req.kind==='revise_many'?req.changes.find(c=>c.index===i)?.body:req.index===null||req.index===i?req.body:undefined;
  return body!==undefined?change(input,body,quote):{input:structuredClone(input),edits:[]};
 });
 if(variants.some(c=>!c))return conflict;
 const changes=variants as Change[],inputs=changes.map(c=>c.input);
 if(new Set(inputs.map(scenarioKey)).size!==inputs.length)return conflict;
 const parent=failed?null:active?.handle??null;
 const intent:Intent={version:intentVersion,action:'report',binding:{mode:'new'},presentation,parameters:{steps:changes.map((c,i)=>({key:'v'+(i+1),after:[],bindings:[],intent:calculateIntent(c.input,c.edits,parent?parent+'_v'+(i+1):null)}))}};
 const criterion=failed?state.failedComposition?.graph.scenarioCriterion:active?.kind==='composed_report'?active.graph?.scenarioCriterion:undefined;
 return {kind:'group',inputs,intent,parent,edited:changes.flatMap((c,i)=>c.edits.length?[i+1]:[]),revision:true,...(criterion?{criterion}:{})};
}
export function scenarioSections(inputs:readonly CalculatorInput[]):CompositionSection[]{
 return inputs.map((input,i)=>input.kind==='loan'?{key:'v'+(i+1),kind:'loan',inputs:[structuredClone(input)],presentation}:{key:'v'+(i+1),kind:'calculation',input:structuredClone(input),presentation});
}
/** Keep the prior group intact; only successful exact snapshots are made
 * addressable by the general reference compiler. */
export function scenarioVariant(task:StoredTask,index:number):CalculatorInput|null{
 const inputs=savedScenarioInputs(task);
 if(!inputs||!inputs[index])return null;
 if(task.kind==='composed_report'&&task.graph?.errors.some(e=>e.key===task.graph!.sections[index]?.key))return null;
 return checkedInput(inputs[index]!);
}
