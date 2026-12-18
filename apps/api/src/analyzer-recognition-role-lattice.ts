import { canonicalFinancial } from '../../../packages/analyzer/src/next/financial-equality.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { compareRecognitionCoverage } from './analyzer-recognition-coverage.ts';

type Coverage = Parameters<typeof compareRecognitionCoverage>[0];
type Obligation = Coverage['obligations'][number];
type Atom = Obligation['atom'];
type Scalar = null | boolean | number | string;

/** One mandatory destination after the trusted source grammar has established
 * a single aligned owner/scope tree. A model must not enumerate these slots. */
export type RecognitionHardRole = Readonly<Omit<Atom, 'kind' | 'normalized' | 'normalization'> & {
  kind: 'parameter' | 'condition';
}>;

type ScalarAlternative = Readonly<{
  destination: RecognitionHardRole;
  normalized: Scalar;
  normalization?: Atom['normalization'];
}>;

export type RecognitionHardRoleOccurrence = Readonly<Pick<Obligation, 'id' | 'start' | 'end'> & {
  alternatives: readonly ScalarAlternative[];
}>;

type Evidence = Readonly<{
  original: string;
  // This graph cannot represent a choice of enclosing formula, predicate tree
  // or other correlated branches. Never flatten such choices into these edges.
  completion: 'complete_independent_roles' | 'incomplete_or_correlated';
  roles: readonly RecognitionHardRole[];
  occurrences: readonly RecognitionHardRoleOccurrence[];
}>;

type Failure = 'incomplete' | 'invalid_witness' | 'no_bijection' | 'material_alternative' | 'work_limit';
type Result = Readonly<{ status: 'unresolved'; reason: Failure } | {
  status: 'unique';
  obligations: readonly Obligation[];
}>;
type Edge = Readonly<{ occurrence: number; slot: number; semantic: string; atom: Atom }>;
const unresolved = (reason: Failure): Result => ({ status: 'unresolved', reason });
const order = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const boundedKey = (value: string) => typeof value === 'string' && value.length > 0 && value.length <= 256;

function roleIdentity(role: RecognitionHardRole, budget: RecognitionWorkBudget): string | null {
  budget.tick();
  if ((role.kind !== 'parameter' && role.kind !== 'condition') ||
      ![role.branch, role.owner, role.role, role.scope].every(boundedKey) ||
      (role.unit !== null && !boundedKey(role.unit)) ||
      (role.polarity !== 'positive' && role.polarity !== 'negative') ||
      !Array.isArray(role.path) || !role.path.length || role.path.length > 16) return null;
  budget.tick(role.branch.length + role.owner.length + role.role.length + role.scope.length + (role.unit?.length ?? 0));
  for (const part of role.path) {
    if (typeof part === 'string') {
      if (!boundedKey(part)) return null;
      budget.tick(part.length);
    } else {
      budget.tick();
      if (!Number.isSafeInteger(part) || part < 0) return null;
    }
  }
  return canonicalFinancial([role.branch, role.owner, role.kind, role.path, role.role, role.unit, role.polarity, role.scope]);
}

function scalarKey(x: Scalar, normalization: Atom['normalization'], budget: RecognitionWorkBudget): string | null {
  if (typeof x === 'string') {
    if (!boundedKey(x)) return null;
    budget.tick(x.length);
  } else if (x !== null && typeof x !== 'boolean' &&
    !(typeof x === 'number' && Number.isSafeInteger(x) && !Object.is(x, -0))) return null;
  if (normalization !== undefined && !boundedKey(normalization)) return null;
  return canonicalFinancial([x, normalization]);
}

function validTextBoundary(text: string, offset: number): boolean {
  return !(offset > 0 && offset < text.length &&
    /[\ud800-\udbff]/u.test(text[offset - 1]!) && /[\udc00-\udfff]/u.test(text[offset]!));
}

/** Deterministic maximum matching by augmenting paths. Force an edge only
 * after fixing its physical occurrence and registered destination. */
function completeMatching(rows: readonly (readonly Edge[])[], budget: RecognitionWorkBudget, forced?: Edge) {
  const matchLeft: (Edge | undefined)[] = new Array(rows.length);
  const matchRight: (Edge | undefined)[] = new Array(rows.length);
  if (forced) {
    matchLeft[forced.occurrence] = forced;
    matchRight[forced.slot] = forced;
  }
  for (let root = 0; root < rows.length; root++) {
    budget.tick();
    if (root === forced?.occurrence) continue;
    const queue = [root], visitedLeft = new Set(queue), predecessor: (Edge | undefined)[] = new Array(rows.length);
    let winner: Edge | undefined;
    for (let i = 0; !winner && i < queue.length; i++) {
      for (const edge of rows[queue[i]!]!) {
        budget.tick();
        if (edge.slot === forced?.slot || predecessor[edge.slot]) continue;
        predecessor[edge.slot] = edge;
        const previous = matchRight[edge.slot];
        if (!previous) { winner = edge; break; }
        if (!visitedLeft.has(previous.occurrence)) {
          visitedLeft.add(previous.occurrence);
          queue.push(previous.occurrence);
        }
      }
    }
    if (!winner) return null;
    while (winner) {
      budget.tick();
      const previous:Edge|undefined = matchLeft[winner.occurrence];
      matchLeft[winner.occurrence] = winner;
      matchRight[winner.slot] = winner;
      winner = previous && predecessor[previous.slot];
    }
  }
  return matchLeft;
}

/** B314/B327: resolve the physical scalar roles from independent source evidence,
 * before a candidate is available. Identical numbers are not a physical match.
 * For each materially different compatible edge, test a complete assignment
 * containing that edge, rather than deleting an equivalent match by accident.
 * This is a private pure proof primitive, NOT an issued admission capability.
 * It cannot establish that the source grammar was complete, that an enclosing
 * logical tree is correct, or that there is no effect, scope or extra task. */
export function resolveRecognitionHardRoleLattice(evidence: Evidence, budget: RecognitionWorkBudget): Result {
  if (evidence.completion !== 'complete_independent_roles' || !evidence.roles.length ||
      evidence.roles.length !== evidence.occurrences.length) return unresolved('incomplete');
  if (evidence.roles.length > 64 || evidence.original.length > 16384) return unresolved('work_limit');
  try {
    const roleKeys = new Map<string, RecognitionHardRole>(), paths: (readonly string[])[] = [];
    if (new Set(evidence.roles.map(x => x.branch)).size !== 1) return unresolved('invalid_witness');
    for (const role of evidence.roles) {
      const key = roleIdentity(role, budget);
      if (!key) return unresolved('invalid_witness');
      // These are scalar destinations. Two scalar claims cannot own a
      // container and its descendant, or alias the same numeric index/key.
      // The independent parser must still attest the registered path tree.
      const path = role.path.map(String);
      for (const previous of paths) {
        const shared=Math.min(previous.length,path.length);
        budget.tick(shared);
        if (previous.slice(0,shared).every((part,i)=>path[i]===part)) return unresolved('invalid_witness');
      }
      paths.push(path);
      roleKeys.set(key, role);
    }
    const keys = [...roleKeys.keys()].sort(order), slotIds = new Map(keys.map((key, index) => [key, index]));
    const original = evidence.original;
    for (const source of evidence.occurrences) {
      budget.tick();
      if (!boundedKey(source.id)||!Number.isSafeInteger(source.start)||!Number.isSafeInteger(source.end)||
          !Array.isArray(source.alternatives)) return unresolved('invalid_witness');
    }
    const occurrences = [...evidence.occurrences].sort((a, b) => a.start-b.start || a.end-b.end || order(a.id,b.id));
    const ids = new Set<string>();
    const rows: Edge[][] = [];
    let priorEnd = 0;
    for (const [index, source] of occurrences.entries()) {
      budget.tick();
      if (!boundedKey(source.id) || ids.has(source.id) ||
        !Number.isSafeInteger(source.start) || !Number.isSafeInteger(source.end) ||
        source.start < priorEnd || source.end <= source.start || source.end > original.length ||
        !validTextBoundary(original, source.start) || !validTextBoundary(original, source.end))
        return unresolved('invalid_witness');
      if (source.alternatives.length > 64) return unresolved('work_limit');
      ids.add(source.id);
      priorEnd = source.end;
      const edges = new Map<string, Edge>();
      for (const alternative of source.alternatives) {
        const key = roleIdentity(alternative.destination, budget);
        const semantic = scalarKey(alternative.normalized, alternative.normalization, budget);
        const slot = key === null ? undefined : slotIds.get(key);
        if (slot === undefined || semantic === null || !key) return unresolved('invalid_witness');
        const role = roleKeys.get(key)!;
        const atom: Atom = {
          branch: role.branch, owner: role.owner, kind: role.kind, path: Object.freeze([...role.path]),
          role: role.role, unit: role.unit, polarity: role.polarity, scope: role.scope, normalized: alternative.normalized,
          ...(alternative.normalization === undefined ? {} : { normalization: alternative.normalization }),
        };
        edges.set(JSON.stringify([slot, semantic]), { occurrence: index, slot, semantic, atom: Object.freeze(atom) });
      }
      rows.push([...edges.values()].sort((a, b) => a.slot-b.slot || order(a.semantic,b.semantic)));
    }
    const witness = completeMatching(rows, budget);
    if (!witness) return unresolved('no_bijection');
    for (const row of rows) {
      for (const edge of row) {
        budget.tick();
        // An identical number does not make different roles/owners equivalent.
        // Any exact idempotence/sharing rules must be established upstream;
        // this primitive does not infer a canonical path from equal values.
        const chosen = witness[edge.occurrence]!;
        if ((edge.slot !== chosen.slot || edge.semantic !== chosen.semantic) && completeMatching(rows,budget,edge))
          return unresolved('material_alternative');
      }
    }
    const obligations = occurrences.map(({id,start,end}, i) =>
      Object.freeze({id,start,end,atom:witness[i]!.atom}));
    return Object.freeze({status:'unique',obligations:Object.freeze(obligations)});
  } catch (error) {
    if (error instanceof RecognitionWorkLimit) return unresolved('work_limit');
    throw error;
  }
}
