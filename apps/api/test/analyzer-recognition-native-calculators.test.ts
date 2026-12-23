import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {allocateStatedCash} from '../../../packages/analyzer/src/next/ordered-allocation.ts';
import { starterCategories } from '../../../packages/finance-core/src/starter.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import { calculatorText } from '../../../packages/analyzer/src/calculators.ts';
import type { CalculatorResult } from '../../../packages/analyzer/src/calculators.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery, verifyRecognitionCalculatorCandidate } from '../src/analyzer-recognition-calculator-binding.ts';
import { recognitionCalculatorExecutionPorts } from '../src/analyzer-recognition-calculator-execution.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { issueRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionNativeCalculator, recognitionNativeCalculators, recognitionNativeCalculatorForExecution, recognitionNativeCalculatorVariant }
  from '../src/analyzer-recognition-native-calculators.ts';
import { compileRecognitionPlan, recognitionStepDescriptor } from '../src/analyzer-recognition-plan.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';

const bondFixture=JSON.parse(readFileSync(new URL(
  '../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url),'utf8'));
const bondQuestion:string=bondFixture.scenarios.find((x:{id:string})=>x.id==='bond-cashflows').turns[0].text;
const portfolioQuestion:string=bondFixture.scenarios.find((x:{id:string})=>x.id==='portfolio-cashflows').turns[0].text;
import {netDeposit,earlyDeposit,prepayDeposit,bondDeposit,savingsRateChange} from './recognition-deposit-alternative-examples.ts';
import {scheduledDeposit,annualTrajectory} from './recognition-related-financial-examples.ts';
import {repriceLoans,savingsContract} from './recognition-direct-financial-examples.ts';
import {monthlyContract,dailyContract} from './recognition-stated-deposit-contract-examples.ts';
import {depositTax,securitiesTax} from './recognition-historical-tax-examples.ts';
import {manualCalendar} from './recognition-manual-calendar-examples.ts';
import {bondStress} from './recognition-bond-risk-examples.ts';
import {debtComparison} from './recognition-debt-strategies-examples.ts';
const examples = [
  ['loan', 'loan', 'Кредит', false, 'Кредит 12000 рублей под 0% на 1 год, дифференцированные'],
  ['deposit', 'deposit_projection', 'Вклад', false, 'Вклад 1200 рублей под 12% годовых на 2 месяца без капитализации'],
  ['percentage', 'percentage', 'Процент от суммы', false, 'Посчитай 12% от 100 рублей'],
  ['savings_goal', 'goal_contribution', 'План накопления на цель', true,
    'Ежемесячный взнос на цель: цель 1000 рублей; начальная сумма 200 рублей; ставка 0%; срок 8 месяцев'],
  ['goal_term', 'goal_term', 'Срок накопления при заданном платеже', true,
    'Срок накопления: цель 1000 рублей; начальная сумма 200 рублей; ставка 0%; ежемесячное пополнение 100 рублей'],
  ['goal_budget_gap', 'goal_contribution', 'Достижимость цели по бюджету', true,
    'Вычисли цель и бюджет: цель накопления: 1000 рублей; начальный капитал: 0 рублей; ставка накоплений: 0% годовых; срок накопления: 10 месяцев; зарплата нетто: 6000 рублей в месяц; траты в месяц: 4000 рублей в месяц; прочие обязательства в месяц отдельно от указанных трат: 1000 рублей в месяц'],
  ['delivery_savings','delivery_savings','Экономия при замене доставок',true,
    'Замена доставок: стоимость доставки: 310,25 рубля; стоимость замены: 400 рублей; доставок в неделю: две; недель: 9'],
  ['transit_savings','transit_savings','Такси или проездной',true,
    'Замена такси проездным: срок 3 месяца; такси в месяц 3900 рублей; оставшееся такси в месяц 0 рублей; проездной в месяц 2000 рублей'],
  ['savings_alternatives','savings_alternatives','Три независимых варианта экономии',true,
    'Три сценария экономии: второй процент: 20%; первый процент: 5%; сумма: 700,01 рубля; третий процент: 100%'],
  ['investment_change','investment_projection','Сценарий вложения',true,
    'Сценарий вложения: начальная сумма 1000 рублей, изменение стоимости минус 10%, комиссии 5 рублей.'],
  ['insurance_case','insurance_case','Страховой сценарий',true,
    'Страховой сценарий: премия 100 рублей, лимит 1000 рублей, франшиза 100 рублей, вид франшизы безусловная, убыток 500 рублей, событие признано страховым, других исключений нет.'],
  ['bond_cashflow','bond_cashflow','Денежные потоки облигаций',true,bondQuestion],
  ['portfolio_cashflow','investment_projection','Инвестиционный денежный поток',true,portfolioQuestion],
  ['cash_schedule','cash_schedule','Кассовый план',true,
    'Кассовый план: начальная сумма 5000 рублей; начиная с 2026-12-10; по дату 2026-12-20; события 2026-12-10 расход 6000 рублей'],
  ['tax_by_rules','tax_by_rules','Налог по заданным правилам',true,
    'Налог по заданным правилам: доход 1000 рублей; необлагаемая сумма 100 рублей; ступени до 500 рублей 10% / остальное 20%; округление до копеек'],
  ['loan_capacity','loan_capacity','Сумма кредита по платежу',true,
    'Рассчитай кредит под заданный платеж: ставка кредита: 0% годовых; ежемесячный платеж: 999,75 рублей в месяц; срок кредита: 12 месяцев; тип платежей: аннуитет'],
  ['loan_term','loan_term','Срок погашения по платежу',true,
    'Посчитай срок погашения кредита: аннуитет; тело кредита: 11997 рублей; размер платежа: 999,75 рублей в месяц; годовая ставка: 0% годовых'],
  ['reserve','reserve','Размер резерва',true,
    'Рассчитай размер подушки: траты в месяц: 1250,50 рублей в месяц; месяцев резерва: 3 месяца; свободные средства: 1000 рублей'],
  ['cash_runway','cash_runway','На сколько хватит накоплений',true,
    'Посчитай на сколько хватит денег: без доходов; уже накоплено: 2501 рубль; расходы на жизнь: 1000 рублей в месяц'],
  ['refinance','refinance_comparison','Сравнение рефинансирования',true,
    'Вычисли рефинансирование: оба кредита аннуитетные; остаток долга: 12000 рублей; текущая ставка: 0% годовых; текущий срок: 12 месяцев; новая ставка: 0% годовых; новый срок: 24 месяца; разовые расходы: 200 рублей'],
  ['fee_tariff','fee_assessment','Комиссия по заданному тарифу',true,
    'Расчет комиссии: на одну операцию по заданному тарифу без минимума и максимума; исходная сумма: 999,99 рублей; процент: 2%; фиксированная комиссия: 10 рублей; фактическая комиссия: 28 рублей'],
  ['fee_tariff_bounded','fee_assessment','Комиссия с ограничениями',true,
    'Ограниченная комиссия: для одной операции по указанному тарифу; исходная сумма: 999,99 рублей; процент: 2%; постоянная часть комиссии: 10 рублей; минимальная комиссия: 2 рубля; потолок комиссии: 25 рублей; списанная комиссия: 28 рублей'],
  ['minimum_down_payment','minimum_down_payment','Минимальный взнос при заданном платеже',true,
    'Посчитай минимальный первоначальный взнос: аннуитет; цена покупки: 15000 рублей; размер платежа: 1000 рублей в месяц; ставка кредита: 0% годовых; срок кредита: 12 месяцев; ежемесячная страховка: 100 рублей в месяц; разовые издержки: 50 рублей'],
  ['secured_loan','secured_loan','Кредит с первоначальным взносом',true,
    'Рассчитай кредит с первоначальным взносом: аннуитет; цена покупки: 15000 рублей; первый взнос: 4200 рублей; ставка кредита: 0% годовых; срок кредита: 12 месяцев; страховка в месяц: 100 рублей в месяц; разовые комиссии: 50 рублей'],
  ['affordability','affordability','Покупка и финансовый резерв',true,
    'Вычисли доступность покупки: цена покупки: 10000 рублей; свободные средства: 12000 рублей; доход на руки: 5000 рублей в месяц; расходы на жизнь: 4000 рублей в месяц; защищенный остаток: 3000 рублей; горизонт сценария: 3 месяца'],
  ['income_stress','income_stress','Сценарий снижения дохода',true,
    'Посчитай снижение дохода: уже накоплено: 500 рублей; зарплата нетто: 1000 рублей в месяц; траты в месяц: 900 рублей в месяц; падение дохода: 20%; срок сценария: 6 месяцев'],
  ['rent_increase','rent_increase','Сценарий повышения аренды',true,
    'Рассчитай рост арендной платы: исходные расходы уже включают прежнюю аренду; начальный денежный остаток: 200 рублей; доход на руки: 2000 рублей в месяц; траты в месяц: 1600 рублей в месяц; текущая аренда: 500 рублей в месяц; новая аренда: 1100 рублей в месяц; горизонт сценария: 3 месяца'],
  ['income_allocation','budget_distribution','Распределение дохода по целям',true,
    'Распределение дохода: чистый доход: 100000 рублей в месяц; обязательные расходы: 60000 рублей в месяц; взнос в резерв: 30000 рублей; взнос на цель: 20000 рублей; порядок за месяц: обязательные расходы, резерв, цель'],
  ['salary_allocation','budget_distribution','Распределение зарплаты',true,
    'Распределение зарплаты: порядок за месяц: обязательные расходы, резерв, цель, досуг; доход на руки: 100000 рублей в месяц; обязательные расходы: 60000 рублей в месяц; взнос в резерв: 30000 рублей; взнос на цель: 20000 рублей; сумма на досуг: 5000 рублей'],
  ['priority_allocation','budget_distribution','Распределение по указанным приоритетам',true,
    'Распределение по приоритетам за месяц: зарплата нетто: 100000 рублей в месяц; расходы на жизнь: 60000 рублей в месяц; приоритеты: «Отдых» = 30000 рублей | «Ремонт» = 20000 рублей | «Резерв» = 10000 рублей'],
  ['reserve_vacation_split', 'reserve_vacation_split', 'Резерв и отпуск', true,
    'Рассчитай резерв и отпуск: свободная сумма сверх уже отложенного; приоритет резерва до целевой суммы перед отпуском; без процентов на накопления; свободные средства: 2000 рублей; уже в резерве: 400 рублей; целевой размер резерва: 1200 рублей; уже на отпуск: 100 рублей; целевая сумма отпуска: 1800 рублей; горизонт сценария: 3 месяца'],
  ['reserve_debt_compare', 'reserve_debt_compare', 'Резерв или долг', true,
    'Посчитай резерв или долг: досрочный платеж до первого начисления; обычные платежи из отдельного бюджета; постоянная ставка и равные месяцы; освободившийся платеж не перераспределять; доступная сумма: 2000 рублей; защищённый остаток: 1200 рублей; остаток долга: 3000 рублей; ставка кредита: 0% годовых; ежемесячный платеж: 100 рублей в месяц; горизонт сравнения: 3 месяца'],
  ['real_return', 'real_return', 'Реальная доходность', true,
    'Вычисли доходность после инфляции: оба процента за один и тот же период; доходность после комиссий и налогов; чистая номинальная доходность: -10%; инфляция: -5%'],
  ['loan_budget', 'loan_budget', 'Новый кредит и ежемесячный бюджет', true,
    'Рассчитай новый кредит и бюджет: кассовые расходы включают все платежи по действующим кредитам; новый кредит не входит в кассовые расходы; сумма кредита: 12000 рублей; ставка кредита: 0% годовых; срок кредита: 12 месяцев; тип платежей: дифференцированные; доход на руки: 6000,50 рублей в месяц; кассовые расходы за месяц: 4850 рублей в месяц; ежемесячная страховка: 125,25 рублей в месяц; разовые издержки: 75,50 рублей'],
  ['missed_payment_budget', 'missed_payment_budget', 'Пропуск платежа и бюджет двух месяцев', true,
    'Посчитай бюджет при просрочке: пропущенный платеж переносится на следующий месяц сверх обычного; расходы не включают этот кредитный платеж; платеж в месяц: 2000 рублей в месяц; зарплата нетто: 6000 рублей в месяц; траты в месяц: 3000 рублей в месяц; база неустойки: 2000 рублей; ставка неустойки: 18,25% годовых; дни просрочки: 10 дней; число дней в году: 365 дней; расходы на сделку: 25,50 рублей; дополнительные проценты: 15,25 рублей'],
  ['daily_allowance', 'daily_allowance', 'Дневной лимит до зарплаты', true,
    'Рассчитай дневной лимит до зарплаты: доступная сумма до вычета обязательств и резерва; обязательства и резерв не пересекаются; источник доступной суммы: по доступным деньгам; свободные средства: 1000,03 рубля; обязательные платежи за период: 200,01 рубля; защищенный остаток: 100,01 рубля; начало расчета: 28 февраля 2028 года; конец расчета: 2028-03-02'],
  ['card_grace', 'card_grace', 'Платёж по условиям льготного периода', true,
    'Рассчитай льготный период кредитной карты: сумма выписки до указанных платежей; банк зачел указанные платежи в погашение этой выписки; сумма выписки кредитки: 5000,01 рубля; уже внесено по карте: 3000,29 рубля; дата окончания грейса: 29 февраля 2028 года; на дату: 2028-02-28'],
  ['card_loan_compare', 'card_loan_compare', 'Очередность погашения карты и кредита', true,
    'Вычисли какой долг погасить первым: обычные платежи из отдельного бюджета; постоянная ставка и равные месяцы; освободившийся платеж не перераспределять; без новых покупок и льготного периода; без комиссий по обоим долгам; свободные средства: 600 рублей; долг по кредитке: 1000 рублей; ставка кредитной карты: 24% годовых; ежемесячный платеж по кредитной карте: 100 рублей в месяц; остаток долга: 1100 рублей; ставка кредита: 0% годовых; размер платежа: 100 рублей в месяц; горизонт сценария: 3 месяца'],
  ['credit_holiday', 'credit_holiday', 'Стоимость кредитных каникул', true,
    'Рассчитай кредитные каникулы: оба графика аннуитетные; основной долг в каникулы не погашается; ставка не меняется во время и после каникул; остаток долга: 12000 рублей; ставка кредита: 12% годовых; срок кредита: 12 месяцев; срок кредитных каникул: 2 месяца; новый срок после каникул: 12 месяцев; порядок начисления процентов в каникулы: капитализировать проценты в каникулы; расходы на сделку: 0 рублей'],
  ['payoff_deadline', 'payoff_deadline', 'Досрочный взнос для закрытия к дате', true,
    'Рассчитай закрыть кредит к сроку: начало расчета это дата первого обычного платежа; досрочный платеж до первого начисления; досрочное погашение сокращает срок; равные процентные месяцы по указанной ставке; остаток долга: 1000 рублей; ставка кредита: 0% годовых; размер платежа: 200 рублей в месяц; начало расчета: 31 января 2028 года; конец расчета: 2028-03-30'],
  ['credit_or_save', 'credit_or_save', 'Покупка в кредит или накопление', true,
    'Посчитай купить в кредит или копить: аннуитет; цена и срок одинаковы для обоих вариантов; в кредит покупка сейчас при накоплении в конце срока; капитализация ежемесячно и взносы в конце месяца; цена покупки: 12000 рублей; начальный капитал: 3000 рублей; ставка кредита: 0% годовых; ставка накоплений: 0% годовых; срок сценария: 3 месяца; страховка в месяц: 100 рублей в месяц; разовые издержки: 50 рублей'],
  ['deposit_net','deposit_projection','Чистый доход вклада',true,netDeposit],
  ['deposit_early_close','deposit_projection','Досрочное закрытие вклада',true,earlyDeposit],
  ['deposit_or_prepay','deposit_or_prepay','Вклад или досрочное погашение',true,prepayDeposit],
  ['deposit_bond','deposit_bond','Вклад и облигации',true,bondDeposit],
  ['savings_rate_change','savings_rate_change','Изменение ставки накопительного счёта',true,savingsRateChange],
  ['bonus_goal','goal_contribution','Взнос на цель с премиями',true,'Посчитай цель с премиями: цель: 120000 рублей; начальная сумма: 0 рублей; ставка: 0%; срок: 12 месяцев; премии в конце месяца: 6 : 24000 рублей'],
  ['custom_formula_money','custom_formula_money','Именованная денежная формула',true,'Рассчитай показатель «Запас»: формула A−B; B=12,25 рубля; A=10 рублей'],
  ['custom_formula_count','custom_formula_count','Именованная формула количества',true,'Рассчитай коэффициент «Доля»: A=2 штуки; B=3 штуки; формула A/B×100%'],
  ['custom_formula_duration','custom_formula_duration','Именованная формула срока',true,'Посчитай показатель «Горизонт покрытия»: формула капитал / ежемесячные расходы; ежемесячные расходы=300 рублей в месяц; капитал=1120 рублей'],
  ['refinance_contract','refinance_comparison','Два полных кредитных графика',true,repriceLoans],
  ['savings_account_contract','savings_account_contract','Плановый накопительный счёт по датам',true,savingsContract],
  ['deposit_contract_monthly','deposit_projection','Договорный сценарий вклада по месяцам',true,monthlyContract],
  ['deposit_contract_daily','deposit_projection','Договорный сценарий вклада по датам',true,dailyContract],
  ['ru_deposit_tax','ru_deposit_tax','Исторический сценарий налога на проценты',true,depositTax],
  ['ru_securities_tax','ru_securities_tax','Исторический сценарий налога по бумагам',true,securitiesTax],
  ['cashflow_calendar','cashflow_calendar','Календарь по введённому плану',true,manualCalendar],
  ['bond_risk','bond_risk','Два стресс-сценария по облигациям',true,bondStress],
  ['debt_strategies','debt_strategies','Очередность погашения долгов',true,debtComparison],
] as const;
const basis = { registryVersion: recognitionWire.registry.version!, registryHash: recognitionWire.registryHash, globalRevision: 0 };
const budget = () => recognitionWorkBudget(1000, () => 0, 65536);
const current = async () => true;
const reject = async () => false;

function issued(text: string) {
  const frame = { requestId: 'native-capability-proof', sourceDigest: recognitionDigest(text), basisDigest: recognitionDigest(basis) };
  const s = issueRecognitionExtractionSource(frame, text, { basisDigest: frame.basisDigest, complete: true, entities: [] }, budget());
  assert.equal(s.status, 'issued');
  const bound = bindRecognitionCalculatorQuery(s.source, basis, budget());
  assert.equal(bound.status, 'proven', JSON.stringify(bound));
  return bound;
}

test('the exact frozen native registrations agree through source proof, sealed Plan, execution and unchanged renderer', async () => {
  assert.ok(Object.isFrozen(recognitionNativeCalculators));
  assert.deepEqual(recognitionNativeCalculators.map(d => d.owner), examples.map(d => d[0]));
  for (const [owner, operation, label, displayOnly, text] of examples) {
    const cap = recognitionNativeCalculator(owner);
    assert.ok(cap && Object.isFrozen(cap) && Object.isFrozen(cap.leaf) &&
      Object.isFrozen(cap.surface) && Object.isFrozen(cap.input) && Object.isFrozen(cap.outputs));
    const variant=owner==='refinance_contract'||owner==='savings_account_contract'?'direct':'registered';
    assert.equal(cap.variant, variant); assert.equal(cap.label, label); assert.equal(cap.displayOnly, displayOnly);
    const bound = issued(text);
    assert.equal(bound.expectedTask.operation, operation);
    assert.equal(bound.node.operation, owner);
    const compiled = await compileRecognitionPlan({ ...bound.frame, basis, nodes: [bound.node], bindings: [] }, {
      current, verifyBinding: reject,
      verifyNode: async (node, descriptor, _frame, allowance) =>
        recognitionNativeCalculatorVariant(descriptor, node.variant) === cap &&
        verifyRecognitionCalculatorCandidate(bound, bound.expectedTask, allowance),
    }, budget());
    assert.ok(compiled.envelope);
    const plan = compiled.envelope;
    const d = recognitionStepDescriptor(plan, plan.plan.steps[0]!);
    assert.equal(recognitionNativeCalculatorForExecution(d), cap);
    assert.equal(recognitionNativeCalculatorVariant(d, variant), cap);
    assert.equal(recognitionNativeCalculatorVariant(d,variant==='direct'?'registered':'direct'),undefined);
    if(owner!=='deposit')assert.equal(recognitionNativeCalculatorVariant(d,'related_deposit_rate_changes'),undefined);
    assert.equal(recognitionNativeCalculatorVariant(d, undefined), undefined);
    const native = recognitionCalculatorExecutionPorts();
    const result = await executeRecognitionPlan(plan, { ...native, current, claimExecution: current,
      verifyResultBinding: reject, validateMaterialized: async (_s, _d, sources) => !sources.length,
      materialize: async () => { throw Error('UNEXPECTED_NATIVE_REFERENCE'); }, classifyError: async () => 'global',
    }, budget());
    assert.equal(result.status, 'ok');
    assert.deepEqual(result.metrics, { invocations: 1, materializations: 0 });
    const output = result.outputs[0]?.outputs[0]; assert.equal(output?.key, recognitionResultKey);
    const f = output?.fact; assert.ok(f?.quality === 'exact');
    assert.equal(f.provenance.owner, owner);
    assert.equal(f.provenance.variant, variant);
    assert.equal(f.referenceEligible, false);
    const nativeResult = f.value as unknown as CalculatorResult;
    const registeredText = calculatorText(nativeResult) + (displayOnly ? ' ' + nativeResult.assumptions.join(' ') : '');
    if (owner === 'goal_budget_gap') {
      const signedShape = structuredClone(nativeResult);
      const text = cap.render(nativeResult);
      assert.match(registeredText, /Недостаёт в месяц для цели/u, 'legacy calculator text remains frozen');
      assert.match(text, /Дефицит бюджета после взноса — 0,00 ₽/u);
      assert.match(text, /доходность не гарантирована/u);
      assert.match(text, /капитализируются ежемесячно до взноса в конце месяца/u);
      assert.match(text, /Новый взнос на цель не входит в исходные расходы/u);
      assert.doesNotMatch(text, /Недостаёт в месяц для цели/u);
      assert.deepEqual(nativeResult, signedShape, 'rendering must not change the calculation wire');
    } else {
      assert.equal(cap.render(nativeResult), (owner==='cashflow_calendar'?'По введённому плану. ':'')+registeredText);
      if(owner==='loan_capacity'||owner==='loan_term'){
        assert.ok('metrics' in nativeResult);const metrics=Object.fromEntries(nativeResult.metrics.map(m=>[m.metricId,m.value]));
        assert.equal(owner==='loan_capacity'?metrics.principal:metrics.months,owner==='loan_capacity'?'1199700':'12');
        assert.equal(metrics.interest,'0');
        const assumption=bound.obligations.find(o=>o.atom.role==='explicit_fixed_monthly_annuity_model');
        assert.ok(assumption);assert.match(text.slice(assumption.start,assumption.end),/аннуитет/u);
      }
      if(owner==='real_return'){
        assert.equal(nativeResult.kind,'real_return');assert.equal(nativeResult.realReturnPercent,'-5.26');
      }else if(owner==='reserve_vacation_split'||owner==='reserve_debt_compare'){
        assert.ok('metrics' in nativeResult);const m=Object.fromEntries(nativeResult.metrics.map(m=>[m.metricId,m.value]));
        if(owner==='reserve_vacation_split')assert.deepEqual([m.reserve,m.vacation,m.vacation_gap,m.monthly_addition],['80000','120000','50000','16667']);
        else assert.deepEqual([m.reserve_balance,m.debt_balance,m.reserve_cash,m.debt_gap],['190000','70000','120000','120000']);
      }
      if(owner==='priority_allocation'||owner==='income_allocation'||owner==='salary_allocation'){
        assert.ok('metrics' in nativeResult);const m=Object.fromEntries(nativeResult.metrics.map(m=>[m.metricId,m.value]));
        if(owner==='priority_allocation')assert.deepEqual([m.allocation_1,m.allocation_2,m.allocation_3,m.remaining,m.deficit],['3000000','1000000','0','0','0']);
        else assert.deepEqual([m.reserve,m.goal,m.leisure,m.remaining,m.deficit],['3000000','1000000',owner==='salary_allocation'?'0':undefined,'0','0']);
      }
      if(owner==='minimum_down_payment'||owner==='secured_loan'||owner==='affordability'||owner==='income_stress'||owner==='rent_increase'){
        assert.ok('metrics' in nativeResult);const m=Object.fromEntries(nativeResult.metrics.map(m=>[m.metricId,m.value]));
        if(owner==='minimum_down_payment')assert.deepEqual([m.down_payment,m.principal,m.payment,m.initial_cash,m.interest],['420000','1080000','100000','425000','0']);
        if(owner==='secured_loan')assert.deepEqual([m.principal,m.payment,m.interest,m.cost,m.total_cost],['1080000','100000','0','125000','1625000']);
        if(owner==='affordability'){assert.deepEqual([m.cashflow,m.ending],['100000','500000']);assert.match(registeredText,/резерв нарушается/u);}
        if(owner==='income_stress')assert.deepEqual([m.monthly_income,m.cashflow,m.ending,m.first_shortage],['80000','-10000','-10000','6']);
        if(owner==='rent_increase')assert.deepEqual([m.monthly_expenses,m.change,m.ending],['220000','-60000','-40000']);
      }
      if(owner==='fee_tariff'||owner==='fee_tariff_bounded'){
        assert.ok('metrics' in nativeResult);const m=Object.fromEntries(nativeResult.metrics.map(m=>[m.metricId,m.value]));
        assert.deepEqual([m.expected,m.actual,m.difference,m.unbounded],owner==='fee_tariff'?
          ['3000','2800','-200',undefined]:['2500','2800','300','3000']);
        assert.match(registeredText,/не (доказывает ошибку банка|проверка действующего договора)/u);
      }
      if(owner==='reserve'||owner==='cash_runway'||owner==='refinance'){
        assert.ok('metrics' in nativeResult);const m=Object.fromEntries(nativeResult.metrics.map(m=>[m.metricId,m.value]));
        if(owner==='reserve')assert.deepEqual([m.target,m.shortfall],['375150','275150']);
        if(owner==='cash_runway'){assert.equal(m.months,'2');assert.equal(nativeResult.metrics.at(-1)!.value,'50100');}
        if(owner==='refinance'){assert.deepEqual([m.payment,m.change,m.net_result,m.cost],['50000','50000','-20000','20000']);
          assert.match(registeredText,/не означает экономию/u);assert.match(registeredText,/не окупаются/u);}
      }
      if(owner==='investment_change'){
        assert.equal(nativeResult.kind,'investment_change');
        assert.ok('metrics' in nativeResult);
        assert.equal(nativeResult.metrics.find(x=>x.metricId==='ending')?.value,'89500');
        assert.equal(nativeResult.metrics.find(x=>x.metricId==='net_result')?.value,'-10500');
        assert.match(registeredText,/не прогноз/u);
        assert.match(registeredText,/Налоги не включены/u);
      }
    }
    assert.throws(() => cap.render({ ...nativeResult, input: { ...nativeResult.input, kind: owner==='real_return'?'fee_tariff':'real_return' } } as CalculatorResult),
      /ANALYZER_RECOGNITION_PRESENTATION_INVALID/);
  }
  for (const unrelated of ['deposit_contract_unknown', 'unregistered_calculator', 'financial_expression', '__proto__'])
    assert.equal(recognitionNativeCalculator(unrelated), undefined, unrelated);
});

test('loan cash costs remain separate and penalty day count requires exact stated annual terms',()=>{
 const opening=(owner:string)=>examples.find(x=>x[0]===owner)![4];
 const loan=opening('loan_budget'),missed=opening('missed_payment_budget');
 assert.equal(issued(loan.replace('дифференцированные','аннуитет')).node.parameters?.['loan.payment'],'annuity');
 const leap=issued(missed.replace('365 дней','366 дней'));
 assert.equal(leap.node.parameters?.['scenario.yearDays'],'366');
 assert.ok(leap.obligations.some(row=>row.atom.role==='scenario.penaltyRate'&&row.atom.unit==='percent_per_year'));
 for(const [text,from,to] of [
   [loan,'; новый кредит не входит в кассовые расходы',''],
   [loan,'кассовые расходы включают все платежи по действующим кредитам; ',''],
   [loan,'доход на руки','доход до налогов'],
   [loan,'4850 рублей в месяц','4850 рублей'],
   [loan,'0% годовых','0%'],
   [missed,'18,25% годовых','18,25%'],
   [missed,'18,25% годовых','18,25% в месяц'],
   [missed,'365 дней','365'],
   [missed,'365 дней','360 дней'],
   [missed,'10 дней','10 месяцев'],
   [missed,'; расходы не включают этот кредитный платеж',''],
   [missed,'пропущенный платеж переносится на следующий месяц сверх обычного; ',''],
 ] as const){
   const bad=text.replace(from,to);assert.notEqual(bad,text);
   const frame={requestId:'loan-budget-invalid',sourceDigest:recognitionDigest(bad),basisDigest:recognitionDigest(basis)};
   const src=issueRecognitionExtractionSource(frame,bad,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());
   assert.equal(src.status,'issued');
   assert.equal(bindRecognitionCalculatorQuery(src.source,basis,budget()).status,'unresolved',bad);
 }
});

test('a stated daily allowance needs both exact dates, one source basis and independent deductions',()=>{
 const opening=examples.find(x=>x[0]==='daily_allowance')![4];
 const {node}=issued(opening.replace('по доступным деньгам','по остаткам бюджета'));
 assert.deepEqual([node.parameters?.['calendar.asOf'],node.parameters?.['calendar.through'],node.parameters?.['scenario.availabilityBasis']],
  ['2028-02-28','2028-03-02','budget']);
 for(const [from,to] of [
   ['28 февраля 2028 года','28 февраля'],['28 февраля 2028 года','сегодня'],['2028-03-02','2027-02-29'],
   ['2028-03-02','2028-03-02T00:00:00Z'],['2028-03-02','2028-03-02 или 2028-03-03'],
   ['источник доступной суммы: по доступным деньгам; ',''],['по доступным деньгам','по доступным деньгам или по бюджету'],
   ['доступная сумма до вычета обязательств и резерва; ',''],['обязательства и резерв не пересекаются; ',''],
   ['1000,03 рубля','1000,03 рубля в месяц'],
 ] as const){
   const bad=opening.replace(from,to);assert.notEqual(bad,opening);
   const frame={requestId:'daily-allowance-invalid',sourceDigest:recognitionDigest(bad),basisDigest:recognitionDigest(basis)};
   const src=issueRecognitionExtractionSource(frame,bad,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());
   assert.equal(src.status,'issued');
   assert.equal(bindRecognitionCalculatorQuery(src.source,basis,budget()).status,'unresolved',bad);
 }
});

test('card scenarios require a single matching statement or complete separate debt terms',()=>{
 const grace=examples.find(x=>x[0]==='card_grace')![4],order=examples.find(x=>x[0]==='card_loan_compare')![4];
 assert.equal(issued(grace.replace('29 февраля 2028 года','2028-02-29')).node.parameters?.['card.graceThrough'],'2028-02-29');
 assert.equal(issued(order.replace('обычные платежи из отдельного бюджета','обычные платежи финансируются отдельно')).node.parameters?.['card.annualRate'],'24');
 for(const [text,from,to] of [
   [grace,'сумма выписки до указанных платежей; ',''],
   [grace,'банк зачел указанные платежи в погашение этой выписки','платежи зачтены в погашение другой выписки'],
   [grace,'29 февраля 2028 года','29 февраля'],[grace,'2028-02-28','сегодня'],
   [grace,'сумма выписки кредитки: 5000,01 рубля','найди сумму по моей выписке'],
   [order,'24% годовых','24% в месяц'],[order,'100 рублей в месяц; остаток долга','100 рублей; остаток долга'],
   [order,'обычные платежи из отдельного бюджета; ',''],
   [order,'без новых покупок и льготного периода','без новых покупок'],
   [order,'без комиссий по обоим долгам; ',''],
 ] as const){
   const bad=text.replace(from,to);assert.notEqual(bad,text);
   const frame={requestId:'card-scenario-invalid',sourceDigest:recognitionDigest(bad),basisDigest:recognitionDigest(basis)};
   const src=issueRecognitionExtractionSource(frame,bad,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());
   assert.equal(src.status,'issued');
   assert.equal(bindRecognitionCalculatorQuery(src.source,basis,budget()).status,'unresolved',bad);
 }
});

test('same-family variants and wrong adapter, owner, operation or scope cannot borrow native execution authority', async () => {
  const cap = recognitionNativeCalculator('deposit')!;
  const bound = issued(examples[1][4]);
  const wrongVariant = { ...bound.node, variant: 'related_deposit_rate_changes' };
  const compiled = await compileRecognitionPlan({ ...bound.frame, basis, nodes: [wrongVariant], bindings: [] }, {
    current, verifyNode: current, verifyBinding: reject, // simulate a permissive graph test harness
  }, budget());
  assert.ok(compiled.envelope);
  const plan = compiled.envelope, step = plan.plan.steps[0]!;
  const d = recognitionStepDescriptor(plan, step);
  assert.equal(recognitionNativeCalculatorForExecution(d), cap);
  for (const wrong of [
    { ...d, owner: 'deposit_net' }, { ...d, key: 'exec:compute:deposit:deposit_net' }, { ...d, adapter: 'ledger' },
    { ...d, internal: true }, { ...d, signature: { ...d.signature, operation: 'deposit_projection' } },
  ]) assert.equal(recognitionNativeCalculatorForExecution(wrong), undefined);
  const rejected = await recognitionCalculatorExecutionPorts().invoke(step, d, [], plan, budget());
  assert.equal(rejected.status, 'unavailable');
  assert.deepEqual(rejected.outputs[recognitionResultKey], { quality: 'unavailable', reason: 'calculator_variant_not_supported' });
});

test('inverse loan roles require an explicit annuity, isolated terms and the correct annual/monthly units',async()=>{
 const cap=examples.find(x=>x[0]==='loan_capacity')![4],term=examples.find(x=>x[0]==='loan_term')![4];
 const query=(text:string)=>{
  const frame={requestId:'inverse-variants',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
  const x=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());assert.equal(x.status,'issued');
  return bindRecognitionCalculatorQuery(x.source,basis,budget());
 };
 for(const v of [cap.replace('; тип платежей: аннуитет',''),cap.replace('аннуитет','дифференцированные'),
   cap.replace('аннуитет','равные регулярные платежи'),cap+'; аннуитет',cap.replace('0% годовых','12% в месяц'),
   cap.replace('0% годовых','12%'),cap.replace('999,75 рублей в месяц','999,75 рублей'),cap.replace('999,75 рублей','0 рублей'),
   cap+'; еще вычти страховку',term.replace('11997 рублей','11997 долларов'),term.replace('11997 рублей','0 рублей'),
   term+'; выдай мне кредит',term.replace('999,75 рублей в месяц','999,75 рублей в год')]){
   assert.notEqual(query(v).status,'proven',v);
 }
 for(const [text,reason] of [[term.replace('999,75 рублей','0,01 рублей').replace('0% годовых','12% годовых'),'CALCULATOR_PAYMENT_BELOW_INTEREST'],
    [term.replace('999,75 рублей','0,01 рублей'),'CALCULATOR_TERM_EXCEEDS_600_MONTHS'],
    [cap.replace('999,75 рублей','10000000000000 рублей'),'CALCULATOR_CAPACITY_OUTSIDE_DOMAIN']] as const){
  const bound=issued(text),ports=recognitionCalculatorExecutionPorts(),proof={current,verifyBinding:reject,verifyNode:current};
  const {envelope}=await compileRecognitionPlan({...bound.frame,basis,nodes:[bound.node],bindings:[]},proof,budget());assert.ok(envelope);
  const run=await executeRecognitionPlan(envelope,{...ports,current,claimExecution:current,verifyResultBinding:reject,
    validateMaterialized:current,materialize:async()=>{throw Error('UNEXPECTED');},classifyError:async()=>'global'},budget());
  assert.equal(run.status,'unavailable');const fact=run.outputs[0]!.outputs[0]!.fact;assert.equal(fact.quality,'unavailable');assert.equal(fact.reason,reason);
 }
});

test('registry source roles do not mistake a reserve estimate for net income or a payment reduction for an economic saving',()=>{
 function bind(text:string){const frame={requestId:'named-finance',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
  const x=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());assert.equal(x.status,'issued');
  return bindRecognitionCalculatorQuery(x.source,basis,budget());}
 const reserve=examples.find(x=>x[0]==='reserve')![4],runway=examples.find(x=>x[0]==='cash_runway')![4],refi=examples.find(x=>x[0]==='refinance')![4];
 for(const x of [runway.replace('без доходов; ',''),runway.replace('без доходов','есть подработка'),runway.replace('1000 рублей в месяц','1000 рублей'),
    runway.replace('2501 рубль','2501 доллар'),runway+'; а еще купи акции',reserve.replace('3 месяца','3 недели'),
    reserve.replace('траты в месяц','зарплата'),reserve.replace('1250,50 рублей в месяц','1250,50 рублей в год'),
    refi.replace('оба кредита аннуитетные; ',''),refi.replace('оба кредита аннуитетные','новый кредит аннуитетный'),
    refi.replace('оба кредита аннуитетные','оба кредита дифференцированные'),refi.replace('новая ставка: 0% годовых','новая ставка: 6%'),
    refi.replace('; разовые расходы: 200 рублей',''),refi.replace('новый срок: 24 месяца','новый срок: 24 дня')])
     assert.notEqual(bind(x).status,'proven',x);
 const zero=bind(runway.replace('1000 рублей в месяц','0 рублей в месяц'));assert.equal(zero.status,'proven');
 assert.equal(zero.node.parameters?.['budget.monthlyExpenses'],'0');
 assert.equal(bind(runway.replace('на сколько хватит денег: без доходов','накопления без дохода:').replace('без дохода:;','без дохода:')).status,'proven');
});

test('manual fee bounds distinguish zero, stated open, absent and unknown; an actual difference is never invented',async()=>{
 const bounded=examples.find(x=>x[0]==='fee_tariff_bounded')![4],plain=examples.find(x=>x[0]==='fee_tariff')![4];
 function bind(text:string){const frame={requestId:'fee-scenarios',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
  const x=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());assert.equal(x.status,'issued');
  return bindRecognitionCalculatorQuery(x.source,basis,budget());}
 for(const text of [bounded.replace('потолок комиссии: 25 рублей; ',''),bounded.replace('25 рублей','не знаю'),
    bounded.replace('25 рублей','1 рубль'),bounded.replace('25 рублей','нет комиссии'),bounded.replace('25 рублей','25 долларов'),
    bounded.replace('процент: 2%','процент: 2% годовых'),bounded.replace('процент: 2%','процент: 2% в месяц'),
    bounded+'; докажи ошибку банка',bounded.replace('для одной операции по указанному тарифу','официальный тариф банка'),
    plain.replace(' без минимума и максимума',''),plain.replace('; фактическая комиссия: 28 рублей',''),
    plain.replace('фактическая комиссия: 28 рублей','найди фактические списания'),plain+'; минимальная комиссия: 2 рубля'])
    assert.notEqual(bind(text).status,'proven',text);
 const noActual=bounded.replace('; списанная комиссия: 28 рублей',''),beforeLimit=noActual.replace('потолок комиссии: 25 рублей','потолок комиссии: без верхнего предела');
 for(const [text,expected,raw,cap] of [[beforeLimit,'3000','3000','none'],[beforeLimit.replace('2 рубля; потолок','45 рублей; потолок'),'4500','3000','none'],
    [noActual.replace('2 рубля; потолок комиссии: 25 рублей','0 рублей; потолок комиссии: 0 рублей'),'0','3000','0'],
    [beforeLimit.replace('999,99 рублей','0,25 рубля').replace('2 рубля; потолок','0 рублей; потолок'),'1001','1001','none']] as const){
  const b=issued(text);assert.equal(b.node.parameters?.['scenario.maximumFee'],cap);
  const proof={current,verifyBinding:reject,verifyNode:current};
  const {envelope}=await compileRecognitionPlan({...b.frame,basis,nodes:[b.node],bindings:[]},proof,budget());assert.ok(envelope);
  const out=await executeRecognitionPlan(envelope,{...recognitionCalculatorExecutionPorts(),current,claimExecution:current,
     verifyResultBinding:reject,validateMaterialized:current,materialize:async()=>{throw Error('UNEXPECTED');},
     classifyError:async()=>'global'},budget());assert.equal(out.status,'ok');const fact=out.outputs[0]!.outputs[0]!.fact;
  assert.ok(fact.quality==='exact'&&!fact.referenceEligible);const native=fact.value as unknown as CalculatorResult;
  assert.ok('metrics' in native);assert.deepEqual(Object.fromEntries(native.metrics.map(x=>[x.metricId,x.value])),{expected,unbounded:raw});
 }
});

const starterRows:{role:string;name:string;id:string;parentId:string|null}[]=Object.entries(starterCategories).flatMap(([role,groups])=>groups.flatMap((group,i)=>group.map((name,j)=>({
     role,name,id:role+':'+i+':'+j,parentId:j?role+':'+i+':0':null}))));
const checkStock=(text:string,account:string|null=null,base=starterRows)=>{
  const categories=base,accounts=account?[{id:'other-account',name:account}]:[];
  const x=issueRecognitionCatalogSource({requestId:'stock-fee',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)},text,
   {catalog:{accounts,categories,counterparties:[]},exactNames:{categories:new Set(categories.map(x=>x.id)),
     accounts:new Set(accounts.map(x=>x.id)),counterparties:new Set<string>()}},budget());
  assert.equal(x.status,'issued');const entities=x.source.evidence.lexical.filter(l=>l.kind==='entity')
    .map(l=>({key:l.key,value:text.slice(l.start,l.end),id:l.entityRef}));
  return {entities,b:bindRecognitionCalculatorQuery(x.source,basis,budget())};
 };
test('a proved debt premise is not a permission to use a private interest account or category',()=>{
 const {entities,b}=checkStock(debtComparison);assert.equal(b.status,'proven',JSON.stringify(entities));
 assert.ok(entities.some(x=>x.value==='проценты'));
 assert.ok(entities.every(e=>!JSON.stringify(b.node).includes(e.id!)));
 assert.notEqual(checkStock(debtComparison,'Проценты').b.status,'proven');
 assert.notEqual(checkStock(debtComparison+'; категория Проценты').b.status,'proven');
});
test('typed penalty interest labels may contain the stock expense name but grant no catalog access',()=>{
 const text=examples.find(x=>x[0]==='missed_payment_budget')![4];
 for(const source of [text,text.replace('дополнительные проценты','проценты за просрочку')]){
  const {entities,b}=checkStock(source);assert.ok(entities.some(x=>x.value==='проценты'));
  assert.equal(b.status,'proven');assert.equal(b.node.parameters?.['scenario.additionalInterest'],'1525');
  assert.ok(!JSON.stringify(b.node).includes(entities.find(x=>x.value==='проценты')!.id!));
  assert.notEqual(checkStock(source,'Проценты').b.status,'proven');
 }
 assert.notEqual(checkStock(text.replace('дополнительные проценты','проценты')).b.status,'proven');
});
test('fee terms do not lose their financial role to the starter expense category and never claim its rows',()=>{
 const rows=starterRows,check=checkStock,feeId=rows.find(x=>x.name==='Комиссии'&&x.role==='expense')!.id;
 for(const [owner,, , ,text] of examples.filter(x=>x[0]==='fee_tariff'||x[0]==='fee_tariff_bounded')){
   const {entities,b}=check(text);assert.ok(entities.some(x=>x.id===feeId));
   assert.equal(b.status,'proven',JSON.stringify({owner,entities,b}));assert.equal(b.node.operation,owner);
   assert.ok(!JSON.stringify(b.node).includes(feeId));
   assert.notEqual(check(text,'Комиссии').b.status,'proven','a same-name account is not a hypothetical fee label');
   assert.notEqual(check(text+'; по категории Комиссии').b.status,'proven');
   for(const name of ['исходная сумма','рублей',text.slice(0,text.indexOf(':'))]){
    assert.notEqual(check(text,null,[...rows,{name,id:'new-category',role:'expense',parentId:null}]).b.status,'proven',name);
   }
   assert.notEqual(check(text,null,[...rows,{id:'duplicate-fees',role:'expense',parentId:null,name:'Комиссии'}]).b.status,'proven');
   assert.notEqual(check(text,null,rows.map(r=>r.id===feeId?{...r,role:'income'}:r)).b.status,'proven');
 }
});

test('secured and household scenarios require source roles for insurance, cash income, rent overlap and horizon',async()=>{
 const subset=examples.filter(x=>['minimum_down_payment','secured_loan','affordability','income_stress','rent_increase'].includes(x[0]));
 for(const [owner,,,,text] of subset){
  const {entities,b}=checkStock(text);assert.equal(b.status,'proven',JSON.stringify({owner,entities,b}));assert.equal(b.node.operation,owner);
  for(const x of entities)assert.ok(x.id&&!JSON.stringify(b.node).includes(x.id));
  const rejected=[text+'; проверь реальный счет'];
  if(owner==='minimum_down_payment'||owner==='secured_loan')rejected.push(text.replace('аннуитет; ',''),
    text.replace('0% годовых','0%'),text.replace('100 рублей в месяц','100 рублей в год'),text.replace(/; разовые (?:издержки|комиссии): 50 рублей/u,''));
  else rejected.push(text.replace(' на руки','').replace(' нетто',''),text.replace('на руки','до налогов').replace('нетто','до налогов'),
      text.replace(/(\d+) рублей в месяц/u,'$1 рублей в год'));
  if(owner==='rent_increase')rejected.push(text.replace('исходные расходы уже включают прежнюю аренду; ',''),text.replace('уже включают','не включают'));
  for(const invalid of rejected)assert.notEqual(checkStock(invalid).b.status,'proven',invalid);
 }
 const byOwner=(o:string)=>subset.find(x=>x[0]===o)![4];
 for(const [text,reason] of [[byOwner('income_stress').replace('20%','101%'),'CALCULATOR_INCOME_DROP_OUT_OF_RANGE'],
  [byOwner('secured_loan').replace('4200 рублей','15000 рублей'),'CALCULATOR_DOWN_PAYMENT_MUST_BE_BELOW_PRICE'],
  [byOwner('rent_increase').replace('500 рублей в месяц','1800 рублей в месяц'),'CALCULATOR_RENT_INCREASE_INPUT']] as const){
  const b=issued(text),{envelope}=await compileRecognitionPlan({...b.frame,basis,nodes:[b.node],bindings:[]},{current,verifyBinding:reject,verifyNode:current},budget());assert.ok(envelope);
  const out=await executeRecognitionPlan(envelope,{...recognitionCalculatorExecutionPorts(),current,claimExecution:current,
     verifyResultBinding:reject,validateMaterialized:current,materialize:async()=>{throw Error('UNEXPECTED');},
     classifyError:async()=>'global'},budget());assert.equal(out.status,'unavailable');
  const f=out.outputs[0]!.outputs[0]!.fact;assert.equal(f.quality,'unavailable');assert.equal(f.reason,reason);
 }
});

test('one conservation rule for fixed and arbitrary priorities; order matters and no unknown/monthly/category substitution',async()=>{
 for(const income of [0n,1n,123n,1000000000000000n])for(const essential of [0n,2n,101n,1000000000000000n])
 for(const targets of [[],[0n],[1n,2n,120n],[800000000000000n,0n,999999999999999n]]){
  const before=[...targets],r=allocateStatedCash(income,essential,targets),net=income-essential;
  assert.equal(r.available,net>0n?net:0n);assert.equal(r.deficit,net<0n?-net:0n);
  let desiredBefore=0n;
  for(const [i,t] of targets.entries()){
   const free=net-desiredBefore;assert.equal(r.assignments[i],free<=0n?0n:free>=t?t:free);desiredBefore+=t;
  }
  assert.equal(r.remaining+r.assignments.reduce((n,x)=>n+x,0n),r.available);assert.deepEqual(targets,before);
 }
 assert.throws(()=>allocateStatedCash(1n,0n,[-1n]),/CALCULATOR_INPUT_INVALID/);
 assert.throws(()=>allocateStatedCash(1n,0n,Array<bigint>(21).fill(1n)),/CALCULATOR_INPUT_INVALID/);
 const authored=examples.filter(x=>['income_allocation','salary_allocation','priority_allocation'].includes(x[0]));
 for(const [owner,,,,text] of authored){
  const yes=checkStock(text);assert.equal(yes.b.status,'proven',owner);assert.deepEqual(yes.b.node.requestedOutputs,[recognitionResultKey]);
  for(const e of yes.entities)assert.ok(e.id&&!JSON.stringify(yes.b.node).includes(e.id));
  const negatives=[text.replace('зарплата нетто','начисленная зарплата').replace('чистый доход','доход до налога').replace('доход на руки','зарплата'),
    text.replace('100000 рублей в месяц','100000 рублей'),text.replace('60000 рублей в месяц','60000 рублей в год'),
    text+'; переведи деньги на цели',text+'; из категории «Ремонт»'];
  if(owner==='priority_allocation')negatives.push(text.replace('«Резерв»','«ремонт»'),text.replace('«Ремонт» = 20000 рублей','«Ремонт» = сколько осталось'),
    text.replace('20000 рублей |','20000 долларов |'),text.replace(' | «Резерв»',' + «Резерв»'),text.replace('«Ремонт»','по счету «Ремонт»'));
  else negatives.push(text.replace('взнос в резерв','накоплено в резерве'),text.replace('обязательные расходы, резерв, цель','обязательные расходы, цель, резерв'));
  for(const invalid of negatives)assert.notEqual(checkStock(invalid).b.status,'proven',invalid);
 }
 const priority=authored.find(x=>x[0]==='priority_allocation')![4];
 const recomputed=issued(priority.replace('«Отдых» = 30000 рублей | «Ремонт» = 20000 рублей','«Ремонт» = 20000 рублей | «Свет для съёмки» = 30000 рублей'));
 const {envelope}=await compileRecognitionPlan({...recomputed.frame,basis,nodes:[recomputed.node],bindings:[]},{current,verifyBinding:reject,verifyNode:current},budget());assert.ok(envelope);
 const out=await executeRecognitionPlan(envelope,{...recognitionCalculatorExecutionPorts(),current,claimExecution:current,
     verifyResultBinding:reject,validateMaterialized:current,materialize:async()=>{throw Error('UNEXPECTED');},classifyError:async()=>'global'},budget());
 assert.equal(out.status,'ok');const f=out.outputs[0]!.outputs[0]!.fact;assert.equal(f.quality,'exact');assert.equal(f.referenceEligible,false);
 const native=f.value as unknown as CalculatorResult;assert.ok('metrics' in native);const m=native.metrics;
 assert.deepEqual(m.filter(x=>x.metricId?.startsWith('allocation_')).map(x=>[x.label,x.value]),[
  ['Ремонт — выделено','2000000'],['Свет для съёмки — выделено','2000000'],['Резерв — выделено','0']]);
});

test('whole named comparison must own all cash, timeline and period roles; a loan term and a gross yield are not substitutes',()=>{
 const text=(owner:string)=>examples.find(x=>x[0]===owner)![4];
 const split=text('reserve_vacation_split'),debt=text('reserve_debt_compare'),real=text('real_return');
 for(const valid of [split,debt,real,real.replace('-10%','0%'),real.replace('-5%','4%'),split.replace('400 рублей','1400 рублей')])
  { const {entities,b}=checkStock(valid);assert.equal(b.status,'proven',JSON.stringify({valid,entities,b}));
    for(const entity of entities)assert.ok(entity.id&&!JSON.stringify(b.node).includes(entity.id)); }
 for(const invalid of [
  split.replace('свободная сумма сверх уже отложенного; ',''),split.replace('приоритет резерва до целевой суммы перед отпуском','сначала отпуск'),
  split.replace('без процентов на накопления','с начислением процентов'),split+'; переведи деньги',
  debt.replace('горизонт сравнения','срок кредита'),debt.replace('обычные платежи из отдельного бюджета; ',''),
  debt.replace('освободившийся платеж не перераспределять','высвободившийся платеж на вклад'),debt.replace('0% годовых','2% в месяц'),
  debt.replace('100 рублей в месяц','100 рублей'),debt.replace('до первого начисления','после начисления'),
  real.replace('оба процента за один и тот же период; ',''),real.replace('доходность после комиссий и налогов; ',''),
  real.replace('после комиссий и налогов','до налога'),real.replace('-5%','-100%'),real.replace('-5%','-101%'),real.replace('-10%','10% годовых'),
  real.replace('-10%','10–20%'),real+'; покажи реальные данные',real.replace('инфляция:','инфляция по счёту:')])
  assert.notEqual(checkStock(invalid).b.status,'proven',invalid);
});

test('distinct related input and native dispatch, without granting the old registered variant the new shape',async()=>{
 for(const [text,variant,extra] of [[scheduledDeposit,'related_deposit_rate_changes','rateChanges'],[annualTrajectory,'related_investment_trajectory','trajectory']] as const){
  const bound=issued(text),{node}=bound;
  assert.equal(node.variant,variant);
  const compiled=await compileRecognitionPlan({...bound.frame,basis,nodes:[node],bindings:[]},{current,verifyBinding:reject,verifyNode:async(n,d)=>(!!recognitionNativeCalculatorVariant(d,n.variant)&&verifyRecognitionCalculatorCandidate(bound,bound.expectedTask,budget()))},budget());
  assert.ok(compiled.envelope);const plan=compiled.envelope,d=recognitionStepDescriptor(plan,plan.plan.steps[0]!),candidate=recognitionNativeCalculatorVariant(d,variant);
  assert.ok(candidate&&candidate!==recognitionNativeCalculator(d.owner)&&candidate.displayOnly);
  const native=recognitionCalculatorExecutionPorts();
  const result=await executeRecognitionPlan(plan,{...native,current,claimExecution:current,verifyResultBinding:reject,validateMaterialized:async(_s,_d,sources)=>!sources.length,
   materialize:async()=>{throw Error('UNEXPECTED_NATIVE_REFERENCE');},classifyError:async()=>'global'},budget());
  assert.equal(result.status,'ok');const f=result.outputs[0]?.outputs[0]?.fact;assert.equal(f?.quality,'exact');assert.equal(f.provenance.variant,variant);assert.equal(f.referenceEligible,false);
  const value=f.value as unknown as CalculatorResult;assert.ok(Object.hasOwn(value.input,extra));assert.ok(candidate.render(value).length>20);assert.throws(()=>recognitionNativeCalculator(d.owner)!.render(value),/PRESENTATION_INVALID/u);
 }
});
