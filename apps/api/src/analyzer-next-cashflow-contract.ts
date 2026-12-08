import {calendarFundingAnchorsSchema} from '../../../packages/analyzer/src/cashflow-calendar.ts';
import {cashflowCalendarIntentSchema,registryCalendarIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {dependentCompositionSignal,explicitNewCompositionTask} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {educationCompositionClauses} from '../../../packages/analyzer/src/next/education-composition.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import type {CompletionInput} from './assistant-workflow.ts';
export function cashflowCalendarContract(call:CompletionInput,input:ProviderInput,legacy=false,registry=false):CompletionInput{
 const q=foldSource(input.question),pending=input.context.pending,active=input.context.tasks.find(t=>t.handle===input.context.active),saved=pending?.calculator??(active?.kind==='calculation'?active.calculator:!legacy&&active?.kind==='composed_report'&&active.calendar?'cashflow_calendar':undefined);
 const signal=/(?:календарь (?:денежных потоков|обязательств)|план денежных потоков|кассовый разрыв|платежный календарь|кассовый план)/u.test(q)&&/(?:резерв|обязательств|повтор|зарплат|поступлен|доход|расход|платеж|поток)/u.test(q);
 if(pending&&!explicitNewCompositionTask(q)&&saved!=='cashflow_calendar')return call;
 const priorCalendar=!legacy&&input.context.tasks.some(t=>t.kind==='composed_report'&&t.calendar);
 if(!signal&&saved!=='cashflow_calendar'&&!registry)return call;
 const schema=structuredClone(call.schema) as any,financial=schema.anyOf?.[0]?.properties?.intent;
 const action=(a:any)=>a.properties?.action?.enum?.[0];
 if(!financial?.anyOf||financial.anyOf.some((a:any)=>action(a)==='goal'))return call;
 const scheduleMode=!legacy&&(dependentCompositionSignal(input.question)||pending?.kind==='composed_report'&&saved==='cashflow_calendar');
 const extension=structuredClone(registry?registryCalendarIntentSchema:cashflowCalendarIntentSchema) as any;
 if(!scheduleMode){for(const branch of extension.properties.parameters.anyOf){const items=branch.properties.edits.items;items.anyOf=items.anyOf.filter((edit:any)=>!(registry?['scheduleAnchors']:['manualEntries','scheduleAnchors']).includes(edit.properties.field.enum[0]));}}
 const add=(actions:any[])=>{
  const c=actions.find(a=>action(a)==='calculate');
  if(c?.properties?.parameters?.anyOf){if(!c.properties.parameters.anyOf.some((a:any)=>a.properties.calculator.enum[0]==='cashflow_calendar'))c.properties.parameters.anyOf.push(...structuredClone(extension.properties.parameters.anyOf));}
  else actions.push(structuredClone(extension));
 };
 const step=financial.anyOf.find((a:any)=>action(a)==='report')?.properties?.parameters?.properties?.steps?.items?.properties;
 if(Array.isArray(step?.intent?.anyOf)){add(step.intent.anyOf);const fields=step?.bindings?.items?.properties?.field,fact=step?.bindings?.items?.properties?.fact;if(Array.isArray(fact?.enum))fact.enum=[...new Set([...fact.enum,'ending','shortfall','reserve'])];if(scheduleMode&&dependentCompositionSignal(input.question)&&Array.isArray(fields?.enum)&&Array.isArray(fact?.enum)){fields.enum=[...new Set([...fields.enum,'entries'])];fact.enum=[...new Set([...fact.enum,'payment_schedule','contribution_schedule','deposit_maturity'])];}}
 if(!dependentCompositionSignal(input.question)&&!educationCompositionClauses(input.question))add(financial.anyOf);
 else if(!step?.intent?.anyOf)return call;
 return {...call,schema,prompt:call.prompt+'\nКалендарь cashflow_calendar — условный сценарий ликвидности с резервом и явно заданными обязательствами. initialRubles — явно заданная сумма ликвидных денег до событий первой даты, не выводи её из операций. asOf и through — обе даты ISO включительно. reserveRubles — явно заданный защищённый остаток (0 только по явному условию). planCoverage=declared_complete только при явном заявлении пользователя, что ВСЕ существенные поступления и оттоки плана учтены, partial только при явном указании неполноты. Не подтверждай полноту из списка событий. entries — единый список явных потоков, каждое имеет label, kind=income/mandatory/discretionary/savings, certainty=confirmed/conditional по явно заданной уверенности пользователя, amountRubles, firstDate, repeat=once/days/months. Для once не добавляй других полей; для days нужны interval и endDate (включительный предел), для months также dayRule=anchor/end_of_month по явному правилу. Не превращай прошлые покупки в обязательства, не выдумывай частоту, даты или остаток. Сохраняй отрицания и все события; не дублируй поток отдельным расходом и не подменяй резерв расходом. Для entries цитата должна включать все заданные события, их сроки, роли и суммы. Отсутствующие параметры уточняй. Для сценарного изменения используй необязательный amendments (не переписывай entries): весь список поправок относительно неизменного исходного плана. Каждая имеет op, label и kind. cancel: точное название, вид и from/through включительно, отменяет все исходные события этого потока в интервале. change: те же селекторы и хотя бы одно изменение: amountRubles (новая положительная сумма каждого события) ИЛИ remainingPercent (оставшаяся доля, 0–100; снижение на 30% = 70), date (новая дата только при выборе одного события), certainty. add: разовое новое событие с date, amountRubles, certainty, без from/through. Не допускай перекрывающихся поправок к одному событию; при последовательной правке уже изменённого сценария пересоставь список относительно исходного плана, сохрани независимые поправки. Не выдумывай целевой поток, даты, тип, проценты или уверенность. Если двусмысленно, уточни. quote должна покрывать все новые указания; прежние поправки допускаются только из сохранённого контекста. Не выводи фактические договоры из истории покупок. Удаление потока лишь из сценария, не реального обязательства. Факты ending, shortfall, reserve — условные результаты, не фактический доступный остаток.'+(scheduleMode?' Графики из предшествующих расчётов передаются только через bindings field=entries: payment_schedule (один кредит или loan_term), contribution_schedule (вклад или savings_goal/goal_term/savings_schedule), deposit_maturity (только капитализируемый вклад, явное получение всей суммы в заданную дату). Можно несколько связей entries с разными step/fact. Не заполняй entries буквально; вместо этого scheduleAnchors — точные step/fact, название, первая дата и dayRule=anchor/end_of_month для каждой связи. Для maturity firstDate — явно заданная дата выплаты. Прочие явно заданные потоки в manualEntries, если есть. Не добавляй суммы графиков повторно, не включай начальный капитал или начисленные проценты без явного движения денег. Для депозита с нулевыми пополнениями нет оттока. График условный; выплата вклада не подтверждённый доход. Уточняй отсутствующие даты, не выводи их из срока или сегодняшнего дня.':'')+(priorCalendar?' Сохранённый уникальный календарь составного отчёта доступен в context.tasks[].calendar. Для явного изменения только этого календаря используй continue/pin либо reference/pin с его handle; сервер сохранит исходные события. Не изменяй другие разделы отчёта и не выбирай календарь без указанного смысла.':'')};
}

/** Additive wire version; historical receipt schemas are reconstructed above. */
export function calendarFundingContract(call:CompletionInput):CompletionInput{
 const schema=structuredClone(call.schema) as any;let changed=false;
 function extend(node:any):void{
  if(!node||typeof node!=='object')return;
  if(Array.isArray(node.enum)&&node.enum.includes('deposit_maturity')&&node.enum.includes('payment_schedule')){
   node.enum=[...new Set([...node.enum,'deposit_opening'])];changed=true;
  }
  if(node.properties?.field?.enum?.[0]==='scheduleAnchors'&&node.properties.value){
   node.properties.value=structuredClone(calendarFundingAnchorsSchema);changed=true;return;
  }
  for(const child of Object.values(node))extend(child);
 }
 extend(schema);
 return changed?{...call,schema,prompt:call.prompt+'\nДля выплаты вклада обязательно уточни funding: already_funded — первоначальный капитал уже вне начальной ликвидности, new_opening — вклад открывается в плане. Для new_opening обязательна отдельная связь deposit_opening с датой внесения первоначального капитала, без ручного дублирования суммы. Все заданные пополнения должны иметь contribution_schedule, последний платёж совпадает с выплатой. От даты открытия месяцы считаются по годовщине дня либо по календарным месяцам при открытии первого или последнего дня месяца. Не выдумывай происхождение капитала и даты. При отсутствии сведений уточни.'}:call;
}
