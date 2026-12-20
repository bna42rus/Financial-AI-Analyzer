import { strict as assert } from 'node:assert';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorOrClarification, bindRecognitionCalculatorQuery, bindRecognitionCalculatorWithSavingsHorizon,
  isIssuedRecognitionDepositFrequencyGuide, recognitionDepositFrequencyGuideText, verifyRecognitionCalculatorCandidate } from '../src/analyzer-recognition-calculator-binding.ts';
import { invokeRecognitionCalculator } from '../src/analyzer-recognition-calculators.ts';
import { readFileSync } from 'node:fs';
import { proposeRecognitionFiniteRubleAmountAt, proposeRecognitionScalarAt } from '../src/analyzer-recognition-literal.ts';
import { abbreviatedMoneyScalePolicy, depositMonthlyCadenceFromRolePolicy } from '../src/analyzer-recognition-literal-normalization.ts';
import { projectRecognition } from '../src/analyzer-recognition-catalogue.ts';
import { partitionRecognitionReply } from '../src/analyzer-recognition-cases.ts';
import { compareRecognitionCoverage } from '../src/analyzer-recognition-coverage.ts';
import { preparePublishedRecognitionQuestion } from '../src/analyzer-recognition-source-admission.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
const b=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
function source(text:string,entities:{name:string;id:string;role:string}[]=[], issuedBasis:JsonObject=basis){
  const frame={requestId:'test-request',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(issuedBasis)};
  const x=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},b());
  assert.equal(x.status,'issued');return x.source;
}
const loan='Рассчитай кредит: сумма кредита: 12000 рублей; ставка кредита: 0 процентов годовых; срок кредита: 12 месяцев; тип платежей: аннуитет';
const deposit='Рассчитай вклад: сумма вклада: 10000 рублей; ставка вклада: 12 процентов годовых; срок вклада: 12 месяцев; капитализация: без капитализации';
const percent='Рассчитай процент от суммы: исходная сумма: 12000 рублей; процент: 10 процентов';
const val=(s:string)=>bindRecognitionCalculatorQuery(source(s),basis,b());
test('whole-source registered calculators verify typed roles without invented defaults and use public Semantic signature',()=>{
  for(const [text,op,args] of [[loan,'loan',{'loan.principal':'1200000','loan.annualRate':'0','loan.months':'12','loan.payment':'annuity'}],
    [deposit,'deposit',{'deposit.principal':'1000000','deposit.annualRate':'12','deposit.months':'12','deposit.capitalization':false}],
    [percent,'percentage',{'scenario.base':'1200000','scenario.percent':'10'}]] as const){
    const p=val(text);assert.equal(p.status,'proven',JSON.stringify(p));
    assert.deepEqual(p.node.parameters,args);assert.deepEqual(p.expectedTask.parameters,args);assert.equal(p.node.operation,op);
    assert.equal(p.node.variant,'registered');assert.equal(p.expectedTask.operation,op==='deposit'?'deposit_projection':op);
    assert.equal(p.node.requestedOutputs,undefined);assert.ok(Object.isFrozen(p.node.parameters));
    assert.ok(p.obligations.every(o=>o.start<o.end&&text.slice(o.start,o.end)));
    assert.equal(verifyRecognitionCalculatorCandidate(p,p.expectedTask,b()),true);
  }
});
test('lexical variants, parameter order, explicit enums, word scales, comma decimals and proportional roles are compositional',()=>{
  for(const text of ['Вычисли доля от суммы: процент: десять процентов; база расчета: две тысячи 500 рублей',
    'Подсчитай десять процентов от две тысячи 500 рублей?', 'Посчитай 10% от 2500 ₽.',
    'Посчитай доля от суммы: база расчета 2500 руб.; доля 10%']){
    const p=val(text);assert.equal(p.status,'proven',text+' '+JSON.stringify(p));assert.deepEqual(p.node.parameters,{'scenario.percent':'10','scenario.base':'250000'});
  }
  const x=val('Подсчитай депозит: срок: 3 месяца; капитализация: ежемесячная капитализация; ставка: 12,5 процентов годовых; первоначальная сумма: 1000 рублей; ежемесячное пополнение: 100 рублей в месяц');
  assert.equal(x.status,'proven',JSON.stringify(x));assert.equal(x.node.parameters!['deposit.annualRate'],'12.5');
  assert.equal(x.node.parameters!['deposit.capitalization'],true);assert.equal(x.node.parameters!['deposit.monthlyAddition'],'10000');
  const z=val(loan.replace('аннуитет','дифференцированные платежи'));assert.equal(z.status,'proven');assert.equal(z.node.parameters!['loan.payment'],'differentiated');
});
test('R22/R23 calculator money roles prove one formal v4 scale and an explicit RUB unit exactly',()=>{
  for(const [text,role,amount,currency] of [
    ['Посчитай 10% от 2,35 тыс. рублей','scenario.base','235000','RUB'],
    ['Подсчитай десять процентов от два с половиной МЛН ₽','scenario.base','250000000','RUB'],
    ['Рассчитай процент от суммы: база расчета: 0,00101 тыс рублей; доля: 10 процентов','scenario.base','101','RUB'],
    ['Депозит 1,25 млн руб. на 2 месяца под 5% годовых без капитализации','deposit.principal','125000000','RUB'],
    ['Вклад 1 млрд рублей на 2 месяца под 5% годовых без капитализации','deposit.principal','100000000000','RUB'],
    ['Подсчитай депозит: срок: 3 месяца; капитализация: ежемесячная капитализация; ставка: 12,5 процентов годовых; первоначальная сумма: 1000 рублей; ежемесячное пополнение: 1,5 тыс. рублей в месяц','deposit.monthlyAddition','150000','money_per_month'],
  ] as const){
    const p=val(text);assert.equal(p.status,'proven',text);
    assert.equal(p.node.parameters![role],amount);
    const claims=p.obligations.filter(row=>row.atom.path[1]===role);
    assert.equal(claims.length,2);
    assert.ok(claims.every(row=>row.atom.unit===currency&&row.atom.normalization===abbreviatedMoneyScalePolicy));
    assert.ok(claims.some(row=>row.id.endsWith(':value')&&/(?:тыс|млн|млрд)/iu.test(text.slice(row.start,row.end))));
    assert.equal(verifyRecognitionCalculatorCandidate(p,p.expectedTask,b()),true);
    assert.equal(verifyRecognitionCalculatorCandidate(p,{...p.expectedTask,parameters:{...p.node.parameters,[role]:'104'}},b()),false);
  }
  const exact=val('Посчитай 10% от 0,00001 тыс. ₽');
  assert.equal(exact.status,'proven');assert.equal(exact.node.parameters!['scenario.base'],'1');
  const unscaled=val('Посчитай 10% от 2,35 тысячи рублей');
  assert.equal(unscaled.status,'proven');assert.equal(unscaled.node.parameters!['scenario.base'],'235000');
  assert.ok(unscaled.obligations.every(row=>!row.atom.normalization)); // old R22 provenance unchanged.
});
test('R22/R23 scale requires a complete exact and unshadowed source, never a partial C06 draft',()=>{
  const texts=[
    'Посчитай 10% от 2 тысячи тыс. рублей','Посчитай 10% от 2 тыс. млн. рублей','Посчитай 10% от 2 тыс. 50 рублей',
    'Посчитай 10% от 2,35 тыс.','Посчитай 10% от 2,35 тыс. долларов','Посчитай 10% от «2,35 тыс. рублей»',
    'Посчитай 10% от 2,35 тыс. рублей в месяц','Посчитай 10% от 2,35 тыс. рублей в год',
    'Посчитай 10% от 0,000001 тыс. ₽','Посчитай 10% от 1000000000 млрд. ₽',
    'Посчитай 10% от 1e6 тыс. ₽','Посчитай 10% от 2² тыс. ₽','Посчитай 10% от 12 34 тыс. ₽',
    'Посчитай 10% от 2.35 тыс. ₽','Посчитай 10% от 12–15 тыс. ₽','Посчитай 2 тыс. % от 2000 рублей',
    'Депозит 1,25 млн рублей в месяц на 2 месяца под 5% годовых без капитализации',
    'Депозит 1,25 млн рублей на 2 тыс. месяца под 5% годовых без капитализации',
  ];
  for(const text of texts)assert.equal(val(text).status,'unresolved',text);
  const named=source('Посчитай 10% от 2,35 тыс. рублей',[{id:'one',name:'2,35 тыс. рублей',role:'account'}]);
  assert.equal(bindRecognitionCalculatorQuery(named,basis,b()).status,'unresolved');
  const missing='Рассчитай вклад: сумма вклада: 1,25 млн рублей; срок вклада: 12 месяцев; капитализация: без капитализации';
  assert.equal(bindRecognitionCalculatorOrClarification(source(missing),basis,b()).status,'unresolved');
  const text='2,35 тыс. руб.',issued=source(text);
  const dst={frame:issued.frame,mode:'hypothesis',executionKey:'exec:compute:financial_concept:percentage',variant:'registered',
    path:['scenario.base'],allowAbbreviatedMoneyScale:true} as const;
  // A requested shorter RHS never acquires the currency or drops a proved longer alias.
  const exact=proposeRecognitionScalarAt(issued,dst,b(),{start:0,end:text.length});
  assert.equal(exact.status,'scalar_proposal');
  assert.equal(exact.normalizedValue,'235000');assert.equal(exact.consumedScale,true);
  assert.deepEqual(exact.spans,{value:{start:0,end:4},scale:{start:5,end:9},unit:{start:10,end:14}});
  assert.equal(proposeRecognitionScalarAt(issued,dst,b(),{start:2,end:text.length}).status,'unresolved');
  assert.equal(proposeRecognitionScalarAt(structuredClone(issued),dst,b(),{start:0,end:text.length}).status,'unresolved');
  for(const end of [0,5,8,text.length-1])assert.equal(proposeRecognitionScalarAt(issued,dst,b(),{start:0,end}).status,'unresolved');
  const actual=source('2,35 тыс. рублей в месяц'),rubEnd='2,35 тыс. рублей'.length;
  assert.equal(proposeRecognitionScalarAt(actual,{...dst,frame:actual.frame},b(),{start:0,end:rubEnd}).status,'unresolved');
});
test('finite RUB source cells cannot crop explicit cadence, borrow another slot or scale twice',()=>{
  const read=(text:string,end=text.length)=>proposeRecognitionFiniteRubleAmountAt(source(text),
    {executionKey:'exec:compute:deposit:deposit',path:['deposit.principal']},b(),{start:0,end});
  for(const [text,minor] of [['2,35 тыс. рублей','235000'],['две тысячи рублей','200000'],
    ['два с половиной тыс. рублей','250000'],['0,00001 тыс. ₽','1'],['0,00101 млн руб.','101000']])
    assert.equal(read(text!)?.normalizedValue,minor,text);
  for(const text of ['2500 рублей в месяц','2,5 тыс. рублей в месяц','2,5 тыс. рублей в год','2500 рублей в день']){
    assert.equal(read(text),null,text);
    assert.equal(read(text,text.indexOf(' в ')),null,'no short RUB prefix of '+text);
  }
  for(const text of ['2 тысячи тыс. рублей','2 тыс. млн. рублей','2,5 тыс. долларов','2,5 тыс.',
    '0,000001 тыс. ₽','2,35 тыс. руб. в неделю','около 2,35 тыс. ₽','2,35 тыс. ₽ из результата'])
    assert.equal(read(text),null,text);
  const text='2,35 тыс. рублей',good=source(text),span={start:0,end:text.length};
  for(const role of ['deposit.monthlyAddition','deposit.months','deposit.annualRate'])
    assert.equal(proposeRecognitionFiniteRubleAmountAt(good,
      {executionKey:'exec:compute:deposit:deposit',path:[role]},b(),span),null,role);
  assert.equal(proposeRecognitionFiniteRubleAmountAt(structuredClone(good),
    {executionKey:'exec:compute:deposit:deposit',path:['deposit.principal']},b(),span),null);
});
test('unknown, contradictory, stale, incomplete and effect-bearing requests do not receive a verified plan',()=>{
  for(const text of [loan.replace('сумма кредита','ставка вклада'),loan.replace('12000 рублей','0 рублей'),
    loan.replace('0 процентов годовых','0 процентов'),loan.replace('12 месяцев','12 дней'),loan.replace('аннуитет','аннуитет или дифференцированный'),loan.replace('аннуитет','равные регулярные платежи'),
    loan+'; ставка кредита: 0 процентов годовых',loan+' если нет комиссий',loan+'; заплати с карты',loan.replace('Рассчитай','Сравни'),
    loan.replace('Рассчитай кредит','Рассчитай график погашения'),loan.replace('тип платежей: аннуитет',''),deposit.replace('; капитализация: без капитализации',''),
    deposit.replace('без капитализации','ежедневная капитализация'),deposit.replace('10000 рублей','10000 долларов'),deposit+'; налог: 13 процентов',
    percent.replace('12000 рублей','12-15 рублей'),percent.replace('процент: 10','процент: 01.02'),percent.replace('10 процентов','10 процентов в месяц'),
    'Рассчитай 2% от 100 рублей с комиссии','Рассчитай 2–3% от 100 рублей','Рассчитай 2% от суммы из прошлого отчета',
    'Рассчитай 2 процента от 2 тысячи тысяч рублей','Переведи 5% от 100 рублей','Не рассчитай 2% от 100 рублей',
    'Рассчитай 2% от 100 рублей, а затем заплати','Рассчитай 2 от 100 рублей','Рассчитай 2% от 100'])assert.equal(val(text).status,'unresolved',text);
  const x=source(loan), p=bindRecognitionCalculatorQuery(x,basis,b());assert.equal(p.status,'proven');
  assert.equal(bindRecognitionCalculatorQuery(structuredClone(x),basis,b()).status,'unresolved');
  assert.equal(bindRecognitionCalculatorQuery(x,{...basis,globalRevision:1},b()).status,'unresolved');
  assert.equal(bindRecognitionCalculatorQuery(x,basis,b(5)).status,'unresolved');
  assert.equal(bindRecognitionCalculatorQuery(source(loan,[{id:'one',name:'кредит',role:'account'}]),basis,b()).status,'unresolved');
  assert.equal(verifyRecognitionCalculatorCandidate(p,{...p.expectedTask,parameters:{...p.node.parameters,'loan.months':'13'}},b()),false);
  assert.equal(verifyRecognitionCalculatorCandidate(p,{...p.expectedTask,conditions:{rows:{field:'status',op:'eq',value:'approved'}}},b()),false);
  assert.equal(verifyRecognitionCalculatorCandidate(structuredClone(p),p.expectedTask,b()),false);
  retireRecognitionExtractionSource(x);assert.equal(verifyRecognitionCalculatorCandidate(p,p.expectedTask,b()),false);
});
test('a bounded clause keeps original coordinates and its frame, without asserting independence of the whole source',()=>{
  const text=loan+'\n'+percent,s=source(text),start=loan.length+1;
  const a=bindRecognitionCalculatorQuery(s,basis,b(),{start,end:text.length,id:'second'});assert.equal(a.status,'proven',JSON.stringify(a));
  assert.ok(a.obligations.every(o=>o.id.startsWith('second:')));assert.equal(a.expectedTask.id,'second');assert.equal(a.node.id,'second');assert.equal(a.frame.sourceDigest,recognitionDigest(text));
  assert.ok(a.obligations.every(x=>x.start>=start));
  assert.equal(bindRecognitionCalculatorQuery(s,basis,b()).status,'unresolved');
  for(const spec of [{start:-1,end:text.length,id:'x'},{start,end:text.length+1,id:'x'},{start,end:text.length,id:'h1'}])
    assert.equal(bindRecognitionCalculatorQuery(s,basis,b(),spec).status,'unresolved');
});
test('ordinary product clauses distinguish money, annual rate, duration and model from their grammatical roles, not number order',()=>{
  const questions=[
    ['Рассчитай кредит двенадцать тысяч рублей под 10% годовых на 12 месяцев, аннуитет','loan'],
    ['Посчитай займ 12000 ₽ на двенадцать месяцев под 10 процентов в год, дифференцированные','loan'],
    ['Рассчитай вклад на 50000 рублей на 12 месяцев под 10% годовых без капитализации','deposit'],
    ['Вычисли депозит 50000 рублей под 10 годовых на 12 месяцев, ежемесячная капитализация','deposit'],
  ] as const;
  for(const [text,owner] of questions){const p=val(text);assert.equal(p.status,'proven',text+' '+JSON.stringify(p));
    assert.equal(p.node.operation,owner);assert.equal(p.node.parameters![owner+'.months'],'12');assert.equal(p.node.parameters![owner+'.annualRate'],'10');
    assert.equal(p.node.parameters![owner+'.principal'],owner==='loan'?'1200000':'5000000');
  }
  for(const q of ['Рассчитай кредит 12000 рублей под 10% на 12 месяцев, аннуитет',
    'Рассчитай кредит 12000 рублей под 10% годовых на 12 рублей, аннуитет',
    'Рассчитай кредит 12000 рублей под 10% годовых на 12 месяцев, равные регулярные платежи',
    'Рассчитай кредит 12000 рублей под 10% годовых на 12 месяцев без страховки, аннуитет',
    'Рассчитай кредит 12000 рублей под 10% годовых на 12 месяцев, аннуитет или дифференцированный',
    'Рассчитай вклад 50000 рублей под 10 процентов годовых на 12 месяцев',
    'Рассчитай вклад 50000 рублей под 10 процентов годовых на 12 месяцев с капитализацией',
    'Рассчитай вклад 50000 рублей под 10 процентов годовых на 12 месяцев без капитализации по моему счету',
    'Рассчитай вклад 50000 рублей под 10 процентов годовых на 12 месяцев ежедневная капитализация'])
    assert.equal(val(q).status,'unresolved',q);
});

test('calculator source uses only an issued basis with explicitly neutral scoped globals, never a restricted or missing revision receipt',()=>{
  const text='Посчитай 10% от 100 ₽';
  const neutral={...basis,globalRevision:2,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64)};
  const s=source(text,[],neutral);assert.equal(bindRecognitionCalculatorQuery(s,neutral,b()).status,'proven');
  for(const sample of [{...neutral,globalScope:'restricted'},{...neutral,globalSnapshotDigest:'not-a-digest'},
    {...basis,globalRevision:2}, {...basis,globalScope:'restricted',globalSnapshotDigest:neutral.globalSnapshotDigest}]){
    assert.equal(bindRecognitionCalculatorQuery(source(text,[],sample),sample,b()).status,'unresolved');
  }
  assert.equal(bindRecognitionCalculatorQuery(s,{...neutral,globalRevision:3},b()).status,'unresolved');
});

test('fully specified nominal product forms bind the same registry roles without an artificial command verb',()=>{
  const questions=[
    ['Вклад 100000 рублей под 12% годовых на 2 месяца с ежемесячной капитализацией.','deposit','2','12'],
    ['Депозит 4000 рублей на два месяца под 5% годовых с ежемесячной капитализацией','deposit','2','5'],
    ['Кредит 120000 рублей под 0% годовых на 12 месяцев, аннуитетный платёж.','loan','12','0'],
    ['Вычисли вклад 12300 рублей без капитализации на 6 месяцев под 8 процентов в год','deposit','6','8'],
  ] as const;
  for(const [text,kind,months,rate] of questions){const x=val(text);assert.equal(x.status,'proven',JSON.stringify(x));
    assert.equal(x.node.operation,kind);assert.equal(x.node.parameters![kind+'.months'],months);
    assert.equal(x.node.parameters![kind+'.annualRate'],rate);
    assert.equal(x.node.parameters![kind==='loan'?'loan.payment':'deposit.capitalization'],
      kind==='loan'?'annuity':!text.includes('без капитализации'));
  }
  for(const text of [
    'Вклад 100000 рублей под 12% годовых на 2 месяца с капитализацией',
    'Вклад 100000 рублей под 12% годовых на 2 месяца с ежегодной капитализацией',
    'Вклад 100000 рублей под 12% годовых на 2 месяца с ежемесячной капитализацией и комиссией',
    'Кредит 120000 рублей под 0,01% на 1 год, аннуитетный платёж.',
    'Кредит 120000 рублей под 0% годовых на 12 месяцев, аннуитетный платёж со страховкой.',
    'Открой вклад 100000 рублей под 12% годовых на 2 месяца с ежемесячной капитализацией.',
    '10% от 100000 рублей','Вклад 100000 рублей','Вклад 100000 рублей в моём банке',
  ])assert.equal(val(text).status,'unresolved',text);
});

test('one unknown capitalization frequency becomes only a source-bound planless deposit guide',()=>{
 const examples=[
  ['Вклад 7000 рублей под 12% годовых на 2 месяца с капитализацией.','с капитализацией'],
  ['Вычисли депозит 6000 рублей на шесть месяцев, с капитализацией, под 7,5 процентов в год','с капитализацией'],
  ['Рассчитай вклад: сумма вклада: 9000 рублей; ставка вклада: 11% годовых; срок вклада: 3 месяца; капитализация: да','капитализация: да'],
  ['Рассчитай депозит: срок: 5 месяцев; ставка: 8% годовых; ежемесячное пополнение: 100 рублей в месяц; сумма: 7000 рублей; капитализация: есть','капитализация: есть'],
 ] as const;
 for(const [text,span] of examples){
  const issued=source(text);
  assert.equal(bindRecognitionCalculatorQuery(issued,basis,b()).status,'unresolved');
  assert.equal(bindRecognitionCalculatorOrClarification(issued,basis,b()).status,'unresolved');
  for(const bind of [bindRecognitionCalculatorOrClarification,bindRecognitionCalculatorWithSavingsHorizon]){
   const result=bind(issued,basis,b(),true);
   assert.equal(result.status,'deposit_frequency_guide',text+' '+JSON.stringify(result));
   assert.deepEqual(Object.keys(result.guide).sort(),['frame','frequencyMissingAt']);
   assert.equal(text.slice(result.guide.frequencyMissingAt.start,result.guide.frequencyMissingAt.end),span);
   assert.equal(isIssuedRecognitionDepositFrequencyGuide(result.guide,issued),true);
   assert.equal(isIssuedRecognitionDepositFrequencyGuide(structuredClone(result.guide),issued),false);
  }
  assert.equal(bindRecognitionCalculatorOrClarification(issued,{...basis,globalRevision:2},b(),true).status,'unresolved');
  retireRecognitionExtractionSource(issued);
  assert.equal(bindRecognitionCalculatorOrClarification(issued,basis,b(),true).status,'unresolved');
 }
 assert.match(recognitionDepositFrequencyGuideText,/Повторите сумму, годовую ставку и срок/u);
 assert.match(recognitionDepositFrequencyGuideText,/Другую частоту этот расчёт не поддерживает/u);
});

test('a deposit guide cannot assign a supported setting, hide unsupported cadence or reuse absent terms',()=>{
 const base='Вклад 1000 рублей под 12% годовых на 2 месяца';
 const named='Рассчитай вклад: сумма: 1000 рублей; ставка: 12% годовых; срок: 2 месяца';
 for(const text of ['Ежемесячно','Капитализация: ежемесячная',
  ...['с еженедельной капитализацией','с ежедневной капитализацией','с ежеквартальной капитализацией',
   'с ежегодной капитализацией','с капитализацией раз в квартал','с капитализацией и комиссией',
   'с капитализацией без капитализации','с капитализацией или без капитализации','с капитализацией, с капитализацией',
   '«с капитализацией»','с капитализацией по моему счёту'].map(t=>base+' '+t),
  base.replace('годовых','в месяц')+' с капитализацией',base.replace('12% годовых','0%')+' с капитализацией',
  base.replace('1000 рублей','0 рублей')+' с капитализацией',base.replace('1000 рублей','1000 долларов')+' с капитализацией',
  base.replace('на 2 месяца','')+' с капитализацией',named+'; капитализация: да; капитализация: ежемесячная',
 ]) assert.equal(bindRecognitionCalculatorOrClarification(source(text),basis,b(),true).status,'unresolved',text);
 for(const [term,expected] of [['с ежемесячной капитализацией',true],['без капитализации',false]] as const){
  const exact=bindRecognitionCalculatorOrClarification(source(base+' '+term),basis,b(),true);
  assert.equal(exact.status,'proven');assert.equal(exact.node.parameters?.['deposit.capitalization'],expected);
 }
 const collision=source(base+' с капитализацией',[{name:'капитализацией',role:'category',id:'owned'}]);
 assert.equal(bindRecognitionCalculatorOrClarification(collision,basis,b(),true).status,'unresolved');
});

test('fixed native loan proves exact stated zero and exact whole-year duration while retaining both literal source units',()=>{
 for(const [text,model] of [
  ['Кредит 120000 рублей под 0% на 1 год, аннуитетный платёж.', 'annuity'],
  ['Кредит 120000 рублей под 0% на 1 год, дифференцированный платёж.', 'differentiated'],
  ['Рассчитай займ 120000 ₽ под 0,00 процента на один год, дифференцированные.', 'differentiated'],
 ] as const){
  const got=val(text);
  assert.equal(got.status,'proven',text);
  assert.deepEqual(got.node.parameters,{'loan.principal':'12000000','loan.annualRate':'0','loan.months':'12','loan.payment':model});
  for(const [key,unit,normalization] of [
   ['loan.annualRate','percent','explicit_zero_fixed_loan_rate_invariant'],
   ['loan.months','year','whole_year_term_to_months'],
  ] as const){
   const obligations:ReadonlyArray<{atom:{unit:string|null;normalization?:string;role:string}}> =
    got.obligations.filter(row=>row.atom.path[1]===key);
   assert.equal(obligations.length,2);
   assert.ok(obligations.every(row=>row.atom.unit===unit&&row.atom.normalization===normalization&&row.atom.role===key));
  }
  assert.equal(verifyRecognitionCalculatorCandidate(got,got.expectedTask,b()),true);
 }
 const explicit=val('Кредит 120000 рублей под 0% годовых на 1 год, аннуитетный платёж.');
 assert.equal(explicit.status,'proven');
 assert.ok(explicit.obligations.filter(row=>row.atom.path[1]==='loan.annualRate')
   .every(row=>row.atom.unit==='percent_per_year'&&row.atom.normalization===undefined));
 const named=val('Кредит 120000 рублей под 12% годовых на 50 лет, аннуитет.');
 assert.equal(named.status,'proven');assert.equal(named.node.parameters!['loan.months'],'600');
 const typed=val('Вклад 120000 рублей под 12% годовых на 2 года без капитализации.');
 assert.equal(typed.status,'proven');assert.equal(typed.node.parameters!['deposit.months'],'24');
});

test('bare nonzero, wrong product or role, approximate/missing rate, and non-month-equivalent durations stay unresolved',()=>{
 for(const text of [
  'Кредит 120000 рублей под 0,01% на 1 год, аннуитетный платёж.',
  'Кредит 120000 рублей под 0 п.п. на 1 год, аннуитетный платёж.',
  'Кредит 120000 рублей под почти 0% на 1 год, аннуитетный платёж.',
  'Кредит 120000 рублей под 0–1% на 1 год, аннуитетный платёж.',
  'Кредит 120000 рублей без указанной ставки на 1 год, аннуитетный платёж.',
  'Кредит 120000 рублей под 0% на 12 месяцев, только первый месяц.',
  'Кредит 120000 рублей под 0% на 51 год, аннуитетный платёж.',
  'Кредит 120000 рублей под 0% на 1,1 года, аннуитетный платёж.',
  'Кредит 120000 рублей под 0% на 0,0833 года, аннуитетный платёж.',
  'Кредит 120000 рублей под 0% на 0,0833333333333333 года, аннуитетный платёж.',
  'Кредит 120000 рублей под 0% на 0,125 года, аннуитетный платёж.',
  'Кредит 120000 рублей под 0% на 1.5 года, аннуитетный платёж.',
  'Кредит 120000 рублей под 0% на 50,25 года, аннуитетный платёж.',
  'Кредит 120000 рублей под 0% на 0,0 года, аннуитетный платёж.',
  'Кредит 120000 рублей под 0% на примерно 1,5 года, аннуитетный платёж.',
  'Кредит 120000 рублей под 0% на 1,5 месяца, аннуитетный платёж.',
  'Кредит 120000 рублей под 0% на 1,5–2 года, аннуитетный платёж.',
  'Кредит 120000 рублей под 1,5 года на 18 месяцев, аннуитетный платёж.',
  'Кредит 120000 рублей под 0% на 1e0 года, аннуитетный платёж.',
  'Кредит 120000 рублей под 0% на 365 дней, аннуитетный платёж.',
  'Вклад 120000 рублей под 0% на 1 год без капитализации.',
  'Оформи кредит 120000 рублей под 0% на 1 год, аннуитетный платёж.',
 ])assert.equal(val(text).status,'unresolved',text);
});

test('B316 exact decimal years prove integer months only in the registered fixed-month role',()=>{
 for(const [text,span,kind,months] of [
  ['Кредит 120000 рублей под 0% на 1,5 года, аннуитетный платёж.','1,5 года','loan','18'],
  ['Кредит 120000 рублей под 0% на 49,75 года, аннуитетный платёж.','49,75 года','loan','597'],
  ['Кредит 120000 рублей под 0% на 50,00 лет, аннуитетный платёж.','50,00 лет','loan','600'],
  ['Кредит 120000 рублей под 0% на 0001,5 года, аннуитетный платёж.','0001,5 года','loan','18'],
  ['Вклад 120000 рублей под 12% годовых на 1.250 года без капитализации.','1.250 года','deposit','15'],
  ['Вклад 120000 рублей под 12% годовых на 0,25 года без капитализации.','0,25 года','deposit','3'],
  ['Вклад 120000 рублей под 12% годовых на полтора года без капитализации.','полтора года','deposit','18'],
  ['Посчитай вклад: сумма вклада: 120000 рублей; ставка вклада: 12% годовых; срок вклада: 1,50 года; капитализация: без капитализации.','1,50 года','deposit','18'],
  ['Посчитай вклад: сумма вклада: 120000 рублей; ставка вклада: 12% годовых; срок вклада: один с половиной года; капитализация: без капитализации.','один с половиной года','deposit','18'],
 ] as const){
  const got=val(text);assert.equal(got.status,'proven',JSON.stringify({text,got}));
  assert.equal(got.node.parameters?.[kind+'.months'],months,text);
  const obligations=got.obligations.filter(row=>row.atom.path[1]===kind+'.months');
  assert.equal(obligations.length,2);
  assert.ok(obligations.every(row=>row.atom.unit==='year'&&row.atom.normalization==='exact_decimal_year_term_to_months_v1'));
  const value=obligations.find(row=>row.id.endsWith(':value'))!;
  assert.equal(text.slice(value.start,value.end),span,text);
  assert.equal(verifyRecognitionCalculatorCandidate(got,got.expectedTask,b()),true);
 }
});

// These are negative R33 boundaries, not a financial model route. The
// independently complete utterance stays local; proving both operands in a
// smaller text is not proof of an intent-only remainder in the whole one.
test('a known percent core cannot discard unresolved intent, restrictions, a second task or private scope',async()=>{
 const core='10% от 12\u202f345,60 рублей', complete='Посчитай '+core+'.';
 const admitted=await preparePublishedRecognitionQuestion(complete);
 assert.equal(admitted,complete);
 const local=val(admitted);
 assert.equal(local.status,'proven');
 assert.equal(local.node.proof,'true');
 assert.deepEqual(local.node.parameters,{'scenario.percent':'10','scenario.base':'1234560'});
 assert.ok(local.obligations.some(o=>o.id.endsWith('scenario.base:value')&&complete.slice(o.start,o.end)==='12\u202f345,60 рублей'));
 for(const text of [
  core, 'Что из этого может получиться: '+core+'?', 'Не считай '+core+'.',
  'Посчитай '+core+' без комиссии.', 'Посчитай '+core+' если это за месяц.',
  'Посчитай '+core+'; затем зарезервируй результат.', 'Посчитай 10% от моего остатка.',
 ])assert.notEqual(val(text).status,'proven',text);
 const privateOriginal=complete+' Уточнение: fixture@example.test.';
 const safe=await preparePublishedRecognitionQuestion(privateOriginal);
 assert.notEqual(safe,privateOriginal);
 const frame={requestId:'private-source-control',sourceDigest:recognitionDigest(privateOriginal),basisDigest:recognitionDigest(basis)};
 assert.deepEqual(issueRecognitionExtractionSource(frame,safe,{basisDigest:frame.basisDigest,complete:true,entities:[]},b()),
  {status:'unresolved',reason:'source_changed'});
});

test('a whole explicit RUB-share question deterministically binds only its own original percentage and money',()=>{
 const fresh={...basis,checkpointHead:null,checkpointMac:null};
 for(const [text,base,rate,rawBase,rawRate] of [
  ['14,5% от 2 310 рублей. Что это даст в рублях?','231000','14.5','2 310 рублей','14,5%'],
  ['Две целых пять десятых процента от 12\u202f345,60 рублей; и что же выйдет в рублях?',
   '1234560','2.5','12\u202f345,60 рублей','Две целых пять десятых процента'],
  ['10 процентов от 2,35 тыс. руб. Сколько это будет в рублях?','235000','10','2,35 тыс. руб.','10 процентов'],
  ['0% от 11 ₽; Каков итог в рублях?','1100','0','11 ₽','0%'],
 ] as const){
  const original=source(text,[],fresh);
  for(const p of [bindRecognitionCalculatorQuery(original,fresh,b()),bindRecognitionCalculatorOrClarification(original,fresh,b()),
   bindRecognitionCalculatorWithSavingsHorizon(original,fresh,b())]){
   assert.equal(p.status,'proven',text+' '+JSON.stringify(p));
   assert.equal(p.node.proof,'true');assert.equal(p.node.operation,'percentage');
   assert.deepEqual(p.node.requestedOutputs,['result.display']);
   assert.deepEqual(p.node.parameters,{'scenario.percent':rate,'scenario.base':base});
   assert.deepEqual(p.semantic.tasks,[p.expectedTask]);
   const question=p.obligations.find(o=>o.atom.role==='explicit_hypothetical_percentage_rub_share')!;
   assert.match(text.slice(question.start,question.end),/в рублях\?$/u);
   for(const [key,raw] of [['scenario.base',rawBase],['scenario.percent',rawRate]]){
    const claim:{start:number;end:number}|undefined=p.obligations.find(o=>o.id===`calculator:${key}:value`);
    assert.ok(claim);assert.equal(text.slice(claim.start,claim.end),raw);
   }
   assert.equal(verifyRecognitionCalculatorCandidate(p,p.expectedTask,b()),true);
  }
  retireRecognitionExtractionSource(original);
  assert.notEqual(bindRecognitionCalculatorQuery(original,fresh,b()).status,'proven');
 }
});

test('a RUB-share result question does not infer a result, amount, unit, action or previous scope',()=>{
 const fresh={...basis,checkpointHead:null,checkpointMac:null},core='14,5% от 2 310 рублей';
 const suffix=' Что это даст в рублях?',explicit=core+'.'+suffix;
 for(const text of [
  core+'. Что это даст?',core+'. Можно ли хорошо заработать?',core+'. Сколько останется в рублях?',
  core+'. Что это даст в процентах?',core+'. Что это даст в рублях за март?',
  core+'?'+suffix,'Не '+core+'.'+suffix,'«'+core+'».'+suffix,
  explicit+' И переведи деньги.',explicit+' '+suffix.trim(),
  '14,5% от моего остатка.'+suffix,'14,5% от 100 EUR.'+suffix,'14,5% годовых от 2 310 рублей.'+suffix,
  '14,5% от 2 310.'+suffix,'14,5% от 2 310 рублей; ещё 2%.'+suffix,
 ])assert.notEqual(bindRecognitionCalculatorQuery(source(text,[],fresh),fresh,b()).status,'proven',text);
 const current=source(explicit,[],fresh);
 assert.notEqual(bindRecognitionCalculatorQuery(structuredClone(current),fresh,b()).status,'proven');
 assert.notEqual(bindRecognitionCalculatorQuery(current,fresh,b(),{start:0,end:explicit.length,id:'child'}).status,'proven');
 for(const scoped of [{...fresh,checkpointHead:'current-user-result',checkpointMac:'old-signed-parent'},
  {...fresh,ownedChoiceVersion:'pending-choice'},{...fresh,loanScheduleView:'saved-loan'}, {...fresh,globalRevision:2}])
  assert.notEqual(bindRecognitionCalculatorQuery(source(explicit,[],scoped),scoped,b()).status,'proven');
 assert.notEqual(bindRecognitionCalculatorQuery(source(explicit,[{id:'current',name:'Рублях',role:'account'}],fresh),fresh,b()).status,'proven');
});

test('a projected Semantic/9 percentage leaf is structural only and cannot establish amounts, output authority or input ownership',()=>{
 // This is a whole-source local receipt used as a control. It does NOT
 // issue a financial intent offer or represent a natural model result.
 const proof=val('Посчитай 10% от 12\u202f345,60 рублей.');
 assert.equal(proof.status,'proven');
 const context:[]=[];
 const frame={...proof.frame,contextDigest:recognitionDigest(context)};
 const project=projectRecognition({candidates:['calc:percentage'],complete:true},frame,context,262144);
 assert.equal(project.status,'projection_ready');
 assert.deepEqual(project.projection.leafCandidates,['calc:percentage']);
 const parse=(...tasks:JsonObject[])=>partitionRecognitionReply(JSON.stringify({tasks}),project.projection,frame,b());
 type CandidateRow=ReturnType<typeof partitionRecognitionReply>['rows'][number]|undefined;
 const exact=parse(proof.expectedTask);
 assert.equal(exact.rows[0]?.status,'leaf');
 assert.equal(verifyRecognitionCalculatorCandidate(proof,exact.rows[0]!.task,b()),true);
 const changedParams:JsonObject[]=[
   {'scenario.base':'12\u202f345,60','scenario.percent':'10'}, // Original RUB surface is not the canonical minor amount.
   {'scenario.base':'1234561','scenario.percent':'10'},
   {'scenario.base':'10','scenario.percent':'1234560'}, // Swapped monetary and rate roles.
   {'scenario.base':{ref:'earlier',output:'report.total'},'scenario.percent':'10'},
   {'scenario.percent':'10'},
 ];
 for(const changed of changedParams) {
   const row:CandidateRow=parse({...proof.expectedTask,parameters:changed}).rows[0];
   assert.equal(row?.status,'leaf');
   assert.equal(verifyRecognitionCalculatorCandidate(proof,row.task,b()),false);
 }
 const changedOptions:JsonObject[]=[{presentation:{format:'text',detail:'short'}},{emit:false}];
 for(const changed of changedOptions){
  const row:CandidateRow=parse({...proof.expectedTask,...changed}).rows[0];
  assert.equal(row?.status,'leaf');
  assert.equal(verifyRecognitionCalculatorCandidate(proof,row.task,b()),false);
 }
 const two=parse({...proof.expectedTask,id:'t1'},{...proof.expectedTask,id:'t2'});
 assert.equal(two.rows.length,2,'a structural decode is not an attested singleton');
});

test('actual local percentage obligations do not close a hard unknown via an added model-only speech act',()=>{
 const original='Посчитай 10% от 12\u202f345,60 рублей.';
 const proof=val(original);assert.equal(proof.status,'proven');
 const [intent]=proof.obligations;assert.equal(intent?.atom.kind,'intent');
 const obligations=proof.obligations.slice(1);
 const claims=[...obligations.map(o=>({occurrence:o.id,atom:o.atom,sourceObligations:[o.id]})),
   {occurrence:'model-intent',atom:intent!.atom}];
 const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',
  dependencies:'pass',presentation:'pass',effects:'pass'} as const;
 for(const dimension of Object.keys(hard) as (keyof typeof hard)[]){
  const checked=compareRecognitionCoverage({original,obligations,claims,origins:[],issues:[],hard:{...hard,[dimension]:'unknown'},
    grammarComplete:false,model:true,readOnlyInterpretation:true,materialAlternative:false},b());
  assert.equal(checked.proof,'unknown',dimension);
 }
 const cleanInput={original,obligations,claims,origins:[],issues:[],hard,grammarComplete:false,
  model:true,readOnlyInterpretation:true,materialAlternative:false} as const;
 assert.equal(compareRecognitionCoverage({...cleanInput,materialAlternative:true},b()).proof,'unknown');
 assert.equal(compareRecognitionCoverage({...cleanInput,claims:claims.slice(1)},b()).proof,'unknown',
  'an omitted original role cannot be hidden behind a softer interpretation');
});

test('named investment variants bind complete same-scope inputs and no financial Reference',()=>{
  const text='Сценарий вложения: начальная сумма 1000 рублей, изменение стоимости минус 10%, комиссии 5 рублей.';
  for(const [request,rate] of [[text,'-10'],[
    'Вычисли сценарий инвестиций: расходы на сделку 0 ₽; начальный капитал 2 тыс. руб.; изменение стоимости 7,5%',
    '7.5'],[text.replace('минус 10','-100'),'-100'],[text.replace('минус 10','+7,5'),'7.5']] as const){
    const checked=val(request);
    assert.equal(checked.status,'proven',JSON.stringify({request,checked}));
    assert.equal(checked.node.operation,'investment_change');
    assert.deepEqual(checked.node.requestedOutputs,['result.display']);
    assert.equal(checked.node.parameters?.['investment.changePercent'],rate);
    assert.ok(verifyRecognitionCalculatorCandidate(checked,checked.expectedTask,b()));
  }
  for(const unsuitable of [text.replace(', комиссии 5 рублей',''),text.replace('1000 рублей','1000'),
    text.replace('1000 рублей','с карты 1000 рублей'),text.replace('5 рублей','5 евро'),
    text.replace('5 рублей','5 рублей или 0 рублей'),text+' Купи активы.',
    text.replace('минус 10','-+10'),text.replace('минус 10','-10–20'),text.replace('минус 10','- 10'),
    text.replace('минус 10','-10+20'),text.replace('10%','10% годовых'),
    text.replace('Сценарий вложения','Вложи прямо сейчас')]){
    assert.equal(val(unsuitable).status,'unresolved',unsuitable);
  }
  assert.equal(bindRecognitionCalculatorQuery(source(text,[{id:'one',name:'сценарий вложения',role:'account'}]),basis,b()).status,'unresolved');
});

test('named deposit short roles still require the stated rate cadence and capitalization type',()=>{
 const explicit='Вклад: ставка 12% годовых; срок 6 месяцев; сумма 100000 рублей; капитализация ежемесячная капитализация.';
 const yes=val(explicit);assert.equal(yes.status,'proven',JSON.stringify(yes));
 assert.deepEqual(yes.node.parameters,{'deposit.annualRate':'12','deposit.months':'6',
  'deposit.principal':'10000000','deposit.capitalization':true});
 const no=val(explicit.replace('капитализация ежемесячная капитализация','капитализация без капитализации'));
 assert.equal(no.status,'proven',JSON.stringify(no));assert.equal(no.node.parameters?.['deposit.capitalization'],false);
 for(const [mode,expected] of [['ежемесячная',true],['ежемесячно',true],['нет',false],['отсутствует',false]] as const){
  const answer=val(explicit.replace('ежемесячная капитализация',mode));
  assert.equal(answer.status,'proven',JSON.stringify(answer));
  assert.equal(answer.node.parameters?.['deposit.capitalization'],expected);
 }
 for(const text of [explicit.replace('12% годовых','12%'),explicit.replace('12% годовых','12% в месяц'),
  explicit.replace('ежемесячная капитализация','да'),explicit.replace('ежемесячная капитализация','ежедневная капитализация'),explicit.replace('100000 рублей','100000'),
  explicit.replace('Вклад:','Открой вклад:'),explicit+' Переведи деньги.']){
  assert.equal(val(text).status,'unresolved',text);
 }
});

const earlyFixture=JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url),'utf8'))
 .scenarios.find((value:{id:string})=>value.id==='loan-early-payment').turns[0].text as string;
const earlyBase=earlyFixture.slice(0,earlyFixture.indexOf('досрочные взносы'));
test('B055 registered loan consumes the unchanged exact whole indexed prepayment and only asks for display',()=>{
 const x=source(earlyFixture),witness=bindRecognitionCalculatorQuery(x,basis,b());
 assert.equal(witness.status,'proven',JSON.stringify(witness));
 assert.deepEqual(witness.node.requestedOutputs,['result.display']);
 const args=witness.node.parameters!;
 assert.deepEqual(args['loan.prepayments'],[{'loan.prepayments.month':'6','loan.prepayments.amount':'200000',
  'loan.prepayments.strategy':'reduce_term'}]);
 assert.ok(verifyRecognitionCalculatorCandidate(witness,witness.expectedTask,b()));
 const modified=structuredClone(witness.expectedTask);
 (modified.parameters as JsonObject)['loan.prepayments']=[{'loan.prepayments.month':'5','loan.prepayments.amount':'200000',
  'loan.prepayments.strategy':'reduce_term'}];
 assert.equal(verifyRecognitionCalculatorCandidate(witness,modified,b()),false);
 retireRecognitionExtractionSource(x);
 assert.equal(verifyRecognitionCalculatorCandidate(witness,witness.expectedTask,b()),false);
 const result=invokeRecognitionCalculator('exec:compute:loan:loan','registered',args,b());
 assert.equal(result.kind,'loan');assert.equal(result.rows[5]?.extraMinor,'200000');assert.equal(result.months,10);
 assert.equal(result.totalPaidMinor,'1200000');assert.equal(result.interestMinor,'0');
});
test('explicit indexed credit prepayments retain each exact amount, index and its own strategy',()=>{
 const text=earlyBase+'досрочные платежи: 2 : 1 000 рублей сократить срок и 4:500,25 ₽ уменьшить платёж.';
 const proved=val(text);
 assert.equal(proved.status,'proven',JSON.stringify(proved));
 assert.deepEqual(proved.node.parameters?.['loan.prepayments'],[
  {'loan.prepayments.month':'2','loan.prepayments.amount':'100000','loan.prepayments.strategy':'reduce_term'},
  {'loan.prepayments.month':'4','loan.prepayments.amount':'50025','loan.prepayments.strategy':'reduce_payment'},
 ]);
 const result=invokeRecognitionCalculator('exec:compute:loan:loan','registered',proved.node.parameters!,b());
 assert.equal(result.kind,'loan');assert.equal(result.rows[1]?.extraMinor,'100000');assert.equal(result.rows[3]?.extraMinor,'50025');
 assert.equal(result.months,11);assert.equal(result.totalPaidMinor,'1200000');assert.equal(result.interestMinor,'0');
});
test('duplicate, out-of-term, ambiguous amount and incomplete credit inputs never produce a prepayment plan',()=>{
 for(const bad of [
  earlyBase+'досрочные взносы 6:2000 рублей уменьшить срок и 6:1000 рублей уменьшить платёж',
  earlyBase+'досрочные взносы 13:2000 рублей уменьшить срок',
  earlyBase+'досрочные взносы 601:2000 рублей уменьшить срок',
  earlyBase+'досрочные взносы 06:2000 рублей уменьшить срок',
  earlyBase+'досрочные взносы 0:2000 рублей уменьшить срок',
  earlyBase+'досрочные взносы 6:0 рублей уменьшить срок',
  earlyBase+'досрочные взносы 6:999999999999999999 рублей уменьшить срок',
  earlyBase+'досрочные взносы 6:2000,001 рублей уменьшить срок',
  earlyBase+'досрочные взносы 6:20:00 рублей уменьшить срок',
  earlyBase+'досрочные взносы 6:2000 долларов уменьшить срок',
  earlyBase+'досрочные взносы 6:2000 уменьшить срок',
  earlyBase+'досрочные взносы 6:-2000 рублей уменьшить срок',
  earlyBase+'досрочные взносы 6:2000 рублей',
  earlyBase+'досрочные взносы 6:2000 рублей уменьшить срок и 8:1000 рублей',
  earlyBase+'досрочные взносы 6:2000 рублей уменьшить срок и списать со счёта',
  earlyFixture.replace('схема аннуитетная; ',''),
  earlyFixture.replace('ставка 0%; ',''),
  earlyFixture.replace('ставка 0%','ставка 1%'),
  earlyFixture.replace('срок 12 месяцев; ',''),
  earlyFixture.replace('сумма 12000 рублей; ',''),
 ])assert.equal(val(bad).status,'unresolved',bad);
});

test('registered named deposit proves a RUB amount and its explicit monthly role independently',()=>{
 const base='Вклад: ставка 12% годовых; срок 2 месяца; сумма 10000 рублей; капитализация: ежемесячная';
 for(const [label,amount,minor,unit,normalization] of [
  ['ежемесячное пополнение','200 рублей','20000','RUB',depositMonthlyCadenceFromRolePolicy],
  ['пополнение вклада в месяц','0 рублей','0','RUB',depositMonthlyCadenceFromRolePolicy],
  ['ежемесячное пополнение','200 рублей в месяц','20000','money_per_month',undefined],
 ] as const){
  const text=base+'; '+label+': '+amount;
  const result=val(text);
  assert.equal(result.status,'proven',JSON.stringify(result));
  assert.equal(result.node.parameters?.['deposit.monthlyAddition'],minor);
  const claims=result.obligations.filter(x=>x.atom.path[1]==='deposit.monthlyAddition');
  assert.deepEqual(claims.map(x=>text.slice(x.start,x.end)),[label,amount]);
  assert.ok(claims.every(x=>x.atom.owner==='deposit'&&x.atom.unit===unit&&x.atom.normalization===normalization));
  assert.equal(verifyRecognitionCalculatorCandidate(result,result.expectedTask,b()),true);
  assert.equal(verifyRecognitionCalculatorCandidate(result,{...result.expectedTask,
    parameters:{...result.node.parameters,'deposit.monthlyAddition':'0'}},b()),minor==='0');
 }
 const monthly='; ежемесячное пополнение 200 рублей';
 for(const text of [
   base+monthly.replace('ежемесячное пополнение','пополнение'),
   base+monthly.replace('200 рублей','200 долларов'),
   base+monthly.replace('200 рублей','200'),
   base+monthly.replace('200 рублей','200 рублей в год'),
   base+monthly.replace('200 рублей','200 рублей в день'),
   base+monthly.replace('200 рублей','200 рублей нерегулярно'),
   base+monthly.replace('200 рублей','«200 рублей»'),
   base+monthly.replace('200 рублей','200 или 300 рублей'),
   base+monthly+'; пополнение вклада в месяц: 100 рублей',
   base.replace('12% годовых','12%')+monthly,
   base.replace('ежемесячная','да')+monthly,
   base.replace('Вклад:','Переведи на вклад:')+monthly,
 ]){
   assert.equal(val(text).status,'unresolved',text);
 }
 // The standalone scoped binder must not use a shadowing financial entity
 // as a contribution label and does not widen the historical C06 draft.
 const shadow=source(base+monthly,[{id:'one',name:'ежемесячное пополнение',role:'account'}]);
 assert.equal(bindRecognitionCalculatorQuery(shadow,basis,b()).status,'unresolved');
 const incomplete='Рассчитай '+base.replace('ставка 12% годовых; ','')+monthly;
 assert.equal(bindRecognitionCalculatorOrClarification(source(incomplete),basis,b()).status,'unresolved');
 const clause='Рассчитай '+base+monthly;
 const partial=clause+'; и ещё другая задача';
 assert.equal(bindRecognitionCalculatorQuery(source(partial),basis,b(),{start:0,end:clause.length,id:'t1'}).status,
   'unresolved');
 // Inspecting a truncated RHS cannot conceal its explicitly conflicting
 // cadence, even before the whole-source binder checks coverage.
 const bad=base+monthly+' в год', issued=source(bad);
 const start=bad.indexOf('ежемесячное пополнение'), value=bad.indexOf('200 рублей',start);
 assert.equal(proposeRecognitionScalarAt(issued,{frame:issued.frame,mode:'hypothesis',
  executionKey:'exec:compute:deposit:deposit',variant:'registered',path:['deposit.monthlyAddition'],
  cadenceRoleSpan:{start,end:start+'ежемесячное пополнение'.length}},b(),
  {start:value,end:value+'200 рублей'.length}).status,'unresolved');
});


const rangeTerms='Кредит: сумма 12000 рублей; ставка 12% годовых; срок 12 месяцев; схема дифференцированные; ';
const explicitSeries='досрочные взносы: ежемесячно с месяца 2 по месяц 4 включительно после обычного платежа по 250,25 рублей уменьшить срок';
test('an explicit finite contract-month series expands one complete array claim and nothing is treated as an actual payment',()=>{
  const question=rangeTerms+explicitSeries+'.',src=source(question),w=bindRecognitionCalculatorQuery(src,basis,b());
  assert.equal(w.status,'proven',JSON.stringify(w));assert.ok(verifyRecognitionCalculatorCandidate(w,w.expectedTask,b()));
  const rows=w.node.parameters?.['loan.prepayments'];
  const expected=['2','3','4'].map(month=>({'loan.prepayments.month':month,'loan.prepayments.amount':'25025','loan.prepayments.strategy':'reduce_term'}));
  assert.deepEqual(rows,expected);assert.deepEqual(w.node.requestedOutputs,['result.display']);
  const series=w.obligations.find(o=>o.id.endsWith(':monthly-range'))!;
  assert.equal(question.slice(series.start,series.end),explicitSeries.split(': ')[1]);assert.deepEqual(series.atom.normalized,expected);
  assert.equal(w.obligations.filter(o=>o.atom.path.includes('loan.prepayments')&&o.atom.path.length>2).length,0,'no claimed month literals for computed indices');
  const altered=structuredClone(w.expectedTask);(altered.parameters as JsonObject)['loan.prepayments']=expected.slice(1);
  assert.equal(verifyRecognitionCalculatorCandidate(w,altered,b()),false);
  const c=invokeRecognitionCalculator('exec:compute:loan:loan','registered',w.node.parameters!,b());
  assert.equal(c.kind,'loan');assert.deepEqual(c.rows.slice(0,5).map(r=>[r.interestMinor,r.extraMinor]),[
     ['12000','0'],['11000','25025'],['9750','25025'],['8500','25025'],['7249','0']]);
  assert.equal(c.rows.at(-1)?.closingMinor,'0');assert.deepEqual(c.unappliedPrepayments,[]);
  for(const [first,last,money] of [[1,1,'0,01'],[3,5,'20'],[5,7,'11,05']] as const){
    const text=rangeTerms+explicitSeries.replace('ежемесячно','каждый месяц').replace('месяца 2','месяца '+first)
      .replace('месяц 4','месяц '+last).replace('250,25',money).replace('уменьшить срок','уменьшить платёж');
    const p=val(text);assert.equal(p.status,'proven',JSON.stringify(p));
    const r=invokeRecognitionCalculator('exec:compute:loan:loan','registered',p.node.parameters!,b());
    assert.equal(r.kind,'loan');assert.deepEqual(r.rows.filter(x=>x.extraMinor!=='0').map(x=>x.month),Array.from({length:last-first+1},(_,i)=>i+first));
  }
  // The same independently owned clauses may be reordered. No new list of archive prompts.
  const parts=['по 250,25 рублей','раз в месяц','со 2-го по 4-й месяц включительно','после обычного платежа','уменьшить срок'];
  for(let i=0;i<parts.length;i++){
    const order=[...parts.slice(i),...parts.slice(0,i)],p=val(rangeTerms+'досрочные взносы: '+order.join(' '));
    assert.equal(p.status,'proven',JSON.stringify(p));assert.deepEqual(p.node.parameters?.['loan.prepayments'],expected);
  }
  assert.equal(val(rangeTerms+'досрочные взносы: '+parts.slice(0,-1).concat(parts[0]!).join(' ')).status,'unresolved');
  retireRecognitionExtractionSource(src);assert.equal(verifyRecognitionCalculatorCandidate(w,w.expectedTask,b()),false);
});
test('a repeating prepayment does not infer a rate, month range, payoff timing, currency or annual conversion',()=>{
 for(const bad of [
   rangeTerms.replace('12% годовых','0%')+explicitSeries,rangeTerms.replace('12% годовых','12% в месяц')+explicitSeries,
   rangeTerms.replace('12000 рублей','12000')+explicitSeries,rangeTerms.replace('12 месяцев','1 год')+explicitSeries,
   rangeTerms.replace('схема дифференцированные; ','')+explicitSeries,rangeTerms+explicitSeries+'?',
   ...[['ежемесячно','регулярно'],['ежемесячно','ежеквартально'],['месяц 4','месяц 1'],['месяц 4','месяц 13'],
    ['месяц 4','месяц 123'],['месяца 2','месяца 02'],['месяца 2','месяца 0'],['месяц 4','месяц 4,5'],
    ['по месяц 4 включительно','до погашения'],['по месяц 4 включительно','по месяц 4'],
    ['после обычного платежа','до обычного платежа'],['после обычного платежа ',''],
    ['250,25','0'],['250,25','250,255'],['250,25 рублей','250,25'],['250,25 рублей','250,25 евро'],
    ['уменьшить срок',''],['уменьшить срок','уменьшить срок и уменьшить платёж']].map(([a,b])=>rangeTerms+explicitSeries.replace(a!,b!)),
    rangeTerms+explicitSeries+' и спиши со счёта',rangeTerms+explicitSeries+'; '+explicitSeries,
 ])assert.equal(val(bad).status,'unresolved',bad);
});
