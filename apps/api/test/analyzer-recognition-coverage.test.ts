import { strict as assert } from 'node:assert';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { compareRecognitionCoverage } from '../src/analyzer-recognition-coverage.ts';

const hard = {
  schema: 'pass', registry: 'pass', access: 'pass', roles: 'pass', calendar: 'pass', logic: 'pass',
  dependencies: 'pass', presentation: 'pass', effects: 'pass',
} as const;
const amount = { branch: 'loan', owner: 'loan', kind: 'parameter' as const, path: ['loan.principal'],
  normalized: '10000', role: 'principal', unit: 'RUB', polarity: 'positive' as const, scope: 'scenario' };
const frame = { original: '100 рублей; 100 рублей', grammarComplete: true, model: true, readOnlyInterpretation: true,
  materialAlternative: false, hard, obligations: [{ id: 'one', atom: amount, start: 0, end: 10 },
    { id: 'two', atom: amount, start: 12, end: 22 }], claims: [{ occurrence: 'loan:first', atom: amount, sourceObligations: ['one'] }],
  origins: [], issues: [],
};
const check = (input: Parameters<typeof compareRecognitionCoverage>[0]) =>
  compareRecognitionCoverage(input, recognitionWorkBudget(1000, () => 0));

test('equal numeric values cannot silently cover separate source occurrences or substitute a role', () => {
  assert.deepEqual(check(frame).missing, ['two']);
  const first=frame.claims[0]!;
  assert.equal(check({ ...frame, claims: [{...first, sourceObligations:['one','two']}] }).proof, 'false');
  assert.equal(check({ ...frame, claims: [{...first, sourceObligations:[]}] }).proof, 'false');
  const second={...first,occurrence:'loan:second',sourceObligations:['two']};
  assert.equal(check({ ...frame, claims: [first,second] }).proof, 'true');
  assert.equal(check({ ...frame, claims: [first,{ ...second, atom: { ...amount, role: 'repayment' } }] }).proof, 'false');
});

test('issues need an exact proven scope and block the affected branch', () => {
  const issue = { obligation: 'two', branch: 'loan', quote: '100 рублей' };
  assert.equal(check({ ...frame, issues: [issue] }).proof, 'true');
  assert.deepEqual(check({ ...frame, issues: [issue] }).blocked, ['loan']);
  assert.equal(check({ ...frame, issues: [{ ...issue, branch: 'other' }] }).proof, 'false');
  assert.equal(check({ ...frame, issues: [{ ...issue, quote: 'рублей' }] }).proof, 'false');
});

test('one source occurrence cannot support two claims or be both established and unresolved', () => {
  const first = frame.claims[0]!;
  const independentlySourced = { occurrence: 'loan:second', atom: amount, sourceObligations: ['two'] };
  assert.equal(check({ ...frame, claims: [first, independentlySourced] }).proof, 'true');
  const reused = check({ ...frame, claims: [first, { ...independentlySourced, sourceObligations: ['one', 'two'] }] });
  assert.equal(reused.proof, 'false');
  assert.deepEqual(reused.conflicts, ['loan:second']);
  assert.deepEqual(reused.missing, ['two']);
  const contradiction = check({ ...frame, claims: [first, independentlySourced],
    issues: [{ obligation: 'two', branch: 'loan', quote: '100 рублей' }] });
  assert.equal(contradiction.proof, 'false');
  assert.deepEqual(contradiction.conflicts, ['loan:second']);
});

test('model-only interpretation is limited to semantic claims with every hard obligation proved', () => {
  const claims = [
    frame.claims[0]!,
    { occurrence: 'loan:second', atom:amount, sourceObligations:['two'] },
    { occurrence: 'loan:meaning', atom: { ...amount, kind: 'intent' as const, normalized: 'compare' } },
  ];
  assert.equal(check({ ...frame, claims, grammarComplete: false }).proof, 'model_only');
  assert.equal(check({ ...frame, claims, hard: { ...hard, logic: 'unknown' } }).proof, 'unknown');
  assert.equal(check({ ...frame, claims, readOnlyInterpretation: false }).proof, 'unknown');
  assert.equal(check({ ...frame, claims: [{ ...claims[2]!, atom: amount },claims[0]!,claims[1]!] }).proof, 'unknown');
});
