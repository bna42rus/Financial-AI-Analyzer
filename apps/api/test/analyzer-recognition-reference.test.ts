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
