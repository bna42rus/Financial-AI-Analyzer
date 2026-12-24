import type {ExactMoneyObserver} from './native-exact-money.ts';
import {monthlyAccount} from './monthly-account-core.ts';
import {roundNonnegativeRatio as round} from './calculator-math-core.ts';
import {monthlyInvestment} from './investment-core.ts';
import {assertClosedSchema} from './closed-schema.ts';
import {investmentCashflowSchema,validateInvestmentCashflow,calculateInvestmentCashflow} from './investment-cashflow.ts';
import type {InvestmentCashflow} from './investment-cashflow.ts';
const closed=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const en=(v:readonly string[])=>({type:'string',enum:v}),money={type:'string',minLength:1,maxLength:40,pattern:'^(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'},month={type:'integer',minimum:1,maximum:600};
const hypotheticalTaxSchema=closed({kind:en(['tax_by_rules']),incomeRubles:money,exemptionRubles:money,rounding:en(['kopeck','ruble']),
 bands:{type:'array',minItems:1,maxItems:20,items:closed({upToRubles:{anyOf:[money,{type:'null'}]},ratePercent:money})}});
export const planningSchemas=[
 closed({kind:en(['investment_change']),initialRubles:money,changePercent:{...money,pattern:'^-?(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'},feesRubles:money}),
 hypotheticalTaxSchema,
 closed({kind:en(['insurance_case']),premiumRubles:money,insuredLimitRubles:money,deductibleRubles:money,deductibleKind:en(['conditional','unconditional']),lossRubles:money}),
 closed({kind:en(['savings_schedule']),initialRubles:money,annualRatePercent:money,months:month,targetRubles:money,additions:{type:'array',maxItems:120,items:closed({month,amountRubles:money})}},['kind','initialRubles','annualRatePercent','months','additions']),
];
export type InvestmentTrajectory={months:number;monthlyAdditionRubles:string;annualFeePercent:string;cashflow?:InvestmentCashflow};
export type PlanningInput={kind:'investment_change';initialRubles:string;changePercent:string;feesRubles:string;trajectory?:InvestmentTrajectory}|{kind:'tax_by_rules';incomeRubles:string;exemptionRubles:string;rounding:'kopeck'|'ruble';bands:{upToRubles:string|null;ratePercent:string}[]}|{kind:'insurance_case';premiumRubles:string;insuredLimitRubles:string;deductibleRubles:string;deductibleKind:'conditional'|'unconditional';lossRubles:string}|{kind:'savings_schedule';initialRubles:string;annualRatePercent:string;months:number;targetRubles?:string;additions:{month:number;amountRubles:string}[]};
const trajectorySchema=closed({kind:en(['investment_change']),initialRubles:money,changePercent:{...money,pattern:'^-?(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'},feesRubles:money,trajectory:closed({months:month,monthlyAdditionRubles:money,annualFeePercent:money,cashflow:investmentCashflowSchema},['months','monthlyAdditionRubles','annualFeePercent'])});
export type PlanningResult={version:'cashneuro-scenario/1';kind:PlanningInput['kind'];input:PlanningInput;title:string;metrics:{metricId?:string;label:string;value:string;unit:'money'|'count'|'percent'}[];rows:{month:number;amountMinor:string;closingMinor:string}[];assumptions:string[]};
function fail(code='CALCULATOR_INPUT_INVALID'):never{throw new TypeError(code);}
export function parseInvestmentTrajectory(raw:unknown,parseMoney:(v:string)=>string):Extract<PlanningInput,{kind:'investment_change'}>{
 try{assertClosedSchema(raw,trajectorySchema);}catch{fail();}
 const input=structuredClone(raw) as Extract<PlanningInput,{kind:'investment_change'}>;
 const t=input.trajectory!,change=BigInt(parseMoney(input.changePercent.replace(/^-/u,''))),fee=BigInt(parseMoney(t.annualFeePercent));
 if(change>(t.cashflow?.instrument==='deposit'?100000n:10000n)||fee>10000n)fail();
 parseMoney(input.initialRubles);parseMoney(input.feesRubles);parseMoney(t.monthlyAdditionRubles);
 validateInvestmentCashflow(input,parseMoney);
 return input;
}
export function calculateInvestmentTrajectory(raw:unknown,parseMoney:(v:string)=>string):PlanningResult{
 const input=parseInvestmentTrajectory(raw,parseMoney),t=input.trajectory!;
 if(t.cashflow)return calculateInvestmentCashflow(input,parseMoney);
 const amount=(s:string)=>BigInt(parseMoney(s)),initial=amount(input.initialRubles),addition=amount(t.monthlyAdditionRubles),exitFee=amount(input.feesRubles);
 const bps=amount(input.changePercent.replace(/^-/u,''))*(input.changePercent.startsWith('-')?-1n:1n),feeBps=amount(t.annualFeePercent);
 const result=monthlyInvestment({initial,months:t.months,addition,rate:bps,feeRate:feeBps,exitFee});
 const {contributed,priceResult:returns,managementFees,maxShortfall,net}=result;
 const rows=result.rows.map(row=>({month:row.month,amountMinor:String(row.amount),closingMinor:String(row.closing)}));
 const metric=(metricId:string|null,label:string,value:bigint,unit:'money'|'percent'='money')=>({...(metricId?{metricId}:{}),label,value:value.toString(),unit});
 return {version:'cashneuro-scenario/1',kind:input.kind,input,title:'Инвестиционный сценарий с ежемесячными взносами',rows,metrics:[
 metric("contributed",'Всего внесено',contributed),metric(null,'Условная годовая номинальная доходность',bps,'percent'),
 metric(null,'Стоимость до всех издержек (внесено + результат)',contributed+returns),metric("cost",'Все издержки',managementFees+exitFee),
 metric("ending",'Чистая стоимость после издержек',net),metric("net_result",'Финансовый результат',net-contributed),
 metric("management_fees",'Регулярные комиссии',managementFees),metric("exit_fee",'Комиссия при выходе',exitFee),metric("capital_shortfall",'Максимальный дефицит относительно внесённых средств',maxShortfall)
 ],assumptions:['Условная номинальная годовая доходность / 12 применяется к капиталу на начало месяца; результат реинвестируется. Затем комиссия за управление (годовой процент / 12 от стоимости после изменения), потом взнос в конце месяца. Округление до копейки.','Разовая комиссия при выходе вычитается после последнего взноса; месячные строки показывают стоимость до неё. Отрицательный итог означает непокрытые внешними средствами издержки.','Это детерминированная траектория, не прогноз, не оценка вероятности убытков и не модель конкретной ценной бумаги. Налоги, инфляция и ликвидность не включены.']};
}
type HypotheticalTaxInput=Extract<PlanningInput,{kind:'tax_by_rules'}>;
function normalizeHypotheticalTaxRates(input:HypotheticalTaxInput,moneyMinor:(v:string)=>string){
 const minor=(v:string)=>BigInt(moneyMinor(v));
 const income=minor(input.incomeRubles),exemption=minor(input.exemptionRubles),base=income>exemption?income-exemption:0n;
 let previous=0n;
 const bands=input.bands.map((band,i)=>{
  const upper=band.upToRubles===null?null:minor(band.upToRubles);
  if(upper!==null&&upper<=previous||upper===null&&i!==input.bands.length-1)fail('CALCULATOR_TAX_BANDS_INVALID');
  const rateBasisPoints=minor(band.ratePercent);
  if(rateBasisPoints>10000n)fail();
  const width=upper===null?null:upper-previous;
  if(upper!==null)previous=upper;
  return {width,rateBasisPoints};
 });
 if(bands.at(-1)?.width!==null&&previous<base)fail('CALCULATOR_TAX_BANDS_INCOMPLETE');
 return {income,exemption,base,bands};
}
/** A typed scenario preflight, not a simulator or interpretation of statute.
 * C04 and the executable calculator check exactly the same band rules. */
export function validateHypotheticalTaxRules(raw:unknown,moneyMinor:(value:string)=>string){
 assertClosedSchema(raw,hypotheticalTaxSchema);
 normalizeHypotheticalTaxRates(raw as HypotheticalTaxInput,moneyMinor);
}
export function calculatePlanning(raw:PlanningInput,parseMoney:(v:string)=>string,observe?:ExactMoneyObserver):PlanningResult{
 assertClosedSchema(raw,{anyOf:planningSchemas});const input=structuredClone(raw),amount=(s:string)=>BigInt(parseMoney(s)),rate=(s:string,max=100000n)=>{const n=amount(s);if(n>max)fail();return n;};
 const r:PlanningResult={version:'cashneuro-scenario/1',kind:input.kind,input,title:'Финансовый сценарий',metrics:[],rows:[],assumptions:['Использованы введённые условия. Применимость договора, льготы или налоговой нормы к пользователю этим арифметическим расчётом не подтверждается.']},add=(metricId:string|null,label:string,value:bigint,unit:'money'|'percent'='money')=>r.metrics.push({...(metricId?{metricId}:{}),label,value:value.toString(),unit});
 if(input.kind==='investment_change'){
  const initial=amount(input.initialRubles),change=(input.changePercent.startsWith('-')?-1n:1n)*rate(input.changePercent.replace(/^-/u,'')),fees=amount(input.feesRubles);if(change< -10000n)fail();const gross=round(initial*(10000n+change),10000n),net=gross-fees;
  r.title='Сценарий изменения стоимости';add(null,'Начальная сумма',initial);add(null,'Изменение стоимости',change,'percent');add(null,'Стоимость до комиссий',gross);add("cost",'Комиссии',fees);add("ending",'Чистая стоимость после издержек',net);add("net_result",'Финансовый результат',net-initial);r.assumptions.push('Процент задан за весь рассматриваемый сценарий, не объявляется годовой доходностью. Рост и падение — условия модели, не прогноз. Налоги не включены. Если комиссии превышают стоимость, разницу потребуется покрыть другими деньгами.');
 }else if(input.kind==='tax_by_rules'){
  const {income,exemption,base,bands}=normalizeHypotheticalTaxRates(input,parseMoney);
  let remaining=base,tax=0n,exact=true;
  for(const {width,rateBasisPoints} of bands){
   const used=width===null||width>remaining?remaining:width;
   const numerator=used*rateBasisPoints;if(numerator%10000n!==0n)exact=false;tax+=round(numerator,10000n);remaining-=used;
  }
if(input.rounding==='ruble'){if(tax%100n!==0n)exact=false;tax=round(tax,100n)*100n;}if(exact)observe?.(input.kind,'tax',tax);r.title='Налог по заданным правилам';add(null,'Доход',income);add(null,'Заданная необлагаемая сумма',exemption);add(null,'Расчётная база',base);add("tax",'Налог',tax);r.assumptions.push('Пороги ступеней относятся к базе после вычитания заданной необлагаемой суммы. Каждая ступень округляется до копейки; итог '+(input.rounding==='ruble'?'до целого рубля.':'до копейки.')+' Правила, период, статус и право на освобождение должны быть проверены отдельно.');
 }else if(input.kind==='insurance_case'){
  const premium=amount(input.premiumRubles),limit=amount(input.insuredLimitRubles),deductible=amount(input.deductibleRubles),loss=amount(input.lossRubles),eligible=input.deductibleKind==='conditional'?(loss>deductible?loss:0n):(loss>deductible?loss-deductible:0n),payout=eligible<limit?eligible:limit;r.title='Страховой сценарий по условиям';add(null,'Убыток в сценарии',loss);add("payout",'Расчётная выплата',payout);add("shortfall",'Непокрытая часть убытка',loss-payout);add(null,'Страховая премия',premium);add("cost",'Общие расходы пользователя',premium+loss-payout);r.assumptions.push('Сценарий предполагает, что событие признано страховым и иных исключений нет. Условная франшиза: при превышении порога франшиза не вычитается. Безусловная — вычитается из каждого убытка. Это не обещание выплаты страховщиком.');
 }else{
  const bps=rate(input.annualRatePercent),events=new Map<number,bigint>();for(const e of input.additions){if(e.month>input.months||events.has(e.month))fail('CALCULATOR_SCHEDULE_INVALID');events.set(e.month,amount(e.amountRubles));}
  const x=monthlyAccount({initial:amount(input.initialRubles),rateBps:bps,months:input.months,capitalization:true,additions:events,includeRows:true});
  const balance=x.balance,contributed=x.contributed,interestTotal=x.interest;
  r.rows=x.rows.map(y=>({month:y.month,amountMinor:String(y.addition),closingMinor:String(y.closing)}));
  r.title='Накопления с нерегулярными взносами';add("contributed",'Всего внесено',contributed);add("interest",'Проценты',interestTotal);add("ending",'Итог накоплений',balance);if(input.targetRubles!==undefined){const target=amount(input.targetRubles);add("shortfall",'Осталось до цели',target>balance?target-balance:0n);}r.assumptions.push('Указаны только перечисленные взносы; в остальные месяцы пополнение равно нулю. Проценты начисляются до взноса, годовая ставка / 12, капитализация ежемесячно, округление до копейки. Доходность не гарантируется, налоги и комиссии не включены.');
 }
 return r;
}
