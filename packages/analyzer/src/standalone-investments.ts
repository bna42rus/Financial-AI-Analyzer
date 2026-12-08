import {assertClosedSchema} from './closed-schema.ts';
import {calculateInvestmentTrajectory,parseInvestmentTrajectory} from './planning-calculators.ts';
import {investmentCashflowSchema} from './investment-cashflow.ts';
import type {InvestmentCashflow} from './investment-cashflow.ts';
import type {ScenarioResult} from './scenario-calculators.ts';
import {validateDepositTaxInput,calculateDepositTax} from './deposit-tax-rules.ts';
import type {DepositTaxInput} from './deposit-tax-rules.ts';
import {expandCouponSchedule,annualizedBondYield} from './bond-calendar.ts';
import type {CouponSchedule} from './bond-calendar.ts';
import {investmentDiagnosticSchemas,investmentDiagnosticKinds,validateInvestmentDiagnostic,calculateInvestmentDiagnostic} from './investment-diagnostics.ts';
import type {InvestmentDiagnosticInput} from './investment-diagnostics.ts';

const closed=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const en=(v:readonly string[])=>({type:'string',enum:v});
const amount={type:'string',minLength:1,maxLength:40,pattern:'^(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'};
const signed={...amount,pattern:'^-?(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'};
const date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'};
const month={type:'integer',minimum:1,maximum:600};
const optionalRate={anyOf:[amount,{type:'null'}]};
const event=closed({date,amountRubles:amount});
const schedule={type:'array',maxItems:600,items:event};
export const bondCashflowSchema=closed({
 kind:en(['bond_cashflow']),quantity:{type:'integer',minimum:1,maximum:10000000},nominalRubles:amount,
 purchaseDate:date,exitDate:date,purchasePricePercent:amount,purchaseAccruedRubles:amount,exitKind:en(['sale','redemption']),
 exitPricePercent:amount,exitAccruedRubles:amount,entryFeesRubles:amount,exitFeesRubles:amount,coupons:schedule,redemptions:schedule,
 couponTaxPercent:optionalRate,capitalTaxPercent:optionalRate,
 depositComparison:closed({annualRatePercent:amount,feesRubles:amount,taxPercent:optionalRate})
},['kind','quantity','nominalRubles','purchaseDate','exitDate','purchasePricePercent','purchaseAccruedRubles','exitKind','exitPricePercent','exitAccruedRubles','entryFeesRubles','exitFeesRubles','coupons','redemptions','couponTaxPercent','capitalTaxPercent']);
export const standaloneCashflowSchema=closed({kind:en(['portfolio_cashflow']),initialRubles:amount,changePercent:signed,feesRubles:amount,months:month,monthlyAdditionRubles:amount,annualFeePercent:amount,cashflow:investmentCashflowSchema});
export const depositTaxSchema=closed({kind:en(['ru_deposit_tax']),taxYear:{type:'integer',minimum:2023,maximum:2100},residency:en(['resident','nonresident']),eligibleInterestRubles:amount,eligibleCarryoverRubles:amount,otherAggregateBaseRubles:amount});
export const standaloneInvestmentSchemas=[bondCashflowSchema,standaloneCashflowSchema,depositTaxSchema];
// Preserve legacy wire for previously received model receipts.
export const bondCashflowExtendedSchema=closed({...bondCashflowSchema.properties,couponSchedule:closed({firstDate:date,lastDate:date,interval:{type:'integer',minimum:1,maximum:366},intervalUnit:en(['days','months']),dayRule:en(['anchor','end_of_month']),amountRubles:amount})},bondCashflowSchema.required);
export const depositTaxExtendedSchema=closed({...depositTaxSchema.properties,appliedDeductionRubles:amount},depositTaxSchema.required);
export const standaloneInvestmentRuntimeSchemas=[bondCashflowExtendedSchema,standaloneCashflowSchema,depositTaxExtendedSchema,...investmentDiagnosticSchemas];
type Payment={date:string;amountRubles:string};
export type BondCashflowInput={kind:'bond_cashflow';quantity:number;nominalRubles:string;purchaseDate:string;exitDate:string;purchasePricePercent:string;purchaseAccruedRubles:string;exitKind:'sale'|'redemption';exitPricePercent:string;exitAccruedRubles:string;entryFeesRubles:string;exitFeesRubles:string;coupons:Payment[];couponSchedule?:CouponSchedule;redemptions:Payment[];couponTaxPercent:string|null;capitalTaxPercent:string|null;depositComparison?:{annualRatePercent:string;feesRubles:string;taxPercent:string|null}};
export type PortfolioCashflowInput={kind:'portfolio_cashflow';initialRubles:string;changePercent:string;feesRubles:string;months:number;monthlyAdditionRubles:string;annualFeePercent:string;cashflow:InvestmentCashflow};
export type StandaloneInvestmentInput=BondCashflowInput|PortfolioCashflowInput|DepositTaxInput|InvestmentDiagnosticInput;
export const standaloneInvestmentKinds=['bond_cashflow','portfolio_cashflow','ru_deposit_tax',...investmentDiagnosticKinds] as const;
const fail=():never=>{throw new TypeError('CALCULATOR_INPUT_INVALID');};
const rounded=(a:bigint,b:bigint)=>a<0n?-((-a+b/2n)/b):(a+b/2n)/b;
const positive=(n:bigint)=>n>0n?n:0n;
const dayMs=86400000;
function day(value:string){const n=Date.parse(value+'T00:00:00Z');if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==value)fail();return n;}
function bondTerms(input:BondCashflowInput,parseMoney:(v:string)=>string){
 const money=(s:string)=>BigInt(parseMoney(s)),percent=(s:string,max=10000n)=>{const n=money(s);if(n>max)fail();return n;};
 const start=day(input.purchaseDate),end=day(input.exitDate),days=(end-start)/dayMs;
 if(days<1||days>36525)fail();
 const nominal=money(input.nominalRubles),quantity=BigInt(input.quantity),price=percent(input.purchasePricePercent,100000n),exit=percent(input.exitPricePercent,100000n);
 const accrued=money(input.purchaseAccruedRubles),exitAccrued=money(input.exitAccruedRubles);
 if(nominal===0n||price===0n||input.exitKind==='redemption'&&exitAccrued!==0n)fail();
 const entryFee=money(input.entryFeesRubles),exitFee=money(input.exitFeesRubles);
 const couponTax=input.couponTaxPercent===null?null:percent(input.couponTaxPercent),capitalTax=input.capitalTaxPercent===null?null:percent(input.capitalTaxPercent);
 const events=new Map<string,{coupon:bigint;principal:bigint}>();
 const coupons=[...input.coupons,...(input.couponSchedule?expandCouponSchedule(input.couponSchedule,input.purchaseDate,input.exitDate,parseMoney):[])];
 if(coupons.length>600)fail();
 for(const [key,items] of [['coupon',coupons],['principal',input.redemptions]] as const){
  const seen=new Set<string>();
  for(const e of items){
   const when=day(e.date),amount=money(e.amountRubles);
   // Settlement-date ownership is not implied. Final principal settlement is
   // exclusively the exit event; amortization events must precede it.
   if(when<=start||when>end||key==='principal'&&when===end||seen.has(e.date)||!amount)fail();
   seen.add(e.date);const row=events.get(e.date)??{coupon:0n,principal:0n};row[key]=amount;events.set(e.date,row);
  }
 }
 const amortized=[...events.values()].reduce((s,e)=>s+e.principal,0n);
 if(amortized>=nominal)fail();
 const cleanCost=rounded(nominal*price,10000n)*quantity,dirtyCost=cleanCost+accrued*quantity,initialCost=dirtyCost+entryFee;
 if(initialCost<=0n||initialCost>1000000000000000n)fail();
 const exitClean=rounded((nominal-amortized)*exit,10000n)*quantity,exitGross=exitClean+exitAccrued*quantity;
 if(input.depositComparison){percent(input.depositComparison.annualRatePercent,100000n);money(input.depositComparison.feesRubles);if(input.depositComparison.taxPercent!==null)percent(input.depositComparison.taxPercent);}
 return {money,days,quantity,nominal,amortized,cleanCost,dirtyCost,initialCost,entryFee,exitFee,couponTax,capitalTax,events,exitGross,exitClean};
}
export function parseStandaloneInvestment(raw:unknown,money:(v:string)=>string):StandaloneInvestmentInput{
 try{assertClosedSchema(raw,{anyOf:standaloneInvestmentRuntimeSchemas});}catch{fail();}
 const input=structuredClone(raw) as StandaloneInvestmentInput;
 if(input.kind==='bond_risk'||input.kind==='ru_securities_tax'){validateInvestmentDiagnostic(input,money);return input;}
 if(input.kind==='bond_cashflow'){bondTerms(input,money);return input;}
 if(input.kind==='ru_deposit_tax'){
  validateDepositTaxInput(input,money);
  return input;
 }
 parseInvestmentTrajectory(portfolioInput(input),money);return input;
}
function portfolioInput(input:PortfolioCashflowInput){
 const {initialRubles,changePercent,feesRubles,months,monthlyAdditionRubles,annualFeePercent,cashflow}=input;
 return {kind:'investment_change' as const,initialRubles,changePercent,feesRubles,trajectory:{months,monthlyAdditionRubles,annualFeePercent,cashflow}};
}
/** All amounts in exact minor units; annualized yield is a separately
 * bounded numerical root over the verified scenario cashflows. */
export function calculateStandaloneInvestment(raw:unknown,money:(v:string)=>string):ScenarioResult{
 const input=parseStandaloneInvestment(raw,money);
 if(input.kind==='bond_risk'||input.kind==='ru_securities_tax')return calculateInvestmentDiagnostic(input,money);
 if(input.kind==='ru_deposit_tax')return calculateDepositTax(input,money);
 if(input.kind==='portfolio_cashflow'){
  const r=calculateInvestmentTrajectory(portfolioInput(input),money);
  return {...r,kind:input.kind,input};
 }
 const t=bondTerms(input,money),{quantity:q,events}=t;
 let grossCoupons=0n,couponTax=0n,amortized=0n,cash=-t.initialCost;
 const days:NonNullable<ScenarioResult['days']>=[{date:input.purchaseDate,amountMinor:cash.toString(),closingMinor:cash.toString()}];
 const grossFlows=[{date:input.purchaseDate,amountMinor:(-t.dirtyCost).toString()}];
 for(const [date,e] of [...events.entries()].sort(([a],[b])=>a.localeCompare(b))){
  const coupon=e.coupon*q,principal=e.principal*q,tax=t.couponTax===null?0n:rounded(coupon*t.couponTax,10000n);
  grossCoupons+=coupon;couponTax+=tax;amortized+=principal;
  const flow=coupon-tax+principal;cash+=flow;
  grossFlows.push({date,amountMinor:(coupon+principal).toString()});
  days.push({date,amountMinor:flow.toString(),closingMinor:cash.toString()});
 }
 // This explicitly hypothetical basis is NOT a jurisdiction's tax rule.
 const capitalGain=amortized+t.exitGross-t.initialCost-t.exitFee;
 const capitalTax=t.capitalTax===null?0n:rounded(positive(capitalGain)*t.capitalTax,10000n);
 const finalFlow=t.exitGross-t.exitFee-capitalTax;cash+=finalFlow;
 const last=days.at(-1)!;
 if(last.date===input.exitDate){last.amountMinor=(BigInt(last.amountMinor)+finalFlow).toString();last.closingMinor=cash.toString();}
 else days.push({date:input.exitDate,amountMinor:finalFlow.toString(),closingMinor:cash.toString()});
 const grossLast=grossFlows.at(-1)!;
 if(grossLast.date===input.exitDate)grossLast.amountMinor=(BigInt(grossLast.amountMinor)+t.exitGross).toString();
 else grossFlows.push({date:input.exitDate,amountMinor:t.exitGross.toString()});
 const finalCash=t.initialCost+cash;
 const metrics:ScenarioResult['metrics']=[];
 const metric=(metricId:string|null,label:string,value:bigint,unit:'money'|'count'|'percent'='money')=>metrics.push({...(metricId?{metricId}:{}),label,value:value.toString(),unit});
 metric("initial_cost",'Первоначальные затраты с НКД и комиссией',t.initialCost);
 metric(null,'Чистая цена покупки всех бумаг',t.cleanCost);
 metric(null,'НКД при покупке',t.dirtyCost-t.cleanCost);
 metric("coupons",'Купоны до заданного налога',grossCoupons);
 metric(null,'Возврат части номинала до выхода',amortized);
 metric("payout",'Выплата при выходе с НКД',t.exitGross);
 metric("cost",'Все комиссии',t.entryFee+t.exitFee);
 metric(null,'Условный налог с купонов',couponTax);
 metric(null,'Условный налог с результата продажи или погашения',capitalTax);
 metric("ending",'Чистая сумма всех выплат после заданных удержаний',finalCash);
 metric("net_result",'Финансовый результат',cash);
 metric(null,'Результат к первоначальным затратам за весь срок',rounded(cash*10000n,t.initialCost),'percent');
 metric(null,'Дней владения',BigInt(t.days),'count');
 metric(null,'Оставшийся номинал перед выходом', (t.nominal-t.amortized)*q);
 const assumptions=[
  'Количество неизменно. Чистая цена каждой бумаги округляется до копейки от процента номинала, НКД задан рублями на бумагу, комиссии — общей суммой. Купоны и амортизация заданы на одну бумагу по датам после покупки; при выходе цена считается от оставшегося номинала. В дату выхода купон суммируется с выходом; отдельное погашение номинала в эту дату запрещено.',
  'Все выплаты сохраняются без реинвестирования. Календарь показывает денежные потоки и накопленный результат относительно первоначальных затрат, а не рыночную стоимость портфеля.',
  input.couponTaxPercent===null?'Налог с купонов не задан, не учтён.':'Условное удержание с каждого купона '+input.couponTaxPercent+'%.',
  input.capitalTaxPercent===null?'Налог с результата продажи или погашения не задан, не учтён.':'Условный налог '+input.capitalTaxPercent+'% от положительной разницы между возвратом номинала и выплатой при выходе за вычетом первоначальных затрат и комиссии выхода. Купоны в эту базу не входят. Это не налоговая норма; не учтены особые правила НКД, льготы, зачёт убытков и налоговые периоды.',
  'Цена выхода, выплаты, комиссии и налоги — условия сценария, не обещание эмитента или биржевые котировки. Доля результата за весь срок не является годовой доходностью или официальной доходностью к погашению. Дефолт, перенос выплаты и возможность продажи по заданной цене не подтверждены.',
 ];
 if(input.depositComparison){
  const d=input.depositComparison,interest=rounded(t.initialCost*t.money(d.annualRatePercent)*BigInt(t.days),3650000n),fee=t.money(d.feesRubles);
  const tax=d.taxPercent===null?0n:rounded(positive(interest-fee)*t.money(d.taxPercent),10000n);
  const total=t.initialCost+interest-fee-tax;
  metric(null,'Проценты сравниваемого вклада',interest);metric(null,'Чистый итог сравниваемого вклада',total);metric(null,'Разница итога в пользу облигаций',finalCash-total);
  assumptions.push('Сравниваемый вклад: те же первоначальные затраты, точный календарный срок '+t.days+' дней, простые проценты ACT/365, без капитализации. Комиссия и заданный условный налог с положительных процентов за вычетом комиссии в конце. '+(d.taxPercent===null?'Налог вклада не учтён.':'Налог вклада '+d.taxPercent+'%.')+' Не сравнивает доступность денег до конца срока, гарантии или риск потерь.');
  const omitted=[d.taxPercent,input.couponTaxPercent,input.capitalTaxPercent].filter(rate=>rate===null).length;
  if(omitted!==0&&omitted!==3)assumptions.push('Налоги учтены несимметрично: разница не является полным сравнением чистой доходности.');
 }
 // Append rather than reorder the stable metric indexes already used by
 // composition and persisted answers.
 const gross=annualizedBondYield(grossFlows),net=annualizedBondYield(days);
 const describe=(r:ReturnType<typeof annualizedBondYield>)=>'unavailable'in r?(r.unavailable==='no_payout'?'нет положительных выплат':r.unavailable==='nonconventional'?'после покупки есть отрицательный денежный поток, единственность корня не доказана':'доходность вне числового диапазона модели'):'';
 if('basisPoints'in gross)metric(null,input.exitKind==='redemption'?'Расчётная годовая доходность к погашению до комиссий и налогов':'Годовая доходность сценария продажи до комиссий и налогов',BigInt(gross.basisPoints),'percent');
 else assumptions.push('Годовая доходность до комиссий и налогов не рассчитана: '+describe(gross)+'.');
 if('basisPoints'in net)metric(null,'Годовая XIRR после заданных удержаний',BigInt(net.basisPoints),'percent');
 else assumptions.push('XIRR не рассчитана: '+describe(net)+'.');
 assumptions.push('XIRR: единственный корень дисконтированных денежных потоков по ACT/365, округление до 0,01 процентного пункта. Доходность к погашению — расчёт по указанному полному графику, не официальная биржевая YTM; для продажи это сценарная доходность владения. Не гарантирует доходность или возможность реинвестировать по этой ставке.');
 if(input.couponSchedule)assumptions.push('Периодический график купонов развёрнут от первой до последней явно заданной даты, с выбранным календарным правилом; включены только даты после покупки и не позднее выхода. Суммы фиксированы на бумагу, а не прогноз плавающего купона; принадлежность выплат в дату расчёта сделки определяется условиями сценария.');
 return {version:'cashneuro-scenario/1',kind:input.kind,input,title:'Денежные потоки облигаций по заданным условиям',metrics,rows:[],days,assumptions};
}
