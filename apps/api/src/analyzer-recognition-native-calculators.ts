import { calculatorText } from '../../../packages/analyzer/src/calculators.ts';
import type { CalculatorResult } from '../../../packages/analyzer/src/calculators.ts';
import { nativeGoalBudgetRecognitionPresentation } from '../../../packages/analyzer/src/native-calculation-text.ts';
import { recognitionCalculatorDescriptors, recognitionExecutionKey, recognitionFamilyForOwner, recognitionLeafSignature }
  from './analyzer-recognition-catalogue.ts';
import type { RecognitionExecution } from './analyzer-recognition-plan.ts';

const directDispatch:ReadonlyMap<string,string>=new Map([['refinance_contract','parseRefinanceContract'],['savings_account_contract','parseSavingsAccountContract']]);
const withAssumptions = (result: CalculatorResult) => calculatorText(result) + ' ' + result.assumptions.join(' ');
function withBudgetAssumptions(result: CalculatorResult) {
  const view = 'metrics' in result && nativeGoalBudgetRecognitionPresentation(result);
  if (!view) throw new TypeError('ANALYZER_RECOGNITION_PRESENTATION_INVALID');
  return view.text;
}

/** Local admission is explicit, not inherited by all owners sharing a
 * registry family. Keep the independent formula adapter and legacy native
 * codec outside this table. */
const definitions = [
  { owner: 'loan', subject: 'loan', operation: 'loan', label: 'Кредит', displayOnly: false, renderer: calculatorText },
  { owner: 'deposit', subject: 'deposit', operation: 'deposit_projection', label: 'Вклад', displayOnly: false, renderer: calculatorText },
  { owner: 'percentage', subject: 'financial_concept', operation: 'percentage', label: 'Процент от суммы',
    displayOnly: false, renderer: calculatorText },
  { owner: 'savings_goal', subject: 'savings', operation: 'goal_contribution', label: 'План накопления на цель',
    displayOnly: true, renderer: withAssumptions },
  { owner: 'goal_term', subject: 'savings', operation: 'goal_term', label: 'Срок накопления при заданном платеже',
    displayOnly: true, renderer: withAssumptions },
  { owner: 'goal_budget_gap', subject: 'savings', operation: 'goal_contribution', label: 'Достижимость цели по бюджету',
    displayOnly: true, renderer: withBudgetAssumptions },
  { owner: 'delivery_savings', subject: 'budget', operation: 'delivery_savings', label: 'Экономия при замене доставок',
    displayOnly: true, renderer: withAssumptions },
  { owner: 'transit_savings', subject: 'budget', operation: 'transit_savings', label: 'Такси или проездной',
    displayOnly: true, renderer: withAssumptions },
  { owner: 'savings_alternatives', subject: 'savings', operation: 'savings_alternatives', label: 'Три независимых варианта экономии',
    displayOnly: true, renderer: withAssumptions },
  { owner: 'investment_change', subject: 'investment', operation: 'investment_projection', label: 'Сценарий вложения',
    displayOnly: true, renderer: withAssumptions },
  { owner: 'insurance_case', subject: 'insurance', operation: 'insurance_case', label: 'Страховой сценарий',
    displayOnly: true, renderer: withAssumptions },
  { owner: 'bond_cashflow', subject: 'bond', operation: 'bond_cashflow', label: 'Денежные потоки облигаций',
    displayOnly: true, renderer: withAssumptions },
  { owner: 'portfolio_cashflow', subject: 'investment', operation: 'investment_projection', label: 'Инвестиционный денежный поток',
    displayOnly: true, renderer: withAssumptions },
  { owner: 'cash_schedule', subject: 'cashflow', operation: 'cash_schedule', label: 'Кассовый план',
    displayOnly: true, renderer: withAssumptions },
  { owner: 'tax_by_rules', subject: 'tax', operation: 'tax_by_rules', label: 'Налог по заданным правилам',
    displayOnly: true, renderer: withAssumptions },
  { owner: 'loan_capacity', subject: 'loan', operation: 'loan_capacity', label: 'Сумма кредита по платежу', displayOnly: true, renderer: withAssumptions },
  { owner: 'loan_term', subject: 'loan', operation: 'loan_term', label: 'Срок погашения по платежу', displayOnly: true, renderer: withAssumptions },
  { owner: 'reserve', subject: 'reserve', operation: 'reserve', label: 'Размер резерва', displayOnly: true, renderer: withAssumptions },
  { owner: 'cash_runway', subject: 'cashflow', operation: 'cash_runway', label: 'На сколько хватит накоплений', displayOnly: true, renderer: withAssumptions },
  { owner: 'refinance', subject: 'loan', operation: 'refinance_comparison', label: 'Сравнение рефинансирования', displayOnly: true, renderer: withAssumptions },
  { owner: 'fee_tariff', subject: 'fee', operation: 'fee_assessment', label: 'Комиссия по заданному тарифу', displayOnly: true, renderer: withAssumptions },
  { owner: 'fee_tariff_bounded', subject: 'fee', operation: 'fee_assessment', label: 'Комиссия с ограничениями', displayOnly: true, renderer: withAssumptions },
  { owner: 'minimum_down_payment', subject: 'mortgage', operation: 'minimum_down_payment', label: 'Минимальный взнос при заданном платеже', displayOnly: true, renderer: withAssumptions },
  { owner: 'secured_loan', subject: 'mortgage', operation: 'secured_loan', label: 'Кредит с первоначальным взносом', displayOnly: true, renderer: withAssumptions },
  { owner: 'affordability', subject: 'mortgage', operation: 'affordability', label: 'Покупка и финансовый резерв', displayOnly: true, renderer: withAssumptions },
  { owner: 'income_stress', subject: 'budget', operation: 'income_stress', label: 'Сценарий снижения дохода', displayOnly: true, renderer: withAssumptions },
  { owner: 'rent_increase', subject: 'budget', operation: 'rent_increase', label: 'Сценарий повышения аренды', displayOnly: true, renderer: withAssumptions },
  { owner: 'income_allocation', subject: 'budget', operation: 'budget_distribution', label: 'Распределение дохода по целям', displayOnly: true, renderer: withAssumptions },
  { owner: 'salary_allocation', subject: 'budget', operation: 'budget_distribution', label: 'Распределение зарплаты', displayOnly: true, renderer: withAssumptions },
  { owner: 'priority_allocation', subject: 'budget', operation: 'budget_distribution', label: 'Распределение по указанным приоритетам', displayOnly: true, renderer: withAssumptions },
  { owner: 'reserve_vacation_split', subject: 'savings', operation: 'reserve_vacation_split', label: 'Резерв и отпуск', displayOnly: true, renderer: withAssumptions },
  { owner: 'reserve_debt_compare', subject: 'savings', operation: 'reserve_debt_compare', label: 'Резерв или долг', displayOnly: true, renderer: withAssumptions },
  { owner: 'real_return', subject: 'investment', operation: 'real_return', label: 'Реальная доходность', displayOnly: true, renderer: withAssumptions },
  { owner: 'loan_budget', subject: 'loan', operation: 'loan_budget', label: 'Новый кредит и ежемесячный бюджет', displayOnly: true, renderer: withAssumptions },
  { owner: 'missed_payment_budget', subject: 'loan', operation: 'missed_payment_budget', label: 'Пропуск платежа и бюджет двух месяцев', displayOnly: true, renderer: withAssumptions },
  { owner: 'daily_allowance', subject: 'budget', operation: 'daily_allowance', label: 'Дневной лимит до зарплаты', displayOnly: true, renderer: withAssumptions },
  { owner: 'card_grace', subject: 'credit_card', operation: 'card_grace', label: 'Платёж по условиям льготного периода', displayOnly: true, renderer: withAssumptions },
  { owner: 'card_loan_compare', subject: 'credit_card', operation: 'card_loan_compare', label: 'Очередность погашения карты и кредита', displayOnly: true, renderer: withAssumptions },
  { owner: 'credit_holiday', subject: 'loan', operation: 'credit_holiday', label: 'Стоимость кредитных каникул', displayOnly: true, renderer: withAssumptions },
  { owner: 'payoff_deadline', subject: 'loan', operation: 'payoff_deadline', label: 'Досрочный взнос для закрытия к дате', displayOnly: true, renderer: withAssumptions },
  { owner: 'credit_or_save', subject: 'savings', operation: 'credit_or_save', label: 'Покупка в кредит или накопление', displayOnly: true, renderer: withAssumptions },
  { owner: 'deposit_net', subject: 'deposit', operation: 'deposit_projection', label: 'Чистый доход вклада', displayOnly: true, renderer: withAssumptions },
  { owner: 'deposit_early_close', subject: 'deposit', operation: 'deposit_projection', label: 'Досрочное закрытие вклада', displayOnly: true, renderer: withAssumptions },
  { owner: 'deposit_or_prepay', subject: 'deposit', operation: 'deposit_or_prepay', label: 'Вклад или досрочное погашение', displayOnly: true, renderer: withAssumptions },
  { owner: 'deposit_bond', subject: 'deposit', operation: 'deposit_bond', label: 'Вклад и облигации', displayOnly: true, renderer: withAssumptions },
  { owner: 'savings_rate_change', subject: 'savings_account', operation: 'savings_rate_change', label: 'Изменение ставки накопительного счёта', displayOnly: true, renderer: withAssumptions },
  { owner: 'bonus_goal', subject: 'savings', operation: 'goal_contribution', label: 'Взнос на цель с премиями', displayOnly: true, renderer: withAssumptions },
  { owner: 'custom_formula_money', subject: 'financial_concept', operation: 'custom_formula_money', label: 'Именованная денежная формула', displayOnly: true, renderer: withAssumptions },
  { owner: 'custom_formula_count', subject: 'financial_concept', operation: 'custom_formula_count', label: 'Именованная формула количества', displayOnly: true, renderer: withAssumptions },
  { owner: 'custom_formula_duration', subject: 'financial_concept', operation: 'custom_formula_duration', label: 'Именованная формула срока', displayOnly: true, renderer: withAssumptions },
  { owner: 'refinance_contract', subject: 'loan', operation: 'refinance_comparison', label: 'Два полных кредитных графика', displayOnly: true, renderer: withAssumptions },
  { owner: 'savings_account_contract', subject: 'savings_account', operation: 'savings_account_contract', label: 'Плановый накопительный счёт по датам', displayOnly: true, renderer: withAssumptions },
  { owner: 'deposit_contract_monthly', subject: 'deposit', operation: 'deposit_projection', label: 'Договорный сценарий вклада по месяцам', displayOnly: true, renderer: withAssumptions },
  { owner: 'deposit_contract_daily', subject: 'deposit', operation: 'deposit_projection', label: 'Договорный сценарий вклада по датам', displayOnly: true, renderer: withAssumptions },
  { owner: 'ru_deposit_tax', subject: 'tax', operation: 'ru_deposit_tax', label: 'Исторический сценарий налога на проценты', displayOnly: true, renderer: withAssumptions },
  { owner: 'ru_securities_tax', subject: 'tax', operation: 'ru_securities_tax', label: 'Исторический сценарий налога по бумагам', displayOnly: true, renderer: withAssumptions },
  { owner: 'cashflow_calendar', subject: 'cashflow', operation: 'cashflow_calendar', label: 'Календарь по введённому плану', displayOnly: true,
    renderer: (r:CalculatorResult)=>'По введённому плану. '+withAssumptions(r) },
  { owner: 'bond_risk', subject: 'bond', operation: 'bond_risk', label: 'Два стресс-сценария по облигациям', displayOnly: true, renderer: withAssumptions },
  { owner: 'debt_strategies', subject: 'loan', operation: 'debt_strategies', label: 'Очередность погашения долгов', displayOnly: true, renderer: withAssumptions },
] as const;

type Definition = Readonly<{
  owner: string; subject: string; operation: string; label: string; displayOnly: boolean;
  renderer: (result: CalculatorResult) => string;
}>;
const registry = new Map(recognitionCalculatorDescriptors());
function recognitionNativeCapability<T extends Definition>({ owner, subject, operation, label, displayOnly, renderer }: T) {
  const direct=directDispatch.get(owner),variant=direct?'direct' as const:'registered' as const;
  const descriptor = registry.get(owner);
  const variants = descriptor?.variants.filter(x => x.variant === variant);
  const registered = variants?.[0];
  const family = recognitionFamilyForOwner(owner);
  if (!descriptor || variants?.length !== 1 || !registered || registered.dispatch !== (direct??'calculatorCapabilities') ||
      registered.input.type !== 'object' ||
      (family && family.cases.filter(c => c.owner === owner && c.variants.some(v => v.id === variant)).length !== 1))
    throw new Error('ANALYZER_NATIVE_CALCULATOR_CAPABILITY_MISMATCH');
  const leaf = Object.freeze(recognitionLeafSignature(owner));
  const surface = family?.signature ?? leaf;
  if (leaf.action !== 'compute' || leaf.subject !== subject || leaf.operation !== owner ||
      surface.action !== 'compute' || surface.subject !== subject || surface.operation !== operation)
    throw new Error('ANALYZER_NATIVE_CALCULATOR_CAPABILITY_MISMATCH');
  return Object.freeze({ owner, key: recognitionExecutionKey(leaf), leaf, surface, variant,
    input: registered.input, outputs: descriptor.outputs, label, displayOnly,
    render(result: CalculatorResult) {
      if (result.kind !== owner || result.input.kind !== owner || owner==='deposit'&&Object.hasOwn(result.input,'rateChanges')||owner==='investment_change'&&Object.hasOwn(result.input,'trajectory'))
        throw new TypeError('ANALYZER_RECOGNITION_PRESENTATION_INVALID');
      return renderer(result);
    },
  });
}

export const recognitionNativeCalculators = Object.freeze(definitions.map(recognitionNativeCapability));
type NativeCapability = typeof recognitionNativeCalculators[number];
const byOwner = new Map<string, NativeCapability>(recognitionNativeCalculators.map(x => [x.owner, x]));
if (byOwner.size !== recognitionNativeCalculators.length) throw new Error('ANALYZER_NATIVE_CALCULATOR_CAPABILITY_DUPLICATE');

export const recognitionNativeCalculator = (owner: string) => byOwner.get(owner);

function matchesExecution(c: Pick<NativeCapability, 'key' | 'leaf'>, d: RecognitionExecution) {
  return d.adapter === 'calculator' && d.internal === false && d.key === c.key &&
    d.signature.action === c.leaf.action && d.signature.subject === c.leaf.subject &&
    d.signature.operation === c.leaf.operation;
}

export function recognitionNativeCalculatorForExecution(d: RecognitionExecution) {
  const c = recognitionNativeCalculator(d.owner);
  return c && matchesExecution(c, d) ? c : undefined;
}

// A related dispatch is opt-in per owner and per shape. It is not a new
// default, C07 capability, cached parent, or source for downstream scalar refs.
const relatedDefs=[['deposit','related_deposit_rate_changes','rateChanges'],['investment_change','related_investment_trajectory','trajectory']] as const;
const related=relatedDefs.map(([owner,variant,discriminator])=>{
 const base=recognitionNativeCalculator(owner)!,d=registry.get(owner)!;
 const registered=d.variants.filter(v=>v.variant===variant);
 if(registered.length!==1||registered[0]!.dispatch!=='parseRelatedCalculatorInput'||registered[0]!.input.type!=='object'||
   !registered[0]!.input.fields?.[discriminator]||
   recognitionFamilyForOwner(owner)?.cases.filter(c=>c.owner===owner&&c.variants.some(v=>v.id===variant)).length!==1)
  throw new Error('ANALYZER_RELATED_CALCULATOR_CAPABILITY_MISMATCH');
 return Object.freeze({...base,variant,input:registered[0]!.input,displayOnly:true,render(result:CalculatorResult){
  if(result.kind!==owner||result.input.kind!==owner||!Object.hasOwn(result.input,discriminator))throw new TypeError('ANALYZER_RECOGNITION_PRESENTATION_INVALID');
  return withAssumptions(result);
 }});
});
export function recognitionRelatedCalculator(owner:string,variant:unknown){return related.find(c=>c.owner===owner&&c.variant===variant);}
export function recognitionNativeCalculatorVariant(d: RecognitionExecution, variant: unknown) {
  const c = recognitionNativeCalculatorForExecution(d);
  return c && (c.variant === variant ? c : recognitionRelatedCalculator(d.owner,variant));
}

// The savings schedule requires a whole-source proof or an authorized
// target edit. Callers above the generic capability table enforce that proof.
const makeSavingsScheduleFixtureCapability = () => recognitionNativeCapability({
  owner: 'savings_schedule', subject: 'savings', operation: 'savings_schedule', label: 'График накоплений',
  displayOnly: true, renderer: withAssumptions,
} as const);
let scheduleFixture: ReturnType<typeof makeSavingsScheduleFixtureCapability> | undefined;
export const recognitionSavingsScheduleFixtureCapability = () => scheduleFixture ??= makeSavingsScheduleFixtureCapability();

export function resolveRecognitionSavingsScheduleFixture(d: RecognitionExecution, variant: unknown) {
  if (d.owner !== 'savings_schedule' || variant !== 'registered') return;
  const c = recognitionSavingsScheduleFixtureCapability();
  return d.owner === c.owner && c.variant === variant && matchesExecution(c, d) ? c : undefined;
}

const sectionFormula=recognitionNativeCapability({
  owner:'financial_expression',subject:'financial_concept',operation:'financial_expression',label:'Пользовательская формула',
  displayOnly:true,renderer:calculatorText,
} as const);
export const recognitionSectionFormulaCapability=()=>sectionFormula;
export function resolveRecognitionSectionFormula(d:RecognitionExecution,variant:unknown){
  return d.owner===sectionFormula.owner&&variant===sectionFormula.variant&&matchesExecution(sectionFormula,d)?sectionFormula:undefined;
}
