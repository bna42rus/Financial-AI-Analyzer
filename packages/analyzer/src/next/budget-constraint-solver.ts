import { RecognitionWorkLimit } from './recognition-budget.ts';
import type { RecognitionWorkBudget } from './recognition-budget.ts';

type Bound = readonly [bigint, bigint];
type LinearRow = Readonly<{ terms: readonly bigint[]; op: 'gte' | 'lte' | 'eq'; rhs: bigint }>;
type Goal = Readonly<{ atoms: readonly string[]; direction: 'min' | 'max'; priority?: number }>;
type Scope = Readonly<{ atoms: readonly string[]; op: LinearRow['op'] }>;
type Constraint = Scope & (
 | Readonly<{ metric: 'spend'; minor: bigint }>
 | Readonly<{ metric: 'reduction'; percent: readonly [bigint, bigint] }>
);
type Optimal = { status: 'optimal'; example: bigint[]; objective: bigint };
type Limited = { status: 'search_incomplete'; example?: bigint[] };
type LinearResult = Optimal | Limited | { status: 'infeasible' };

function floorDivide(numerator: bigint, denominator: bigint): bigint {
  const truncated = numerator / denominator;
  return (numerator < 0n) !== (denominator < 0n) && numerator % denominator !== 0n ? truncated - 1n : truncated;
}
const ceilingDivide = (a: bigint, b: bigint) => -floorDivide(-a, b);
const min = (a: bigint, b: bigint) => a < b ? a : b;
const max = (a: bigint, b: bigint) => a > b ? a : b;
function dot(terms: readonly bigint[], values: readonly bigint[]): bigint {
  return terms.reduce((sum, term, i) => sum + term * values[i]!, 0n);
}

function solve(domains: readonly Bound[], constraints: readonly LinearRow[], objective: readonly bigint[], work: RecognitionWorkBudget): LinearResult {
  const rows: { terms: readonly bigint[]; rhs: bigint }[] = [];
  let best: Optimal | undefined;
  try {
    for (const { terms, op, rhs } of constraints) {
      work.tick(terms.length);
      if (op !== 'gte') rows.push({ terms, rhs });
      if (op !== 'lte') rows.push({ terms: terms.map(term => -term), rhs: -rhs });
    }
    const stack: Bound[][] = [[...domains]];
    while (stack.length) {
      work.tick();
      const bounds = stack.pop()!;
      if (!propagate(bounds)) continue;
      work.tick(bounds.length);
      const optimistic = bounds.map(([low, high], i) => objective[i]! < 0n ? high : low);
      const objectiveBound = dot(objective, optimistic);
      if (best && objectiveBound >= best.objective) continue;
      if (rows.every(({ terms, rhs }) => {
        work.tick(terms.length);
        return dot(terms, optimistic) <= rhs;
      })) {
        best = { status: 'optimal', example: optimistic, objective: objectiveBound };
        continue;
      }
      let widest = 0;
      for (let i = 1; i < bounds.length; i++) {
        work.tick();
        if (bounds[i]![1] - bounds[i]![0] > bounds[widest]![1] - bounds[widest]![0]) widest = i;
      }
      const [low, high] = bounds[widest]!;
      if (low >= high) throw new Error('BUDGET_CONSTRAINT_SOLVER_INVARIANT');
      const mid = (low + high) / 2n;
      work.tick(bounds.length * 2);
      const left = [...bounds], right = [...bounds];
      left[widest] = [low, mid];
      right[widest] = [mid + 1n, high];
      if (objective[widest]! < 0n) stack.push(left, right);
      else stack.push(right, left);
    }
  } catch (error) {
    if (!(error instanceof RecognitionWorkLimit)) throw error;
    return { status: 'search_incomplete', ...(best ? { example: best.example } : {}) };
  }
  return best ?? { status: 'infeasible' };

  function propagate(bounds: Bound[]): boolean {
    let changed = true;
    while (changed) {
      changed = false;
      for (const { terms, rhs } of rows) {
        work.tick(terms.length);
        const minimum = terms.reduce((sum, term, i) => sum + term * bounds[i]![term < 0n ? 1 : 0], 0n);
        if (minimum > rhs) return false;
        for (const [i, term] of terms.entries()) {
          work.tick();
          if (term === 0n) continue;
          const [low, high] = bounds[i]!;
          const available = rhs - (minimum - term * (term < 0n ? high : low));
          const newLow = term < 0n ? max(low, ceilingDivide(available, term)) : low;
          const newHigh = term > 0n ? min(high, floorDivide(available, term)) : high;
          if (newLow > newHigh) return false;
          if (newLow !== low || newHigh !== high) {
            bounds[i] = [newLow, newHigh];
            changed = true;
          }
        }
      }
    }
    return true;
  }
}

/** R802 on disjoint, authorized expense atoms from the same covered month.
 * The port that resolves scope and proves coverage owns the atom identities.
 * This function has no effects on actual budgets, accounts or transactions. */
export function solveVerifiedBudget(
  atoms: ReadonlyMap<string, bigint>,
  constraints: readonly Constraint[],
  goals: readonly Goal[],
  work: RecognitionWorkBudget,
) {
  const invalid = { status: 'invalid_or_unresolved' } as const;
  if (!atoms.size || atoms.size > 64) return invalid;
  const keys = [...atoms.keys()].sort();
  const baseline = keys.map(key => atoms.get(key)!);
  if (keys.some(key => !key) || baseline.some(value => typeof value !== 'bigint' || value < 0n || value.toString().length > 64)) return invalid;
  const domains = baseline.map(value => [0n, value] as const);
  const zero = baseline.map(() => 0n);
  const allocation = (values: bigint[]) => Object.fromEntries(keys.map((key, i) => [key, values[i]!.toString()]));
  const scope = (ids: readonly string[]): bigint[] | null => {
    work.tick(keys.length + ids.length);
    const selected = new Set(ids);
    return !selected.size || selected.size !== ids.length || ids.some(id => !atoms.has(id)) ? null :
      keys.map(key => selected.has(key) ? 1n : 0n);
  };
  const finish = (result: LinearResult, objectiveValues?: readonly bigint[]) => {
    if (result.status === 'infeasible') return result;
    if (result.status === 'search_incomplete') {
      return { status: 'search_incomplete' as const, ...(result.example ? { feasibleExample: allocation(result.example) } : {}) };
    }
    return { status: goals.length ? 'optimal' as const : 'feasible' as const,
      example: allocation(result.example), objectiveValues: objectiveValues?.map(String) ?? [], allocationUnique: null };
  };
  try {
    const rows: LinearRow[] = [];
    for (const constraint of constraints) {
      const terms = scope(constraint.atoms);
      if (!terms || !['gte', 'lte', 'eq'].includes(constraint.op)) return invalid;
      if (constraint.metric === 'spend') {
        if (typeof constraint.minor !== 'bigint' || constraint.minor < 0n || constraint.minor.toString().length > 64) return invalid;
        rows.push({ terms, rhs: constraint.minor, op: constraint.op });
      } else if (constraint.metric === 'reduction') {
        const [n, d] = constraint.percent;
        const total = dot(terms, baseline);
        if (typeof n !== 'bigint' || typeof d !== 'bigint' || d <= 0n || n < 0n || n > 100n * d ||
            n.toString().length + d.toString().length > 64 || total === 0n) return invalid;
        const factor = 100n * d;
        const op = constraint.op === 'eq' ? 'eq' : constraint.op === 'gte' ? 'lte' : 'gte';
        rows.push({ terms: terms.map(term => term * factor), rhs: total * (factor - n), op });
      } else return invalid;
    }
    const objectives = [];
    for (const goal of goals) {
      const terms = scope(goal.atoms);
      if (!terms || (goal.direction !== 'min' && goal.direction !== 'max')) return invalid;
      objectives.push({ ...goal, terms: goal.direction === 'max' ? terms.map(term => -term) : terms });
    }
    if (!objectives.length) return finish(solve(domains, rows, zero, work));
    const prioritized = objectives.some(goal => goal.priority !== undefined);
    if (prioritized) {
      if (new Set(objectives.map(goal => goal.priority)).size !== objectives.length ||
          objectives.some(goal => !Number.isSafeInteger(goal.priority) || goal.priority! < 1)) return invalid;
      objectives.sort((a, b) => a.priority! - b.priority!);
    }
    const fixed = [...rows], values: bigint[] = [];
    let last: Optimal | undefined;
    for (const goal of objectives) {
      const result = solve(domains, prioritized ? fixed : rows, goal.terms, work);
      if (result.status !== 'optimal') return finish(result);
      values.push(goal.direction === 'max' ? -result.objective : result.objective);
      fixed.push({ terms: goal.terms, rhs: result.objective, op: 'eq' });
      last = result;
    }
    if (prioritized || objectives.length === 1) return finish(last!, values);
    const joint = solve(domains, fixed, zero, work);
    if (joint.status === 'infeasible') return { status: 'needs_priority' as const, individualOptima: values.map(String) };
    return finish(joint, values);
  } catch (error) {
    if (error instanceof RecognitionWorkLimit) return { status: 'search_incomplete' as const };
    throw error;
  }
}
