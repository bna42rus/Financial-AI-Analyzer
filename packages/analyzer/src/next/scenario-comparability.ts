/** Comparability is a typed economic contract, not identical metric
 * labels or currencies. Never annualize a mixed-time nominal cash flow. */
import {calculatorRublesMinor} from '../calculators.ts';
import type {CalculatorResult} from '../calculators.ts';
import type {ScenarioCriterion} from './fresh-scenarios.ts';
type Unit='money'|'count';
type Descriptor={value:string;unit:Unit;basis:string;label:string;objective:'min'|'max';limitation:string};
export type ScenarioComparison={kind:'ranked';label:string;unit:Unit;values:string[];winners:number[];spread:string;limitation:string}|{kind:'incomparable';reason:string};
const amount=(v:string)=>calculatorRublesMinor(v);
const metric=(r:CalculatorResult,index:number,unit:Unit)=>'metrics'in r&&r.metrics[index]?.unit===unit?r.metrics[index]!.value:null;
const regular=(months:number,value:string)=>Array.from({length:months},()=>amount(value));
function moneyBasis(initial:string,months:number,additions:string[],treatment:string){
 return JSON.stringify([amount(initial),months,additions,treatment]);
}
function describe(result:CalculatorResult,criterion:ScenarioCriterion):Descriptor|null{
 const input=result.input;
 const d=(value:string|null,unit:Unit,basis:string,label:string,objective:'min'|'max',limitation:string):Descriptor|null=>
  value!==null&&/^-?\d+$/u.test(value)?{value,unit,basis,label,objective,limitation}:null;
 if(['ending','net_result','gross_income'].includes(criterion)){
  let basis:string|null=null,ending:string|null=null,gross:string|null=null,net:string|null=null;
  if(result.kind==='deposit'&&input.kind==='deposit'&&'endingMinor'in result){
   basis=moneyBasis(input.principalRubles,input.months,regular(input.months,input.monthlyAdditionRubles??'0'),'gross');
   ending=result.endingMinor;gross=result.interestMinor;
  }else if(input.kind==='savings_schedule'){
   const additions=new Map(input.additions.map(e=>[e.month,amount(e.amountRubles)]));
   basis=moneyBasis(input.initialRubles,input.months,Array.from({length:input.months},(_,i)=>additions.get(i+1)??'0'),'gross');
   ending=metric(result,2,'money');gross=metric(result,1,'money');
  }else if(input.kind==='deposit_net'){
   basis=moneyBasis(input.principalRubles,input.months,regular(input.months,input.monthlyAdditionRubles),'specified_net');
   ending=metric(result,4,'money');net=metric(result,3,'money');
   if(criterion==='gross_income'){basis=moneyBasis(input.principalRubles,input.months,regular(input.months,input.monthlyAdditionRubles),'gross');gross=metric(result,0,'money');}
  }else if(input.kind==='portfolio_cashflow'){
   const c=input.cashflow;
   // Cash has no modeled interest or taxable gain; other instruments
   // need an explicitly stated conditional tax to compare net results.
   const treatment=c.instrument==='cash'||c.taxRatePercent!==undefined?'specified_net':
    amount(input.feesRubles)==='0'&&amount(input.annualFeePercent)==='0'?'gross':'fees_before_tax';
   basis=moneyBasis(input.initialRubles,input.months,regular(input.months,input.monthlyAdditionRubles),treatment);
   ending=metric(result,4,'money');
   if(treatment==='specified_net')net=metric(result,5,'money');
   // Coupon and price appreciation are not accrued bank interest.
  }
  if(!basis)return null;
  const value=criterion==='ending'?ending:criterion==='net_result'?net:gross;
  const label=criterion==='ending'?'итоговая номинальная сумма':criterion==='net_result'?'доход после заданных комиссий и налогов':'начисленные проценты до комиссий и налогов';
  return d(value,'money',basis,label,'max','Одинаковая начальная сумма, горизонт и график взносов; сопоставимый учёт издержек и налогов. Это сравнение заданных номинальных сценариев, не гарантия доходности и не оценка риска, ликвидности или применимости налоговых правил.');
 }
 if(criterion==='interest_cost'||criterion==='total_paid'){
  let interest:string|null=null,total:string|null=null,months:number|null=null,principal:string|null=null;
  if(input.kind==='loan'&&result.kind==='loan'&&'interestMinor'in result){
   interest=result.interestMinor;total=result.totalPaidMinor;months=result.months;principal=input.principalRubles;
  }else if(input.kind==='loan_term'){
   interest=metric(result,1,'money');total=metric(result,2,'money');const term=metric(result,0,'count');months=term===null?null:Number(term);principal=input.principalRubles;
  }
  if(principal===null||months===null)return null;
  return d(criterion==='interest_cost'?interest:total,'money',JSON.stringify([amount(principal),months,'loan_without_fees']),
   criterion==='interest_cost'?'проценты по кредиту':'всего выплат по кредиту','min','Одинаковая сумма долга и фактический срок погашения. Комиссии, страховки и стоимость денег во времени не учтены; сравнение не является ПСК.');
 }
 if(criterion==='goal_months'||criterion==='goal_contribution'){
  if(input.kind!=='savings_goal'&&input.kind!=='goal_term')return null;
  const term=metric(result,2,'count'),addition=metric(result,1,'money');
  if(term===null||addition===null)return null;
  const basis=JSON.stringify([amount(input.targetRubles),amount(input.initialRubles),criterion==='goal_months'?addition:term]);
  return d(criterion==='goal_months'?term:addition,criterion==='goal_months'?'count':'money',basis,
   criterion==='goal_months'?'срок достижения цели':'необходимый ежемесячный взнос','min',
   'Одинаковая цель и начальная сумма; '+(criterion==='goal_months'?'одинаковый ежемесячный взнос.':'одинаковый срок.')+' Ставки являются сценарными; налоги, комиссии и изменение цены цели не включены.');
 }
 return null;
}
export function compareScenarioResults(results:readonly (CalculatorResult|null)[],criterion:ScenarioCriterion):ScenarioComparison{
 if(results.length<2||results.some(r=>r===null))return {kind:'incomparable',reason:'Не все варианты рассчитаны. Победитель не определяется по неполному набору.'};
 const values=results.map(r=>describe(r!,criterion));
 if(values.some(v=>!v))return {kind:'incomparable',reason:'Выбранный показатель не имеет одинакового экономического смысла или не определён для всех вариантов. Сравните результаты отдельно либо укажите совместимый критерий и необходимые условия.'};
 const a=values[0]!;
 if(values.some(v=>v!.basis!==a.basis||v!.unit!==a.unit||v!.objective!==a.objective||v!.label!==a.label))
  return {kind:'incomparable',reason:'Различаются экономическая база, сроки, график взносов или учёт налогов и комиссий. Общий победитель по этому показателю не определяется.'};
 const strings=values.map(v=>v!.value),nums=strings.map(BigInt),lo=nums.reduce((x,y)=>x<y?x:y),hi=nums.reduce((x,y)=>x>y?x:y),best=a.objective==='min'?lo:hi;
 return {kind:'ranked',label:a.label,unit:a.unit,values:strings,winners:nums.flatMap((n,i)=>n===best?[i+1]:[]),spread:String(hi-lo),limitation:a.limitation};
}
