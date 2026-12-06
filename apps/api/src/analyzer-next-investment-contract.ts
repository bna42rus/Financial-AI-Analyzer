import {investmentDiagnosticFacts,investmentDiagnosticFactKeys} from '../../../packages/analyzer/src/next/composition-fact-registry.ts';
import {standaloneInvestmentFacts,standaloneInvestmentFactKeys} from '../../../packages/analyzer/src/next/composition-fact-registry.ts';
import {dependentCompositionSignal} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {educationCompositionClauses} from '../../../packages/analyzer/src/next/education-composition.ts';
import {standaloneInvestmentIntentSchema,standaloneInvestmentRuntimeIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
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
  if(saved==='bond_cashflow'||saved==='portfolio_cashflow'||saved==='ru_deposit_tax')kinds.add(saved);else return call;
 }else{
  if(/облигац/u.test(q)&&/(?:номинал|нкд|купон|погашени|цен[аыу]|посчитай|рассчитай|сколько)/u.test(q))kinds.add('bond_cashflow');
  if(/(?:портфел|инвестиц)/u.test(q)&&/(?:траектор|денежн\p{L}* поток|купон|ежемесячн\p{L}* взнос|инфляци)/u.test(q))kinds.add('portfolio_cashflow');
  if(/(?:налог|ндфл)/u.test(q)&&/вклад|процентн\p{L}* доход/u.test(q)&&/(?:202\d|налогов\p{L}* год|резидент|за год|по закону|по правилам)/u.test(q))kinds.add('ru_deposit_tax');
  if(saved==='bond_cashflow'||saved==='portfolio_cashflow'||saved==='ru_deposit_tax')kinds.add(saved);
 }
 if(!kinds.size)return call;
 const schema=structuredClone(call.schema) as any,financial=schema.anyOf?.[0]?.properties?.intent;
 if(!financial?.anyOf||financial.anyOf.some((a:any)=>a.properties?.action?.enum?.[0]==='goal'))return call;
 const extension=structuredClone(standaloneInvestmentIntentSchema) as any;
 extension.properties.parameters.anyOf=extension.properties.parameters.anyOf.filter((b:any)=>kinds.has(b.properties.calculator.enum[0]));
 const current=financial.anyOf.find((a:any)=>a.properties?.action?.enum?.[0]==='calculate');
 if(current?.properties?.parameters?.anyOf)current.properties.parameters.anyOf.push(...extension.properties.parameters.anyOf);
 else financial.anyOf.push(extension);
 return {...call,schema,prompt:call.prompt+'\nРасширенные инвестиционные расчёты: bond_cashflow — явно заданная покупка количества облигаций, номинал на бумагу, чистые цены покупки и выхода (% от номинала), НКД на бумагу, даты ISO, exitKind=sale/redemption, комиссии общей суммой, coupons/redemptions — явные даты и рубли на бумагу. При погашении НКД выхода 0, амортизация строго до выхода, не повторяй номинал в купонах. couponTaxPercent/capitalTaxPercent — только явно заданные условные ставки, null только если пользователь просит не учитывать. Пустые графики только при явном отсутствии выплат. depositComparison — только если явно задана ставка простого вклада ACT/365 на тот же срок, комиссия и условная ставка налога. portfolio_cashflow — начальная сумма, годовое изменение стоимости, срок, месячный взнос, годовая комиссия, комиссия выхода, cashflow с instrument=cash/deposit/portfolio, указанными налогом/инфляцией, купонами, ценовыми событиями. Купоны только если явно указана база price (без купонов) и способ cash/reinvest. Цитата вложенного графика включает все его события и единицы. ru_deposit_tax — расчёт по исторической версии НДФЛ РФ: taxYear (год из запроса, не дата уплаты), residency=resident/nonresident только при явном статусе, eligibleInterestRubles — полученные учитываемые проценты по всем банкам, eligibleCarryoverRubles — подтверждённый применимый остаток превышения прошлых лет по долгосрочным вкладам, otherAggregateBaseRubles — прочая уже определённая база п.6 ст.210, не зарплата и не выручка. Не угадывай нули. Сервер имеет подтверждённую историческую версию за 2025 год; другой год не подменяй 2025. Не выводи факты рынка или налоговые нормы из памяти. Не меняй цель, не выдавай один расчёт за смешанную задачу; при неизвестных условиях оставь поле незаполненным. При продолжении сохраняй исходные параметры.'};
}

/** Graph affordance for the same standalone registry. Retain the previous
 * standalone call for stored fingerprints before this version is applied. */
export function standaloneInvestmentGraphContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 if(input.context.pending)return call;
 const schema=structuredClone(call.schema) as any,financial=schema.anyOf?.[0]?.properties?.intent;
 if(!financial?.anyOf)return call;
 const action=(a:any)=>a.properties?.action?.enum?.[0];
 const calculate=financial.anyOf.find((a:any)=>action(a)==='calculate');
 const branches=calculate?.properties?.parameters?.anyOf?.filter((b:any)=>Object.hasOwn(standaloneInvestmentFacts,b.properties.calculator.enum[0]));
 if(!branches?.length)return call;
 const graph=financial.anyOf.find((a:any)=>action(a)==='report'),step=graph?.properties?.parameters?.properties?.steps?.items?.properties;
 const children=step?.intent?.anyOf;
 if(!Array.isArray(children))return call;
 const child=children.find((a:any)=>action(a)==='calculate');
 if(!child?.properties?.parameters?.anyOf)return call;
 child.properties.parameters.anyOf.push(...branches.filter((b:any)=>!child.properties.parameters.anyOf.some((c:any)=>c.properties.calculator.enum[0]===b.properties.calculator.enum[0])));
 const fact=step?.bindings?.items?.properties?.fact;
 if(Array.isArray(fact?.enum))fact.enum=[...new Set([...fact.enum,...standaloneInvestmentFactKeys])];
 if(dependentCompositionSignal(input.question)||educationCompositionClauses(input.question))financial.anyOf=financial.anyOf.filter((a:any)=>action(a)==='report'||action(a)==='clarify');
 const inventory=Object.entries(standaloneInvestmentFacts).map(([kind,descriptors])=>kind+': '+Object.keys(descriptors).join(', ')).join('; ');
 return {...call,schema,prompt:call.prompt+'\nВ составном отчёте разрешены самостоятельные инвестиционные и налоговые калькуляторы как дочерние calculate/new. Допустимые ключи результатов: '+inventory+'. Не путай сумму выплаты при выходе с итогом всех выплат, налогооблагаемую базу с налогом, сценарный итог с фактическим доступным капиталом. Связь задаётся только при явном выборе результата; не выдумывай значение и не теряй остальные разделы.'};
}

/** Add calendar capability only after reconstructing the legacy graph and
 * its fingerprint. Replace the matching calculator branch at each level. */
export function bondCalendarContract(call:CompletionInput):CompletionInput{
 const schema=structuredClone(call.schema) as any;
 const branch=(standaloneInvestmentRuntimeIntentSchema as any).properties.parameters.anyOf.find((b:any)=>b.properties.calculator.enum[0]==='bond_cashflow');
 let changed=false;
 const visit=(node:any)=>{
  if(!node||typeof node!=='object')return;
  if(Array.isArray(node)){for(const child of node)visit(child);return;}
  if(Array.isArray(node.anyOf)){
   const index=node.anyOf.findIndex((b:any)=>b.properties?.calculator?.enum?.[0]==='bond_cashflow');
   if(index>=0){node.anyOf[index]=structuredClone(branch);changed=true;}
  }
  for(const value of Object.values(node))visit(value);
 };
 visit(schema);
 return changed?{...call,schema,prompt:call.prompt+'\nДля фиксированных периодических купонов bond_cashflow передай couponSchedule={firstDate,lastDate,interval,intervalUnit:days/months,dayRule:anchor/end_of_month,amountRubles}. Даты и правило должны быть явно известны; lastDate — дата последнего купона, не произвольный предел. Не перечисляй выдуманные будущие даты. coupons содержит только дополнительные явно заданные разовые выплаты. Если график единственный, сервер не требует отдельный пустой массив coupons. Не считай ставку плавающего купона постоянной. YTM/XIRR вычислит сервер по подтверждённому сценарию.'}:call;
}

export function historicalDepositTaxContract(call:CompletionInput):CompletionInput{
 const schema=structuredClone(call.schema) as any;
 const branch=(standaloneInvestmentRuntimeIntentSchema as any).properties.parameters.anyOf.find((b:any)=>b.properties.calculator.enum[0]==='ru_deposit_tax');
 let changed=false;
 const visit=(node:any)=>{
  if(!node||typeof node!=='object')return;
  if(Array.isArray(node)){for(const child of node)visit(child);return;}
  if(Array.isArray(node.anyOf)){
   const index=node.anyOf.findIndex((b:any)=>b.properties?.calculator?.enum?.[0]==='ru_deposit_tax');
   if(index>=0){node.anyOf[index]=structuredClone(branch);changed=true;}
  }
  for(const value of Object.values(node))visit(value);
 };
 visit(schema);
 // Keep the earlier prompt verbatim for fingerprint reconstruction above
 // this layer, but remove contradictory year scope in the current call.
 return changed?{...call,schema,prompt:call.prompt.replace('Сервер имеет подтверждённую историческую версию за 2025 год; другой год не подменяй 2025.','Сервер имеет проверенные версии за 2023, 2024 и 2025 годы; не переноси правила на незавершённый или иной год.').replace('otherAggregateBaseRubles — прочая уже определённая база п.6 ст.210, не зарплата и не выручка.','otherAggregateBaseRubles — прочая уже определённая соответствующая налоговая база по правилам заданного года (для 2025 года п.6 ст.210, без зарплаты). Не используй валовые доходы или выручку вместо налоговой базы.')+'\nДля 2023 и 2024 годов применяется порог 5 млн ₽; для 2025 года — 2,4 млн ₽ у резидента, 15% у нерезидента. appliedDeductionRubles — только явно подтверждённая применимая к процентам сумма вычетов за 2023–2024 годы. Не рассчитывай право на вычет из суммы расходов и не применяй его к процентам 2025 года.'}:call;
}

export function investmentDiagnosticContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 const q=foldSource(input.question),pending=input.context.pending,active=input.context.tasks.find(t=>t.handle===input.context.active),saved=pending?.calculator??(active?.kind==='calculation'?active.calculator:undefined);
 const kinds=new Set<string>();
 if(pending&&!explicitNewCompositionTask(q)){
  if(saved&&Object.hasOwn(investmentDiagnosticFacts,saved))kinds.add(saved);else return call;
 }else{
  if(/налог|ндфл/u.test(q)&&/ценн\p{L}* бумаг|облигац|акци|брокер/u.test(q))kinds.add('ru_securities_tax');
  if(/облигац/u.test(q)&&/риск|ликвидност|дефолт|спред|стакан|глубин|стресс/u.test(q))kinds.add('bond_risk');
  if(saved&&Object.hasOwn(investmentDiagnosticFacts,saved))kinds.add(saved);
 }
 if(!kinds.size)return call;
 const schema=structuredClone(call.schema) as any,financial=schema.anyOf?.[0]?.properties?.intent;
 if(!financial?.anyOf||financial.anyOf.some((a:any)=>a.properties?.action?.enum?.[0]==='goal'))return call;
 const action=(a:any)=>a.properties?.action?.enum?.[0],extension=structuredClone(standaloneInvestmentRuntimeIntentSchema) as any;
 extension.properties.parameters.anyOf=extension.properties.parameters.anyOf.filter((b:any)=>kinds.has(b.properties.calculator.enum[0]));
 const branches=extension.properties.parameters.anyOf;
 const add=(actions:any[])=>{
  const calculate=actions.find(a=>action(a)==='calculate');
  if(calculate?.properties?.parameters?.anyOf)calculate.properties.parameters.anyOf.push(...branches.filter((b:any)=>!calculate.properties.parameters.anyOf.some((c:any)=>c.properties.calculator.enum[0]===b.properties.calculator.enum[0])).map((b:any)=>structuredClone(b)));
  else actions.push(structuredClone(extension));
 };
 const step=financial.anyOf.find((a:any)=>action(a)==='report')?.properties?.parameters?.properties?.steps?.items?.properties;
 if(Array.isArray(step?.intent?.anyOf)){
  add(step.intent.anyOf);const fact=step?.bindings?.items?.properties?.fact;
  if(Array.isArray(fact?.enum))fact.enum=[...new Set([...fact.enum,...investmentDiagnosticFactKeys])];
 }
 if(!dependentCompositionSignal(input.question)&&!educationCompositionClauses(input.question))add(financial.anyOf);
 else if(!step?.intent?.anyOf)return call;
 return {...call,schema,prompt:call.prompt+'\nru_securities_tax: резидент РФ, исторический 2025 или предварительный 2026, только обычная база ценных бумаг п.6 ст.210 без дивидендов и особых статусов. securitiesTaxBase mode=confirmed_base с явно названной подтверждённой baseRubles либо documented_components с отдельно подтверждёнными incomeRubles, eligibleExpensesRubles, eligibleCarryoverLossRubles, eligibleDeductionRubles одной совместимой категории. Не выводи признанные расходы/льготы/налоговую базу из оборота. otherAggregateBaseRubles — прочая соответствующая база без этой суммы, зарплаты, дивидендов. withheldRubles только явно относящееся к этой базе удержание. bond_risk: количество, оставшийся номинал, базовая чистая цена, явно заданный процент падения цены и отдельный процент возмещения при дефолте. quoteSnapshot и rating — только предоставленные пользователем факты с датой, не актуальные данные из памяти. Не угадывай bid/ask, объёмы, рейтинг, вероятность дефолта, не объединяй сценарии. Никаких обещаний доходности или покупки; сервер вычислит показатели и ограничения. Ключи фактов для связей: ru_securities_tax tax_base, tax; bond_risk principal, ending, shortfall, payout. Не превращай чистую стоимость в доступный банковский остаток.'};
}
