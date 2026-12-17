import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { calculateFinancial, calculateRelatedFinancial } from '../../../packages/analyzer/src/calculators.ts';
import { invokeRecognitionCalculator } from '../src/analyzer-recognition-calculators.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

type TestCase = { executionKey: string; variant: string; parameters: JsonObject; input: JsonObject; related: boolean };
const { valid, invalidDomain } = JSON.parse(readFileSync(new URL('./fixtures/analyzer-recognition-calculators.json', import.meta.url), 'utf8')) as {
  valid: TestCase[]; invalidDomain: TestCase[];
};
function budget() {
  let work = 0;
  return { tick(amount = 1) { work += amount; assert.ok(work <= 65536); } };
}
const run = (fixture: TestCase, params = fixture.parameters) =>
  invokeRecognitionCalculator(fixture.executionKey, fixture.variant, params, budget());

test('all 64 registered calculator variants preserve the complete actual calculator result', () => {
  assert.equal(valid.length, 64);
  assert.equal(new Set(valid.map(row => row.input.kind)).size, 61);
  for (const fixture of valid) {
    const calculate = fixture.related ? calculateRelatedFinancial : calculateFinancial;
    assert.deepEqual(run(fixture), calculate(fixture.input), fixture.executionKey + '/' + fixture.variant);
    assert.throws(() => run(fixture, { ...fixture.parameters, 'foreign.parameter': '0' }), /ANALYZER_CALCULATOR_CODEC_INVALID/);
  }
});

test('financial domain validation still rejects all 13 shape-valid counterexamples', () => {
  assert.equal(invalidDomain.length, 13);
  for (const fixture of invalidDomain) {
    const calculate = fixture.related ? calculateRelatedFinancial : calculateFinancial;
    assert.throws(() => calculate(fixture.input), Error);
    assert.throws(() => run(fixture), error => error instanceof Error && !error.message.startsWith('ANALYZER_CALCULATOR_'),
      fixture.executionKey + '/' + fixture.variant);
  }
});

test('group selectors, wrong variants, unmaterialized references and unit substitutions are refused', () => {
  const fixture = valid.find(row => row.input.kind === 'deposit' && row.variant === 'registered')!;
  assert.throws(() => invokeRecognitionCalculator('exec:compute:deposit:deposit_projection', fixture.variant,
    fixture.parameters, budget()), /ANALYZER_CALCULATOR_UNREGISTERED/);
  assert.throws(() => invokeRecognitionCalculator(fixture.executionKey, 'other', fixture.parameters, budget()), /ANALYZER_CALCULATOR_UNREGISTERED/);
  for (const malformed of ['12.1', '12e4', '0012', '-0', '12000\n', '12 RUB', { ref: 'a', output: 'loan.payment' }]) {
    assert.throws(() => run(fixture, { ...fixture.parameters, 'deposit.principal': malformed }), /ANALYZER_CALCULATOR_CODEC_INVALID/);
  }
});
