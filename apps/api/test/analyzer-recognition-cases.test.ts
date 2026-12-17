import { strict as assert } from 'node:assert';
import test from 'node:test';
import {
  lookupRecognitionFamily,
  projectRecognition,
  recognitionOutputTransition,
  verifyRecognitionProjection,
} from '../src/analyzer-recognition-catalogue.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';
import {
  partitionRecognitionReply,
  rebindRecognitionCase,
  recognitionTransitionSlots,
} from '../src/analyzer-recognition-cases.ts';

const basis = { requestId: 'test-turn', sourceDigest: 'question', basisDigest: 'revision', contextDigest: recognitionDigest(null) };
const maxBytes = 262144;
const budget = () => {
  let work = 0;
  return { tick(amount = 1) { work += amount; assert.ok(work <= 65536); } };
};
function projection(candidates: string[], complete = true, cap = maxBytes) {
  const result = projectRecognition({ candidates, complete }, basis, null, cap);
  assert.equal(result.status, 'projection_ready');
  return result.projection;
}

test('projection matches exact handoff payloads and preserves exposed operations and dependency closure', () => {
  const expected: [string[], number, string][] = [
    [['calc:loan'], 2064, '0049f8d46513e511ef56e6198b7ae6ba4e0c9751612e87a76a908cc69bc9edbc'],
    [['calc:fee_tariff'], 1034, '54d24676adb32d1ac3a4c40cd5065b9799375cac7f0d4f3f3d87bd643834728b'],
    [['calc:fee_assessment'], 2223, '33c301a1884045e8acec1753900e26564ebebf4c64d35934a4d36f2a08dd78cb'],
    [['calc:deposit_projection'], 8984, '93d5144516f5ac01d7e5b869c851f6c85442504c68cf0a566efe9c16e8b9b6e7'],
    [['calc:loan', 'family:ledger', 'calc:savings_goal'], 7651, '2872907e04c76268b28b6d196edb13ff8c3d3317112ef7b4baf8489785b7e935'],
    [['calc:cashflow_calendar'], 18803, '9ab0f9451e3899df8b130308a2f5064a683cc0361401f69e7c0ccc164ac3ddd6'],
    [[], 169780, '5a28a23be2e332a66250f770c0418d743b211e1b3480b667c328ec642064c3f0'],
  ];
  for (const [candidates, bytes, digest] of expected) {
    const receipt = projection(candidates);
    assert.equal(Buffer.byteLength(receipt.payload, 'utf8'), bytes);
    assert.equal(receipt.payloadDigest, digest);
  }
  const broadIndex = JSON.parse(projection(['calc:loan'], false).payload).index;
  assert.equal(Object.values<string[]>(broadIndex.computeBySubject).flat().length, 50);
  assert.equal(broadIndex.other.length, 102);
  assert.ok(projection(['calc:cashflow_calendar']).leafCandidates.includes('calc:loan'));
  assert.deepEqual(projection(['calc:fee_tariff'], true, 1034).allowedCases, { 'calc:fee_assessment': ['fee_tariff'] });
  assert.deepEqual(projectRecognition({ candidates: ['calc:fee_tariff'], complete: true }, basis, null, 1033),
    { status: 'projection_limit', bytes: 1034 });
  assert.deepEqual(projectRecognition({ candidates: ['family:public_bank_scenario'], complete: true }, basis, null, maxBytes),
    { status: 'unknown_candidate' });
});

test('projection admission binds the original immutable scope and authorized context', () => {
  const receipt = projection(['calc:fee_tariff']);
  verifyRecognitionProjection(receipt, basis);
  for (const key of ['requestId', 'basisDigest', 'sourceDigest', 'contextDigest'] as const) {
    assert.throws(() => verifyRecognitionProjection(receipt, { ...basis, [key]: 'other' }), /ANALYZER_PROJECTION_MISMATCH/);
  }
  assert.throws(() => verifyRecognitionProjection({ ...receipt, payload: '{}' }, basis), /ANALYZER_PROJECTION_MISMATCH/);
  assert.throws(() => projectRecognition({ candidates: [], complete: false }, basis, { changed: true }, maxBytes),
    /ANALYZER_PROJECTION_MISMATCH/);
  assert.ok(Object.isFrozen(receipt.allowedCases['calc:fee_assessment']));
});

test('all family variants select their registered leaf and keep the original wire task', () => {
  const groups = [
    ['deposit', 'deposit_projection'], ['loan', 'refinance_comparison'], ['fee', 'fee_assessment'],
    ['investment', 'investment_projection'], ['budget', 'budget_distribution'], ['savings', 'goal_contribution'],
  ];
  let tested = 0;
  for (const [subject, operation] of groups) {
    const signature = { action: 'compute', subject: subject!, operation: operation! };
    const family = lookupRecognitionFamily(signature);
    assert.ok(family && family !== 'hidden');
    const receipt = projection(['calc:' + operation]);
    for (const row of family.cases) {
      for (const variant of row.variants) {
        const parameters = Object.fromEntries(variant.required.map(key => [key, 'source literal']));
        const task = { ...signature, id: 'group', parameters, emit: false, presentation: { format: 'number' } };
        const result = partitionRecognitionReply(JSON.stringify({ tasks: [task] }), receipt, basis, budget());
        assert.deepEqual(result.frame.tasks, [task]);
        assert.deepEqual(result.rows, [{ id: 'group', status: 'candidate', owner: row.owner, task: { ...task, operation: row.owner } }]);
        tested++;
      }
    }
  }
  assert.equal(tested, 19);
});

test('a pending or hidden producer blocks its dependent branches and keeps issues and independent roots', () => {
  const fee = { action: 'compute', subject: 'fee', operation: 'fee_assessment' };
  const loan = { action: 'compute', subject: 'loan', operation: 'loan' };
  const tasks = [
    { ...fee, id: 'fee', parameters: { 'scenario.base': '100000 рублей' } },
    { ...loan, id: 'depends', parameters: { 'loan.principal': { ref: 'fee', output: 'fee_tariff.expected' } } },
    { ...loan, id: 'downstream', parameters: { 'loan.principal': { ref: 'depends', output: 'loan.principal' } } },
    { ...fee, id: 'old', operation: 'fee_tariff' },
    { ...loan, id: 'independent' },
  ];
  const issues = [{ kind: 'ambiguous', quote: 'комиссия', task: 'fee' }];
  const original = JSON.stringify({ tasks, issues });
  const receipt = projection(['calc:fee_assessment', 'calc:loan']);
  const result = partitionRecognitionReply(original, receipt, basis, budget());
  assert.deepEqual(result.blocked.sort(), ['depends', 'downstream', 'fee', 'old']);
  assert.deepEqual(result.frame.issues, issues);
  assert.deepEqual(result.candidateTasks, [tasks[4]]);
  const proved = partitionRecognitionReply(original, receipt, basis, budget(), id => id === 'fee' ? 'fee_tariff_bounded' : null);
  assert.equal(proved.rows[0]?.status, 'incomplete');
  assert.deepEqual(proved.blocked, ['old']);
  const narrow = partitionRecognitionReply(original, projection(['calc:fee_tariff']), basis, budget(), () => 'fee_tariff_bounded');
  assert.equal(narrow.rows[0]?.status, 'invalid');
  assert.throws(() => partitionRecognitionReply(JSON.stringify({ tasks: [tasks[0], tasks[0]] }), receipt, basis, budget()),
    /ANALYZER_DUPLICATE_TASK_ID/);
});

test('authorized sibling edits preserve inherited inputs and only explicitly shared output concepts', () => {
  const receipt = projection(['calc:goal_contribution']);
  const history = { owner: 'savings_goal', variant: 'registered', changedTopKeys: ['savings.additions'] };
  const task = {
    action: 'compute', subject: 'savings', operation: 'savings_goal',
    parameters: { 'savings.target': '240000 рублей', 'savings.initialCapital': '0 рублей', 'savings.months': '12', 'savings.annualRate': '0 %/year' },
  };
  const slots = recognitionTransitionSlots(history, receipt, basis, budget());
  assert.deepEqual(slots.find(slot => slot.role === 'savings.additions')?.allowedOwners, ['bonus_goal']);
  const edit = { ...task, parameters: { ...task.parameters, 'savings.additions': [{ 'savings.additions.month': '3' }] } };
  const selected = rebindRecognitionCase(task, edit, history, receipt, basis, budget(), 'bonus_goal');
  assert.equal(selected.status, 'candidate');
  assert.equal(selected.task.operation, 'bonus_goal');
  assert.equal(rebindRecognitionCase(task, { ...edit, parameters: { ...edit.parameters, 'savings.target': '0 рублей' } },
    history, receipt, basis, budget(), 'bonus_goal').status, 'invalid');
  assert.equal(recognitionOutputTransition('savings_goal', 'bonus_goal', 'savings_goal.target'), 'bonus_goal.target');
  assert.equal(recognitionOutputTransition('deposit', 'deposit_net', 'deposit.ending'), null);
});
