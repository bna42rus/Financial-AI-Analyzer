import {runtimeCalculationIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {maxCompositionSections} from '../../../packages/analyzer/src/next/independent-composition.ts';
import type {CompletionInput} from './assistant-workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {reportRevisionSignal,revisionReportHandle,variantRevisionTarget,variantRevisionParts} from '../../../packages/analyzer/src/next/composition-revision.ts';
import {cohortEditIntentSchema,reportRevisionSchema,reportRevisionChildSchemas} from '../../../packages/analyzer/src/next/intent.ts';
const cohortGuide='\nДля refund_cohort меняй только указанные даты через explain/cohort_edit. purchaseQuote — новый период покупок, refundWindow — новое окно возвратов, null сохраняет прежний период соответствующей стороны. following_month разрешён для явно запрошенного месяца после периода покупок.';
export function compositionRevisionContract(call:CompletionInput,input:ProviderInput,includeCohort=false):CompletionInput{
 if(input.context.pending||!reportRevisionSignal(input.question,true))return call;
 const handle=revisionReportHandle(input.question),selected=input.context.tasks.find(t=>t.handle===(handle??input.context.active));
 const graph=selected?.kind==='composed_report'&&selected.graph?selected.graph:!handle?input.context.failedComposition:undefined;
 if(!graph?.length)return call;
 const schema=structuredClone(call.schema) as any,financial=schema.anyOf?.[0]?.properties?.intent;
 if(!financial?.anyOf&&!(includeCohort&&financial?.properties?.parameters?.properties?.revision?.enum?.[0]==='edit'))return call;
 const frame=reportRevisionSchema({type:'null'},'edit') as any,step=frame.properties.parameters.properties.steps.items;
 const binding={type:'object',additionalProperties:false,required:['mode'],properties:{mode:{type:'string',enum:['new']}}};
 const actions=[...reportRevisionChildSchemas,runtimeCalculationIntentSchema] as any[],variants:any[]=[];
 for(const s of graph){
  const child=structuredClone(step);child.properties.key.enum=[s.key];
  let intent:any;
  if(includeCohort&&s.kind==='refund_cohort'){
   intent=structuredClone(cohortEditIntentSchema);
  }else if(!includeCohort&&s.kind==='read'){
   intent=structuredClone(actions.find(a=>a.properties.action.enum[0]==='read'));
   if(s.boundFields.length){
    const conditions=intent.properties.parameters.properties.conditions.items.anyOf;
    for(const c of conditions)c.properties.field.enum=c.properties.field.enum.filter((f:string)=>f!=='amount');
   }
  }else if(!includeCohort&&s.calculator){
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
 if(includeCohort&&financial?.properties?.parameters?.properties?.revision?.enum?.[0]==='edit'){
  financial.properties.parameters.properties.steps.items.anyOf.push(...variants);
  return {...call,schema,prompt:call.prompt+cohortGuide};
 }
 frame.properties.parameters.properties.steps.items={anyOf:variants};
 frame.properties.binding=handle?{type:'object',additionalProperties:false,required:['mode','handle','conditions'],properties:{mode:{type:'string',enum:['reference']},handle:{type:'string',enum:[handle]},conditions:{type:'string',enum:['pin']}}}:{type:'object',additionalProperties:false,required:['mode','conditions'],properties:{mode:{type:'string',enum:['continue']},conditions:{type:'string',enum:['pin']}}};
 schema.anyOf[0].properties.intent=frame;
 return {...call,schema,prompt:call.prompt+'\nПродолжение составного отчёта. Используй report с parameters.revision=edit и steps только для явно изменяемых разделов. key — ключ указанного номера либо однозначно названного инструмента из graph; sourceQuote — точная полная часть question с указанием своего раздела. При двух однотипных разделах без номера верни ambiguous. При одном шаге sourceQuote — весь question, при нескольких — все исходные слова в порядке без потерь. after и bindings пусты: старый граф и связи остаются на сервере. Для read используй только изменяемые условия, null для прежних metric/grouping/comparison, пустые options для сохранения. Для calculate выбери тот же calculator, edits только явно изменяемых параметров, точные цитаты. Не подставляй boundFields и не меняй значения независимых разделов. Если цель или новое значение неоднозначно — ambiguous. Не исполняй новую задачу вместо корректировки.'+(selected?.kind==='composed_report'&&selected.alternatives&&(variantRevisionTarget(input.question)||variantRevisionParts(input.question))?'\nДля набора альтернатив «вариант N» означает раздел N. При изменении одного элемента массива верни полный изменённый массив с сохранением всех остальных элементов; для вложенного объекта сохрани все незатронутые поля. Не меняй принадлежность вариантов к набору.':'')+(includeCohort?cohortGuide:'')};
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
