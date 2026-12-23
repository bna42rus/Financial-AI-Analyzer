import {cashBufferExpenseCadencePolicy,isRegisteredMonthlyFinanceRole,registeredMonthlyFinanceRolePolicy} from './analyzer-recognition-literal-normalization.ts';
import type {JsonValue} from './analyzer-recognition-wire.ts';

/** Explicitly admitted semantic source roles. Registry v11 still independently
 * owns the codec, allowed values, units, cadence, native operation and result.
 * An ABSENT source premise never means zero, an actual account or a quote. */
type Term=readonly [string,string|readonly string[]|null,positive?:true];
type Policy=Readonly<{premise:'annuity'|'two_annuities'|'no_income'|'one_unbounded_fee'|'one_bounded_fee'|'rent_included'|'none';terms:readonly Term[];proofs?:Readonly<Record<string,readonly string[]>>;optional?:readonly Term[]}>;
const payment=['loan.monthlyPayment','money_per_month',true] as const;
const apr=['loan.annualRate','percent_per_year'] as const;
const loanBalance=['loan.remainingBalance','RUB',true] as const;
const loanMonths=['loan.months','month'] as const;
const expense=['budget.monthlyExpenses','money_per_month'] as const;
const spendable=['budget.monthlyIncome','money_per_month'] as const;
const horizon=['scenario.months','month'] as const;
const secured:readonly Term[]=[['scenario.price','RUB',true],apr,['loan.months','month'],
  ['insurance.monthly','money_per_month'],['scenario.upfrontFees','RUB']];
const fee:readonly Term[]=[['scenario.base','RUB'],['scenario.percent','percent'],['scenario.fixedFee','RUB']];
const actualFee=['scenario.actualFee','RUB'] as const;
const fixedDebtComparison={
 separate_regular:['обычные платежи из отдельного бюджета','обычные платежи финансируются отдельно'],
 flat_rate:['постоянная ставка и равные месяцы','фиксированная ставка с равными месяцами'],
 cash_not_reinvested:['освободившийся платеж не перераспределять','высвободившийся платеж не перераспределяется'],
} as const;
const sources:ReadonlyMap<string,Policy>=new Map<string,Policy>([
 ['bond_risk',{premise:'none',terms:[['bond.quantity','count'],['bond.nominal','RUB',true],['bond.referencePrice','percent',true],
   ['bond.priceDrop','percent'],['bond.recovery','percent']],proofs:{
   price:['цена указана без накопленного купона','чистая цена без нкд'],
   independent:['падение цены и дефолт отдельно','ценовой шок и дефолт независимы'],
   nominal:['возмещение считается от номинала','база возмещения только номинал']}}],
 ['reserve_vacation_split',{premise:'none',terms:[['budget.available','RUB'],['budget.reserveCurrent','RUB'],['budget.reserveTarget','RUB'],
    ['budget.vacationCurrent','RUB'],['budget.vacationTarget','RUB'],horizon],proofs:{
      unallocated:['свободная сумма сверх уже отложенного','доступная сумма не включает накопленный резерв и отпуск'],
      priority:['сначала пополнить резерв до цели затем отпуск','приоритет резерва до целевой суммы перед отпуском'],
      no_interest:['без процентов на накопления','доходность накоплений не учитывается']}}],
 ['reserve_debt_compare',{premise:'none',terms:[['budget.available','RUB'],['budget.reserve','RUB'],['loan.remainingBalance','RUB',true],apr,payment,['loan.months','month']],
    proofs:{prepay_first:['досрочный платеж до первого начисления','сначала досрочное погашение до начисления процентов'],
      ...fixedDebtComparison}}],
 ['real_return',{premise:'none',terms:[['investment.netReturn','percent'],['investment.inflation','percent']],
    proofs:{same_interval:['оба процента за один и тот же период','оба показателя за один период'],
      net_costs:['доходность после комиссий и налогов','комиссии и налоги уже учтены в доходности']}}],
 ['savings_rate_change',{premise:'none',terms:[['savings_account.principal','RUB',true],['savings_account.rateBeforeChange','percent_per_year'],
    ['savings_account.rateAfterChange','percent_per_year'],['scenario.daysBefore','day'],['scenario.daysAfter','day'],['scenario.yearDays','day']],
    proofs:{constant_balance:['остаток каждый день одинаковый','постоянный остаток на все дни'],
      simple_basis:['простые проценты с округлением в конце','простые проценты округляются один раз по итогу'],
      gross_return:['без налога и издержек','налоги и издержки не учитываются']}}],
 ['deposit_net',{premise:'none',terms:[['deposit.principal','RUB',true],['deposit.annualRate','percent_per_year'],['deposit.months','month'],
    ['deposit.capitalization',null],['deposit.monthlyAddition','money_per_month'],['deposit.fees','RUB'],['deposit.tax','RUB']],
    proofs:{cash_timing:['пополнения в конце месяца','пополнение после начисления за месяц'],
      net_deductions:['все удержания в конце срока','указанные издержки и налог удерживаются в конце срока']}}],
 ['deposit_early_close',{premise:'none',terms:[['deposit.principal','RUB',true],['deposit.annualRate','percent_per_year'],['deposit.months','month'],
    ['deposit.capitalization',null],['deposit.elapsedMonths','month'],['deposit.closeRate','percent_per_year'],['deposit.closeCapitalization',null],['deposit.fees','RUB']],
    proofs:{no_flows:['без пополнений и снятий','пополнений и снятий нет'],
      full_repricing:['весь прошедший срок пересчитывается по досрочной ставке','досрочная ставка действует за все прошедшие месяцы'],
      other_deductions:['без налога и выплат вне вклада','нет налога и отдельно выплаченного дохода']}}],
 ['deposit_or_prepay',{premise:'annuity',terms:[loanBalance,apr,loanMonths,['scenario.cash','RUB',true],['scenario.depositRate','percent_per_year'],
    ['deposit.capitalization',null],['deposit.fees','RUB'],['deposit.tax','RUB']],proofs:{
      cash_timing:['одна сумма после первого обычного платежа','сумма доступна после первого планового платежа'],
      same_end:['вклад до исходной даты погашения кредита','вклад заканчивается в исходный срок кредита'],
      repayment_mode:['снизить платеж без изменения срока','уменьшение платежа при том же сроке'],
      no_reinvestment:['без реинвестирования экономии и платы за досрочное погашение','экономию не вкладывать досрочное погашение бесплатно']}}],
 ['deposit_bond',{premise:'none',terms:[['investment.initial','RUB',true],horizon,['scenario.depositPayout','RUB'],['scenario.depositCosts','RUB'],
    ['scenario.bondPayout','RUB'],['scenario.bondCosts','RUB']],proofs:{
      same_capital:['одинаковая начальная сумма и срок','оба варианта на одну сумму и срок'],
      gross_payouts:['указаны выплаты с возвратом капитала до удержаний','выплаты за весь срок включают возврат исходной суммы до издержек'],
      separate_costs:['издержки включают все удержания за срок','все издержки за срок указаны отдельно']}}],
 ['loan_capacity',{premise:'annuity',terms:[payment,apr,['loan.months','month']]}],
 ['loan_term',{premise:'annuity',terms:[payment,apr,['loan.principal','RUB',true]]}],
 ['credit_holiday',{premise:'two_annuities',terms:[loanBalance,apr,loanMonths,['loan.holidayMonths','month'],
    ['scenario.holidayNewTerm','month'],['loan.interestTreatment',null],['scenario.fees','RUB']],
    proofs:{no_principal_during_holiday:['основной долг в каникулы не погашается','без погашения тела в период каникул'],
      unchanged_rate:['ставка не меняется во время и после каникул','ставка неизменна на весь расчетный период']}}],
 ['payoff_deadline',{premise:'none',terms:[loanBalance,apr,payment,['calendar.asOf',null],['calendar.through',null]],
    proofs:{first_payment:['начало расчета это дата первого обычного платежа','первая указанная дата это дата обычного платежа'],
      prepay_first:['досрочный платеж до первого начисления','сначала досрочное погашение до начисления процентов'],
      shortening:['досрочное погашение сокращает срок','сокращение срока без изменения обычного платежа'],
      monthly_calendar:['равные процентные месяцы по указанной ставке','проценты каждый месяц по указанной постоянной ставке']}}],
 ['credit_or_save',{premise:'annuity',terms:[['scenario.price','RUB',true],['savings.initialCapital','RUB'],apr,
    ['savings.annualRate','percent_per_year'],horizon,['insurance.monthly','money_per_month'],['scenario.upfrontFees','RUB']],
    proofs:{same_price_and_horizon:['цена и срок одинаковы для обоих вариантов','общие цена и горизонт сравнения'],
      purchase_timing:['в кредит покупка сейчас при накоплении в конце срока','покупка сразу в кредит или в конце срока из накоплений'],
      savings_rules:['капитализация ежемесячно и взносы в конце месяца','ежемесячная капитализация с взносами в конце месяца']}}],
 ['loan_budget',{premise:'none',terms:[['loan.principal','RUB',true],apr,['loan.months','month'],['loan.payment',null],
    spendable,['budget.monthlyCashExpenses','money_per_month'],['insurance.monthly','money_per_month'],['scenario.upfrontFees','RUB']],
    proofs:{existing_payments:['кассовые расходы включают все платежи по действующим кредитам','все платежи по действующим кредитам входят в кассовые расходы'],
      new_payment_separate:['новый кредит не входит в кассовые расходы','платежи по новому кредиту не входят в кассовые расходы']}}],
 ['missed_payment_budget',{premise:'none',terms:[payment,spendable,expense,['scenario.penaltyBase','RUB'],
    ['scenario.penaltyRate','percent_per_year'],['scenario.daysLate','day'],['scenario.yearDays','day'],
    ['scenario.fees','RUB'],['scenario.additionalInterest','RUB']],
    proofs:{catch_up:['пропущенный платеж переносится на следующий месяц сверх обычного','в следующем месяце два платежа за этот кредит'],
      separate_expenses:['расходы не включают этот кредитный платеж','кредитный платеж не входит в ежемесячные расходы']}}],
 ['daily_allowance',{premise:'none',terms:[['budget.available','RUB'],['budget.commitments','RUB'],['budget.reserve','RUB'],
    ['calendar.asOf',null],['calendar.through',null],['scenario.availabilityBasis',null]],
    proofs:{before_deductions:['доступная сумма до вычета обязательств и резерва','обязательства и резерв еще не вычтены'],
      distinct_outlays:['обязательства и резерв не пересекаются','резерв указан отдельно от обязательств']}}],
 ['card_grace',{premise:'none',terms:[['card.statementAmount','RUB'],['card.alreadyPaid','RUB'],
    ['card.graceThrough',null],['calendar.asOf',null]],
    proofs:{original_statement:['сумма выписки до указанных платежей','указана исходная сумма этой выписки'],
      applied_payments:['банк зачел указанные платежи в погашение этой выписки','платежи зачтены в погашение той же выписки']}}],
 ['card_loan_compare',{premise:'none',terms:[['budget.available','RUB'],['card.balance','RUB'],
    ['card.annualRate','percent_per_year'],['card.monthlyPayment','money_per_month',true],
    ['loan.remainingBalance','RUB'],apr,payment,horizon],
    proofs:{...fixedDebtComparison,
      no_card_changes:['без новых покупок и льготного периода','новых покупок и льготного периода нет'],
      no_fees:['без комиссий по обоим долгам','комиссий по обоим долгам нет']}}],
 ['reserve',{premise:'none',terms:[expense,['budget.reserveMonths','month'],['budget.available','RUB']]}],
 ['cash_runway',{premise:'no_income',terms:[expense,['savings.initialCapital','RUB']]}],
 ['refinance',{premise:'two_annuities',terms:[['loan.remainingBalance','RUB',true],
   ['refinance.currentRate','percent_per_year'],['refinance.newRate','percent_per_year'],
   ['refinance.currentMonths','month'],['refinance.newMonths','month'],['refinance.upfrontFees','RUB']]}],
 ['fee_tariff',{premise:'one_unbounded_fee',terms:[...fee,actualFee]}],
 ['fee_tariff_bounded',{premise:'one_bounded_fee',terms:[...fee,['scenario.minimumFee','RUB'],
    ['scenario.maximumFee',['RUB','open_ceiling']]],optional:[actualFee]}],
 ['minimum_down_payment',{premise:'annuity',terms:[...secured,['loan.monthlyPayment','money_per_month']]}],
 ['secured_loan',{premise:'annuity',terms:[...secured,['mortgage.downPayment','RUB']]}],
 ['affordability',{premise:'none',terms:[['scenario.price','RUB',true],['budget.available','RUB'],spendable,expense,['budget.reserve','RUB'],horizon]}],
 ['income_stress',{premise:'none',terms:[['savings.initialCapital','RUB'],spendable,expense,['scenario.incomeDrop','percent'],horizon]}],
 ['rent_increase',{premise:'rent_included',terms:[['calendar.initial','RUB'],spendable,expense,
    ['scenario.currentRent','money_per_month'],['scenario.newRent','money_per_month'],horizon]}],
]);
for(const p of sources.values()){
 for(const t of [...p.terms,...(p.optional??[])]){if(Array.isArray(t[1]))Object.freeze(t[1]);Object.freeze(t);}
 if(p.optional)Object.freeze(p.optional);
 if(p.proofs){for(const x of Object.values(p.proofs))Object.freeze(x);Object.freeze(p.proofs);}
 Object.freeze(p.terms);Object.freeze(p);
}
export const recognitionScalarFinancePolicy=(owner:string)=>sources.get(owner);
export function ownsScalarFinanceTerms(policy:Policy,terms:readonly {key:string;sourceUnit:string|null;normalized:JsonValue;normalization?:string}[]){
 const accepted=[...policy.terms,...(policy.optional??[])];
 return new Set(terms.map(t=>t.key)).size===terms.length&&policy.terms.every(([key])=>terms.some(t=>t.key===key))&&
   terms.every(t=>accepted.some(([key,units,positive])=>t.key===key&&
      (units===null||typeof units==='string'?units===t.sourceUnit||units==='money_per_month'&&t.sourceUnit==='RUB'&&(
        t.key==='budget.monthlyExpenses'&&t.normalization===cashBufferExpenseCadencePolicy||
        isRegisteredMonthlyFinanceRole(t.key)&&t.normalization===registeredMonthlyFinanceRolePolicy):t.sourceUnit!==null&&units.includes(t.sourceUnit))&&
      (!positive||typeof t.normalized==='string'&&t.normalized!=='0')));
}
