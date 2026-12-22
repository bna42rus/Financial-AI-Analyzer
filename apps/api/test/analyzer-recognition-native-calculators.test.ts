import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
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
    assert.equal(cap.variant, 'registered'); assert.equal(cap.label, label); assert.equal(cap.displayOnly, displayOnly);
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
    assert.equal(recognitionNativeCalculatorVariant(d, 'registered'), cap);
    assert.equal(recognitionNativeCalculatorVariant(d, 'related_deposit_rate_changes'), undefined);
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
    assert.equal(f.provenance.variant, 'registered');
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
      assert.equal(cap.render(nativeResult), registeredText);
      if(owner==='loan_capacity'||owner==='loan_term'){
        assert.ok('metrics' in nativeResult);const metrics=Object.fromEntries(nativeResult.metrics.map(m=>[m.metricId,m.value]));
        assert.equal(owner==='loan_capacity'?metrics.principal:metrics.months,owner==='loan_capacity'?'1199700':'12');
        assert.equal(metrics.interest,'0');
        const assumption=bound.obligations.find(o=>o.atom.role==='explicit_fixed_monthly_annuity_model');
        assert.ok(assumption);assert.match(text.slice(assumption.start,assumption.end),/аннуитет/u);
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
    assert.throws(() => cap.render({ ...nativeResult, input: { ...nativeResult.input, kind: 'real_return' } } as CalculatorResult),
      /ANALYZER_RECOGNITION_PRESENTATION_INVALID/);
  }
  for (const unrelated of ['deposit_net', 'secured_loan', 'bonus_goal', 'financial_expression', '__proto__'])
    assert.equal(recognitionNativeCalculator(unrelated), undefined, unrelated);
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
 const cap=examples.at(-2)![4],term=examples.at(-1)![4];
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
