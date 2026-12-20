import type { BasicCalculatorResult } from './calculators.ts';
import type { ScenarioResult } from './scenario-calculators.ts';
import { parseMoneyLiteral } from './money-literals.ts';

// A wire-compatible text summary. Importing these helpers in the web view
// must not load a financial kernel or execute a calculation again.
export function nativeRublesText(s:string){const n=BigInt(s),a=n<0n?-n:n;return (n<0n?'-':'')+(a/100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,' ')+','+(a%100n).toString().padStart(2,'0')+' ₽';}
type ScenarioMetric=ScenarioResult['metrics'][number];
export function nativeScenarioMetricLabel(kind:ScenarioResult['kind'],metric:ScenarioMetric){
 // The published metric is still shortfall=max(0, proposed payment - free
 // cash). It can be positive with an already funded goal and no payment.
 return kind==='goal_budget_gap'&&metric.metricId==='shortfall'&&metric.unit==='money'?
  'Дефицит бюджета после взноса':metric.label;
}

const withoutPortfolioTax:ReadonlyMap<string,string>=new Map([
 ['cost','Заданные издержки без налога'],
 ['ending','Итог после заданных издержек без учёта налога'],
 ['net_result','Финансовый результат без учёта налога'],
 ['real_ending','Итог в покупательной способности начала периода без учёта налога'],
 ['real_result','Реальный финансовый результат без учёта налога'],
]);
/** A scenario may omit the hypothetical tax altogether. Its native tax=0
 * then records no applied withholding, not a known tax amount. Filter only
 * presentation; the exact indexed result/evidence remains untouched. */
export function nativeScenarioDisplayMetrics(r:Pick<ScenarioResult,'kind'|'input'|'metrics'|'assumptions'>):readonly ScenarioMetric[]{
 const c=r.kind==='portfolio_cashflow'&&r.input.kind==='portfolio_cashflow'?r.input.cashflow:undefined;
 if(!c||Object.hasOwn(c,'taxRatePercent')||!r.assumptions.includes(
   c.instrument==='cash'?'Без процентов и иных доходов; налог не моделируется.':'Налог не задан и не учтён.'))return r.metrics;
 return r.metrics.filter(m=>m.metricId!=='tax'||m.unit!=='money').map(m=>{
  const label=m.unit==='money'&&m.metricId?withoutPortfolioTax.get(m.metricId):undefined;
  return label===undefined?m:{...m,label};
 });
}

export function nativeScenarioInputLabel(kind:ScenarioResult['kind'],field:string,verifiedGoalBudget=false){
 if(kind==='cash_schedule'&&field==='initialRubles')return 'Остаток на начало плана, ₽';
 if(kind==='savings_alternatives'){
  switch(field){
   case 'baseRubles': return 'Общая исходная сумма для всех вариантов, ₽';
   case 'percentA': return 'Сокращение расходов, вариант 1, %';
   case 'percentB': return 'Сокращение расходов, вариант 2, %';
   case 'percentC': return 'Сокращение расходов, вариант 3, %';
   default: return undefined;
  }
 }
 if(kind!=='goal_budget_gap')return undefined;
 if(field==='monthlyIncomeRubles'&&verifiedGoalBudget)return 'Чистый доход за месяц, ₽';
 if(field==='monthlyOtherCommitmentsRubles')return verifiedGoalBudget?
  'Дополнительные обязательства вне указанных расходов за месяц, ₽':'Дополнительные обязательства за месяц, ₽';
}

const goalBudgetCapitalization='Проценты капитализируются ежемесячно до взноса в конце месяца.';
const verifiedGoalBudgetSourceConvention='Чистый доход, расходы и отдельные обязательства одинаковы каждый месяц. Новый взнос на цель не входит в исходные расходы.';
// The signed version-one scenario may carry this generic scheduler line.
// Specialize its display only for the closed scalar percentage input; other
// recorded lines may be genuine warnings and must remain visible unchanged.
const inheritedScenarioTiming='Сценарий по введённым условиям не меняет операции и обязательства. Равные месяцы, годовая ставка / 12, округление до копейки.';
const scalarPercentageConditions='Сумма × процент / 100. Результат округлён до копейки. Операции и обязательства не меняются.';
export function nativeScenarioAssumptionLines(r:Pick<ScenarioResult,'version'|'kind'|'input'|'assumptions'>,verifiedGoalBudget=false){
 if(r.kind==='goal_budget_gap')return [...new Set([...r.assumptions,goalBudgetCapitalization,
  ...(verifiedGoalBudget?[verifiedGoalBudgetSourceConvention]:[])])];
 const input=r.input;
 if(r.version==='cashneuro-scenario/1'&&r.kind==='percentage'&&input?.kind==='percentage'&&
    Object.getPrototypeOf(input)===Object.prototype&&Reflect.ownKeys(input).length===3&&
    ['kind','baseRubles','percent'].every(key=>Object.hasOwn(input,key))&&
    typeof input.baseRubles==='string'&&typeof input.percent==='string'){
  return r.assumptions.map(line=>line===inheritedScenarioTiming?scalarPercentageConditions:line);
 }
 return r.assumptions;
}

export function nativeScenarioMetricsText(r:Readonly<{title:string;metrics:readonly ScenarioMetric[]}>,
 label:(metric:ScenarioMetric)=>string=metric=>metric.label){
 return r.title+': '+r.metrics.map(m=>label(m)+' — '+(m.unit==='money'?nativeRublesText(m.value):m.unit==='percent'?((BigInt(m.value)<0n?'-':'')+(BigInt(m.value)<0n?-BigInt(m.value):BigInt(m.value))/100n+'.'+((BigInt(m.value)<0n?-BigInt(m.value):BigInt(m.value))%100n).toString().padStart(2,'0')+'%'):m.value)).join('; ')+'.';
}

export function nativeGoalBudgetRecognitionPresentation(r:ScenarioResult){
 if(r.kind!=='goal_budget_gap'||r.input.kind!==r.kind)return null;
 let funded=false;
 try {
  funded=BigInt(parseMoneyLiteral(r.input.initialRubles))>=BigInt(parseMoneyLiteral(r.input.targetRubles));
 } catch { /* Do not infer funded status from a payment or an invalid input. */ }
 const lead=(funded?'По введённым условиям цель уже покрыта начальными накоплениями. ':'')+
  'График условный, доходность не гарантирована.';
 // On screen the standard metrics grid and Details already display these
 // facts. Full text remains independent for API/transcript consumers.
 const text=nativeScenarioMetricsText(r,metric=>nativeScenarioMetricLabel(r.kind,metric))+
  ' '+lead+' '+nativeScenarioAssumptionLines(r,true).join(' ');
 return {text,lead};
}
export function nativeLoanText(r:Extract<BasicCalculatorResult,{kind:'loan'}>){
 return `Расчётная модель кредита: первый платёж ${nativeRublesText(r.regularPaymentMinor)}, срок ${r.months} мес., проценты ${nativeRublesText(r.interestMinor)}, всего ${nativeRublesText(r.totalPaidMinor)}. `+(r.input.prepayments?.length?`Экономия процентов по сравнению с тем же кредитом без досрочного погашения: ${nativeRublesText(r.interestSavedMinor)}. `:'')+'Это не официальный график банка.';
}
