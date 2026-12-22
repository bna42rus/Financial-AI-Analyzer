import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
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

test('fee terms do not lose their financial role to the starter expense category and never claim its rows',()=>{
 const rows:{role:string;name:string;id:string;parentId:string|null}[]=Object.entries(starterCategories).flatMap(([role,groups])=>groups.flatMap((group,i)=>group.map((name,j)=>({
     role,name,id:role+':'+i+':'+j,parentId:j?role+':'+i+':0':null}))));
 const feeId=rows.find(x=>x.name==='Комиссии'&&x.role==='expense')!.id;
 const check=(text:string,account:string|null=null,base=rows)=>{
  const categories=base,accounts=account?[{id:'other-account',name:account}]:[];
  const x=issueRecognitionCatalogSource({requestId:'stock-fee',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)},text,
   {catalog:{accounts,categories,counterparties:[]},exactNames:{categories:new Set(categories.map(x=>x.id)),
     accounts:new Set(accounts.map(x=>x.id)),counterparties:new Set<string>()}},budget());
  assert.equal(x.status,'issued');const entities=x.source.evidence.lexical.filter(l=>l.kind==='entity')
    .map(l=>({key:l.key,value:text.slice(l.start,l.end),id:l.entityRef}));
  return {entities,b:bindRecognitionCalculatorQuery(x.source,basis,budget())};
 };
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
