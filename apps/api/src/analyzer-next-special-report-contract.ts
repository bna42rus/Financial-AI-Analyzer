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
