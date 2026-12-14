import {directScopedModes} from '../../../packages/analyzer/src/next/direct-scoped-read.ts';
import {runtimeCalculationIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {maxCompositionSections} from '../../../packages/analyzer/src/next/independent-composition.ts';
import type {CompletionInput} from './assistant-workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {reportReplacementSignal,reportRevisionSignal,revisionOrdinals,revisionReportHandle,variantRevisionTarget,variantRevisionParts} from '../../../packages/analyzer/src/next/composition-revision.ts';
import {aggregateReadIntentSchema,cohortEditIntentSchema,contractTermsIntentSchema,goalIntentSchema,groupFilterReadSchema,reportRevisionSchema,reportRevisionChildSchemas,specializedReadIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {boundedExtendedUnderstandingContract} from './analyzer-next-capability-contract.ts';
import {specializedEditIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {isSpecializedMode,suggestedSpecializedModes} from '../../../packages/analyzer/src/next/specialized-read.ts';
import {publicBankScenarioSignal} from '../../../packages/analyzer/src/next/public-bank-scenario.ts';
import {publicBankScenarioIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
const cohortGuide='\nДля refund_cohort меняй только указанные даты через explain/cohort_edit. purchaseQuote — новый период покупок, refundWindow — новое окно возвратов, null сохраняет прежний период соответствующей стороны. following_month разрешён для явно запрошенного месяца после периода покупок.';
const specializedGuide='\nВ специализированном разделе используй explain/specialized_edit. edits перечисляет только указанные новые параметры; quotes содержит точный текст нового значения, у групп по цитате на категорию. Для range скопируй «от … до …» целиком, для scopeOperation — команду добавления или исключения с категорией и банком. period меняет только основной период, previous — ранний период сравнения. Если параметр или его новое значение неоднозначны, уточни.';
export function compositionReplacementContract(call:CompletionInput,input:ProviderInput,legacy=false,historicalBank=false):CompletionInput{
 if(input.context.pending||!reportReplacementSignal(input.question))return call;
 const handle=revisionReportHandle(input.question);
 const selected=input.context.tasks.find(task=>task.handle===(handle??input.context.active));
 const graph=selected?.kind==='composed_report'&&selected.graph?selected.graph:!handle?input.context.failedComposition:undefined;
 const targets=revisionOrdinals(input.question).map(index=>graph?.[index]);
 if(!graph||!targets.length||targets.some(s=>s?.kind!=='unavailable'&&s?.kind!=='blocked'))return call;
 const schema=structuredClone(call.schema) as any;
 const financial=schema.anyOf?.[0]?.properties;
 if(!financial?.intent)return call;
 const frame=reportRevisionSchema({type:'null'},'replace',maxCompositionSections) as any;
 const steps=frame.properties.parameters.properties.steps;
 const children=[groupFilterReadSchema,runtimeCalculationIntentSchema,aggregateReadIntentSchema,specializedReadIntentSchema,goalIntentSchema,contractTermsIntentSchema,
  ...(!legacy&&historicalBank&&publicBankScenarioSignal(input.question)?[publicBankScenarioIntentSchema]:[]),
 ].map(child=>{
  const next=structuredClone(child) as any;
  next.properties.binding={type:'object',additionalProperties:false,required:['mode'],properties:{mode:{type:'string',enum:['new']}}};
  if(child===specializedReadIntentSchema){
   const analysis=next.properties.parameters.properties.subject.properties.analysis;
   const modes=suggestedSpecializedModes(input.question);
   analysis.anyOf=analysis.anyOf.filter((entry:any)=>!directScopedModes.includes(entry.properties.mode.enum[0])||!legacy&&modes.has(entry.properties.mode.enum[0]));
  }
  return next;
 });
 const variants=targets.map(target=>{
  const s=target!,step=structuredClone(steps.items);
  step.properties.key={...step.properties.key,enum:[s.key]};
  step.properties.intent={anyOf:children};
  step.properties.after.items={...step.properties.after.items,enum:s.dependsOn};
  step.properties.after.minItems=step.properties.after.maxItems=s.dependsOn.length;
  step.properties.bindings.maxItems=s.dependsOn.length?20:0;
  step.properties.bindings.items.properties.step={...step.properties.bindings.items.properties.step,enum:s.dependsOn};
  return step;
 });
 steps.items={anyOf:variants};
 const bindings=frame.properties.binding.anyOf;
 frame.properties.binding=handle?bindings[1]:bindings[0];
 if(handle)frame.properties.binding.properties.handle.enum=[handle];
 financial.intent={anyOf:[frame]};
 const compacted=boundedExtendedUnderstandingContract({...call,schema,prompt:'CashNeuro. Верни JSON relevance и intent. Замени только прямо указанные недоступные разделы сохранённого отчёта. Используй report, revision=replace; sourceQuote — полная дословная просьба для каждого заменяемого раздела в порядке реплики. key и after — ключ и связи из context. bindings — только явно названные роли и факты допустимых предшественников. Не меняй независимые разделы, фильтры экрана или журнал. Заполненные числа и условия подтверждай цитатами текущей реплики. Для недостающего существенного условия используй уточнение. Допустимые замены описаны в JSON Schema. Не выполняй действия с данными.'},input);
 const projected=(compacted.schema as any).anyOf[0].properties;
 projected.intent=projected.intent.anyOf[0];
 return compacted;
}
export function compositionRevisionContract(call:CompletionInput,input:ProviderInput,extension:'none'|'specialized'|'both'='none'):CompletionInput{
 if(input.context.pending||!reportRevisionSignal(input.question,true))return call;
 const handle=revisionReportHandle(input.question),selected=input.context.tasks.find(t=>t.handle===(handle??input.context.active));
 const graph=selected?.kind==='composed_report'&&selected.graph?selected.graph:!handle?input.context.failedComposition:undefined;
 if(!graph?.length)return call;
 const schema=structuredClone(call.schema) as any,financial=schema.anyOf?.[0]?.properties?.intent;
 const editFrame=financial?.properties?.parameters?.properties?.revision?.enum?.[0]==='edit';
 if(!financial?.anyOf&&!(extension!=='none'&&editFrame))return call;
 const frame=reportRevisionSchema({type:'null'},'edit') as any,step=frame.properties.parameters.properties.steps.items;
 const binding={type:'object',additionalProperties:false,required:['mode'],properties:{mode:{type:'string',enum:['new']}}};
 const actions=[...reportRevisionChildSchemas,runtimeCalculationIntentSchema] as any[],variants:any[]=[];
 let guides='';
 for(const [index,s] of graph.entries()){
  const child=structuredClone(step);child.properties.key.enum=[s.key];
  let intent:any;
  if(extension==='both'&&s.kind==='refund_cohort'){
   intent=structuredClone(cohortEditIntentSchema);
   if(!guides.includes(cohortGuide))guides+=cohortGuide;
  }else if(extension!=='none'&&revisionOrdinals(input.question).includes(index)&&
    (s.kind==='public_bank_scenario'||s.kind==='specialized_read'&&s.analysisMode&&isSpecializedMode(s.analysisMode))){
   intent=structuredClone(specializedEditIntentSchema(s.kind==='public_bank_scenario'?s.kind:s.analysisMode));
   if(!guides.includes(specializedGuide))guides+=specializedGuide;
  }else if(extension==='none'&&s.kind==='goal'){
   intent=structuredClone(goalIntentSchema);
   const parameters=intent.properties.parameters.properties;
   parameters.purpose={type:'null'};
   for(const edit of parameters.edits.items.anyOf)edit.properties.field.enum=edit.properties.field.enum.filter((field:string)=>!s.boundFields.includes(field));
  }else if(extension==='none'&&s.kind==='read'){
   intent=structuredClone(actions.find(a=>a.properties.action.enum[0]==='read'));
   if(s.boundFields.length){
    const conditions=intent.properties.parameters.properties.conditions.items.anyOf;
    for(const c of conditions)c.properties.field.enum=c.properties.field.enum.filter((f:string)=>f!=='amount');
   }
  }else if(extension==='none'&&s.calculator){
   const source=actions.find(a=>a.properties.action.enum[0]==='calculate'&&a.properties.parameters.anyOf.some((b:any)=>b.properties.calculator.enum[0]===s.calculator));
   if(!source)continue;
   intent=structuredClone(source);
   intent.properties.parameters.anyOf=intent.properties.parameters.anyOf.filter((b:any)=>b.properties.calculator.enum[0]===s.calculator);
   for(const b of intent.properties.parameters.anyOf)b.properties.edits.items.anyOf=b.properties.edits.items.anyOf.filter((e:any)=>!s.boundFields.includes(e.properties.field.enum[0]));
   intent.properties.parameters=intent.properties.parameters.anyOf[0];
  }else continue;
  intent.properties.binding=binding;intent.properties.presentation.properties.format.enum=['auto'];intent.properties.presentation.properties.detail.enum=['normal'];
  child.properties.intent=intent;variants.push(child);
 }
 if(!variants.length)return call;
 if(extension!=='none'&&editFrame){
  financial.properties.parameters.properties.steps.items.anyOf.push(...variants);
  return {...call,schema,prompt:call.prompt+guides};
 }
 frame.properties.parameters.properties.steps.items={anyOf:variants};
 frame.properties.binding=handle?{type:'object',additionalProperties:false,required:['mode','handle','conditions'],properties:{mode:{type:'string',enum:['reference']},handle:{type:'string',enum:[handle]},conditions:{type:'string',enum:['pin']}}}:{type:'object',additionalProperties:false,required:['mode','conditions'],properties:{mode:{type:'string',enum:['continue']},conditions:{type:'string',enum:['pin']}}};
 schema.anyOf[0].properties.intent=frame;
 return {...call,schema,prompt:call.prompt+'\nПродолжение составного отчёта. Используй report с parameters.revision=edit и steps только для явно изменяемых разделов. key — ключ указанного номера либо однозначно названного инструмента из graph; sourceQuote — точная полная часть question с указанием своего раздела. При двух однотипных разделах без номера верни ambiguous. При одном шаге sourceQuote — весь question, при нескольких — все исходные слова в порядке без потерь. after и bindings пусты: старый граф и связи остаются на сервере. Для read используй только изменяемые условия, null для прежних metric/grouping/comparison, пустые options для сохранения. Для calculate выбери тот же calculator, edits только явно изменяемых параметров, точные цитаты. Не подставляй boundFields и не меняй значения независимых разделов. Если цель или новое значение неоднозначно — ambiguous. Не исполняй новую задачу вместо корректировки.'+(selected?.kind==='composed_report'&&selected.alternatives&&(variantRevisionTarget(input.question)||variantRevisionParts(input.question))?'\nДля набора альтернатив «вариант N» означает раздел N. При изменении одного элемента массива верни полный изменённый массив с сохранением всех остальных элементов; для вложенного объекта сохрани все незатронутые поля. Не меняй принадлежность вариантов к набору.':'') +guides};
}

/** Only a new extended graph can have more than five revision targets.
 * Historical schemas and alternative collections keep their old limit. */
export function expandedRevisionContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 const handle=revisionReportHandle(input.question),selected=input.context.tasks.find(t=>t.handle===(handle??input.context.active));
 if(selected?.kind==='composed_report'&&selected.alternatives)return call;
 const graph=selected?.kind==='composed_report'&&selected.graph?selected.graph:!handle?input.context.failedComposition:undefined;
 if(!graph||graph.length<=5||graph.length>maxCompositionSections)return call;
 const schema=structuredClone(call.schema) as any,frame=schema.anyOf?.[0]?.properties?.intent;
 const params=frame?.properties?.parameters?.properties;
 if(frame?.properties?.action?.enum?.[0]!=='report'||params?.revision?.enum?.[0]!=='edit'||params.steps?.maxItems!==5)return call;
 params.steps.maxItems=maxCompositionSections;
 return {...call,schema,prompt:call.prompt+'\nВ сохранённом расширенном отчёте разрешено изменить до восьми явно указанных разделов, без изменения остальных.'};
}
