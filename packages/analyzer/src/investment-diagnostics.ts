import {progressiveTaxDelta} from './deposit-tax-rules.ts';
import type {ScenarioResult} from './scenario-calculators.ts';
const closed=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const en=(v:readonly string[])=>({type:'string',enum:v});
const amount={type:'string',minLength:1,maxLength:40,pattern:'^(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'};
const date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'};
const quantity={type:'integer',minimum:0,maximum:1000000000};
const nullable=(schema:unknown)=>({anyOf:[schema,{type:'null'}]});
const baseSchema={anyOf:[closed({mode:en(['confirmed_base']),baseRubles:amount}),closed({mode:en(['documented_components']),incomeRubles:amount,eligibleExpensesRubles:amount,eligibleCarryoverLossRubles:amount,eligibleDeductionRubles:amount})]};
export const securitiesTaxSchema=closed({kind:en(['ru_securities_tax']),taxYear:{type:'integer',minimum:2023,maximum:2100},residency:en(['resident']),securitiesTaxBase:baseSchema,otherAggregateBaseRubles:amount,withheldRubles:amount},['kind','taxYear','residency','securitiesTaxBase','otherAggregateBaseRubles']);
export type SecuritiesTaxInput={kind:'ru_securities_tax';taxYear:number;residency:'resident';securitiesTaxBase:{mode:'confirmed_base';baseRubles:string}|{mode:'documented_components';incomeRubles:string;eligibleExpensesRubles:string;eligibleCarryoverLossRubles:string;eligibleDeductionRubles:string};otherAggregateBaseRubles:string;withheldRubles?:string};
const ratingSchema=closed({agency:en(['acra','expert_ra','nkr','nra','other']),grade:{type:'string',minLength:1,maxLength:24,pattern:'^[a-zA-Z0-9А-Яа-яЁё+(). /-]+$'},asOf:date});
const snapshotSchema=closed({asOf:date,bidPercent:nullable(amount),askPercent:nullable(amount),bidQuantity:nullable(quantity),averageDailyQuantity:nullable(quantity),averageDays:{type:'integer',minimum:1,maximum:365}});
export const bondRiskSchema=closed({kind:en(['bond_risk']),quantity:{...quantity,minimum:1,maximum:10000000},nominalRubles:amount,referencePricePercent:amount,priceDropPercent:amount,recoveryPercent:amount,quoteSnapshot:snapshotSchema,rating:ratingSchema},['kind','quantity','nominalRubles','referencePricePercent','priceDropPercent','recoveryPercent']);
export type BondRiskInput={kind:'bond_risk';quantity:number;nominalRubles:string;referencePricePercent:string;priceDropPercent:string;recoveryPercent:string;quoteSnapshot?:{asOf:string;bidPercent:string|null;askPercent:string|null;bidQuantity:number|null;averageDailyQuantity:number|null;averageDays:number};rating?:{agency:'acra'|'expert_ra'|'nkr'|'nra'|'other';grade:string;asOf:string}};
export type InvestmentDiagnosticInput=SecuritiesTaxInput|BondRiskInput;
export const investmentDiagnosticSchemas=[securitiesTaxSchema,bondRiskSchema];
export const investmentDiagnosticKinds=['ru_securities_tax','bond_risk'] as const;
const fail=():never=>{throw new TypeError('CALCULATOR_INPUT_INVALID');};
const positive=(n:bigint)=>n>0n?n:0n;
const min=(a:bigint,b:bigint)=>a<b?a:b;
const round=(a:bigint,b:bigint)=>a<0n?-((-a+b/2n)/b):(a+b/2n)/b;
function dateCheck(value:string){const d=Date.parse(value+'T00:00:00Z');if(!Number.isFinite(d)||new Date(d).toISOString().slice(0,10)!==value)fail();}
// Versioned policy snapshot shared with the historical, manual C04 route.
export const securitiesTaxPolicySnapshot=Object.freeze({asOf:'2026-12-06',years:Object.freeze([2025,2026])});
function taxTerms(input:SecuritiesTaxInput,money:(v:string)=>string){
 if(!securitiesTaxPolicySnapshot.years.includes(input.taxYear))throw new TypeError('CALCULATOR_TAX_YEAR_UNVERIFIED');
 const m=(s:string)=>BigInt(money(s)),b=input.securitiesTaxBase;
 let base:bigint,raw:bigint|null=null,loss=0n,deduction=0n;
 if(b.mode==='confirmed_base')base=m(b.baseRubles);
 else{
  raw=m(b.incomeRubles)-m(b.eligibleExpensesRubles);
  loss=min(positive(raw),m(b.eligibleCarryoverLossRubles));
  deduction=min(positive(raw)-loss,m(b.eligibleDeductionRubles));
  base=positive(raw)-loss-deduction;
 }
 const other=m(input.otherAggregateBaseRubles),withheld=input.withheldRubles===undefined?null:m(input.withheldRubles);
 return {base,raw,loss,deduction,other,withheld};
}
function riskTerms(input:BondRiskInput,money:(v:string)=>string){
 const m=(s:string)=>BigInt(money(s)),rate=(s:string,max=10000n)=>{const n=m(s);if(n>max)fail();return n;};
 const quantity=BigInt(input.quantity),nominal=m(input.nominalRubles),ref=rate(input.referencePricePercent,100000n),drop=rate(input.priceDropPercent),recovery=rate(input.recoveryPercent);
 if(nominal===0n||ref===0n)fail();
 const snap=input.quoteSnapshot;
 let bid:bigint|null=null,ask:bigint|null=null;
 if(snap){
  dateCheck(snap.asOf);
  bid=snap.bidPercent===null?null:rate(snap.bidPercent,100000n);
  ask=snap.askPercent===null?null:rate(snap.askPercent,100000n);
  if(bid!==null&&bid===0n||ask!==null&&ask===0n||bid!==null&&ask!==null&&bid>ask||bid===null&&snap.bidQuantity!==null&&snap.bidQuantity!==0||bid!==null&&snap.bidQuantity===0)fail();
 }
 if(input.rating)dateCheck(input.rating.asOf);
 const value=round(nominal*ref,10000n)*quantity;
 if(value<=0n||value>1000000000000000n)fail();
 return {quantity,nominal,ref,drop,recovery,value,bid,ask,snap};
}
export function validateInvestmentDiagnostic(input:InvestmentDiagnosticInput,money:(v:string)=>string){
 if(input.kind==='ru_securities_tax')taxTerms(input,money);else riskTerms(input,money);
}
export function calculateInvestmentDiagnostic(input:InvestmentDiagnosticInput,money:(v:string)=>string):ScenarioResult{
 const metrics:ScenarioResult['metrics']=[];
 const metric=(metricId:string|null,label:string,value:bigint,unit:'money'|'count'|'percent'='money')=>metrics.push({...(metricId?{metricId}:{}),label,value:value.toString(),unit});
 if(input.kind==='ru_securities_tax'){
  const t=taxTerms(input,money);
  const x=progressiveTaxDelta(t.base,t.other,240000000n,1300n,1500n);
  metric("tax_base",'Подтверждённая или рассчитанная по документированным компонентам налоговая база',t.base);
  metric(null,'Часть базы по ставке 13%',x.lowerBase);metric(null,'Часть базы по ставке 15%',x.upperBase);
  metric("tax",'Оценка прироста НДФЛ от этой базы',x.tax);
  metric(null,'Налог на общую указанную соответствующую базу',x.combined);
  metric(null,'Налог без этой базы',x.without);
  if(t.raw!==null){metric(null,'Финансовый результат до переносимых убытков и вычетов',t.raw);metric(null,'Применённый подтверждённый переносимый убыток',t.loss);metric(null,'Применённый подтверждённый вычет',t.deduction);}
  if(t.withheld!==null){metric(null,'Указанный удержанный налог по этой базе',t.withheld);metric(null,'Оценочная разница между приростом налога и удержанием',x.tax-t.withheld);}
  return {version:'cashneuro-scenario/1',kind:input.kind,input,title:'Оценка НДФЛ по соответствующей базе операций с ценными бумагами за '+input.taxYear+' год',rows:[],metrics,assumptions:[
   'Резидент РФ, обычная соответствующая совокупность налоговых баз по п. 6 ст. 210 НК РФ без дивидендов. 13% до 2,4 млн ₽, 15% выше. Источники проверены '+securitiesTaxPolicySnapshot.asOf.split('-').reverse().join('.')+': https://www.nalog.gov.ru/new2025/ ; https://www.nalog.gov.ru/nu/ ; https://www.nalog.gov.ru/rn77/taxation/taxes/ndfl/ndfl_fl/ ; https://www.nalog.gov.ru/rn77/fl/interest/tax_deduction/fl_cb/',
   input.taxYear===2026?'2026 год ещё не завершён на дату проверки правил. Это предварительная оценка по введённой базе, а не итог налогового периода.':'Исторический налоговый период 2025 года.',
   'Нужна либо подтверждённая база после всех применимых корректировок, либо документированные компоненты одной совместимой налоговой категории. Не объединяются автоматически дивиденды, операции ИИС, несовместимые группы ценных бумаг и исключения. Расходы включают только признанные для этой категории затраты, в том числе НКД, если его учёт подтверждён. Переносимый убыток и вычет задаются лишь в применимой подтверждённой сумме; их право, FIFO, валютные пересчёты и распределение между категориями не вычисляются из валового оборота.',
   'Прочая база не включает повторно эту базу, зарплату или дивиденды. Налог на совокупную базу и налог без неё округлены до рубля, разность — расчётное увеличение, не официальная сумма к уплате. '+(t.withheld===null?'Удержания не учтены.':'Удержание предоставлено пользователем как относящееся именно к этой базе.'),
   'Не применяется к специальным статусам или ставкам, нерезидентам, льготам и операциям с иным порядком налогообложения. Для них требуется отдельная проверка.'
  ]};
 }
 const t=riskTerms(input,money),stress=round(t.value*(10000n-t.drop),10000n),recovered=round(t.nominal*t.recovery,10000n)*t.quantity;
 metric("principal",'Базовая чистая стоимость позиции',t.value);
 metric("ending",'Чистая стоимость после заданного падения цены',stress);
 metric("shortfall",'Убыток от падения цены',t.value-stress);
 metric("payout",'Условное возмещение в сценарии дефолта',recovered);
 metric(null,'Убыток в сценарии дефолта относительно базовой стоимости',positive(t.value-recovered));
 const assumptions=[
  'Сценарии падения цены и дефолта независимы, не суммируются. Возмещение — введённый процент оставшегося номинала, не вероятность дефолта. Без НКД, купонов, комиссий, налогов и времени взыскания.',
  'Не является кредитным рейтингом, прогнозом риска или рекомендацией о покупке. Для оценки эмитента дополнительно нужны финансовая отчётность, долговая нагрузка, оферты, ковенанты и независимый рейтинг.'
 ];
 if(t.snap){
  assumptions.push('Котировки и объёмы предоставлены пользователем на '+t.snap.asOf+'; не получены с биржи и не подтверждены на текущий момент. Объёмы в штуках бумаг, средний дневной объём за '+t.snap.averageDays+' указанных торговых дней.');
  if(t.bid!==null&&t.ask!==null){
   metric(null,'Относительный спред bid/ask к середине',round((t.ask-t.bid)*20000n,t.ask+t.bid),'percent');
   // Each quoted unit price is rounded before multiplying by quantity,
   // consistent with the cashflow and executable bid valuation models.
   metric(null,'Разница цены покупки и продажи на всю позицию (теоретически)',(round(t.nominal*t.ask,10000n)-round(t.nominal*t.bid,10000n))*t.quantity);
  }else assumptions.push('Спред не рассчитан: нет обеих котировок.');
  if(t.bid!==null&&t.snap.bidQuantity!==null){
   const depth=BigInt(t.snap.bidQuantity),covered=min(depth,t.quantity);
   metric(null,'Количество бумаг, покрытое указанным лучшим bid',covered,'count');
   metric(null,'Доля позиции, покрытая указанным лучшим bid',round(covered*10000n,t.quantity),'percent');
   metric(null,'Теоретическая чистая выручка покрытой части по bid',round(t.nominal*t.bid,10000n)*covered);
  }else assumptions.push('Глубина лучшего bid не подтверждена; объём исполнимой сделки не оценивается.');
  if(t.snap.averageDailyQuantity!==null&&t.snap.averageDailyQuantity>0){
   const avg=BigInt(t.snap.averageDailyQuantity);
   metric(null,'Позиция относительно среднего дневного объёма торгов',round(t.quantity*10000n,avg),'percent');
  }else assumptions.push('Отношение позиции к среднему дневному объёму не рассчитано: объём неизвестен или равен нулю.');
  assumptions.push('Спред, глубина и объём не гарантируют исполнение: заявки меняются, остаток позиции может потребовать иной цены, дневной объём не является доступной ликвидностью для одного инвестора.');
 }else assumptions.push('Нет предоставленного снимка котировок и объёмов: ликвидность не оценивается.');
 if(input.rating)assumptions.push('Указанный пользователем рейтинг: '+input.rating.agency+' '+input.rating.grade+' на '+input.rating.asOf+'. Не проверен; сопоставимость шкал, актуальность и вероятность дефолта из него не выводятся.');
 else assumptions.push('Независимый кредитный рейтинг не предоставлен.');
 return {version:'cashneuro-scenario/1',kind:input.kind,input,title:'Показатели ликвидности и независимые стресс-сценарии облигаций',metrics,rows:[],assumptions};
}
