/** Weak-model wire only. The canonical Intent, compiler, authorisation and
 * receipt values retain their own schemas. */
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {namedReadEvidence} from '../../../packages/analyzer/src/next/read-filters.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import type {CompletionInput} from './assistant-workflow.ts';

type ObjectValue=Record<string,unknown>;
type Schema={type?:string;enum?:unknown[];properties?:Record<string,Schema>;required?:string[];additionalProperties?:boolean;items?:Schema;anyOf?:Schema[]};
const object=(value:unknown):value is ObjectValue=>!!value&&typeof value==='object'&&!Array.isArray(value);
const own=Object.hasOwn;
export const compactUnderstandingProtocol='cashneuro-understanding-compact/1' as const;
const neutralPresentation={format:'auto',detail:'normal'};
const newBinding={mode:'new'};
const neutralRead={grouping:null,comparison:null,conditions:[],options:{}};
const graphDefaults={after:[],bindings:[]};
const engineFields=new Set(['version','action','binding','parameters','presentation','payload']);

function permits(schema:Schema|undefined,value:unknown){
 if(!schema)return false;
 try{assertClosedSchema(value,schema);return true;}catch{return false;}
}
function project(node:Schema):Schema{
 if(node.anyOf)return {...node,anyOf:node.anyOf.flatMap(branch=>{const projected=project(branch);return projected.anyOf&&Object.keys(projected).length===1?projected.anyOf:[projected];})};
 if(node.items)return {...node,items:project(node.items)};
 if(!node.properties)return node;
 const properties=Object.fromEntries(Object.entries(node.properties).map(([key,value])=>[key,project(value)]));
 if(properties.version?.enum?.[0]===intentVersion&&properties.action&&properties.parameters){
  const payload=node.properties.parameters!;
  const variants=payload.anyOf??[payload];
  const fixed:Record<string,Schema>={action:properties.action};
  const required=['action'];
  if(properties.binding){
   fixed.binding=properties.binding;
   if(!permits(node.properties.binding,newBinding))required.push('binding');
  }
  if(properties.presentation){
   fixed.presentation=properties.presentation;
   if(!permits(node.properties.presentation,neutralPresentation))required.push('presentation');
  }
  // Keep one consistent payload shape for an action with reserved names
  // (for example the merge and delete verbs inside a proposal).
  if(variants.some(variant=>variant.type!=='object'||!variant.properties||Object.keys(variant.properties).some(key=>engineFields.has(key))))
   return {type:'object',additionalProperties:false,properties:{...fixed,payload:project(payload)},required:[...required,'payload']};
  const frames=variants.map(variant=>{
   const params=project(variant);
   const defaults=properties.action!.enum?.[0]==='read'?neutralRead:{};
   const keys=(params.required??[]).filter(key=>!own(defaults,key)||!permits(variant.properties?.[key],defaults[key as keyof typeof defaults]));
   return {...params,properties:{...params.properties,...fixed},required:[...required,...keys]};
  });
  return frames.length===1?frames[0]!:{anyOf:frames};
 }
 if(properties.intent&&properties.key&&properties.after&&properties.bindings){
  return {...node,properties,required:node.required?.filter(key=>!own(graphDefaults,key)||!permits(node.properties?.[key],[]))};
 }
 return {...node,properties};
}

export function compactUnderstandingCall(call:CompletionInput):CompletionInput{
 // Existing specialised prompts give semantic selection and evidence rules.
 // Keep them, correcting the layout sentences that describe the old wire.
 const prompt=call.prompt.split('\n').filter(line=>!line.startsWith('Внешний объект имеет ровно два ключа.')).map(line=>
  line.startsWith('Реестр дополнительных чистых расчётов.')?
   'Выбирай calculator по смыслу. Используй только его поля из реестра и дословные цитаты. Пропущенные значения уточнит сервер. Деньги и годовые проценты — строки, месяцы — целые числа, даты — ISO. Не выдумывай договор, ставку, комиссии, штрафы и страховку; отделяй остатки от денежных потоков.':
   line
  .replace(/У финансового intent ровно version, action, binding, parameters, presentation(?:; version="cashneuro-intent-prototype\/1")?\. ?/gu,'')
  .replace(/intent\.parameters/gu,'intent')
  .replace(/в parameters\b/gu,'в intent')
  .replace(/\bparameters\./gu,'')
  .replace(/, options=\{\} при отсутствии изменений/gu,'')
 ).join('\n');
 return {...call,protocol:compactUnderstandingProtocol,schema:project(call.schema as Schema),
  prompt:prompt+'\nВерни relevance и intent. Поля действия плоские, кроме явного payload в схеме. Пропущенные binding и presentation означают new и auto/normal. Сохраняй явные ссылки, сбросы, нули, отрицания и связи after/bindings.'};

}

export type WireNormalization='compact_wire_v1'|'wire_layout_v1'|'source_wordform_v1'|'source_amount_bound_v1';
export type WireIssue='wire_conflict'|'wire_structure';
type Normalized={value:unknown;normalizations:WireNormalization[];issue?:WireIssue};
class InvalidWire extends TypeError{constructor(readonly issue:WireIssue){super(issue);}}

export function normalizeUnderstandingWire(value:unknown,env:Environment):Normalized{
 const changes=new Set<WireNormalization>();
 const invalid=(issue:WireIssue):never=>{throw new InvalidWire(issue);};
 const frame=(raw:unknown,depth:number):ObjectValue=>{
  if(depth>4||!object(raw)||typeof raw.action!=='string')return invalid('wire_structure');
  const {version,action,binding,presentation,...rest}=raw;
  const legacy=own(raw,'version')||own(raw,'parameters');
  if(legacy&&(!object(rest.parameters)||own(raw,'version')&&version!==intentVersion))return invalid('wire_structure');
  let params:ObjectValue;
  if(legacy){
   const {parameters,...other}=rest;
   params={...parameters as ObjectValue};
   if(!own(raw,'version'))changes.add('wire_layout_v1');
   for(const [key,data] of Object.entries(other)){
    if(action!=='read'||key!=='rowSelection'&&key!=='groupFilter')return invalid('wire_structure');
    if(own(params,key))return invalid('wire_conflict');
    params[key]=data;
    changes.add('wire_layout_v1');
   }
  }else{
   if(own(rest,'payload')){
    if(Object.keys(rest).length!==1||!object(rest.payload))return invalid('wire_conflict');
    params={...rest.payload};
   }else params={...rest};
   changes.add('compact_wire_v1');
  }
  let display=own(raw,'presentation')?presentation:neutralPresentation;
  if(action==='read'){
   if(legacy&&Object.keys(neutralRead).some(key=>!own(params,key)))changes.add('wire_layout_v1');
   params={...neutralRead,...params};
   if(object(params.options)&&(own(params.options,'format')||own(params.options,'detail'))){
    if(own(raw,'presentation')&&!object(presentation))return invalid('wire_conflict');
    const {format,detail,...options}=params.options;
    const picked={...(own(params.options,'format')?{format}:{}),...(own(params.options,'detail')?{detail}:{})};
    const supplied=object(presentation)?presentation:{};
    if(Object.entries(picked).some(([key,val])=>own(supplied,key)&&supplied[key]!==val))return invalid('wire_conflict');
    display={...neutralPresentation,...picked,...supplied};params.options=options;
    changes.add('wire_layout_v1');
   }
   const recover=(entry:unknown,row=false)=>{
    if(!object(entry)||typeof entry.field!=='string'||typeof entry.expression!=='string'||!row&&entry.op!=='set')return entry;
    if(row&&(entry.negated!==false||typeof entry.quote!=='string'||entry.quote!==entry.expression))return entry;
    const exact=namedReadEvidence(entry.field,entry.expression,env);
    if(!exact||exact===entry.expression)return entry;
    changes.add('source_wordform_v1');
    return {...entry,expression:exact,...(row?{quote:exact}:{})};
   };
   if(Array.isArray(params.conditions))params.conditions=params.conditions.map(edit=>recover(edit));
   if(object(params.rowSelection)&&Array.isArray(params.rowSelection.anyOf)){
    params.rowSelection={...params.rowSelection,anyOf:params.rowSelection.anyOf.map(branch=>Array.isArray(branch)?branch.map(edit=>recover(edit,true)):branch)};
   }
  }
  if(action==='report'&&Array.isArray(params.steps)){
   params.steps=params.steps.map(step=>{
    if(!object(step))return step;
    return {...graphDefaults,...step,intent:frame(step.intent,depth+1)};
   });
  }
  return {version:intentVersion,action,binding:own(raw,'binding')?binding:newBinding,parameters:params,presentation:display};
 };
 if(!object(value)||!(value.relevance==='financial'||value.relevance==='adjacent')||!own(value,'intent'))return {value,normalizations:[]};
 // Preserve all envelope keys. The strict parser still rejects unknown keys.
 try{return {value:{...value,intent:frame(value.intent,0)},normalizations:[...changes]};}
 catch(error){if(error instanceof InvalidWire)return {value,normalizations:[],issue:error.issue};throw error;}
}

const repairGuidance={
 wire_conflict:'Условие или представление задано дважды разными способами. Используй единственное место для каждого поля. Если исходная фраза неоднозначна, запроси уточнение.',
 wire_structure:'Структура не прошла проверку. Следуй выбранной ветке схемы. Помещай rowSelection и groupFilter на уровень полей действия read.',
 invalid_wire:'Верни один завершённый JSON по схеме, без текста или ограждения Markdown. Сохрани только предусмотренные схемой поля.',
 period_evidence:'Проверь календарные границы: повтори указанный пользователем период, включая явный год и роль даты. Сохрани разные периоды разных частей.',
 composition_coverage:'Перечисли все запрошенные части, их источники, отдельные условия и зависимости. Если нельзя установить базу расчёта, уточни её.',
 missing_evidence:'Подтверди каждое условие фрагментом исходного вопроса. Сохрани отрицание, пересечение или альтернативу, не добавляй неподтверждённое.',
 weak_semantic_contradiction:'Заново сверь действие, область выборки и каждую связь с исходным вопросом. Сохрани все независимо заданные ограничения.',
 weak_truncation:'Предыдущий ответ был обрезан. Верни короткий и завершённый JSON, опусти необязательные технические поля и сохрани все части.',
} as const;
export function weakRepairInstruction(reason:string|undefined,detail:string|undefined){
 const key=detail??reason;
 const guidance=key&&Object.hasOwn(repairGuidance,key)?repairGuidance[key as keyof typeof repairGuidance]:repairGuidance.invalid_wire;
 return '\nПовторный разбор исходной задачи. '+guidance;
}
