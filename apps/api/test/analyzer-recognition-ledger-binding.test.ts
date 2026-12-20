import {bindRecognitionDailyComparison,isIssuedRecognitionDailyComparisonLeaf} from '../src/analyzer-recognition-ledger-daily-comparison.ts';
import {ledgerCategoryRegroupParent,ledgerMerchantPopulation,ledgerMerchantRegroupSource,ledgerMerchantRegroupWholeReport} from '../src/analyzer-recognition-ledger-regroup.ts';
import {ledgerRefreshSameReadBasis,ledgerRefreshSourceSpans} from '../src/analyzer-recognition-ledger-refresh.ts';
import { strict as assert } from 'node:assert';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { issueRecognitionCatalogSource } from '../src/analyzer-recognition-entity-source.ts';
import { bindRecognitionLedgerOutputChoice,isRecognitionLedgerOutputChoice,recognitionLedgerOutputChoiceQuestion, readRecognitionLedgerComparisonPeriod, bindRecognitionLedgerPeriodEdit, bindRecognitionFeeRoleGuide, bindRecognitionLedgerQuery, isRecognitionFeeRoleGuide, verifyRecognitionLedgerCandidate, recognitionGroupedPeriodTarget } from '../src/analyzer-recognition-ledger-binding.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
import type { NextRecognitionStaged } from '../src/analyzer-next-store.ts';
import {readCapability,registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import type { RecognitionLedgerSumMetric } from '../src/analyzer-recognition-read-contract.ts';

const baseline: JsonObject = { ownerId: 'owner', generation: 'generation', chatId: 'chat', chatEpoch: 'epoch',
  dataRevision: '0', accessRevision: '0', globalRevision: 0, asOf: '2026-12-18T19:00:00.000Z',
  timezone: 'Europe/Moscow', registryVersion: recognitionWire.registry.version!, registryHash: recognitionWire.registryHash };
const b = (limit = 65536) => recognitionWorkBudget(1000, () => 0, limit);
function sample(text: string, basis = baseline, entities: { id: string; name: string; role: string }[] = []) {
  const frame = { requestId: 'test-turn', sourceDigest: recognitionDigest(text), basisDigest: recognitionDigest(basis) };
  const issued = issueRecognitionExtractionSource(frame, text, { basisDigest: frame.basisDigest, complete: true, entities }, b());
  assert.equal(issued.status, 'issued');
  return issued.source;
}
function result(text: string, basis = baseline, entities?: Parameters<typeof sample>[2]) {
  return bindRecognitionLedgerQuery(sample(text, basis, entities), basis, b());
}
function expectPeriod(text: string, metric: RecognitionLedgerSumMetric, start: string, end: string, basis = baseline) {
  const got = result(text, basis);
  assert.equal(got.status, 'proven', text);
  assert.deepEqual(got.node.parameters, { 'analysis.metric': metric }, text);
  assert.deepEqual(got.node.conditions, { rows: { field: 'period', op: 'eq', value: { start, end } } }, text);
  assert.equal(got.frame.sourceDigest, recognitionDigest(text), text);
  assert.deepEqual(got.node.requestedOutputs, ['report.total']);
  assert.ok(got.obligations.every(o => o.start < o.end && text.slice(o.start,o.end)));
}

test('general ledger grammar composes registered dictionary metric, aggregate, period and initial workspace scope', () => {
  for (const q of ['сколько потратил в октябре?', 'Рассчитай сумму трат за октябрь.', 'траты в октябре',
    'ПОКАЖИ СУММУ РАСХОДОВ ЗА ОКТЯБРЬ 2026 ГОДА!', 'какая сумма расходов за октябрь 2026 г.']) {
    expectPeriod(q, 'expenses', '2026-10-01', '2026-11-01');
  }
  expectPeriod('сколько заработано за ноябрь', 'income', '2026-11-01', '2026-12-01');
  for(const [text,metric] of [
    ['Сколько я потратил за октябрь?', 'expenses'],['сколько всего я заработала в октябре','income'],
    ['сколько я всего истратил за октябрь 2026','expenses'],['сколько я заработал за октябрь','income'],
  ] as const)expectPeriod(text,metric,'2026-10-01','2026-11-01');
  for(const text of ['Сколько она потратила за октябрь','Сколько я потрачено за октябрь',
    'Сколько я заработала за октябрь без премии','Сколько я потратил по чужому счёту за октябрь'])
    assert.equal(result(text).status,'unresolved',text);
  expectPeriod('сколько потратили за октябрь', 'expenses', '2026-10-01', '2026-11-01');
  expectPeriod('сколько всего потратила за октябрь', 'expenses', '2026-10-01', '2026-11-01');
  expectPeriod('какая сумма доходов за ноябрь?', 'income', '2026-11-01', '2026-12-01');
  expectPeriod('подсчитай доходы за февраль', 'income', '2025-02-01', '2025-03-01',
    { ...baseline, asOf:'2026-01-15T10:00:00.000Z' });
  // A named month resolved to the latest *start*: current month isn't last year's value.
  assert.equal(result('доходы за декабрь').status, 'unresolved');
});

test('loan payments, principal and costs have distinct registered money metrics',()=>{
  expectPeriod('Покажи выплаты по кредиту за октябрь 2026','loan_payments','2026-10-01','2026-11-01');
  expectPeriod('Сколько выплатил по кредитам за октябрь','loan_payments','2026-10-01','2026-11-01');
  expectPeriod('Посчитай погашение тела кредита за октябрь','loan_principal','2026-10-01','2026-11-01');
  expectPeriod('Покажи затраты по кредиту за октябрь 2026','loan_costs','2026-10-01','2026-11-01');
  expectPeriod('Покажи расходы по кредиту за октябрь','loan_costs','2026-10-01','2026-11-01');
  for(const text of ['Покажи список кредитных платежей за октябрь','Покажи кредитные платежи по категориям за октябрь',
    'Покажи кредитные платежи за октябрь без процентов','Покажи расходы по кредиту за октябрь без страховки'])
    assert.equal(result(text).status,'unresolved',text);
});

test('closed ledger periods compose a named civil day with registered accounting metrics',()=>{
  const from='2026-10-10',until='2026-10-11';
  expectPeriod('Посчитай все списания по кредиту за 10 октября 2026','loan_payments',from,until);
  expectPeriod('Сумма комиссий за 10 октября 2026 года','fees',from,until);
  expectPeriod('Покажи комиссии за октябрь 2026','fees','2026-10-01','2026-11-01');
  expectPeriod('Доходы за 29 февраля 2024 года','income','2024-02-29','2024-03-01');
  expectPeriod('Доходы за 31 декабря 2025','income','2025-12-31','2026-01-01');
  expectPeriod('Сумма доходов за 01 января 2026','income','2026-01-01','2026-01-02');
  const bare='10 октября 2026',source=sample(bare);
  assert.deepEqual(readRecognitionLedgerComparisonPeriod(source,baseline,{id:'comparison-window',start:0,end:bare.length},b()),
   {status:'proved_period',span:{start:0,end:bare.length},period:{start:from,end:until}});
  for(const text of ['Покажи список комиссий за октябрь 2026','Покажи тариф комиссии за октябрь 2026',
    'Покажи комиссии за октябрь 2026 без страховки','Комиссии за 10 октября','Комиссии за 10 октября 26',
    'Комиссии за 31 сентября 2026','Комиссии за 29 февраля 2025','Комиссии за 1января 2026','Комиссии за 10 октября 0000',
    'Комиссии за «10 октября 2026»','Комиссии за 10 октября 2026 годовых','Комиссии за 10 октября 2026 или ноябрь'])
    assert.equal(result(text).status,'unresolved',text);
});

test('fee-role guidance requires both lexical roles at one source-backed expense label and issues no Plan',()=>{
 const text='Покажи комиссии за 10 октября 2026';
 const catalogSource=(source:string,kind:'expense'|'income'='expense',exact=true)=>{
  const frame={requestId:'same-turn',sourceDigest:recognitionDigest(source),basisDigest:recognitionDigest(baseline)};
  const categories=[{id:'banking',name:'Банковские услуги',parentId:null,role:kind},{id:'fee',name:'Комиссии',parentId:'banking',role:kind}];
  const issued=issueRecognitionCatalogSource(frame,source,{catalog:{accounts:[],counterparties:[],categories},
   exactNames:{categories:new Set(exact?['banking','fee']:['banking']),accounts:new Set(),counterparties:new Set()}},b());
  assert.equal(issued.status,'issued');
  return issued.source;
 };
 const source=catalogSource(text);
 const guide=bindRecognitionFeeRoleGuide(source,baseline,b());
 assert.ok(guide);
 assert.deepEqual(guide.roles,['ledger_fee','expense_subcategory']);
 assert.deepEqual(guide.period,{start:'2026-10-10',end:'2026-10-11'});
 assert.equal(text.slice(guide.mention.start,guide.mention.end),'комиссии');
 assert.equal(Object.hasOwn(guide,'node'),false);
 assert.equal(bindRecognitionLedgerQuery(source,baseline,b()).status,'unresolved');
 assert.equal(isRecognitionFeeRoleGuide({...guide},source),false);
 assert.equal(isRecognitionFeeRoleGuide(guide,catalogSource(text)),false);
 for(const source of [sample(text),catalogSource(text,'income'),catalogSource(text,'expense',false),
  catalogSource('Покажи «комиссии» за 10 октября 2026'),catalogSource('Покажи комиссии за 10 октября 2026 без переводов'),
  catalogSource('Покажи комиссии за 10 октября 2026 по Сберу'),catalogSource('Покажи комиссии за 30 февраля 2026'),
  catalogSource('Покажи сумму комиссий за 10 октября 2026')])
  assert.equal(bindRecognitionFeeRoleGuide(source,baseline,b()),null,source.evidence.text);
 retireRecognitionExtractionSource(source);
 assert.equal(isRecognitionFeeRoleGuide(guide,source),false);
});

test('a whole registered bank phrase narrows a named aggregate, not a row list or an account label',()=>{
 for(const [text,bank,metric] of [
  ['Покажи сумму расходов по Т-Банку за октябрь 2026','tbank','expenses'],
  ['Посчитай выплаты по кредиту только по Сберу за октябрь 2026','sber','loan_payments'],
  ['Сумма комиссий по Ozon Банку за октябрь 2026','ozon','fees'],
 ] as const){
  const proof=result(text);
  assert.equal(proof.status,'proven',text);
  assert.deepEqual(proof.node.parameters,{'analysis.metric':metric});
  assert.deepEqual(proof.node.conditions,{rows:{and:[
   {field:'period',op:'eq',value:{start:'2026-10-01',end:'2026-11-01'}},{field:'bank',op:'eq',value:bank}]}});
  assert.equal(proof.obligations.filter(row=>row.atom.role==='ledger_bank_scope').length,1);
 }
 for(const text of ['Покажи расходы по Т-Банку за октябрь','Покажи список комиссий по Т-Банку за октябрь',
   'Сумма расходов по Т-Банку и Сберу за октябрь','Сумма расходов кроме Т-Банка за октябрь',
   'Сумма расходов по неизвестному банку за октябрь','Сумма расходов по Т-Банку за октябрь без возвратов',
   'Сумма расходов по «Т-Банку» за октябрь','Сумма расходов по Т-Банку за октябрь по категориям'])
  assert.equal(result(text).status,'unresolved',text);
 assert.equal(result('Сумма расходов по Т-Банку за октябрь',baseline,[{id:'account-1',name:'Т-Банку',role:'account'}]).status,'unresolved');
});

test('registered flow totals keep monetary roles separate from counts, row lists, labels, and unproved filters',()=>{
  const forms=[
   ['Валовые расходы за октябрь','gross_expenses'],['Сумма возвратов за октябрь','refunds'],
   ['Уменьшение расходов возвратами за октябрь','expense_reductions'],['Компенсации расходов за октябрь','reimbursements'],
   ['доход за вычетом расходов за октябрь','difference'],['Оборот по счету за октябрь','turnover'],
   ['Исходящие собственные переводы за октябрь','own_transfers'],['Сумма неопределённых операций за октябрь','unresolved'],
  ] as const;
  for(const [text,metric] of forms)expectPeriod(text,metric,'2026-10-01','2026-11-01');
  for(const text of ['Сколько возвратов за октябрь','Покажи список возвратов за октябрь',
    'Сколько переводов между своими счетами за октябрь','Оборот по счету друга за октябрь',
    'Возвраты кроме одежды за октябрь','Валовые расходы по категориям за октябрь',
    'Сколько поступило за октябрь','Средний оборот по операциям за октябрь',
    'Покажи некатегоризированные операции за октябрь','Доходы за вычетом расходов и налогов за октябрь'])
    assert.equal(result(text).status,'unresolved',text);
  assert.equal(result('Возвраты за октябрь',baseline,[{id:'one',role:'category',name:'Возвраты'}]).status,'unresolved');
});

test('half-open operation-date periods preserve inclusivity and a single anchored local calendar', () => {
  expectPeriod('итого расходов с 2026-10-01 по 2026-10-14', 'expenses', '2026-10-01', '2026-10-15');
  expectPeriod('доходы с 01.10.2026 до 2026-10-15 не включая', 'income', '2026-10-01', '2026-10-15');
  expectPeriod('доходы с 2026-10-01 до 2026-10-14 включительно', 'income', '2026-10-01', '2026-10-15');
  expectPeriod('сколько заработал за предыдущий месяц?', 'income', '2026-11-01', '2026-12-01');
  expectPeriod('расходы за прошлую неделю', 'expenses', '2026-12-07', '2026-12-14');
  expectPeriod('расходы за прошлый квартал', 'expenses', '2026-07-01', '2026-10-01');
  expectPeriod('расходы за прошлый год', 'expenses', '2025-01-01', '2026-01-01');
  expectPeriod('доходы в прошлом году', 'income', '2025-01-01', '2026-01-01');
  expectPeriod('доходы в предыдущем месяце', 'income', '2026-11-01', '2026-12-01');
  expectPeriod('расходы за предыдущую неделю', 'expenses', '2026-12-07', '2026-12-14');
  expectPeriod('расходы вчера', 'expenses', '2026-12-18', '2026-12-19',
    { ...baseline, asOf:'2026-12-18T22:30:00.000Z' });
  for (const [q, timezone] of [['доходы за 2011-12-29','Pacific/Apia'], ['доходы за 2011-12-30','Pacific/Apia'],
    ['доходы за 2026-11-01','America/Havana']] as const) {
    assert.deepEqual(result(q, { ...baseline, timezone }), { status:'unresolved', reason:'ambiguous_ledger_calendar_boundary' });
  }
});

test('completed calendar months preserve an authorized local anchor, an exact count and the entire source date role',()=>{
  for(const [text,from,until] of [
    ['Расходы за прошлый календарный месяц','2026-11-01','2026-12-01'],
    ['Сколько потратил за предыдущий календарный месяц?','2026-11-01','2026-12-01'],
    ['Покажи сумму расходов в предыдущем календарном месяце','2026-11-01','2026-12-01'],
    ['Расходы за последние 3 полных месяца','2026-09-01','2026-12-01'],
    ['Сколько потратил за последние три полных месяца?','2026-09-01','2026-12-01'],
    ['Покажи сумму расходов за три завершившихся календарных месяца','2026-09-01','2026-12-01'],
    ['Расходы за последние два полных календарных месяца','2026-10-01','2026-12-01'],
    ['Расходы за пять закрытых календарных месяцев','2026-07-01','2026-12-01'],
    ['Расходы за последние двадцать один полный месяц','2025-03-01','2026-12-01'],
    ['Расходы за предыдущие двенадцать закончившихся календарных месяцев','2025-12-01','2026-12-01'],
  ] as const){
    expectPeriod(text,'expenses',from,until);
    const proof=result(text);assert.equal(proof.status,'proven');
    const obligation=proof.obligations.find(o=>o.id==='period')!;
    assert.equal(text.slice(obligation.start,obligation.end),text.slice(text.search(/ (?:за|в) /u)+1).replace(/\?$/u,''));
  }
  expectPeriod('Доходы за последние 2 полных месяца','income','2024-01-01','2024-03-01',
    {...baseline,asOf:'2024-02-29T22:30:00Z'});
  expectPeriod('Доходы за предыдущий календарный месяц','income','2026-12-01','2027-01-01',
    {...baseline,asOf:'2026-12-31T21:00:00Z'});
  expectPeriod('Доходы за предыдущий календарный месяц','income','2026-11-01','2026-12-01',
    {...baseline,asOf:'2026-12-31T21:00:00Z',timezone:'Etc/UTC'});
  const period='за последние три полных месяца',source=sample(period);
  const a=readRecognitionLedgerComparisonPeriod(source,baseline,{id:'comparison-window',start:0,end:period.length},b());
  assert.equal(a.status,'proved_period');assert.deepEqual(a.period,{start:'2026-09-01',end:'2026-12-01'});
});
test('completed month recognition never guesses an open day, a malformed count or a different request intent',()=>{
  for(const q of [
    'Покажи расходы за прошлый календарный месяц','Покажи расходы за три завершившихся календарных месяца',
    'Сколько потратил сегодня?','Расходы за эту неделю','Доходы за последние 3 месяца',
    'Расходы за последние 90 дней, включая сегодня','Расходы за этот полный календарный месяц',
    'Расходы за 3 полных месяца','Расходы за последние 3 полных месяца, включая сегодня',
    'Расходы за последние 3 полных месяца только по продуктам','Расходы за последние 3 полных месяца и ноябрь 2026',
    'Расходы за последние 3 полных месяца без возвратов','Расходы за последние 3 полных месяца за ноябрь',
    'Расходы за последние 0 полных месяцев','Расходы за последние 121 полный месяц','Расходы за последние -3 полных месяца',
    'Расходы за последние 3,0 полных месяца','Расходы за последние плюс три полных месяца',
    'Расходы за последние три целых ноль десятых полных месяца','Расходы за последние два три полных месяца',
    'Расходы за последние полтора полных месяца','Расходы за последние 3–4 полных месяца',
    'Расходы за «последние три полных месяца»','Расходы за последние 3 полных месяца? Или за вчера?',
    'Расходы за последний 3 полный месяц','Расходы за последние 3 полных месяцев','Расходы за три завершившихся месяца',
    'Расходы за 3 завершившыхся календарных месяца','Расходы в прошлый календарный месяц',
  ])assert.equal(result(q).status,'unresolved',q);
  const query='Расходы за последние 3 полных месяца';
  assert.equal(result(query,{...baseline,globalRevision:2}).status,'unresolved');
  assert.equal(result(query,{...baseline,asOf:'0001-02-21T00:00:00Z'}).status,'unresolved');
  assert.equal(result(query,baseline,[{id:'owner-account',name:'Последние 3 полных месяца',role:'account'}]).status,'unresolved');
});

test('partial, non-amount, filtered, grouped, mixed or competing source meanings have no executable node', () => {
  for (const q of ['какое количество расходов за октябрь', 'список расходов за октябрь', 'покажи расходы за октябрь',
    'расходы за октябрь и доходы за ноябрь', 'расходы и доходы за октябрь', 'расходы за октябрь и ноябрь',
    'доходы за 2026-02-30', 'расходы за 20/10/26', 'расходы с 2026-10-01 до 2026-10-15',
    'расходы за октябрь 2026 в год', 'расходы за октябрь 2026 лет',
    'расходы с 2026-10-01 по 2026-10-15 не включая', 'расходы за октябрь 2027', 'расходы за декабрь',
    'сколько расходов за октябрь?', 'сколько доходов за октябрь?', 'сколько трат за октябрь?',
    'сколько всего расходов за октябрь?', 'проанализируй расходы за октябрь', 'проанализируй сумму расходов за октябрь',
    'доходы в прошлые недели', 'доходы за прошлые года', 'доходы за предыдущие лет', 'доходы за прошлый недели',
    'доходы за предыдущую месяц', 'доходы за прошлом месяце', 'расходы в прошлый год',
    'расходы в вчера', 'расходы за за вчера',
    'сравни расходы за октябрь', 'не считай расходы за октябрь', 'не расходы за октябрь',
    'расходы за октябрь без возвратов', 'расходы по бюджету за октябрь', 'доход за вычетом расходов и комиссий за октябрь',
    'вычисли траты за октябрь с карты', 'расходы за октябрь по категориям', 'расходы за октябрь, а теперь кредиты',
    '«расходы» за октябрь', '(расходы за октябрь)', 'расходы за октябрь 2026 27']) {
    assert.equal(result(q).status, 'unresolved', q);
  }
  assert.equal(result('расходы за октябрь', { ...baseline, globalRevision:1 }).status, 'unresolved');
  assert.equal(result('расходы за октябрь', baseline, [{ id:'known', name:'Октябрь', role:'account' }]).status, 'unresolved');
});

test('a proved C04 report output choice has a current source and no executable meaning or pending slot',()=>{
 const yes=[
  ['Покажи расходы за октябрь 2026','expenses','2026-10-01','2026-11-01'],
  ['Покажи доходы за вчера','income','2026-12-17','2026-12-18'],
  ['Покажи траты за предыдущий календарный месяц','expenses','2026-11-01','2026-12-01'],
  ['Покажи доход за 10 октября 2026 года','income','2026-10-10','2026-10-11'],
  ['Покажи расходы с 2026-10-01 по 2026-10-14','expenses','2026-10-01','2026-10-15'],
 ] as const;
 const guide=(q:string,basis=baseline)=>bindRecognitionLedgerOutputChoice(sample(q,basis),basis,b());
 for(const [q,metric,start,end] of yes){
  const source=sample(q),p=bindRecognitionLedgerOutputChoice(source,baseline,b());assert.ok(p,q);
  assert.deepEqual(p.period,{start,end});assert.equal(p.metric,metric);
  assert.equal(q.slice(p.operator.start,p.operator.end),'Покажи');
  assert.ok(isRecognitionLedgerOutputChoice(p,source));
  assert.ok(!isRecognitionLedgerOutputChoice({...p},source));
  assert.ok(!isRecognitionLedgerOutputChoice(p,sample(q)));
  assert.match(recognitionLedgerOutputChoiceQuestion(p),/общая сумма .* или список операций\?/u);
  assert.equal(result(q).status,'unresolved',q);
  assert.equal(Object.hasOwn(p,'node'),false);assert.equal(Object.hasOwn(p,'pendingClarification'),false);
  assert.equal(bindRecognitionLedgerOutputChoice(source,{...baseline,dataRevision:'1'},b()),null);
 }
 for(const q of [
  'Доходы за ноябрь 2026','Покажи сумму расходов за октябрь 2026','Покажи список операций за октябрь 2026',
  'Покажи количество расходов за октябрь 2026','Посчитай доходы за октябрь 2026','Покажи расходы за декабрь 2026',
  'Покажи расходы за 31 сентября 2026','Покажи расходы за ноябрь 2026 по магазинам','Покажи расходы по Т-Банку за ноябрь 2026',
  'Покажи расходы за октябрь 2026 без возвратов','Покажи доходы и расходы за октябрь 2026','Покажи расходы или список за октябрь 2026',
  'Покажи чужие расходы за октябрь 2026','Покажи расходы за октябрь 2026; продай','Покажи расходы за «октябрь 2026»',
  'Покажи\nрасходы за октябрь 2026','Покажи расходы','Первый вариант','Сумму','А теперь по магазинам?',
 ])assert.equal(guide(q),null,q);
 const q=yes[0][0];
 assert.equal(guide(q,{...baseline,globalRevision:2}),null);
 assert.equal(bindRecognitionLedgerOutputChoice(sample(q,baseline,[{id:'one',name:'Расходы',role:'account'}]),baseline,b()),null);
});

test('independent source witness checks both directions, uses exact frame and rejects stale or altered candidates', () => {
  const source = sample('Расходы за октябрь');
  assert.equal(bindRecognitionLedgerQuery(structuredClone(source), baseline,b()).status,'unresolved');
  assert.equal(bindRecognitionLedgerQuery(source,{ ...baseline, dataRevision:'1' },b()).status,'unresolved');
  const bound = bindRecognitionLedgerQuery(source,baseline,b());
  assert.equal(bound.status,'proven');
  assert.equal(verifyRecognitionLedgerCandidate(bound,{ ...bound.expectedTask, id:'model-id', emit:true },b()),true);
  assert.equal(verifyRecognitionLedgerCandidate(structuredClone(bound),bound.expectedTask,b()),false);
  const mutations: JsonObject[] = [
    { ...bound.expectedTask, parameters: { 'analysis.metric':'income' } },
    { ...bound.expectedTask, conditions: {} }, { ...bound.expectedTask, emit:false },
    { ...bound.expectedTask, operation:'compare' }, { ...bound.expectedTask, presentation:{ format:'table' } },
    { ...bound.expectedTask, conditions: { rows: { field:'period', op:'eq', value:{ start:'2026-10-01',end:'2026-10-31' } } } },
  ];
  for (const candidate of mutations) assert.equal(verifyRecognitionLedgerCandidate(bound,candidate,b()),false);
  retireRecognitionExtractionSource(source);
  assert.equal(verifyRecognitionLedgerCandidate(bound,bound.expectedTask,b()),false);
  assert.equal(bindRecognitionLedgerQuery(sample('Расходы за октябрь'),baseline,b(1)).status,'unresolved');
});

test('period edit preflight does not consult the head for standalone, unsupported or inadmissible inputs', async () => {
  const absent = async () => assert.fail('This turn must not read the conversation head');
  for (const text of ['Расходы за октябрь', 'а расходы за октябрь', 'за октябрь', 'а сравни за октябрь',
    'а теперь за октябрь и ноябрь', 'а если за октябрь', 'а измени за октябрь', 'а теперь за октябрь по счетам',
    'а за декабрь 2026 года', 'а с 2026-10-01 до 2026-10-14', 'а за 2011-12-30']) {
    const basis = text.includes('2011') ? { ...baseline, timezone:'Pacific/Apia' } : baseline;
    const pending = await bindRecognitionLedgerPeriodEdit(sample(text, basis), basis, absent, b());
    assert.equal(pending.status, 'unresolved', text);
  }
  const ordinary = result('Расходы за октябрь');
  assert.equal(ordinary.status, 'proven');
  assert.equal(ordinary.mode,'standalone');
  assert.deepEqual(ordinary.semantic.tasks, [ordinary.expectedTask]);
  assert.ok(Object.isFrozen(ordinary.semantic.tasks));
});

test('only an exact store-issued current head can fill the period edit recipe', async () => {
  let accesses = 0;
  for (const text of ['А за сентябрь 2026 года?', 'А за сентябрь?', 'А теперь за предыдущий месяц.',
    'А теперь пересчитай с 2026-10-01 по 2026-10-14.', 'А за 2026-10-10?']) {
    const source = sample(text);
    assert.deepEqual(await bindRecognitionLedgerPeriodEdit(source, baseline, async () => {
      accesses++;
      // A structurally perfect object from a JSON copy/UI has no recipe authority.
      return Object.freeze({ metric:'income', period:Object.freeze({start:'2025-12-01',end:'2026-01-01'}) });
    }, b()), { status:'unresolved',reason:'unavailable_ledger_head' }, text);
    assert.equal(bindRecognitionLedgerQuery(source,baseline,b()).status,'unresolved');
    assert.equal((await bindRecognitionLedgerPeriodEdit(structuredClone(source), baseline,
      async () => assert.fail('Forged source must fail before reading context'), b())).status,'unresolved');
  }
  assert.equal(accesses, 5);
});

test('a bank-only edit cannot use copied head fields or read history for an unconsumed clause',async()=>{
 let reads=0;
 const fakeHead={metric:'expenses' as const,period:{start:'2026-10-01',end:'2026-11-01'},bankId:'tbank' as const};
 const readHead=async()=>{reads++;return fakeHead;};
 for(const source of ['По Сберу','По всем банкам']){
  const proof=await bindRecognitionLedgerPeriodEdit(sample(source),baseline,readHead,b());
  assert.deepEqual(proof,{status:'unresolved',reason:'unavailable_ledger_head'});
 }
 assert.equal(reads,2);
 for(const source of ['По Сберу и Т-Банку','По Сберу без переводов','По Сберу за октябрь','По «Сберу»','Измени мой банк на Сбер']){
  const proof=await bindRecognitionLedgerPeriodEdit(sample(source),baseline,readHead,b());
  assert.equal(proof.status,'unresolved',source);
 }
 assert.equal(reads,2);
});

test('two segment proofs retain original absolute UTF-16 spans, disjoint IDs and source authority', () => {
  const text = '💰; Доходы за октябрь и отдельно расходы за ноябрь.';
  const source = sample(text), first = { start:text.indexOf('Доходы'), end:text.indexOf(' и отдельно'), id:'t1' };
  const last = { start:text.indexOf('расходы'), end:text.length, id:'t2' };
  const ranges = [first, last];
  for (const [i, segment] of ranges.entries()) {
    const proof = bindRecognitionLedgerQuery(source,baseline,b(),segment);
    assert.equal(proof.status,'proven');
    assert.equal(proof.node.id,segment.id);
    assert.equal(proof.expectedTask.id,segment.id);
    assert.deepEqual(proof.semantic.tasks,[proof.expectedTask]);
    assert.deepEqual(proof.node.parameters, { 'analysis.metric':i ? 'expenses':'income' });
    assert.equal(proof.frame.sourceDigest,recognitionDigest(text));
    assert.deepEqual(proof.obligations.map(o => o.id),
      ['intent','subject','operation','metric','period'].map(k => segment.id+':'+k));
    for (const o of proof.obligations) {
      assert.equal(o.atom.branch,segment.id);
      assert.ok(o.start>=segment.start && o.end<=segment.end && o.start<o.end);
    }
    const metric = proof.obligations.find(o => o.id===segment.id+':metric')!;
    assert.equal(text.slice(metric.start,metric.end),i?'расходы':'Доходы');
    const period = proof.obligations.find(o => o.id===segment.id+':period')!;
    assert.equal(text.slice(period.start,period.end),i?'за ноябрь':'за октябрь');
    assert.equal(verifyRecognitionLedgerCandidate(proof,{...proof.expectedTask,emit:true},b()),true);
    assert.equal(verifyRecognitionLedgerCandidate(proof,{...proof.expectedTask,id:ranges[1-i]!.id},b()),false);
    assert.equal(verifyRecognitionLedgerCandidate(proof,{...proof.expectedTask,conditions:{}},b()),false);
  }
  assert.equal(bindRecognitionLedgerQuery(source,baseline,b()).status,'unresolved');
  assert.equal(bindRecognitionLedgerQuery(structuredClone(source),baseline,b(),last).status,'unresolved');
  const bound = bindRecognitionLedgerQuery(source,baseline,b(),first);
  assert.equal(bound.status,'proven');
  retireRecognitionExtractionSource(source);
  assert.equal(verifyRecognitionLedgerCandidate(bound,bound.expectedTask,b()),false);
  assert.equal(bindRecognitionLedgerQuery(source,baseline,b(),first).status,'unresolved');
});

test('segment boundaries never split source evidence or discard modifiers inside a selected clause', () => {
  const text='💰; Доходы за ноябрь без возвратов';
  const source=sample(text), start=text.indexOf('Доходы'), end=text.length;
  for (const range of [
    {start,end}, {start:1,end:3}, {start:start+1,end}, {start,end:text.indexOf('ноябрь')+3},
    {start:-1,end}, {start:0.5,end}, {start:end,end}, {start,end:end+1}, {start,end:NaN}
  ]) assert.equal(bindRecognitionLedgerQuery(source,baseline,b(),{...range,id:'t1'}).status,'unresolved');
  assert.deepEqual(bindRecognitionLedgerQuery(source,baseline,b(),{start:1,end:3,id:'t1'}),
    {status:'unresolved',reason:'invalid_ledger_segment'});
  const q='расходы за октябрь', src=sample(q);
  for (const id of ['', 'h1', '_ctx2', '@0', 'a:b', 't2\n', 'x'.repeat(129)]) {
    assert.equal(bindRecognitionLedgerQuery(src,baseline,b(),{start:0,end:q.length,id}).status,'unresolved',id);
  }
  for(const [text,start,end,entities] of [
    ['(расходы за октябрь)',1,1+q.length,[]], ['«расходы за октябрь»',1,1+q.length,[]],
    // An individually valid clause cannot chop off an overlapping authorized entity name.
    ['метка расходы за октябрь',6,24,[{id:'one',role:'account',name:'метка расходы'}]],
    ['А за октябрь',0,12,[]],
  ] as const) {
    const src=sample(text,baseline,[...entities]);
    assert.equal(bindRecognitionLedgerQuery(src,baseline,b(),{id:'t1',start,end}).status,'unresolved',text);
  }
});

test('ordered comparison binds exact source periods, hidden producers and two distinct typed edges', async () => {
  const { bindRecognitionLedgerComparison }=await import('../src/analyzer-recognition-ledger-comparison.ts');
  for(const [text,periods] of [
    ['Сравни доходы за октябрь 2026 года и ноябрь 2026 года?', [{start:'2026-10-01',end:'2026-11-01'},{start:'2026-11-01',end:'2026-12-01'}]],
    ['Сопоставь расходы за предыдущий месяц с 2026-10-01', [{start:'2026-11-01',end:'2026-12-01'},{start:'2026-10-01',end:'2026-10-02'}]],
    ['Сравни затраты по кредиту за октябрь 2026 и ноябрь 2026', [{start:'2026-10-01',end:'2026-11-01'},{start:'2026-11-01',end:'2026-12-01'}]],
    ['Сравни сумму доходов с 2026-09-11 по 2026-09-23 и с 2026-10-11 до 2026-10-24 не включая',
     [{start:'2026-09-11',end:'2026-09-24'},{start:'2026-10-11',end:'2026-10-24'}]],
  ] as const){
    const src=sample(text), p=bindRecognitionLedgerComparison(src,baseline,b());
    assert.equal(p.status,'proven',JSON.stringify({text,p}));
    assert.deepEqual(p.periods,periods);
    assert.deepEqual(p.nodes.map(n=>[n.operation,n.visible]),[['sum',false],['sum',false],['compare',true]]);
    assert.deepEqual(p.semantic.tasks.map(t=>t.emit),[false,false,undefined]);
    assert.deepEqual(p.bindings.map(e=>[e.producer,e.consumer,e.output,...e.path]),
      [['cmp-left','cmp','report.total','inputs','comparison.values',0],['cmp-right','cmp','report.total','inputs','comparison.values',1]]);
    assert.equal(bindRecognitionLedgerComparison(structuredClone(src),baseline,b()).status,'unresolved');
    retireRecognitionExtractionSource(src);
    assert.equal(bindRecognitionLedgerComparison(src,baseline,b()).status,'unresolved');
  }
  for(const text of ['Сравни доходы за октябрь и ноябрь 2026','Сравни доходы за октябрь 2026 и ноябрь',
    'Сравни доходы за ноябрь 2026 и за ноябрь 2026','Сравни доходы за ноябрь 2026 и декабрь 2026',
    'Сравни доходы за октябрь 2026 или ноябрь 2026','Сравни доходы за октябрь 2026 и расходы за ноябрь 2026',
    'Сравни доходы за октябрь 2026 и ноябрь 2026 и сентябрь 2026','Не сравни доходы за октябрь 2026 и ноябрь 2026',
    'Сравни расходы за октябрь 2026 и ноябрь 2026, без комиссий','Сравни доходы за октябрь 2026 и ноябрь 2026 с карты',
    'Что выгоднее: доходы за октябрь 2026 и ноябрь 2026?','Сравни «доходы за октябрь 2026» и ноябрь 2026',
    'Сравни доходы с 2026-10-01 по 2026-11-02 и ноябрь 2026']) {
    assert.equal(bindRecognitionLedgerComparison(sample(text),baseline,b()).status,'unresolved',text);
  }
  const q='Сравни доходы за октябрь 2026 и ноябрь 2026';
  assert.equal(bindRecognitionLedgerComparison(sample(q,baseline,[{id:'oct',name:'октябрь',role:'account'}]),baseline,b()).status,'unresolved');
  const restricted={...baseline,globalRevision:2,globalScope:'restricted',globalSnapshotDigest:'9'.repeat(64)};
  assert.equal(bindRecognitionLedgerComparison(sample(q,restricted),restricted,b()).status,'unresolved');
});

test('category display binding preserves exact issued period, one plural group dimension and registered sum',()=>{
 for(const text of ['Расходы по категориям за октябрь 2026 года','Покажи расходы за октябрь 2026 по категориям',
   'Доходы с 2026-09-11 по 2026-09-23 по категориям','Сумма трат по категориям за прошлый месяц?']){
  const src=sample(text), p=bindRecognitionLedgerQuery(src,baseline,b());
  assert.equal(p.status,'proven',JSON.stringify({p,text}));
  assert.equal(p.mode,'category_groups');
  assert.equal(p.node.operation,'sum');
  assert.equal(p.node.parameters?.['analysis.grouping'],'category');
  assert.deepEqual(p.node.requestedOutputs,['result.display']);
  const group=p.obligations.find(o=>o.atom.role==='partition_by_category');
  assert.ok(group);assert.equal(text.slice(group.start,group.end).toLowerCase(),'по категориям');
  assert.equal(verifyRecognitionLedgerCandidate(p,p.expectedTask,b()),true);
  assert.equal(verifyRecognitionLedgerCandidate(p,{...p.expectedTask,parameters:{...p.node.parameters,'analysis.grouping':'account'}},b()),false);
 }
 for(const text of ['Расходы за октябрь по категориям','Расходы по категории за октябрь 2026',
   'Список расходов по категориям за октябрь 2026','Расходы по категориям до конца декабря 2026',
   'Расходы за октябрь 2026 по категориям и по счетам','Расходы по категориям за октябрь 2026 по категориям',
   'Расходы по категориям за октябрь 2026 на карте','Расходы за октябрь 2026 по категориям выше 200 рублей',
   'Сравни расходы за август 2026 и октябрь 2026 по категориям','А теперь по категориям за октябрь 2026',
   'Средние расходы за календарный день за октябрь 2026 по категориям','Расходы за будущее по категориям']){
  assert.equal(bindRecognitionLedgerQuery(sample(text),baseline,b()).status,'unresolved',text);
 }
});

test('category projection refuses truncated, reordered, ambiguously named or financially inconsistent result sets',async()=>{
 const {verifiedCategoryLedgerDisplay}=await import('../src/analyzer-recognition-ledger-category.ts');
 const extent={from:'2026-10-01',through:'2026-10-31'}, one='00000000-0000-0000-0000-000000000001',
   two='00000000-0000-0000-0000-000000000002', zero='00000000-0000-0000-0000-000000000003';
 const pt=(key:string,label:string,amount:string)=>({key,label,values:{expenses:amount},previousFilter:null,
   filter:{...extent,metric:'expenses',categoryIds:[key]}});
 const raw={query:{name:'query_finances',metric:'expenses',grouping:'category',comparison:'none',filter:extent,options:{topN:50}},
   analysis:{statistic:'sum',unit:'money',value:'600',sum:'600',count:3},
   result:{filter:extent,comparisonFilter:null,groupCount:3,totals:{expenses:'600'},points:[
     pt(one,'Такси','300'),pt(two,'Кафе','300'),pt(zero,'Исключённые траты','0'),
   ]}};
 const check=(v:unknown)=>verifiedCategoryLedgerDisplay(v as import('../../../packages/analyzer/src/types.ts').Answer,extent,'reconciled');
 const good=check(raw);assert.ok(good);
 assert.deepEqual(good.display.groups,[{label:'Такси',amountMinor:'300'},{label:'Кафе',amountMinor:'300'}]);
 assert.equal(good.display.totalMinor,'600');
 assert.equal(good.analysis.notes.length,1);assert.match(good.analysis.notes[0]!,/нулевым итогом не показаны/u);
 for(const mutate of [
  (x:typeof raw)=>{x.result.groupCount=51;},
  (x:typeof raw)=>{x.result.points.reverse();},
  (x:typeof raw)=>{x.result.points[1]!.label='ТАКСИ';},
  (x:typeof raw)=>{x.result.points[1]!.values.expenses='299';},
  (x:typeof raw)=>{x.result.points[1]!.filter.categoryIds=[one];},
  (x:typeof raw)=>{x.result.points[1]!.label='Корм'+String.fromCharCode(10)+'кошкам';},
 ]){
  const copy=structuredClone(raw);mutate(copy);assert.equal(check(copy),null);
 }
});

test('a category-to-merchant source is a whole report, not any displayed monetary number',()=>{
 for(const yes of ['А по магазинам?','Разбей тот же отчёт по магазинам','Сгруппируйте этот итог по мерчантам'])
  assert.equal(ledgerMerchantRegroupWholeReport(yes),true,yes);
 for(const no of ['Покажи эту сумму по магазинам','Разбей ту же сумму по магазинам','Разбей тот же отчёт только по магазину А',
  'А по магазинам без Такси','А по магазинам после 23 часов','А по магазинам за ноябрь 2026'])
  assert.equal(ledgerMerchantRegroupWholeReport(no),false,no);
 assert.ok(ledgerMerchantRegroupSource('Разбей ту же сумму по магазинам'),'still valid when the parent is a single scalar total');
});

test('the category parent accepts exactly a verified singleton partition with scoped source lineage',()=>{
 const period={start:'2025-03-01',end:'2025-04-01'},range={from:'2025-03-01',through:'2025-03-31'};
 const query=readCapability.parse({name:'query_finances',grouping:'category',comparison:'none',metric:'income',filter:range,options:{topN:50}});
 const categoryGroups={version:'cashneuro-category-ledger-display/1',metric:'income',unit:'RUB',totalMinor:'2400',
  groups:[{label:'Премия',amountMinor:'1450'},{label:'Кэшбэк',amountMinor:'950'}],sourceCoverage:'unverified',coverageBasis:'declared_source_dates'} as const;
 const analysis={version:'cashneuro-analysis/1',statistic:'sum',unit:'money',value:'2400',sum:'2400',count:2,
  mean:null,median:null,minimum:null,maximum:null,notes:['Показаны только сохранённые операции по датам источника. Группы с нулевым итогом не показаны. Полнота выписок в часовом поясе профиля не подтверждена.']} as const;
 const stamps={basisDigest:'cert-basis',generation:'gen',dataRevision:'4',accessRevision:'1',computedAt:'2026-03-10T00:00:00Z',
  registryHash:recognitionWire.registryHash,transactionsDigest:recognitionDigest(['known-link-dependency']),statementFilesDigest:recognitionDigest([])};
 const answer:Answer={registryVersion,mode:'deterministic',text:'Отчёт по категориям',query,analysis:{...analysis,notes:[...analysis.notes]},
  categoryGroups,generation:stamps.generation,revision:stamps.dataRevision,computedAt:stamps.computedAt};
 const id='source-group',key='result.display',planDigest='test-plan';
 const node={id,action:'compute',subject:'report',operation:'sum',visible:true,proof:'true' as const,requestedOutputs:[key],
  parameters:{'analysis.metric':'income','analysis.grouping':'category'},conditions:{rows:{field:'period',op:'eq',value:period}}};
 const fact={quality:'partial' as const,value:{display:JSON.parse(JSON.stringify(categoryGroups)),analysis:answer.analysis!,query},
  type:'display_result',role:'display',referenceEligible:false,basisDigest:stamps.basisDigest,producer:id,output:key,
  provenance:{locator:'ledger_category_period_sum',owner:'ledger',scope:'known_workspace_accounts',source:'workspace_ledger',flow:'category_period_totals',
   unit:'RUB',encoding:'minor_integer_string',metric:'income',period,queryDigest:recognitionDigest(query),coverage:{...range,status:'unverified'},
   basisDigest:stamps.basisDigest,planDigest,registryHash:stamps.registryHash,stepId:id,dataRevision:stamps.dataRevision,
   accessRevision:stamps.accessRevision,dependencyDigest:stamps.transactionsDigest}};
 const root={id,status:'partial',outputs:[{key,fact}]},outcome={id:'category',status:'semantic_ready' as const,nodes:[node]};
 const execution={status:'partial',outputs:[root],nodeStates:[[id,'partial'] as [string,string]],metrics:{invocations:1,materializations:0}};
 const staged:NextRecognitionStaged={planDigest,outcomes:[outcome],execution};
 const prove=(s=staged,a=answer,status='partial',stamp=stamps)=>ledgerCategoryRegroupParent(s,a,status,stamp);
 assert.deepEqual(prove(),{metric:'income',period,merchantRegroup:{
  partitionDigest:ledgerMerchantPopulation('partial','unverified','2400',2),transactionsDigest:stamps.transactionsDigest,
  statementFilesDigest:stamps.statementFilesDigest,fromCategoryReport:true}});
 assert.equal(prove(staged,answer,'ok'),null);
 assert.equal(prove(staged,answer,'partial',{...stamps,dataRevision:'5'}),null);
 assert.equal(prove(staged,answer,'partial',{...stamps,transactionsDigest:'other'}),null);
 assert.equal(prove(staged,{...answer,revision:'3'}),null);
 assert.equal(prove(staged,{...answer,categoryGroups:undefined}),null);
 assert.equal(prove(staged,{...answer,report:{} as never}),null);
 const narrowed={...node,conditions:{rows:{and:[node.conditions.rows,{field:'bank',op:'eq',value:'tbank'}]}}};
 assert.equal(prove({...staged,outcomes:[{...outcome,nodes:[narrowed]}]}),null);
 assert.equal(prove({...staged,outcomes:[outcome,outcome]}),null);
 const changes:JsonObject[]=[{locator:'ledger_merchant_period_sum'},{metric:'expenses'},{period:{...period,end:'2025-04-02'}},
  {bankId:'tbank'},{dependencyDigest:'other'}];
 for(const changed of changes){
  assert.equal(prove({...staged,execution:{...execution,outputs:[{...root,outputs:[{
   key,fact:{...fact,provenance:{...fact.provenance,...changed}}}]}]}}),null);
 }
});

test('credit accounting comparison binds a declared pair, one period and no implicit setting edit',async()=>{
 const {bindRecognitionLoanModes}=await import('../src/analyzer-recognition-loan-modes.ts');
 for(const q of [
   'Сравни денежный и экономический режимы учёта кредита за октябрь 2026 года',
   'Сопоставь кредитные платежи в экономическом и кассовом режимах с 2026-10-01 по 2026-10-31',
   'Покажи разные результаты в двух режимах учёта кредита за октябрь 2026',
   'Сравни расходы по кредиту при двух режимах учёта за октябрь 2026',
 ]){
  const src=sample(q), r=bindRecognitionLoanModes(src,baseline,b());
  assert.equal(r.status,'proven',JSON.stringify({q,r}));
  assert.deepEqual(r.period,{start:'2026-10-01',end:'2026-11-01'});
  assert.equal(r.node.operation,'loan_modes');assert.deepEqual(r.node.requestedOutputs,['result.display']);
  const date=r.obligations.find(o=>o.id==='period');assert.ok(date);
  assert.deepEqual(r.expectedTask.parameters,{'analysis.periods':[q.slice(date.start,date.end)],'analysis.target':'compare'});
  assert.equal(bindRecognitionLoanModes(structuredClone(src),baseline,b()).status,'unresolved');
 }
 for(const q of [
   'Установи экономический режим учёта кредита за октябрь 2026',
   'Покажи экономический режим учёта кредита за октябрь 2026',
   'Покажи два режима учёта кредита за октябрь 2026',
   'Сравни кассовый и денежный режимы учёта кредита за октябрь 2026',
   'Сравни кассовый или экономический режимы учёта кредита за октябрь 2026',
   'Сравни кредитные платежи в денежном и экономическом режимах за октябрь',
   'Сравни кредитные платежи в денежном и экономическом режимах за октябрь 2026 только по Сберу',
   'Сравни кредитные платежи в денежном и экономическом режимах за декабрь 2026',
   'Сравни расходы по кредиту при двух режимах учёта за октябрь 2026 и измени настройку',
   'Не сравни расходы по кредиту при двух режимах учёта за октябрь 2026',
 ]){
  assert.equal(bindRecognitionLoanModes(sample(q),baseline,b()).status,'unresolved',q);
 }
});

test('credit accounting routes share stable caption and signed currency formatting without claiming coverage',async()=>{
 const {renderCreditModeAmounts}=await import('../src/analyzer-credit-mode-facts.ts');
 const amounts={payments:'12345',cashflow:'80',economic:'210',difference:'-130',principal:'0',unresolved:'480'};
 const rendered=renderCreditModeAmounts(amounts);
 assert.match(rendered,/^Кредитные платежи в выбранной области: 123,45 ₽\./u);
 assert.match(rendered,/Разница расходов: −1,30 ₽\./u);
 assert.match(rendered,/Неопределённые части в экономическом режиме: 4,80 ₽\.$/u);
 assert.doesNotMatch(rendered,/полнота|подтверждено|выписк/iu);
 assert.equal(rendered,renderCreditModeAmounts({payments:12345n,cashflow:80n,economic:210n,difference:-130n,principal:0n,unresolved:480n}));
});

test('ledger C04 shares complete civil windows, exact day coverage and previous complete month without opening cross-year guesses',()=>{
 expectPeriod('С 1 по 3 октября включительно: сколько потратил?', 'expenses','2026-10-01','2026-10-04');
 expectPeriod('Расходы с 4 по 5 октября включительно.','expenses','2026-10-04','2026-10-06');
 expectPeriod('Расходы за 1–3 окт. 2025','expenses','2025-10-01','2025-10-04');
 expectPeriod('Расходы за 1–3 октября 2025 года','expenses','2025-10-01','2025-10-04');
 expectPeriod('Расходы со 2 по 29 февраля 2024 года','expenses','2024-02-02','2024-03-01');
 expectPeriod('Мои расходы за прошлый полный месяц.','expenses','2026-11-01','2026-12-01');
 expectPeriod('Траты в прошлом полном календарном месяце','expenses','2026-11-01','2026-12-01');
 expectPeriod('Мои расходы за предыдущий полный месяц','expenses','2024-02-01','2024-03-01',
   {...baseline,asOf:'2024-03-01T04:30:00.000Z'});
 for(const q of ['Расходы за 1–32 октября','Расходы с 1 по 29 февраля 2025','Расходы за 4–1 октября',
   'Расходы за 0–3 октября','Расходы за 1–3 октября или 4–5 октября','С 1 по 3 октября: выведи траты с карты',
   'С 1 по 3 октября: не считай расходы','За 1–3 октября: сколько операций?','Расходы за 1—-3 октября',
   'Расходы за 1–3 октября непонятного года','Расходы за 1–3 октября 2025 и 2026','Расходы за прошлый полный день']){
  assert.equal(result(q).status,'unresolved',q);
 }
 assert.equal(result('Расходы за 1–3 октября',baseline,[{id:'foreign',name:'Октября',role:'account'}]).status,'unresolved');
 const noYear='1–3 октября',explicit='1–3 октября 2026 года';
 const scope=(text:string)=>({id:'operand',start:0,end:text.length});
 assert.equal(readRecognitionLedgerComparisonPeriod(sample(noYear),baseline,scope(noYear),b()).status,'unresolved');
 assert.equal(readRecognitionLedgerComparisonPeriod(sample(explicit),baseline,scope(explicit),b()).status,'proved_period');
});

test('whole civil continuation consults only the live issued head; malformed or mixed wording cannot trigger a context read',async()=>{
 for(const q of ['Теперь с 4 по 5 октября','Теперь с 4 по 5 октября 2025 года',
   'А теперь пересчитай с 4 по 5 октября того же года','Теперь за 29–29 февраля']){
  const source=sample(q);let consulted=0;
  const r=await bindRecognitionLedgerPeriodEdit(source,baseline,async()=>{
   consulted++;return {metric:'income',period:{start:'2025-01-01',end:'2025-02-01'}};
  },b());
  assert.deepEqual(r,{status:'unresolved',reason:'unavailable_ledger_head'},q);assert.equal(consulted,1);
 }
 for(const q of ['Теперь с 4 по 5 октября кроме Т-Банка','Теперь с 4 по 3 октября','Теперь с 1 по 31 ноября',
   'Теперь с 4 по 5 октября до 18:00','Теперь с 4 по 5 октября или ноября','Теперь за октябрь',
   'Теперь с 4 по 5 октября неизвестного года','А теперь с 4 по 5 октября, затем переведи денежный итог']){
  const source=sample(q);
  const r=await bindRecognitionLedgerPeriodEdit(source,baseline,async()=>assert.fail('Must not read the previous publication'),b());
  assert.equal(r.status,'unresolved',q);
 }
});

test('a registered merchant grouping is a dimension, not a row list, bank, category or a named merchant',()=>{
 for(const q of ['Покажи расходы за ноябрь 2026 по магазинам.','Доходы по мерчантам за октябрь 2026']){
  const s=sample(q),p=bindRecognitionLedgerQuery(s,baseline,b());assert.equal(p.status,'proven',q);
  assert.equal(p.mode,'merchant_groups');assert.equal(p.node.parameters?.['analysis.grouping'],'merchant');assert.deepEqual(p.node.requestedOutputs,['result.display']);
  assert.ok(verifyRecognitionLedgerCandidate(p,p.expectedTask,b()));
  assert.ok(!verifyRecognitionLedgerCandidate(p,{...p.expectedTask,parameters:{...p.node.parameters,'analysis.grouping':'category'}},b()));
 }
 for(const q of ['Расходы по магазину А за ноябрь 2026','Расходы за ноябрь 2026 по категориям и по магазинам',
  'Покажи покупки за ноябрь 2026 по магазинам','Расходы за ноябрь 2026 по магазинам только Т-Банк',
  'Покажи расходы по магазинам кроме кафе за ноябрь 2026'])assert.equal(result(q).status,'unresolved',q);
});

test('S02 only interprets a personal income noun as a total when the entire owner-period summary is closed',()=>{
 for(const q of ['Какие у меня доходы за октябрь 2026?','Каков мой доход за ноябрь 2026?',
  'Каковы мои доходы за октябрь?','Какой у меня доход за прошлый месяц?']){
  const p=result(q);assert.equal(p.status,'proven',q);assert.equal(p.mode,'owner_income_summary');
  assert.deepEqual(p.node.parameters,{'analysis.metric':'income'});assert.deepEqual(p.node.requestedOutputs,['report.total']);
 }
 for(const q of ['Какие доходы за октябрь 2026','Какие у меня статьи дохода за октябрь 2026',
  'Какие у меня доходы за октябрь 2026 по источникам','Какие у меня расходы за октябрь 2026',
  'Какие у поезда доходы за октябрь 2026','Какие у них доходы за октябрь 2026',
  'Какие у меня поступления за октябрь 2026','Какие у меня доходы по Т-Банку за октябрь 2026',
  'Какие у меня доходы по категориям за октябрь 2026','Какие у меня доходы за декабрь 2027','Какие у меня доходы?'])
  assert.equal(result(q).status,'unresolved',q);
 const q='Какие у меня доходы за октябрь 2026';
 assert.equal(result(q,{...baseline,checkpointHead:'a',checkpointMac:'b'}).status,'unresolved');
 assert.equal(result(q,baseline,[{id:'one',role:'merchant',name:'доходы'}]).status,'unresolved');
});


test('explicit new aggregate behind a discourse marker must independently close the metric and period before reading one head',async()=>{
 for(const q of ['Теперь расходы за октябрь 2026','А теперь сумма доходов за ноябрь 2026 года',
   'Теперь посчитай возвраты за прошлый месяц']){
  let calls=0;
  const r=await bindRecognitionLedgerPeriodEdit(sample(q),baseline,async()=>{
   calls++;return {metric:'income',period:{start:'2025-01-01',end:'2025-02-01'}};
  },b());
  assert.deepEqual(r,{status:'unresolved',reason:'unavailable_fresh_ledger_scope'},q);assert.equal(calls,1);
 }
 for(const q of ['Теперь расходы','Теперь расходы за октябрь','Теперь расходы за октябрь 2026 по магазинам',
   'Теперь не учитывай доходы за октябрь 2026','Теперь расходы по Т-Банку за ноябрь 2026',
   'Теперь «доходы за ноябрь 2026»','Теперь расходы за октябрь 2026 на чужом счете',
   'Теперь расходы за прошлый год и переведи сумму','Теперь расходы за октябрь 2028','Теперь расходы за октябрь 2026 и доходы за ноябрь 2026']){
  const r=await bindRecognitionLedgerPeriodEdit(sample(q),baseline,async()=>assert.fail('Must not fetch old data for '+q),b());
  assert.equal(r.status,'unresolved',q);
 }
});

test('ledger refresh grammar means a fresh same-scope read, not redisplay or a change to the original request',()=>{
 for(const s of ['Обнови этот расчёт.', 'Пересчитай тот же отчёт.', 'А обнови предыдущий отчёт по актуальным данным',
  'Повтори сохранённый анализ с текущими данными','Заново посчитай отчёт']){
  const p=ledgerRefreshSourceSpans(s);assert.ok(p,s);assert.ok(s.slice(p.target.start,p.target.end));
 }
 for(const s of ['Повтори сохранённый анализ','Пересчитай за ноябрь','Обнови расчёт только по Сберу',
  'Что изменилось в расчёте?','Покажи прошлый отчёт','Не пересчитывай отчёт','Обнови отчёт и отправь его',
  'Обнови отчёт по категории «Продукты»']){
  assert.equal(ledgerRefreshSourceSpans(s),null,s);
 }
});

test('same canonical refresh scope advances only the attested data revision and observation time',()=>{
 const parent:JsonObject={ownerId:'owner',generation:'gen',chatId:'chat',chatEpoch:'epoch',accessRevision:'1',erasureRevision:'0',
  globalRevision:2,globalScope:'unfiltered',globalSnapshotDigest:recognitionDigest({}),registryHash:'reg',registryVersion:'v11',
  timezone:'Europe/Moscow',policyVersion:'policy',anchorAt:'anchor',periodStart:'start',certificate:recognitionDigest(null),
  dataRevision:'8',asOf:'2025-11-01T10:00:00.000Z'};
 const fresh={...parent,dataRevision:'9',asOf:'2025-11-02T10:00:00.000Z'};
 assert.equal(ledgerRefreshSameReadBasis(parent,fresh),true);
 assert.equal(ledgerRefreshSameReadBasis(fresh,parent),false);
 for(const [key,val] of [['ownerId','other'],['chatEpoch','other'],['globalRevision',3],['erasureRevision','1'],
  ['accessRevision','2'],['timezone','UTC'],['certificate','model']] as const){
  assert.equal(ledgerRefreshSameReadBasis(parent,{...fresh,[key]:val}),false,key);
 }
});

test('calendar-day expense comparisons independently bind both windows and assign an explicit base',()=>{
 const first={start:'2025-03-02',end:'2025-03-06'},second={start:'2025-03-07',end:'2025-03-19'};
 const head='средние расходы за календарный день с 2025-03-02 по 2025-03-05';
 for(const [text,periods] of [
  ['Сравни '+head+' и с 2025-03-07 по 2025-03-18',[first,second]],
  ['Сопоставь '+head+' относительно периода с 2025-03-07 по 2025-03-18',[second,first]],
 ] as const){
  const issued=sample(text),leaves=bindRecognitionDailyComparison(issued,baseline,b());
  assert.equal(leaves?.length,2,text);
  assert.deepEqual(leaves!.map(p=>p.node.conditions?.rows),periods.map(period=>({field:'period',op:'eq',value:period})));
  assert.match(leaves![0]!.node.id,/base$/u);
  for(const p of leaves!){
   assert.equal(p.node.operation,'mean');assert.deepEqual(p.node.requestedOutputs,['result.display']);
   assert.deepEqual(p.node.parameters,{'analysis.metric':'expenses','analysis.calendarDailyMean':true});
   assert.ok(isIssuedRecognitionDailyComparisonLeaf(p,issued));assert.ok(!isIssuedRecognitionDailyComparisonLeaf(structuredClone(p),issued));
   assert.ok(!JSON.stringify(p.expectedTask).includes('report.total'));
  }
 }
 for(const t of ['Сравни '+head+' и за март','Сравни '+head+' и с 2025-03-04 по 2025-03-09',
  'Сравни '+head+' и за март 2025 только по Сберу','Сравни '+head+' и за 2026-12-18',
  'Сравни '+head+' и расходы за апрель 2025','Сравни '+head+' и за апрель 2025, не считая такси',
  'Сравни '+head+' или за апрель 2025','Сравни '+head+' и за апрель 2025, покажи изменение в процентах',
  'Сравни средний чек за март 2025 и за апрель 2025','Сравни расходы за март 2025 и за апрель 2025',
 ]){
  assert.equal(bindRecognitionDailyComparison(sample(t),baseline,b()),null,t);
 }
 const named=bindRecognitionDailyComparison(sample('Сравни средние расходы за календарный день за октябрь 2026 относительно ноября 2026'),baseline,b());
 assert.deepEqual(named?.[0]?.node.conditions?.rows,{field:'period',op:'eq',value:{start:'2026-11-01',end:'2026-12-01'}});
 const history={...baseline,checkpointHead:'unissued-previous-report',checkpointMac:'unissued-previous-signature'};
 const q='Сравни '+head+' и за апрель 2025';
 assert.equal(bindRecognitionDailyComparison(sample(q,history),history,b()),null);
});

test('merchant continuation requests a partition, never rows, another scope or a fabricated zero',()=>{
 for(const ask of [
  'А теперь по магазинам?','Разбей ту же сумму по магазинам','Покажи по магазинам','А по магазинам?',
  'Сгруппируйте этот итог по мерчантам','Разложи тот же итог по мерчантам',
 ]){
  const found=ledgerMerchantRegroupSource(ask);assert.ok(found,ask);
  assert.match(ask.slice(found.dimension.start,found.dimension.end),/^по\s+(?:магазинам|мерчантам)$/u);
 }
 for(const ask of [
  'по магазинам','Расходы по магазинам','Покажи те же операции по магазинам',
  'А теперь по магазинам Т-Банка?','Покажи по магазинам за ноябрь 2026',
  'Покажи по магазину А','А по магазинам и категориям','Покажи по магазинам и выгрузи операции',
 ])assert.equal(ledgerMerchantRegroupSource(ask),null,ask);
 assert.equal(ledgerMerchantPopulation('partial','unverified','0',0),null);
 assert.equal(ledgerMerchantPopulation('exact','reconciled','10',0),null);
 assert.ok(ledgerMerchantPopulation('exact','reconciled','0',0));
 assert.notEqual(ledgerMerchantPopulation('exact','reconciled','7',2),ledgerMerchantPopulation('exact','reconciled','7',3));
 assert.notEqual(ledgerMerchantPopulation('exact','reconciled','7',2),ledgerMerchantPopulation('partial','unverified','7',2));
});

test('grouped ledger period needs a signed immediate scope and a single closed calendar target, never a copied grouped recipe',async()=>{
 const basis={...baseline,checkpointHead:'dad8c51e-0aaa-4fd7-9c05-31559c7b9da7',checkpointMac:'f'.repeat(64)};
 const scope=Object.freeze({metric:'expenses' as const,period:Object.freeze({start:'2026-09-01',end:'2026-10-01'}),groupedDimension:'category' as const});
 for(const [text,start,end] of [
  ['А теперь за октябрь 2026 года','2026-10-01','2026-11-01'],
  ['А теперь пересчитай с 2026-10-02 по 2026-10-14','2026-10-02','2026-10-15'],
  ['А теперь за сентябрь?','2026-09-01','2026-10-01'],
  ['А теперь в феврале','2026-02-01','2026-03-01'],
  ['А теперь за прошлый месяц','2026-11-01','2026-12-01'],
  ['Теперь за прошлый месяц','2026-11-01','2026-12-01'],
  ['Теперь за предыдущий полный календарный месяц','2026-11-01','2026-12-01'],
  ['Теперь в прошлом календарном месяце','2026-11-01','2026-12-01'],
 ] as const){
  const source=sample(text,basis);
  assert.deepEqual(recognitionGroupedPeriodTarget(source,basis,b()),{start,end});
  assert.equal(recognitionGroupedPeriodTarget(source,{...basis,accessRevision:'1'},b()),null);
  assert.equal((await bindRecognitionLedgerPeriodEdit(source,basis,async()=>scope,b())).status,'unresolved');
 }
 for(const q of ['А теперь за октябрь и ноябрь 2026','А теперь за декабрь','А теперь за декабрь 2026 года','А теперь за 31 ноября 2026',
   'А теперь за сентябрь, сравни с октябрем','А теперь с 1 по 14 сентября','А теперь в этом месяце',
   'А за октябрь 2026 года по магазину А','А теперь за октябрь 2026 без возвратов','А теперь доходы за октябрь 2026 года',
   'А теперь по магазинам','Рассчитай сумму расходов за октябрь 2026 года','За сентябрь','А теперь за «сентябрь»',
   'За прошлый месяц','Теперь за октябрь','Теперь за октябрь 2026','Теперь за прошлую неделю','Теперь за прошлый год',
   'Теперь за прошедшие 2 месяца','Теперь за прошлый месяц и октябрь','Теперь за прошлый месяц, сравни с октябрём',
   'Теперь за прошлый месяц по Т-Банку','Теперь за предыдущий месяц без возвратов','Теперь в этом месяце']){
  const source=sample(q,basis);
  assert.equal(recognitionGroupedPeriodTarget(source,basis,b()),null,q);
 }
 const turnOfYear={...basis,asOf:'2025-12-31T21:15:00.000Z'};
 const turn='А теперь за прошлый месяц';
 assert.deepEqual(recognitionGroupedPeriodTarget(sample(turn,turnOfYear),turnOfYear,b()),{start:'2025-12-01',end:'2026-01-01'});
 const older='А теперь за сентябрь';
 assert.deepEqual(recognitionGroupedPeriodTarget(sample(older,turnOfYear),turnOfYear,b()),{start:'2025-09-01',end:'2025-10-01'});
 const comparison='за сентябрь';
 assert.equal(readRecognitionLedgerComparisonPeriod(sample(comparison,basis),basis,
  {id:'comparison-window',start:0,end:comparison.length},b()).status,'unresolved');
 assert.equal(recognitionGroupedPeriodTarget(sample('А теперь за октябрь 2026 года'),baseline,b()),null);
 const standalone='Теперь за прошлый месяц';
 assert.deepEqual(recognitionGroupedPeriodTarget(sample(standalone,turnOfYear),turnOfYear,b()),{start:'2025-12-01',end:'2026-01-01'});
 assert.equal(recognitionGroupedPeriodTarget(sample(standalone),baseline,b()),null);
 assert.deepEqual(await bindRecognitionLedgerPeriodEdit(sample(standalone),baseline,
  async()=>assert.fail('an unpinned direct month must not read a prior scope'),b()),{status:'unresolved',reason:'unavailable_grouped_period_head'});

});
