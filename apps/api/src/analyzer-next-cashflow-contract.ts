import {cashflowCalendarIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {dependentCompositionSignal,explicitNewCompositionTask} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {educationCompositionClauses} from '../../../packages/analyzer/src/next/education-composition.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import type {CompletionInput} from './assistant-workflow.ts';
export function cashflowCalendarContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 const q=foldSource(input.question),pending=input.context.pending,active=input.context.tasks.find(t=>t.handle===input.context.active),saved=pending?.calculator??(active?.kind==='calculation'?active.calculator:undefined);
 const signal=/(?:календарь (?:денежных потоков|обязательств)|план денежных потоков|кассовый разрыв|платежный календарь|кассовый план)/u.test(q)&&/(?:резерв|обязательств|повтор|зарплат|поступлен|доход|расход|платеж|поток)/u.test(q);
 if(pending&&!explicitNewCompositionTask(q)&&saved!=='cashflow_calendar')return call;
 if(!signal&&saved!=='cashflow_calendar')return call;
 const schema=structuredClone(call.schema) as any,financial=schema.anyOf?.[0]?.properties?.intent;
 const action=(a:any)=>a.properties?.action?.enum?.[0];
 if(!financial?.anyOf||financial.anyOf.some((a:any)=>action(a)==='goal'))return call;
 const extension=structuredClone(cashflowCalendarIntentSchema) as any;
 const add=(actions:any[])=>{
  const c=actions.find(a=>action(a)==='calculate');
  if(c?.properties?.parameters?.anyOf){if(!c.properties.parameters.anyOf.some((a:any)=>a.properties.calculator.enum[0]==='cashflow_calendar'))c.properties.parameters.anyOf.push(...structuredClone(extension.properties.parameters.anyOf));}
  else actions.push(structuredClone(extension));
 };
 const step=financial.anyOf.find((a:any)=>action(a)==='report')?.properties?.parameters?.properties?.steps?.items?.properties;
 if(Array.isArray(step?.intent?.anyOf)){add(step.intent.anyOf);const fact=step?.bindings?.items?.properties?.fact;if(Array.isArray(fact?.enum))fact.enum=[...new Set([...fact.enum,'ending','shortfall','reserve'])];}
 if(!dependentCompositionSignal(input.question)&&!educationCompositionClauses(input.question))add(financial.anyOf);
 else if(!step?.intent?.anyOf)return call;
 return {...call,schema,prompt:call.prompt+'\nКалендарь cashflow_calendar — условный сценарий ликвидности с резервом и явно заданными обязательствами. initialRubles — явно заданная сумма ликвидных денег до событий первой даты, не выводи её из операций. asOf и through — обе даты ISO включительно. reserveRubles — явно заданный защищённый остаток (0 только по явному условию). planCoverage=declared_complete только при явном заявлении пользователя, что ВСЕ существенные поступления и оттоки плана учтены, partial только при явном указании неполноты. Не подтверждай полноту из списка событий. entries — единый список явных потоков, каждое имеет label, kind=income/mandatory/discretionary/savings, certainty=confirmed/conditional по явно заданной уверенности пользователя, amountRubles, firstDate, repeat=once/days/months. Для once не добавляй других полей; для days нужны interval и endDate (включительный предел), для months также dayRule=anchor/end_of_month по явному правилу. Не превращай прошлые покупки в обязательства, не выдумывай частоту, даты или остаток. Сохраняй отрицания и все события; не дублируй поток отдельным расходом и не подменяй резерв расходом. Для entries цитата должна включать все заданные события, их сроки, роли и суммы. Отсутствующие параметры уточняй. Для сценарного изменения используй необязательный amendments (не переписывай entries): весь список поправок относительно неизменного исходного плана. Каждая имеет op, label и kind. cancel: точное название, вид и from/through включительно, отменяет все исходные события этого потока в интервале. change: те же селекторы и хотя бы одно изменение: amountRubles (новая положительная сумма каждого события) ИЛИ remainingPercent (оставшаяся доля, 0–100; снижение на 30% = 70), date (новая дата только при выборе одного события), certainty. add: разовое новое событие с date, amountRubles, certainty, без from/through. Не допускай перекрывающихся поправок к одному событию; при последовательной правке уже изменённого сценария пересоставь список относительно исходного плана, сохрани независимые поправки. Не выдумывай целевой поток, даты, тип, проценты или уверенность. Если двусмысленно, уточни. quote должна покрывать все новые указания; прежние поправки допускаются только из сохранённого контекста. Не выводи фактические договоры из истории покупок. Удаление потока лишь из сценария, не реального обязательства. Факты ending, shortfall, reserve — условные результаты, не фактический доступный остаток.'};
}
