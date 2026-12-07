import {financialMetric as metric} from '../financial-metrics.ts';
/** Comparability is a typed economic contract, not identical metric
 * labels or currencies. Never annualize a mixed-time nominal cash flow. */
import {calculatorRublesMinor} from '../calculators.ts';
import type {CalculatorResult} from '../calculators.ts';
import type {ScenarioCriterion,ScenarioCriterionSelection} from './fresh-scenarios.ts';
type Unit='money'|'count';
type Descriptor={value:string;unit:Unit;basis:string;label:string;objective:'min'|'max';limitation:string};
export type ScenarioComparison={kind:'ranked';label:string;unit:Unit;values:string[];winners:number[];spread:string;limitation:string}|{kind:'incomparable';reason:string};
const amount=(v:string)=>calculatorRublesMinor(v);
const regular=(months:number,value:string)=>Array.from({length:months},()=>amount(value));
function moneyBasis(initial:string,months:number,additions:string[],treatment:string){
 return JSON.stringify([amount(initial),months,additions,treatment]);
}
function describe(result:CalculatorResult,criterion:ScenarioCriterion,tradeoff:'goal'|'loan'|null=null):Descriptor|null{
 const input=result.input;
 const d=(value:string|null,unit:Unit,basis:string,label:string,objective:'min'|'max',limitation:string):Descriptor|null=>
  value!==null&&/^-?\d+$/u.test(value)?{value,unit,basis,label,objective,limitation}:null;
 if(criterion==='real_result'||criterion==='capital_shortfall'){
  // Portfolio trajectories are explicit hypothetical paths. A shortfall
  // relative to contributions is not price drawdown or loss probability.
  if(input.kind!=='portfolio_cashflow')return null;
  const c=input.cashflow,treatment=c.instrument==='cash'||c.taxRatePercent!==undefined?'specified_net':
   amount(input.feesRubles)==='0'&&amount(input.annualFeePercent)==='0'?'gross':'fees_before_tax';
  const base=moneyBasis(input.initialRubles,input.months,regular(input.months,input.monthlyAdditionRubles),treatment);
  if(criterion==='real_result'){
   if(c.inflationPercent===undefined)return null;
   return d(metric(result,'real_result','money'),'money',JSON.stringify([base,amount(c.inflationPercent)]),'реальный финансовый результат','max','Одинаковая сумма, горизонт, график взносов, инфляция и база издержек. Каждый взнос и итог приведены к покупательной способности начала периода. Это условная траектория, не прогноз.');
  }
  return d(metric(result,'capital_shortfall','money'),'money',base,'максимальный дефицит относительно внесённых средств','min','Дефицит рассчитан только по заданной траектории, включая конечные издержки. Это не вероятность убытка, не рыночная просадка и не гарантия сохранности капитала.');
 }
 if(criterion==='liquidity_gap'||criterion==='liquid_reserve'){
  if(input.kind!=='cashflow_calendar'||input.planCoverage!=='declared_complete'||input.registrySelection!==undefined||input.scheduleAnchors?.length||input.manualEntries?.length||!('calendar'in result)||!result.calendar)return null;
  const basis=JSON.stringify([amount(input.initialRubles),input.asOf,input.through,amount(input.reserveRubles),'declared_complete']);
  return d(criterion==='liquidity_gap'?metric(result,'shortfall','money'):result.calendar.conditionalFreeMinor,'money',basis,
   criterion==='liquidity_gap'?'дополнительные средства для сохранения резерва':'условно свободные средства на начало плана',criterion==='liquidity_gap'?'min':'max',
   'Одинаковые даты, начальная сумма и защищённый резерв. Все заданные оттоки сохраняются, условные поступления исключаются; списания раньше поступлений. Полнота заявлена пользователем, фактическая ликвидность и банковский остаток не подтверждены.');
 }
 if(['ending','net_result','gross_income'].includes(criterion)){
  let basis:string|null=null,ending:string|null=null,gross:string|null=null,net:string|null=null;
  if(result.kind==='deposit'&&input.kind==='deposit'&&'endingMinor'in result){
   basis=moneyBasis(input.principalRubles,input.months,regular(input.months,input.monthlyAdditionRubles??'0'),'gross');
   ending=result.endingMinor;gross=result.interestMinor;
  }else if(input.kind==='savings_schedule'){
   const additions=new Map(input.additions.map(e=>[e.month,amount(e.amountRubles)]));
   basis=moneyBasis(input.initialRubles,input.months,Array.from({length:input.months},(_,i)=>additions.get(i+1)??'0'),'gross');
   ending=metric(result,'ending','money');gross=metric(result,'interest','money');
  }else if(input.kind==='deposit_net'){
   basis=moneyBasis(input.principalRubles,input.months,regular(input.months,input.monthlyAdditionRubles),'specified_net');
   ending=metric(result,'ending','money');net=metric(result,'net_result','money');
   if(criterion==='gross_income'){basis=moneyBasis(input.principalRubles,input.months,regular(input.months,input.monthlyAdditionRubles),'gross');gross=metric(result,'interest','money');}
  }else if(input.kind==='portfolio_cashflow'){
   const c=input.cashflow;
   // Cash has no modeled interest or taxable gain; other instruments
   // need an explicitly stated conditional tax to compare net results.
   const treatment=c.instrument==='cash'||c.taxRatePercent!==undefined?'specified_net':
    amount(input.feesRubles)==='0'&&amount(input.annualFeePercent)==='0'?'gross':'fees_before_tax';
   basis=moneyBasis(input.initialRubles,input.months,regular(input.months,input.monthlyAdditionRubles),treatment);
   ending=metric(result,'ending','money');
   if(treatment==='specified_net')net=metric(result,'net_result','money');
   // Coupon and price appreciation are not accrued bank interest.
  }
  if(!basis)return null;
  const value=criterion==='ending'?ending:criterion==='net_result'?net:gross;
  const label=criterion==='ending'?'итоговая номинальная сумма':criterion==='net_result'?'доход после заданных комиссий и налогов':'начисленные проценты до комиссий и налогов';
  return d(value,'money',basis,label,'max','Одинаковая начальная сумма, горизонт и график взносов; сопоставимый учёт издержек и налогов. Это сравнение заданных номинальных сценариев, не гарантия доходности и не оценка риска, ликвидности или применимости налоговых правил.');
 }
 if(criterion==='interest_cost'||criterion==='total_paid'||criterion==='loan_months'||criterion==='peak_payment'){
  let interest:string|null=null,total:string|null=null,months:number|null=null,principal:string|null=null,peak:string|null=null;
  if(input.kind==='loan'&&result.kind==='loan'&&'interestMinor'in result){
   interest=result.interestMinor;total=result.totalPaidMinor;months=result.months;principal=input.principalRubles;
   peak=String(result.rows.reduce((max,row)=>{const n=BigInt(row.paymentMinor)+BigInt(row.extraMinor);return n>max?n:max;},0n));
  }else if(input.kind==='loan_term'){
   interest=metric(result,'interest','money');total=metric(result,'total_paid','money');const term=metric(result,'months','count');months=term===null?null:Number(term);principal=input.principalRubles;
   if('metrics'in result)peak=String(result.rows.reduce((max,row)=>{const n=BigInt(row.amountMinor);return n>max?n:max;},0n));
  }
  if(principal===null||months===null)return null;
  const flexible=tradeoff==='loan';
  return d(criterion==='interest_cost'?interest:criterion==='total_paid'?total:criterion==='loan_months'?String(months):peak,
   criterion==='loan_months'?'count':'money',JSON.stringify([amount(principal),flexible||criterion==='loan_months'?null:months,'loan_without_fees']),
   criterion==='interest_cost'?'проценты по кредиту':criterion==='total_paid'?'всего выплат по кредиту':criterion==='loan_months'?'срок погашения':'максимальный месячный платёж с досрочными взносами','min',
   'Одинаковая сумма долга. '+(flexible?'Сроки и максимальные платежи могут различаться: это компромисс, а не сравнение одинаковых графиков.':criterion==='loan_months'?'Сравнивается только срок.':'Одинаковый фактический срок погашения.')+' Комиссии, страховки и стоимость денег во времени не учтены; сравнение не является ПСК.');
 }
 if(criterion==='goal_months'||criterion==='goal_contribution'){
  if(input.kind!=='savings_goal'&&input.kind!=='goal_term')return null;
  const horizon=metric(result,'months','count'),addition=metric(result,'monthly_addition','money');
  if(horizon===null||addition===null||!('metrics'in result))return null;
  const target=BigInt(amount(input.targetRubles)),initial=BigInt(amount(input.initialRubles));
  // The chosen planning horizon can exceed the actual first attainment,
  // especially if the initial balance already covers the target.
  const attained=initial>=target?0:result.rows.find(row=>BigInt(row.closingMinor)>=target)?.month;
  if(attained===undefined)return null;
  const basis=JSON.stringify([amount(input.targetRubles),amount(input.initialRubles),tradeoff==='goal'?null:criterion==='goal_months'?addition:horizon]);
  return d(criterion==='goal_months'?String(attained):addition,criterion==='goal_months'?'count':'money',basis,
   criterion==='goal_months'?'срок достижения цели':'ежемесячный взнос по сценарию','min',
   'Одинаковая цель и начальная сумма; срок достижения — первое достижение целевой суммы, а не обязательно конец планового периода. '+(tradeoff==='goal'?'Срок и взнос могут различаться: это компромисс.':criterion==='goal_months'?'одинаковый ежемесячный взнос.':'одинаковый срок.')+' Ставки являются сценарными; налоги, комиссии и изменение цены цели не включены.');
 }
 return null;
}
export function compareScenarioResults(results:readonly (CalculatorResult|null)[],criterion:ScenarioCriterion,tradeoff:'goal'|'loan'|null=null):ScenarioComparison{
 if(results.length<2||results.some(r=>r===null))return {kind:'incomparable',reason:'Не все варианты рассчитаны. Победитель не определяется по неполному набору.'};
 const values=results.map(r=>describe(r!,criterion,tradeoff));
 if(values.some(v=>!v))return {kind:'incomparable',reason:'Выбранный показатель не имеет одинакового экономического смысла или не определён для всех вариантов. Сравните результаты отдельно либо укажите совместимый критерий и необходимые условия.'};
 const a=values[0]!;
 if(values.some(v=>v!.basis!==a.basis||v!.unit!==a.unit||v!.objective!==a.objective||v!.label!==a.label))
  return {kind:'incomparable',reason:'Различаются экономическая база, сроки, график взносов или учёт налогов и комиссий. Общий победитель по этому показателю не определяется.'};
 const strings=values.map(v=>v!.value),nums=strings.map(BigInt),lo=nums.reduce((x,y)=>x<y?x:y),hi=nums.reduce((x,y)=>x>y?x:y),best=a.objective==='min'?lo:hi;
 return {kind:'ranked',label:a.label,unit:a.unit,values:strings,winners:nums.flatMap((n,i)=>n===best?[i+1]:[]),spread:String(hi-lo),limitation:a.limitation};
}

export type MultiScenarioComparison={criteria:{criterion:ScenarioCriterion;comparison:ScenarioComparison}[];frontier:number[]|null;dominated:{variant:number;by:number[]}[];limitation:string};
/** Partial comparability is reported per axis, but cannot prove dominance.
 * No weighting, preference, risk estimate or omitted axis is fabricated. */
export function compareScenarioObjectives(results:readonly (CalculatorResult|null)[],selection:ScenarioCriterionSelection):MultiScenarioComparison{
 const list=Array.isArray(selection)?selection:[selection];
 const goal=list.includes('goal_months')&&list.includes('goal_contribution');
 const loan=list.includes('loan_months')&&list.includes('peak_payment')&&(list.includes('interest_cost')||list.includes('total_paid'));
 const tradeoff=goal?'goal':loan?'loan':null;
 const criteria=list.map(criterion=>({criterion,comparison:compareScenarioResults(results,criterion,tradeoff)}));
 const unavailable:MultiScenarioComparison={criteria,frontier:null,dominated:[],limitation:'Общий выбор не определён: не все выбранные критерии сопоставимы. Неизвестный показатель нельзя считать нулём или исключать из оценки.'};
 if(list.length<2||list.length>5||new Set(list).size!==list.length||criteria.some(c=>c.comparison.kind!=='ranked'))return unavailable;
 const axes=list.map(criterion=>results.map(r=>describe(r!,criterion,tradeoff)!));
 const dominated=results.flatMap((_,i)=>{
  const by=results.flatMap((__,j)=>{
   if(i===j)return [];
   const differences=axes.map(axis=>{const a=axis[i]!,b=axis[j]!,delta=BigInt(b.value)-BigInt(a.value);return a.objective==='min'?-delta:delta;});
   return differences.every(v=>v>=0n)&&differences.some(v=>v>0n)?[j+1]:[];
  });
  return by.length?[{variant:i+1,by}]:[];
 });
 return {criteria,frontier:results.flatMap((_,i)=>dominated.some(d=>d.variant===i+1)?[]:[i+1]),dominated,
  limitation:'Парето-сравнение: вариант исключается только если другой не хуже по всем выбранным показателям и строго лучше хотя бы по одному. Равные варианты сохраняются. Без ваших предпочтений и ограничений общий рейтинг и рекомендация не назначаются.'};
}
