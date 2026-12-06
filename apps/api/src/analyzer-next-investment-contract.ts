import {standaloneInvestmentIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import type {CompletionInput} from './assistant-workflow.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {explicitNewCompositionTask} from '../../../packages/analyzer/src/next/independent-composition.ts';
/** Versioned semantic affordance. Old fingerprints are reconstructed first.
 * Scope selection is not evidence or authorization: the shared compiler
 * and independent review remain mandatory for non-local formulations. */
export function standaloneInvestmentContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 const q=foldSource(input.question),pending=input.context.pending,active=input.context.tasks.find(t=>t.handle===input.context.active);
 const saved=pending?.calculator??(active?.kind==='calculation'?active.calculator:undefined);
 const kinds=new Set<string>();
 if(pending&&!explicitNewCompositionTask(q)){
  if(saved==='bond_cashflow'||saved==='portfolio_cashflow')kinds.add(saved);else return call;
 }else{
  if(/облигац/u.test(q)&&/(?:номинал|нкд|купон|погашени|цен[аыу]|посчитай|рассчитай|сколько)/u.test(q))kinds.add('bond_cashflow');
  if(/(?:портфел|инвестиц)/u.test(q)&&/(?:траектор|денежн\p{L}* поток|купон|ежемесячн\p{L}* взнос|инфляци)/u.test(q))kinds.add('portfolio_cashflow');
  if(saved==='bond_cashflow'||saved==='portfolio_cashflow')kinds.add(saved);
 }
 if(!kinds.size)return call;
 const schema=structuredClone(call.schema) as any,financial=schema.anyOf?.[0]?.properties?.intent;
 if(!financial?.anyOf||financial.anyOf.some((a:any)=>a.properties?.action?.enum?.[0]==='goal'))return call;
 const extension=structuredClone(standaloneInvestmentIntentSchema) as any;
 extension.properties.parameters.anyOf=extension.properties.parameters.anyOf.filter((b:any)=>kinds.has(b.properties.calculator.enum[0]));
 const current=financial.anyOf.find((a:any)=>a.properties?.action?.enum?.[0]==='calculate');
 if(current?.properties?.parameters?.anyOf)current.properties.parameters.anyOf.push(...extension.properties.parameters.anyOf);
 else financial.anyOf.push(extension);
 return {...call,schema,prompt:call.prompt+'\nРасширенные инвестиционные расчёты: bond_cashflow — явно заданная покупка количества облигаций, номинал на бумагу, чистые цены покупки и выхода (% от номинала), НКД на бумагу, даты ISO, exitKind=sale/redemption, комиссии общей суммой, coupons/redemptions — явные даты и рубли на бумагу. При погашении НКД выхода 0, амортизация строго до выхода, не повторяй номинал в купонах. couponTaxPercent/capitalTaxPercent — только явно заданные условные ставки, null только если пользователь просит не учитывать. Пустые графики только при явном отсутствии выплат. depositComparison — только если явно задана ставка простого вклада ACT/365 на тот же срок, комиссия и условная ставка налога. portfolio_cashflow — начальная сумма, годовое изменение стоимости, срок, месячный взнос, годовая комиссия, комиссия выхода, cashflow с instrument=cash/deposit/portfolio, указанными налогом/инфляцией, купонами, ценовыми событиями. Купоны только если явно указана база price (без купонов) и способ cash/reinvest. Цитата вложенного графика включает все его события и единицы. Не выводи факты рынка или налоговые нормы из памяти. Не меняй цель, не выдавай один расчёт за смешанную задачу; при неизвестных условиях оставь поле незаполненным. При продолжении сохраняй исходные параметры.'};
}
