import { invokeRecognitionCalculator } from '../src/analyzer-recognition-calculators.ts';
import { createHash } from 'node:crypto';
import { issueRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { proposeRecognitionLiteral } from '../src/analyzer-recognition-literal.ts';
import { strict as assert } from 'node:assert';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionScalar } from '../src/analyzer-recognition-reference.ts';

const source: Parameters<typeof bindRecognitionScalar>[0] = {
  verified: true, success: true, accessible: true, knownOutputType: true,
  snapshot: 'snap', accessRevision: 'access', scope: 'accounts',
  producer: 'income', output: 'report.monthly_average', role: 'monthly_income',
  flow: 'monthly_rate', dimension: 'money', currency: 'RUB', actual: true, reconciledMonthly: true, normalizedValue: '3000000',
};
const destination: Parameters<typeof bindRecognitionScalar>[1] = {
  sourceScope: 'accounts', occurrence: 'saving:addition', snapshot: 'snap', accessRevision: 'access',
  executionKey: 'exec:compute:deposit:deposit', variant: 'registered', path: ['deposit.monthlyAddition'],
  branchResolved: true, hypothesis: true, flow: 'monthly_rate', slotFlowProved: true,
};
const witness: Parameters<typeof bindRecognitionScalar>[2] = {
  producer: 'income', output: 'report.monthly_average', consumer: 'saving:addition',
  uniqueBinding: true, explicitBinding: true, provenanceCompatible: true, explicitHypotheticalAssignment: true,
};
const bind = (producer = source, target = destination, proof = witness) =>
  bindRecognitionScalar(producer, target, proof, recognitionWorkBudget(1000, () => 0));

test('scalar materialization requires authorized scope, role, cadence and proven monthly coverage', () => {
  assert.deepEqual(bind(), { status: 'admit_materialization', normalizedValue: '3000000', legacyValue: '30000' });
  assert.equal(bind({ ...source, reconciledMonthly: false }).status, 'reject');
  assert.equal(bind({ ...source, accessRevision: 'previous' }).status, 'reject');
  assert.equal(bind({ ...source, currency: 'USD' }).status, 'reject');
  assert.equal(bind({ ...source, flow: 'period_total' }).status, 'reject');
  assert.equal(bind({ ...source, normalizedValue: '3000000.1' }).status, 'reject');
  assert.equal(bind(source, { ...destination, hypothesis: false }).status, 'reject');
  assert.equal(bind(source, { ...destination, branchResolved: false }).status, 'reject');
  assert.equal(bind(source, destination, { ...witness, explicitHypotheticalAssignment: false }).status, 'reject');
});

test('one-time capital and monthly flows stay distinct through nested calculator paths', () => {
  const principal = { ...destination, executionKey: 'exec:compute:loan:loan', path: ['loan.principal'], flow: 'stock' as const };
  assert.equal(bind(source, principal).status, 'reject');
  for(const flow of ['monthly_rate','daily_rate','week_rate','year_rate'] as const){
    const rate={...source,flow};
    assert.deepEqual(bind(rate,{...principal,flow}),{status:'reject',reason:'schema_cadence'});
  }
  assert.deepEqual(bind({...source,flow:'once_amount'},{...destination,flow:'once_amount'}),{status:'reject',reason:'schema_cadence'});

  const finite = { ...source, flow: 'period_total' as const };
  assert.equal(bind(finite, principal).status, 'admit_materialization');
  assert.equal(bind(finite, { ...principal, sameSourceSchedule: true }).status, 'reject');
  assert.equal(bind({ ...finite, obligationSource: true }, principal).status, 'reject');
  assert.equal(bind({ ...finite, flow: 'once_amount' }, { ...principal,
    path: ['loan.prepayments', 0, 'loan.prepayments.amount'], flow: 'once_amount' }).status, 'admit_materialization');
  assert.equal(bind(finite, { ...principal, path: ['loan.prepayments', 0, 'loan.principal'] }).status, 'reject');
});

test('a same-looking percentage is usable only with the registered basis and occurrence', () => {
  const rate = { ...source, dimension: 'percentage' as const, flow: 'percentage' as const, role: 'deposit.annualRate',
    unit: 'percent_per_year', basis: 'year', normalizedValue: '10' };
  const target = { ...destination, path: ['deposit.annualRate'], basis: 'year' };
  assert.equal(bind(rate, target).status, 'admit_materialization');
  assert.equal(bind({ ...rate, basis: 'income_share' }, target).status, 'reject');
  const alternatives = { ...destination, executionKey: 'exec:compute:savings:savings_alternatives',
    path: ['budget.alternativePercent', 2], basis: 'share' };
  const share = { ...rate, basis: 'share', unit: 'percent' };
  assert.equal(bind(share, alternatives).status, 'admit_materialization');
  assert.equal(bind(share, { ...alternatives, path: ['budget.alternativePercent', 3] }).status, 'reject');
});


function literal(original: string, key = 'loan.principal', options: {
  owner?: string; textOverride?: string; path?: (string | number)[]; stale?: boolean; incomplete?: boolean;
  mode?: 'hypothesis' | 'command' | 'actual'; units?: number; entity?: string; variant?: string; requestId?: string; wrongCatalogue?: boolean; unissued?: boolean;
} = {}) {
  const basisDigest = '9'.repeat(64), requestId = 'turn';
  const frame = { requestId, basisDigest, privateBasis: { neverSerialize: true }, sourceDigest: createHash('sha256').update(JSON.stringify(original)).digest('hex') };
  const makeBudget = () => recognitionWorkBudget(1000, () => 0);
  const issued = issueRecognitionExtractionSource(frame, options.textOverride ?? original, {
    basisDigest: options.wrongCatalogue ? '7'.repeat(64) : basisDigest, complete: !options.incomplete,
    entities: options.entity ? [{ role: 'payee', name: options.entity, id: 'auth-1' }] : [] }, makeBudget());
  if (issued.status !== 'issued') return issued;
  const owner = options.owner ?? 'loan';
  return proposeRecognitionLiteral(options.unissued ? structuredClone(issued.source) : issued.source,
    { frame: { ...frame, requestId: options.requestId ?? requestId,
    basisDigest: options.stale ? '8'.repeat(64) : basisDigest }, executionKey: 'exec:compute:' + owner + ':' + owner,
    variant: options.variant ?? 'registered', path: options.path ?? [key], mode: options.mode ?? 'hypothesis' },
  options.units ? recognitionWorkBudget(1000, () => 0, options.units) : makeBudget());
}

test('explicit registered scalar proposals retain original spans and convert exact RUB to minor once', () => {
  for (const [label, raw, expected, scaled] of [
    ['сумма кредита', 'две тысячи пятьсот', '250000', true],
    ['размер займа', '2 тысячи 500', '250000', true],
    ['размер займа', '1000,01', '100001', false],
    ['тело кредита', '0', '0', false],
    ['сумма кредита', 'полмиллиона', '50000000', true],
  ] as const) {
    const text = '  ' + label + ' : ' + raw + '\u202fрублей ';
    const result = literal(text);
    if (result.status !== 'literal_proposal') assert.fail(result.reason);
    assert.equal(result.normalizedValue, expected);
    assert.equal(result.consumedScale, scaled);
    for (const [field, expectedText] of [['label', label], ['value', raw], ['unit', 'рублей']] as const) {
      const loc: { start: number; end: number } = result.spans[field]; assert.equal(text.slice(loc.start, loc.end), expectedText);
    }
    assert.ok(Object.isFrozen(result.spans.value));
    assert.deepEqual(Object.keys(result.frame).sort(), ['basisDigest', 'requestId', 'sourceDigest']);
  }
});

test('one literal unit is not interchangeable with another dimension, cadence or role', () => {
  const target = { owner: 'deposit' };
  const monthly = literal('ежемесячное пополнение: две тысячи рублей в месяц', 'deposit.monthlyAddition', target);
  assert.equal(monthly.status, 'literal_proposal');
  if (monthly.status === 'literal_proposal') {
    assert.equal(monthly.normalizedValue, '200000'); assert.equal(monthly.legacyValue, '2000');
    assert.equal(monthly.cadence, 'month'); assert.equal(monthly.sourceUnit, 'money_per_month');
  }
  assert.equal(literal('срок кредита: два месяца', 'loan.months').status, 'literal_proposal');
  assert.equal(literal('ставка вклада: десять годовых', 'deposit.annualRate', target).status, 'literal_proposal');
  for (const [text, key, owner] of [
    ['срок кредита: два года', 'loan.months', 'loan'],
    ['процент: 5%', 'loan.annualRate', 'loan'],
    ['ставка вклада: 10 процентов в месяц', 'deposit.annualRate', 'deposit'],
    ['ежемесячное пополнение: две тысячи рублей', 'deposit.monthlyAddition', 'deposit'],
    ['ежемесячное пополнение: две тысячи рублей в год', 'deposit.monthlyAddition', 'deposit'],
    ['сумма кредита: 10 долларов', 'loan.principal', 'loan'],
    ['сумма кредита: 10 рублей в месяц', 'loan.principal', 'loan'],
    ['ставка: 10 годовых', 'deposit.annualRate', 'deposit'],
    ['начальная сумма вклада: 10 рублей', 'loan.principal', 'loan'],
  ]) assert.equal(literal(text!, key!, { owner: owner! }).status, 'unresolved', text);
});

test('a literal fragment cannot grant execution, repair incomplete evidence or bind a different request', () => {
  for (const text of [
    'размер займа: 2 тысячи тысяч рублей', 'размер займа: 12 34 тысячи рублей',
    'размер займа: 2000 тысяч млн рублей', 'размер займа: 1e6 тысяч рублей',
    'размер займа: 2 и 30 рублей', 'размер займа: 500 00 рублей',
    'размер займа: 10-20 рублей', 'размер займа: 01.02 рублей',
    'размер займа: + 2 тысячи рублей', 'размер займа: «10» рублей',
    'размер займа: 100 рублей если выполнится условие', 'не размер займа: 50 рублей',
    'размер займа: 20 тыс.', 'размер займа: 100',
    'размер займа: 1,001 рублей', 'размер займа: 10000000000001 рублей',
  ]) assert.equal(literal(text).status, 'unresolved', text);
  const source = 'размер займа: 100 рублей';
  for (const option of [{ stale: true }, { incomplete: true }, { wrongCatalogue: true }, { unissued: true }, { mode: 'actual' as const },
    { mode: 'command' as const }, { textOverride: 'размер займа: 200 рублей' },
    { requestId: 'old' }, { variant: 'not-registered' }, { path: ['loan.prepayments', 0, 'amount'] },
    { entity: 'размер займа' }, { entity: '100 рублей' }, { units: 1 }]) {
    assert.equal(literal(source, 'loan.principal', option).status, 'unresolved');
  }
});


test('proposed minor units survive the existing registered calculator without scale reapplication', () => {
  // Here the caller supplies the approved branch and payment choice. This checks
  // codec/executor parity, not HTTP routing, whole-turn proof or authorisation.
  const parameters: Record<string, string> = { 'loan.payment': 'annuity' };
  for (const [key, text] of [
    ['loan.principal', 'размер займа: две тысячи 500 рублей'],
    ['loan.annualRate', 'ставка кредита: ноль годовых'],
    ['loan.months', 'срок кредита: один месяц'],
  ] as const) {
    const proposal = literal(text, key);
    if (proposal.status !== 'literal_proposal') assert.fail(proposal.reason);
    parameters[key] = proposal.normalizedValue;
  }
  const result = invokeRecognitionCalculator('exec:compute:loan:loan', 'registered', parameters, recognitionWorkBudget(1000, () => 0));
  if (result.kind !== 'loan') assert.fail('wrong calculator');
  assert.equal(result.principalMinor, '250000'); assert.equal(result.totalPaidMinor, '250000');
  assert.equal(result.interestMinor, '0'); assert.equal(result.months, 1);
});


test('same literal from an older catalog cannot drop the current authorized name alternative', () => {
  const text = 'размер займа: 100 рублей', sourceDigest = createHash('sha256').update(JSON.stringify(text)).digest('hex');
  const currentFrame = { requestId: 'r', basisDigest: 'a'.repeat(64), sourceDigest };
  const oldFrame = { ...currentFrame, basisDigest: 'b'.repeat(64) };
  const budget = recognitionWorkBudget(1000, () => 0);
  const old = issueRecognitionExtractionSource(oldFrame, text, { basisDigest: oldFrame.basisDigest,
    complete: true, entities: [] }, budget);
  const current = issueRecognitionExtractionSource(currentFrame, text, { basisDigest: currentFrame.basisDigest,
    complete: true, entities: [{ id: 'my-account', role: 'account', name: '100 рублей' }] }, budget);
  if (old.status !== 'issued' || current.status !== 'issued') assert.fail('both frozen catalogues are valid');
  const dest = { frame: currentFrame, executionKey: 'exec:compute:loan:loan', variant: 'registered',
    path: ['loan.principal'], mode: 'hypothesis' } as const;
  assert.deepEqual(proposeRecognitionLiteral(old.source, dest, budget), { status: 'unresolved', reason: 'unavailable_basis' });
  assert.deepEqual(proposeRecognitionLiteral(current.source, dest, budget), { status: 'unresolved', reason: 'entity_alternative' });
  const mixed = { frame: current.source.frame, evidence: old.source.evidence };
  assert.deepEqual(proposeRecognitionLiteral(mixed, dest, budget), { status: 'unresolved', reason: 'unissued_source' });
});
