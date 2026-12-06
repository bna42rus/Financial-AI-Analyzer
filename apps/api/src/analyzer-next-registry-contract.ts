import {registryReferenceSignal} from '../../../packages/analyzer/src/obligations.ts';
import {registryReadIntentSchema,registryCalendarIntentSchema,independentReadReportSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {independentReportClauses,dependentCompositionSignal} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {cashflowCalendarContract} from './analyzer-next-cashflow-contract.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import type {CompletionInput} from './assistant-workflow.ts';
import {groupedCalculationSchema} from '../../../packages/analyzer/src/next/calculation-understanding.ts';
export function registryUnderstandingContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 if(!registryReferenceSignal(input.question)&&input.context.pending?.calculator!=='cashflow_calendar')return call;
 const extended=cashflowCalendarContract(call,input,false,true),schema=structuredClone(extended.schema) as any;
 const financial=schema.anyOf?.[0]?.properties?.intent;
 if(!Array.isArray(financial?.anyOf))return extended;
 const actions=financial.anyOf,action=(a:any)=>a.properties?.action?.enum?.[0];
 const addCalendar=(items:any[])=>{
  const calc=items.find(a=>action(a)==='calculate');
  const extension=structuredClone(registryCalendarIntentSchema) as any;
  const branch=extension.properties.parameters.anyOf[0];
  if(calc?.properties?.parameters?.anyOf){calc.properties.parameters.anyOf=calc.properties.parameters.anyOf.filter((b:any)=>b.properties?.calculator?.enum?.[0]!=='cashflow_calendar').concat(branch);}
  else items.push(extension);
 };
 const clauses=independentReportClauses(input.question);
 let report=actions.find((a:any)=>action(a)==='report');
 if(clauses&&!input.context.pending){
  if(!report){report=structuredClone(independentReadReportSchema);actions.push(report);}
  const step=report.properties?.parameters?.properties?.steps?.items?.properties;
  if(step?.intent){
   const variants=Array.isArray(step.intent.anyOf)?step.intent.anyOf:[step.intent];
   if(!variants.some((v:any)=>action(v)==='calculate')){
    const generic=(groupedCalculationSchema as any).anyOf[0].properties.intent.anyOf.find((v:any)=>action(v)==='calculate');
    if(generic)variants.push(structuredClone(generic));
   }
   addCalendar(variants);step.intent={anyOf:variants};
  }
 }
 if(!dependentCompositionSignal(input.question))addCalendar(actions);
 if(!input.context.pending&&!dependentCompositionSignal(input.question))actions.push(structuredClone(registryReadIntentSchema));
 return {...extended,schema,prompt:extended.prompt+'\nЕсли пользователь ссылается на ранее сохранённые обязательства/потоки, НЕ выдумывай их суммы, даты, UUID и графики. В calculate cashflow_calendar укажи registrySelection={scope:all/include/exclude,names:[],settlementMode:planned/actual} с точной цитатой области и названий. Для include/exclude names — точные названия из вопроса; all — пустой список. actual только при просьбе учесть подтверждённый факт; planned — сценарный расчёт. entries не заполняй: сервер материализует сохранённые графики. Для отдельно заданных новых потоков manualEntries; для графиков других разделов scheduleAnchors и bindings entries. Не дублируй сохранённые потоки в manualEntries. planCoverage по умолчанию partial; declared_complete только при явном заявлении полноты и scope=all. Для списка реестра explain subject.kind=registry, view=list, selection, quote, periodQuote=null; для сверки view=reconcile, settlementMode=actual, periodQuote — точная фраза периода. Суммы факта не выдумывай. Изменения реестра и связей требуют пользовательского подтверждения в панели, не выдавай сценарий за сохранение. В смешанной просьбе сохрани каждый раздел и все условия.'};
}
