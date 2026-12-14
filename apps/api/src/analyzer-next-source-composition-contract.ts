import {maxCompositionSections} from '../../../packages/analyzer/src/next/independent-composition.ts';
import type {CompletionInput} from './assistant-workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {needsSourceComposition} from '../../../packages/analyzer/src/next/education-composition.ts';
import {intentSchema,independentReadReportSchema,standaloneInvestmentRuntimeIntentSchema,cashflowCalendarIntentSchema,registryCalendarIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {groupedCalculationSchema} from '../../../packages/analyzer/src/next/calculation-understanding.ts';
import {compositionBindingFields,compositionLoanBindingFields,compositionReadBindingFields,compositionExtraBindingFields,compositionFactKeys,compositionExtraFactKeys} from '../../../packages/analyzer/src/next/composition-bindings.ts';
import {standaloneInvestmentFactKeys,investmentDiagnosticFactKeys,cashflowCalendarFactKeys} from '../../../packages/analyzer/src/next/composition-fact-registry.ts';
import {calendarScheduleFacts} from '../../../packages/analyzer/src/cashflow-calendar.ts';
import {registryReferenceSignal} from '../../../packages/analyzer/src/obligations.ts';
import {publicBankScenarioSignal} from '../../../packages/analyzer/src/next/public-bank-scenario.ts';
import {publicBankScenarioIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {runtimeReportClauses} from '../../../packages/analyzer/src/next/independent-composition.ts';

export function sourceCompositionContract(call:CompletionInput,input:ProviderInput,extended=false,historicalBank=false):CompletionInput{
 const publicBank=historicalBank&&(runtimeReportClauses(input.question)??[]).some(publicBankScenarioSignal);
 if(input.context.pending||!extended&&!needsSourceComposition(input.question)&&!publicBank)return call;
 const schema=structuredClone(call.schema) as any;
 const actions=schema.anyOf?.[0]?.properties?.intent?.anyOf;
 if(!Array.isArray(actions))return call;
 const action=(a:any)=>a?.properties?.action?.enum?.[0];
 const graph=structuredClone(independentReadReportSchema) as any;
 if(extended)graph.properties.parameters.properties.steps.maxItems=maxCompositionSections;
 const step=graph.properties.parameters.properties.steps.items;
 const properties=step.properties;
 const binding={type:'object',additionalProperties:false,required:['mode'],properties:{mode:{type:'string',enum:['new']}}};
 const read=structuredClone(properties.intent);
 const calculate=structuredClone((groupedCalculationSchema as any).anyOf[0].properties.intent.anyOf.find((a:any)=>action(a)==='calculate'));
 const explain=structuredClone((intentSchema as any).anyOf.find((a:any)=>action(a)==='explain'));
 const branch=(a:any)=>a.properties.parameters.anyOf;
 const additions=[...branch(standaloneInvestmentRuntimeIntentSchema),...branch(registryReferenceSignal(input.question)?registryCalendarIntentSchema:cashflowCalendarIntentSchema)];
 calculate.properties.parameters.anyOf.push(...structuredClone(additions.filter(a=>!branch(calculate).some((b:any)=>b.properties.calculator.enum[0]===a.properties.calculator.enum[0]))));
 for(const child of [read,calculate,explain])child.properties.binding=binding;
 explain.properties.parameters.properties.subject.anyOf=explain.properties.parameters.properties.subject.anyOf.filter((s:any)=>['concept','result'].includes(s.properties.kind.enum[0]));
 const publicBranch=structuredClone(publicBankScenarioIntentSchema);
 publicBranch.properties.binding=binding;
 properties.intent={anyOf:[read,calculate,explain,...(publicBank?[publicBranch]:[])]};
 properties.sourceQuote={type:'string',minLength:1,maxLength:1000};step.required.push('sourceQuote');
 properties.after={type:'array',maxItems:extended?maxCompositionSections-1:5,items:properties.key};
 properties.bindings={type:'array',maxItems:20,items:{type:'object',additionalProperties:false,required:['field','step','fact'],properties:{
  field:{type:'string',enum:[...new Set([...compositionBindingFields,...compositionLoanBindingFields,...compositionReadBindingFields,...compositionExtraBindingFields,'entries'])]},
  step:properties.key,fact:{type:'string',enum:[...new Set([...compositionFactKeys,...compositionExtraFactKeys,...standaloneInvestmentFactKeys,...investmentDiagnosticFactKeys,...cashflowCalendarFactKeys,...calendarScheduleFacts])]}}}};
 graph.properties.presentation.properties.format.enum=['auto'];graph.properties.presentation.properties.detail.enum=['normal'];
 schema.anyOf[0].properties.intent.anyOf=[...actions.filter((a:any)=>action(a)!=='report'),graph];
 if(publicBank)call={...call,prompt:call.prompt+'\nДля раздела с явно запрошенным расчётом по опубликованному банковскому тарифу используй source/bank_offer_scenario. amountQuote и termQuote копируй с единицами из этого раздела; неизвестное значение передавай как null. Ставку и применимость устанавливает сервер.'};
 return {...call,schema,prompt:call.prompt+'\nЕсли реплика содержит самостоятельные финансовые задачи, используй report. Просьба показать график или таблицу того же расчёта не является самостоятельной задачей: сохраняй её в presentation единственного действия. Для каждого шага sourceQuote — точный непрерывный фрагмент исходного question в исходном порядке, без исправлений, сокращений и повторов. Вне цитат допустимы только разделители и нейтральные союзы (и, затем, а также, потом, после этого). Нельзя пропускать условия, отрицания, числа, даты, ограничения или смешивать общий параметр с другим шагом. Используй read, calculate, explain с binding=new. Все edits.quote и условия должны происходить из соответствующего sourceQuote. Для результата предыдущего шага передай явную типизированную связь after/bindings, не придумывай сумму. Для объяснения результата непосредственно предыдущего шага используй explain result и after без bindings. Для графика платежей используй entries/payment_schedule; для вкладов и накоплений — entries/contribution_schedule, deposit_maturity, и буквальные scheduleAnchors. Если нельзя без потери смысла разделить запрос либо выполнить хотя бы одно действие — ambiguous. Не исполняй только удобную часть.'};
}
