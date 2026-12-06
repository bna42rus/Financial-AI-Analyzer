import type {ScenarioResult} from './scenario-calculators.ts';
/** Verified historical rule catalogue. A year is admitted only after the
 * annual allowance and period-specific rates have been independently sourced.
 * This is not a forecast and never inherits a prior year's threshold. */
export const depositTaxRules={
 2025:{version:'ru-deposit-tax/2025-v1',year:2025,allowanceRubles:'210000',maxFirstDayKeyRatePercent:'21',residentThresholdRubles:'2400000',residentLowerPercent:'13',residentUpperPercent:'15',nonResidentPercent:'15',verifiedAsOf:'2026-12-06',
 sources:[
  'https://www.nalog.gov.ru/rn77/news/activities_fts/16670440/',
  'https://www.nalog.gov.ru/nu/',
  'https://www.nalog.gov.ru/rn16/news/tax_doc_news/16596973/',
  'https://www.nalog.gov.ru/rn77/taxation/taxes/ndfl/ndfl_fl/onb_ndfl/'
 ]},
} as const;
export type DepositTaxInput={kind:'ru_deposit_tax';taxYear:number;residency:'resident'|'nonresident';eligibleInterestRubles:string;eligibleCarryoverRubles:string;otherAggregateBaseRubles:string};
const fail=():never=>{throw new TypeError('CALCULATOR_TAX_YEAR_UNVERIFIED');};
export function depositTaxRule(year:number){
 if(!Object.hasOwn(depositTaxRules,year))return fail();return depositTaxRules[year as keyof typeof depositTaxRules];
}
const positive=(n:bigint)=>n>0n?n:0n;
const min=(a:bigint,b:bigint)=>a<b?a:b;
export function calculateDepositTax(input:DepositTaxInput,money:(v:string)=>string):ScenarioResult{
 const rule=depositTaxRule(input.taxYear),amount=(s:string)=>BigInt(money(s));
 const interest=amount(input.eligibleInterestRubles),carry=amount(input.eligibleCarryoverRubles),other=amount(input.otherAggregateBaseRubles),allowance=amount(rule.allowanceRubles),threshold=amount(rule.residentThresholdRubles);
 const eligibleCarry=min(carry,positive(interest-allowance)),base=positive(interest-allowance-eligibleCarry);
 const resident=input.residency==='resident';
 // For residents report the incremental liability on the aggregate tax base,
 // not an invented attribution of the FNS total tax notice to a bank.
 const residentLower=amount(rule.residentLowerPercent),residentUpper=amount(rule.residentUpperPercent);
 const progressiveNumerator=(n:bigint)=>min(n,threshold)*residentLower+positive(n-threshold)*residentUpper;
 const roundRubles=(numerator:bigint)=>((numerator+500000n)/1000000n)*100n;
 const combined=resident?roundRubles(progressiveNumerator(other+base)):roundRubles(base*amount(rule.nonResidentPercent));
 const without=resident?roundRubles(progressiveNumerator(other)):0n;
 const tax=combined-without;
 const lowerBase=resident?min(base,positive(threshold-other)):0n,upperBase=base-lowerBase;
 const metric=(label:string,value:bigint)=>({label,value:value.toString(),unit:'money' as const});
 return {version:'cashneuro-scenario/1',kind:input.kind,input,title:'Оценка НДФЛ с процентов по российским банковским вкладам за '+rule.year+' год',rows:[],metrics:[
  metric('Указанный учитываемый процентный доход по всем банкам',interest),
  metric('Необлагаемый минимум за налоговый год',allowance),
  metric('Использованный подтверждённый остаток превышения по долгосрочным вкладам',eligibleCarry),
  metric('Налоговая база по процентам',base),
  metric(resident?'Часть базы процентов в пределах ставки 13%':'Часть базы процентов по ставке 13% (не применяется)',lowerBase),
  metric('Часть базы процентов по ставке 15%',upperBase),
  metric('Оценка прироста НДФЛ из-за процентного дохода',tax),
  metric('Учитываемые проценты после оценочного налога',interest-tax),
  ...(resident?[metric('Оценка налога на совокупную соответствующую базу',combined),metric('Оценка налога на прочую соответствующую базу без процентов',without)]:[])
 ],assumptions:[
  'Версия исторических правил '+rule.version+', проверена '+rule.verifiedAsOf+'. Необлагаемый минимум 1 млн ₽ × '+rule.maxFirstDayKeyRatePercent+'% (максимальная ключевая ставка на первое число месяцев налогового года). Не применяется к другому году.',
  'Вводятся фактически полученные учитываемые проценты по всем российским банкам в рублях. Исключаются счета эскроу и рублёвые счета/вклады со ставкой не выше 1% в течение всего налогового периода. Валютные выплаты должны быть пересчитаны по официальному курсу на даты получения. Остаток превышения за прежние годы вводится только в сумме, действительно применимой по условиям долгосрочных вкладов (срок более 15 месяцев, проценты в конце). Из истории операций не выводится.',
  resident?'Резидент: 13% до совокупной соответствующей базы 2,4 млн ₽, 15% на превышение. Прочая база — именно уже определённая база по п. 6 ст. 210 НК РФ, не зарплата и не оборот счёта. Налог на совокупную базу и налог без процентов округляются до целого рубля; их разница — оценка дополнительной нагрузки.':'Нерезидент: 15% на облагаемую базу процентов; другие виды доходов здесь не рассчитываются.',
  'Не официальный расчёт суммы к уплате: не учтены суммы уже удержанного налога, иные обязательства, договоры об избежании двойного налогообложения, корректировки ФНС и индивидуальные исключения. Применимость указанного остатка и статус налогоплательщика не подтверждаются арифметикой.',
  ...rule.sources.map(url=>'Официальный источник: '+url)
 ]};
}
