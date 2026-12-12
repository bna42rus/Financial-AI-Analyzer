/** Registered pure calculators are exposed from their executable registry.
 * The legacy wire remains immutable. No case-ID or question-template routing.
 * Provider affordances never replace the closed runtime parser or review. */
import {compactUnderstandingWireSchema} from './assistant-transport.ts';
import {deepSeekStrongPilotProfile} from './benchmark-transport.ts';
import {localChangeCapabilities} from '../../../packages/analyzer/src/next/change.ts';
import {registeredScenarioFacts} from '../../../packages/analyzer/src/next/composition-fact-registry.ts';
import {calculatorCapabilities,registeredExtensionCapabilities,standaloneInvestmentRuntimeCapabilities} from '../../../packages/analyzer/src/calculators.ts';
import {decisionMetadata} from '../../../packages/analyzer/src/next/decision-scenario-calculators.ts';
import {runtimeCalculationIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {understandingFamily} from './analyzer-next-contract.ts';
import {localLoanTerms} from '../../../packages/analyzer/src/local-plan.ts';
import {explicitNewTaskBody,sourceDependentCompositionSignal,independentActionClauses,maxCompositionSections,compositionReference} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {registryReferenceSignal} from '../../../packages/analyzer/src/obligations.ts';
import {scalarCorrectionSignal} from '../../../packages/analyzer/src/next/clarification-scalars.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import type {CompletionInput} from './assistant-workflow.ts';

type Schema={type?:string;enum?:unknown[];properties?:Record<string,Schema>;required?:string[];additionalProperties?:boolean;
 anyOf?:Schema[];items?:Schema;minItems?:number;maxItems?:number;[key:string]:unknown};
const action=(s:Schema)=>s.properties?.action?.enum?.[0];
const kind=(s:Schema)=>s.properties?.calculator?.enum?.[0];
const registeredKinds=new Set(registeredExtensionCapabilities.map(c=>c.kind));
const actionTemplate=runtimeCalculationIntentSchema as unknown as Schema;
const runtimeBranches=actionTemplate.properties!.parameters!.anyOf!;
function groupEdits(branch:Schema):Schema{
 const result=structuredClone(branch),items=result.properties!.edits!.items!;
 const grouped=new Map<string,Schema>();
 for(const e of items.anyOf??[]){
  const field=e.properties?.field;
  if(!field?.enum)continue;
  const key=JSON.stringify({...e,properties:{...e.properties,field:{...field,enum:[]}}});
  const old=grouped.get(key);
  if(old)old.properties!.field!.enum!.push(...field.enum);
  else grouped.set(key,e);
 }
 items.anyOf=[...grouped.values()];return result;
}
export function registeredCalculatorBranches(kinds:readonly string[]=[...registeredKinds]){
 return runtimeBranches.filter(b=>typeof kind(b)==='string'&&kinds.includes(String(kind(b)))&&registeredKinds.has(String(kind(b)))).map(groupEdits);
}
/** Model-only compact union: field types are grouped across registrations.
 * The server's runtimeCalculationIntentSchema still rejects any field or
 * value not declared for the selected calculator. No execution widening. */
export function compactRegisteredCalculatorBranch(kinds:readonly string[]=[...registeredKinds]):Schema|null{
 const branches=registeredCalculatorBranches(kinds);
 if(!branches.length)return null;
 const template=structuredClone(branches[0]!);
 template.properties!.calculator!.enum=branches.flatMap(b=>b.properties!.calculator!.enum??[]);
 const edits=template.properties!.edits!,groups=new Map<string,Schema>();
 for(const branch of branches)for(const e of branch.properties!.edits!.items!.anyOf??[]){
  const field=e.properties!.field!;
  const key=JSON.stringify({...e,properties:{...e.properties,field:{...field,enum:[]}}});
  const old=groups.get(key);
  if(old)old.properties!.field!.enum=[...new Set([...(old.properties!.field!.enum??[]),...(field.enum??[])])];
  else groups.set(key,structuredClone(e));
 }
 edits.items!.anyOf=[...groups.values()];return template;
}
export function registeredCalculatorCatalog(kinds:readonly string[]=[...registeredKinds]){
 return kinds.map(k=>{
  const meta=decisionMetadata(k);
  if(!meta)throw Error('ANALYZER_CAPABILITY_METADATA_MISSING:'+k);
  return k+' — '+meta.names.slice(0,2).join(' / ')+'. '+meta.guidance+' Поля: '+Object.entries(meta.fields).map(([field,labels])=>field+'='+labels[0]).join(', ')+'.';
 }).join('\n');
}
function financialIntent(schema:Schema){
 return schema.anyOf?.find(e=>e.properties?.relevance?.enum?.includes('financial'))?.properties?.intent;
}
function newBinding():Schema{return {type:'object',additionalProperties:false,required:['mode'],properties:{mode:{type:'string',enum:['new']}}};}
function exactPendingBinding(handle:string):Schema{return {type:'object',additionalProperties:false,required:['mode','clarification','option'],properties:{mode:{type:'string',enum:['answer']},clarification:{type:'string',enum:[handle]},option:{type:'null'}}};}
/** Full-field branch is retained for explicit corrections; otherwise only
 * missing required inputs are writable. Compiler independently rechecks it. */
function pendingBranch(kindName:string,input:ProviderInput){
 const pending=input.context.pending!,branch=registeredCalculatorBranches([kindName])[0];
 if(!branch)return null;
 const edits=branch.properties!.edits!;
 const correction=scalarCorrectionSignal(input.question);
 const missing=new Set(pending.missing);
 if(!correction&&!missing.has('calculation_conditions')){
  edits.items!.anyOf=edits.items!.anyOf!.flatMap(e=>{
   if(e.properties?.op?.enum?.[0]!=='set')return [];
   const fields=e.properties.field?.enum?.filter(f=>typeof f==='string'&&missing.has(f))??[];
   return fields.length?[{...e,properties:{...e.properties,field:{...e.properties.field,enum:fields}}}]:[];
  });
  if(!edits.items!.anyOf.length)return null;
  edits.minItems=1;edits.maxItems=Math.min(edits.maxItems??32,missing.size);
 }
 return branch;
}
/** Apply before the legacy composition projection so new pending sections
 * receive the exact same context-aware narrowing as existing ones. */
export function registeredPendingContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 const pending=input.context.pending,k=pending?.calculator;
 if(!k||!registeredKinds.has(k)||explicitNewTaskBody(input.question)!==null)return call;
 const schema=structuredClone(call.schema) as Schema,financial=financialIntent(schema),actions=financial?.anyOf;
 if(!actions)return call;
 const calculate=actions.find(a=>action(a)==='calculate')??structuredClone(actionTemplate);
 const branch=pendingBranch(k,input);if(!branch)return call;
 if(pending.kind==='composed_report'){
  // Keep the legacy composition logic's exact bound-field checks.
  const parameters=calculate.properties!.parameters!;
  parameters.anyOf=[...(parameters.anyOf??[]).filter(b=>kind(b)!==k),...registeredCalculatorBranches([k])];
  if(!actions.includes(calculate))actions.push(calculate);
 }else{
  calculate.properties!.parameters={anyOf:[branch]};
  calculate.properties!.binding={anyOf:[exactPendingBinding(pending.handle)]};
  financial!.anyOf=[calculate,...actions.filter(a=>['explain','clarify'].includes(String(action(a))))];
 }
 return {...call,schema,prompt:call.prompt+'\nОткрыто уточнение зарегистрированного расчёта '+k+'. Только известный handle и новые дословно подтверждённые условия; не меняй сохранённые значения и связанные поля. Неизвестные оставь незаданными. '+registeredCalculatorCatalog([k])};
}
function mentionsCapability(question:string){
 const q=foldSource(question);
 return [...registeredKinds].some(k=>decisionMetadata(k)?.names.some(name=>q.includes(foldSource(name))));
}
/** Add registry-driven alternatives only to the current model contract.
 * In a complete literal loan request there is already independent server
 * proof, so the historical wire is enough. Never drop another action. */
export function registeredCalculatorContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 if(input.context.pending)return call;
 const question=explicitNewTaskBody(input.question)??input.question;
 // Registry materialization has its own typed source and privacy contract.
 // Do not widen its already-specialized request with unrelated calculators.
 if(registryReferenceSignal(question))return call;
 const active=input.context.tasks.find(t=>t.handle===input.context.active);
 const activeKind=active?.kind==='calculation'&&registeredKinds.has(active.calculator)?active.calculator:null;
 const mentioned=mentionsCapability(question);
 if(!activeKind&&!mentioned&&(localLoanTerms(question)||/^(?:а|и)\s+(?:за|с|со|в|на)\s+[^.!?]+[.!?]?$/u.test(foldSource(question))))return call;
 const schema=structuredClone(call.schema) as Schema,financial=financialIntent(schema),actions=financial?.anyOf;
 if(!actions)return call;
 const calculate=actions.find(a=>action(a)==='calculate');
 const goal=actions.some(a=>action(a)==='goal');
 // A clear existing read, source, write or concept-only projection is not
 // a reason to expose calculations. Broad and calculation projections are
 // semantic: every registered candidate is offered, without matching a case.
 const family=understandingFamily(question);
 const hypotheticalComparison=family==='comparison'&&!input.context.tasks.length&&!/(?:отчет|сводк|прежн|прошл|сохраненн|предыдущ|результат)/u.test(foldSource(question));
 if(!calculate&&!mentioned&&!activeKind&&!goal&&!hypotheticalComparison)return call;
 const selected=[...registeredKinds];
 const branch=compactRegisteredCalculatorBranch(selected);
 if(!branch)return call;
 const target=calculate??structuredClone(actionTemplate);
 const params=target.properties!.parameters!;
 params.anyOf=[...(calculate?params.anyOf??[]:[]).filter(b=>!registeredKinds.has(String(kind(b)))),branch];
 if(!calculate){
  // A new task may use a registered calculator instead of a broad goal
  // detector; prior context can be used only via ordinary checked bindings.
  if(!activeKind)target.properties!.binding={anyOf:[newBinding()]};
  actions.push(target);
 }
 return {...call,schema,prompt:call.prompt+'\nРеестр дополнительных чистых расчётов. Определи требуемый результат по смыслу, не по шаблону фразы. Выбирай только один подходящий calculator либо предусмотренный составной отчёт. В компактной ветке типы полей объединены; допустимы только поля, перечисленные для выбранного calculator в реестре. Сервер проверит точную комбинацию. edits: только дословно подтверждённые значения; отсутствующие обязательные поля запросит сервер. Суммы в рублях и годовые проценты — строки, длительности — целые месяцы, даты — ISO. Не подменяй реальные остатки денежным потоком, не выдумывай тариф, договор, комиссии, штрафы, страховку или ставку. Правила применения и округления проверяет сервер.\n'+registeredCalculatorCatalog(selected)};
}

/** Versioned projection of the executable registration into NEW report graphs.
 * Existing read-only, revision and pending frames keep their narrower shape.
 * The union is an affordance, not execution permission: parseIntent, the
 * compiler, source evidence and the typed binding registry remain authoritative. */
export function registeredGraphContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 if(input.context.pending)return call;
 const schema=structuredClone(call.schema) as Schema,actions=financialIntent(schema)?.anyOf;
 if(!actions)return call;
 let changed=false,needsCatalog=false;
 const inventories=new Map<string,string>();
 for(const report of actions.filter(a=>action(a)==='report')){
  const parameters=report.properties?.parameters?.properties;
  if(!parameters||parameters.revision)continue;
  const step=parameters.steps?.items?.properties,child=step?.intent;
  if(!child)continue;
  const variants=child.anyOf??[child];
  const calculate=variants.find(a=>action(a)==='calculate');
  const calc=calculate?.properties?.parameters;
  // Do not turn a read-only or separately restricted frame into a calculation.
  if(!calc?.anyOf)continue;
  const advertised=new Set(calc.anyOf.flatMap(b=>(b.properties?.calculator?.enum??[]).map(String)));
  const missing=[...registeredKinds].filter(k=>!advertised.has(k));
  if(missing.length){
   const extension=compactRegisteredCalculatorBranch(missing);
   if(extension){calc.anyOf=[...calc.anyOf,extension];missing.forEach(k=>advertised.add(k));changed=true;needsCatalog=true;}
  }
  const fact=step?.bindings?.items?.properties?.fact;
  if(!fact?.enum||!step?.bindings?.maxItems)continue;
  for(const [k,descriptors] of Object.entries(registeredScenarioFacts)){
   if(!advertised.has(k)||!descriptors)continue;
   const entries=Object.entries(descriptors);
   if(!entries.length)continue;
   const roles=new Map<string,string[]>();
   for(const [key,d] of entries){const keys=roles.get(d.role)??[];keys.push(key);roles.set(d.role,keys);}
   inventories.set(k,[...roles].map(([role,keys])=>role+'='+keys.join(',')).join(' '));
   const previous=fact.enum.length;
   fact.enum=[...new Set([...fact.enum,...entries.map(([key])=>key)])];
   if(previous!==fact.enum.length)changed=true;
  }
 }
 if(!changed&&!inventories.size)return call;
 // Field names and value types are already present in the compact graph
 // schema. Repeat only the semantic goal and domain constraints here.
 const catalog=needsCatalog&&!call.prompt.includes('Реестр дополнительных чистых расчётов.')?'\n'+[...registeredKinds].map(k=>{
  const meta=decisionMetadata(k);
  if(!meta)throw Error('ANALYZER_CAPABILITY_METADATA_MISSING:'+k);
  return k+' — '+meta.names[0]+'. '+meta.guidance;
 }).join('\n'):'';
 const bindings=inventories.size?'\nФакты report (роль=ключи): '+[...inventories].map(([k,v])=>k+': '+v).join('; ')+'. Связи: только совместимые роль, единица и поле. Сценарий ≠ баланс; день, неделя, разовая сумма и число событий ≠ месячный поток.':'';
 return {...call,schema,prompt:call.prompt+'\nНовые calculator в report: только поля выбранного вида и дословные условия.'+catalog+bindings};
}

/** Avoid duplicating the standalone catalogue for an explicit source graph. */
export function scopedSourceGraphContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 if(input.context.pending||!sourceDependentCompositionSignal(input.question))return call;
 const schema=structuredClone(call.schema) as Schema,financial=financialIntent(schema),actions=financial?.anyOf;
 if(!actions)return call;
 const report=actions.find(a=>action(a)==='report'&&a.properties?.parameters?.properties?.steps?.items?.required?.includes('sourceQuote'));
 if(!report)return call;
 financial!.anyOf=actions.filter(a=>a===report||action(a)==='clarify');
 return {...call,schema,prompt:call.prompt+'\nЯвная зависимость внутри одного предложения: только полный report с sourceQuote, либо уточнение. Одиночный расчёт не покрывает запрос.'};
}

/** Model-only field/type projection for source-dependent graphs. Keep every
 * calculator and all edit value schemas; the runtime parser still enforces
 * the exact kind/field combination. Registry/calendar branches remain exact. */
export function compactScopedSourceGraphContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 if(input.context.pending||!sourceDependentCompositionSignal(input.question))return call;
 const schema=structuredClone(call.schema) as Schema,actions=financialIntent(schema)?.anyOf;
 if(!actions)return call;
 const report=actions.find(a=>action(a)==='report'&&a.properties?.parameters?.properties?.steps?.items?.required?.includes('sourceQuote'));
 if(!report)return call;
 const step=report.properties?.parameters?.properties?.steps?.items?.properties;
 const calculate=step?.intent?.anyOf?.find(a=>action(a)==='calculate');
 const params=calculate?.properties?.parameters;
 if(!params?.anyOf)return call;
 const inventory=new Map<string,Set<string>>();
 const groups=new Map<string,{template:Schema;edits:Map<string,Schema>}>();
 const exact:Schema[]=[];
 for(const raw of params.anyOf){
  const kinds=raw.properties?.calculator?.enum,items=raw.properties?.edits?.items;
  if(!kinds?.length||!items?.anyOf?.length||kinds.includes('cashflow_calendar')||
   items.anyOf.some(e=>!e.properties?.field?.enum?.length)){
   exact.push(raw);continue;
  }
  for(const name of kinds.map(String)){
   const fields=registeredKinds.has(name)?registeredCalculatorBranches([name])[0]?.properties?.edits?.items?.anyOf:items.anyOf;
   if(!fields)throw Error('ANALYZER_CAPABILITY_METADATA_MISSING:'+name);
   const names=inventory.get(name)??new Set<string>();
   for(const e of fields)for(const field of e.properties?.field?.enum??[])names.add(String(field));
   inventory.set(name,names);
  }
  const template=structuredClone(raw);
  template.properties!.calculator!.enum=[];
  template.properties!.edits!.items!.anyOf=[];
  const key=JSON.stringify(template);
  let group=groups.get(key);
  if(!group){group={template,edits:new Map()};groups.set(key,group);}
  const offered=group.template.properties!.calculator!;
  offered.enum=[...new Set([...(offered.enum??[]),...kinds])];
  for(const e of items.anyOf){
   const field=e.properties!.field!;
   const editKey=JSON.stringify({...e,properties:{...e.properties,field:{...field,enum:[]}}});
   const prior=group.edits.get(editKey);
   if(prior)prior.properties!.field!.enum=[...new Set([...(prior.properties!.field!.enum??[]),...field.enum!])];
   else group.edits.set(editKey,structuredClone(e));
  }
 }
 if(!groups.size)return call;
 const compact=[...groups.values()].map(({template,edits})=>{
  template.properties!.edits!.items!.anyOf=[...edits.values()];return template;
 });
 params.anyOf=[...exact,...compact];
 return {...call,schema,prompt:call.prompt+'\nКомпактная схема объединяет типы edits для нескольких calculator; допустимые поля по выбранному calculator: '+[...inventory].map(([k,fields])=>k+':'+[...fields].join(',')).join('; ')+'. Не смешивай поля разных формул. Сервер проверяет исходную точную схему каждого расчёта.'};
}

/** Expose all registered local proposals wherever the existing model contract
 * already permits a top-level proposal. No pending or report-child widening.
 * The compiler and authenticated preview/commit remain authoritative. */
export function registeredProposalContract(call:CompletionInput,input:ProviderInput,legacyBeforeSimilar=false):CompletionInput{
 if(input.context.pending)return call;
 const schema=structuredClone(call.schema) as Schema;
 const propose=financialIntent(schema)?.anyOf?.find(a=>action(a)==='propose');
 const params=propose?.properties?.parameters;
 if(!params?.anyOf)return call;
 const known=new Set(params.anyOf.flatMap(b=>b.properties?.kind?.enum??[]));
 const additions=Object.entries(localChangeCapabilities).filter(([k,c])=>!('localOnly'in c)&&!known.has(k)&&(!legacyBeforeSimilar||k!=='similar_purchase_category'));
 if(!additions.length)return call;
 params.anyOf.push(...additions.map(([,c])=>structuredClone(c.schema) as unknown as Schema));
 const guide=additions.map(([k,c])=>k+': '+c.guide+(c.needsSelection?' Нужен выбранный read.':'')).join('\n');
 return {...call,schema,prompt:call.prompt+'\nДополнительные propose (только явно запрошенный проект, не выполнение):\n'+guide+
 '\nДля выбранных операций только continue/reference с нужным read; при отсутствии или неоднозначности — уточни. Не выдумывай суммы, имена, UUID, подтверждение или права. Не подменяй чтение изменением и не скрывай второе действие в составном запросе.'};
}

/** Measure the actual strong JSON transport envelope, not raw schema size.
 * The extra headroom for weak calls accommodates the strong role prompt. */
export function understandingEnvelopeBytes(call:CompletionInput):number{
 return Buffer.byteLength(JSON.stringify({model:deepSeekStrongPilotProfile.model,messages:[
  {role:'system',content:call.prompt+'\nJSON Schema:\n'+JSON.stringify(compactUnderstandingWireSchema(call.schema))},
  {role:'user',content:JSON.stringify(call.input)},
 ],stream:false,max_completion_tokens:deepSeekStrongPilotProfile.outputTokens,response_format:{type:'json_object'}}));
}
/** Keep all top-level actions and registered proposal kinds. Large mixed
 * contracts compact scalar calculator alternatives instead of dropping a
 * user's possible intent. Exact runtime schemas and the compiler are
 * unchanged. The old logical contract remains available for receipt replay. */
export function boundedMixedUnderstandingContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 if(input.context.pending)return call;
 const limit=deepSeekStrongPilotProfile.maxRequestBytes-(call.protocol==='cashneuro-strong-direct/1'?0:512);
 if(understandingEnvelopeBytes(call)<=limit)return call;
 const schema=structuredClone(call.schema) as Schema,actions=financialIntent(schema)?.anyOf;
 if(!actions?.some(a=>action(a)==='propose'))return call;
 let prompt=call.prompt;
 const marker='\nДополнительные propose (только явно запрошенный проект, не выполнение):\n';
 const at=prompt.indexOf(marker);
 if(at>=0)prompt=prompt.slice(0,at)+
  '\nДополнительные propose — только явно запрошенный проект, не запись. split_purchase: одна выбранная покупка, parts в копейках, суммы не угадывать; link_refund: покупка+возврат, null=весь возврат; undo_chat_change / undo_chat_counterparty_merge: только последнее соответствующее обратимое изменение этого чата; revise_rule_merchant: точное совпадение магазина названного правила, остальное сохранить; selected_shop_rule: один магазин выбранных покупок, только будущее; categorize_purchases: только покупки, null без подкатегории. Для выбранных операций continue/reference на read, иначе уточнение. Не подменяй чтение записью; не угадывай имена, права, суммы или согласие; не скрывай другие действия.';
 let best={...call,schema,prompt};
 if(understandingEnvelopeBytes(best)<=limit)return best;
 const params=actions.find(a=>action(a)==='calculate')?.properties?.parameters;
 if(!params?.anyOf)return understandingEnvelopeBytes(best)<understandingEnvelopeBytes(call)?best:call;
 const protectedKinds=new Set<string>(['cashflow_calendar',...standaloneInvestmentRuntimeCapabilities.map(c=>c.kind)]);
 const inventory=new Map<string,Set<string>>(),groups=new Map<string,{template:Schema;edits:Map<string,Schema>;count:number}>(),exact:Schema[]=[];
 for(const raw of params.anyOf){
  const kinds=raw.properties?.calculator?.enum,items=raw.properties?.edits?.items;
  if(!kinds?.length||!items?.anyOf?.length||kinds.some(k=>protectedKinds.has(String(k)))||
   items.anyOf.some(e=>!e.properties?.field?.enum?.length)){
   exact.push(raw);continue;
  }
  const template=structuredClone(raw);
  template.properties!.calculator!.enum=[];
  template.properties!.edits!.items!.anyOf=[];
  const key=JSON.stringify(template);
  let group=groups.get(key);
  if(!group){group={template,edits:new Map(),count:0};groups.set(key,group);}
  group.count++;
  const offered=group.template.properties!.calculator!;
  offered.enum=[...new Set([...(offered.enum??[]),...kinds])];
  for(const name of kinds.map(String)){
   const fields=registeredKinds.has(name)?registeredCalculatorBranches([name])[0]?.properties?.edits?.items?.anyOf:items.anyOf;
   if(!fields)throw Error('ANALYZER_CAPABILITY_METADATA_MISSING:'+name);
   const names=inventory.get(name)??new Set<string>();
   for(const e of fields)for(const field of e.properties?.field?.enum??[])names.add(String(field));
   inventory.set(name,names);
  }
  for(const e of items.anyOf){
   const field=e.properties!.field!;
   const editKey=JSON.stringify({...e,properties:{...e.properties,field:{...field,enum:[]}}});
   const prior=group.edits.get(editKey);
   if(prior)prior.properties!.field!.enum=[...new Set([...(prior.properties!.field!.enum??[]),...field.enum!])];
   else group.edits.set(editKey,structuredClone(e));
  }
 }
 if(![...groups.values()].some(g=>g.count>1))return understandingEnvelopeBytes(best)<understandingEnvelopeBytes(call)?best:call;
 const compact=[...groups.values()].map(({template,edits})=>{
  template.properties!.edits!.items!.anyOf=[...edits.values()];return template;
 });
 // Clone before changing params: the candidate with shorter guidance must
 // remain available if calculator grouping does not actually reduce bytes.
 best=structuredClone(best);
 params.anyOf=[...exact,...compact];
 const candidate={...call,schema,prompt:prompt+'\nДопустимые поля calculator в объединённой схеме: '+[...inventory].map(([k,fields])=>k+':'+[...fields].join(',')).join('; ')+'. Не смешивай поля разных формул; сервер проверяет точный вид.'};
 return [call,best,candidate].reduce((a,b)=>understandingEnvelopeBytes(a)<=understandingEnvelopeBytes(b)?a:b);
}


/** Compress the complete current model-only schema after all extensions.
 * Preserve every action, binding, field type and calculator kind. Grouping
 * equivalent edit branches does not change the closed runtime contract.
 * Historical receipts continue to match their original logical envelope. */
function calculationActionLists(actions:Schema[]){
 return [actions,...actions.flatMap(entry=>{
  if(action(entry)!=='report')return [];
  const steps=entry.properties?.parameters?.properties?.steps?.items;
  return (steps?.anyOf??[steps]).flatMap(step=>{
   const children=step?.properties?.intent?.anyOf;
   return children?[children]:[];
  });
 })];
}
export function boundedExtendedUnderstandingContract(call:CompletionInput,input:ProviderInput,limit=deepSeekStrongPilotProfile.maxRequestBytes-(call.protocol==='cashneuro-strong-direct/1'?0:512)):CompletionInput{
 if(understandingEnvelopeBytes(call)<=limit)return call;
 const schema=structuredClone(call.schema) as Schema,actions=financialIntent(schema)?.anyOf;
 if(!actions)return call;
 const lists=calculationActionLists(actions);
 for(const list of lists)for(const a of list)if(action(a)==='calculate'){
  const params=a.properties?.parameters;
  if(params?.anyOf)params.anyOf=params.anyOf.map(b=>b.properties?.calculator?.enum&&b.properties?.edits?.items?.anyOf?.every(e=>e.properties?.field?.enum?.length)?groupEdits(b):b);
 }
 const perKind={...call,schema};
 if(understandingEnvelopeBytes(perKind)<=limit)return perKind;
 // Do not widen a pinned clarification: it carries one exact calculator,
 // handle and missing-field list. The runtime still checks those fields.
 if(input.context.pending)return understandingEnvelopeBytes(perKind)<understandingEnvelopeBytes(call)?perKind:call;
 const merged=structuredClone(perKind),mergedActions=financialIntent(merged.schema as Schema)?.anyOf??[];
 const mergedLists=calculationActionLists(mergedActions);
 const inventory=new Map<string,Set<string>>();
 for(const list of mergedLists)for(const a of list)if(action(a)==='calculate'){
  const params=a.properties?.parameters;if(!params?.anyOf)continue;
  const exact:Schema[]=[],groups=new Map<string,{template:Schema;edits:Map<string,Schema>}>();
  for(const branch of params.anyOf){
   const kinds=branch.properties?.calculator?.enum,items=branch.properties?.edits?.items?.anyOf;
   if(!kinds?.length||!items?.length||items.some(e=>!e.properties?.field?.enum?.length)){
    exact.push(branch);continue;
   }
   const template=structuredClone(branch);template.properties!.calculator!.enum=[];template.properties!.edits!.items!.anyOf=[];
   const key=JSON.stringify(template);let group=groups.get(key);
   if(!group){group={template,edits:new Map()};groups.set(key,group);}
   group.template.properties!.calculator!.enum=[...new Set([...group.template.properties!.calculator!.enum!,...kinds])];
   for(const kind of kinds.map(String)){
    const fields=inventory.get(kind)??new Set<string>();
    // Already compacted branches contain fields of many calculators. Recover
    // the exact per-kind inventory instead of repeating their entire union.
    const capability=calculatorCapabilities.find(c=>c.kind===kind);
    const allowed=capability?new Set(Object.keys(capability.schema.properties).filter(f=>f!=='kind')):null;
    for(const e of items)for(const field of e.properties!.field!.enum!)if(!allowed||allowed.has(String(field)))fields.add(String(field));
    inventory.set(kind,fields);
   }
   for(const e of items){
    const field=e.properties!.field!,key=JSON.stringify({...e,properties:{...e.properties,field:{...field,enum:[]}}});
    const old=group.edits.get(key);
    if(old)old.properties!.field!.enum=[...new Set([...old.properties!.field!.enum!,...field.enum!])];else group.edits.set(key,structuredClone(e));
   }
  }
  params.anyOf=[...exact,...[...groups.values()].map(({template,edits})=>{template.properties!.edits!.items!.anyOf=[...edits.values()];return template;})];
 }
 // Retain full semantic guidance. Remove only repeated field inventories
 // generated by earlier compact projections; replace them by the exact
 // registry intersection below, once for the complete envelope.
 merged.prompt=merged.prompt.replace(/\n(?:Компактная схема объединяет типы edits для нескольких calculator; допустимые поля по выбранному calculator:|Допустимые поля calculator в объединённой схеме:)[^\n]*/gu,'');
 merged.prompt+='\nОбъединённые calculator: используй только поля выбранной формулы. Допустимые поля: '+[...inventory].map(([k,fields])=>k+':'+[...fields].join(',')).join('; ')+'. Сервер проверяет исходную закрытую схему.';
 return [call,perKind,merged].reduce((a,b)=>understandingEnvelopeBytes(a)<=understandingEnvelopeBytes(b)?a:b);
}

/** The compiler independently requires a complete report whenever every
 * semicolon-delimited clause is an explicit action. On an oversized model
 * envelope, remove only top-level alternatives the compiler would reject.
 * Do not narrow ambiguous condition-only clauses, revisions or clarifications.
 * All report variants, child actions, calculator fields, facts and bindings
 * remain intact. Historical logical envelopes are matched before this stage. */
export function boundedIndependentActionContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 const limit=deepSeekStrongPilotProfile.maxRequestBytes-(call.protocol==='cashneuro-strong-direct/1'?0:512);
 if(input.context.pending||understandingEnvelopeBytes(call)<=limit)return call;
 const clauses=independentActionClauses(input.question);
 if(!clauses||clauses.length>maxCompositionSections)return call;
 const schema=structuredClone(call.schema) as Schema,financial=financialIntent(schema),actions=financial?.anyOf;
 if(!actions?.some(a=>action(a)==='report'&&a.properties?.parameters?.properties?.steps))return call;
 const reports=actions.filter(a=>action(a)==='report'||action(a)==='clarify');
 if(reports.length===actions.length)return call;
 financial!.anyOf=reports;
 const candidate={...call,schema,prompt:call.prompt+'\\nВсе самостоятельные разделы обязательны: используй полный report либо уточнение. Не подменяй весь запрос одним действием.'};
 return understandingEnvelopeBytes(candidate)<understandingEnvelopeBytes(call)?candidate:call;
}

/** A broad new request can have independently explicit goals outside the
 * historical family detector. Its legacy read-only report cannot represent
 * these goals even though the same wire offers the calculators at top level.
 * Promote the existing independent report using the exact current calculator
 * alternatives and the existing new-only binding. Do not invent dependencies,
 * revise historical graphs or alter the closed runtime compiler. */
export function completeIndependentActionContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 if(input.context.pending)return call;
 const clauses=independentActionClauses(input.question);
 if(!clauses||clauses.length>maxCompositionSections||clauses.slice(1).some(compositionReference))return call;
 const schema=structuredClone(call.schema) as Schema,financial=financialIntent(schema),actions=financial?.anyOf;
 if(!actions)return call;
 const calculate=actions.find(a=>action(a)==='calculate'&&a.properties?.parameters?.anyOf?.length);
 if(!calculate)return call;
 let changed=false;
 for(const report of actions.filter(a=>action(a)==='report')){
  const parameters=report.properties?.parameters?.properties;
  if(!parameters||parameters.revision)continue;
  const step=parameters.steps?.items?.properties,child=step?.intent;
  if(!step||!child||step.after?.maxItems!==0||step.bindings?.maxItems!==0)continue;
  const variants=child.anyOf??[child];
  if(variants.some(a=>action(a)==='calculate')||!variants.some(a=>action(a)==='read'))continue;
  const calculator=structuredClone(calculate);
  calculator.properties!.binding=newBinding();
  step.intent={anyOf:[...variants,calculator]};
  changed=true;
 }
 if(!changed)return call;
 financial!.anyOf=actions.filter(a=>action(a)==='report'||action(a)==='clarify');
 const candidate={...call,schema,prompt:call.prompt+'\nДля самостоятельных разделов используй полный report: один шаг на каждую фразу, read или calculate с binding=new, after и bindings пусты. Не пропускай ни одного действия. При неоднозначности — уточнение.'};
 return boundedExtendedUnderstandingContract(candidate,input);
}
