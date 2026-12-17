import { strict as assert } from 'node:assert';
import test from 'node:test';
import { solveVerifiedBudget } from '../src/next/budget-constraint-solver.ts';
import { recognitionWorkBudget } from '../src/next/recognition-budget.ts';

const work = (limit?: number) => recognitionWorkBudget(1000, () => 0, limit);
const spend = (atoms: string[], minor: bigint, op: 'eq' | 'gte' | 'lte' = 'gte') => ({ atoms, metric: 'spend' as const, op, minor });
const min = (atoms: string[]) => ({ direction: 'min' as const, atoms });
const max = (atoms: string[]) => ({ direction: 'max' as const, atoms });

test('budget solver agrees with independent exhaustive results for overlapping scopes', () => {
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 3; c++) {
    const atoms = new Map([['a', BigInt(a)], ['b', BigInt(b)], ['c', BigInt(c)]]);
    for (let lowerAB = 0; lowerAB < 4; lowerAB++) for (let lowerBC = 0; lowerBC < 4; lowerBC++) {
      const feasible: number[] = [];
      for (let x = 0; x <= a; x++) for (let y = 0; y <= b; y++) for (let z = 0; z <= c; z++) {
        if (x + y >= lowerAB && y + z >= lowerBC) feasible.push(x + y + z);
      }
      const actual = solveVerifiedBudget(atoms, [spend(['a', 'b'], BigInt(lowerAB)), spend(['b', 'c'], BigInt(lowerBC))],
        [min(['a', 'b', 'c'])], work());
      assert.equal(actual.status, feasible.length ? 'optimal' : 'infeasible');
      if (feasible.length && actual.status === 'optimal') assert.deepEqual(actual.objectiveValues, [String(Math.min(...feasible))]);
    }
  }
});

test('reduction ratios are exact and zero or unresolved baselines do not produce a value', () => {
  const atoms = new Map([['a', 3n]]);
  const reduction = { atoms: ['a'], metric: 'reduction' as const, percent: [50n, 1n] as const };
  assert.equal(solveVerifiedBudget(atoms, [{ ...reduction, op: 'eq' }], [min(['a'])], work()).status, 'infeasible');
  assert.deepEqual(solveVerifiedBudget(atoms, [{ ...reduction, op: 'gte' }], [max(['a'])], work()), {
    status: 'optimal', example: { a: '1' }, objectiveValues: ['1'], allocationUnique: null,
  });
  assert.equal(solveVerifiedBudget(new Map([['a', 0n]]), [{ ...reduction, op: 'eq' }], [min(['a'])], work()).status, 'invalid_or_unresolved');
  assert.equal(solveVerifiedBudget(atoms, [spend(['unknown'], 2n)], [min(['a'])], work()).status, 'invalid_or_unresolved');
});

test('priorities are explicit and a limit is different from infeasibility or an optimum', () => {
  const atoms = new Map([['a', 3n], ['b', 3n]]);
  const constraints = [spend(['a', 'b'], 3n)];
  assert.deepEqual(solveVerifiedBudget(atoms, constraints, [min(['a']), min(['b'])], work()),
    { status: 'needs_priority', individualOptima: ['0', '0'] });
  assert.deepEqual(solveVerifiedBudget(atoms, constraints, [{ ...min(['b']), priority: 2 }, { ...min(['a']), priority: 1 }], work()), {
    status: 'optimal', example: { a: '0', b: '3' }, objectiveValues: ['0', '3'], allocationUnique: null,
  });
  assert.equal(solveVerifiedBudget(atoms, constraints, [{ ...min(['a']), priority: 1 }, min(['b'])], work()).status, 'invalid_or_unresolved');
  assert.equal(solveVerifiedBudget(atoms, constraints, [min(['a'])], work(1)).status, 'search_incomplete');
  assert.equal(solveVerifiedBudget(atoms, constraints, [], work()).status, 'feasible');
  assert.deepEqual(solveVerifiedBudget(atoms, [], [min(['a']), min(['b'])], work()), {
    status: 'optimal', example: { a: '0', b: '0' }, objectiveValues: ['0', '0'], allocationUnique: null,
  });
  const amount = 10n ** 63n;
  assert.deepEqual(solveVerifiedBudget(new Map([['a', amount]]), [spend(['a'], amount - 2n)], [min(['a'])], work()), {
    status: 'optimal', example: { a: String(amount - 2n) }, objectiveValues: [String(amount - 2n)], allocationUnique: null,
  });
});
