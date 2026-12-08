import type {ScenarioResult} from './scenario-calculators.ts';
/** Verified historical rule catalogue. A year is admitted only after the
 * annual allowance and period-specific rates have been independently sourced.
 * This is not a forecast and never inherits a prior year's threshold. */
export const depositTaxRules={
 2023:{version:'ru-deposit-tax/2023-v1',year:2023,allowanceRubles:'150000',maxFirstDayKeyRatePercent:'15',residentThresholdRubles:'5000000',residentLowerPercent:'13',residentUpperPercent:'15',nonResidentPercent:null,verifiedAsOf:'2026-12-06',sources:[
  'https://www.nalog.gov.ru/rn26/news/activities_fts/15837982/','https://www.nalog.gov.ru/rn16/news/tax_doc_news/16596973/','https://www.nalog.gov.ru/rn77/taxation/taxes/ndfl/ndfl_fl/onb_ndfl/'
 ]},
 2024:{version:'ru-deposit-tax/2024-v1',year:2024,allowanceRubles:'210000',maxFirstDayKeyRatePercent:'21',residentThresholdRubles:'5000000',residentLowerPercent:'13',residentUpperPercent:'15',nonResidentPercent:null,verifiedAsOf:'2026-12-06',sources:[
  'https://www.nalog.gov.ru/rn25/ifns/r25_01/info/16551509/','https://www.nalog.gov.ru/rn16/news/tax_doc_news/16596973/','https://www.nalog.gov.ru/rn26/news/activities_fts/15837982/','https://www.nalog.gov.ru/rn77/taxation/taxes/ndfl/ndfl_fl/onb_ndfl/'
 ]},
 2025:{version:'ru-deposit-tax/2025-v1',year:2025,allowanceRubles:'210000',maxFirstDayKeyRatePercent:'21',residentThresholdRubles:'2400000',residentLowerPercent:'13',residentUpperPercent:'15',nonResidentPercent:'15',verifiedAsOf:'2026-12-06',
 sources:[
  'https://www.nalog.gov.ru/rn77/news/activities_fts/16670440/',
  'https://www.nalog.gov.ru/nu/',
  'https://www.nalog.gov.ru/rn16/news/tax_doc_news/16596973/',
  'https://www.nalog.gov.ru/rn77/taxation/taxes/ndfl/ndfl_fl/onb_ndfl/'
 ]},
} as const;
export type DepositTaxInput={kind:'ru_deposit_tax';taxYear:number;residency:'resident'|'nonresident';eligibleInterestRubles:string;eligibleCarryoverRubles:string;otherAggregateBaseRubles:string;appliedDeductionRubles?:string};
const fail=():never=>{throw new TypeError('CALCULATOR_TAX_YEAR_UNVERIFIED');};
export function depositTaxRule(year:number){
 if(!Object.hasOwn(depositTaxRules,year))return fail();return depositTaxRules[year as keyof typeof depositTaxRules];
}
const positive=(n:bigint)=>n>0n?n:0n;
const min=(a:bigint,b:bigint)=>a<b?a:b;
export function progressiveTaxDelta(base:bigint,other:bigint,threshold:bigint,lower:bigint,upper:bigint){
 const numerator=(n:bigint)=>min(n,threshold)*lower+positive(n-threshold)*upper;
 const round=(n:bigint)=>((n+500000n)/1000000n)*100n;
 const combined=round(numerator(other+base)),without=round(numerator(other));
 const lowerBase=min(base,positive(threshold-other));
 return {combined,without,tax:combined-without,lowerBase,upperBase:base-lowerBase};
}
export function validateDepositTaxInput(input:DepositTaxInput,money:(v:string)=>string){
 const rule=depositTaxRule(input.taxYear),amount=(s:string)=>BigInt(money(s));
 const deduction=input.appliedDeductionRubles===undefined?undefined:amount(input.appliedDeductionRubles);
 if(rule.year>=2025&&deduction!==undefined&&deduction!==0n)throw new TypeError('CALCULATOR_INPUT_INVALID');
 // Earlier rules permitted applicable deductions. An omitted figure means
 // they were not modelled, not a claim that none is available.
 for(const s of [input.eligibleInterestRubles,input.eligibleCarryoverRubles,input.otherAggregateBaseRubles])amount(s);
 return rule;
}
export function calculateDepositTax(input:DepositTaxInput,money:(v:string)=>string):ScenarioResult{
 const rule=validateDepositTaxInput(input,money),amount=(s:string)=>BigInt(money(s));
 const interest=amount(input.eligibleInterestRubles),carry=amount(input.eligibleCarryoverRubles),other=amount(input.otherAggregateBaseRubles),allowance=amount(rule.allowanceRubles),threshold=amount(rule.residentThresholdRubles);
 const eligibleCarry=min(carry,positive(interest-allowance)),beforeDeductions=positive(interest-allowance-eligibleCarry);
 const deduction=min(amount(input.appliedDeductionRubles??'0'),beforeDeductions),base=beforeDeductions-deduction;
 const resident=input.residency==='resident',progressive=resident||rule.nonResidentPercent===null;
 // For residents report the incremental liability on the aggregate tax base,
 // not an invented attribution of the FNS total tax notice to a bank.
 const residentLower=amount(rule.residentLowerPercent),residentUpper=amount(rule.residentUpperPercent);
 const delta=progressiveTaxDelta(base,other,threshold,residentLower,residentUpper);
 const combined=progressive?delta.combined:((base*amount(rule.nonResidentPercent!)+500000n)/1000000n)*100n;
 const without=progressive?delta.without:0n;
 const tax=combined-without;
 const lowerBase=progressive?delta.lowerBase:0n,upperBase=base-lowerBase;
 const metric=(metricId:string|null,label:string,value:bigint)=>({...(metricId?{metricId}:{}),label,value:value.toString(),unit:'money' as const});
 return {version:'cashneuro-scenario/1',kind:input.kind,input,title:'Оценка НДФЛ с процентов по российским банковским вкладам за '+rule.year+' год',rows:[],metrics:[
  metric(null,'Указанный учитываемый процентный доход по всем банкам',interest),
  metric(null,'Необлагаемый минимум за налоговый год',allowance),
  metric(null,'Использованный подтверждённый остаток превышения по долгосрочным вкладам',eligibleCarry),
  metric("tax_base",'Налоговая база по процентам',base),
  metric(null,progressive?'Часть базы процентов в пределах ставки 13%':'Часть базы процентов по ставке 13% (не применяется)',lowerBase),
  metric(null,'Часть базы процентов по ставке 15%',upperBase),
  metric("tax",'Оценка прироста НДФЛ из-за процентного дохода',tax),
  metric("net_result",'Учитываемые проценты после оценочного налога',interest-tax),
  ...(progressive?[metric(null,'Оценка налога на совокупную соответствующую базу',combined),metric(null,'Оценка налога на прочую соответствующую базу без процентов',without)]:[]),
  ...(rule.year<2025?[metric(null,'Подтверждённая применённая сумма налоговых вычетов',deduction)]:[])
 ],assumptions:[
  'Версия исторических правил '+rule.version+', проверена '+rule.verifiedAsOf+'. Необлагаемый минимум 1 млн ₽ × '+rule.maxFirstDayKeyRatePercent+'% (максимальная ключевая ставка на первое число месяцев налогового года). Не применяется к другому году.',
  'Вводятся фактически полученные учитываемые проценты по всем российским банкам в рублях. Исключаются счета эскроу и рублёвые счета/вклады со ставкой не выше 1% в течение всего налогового периода. Валютные выплаты должны быть пересчитаны по официальному курсу на даты получения. Остаток превышения за прежние годы вводится только в сумме, действительно применимой по условиям долгосрочных вкладов (срок более 15 месяцев, проценты в конце). Из истории операций не выводится.',
  progressive?(rule.year>=2025?'Резидент: 13% до совокупной соответствующей базы 2,4 млн ₽, 15% на превышение. Прочая база — именно уже определённая база по п. 6 ст. 210 НК РФ, не зарплата и не оборот счёта.':'За 2023–2024 годы к процентным доходам резидентов и нерезидентов применялись 13%/15% с порогом 5 млн ₽. Прочая база — уже определённая соответствующая совокупность налоговых баз по правилам выбранного года, а не валовые поступления; нельзя переносить группу п. 6 ст. 210 в редакции 2025 года.')+' Налог на совокупную базу и налог без процентов округляются до целого рубля; их разница — оценка дополнительной нагрузки.':'Нерезидент: 15% на облагаемую базу процентов; другие виды доходов здесь не рассчитываются.',
  ...(rule.year<2025?[input.appliedDeductionRubles===undefined?'Допустимые по правилам этого года налоговые вычеты не заданы и не учтены.':'Учтена только указанная подтверждённая часть вычетов, применимая к процентам. Не рассчитывается право на вычет или его распределение между доходами.']:[]),
  'Не официальный расчёт суммы к уплате: не учтены суммы уже удержанного налога, иные обязательства, договоры об избежании двойного налогообложения, корректировки ФНС и индивидуальные исключения. Применимость указанного остатка и статус налогоплательщика не подтверждаются арифметикой.',
  ...rule.sources.map(url=>'Официальный источник: '+url)
 ]};
}
