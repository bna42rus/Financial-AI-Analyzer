import {specialReportFactKeys} from '../../../packages/analyzer/src/next/composition-fact-registry.ts';
/** Extend only current mixed-report wire; historical receipt fingerprints are reconstructed first. */
import {monthlyReportIntentSchema,savingsReviewIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {runtimeReportClauses,sourceCompositionSignal} from '../../../packages/analyzer/src/next/independent-composition.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import type {CompletionInput} from './assistant-workflow.ts';
export function specialReportUnderstanding(call:CompletionInput,input:ProviderInput):CompletionInput{
 const q=foldSource(input.question);
 if(input.context.pending||!runtimeReportClauses(input.question)&&!sourceCompositionSignal(input.question))return call;
 const monthly=/отчет/u.test(q)&&/бюджет/u.test(q)&&/кредит/u.test(q)&&/расход|трат/u.test(q);
 const saving=/экономи/u.test(q)&&/план|сокращени/u.test(q)&&/проверь|сравни|почему|объясни/u.test(q);
 if(!monthly&&!saving)return call;
 const schema=structuredClone(call.schema) as any;
 const actions=schema.anyOf?.find((a:any)=>a.properties?.relevance?.enum?.includes('financial'))?.properties?.intent?.anyOf;
 const step=actions?.find((a:any)=>a.properties?.action?.enum?.[0]==='report')?.properties?.parameters?.properties?.steps?.items?.properties;
 if(!Array.isArray(step?.intent?.anyOf))return call;
 if(monthly)step.intent.anyOf.push(structuredClone(monthlyReportIntentSchema));
 if(saving)step.intent.anyOf.push(structuredClone(savingsReviewIntentSchema));
 const fact=step.bindings?.items?.properties?.fact;if(Array.isArray(fact?.enum))fact.enum=[...new Set([...fact.enum,...specialReportFactKeys])];
 return {...call,schema,prompt:call.prompt+'\nОтдельный раздел monthly_report: общий месячный отчёт расходов, бюджетов и фактических платежей по кредитам; requestQuote — вся точная фраза этого раздела, binding new. Отдельный savings_review: объяснение или проверка сохранённого плана экономии; requestQuote — вся точная фраза раздела, binding continue с conditions pin при активном плане, иначе new. Эти разделы не складывай. Их собственные after и bindings пусты. Другие разделы могут ссылаться только на явно названные денежные факты report_expenses, report_loan_payments, saved_plan_base, planned_saving, actual_expenses, observed_saving, savings_variance; назначение baseRubles. Не превращай периодическую сумму или план в доступный капитал или месячный доход. Не опускай другие части запроса.'};
}

import {freshSavingsGraphClauses} from '../../../packages/analyzer/src/next/savings-followup.ts';
import {sourceCompositionContract} from './analyzer-next-source-composition-contract.ts';
import {boundedExtendedUnderstandingContract} from './analyzer-next-capability-contract.ts';
/** The unique newly compiled plan is selected by the compiler, not a model. */
export function freshSavingsGraphUnderstanding(call:CompletionInput,input:ProviderInput,legacy=false):CompletionInput{
 if(input.context.pending)return call;
 const clauses=freshSavingsGraphClauses(input.question);if(!clauses)return call;
 const initial=structuredClone(call.schema) as any;
 const find=(s:any)=>s.anyOf?.find((a:any)=>a.properties?.relevance?.enum?.includes('financial'))?.properties?.intent;
 const action=(a:any)=>a?.properties?.action?.enum?.[0];
 const first=find(initial)?.anyOf?.find((a:any)=>action(a)==='report'&&a.properties?.parameters?.properties?.steps);
 const source=(!first||clauses.quoted&&!first.properties.parameters.properties.steps.items.required?.includes('sourceQuote'))?sourceCompositionContract(call,input,true):call;
 const schema=structuredClone(source.schema) as any,financial=find(schema),actions=financial?.anyOf;
 if(!Array.isArray(actions))return call;
 const reports=actions.filter((a:any)=>action(a)==='report'&&a.properties?.parameters?.properties?.steps&&!a.properties.parameters.properties.revision);
 if(!reports.length)return call;
 for(const report of reports){
  const steps=report.properties.parameters.properties.steps,step=steps.items.properties;
  const variants=step.intent.anyOf??[step.intent];
  const read=variants.find((a:any)=>action(a)==='read');if(!read)continue;
  const calculate=find(initial)?.anyOf?.find((a:any)=>action(a)==='calculate');
  if(calculate&&!variants.some((a:any)=>action(a)==='calculate'))variants.push({...structuredClone(calculate),properties:{...structuredClone(calculate.properties),binding:structuredClone(read.properties.binding)}});
  const review={...structuredClone(savingsReviewIntentSchema),properties:{...structuredClone(savingsReviewIntentSchema.properties),binding:structuredClone(read.properties.binding)}};
  step.intent={anyOf:[...variants.filter((a:any)=>action(a)!=='savings_review'),review]};
  steps.maxItems=Math.max(steps.maxItems??0,clauses.parts.length);
 }
 financial.anyOf=actions.filter((a:any)=>reports.includes(a)||action(a)==='clarify');
 return boundedExtendedUnderstandingContract({...source,schema,prompt:source.prompt+'\nНовый план и его проверка в одном report: создание плана — read, metric=expenses, grouping=category, options.purpose=savings, с точными условиями и процентом. Проверка или объяснение именно этого нового плана — savings_review, binding=new, requestQuote равна полной фразе проверки; after=[], bindings=[]: '+(legacy?'связь с единственным предыдущим разделом плана докажет сервер.':'сервер выберет источник по явно указанному номеру плана (порядок планов, не всех разделов) или по уникальной категории среди рассчитанных планов. Если выбор неоднозначен, сохрани остальные расчёты; не выдумывай источник.')+' Не используй сохранённый план из context вместо нового. Не выбирай произвольно статью или период. Сохрани остальные действия.'},input);
}
