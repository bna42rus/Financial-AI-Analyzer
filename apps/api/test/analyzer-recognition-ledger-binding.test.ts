import { strict as assert } from 'node:assert';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { bindRecognitionLedgerPeriodEdit, bindRecognitionLedgerQuery, verifyRecognitionLedgerCandidate } from '../src/analyzer-recognition-ledger-binding.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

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
function expectPeriod(text: string, metric: 'income' | 'expenses', start: string, end: string, basis = baseline) {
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
  expectPeriod('сколько потратили за октябрь', 'expenses', '2026-10-01', '2026-11-01');
  expectPeriod('сколько всего потратила за октябрь', 'expenses', '2026-10-01', '2026-11-01');
  expectPeriod('какая сумма доходов за ноябрь?', 'income', '2026-11-01', '2026-12-01');
  expectPeriod('подсчитай доходы за февраль', 'income', '2025-02-01', '2025-03-01',
    { ...baseline, asOf:'2026-01-15T10:00:00.000Z' });
  // A named month resolved to the latest *start*: current month isn't last year's value.
  assert.equal(result('доходы за декабрь').status, 'unresolved');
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
    'расходы за октябрь без возвратов', 'расходы по бюджету за октябрь', 'доход за вычетом расходов за октябрь',
    'вычисли траты за октябрь с карты', 'расходы за октябрь по категориям', 'расходы за октябрь, а теперь кредиты',
    '«расходы» за октябрь', '(расходы за октябрь)', 'расходы за октябрь 2026 27']) {
    assert.equal(result(q).status, 'unresolved', q);
  }
  assert.equal(result('расходы за октябрь', { ...baseline, globalRevision:1 }).status, 'unresolved');
  assert.equal(result('расходы за октябрь', baseline, [{ id:'known', name:'Октябрь', role:'account' }]).status, 'unresolved');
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
