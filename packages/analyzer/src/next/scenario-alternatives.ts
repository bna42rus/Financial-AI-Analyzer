/** Hypothetical alternatives share the same executable formula registry,
 * authenticated graph, scalar role decoder and domain-error semantics.
 * Never extract a private ledger/goal/registry-bound result as free inputs. */
import {calculatorCapabilities,calculatorRublesMinor,parseCalculatorInput} from '../calculators.ts';
import type {CalculatorInput} from '../calculators.ts';
import {resolveContextEdits,structuredEditSignal} from './local-calculators.ts';
import type {ContextEdit} from './local-calculators.ts';
import {sourceCompositionSignal} from './independent-composition.ts';
import {foldSource} from './source-literals.ts';
import {scenarioCriteriaFromPhrase,localFreshChild} from './fresh-scenarios.ts';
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
 {kind:'branch';bodies:string[]}|{kind:'revise';index:number|null;body:string}|{kind:'revise_many';changes:{index:number;body:string}[]}|{kind:'select';index:number;body:string}|{kind:'recent';count:number;criterion?:ScenarioCriterionSelection}|{kind:'rank';criterion:ScenarioCriterionSelection|null}|{kind:'append';index:number|null;body:string}|{kind:'remove';indexes:number[]}|{kind:'restore';handle:string|null;group:boolean;abandon:boolean};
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
 const restore=/^(отмени уточнение и )?(?:вернись|верни меня|возвращайся) к (?:(?:предыдущему|прошлому|прежнему) )?(сравнению|расчету)(?: (t[1-9]\d*))?$/u.exec(q);
 if(restore)return {kind:'restore',handle:restore[3]??null,group:restore[2]==='сравнению',abandon:!!restore[1]};
 const append=/^(?:добавь(?:те)?|включи(?:те)?) (?:в сравнение )?(?:еще |новый )?(?:вариант|сценарий)(?: на основе (?:варианта|сценария) (\d+))?\s*:\s*(.+)$/u.exec(q);
 if(append)return {kind:'append',index:append[1]?Number(append[1])-1:null,body:q.length<=1000?append[2]! :''};
 const remove=/^(?:исключи(?:те)?|убери(?:те)?|удали(?:те)?) (?:из сравнения )?(?:вариант(?:ы)?|сценари[йи])\s+(\d+(?:(?:\s*,\s*|\s+и\s+)\d+)*)(?: из сравнения)?$/u.exec(q);
 if(remove)return {kind:'remove',indexes:remove[1]!.split(/\s*,\s*|\s+и\s+/u).map(n=>Number(n)-1)};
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
 // Price, liquidity, goal horizon etc. already have independent comparable
 // descriptors. Reuse those descriptors rather than guessing a common unit
 // or mapping a word like "лучше" to an unrelated higher number.
 const rankedPair=/^(?:сравни(?:те)?|сопоставь(?:те)?) (?:эти |оба |два предыдущих |последние два )(?:варианта|сценария|варианты|сценарии) (по [^.!?;,]+?)(?:[.!?;,] ?(?:какая разница|сколько составляет разница|покажи разницу)| и (?:на сколько|покажи разницу))$/u.exec(q);
 if(rankedPair)return {kind:'rank',criterion:scenarioCriteriaFromPhrase(rankedPair[1]!)};
 const ranking=/^сравни(?:те)? (?:эти |сохраненные )?(?:варианты|сценарии) (по [^:]+)$/u.exec(q);
 if(ranking)return {kind:'rank',criterion:scenarioCriteriaFromPhrase(ranking[1]!)};
 const recent=/^сравни(?:те)? (?:последние (два|три|четыре|пять|[2-5])|(два|три|четыре|пять|[2-5]) последних) (?:расчета|расчетов|сценария|сценариев)(?: (по [^:]+)| без выбора победителя)?$/u.exec(q);
 if(!recent)return null;
 const criterion=recent[3]?scenarioCriteriaFromPhrase(recent[3]):null;
 if(recent[3]&&!criterion)return {kind:'rank',criterion:null};
 return {kind:'recent',count:ordinal(recent[1]??recent[2]!),...(criterion?{criterion}:{})};
}
type Change={input:CalculatorInput;edits:ContextEdit[]};
/** A scenario revision must not silently execute or discard another
 * financial action, especially a request to modify the actual ledger.
 * Structured list edits address elements, not the user's saved records. */
function incompatibleScenarioAction(body:string){
 const q=foldSource(body).replace(/"[^"]*"|'[^']*'/gu,' ');
 return /(?:^|[;,.]\s*|\s(?:и|затем|а также|потом)\s+)(?:удали|исключи|включи|объедини|назначь|перенеси|скрой|сохрани|создай|пометь|измени|поменяй|исправь)\p{L}*\s+(?:(?:все|эти|выбранные|старые|найденные|новые)\s+)?(?:операци|транзакци|категори|подкатегори|контрагент|правил|счет|бюджет|реестр)\p{L}*(?!\p{L})/u.test(q)||sourceCompositionSignal(body);
}
function inputEditProof(input:CalculatorInput,body:string):ReturnType<typeof resolveContextEdits>{
 if(incompatibleScenarioAction(body))return {kind:'conflict'};
 const fields=Object.keys(calculatorCapabilities.find(c=>c.kind===input.kind)?.schema.properties??{}).filter(f=>f!=='kind'&&f!=='registrySelection');
 return resolveContextEdits(input.kind,structuredEditSignal(body)?body:'измени '+body,fields,[],input as unknown as Record<string,unknown>);
}
function change(input:CalculatorInput,body:string,quote:string):Change|null{
 const proof=inputEditProof(input,body);
 if(proof.kind!=='resolved'||!proof.edits.length)return null;
 const next={...structuredClone(input),...Object.fromEntries(proof.edits.map(e=>[e.field,e.value]))};
 try{
  const parsed=parseCalculatorInput(next);
  return pure(parsed)?{input:parsed,edits:proof.edits.map(e=>({...e,quote}))}:null;
 }catch{return null;}
}
function calculateIntent(input:CalculatorInput,edits:ContextEdit[],handle:string|null):SimpleIntent{
 return {version:intentVersion,action:'calculate',binding:handle?{mode:'reference',handle,conditions:'pin'}:{mode:'new'},parameters:{calculator:input.kind,edits} as CalculationParameters,presentation};
}
type GroupPlan={kind:'group';inputs:CalculatorInput[];intent:Intent;parent:string|null;edited:number[];revision:boolean;criterion?:ScenarioCriterionSelection;collection?:{kind:'append'|'remove'|'restore';previousCount:number;removed?:number[]}};
type SelectionPlan={kind:'selection';input:CalculatorInput;intent:Intent;parent:string};
export type ScenarioPlan=GroupPlan|SelectionPlan|{kind:'conflict'};
/** A local proof is rebuilt on compilation. No model is trusted to supply
 * inherited values, omitted edits, extra variants, or arbitrary references. */
export function scenarioPlan(state:State,question:string):ScenarioPlan|null{
 const req=scenarioRequest(question);
 if(!req)return null;
 const conflict:ScenarioPlan={kind:'conflict'};
 if(state.running||state.pending&&!(req.kind==='restore'&&req.abandon))return conflict;
 const active=state.history.find(t=>t.handle===state.active);
 const quote=question.trim();
 if(req.kind==='restore'){
  const eligible=(t:StoredTask)=>req.group?!!savedScenarioInputs(t):!!independentScenario(t);
  const source=req.handle?state.history.find(t=>t.handle===req.handle&&eligible(t)):state.history.filter(t=>(t.handle!==state.active||!!state.pending)&&eligible(t)).at(-1);
  if(!source||source.handle===state.active&&!state.pending)return conflict;
  if(!req.group){const input=independentScenario(source);return input?{kind:'selection',input,intent:calculateIntent(input,[],source.handle),parent:source.handle}:conflict;}
  const inputs=savedScenarioInputs(source);
  if(!inputs||inputs.length<2||inputs.length>5)return conflict;
  const criterion=source.kind==='composed_report'?source.graph?.scenarioCriterion:undefined;
  const intent:Intent={version:intentVersion,action:'report',binding:{mode:'new'},presentation,parameters:{steps:inputs.map((input,i)=>({key:'v'+(i+1),after:[],bindings:[],intent:calculateIntent(input,[],source.handle+'_v'+(i+1))}))}};
  return {kind:'group',inputs,intent,parent:source.handle,edited:[],revision:false,collection:{kind:'restore',previousCount:inputs.length},...(criterion?{criterion}:{})};
 }
 if(req.kind==='append'||req.kind==='remove'){
  // Explicit membership changes only affect the current independent set.
  // Failed plans are repaired first; never silently use an older group.
  const source=active&&savedScenarioInputs(active);
  if(!active||!source||source.length<2||source.length>5||state.failedComposition?.graph.alternatives)return conflict;
  const criterion=active.kind==='composed_report'?active.graph?.scenarioCriterion:undefined;
  const changes=source.map((input,i)=>({input,edits:[] as ContextEdit[],handle:active.handle+'_v'+(i+1)}));
  let removed:number[]|undefined;
  if(req.kind==='remove'){
   if(!req.indexes.length||new Set(req.indexes).size!==req.indexes.length||req.indexes.some(i=>!Number.isSafeInteger(i)||i<0||i>=source.length)||source.length-req.indexes.length<2)return conflict;
   removed=req.indexes.map(i=>i+1).sort((a,b)=>a-b);
   for(const i of [...req.indexes].sort((a,b)=>b-a))changes.splice(i,1);
  }else{
   if(source.length===5||!req.body)return conflict;
   if(req.index!==null){
    const original=source[req.index];if(!original)return conflict;
    const changed=change(original,req.body,quote);if(!changed)return conflict;
    changes.push({...changed,handle:active.handle+'_v'+(req.index+1)});
   }else{
    const child=localFreshChild(state,req.body);
    if(!child||child.parameters.edits.some(e=>e.op!=='set'||e.field==='registrySelection'))return conflict;
    const raw={kind:child.parameters.calculator,...Object.fromEntries(child.parameters.edits.flatMap(e=>e.op==='set'?[[e.field,e.value]]:[]))};
    const input=checkedInput(raw as CalculatorInput);if(!input)return conflict;
    changes.push({input,edits:child.parameters.edits.map(e=>({...e,quote})) as ContextEdit[],handle:''});
   }
  }
  const inputs=changes.map(c=>c.input);
  if(new Set(inputs.map(scenarioKey)).size!==inputs.length)return conflict;
  const intent:Intent={version:intentVersion,action:'report',binding:{mode:'new'},presentation,parameters:{steps:changes.map((c,i)=>({key:'v'+(i+1),after:[],bindings:[],intent:calculateIntent(c.input,c.edits,c.handle||null)}))}};
  return {kind:'group',inputs,intent,parent:active.handle,edited:[],revision:false,collection:{kind:req.kind,previousCount:source.length,...(removed?{removed}:{})},...(criterion?{criterion}:{})};
 }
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
  if(!inputs||inputs.length<2||inputs.length>5||/(?:оба|два предыдущих|последние два) (?:варианта|сценария)/iu.test(question)&&inputs.length!==2)return conflict;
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
 if(variants.some(c=>!c)){
  // A reviewed revision can cover several explicitly separated variants.
  // Never fall through after a known conflict or an invalid resolved patch.
  const targets=req.kind==='revise_many'?req.changes:req.index!==null?[{index:req.index,body:req.body}]:[];
  if(targets.length&&!failed&&active?.kind==='composed_report'&&active.graph?.alternatives&&targets.every(c=>variants[c.index]||inputEditProof(source[c.index]!,c.body).kind==='unrecognized')&&targets.some(c=>!variants[c.index]))return null;
  return conflict;
 }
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
