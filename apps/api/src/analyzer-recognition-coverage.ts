import { canonicalFinancial } from '../../../packages/analyzer/src/next/financial-equality.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { JsonValue } from './analyzer-recognition-wire.ts';
import type { RecognitionLiteralNormalization } from './analyzer-recognition-literal-normalization.ts';

const checks = ['schema', 'registry', 'access', 'roles', 'calendar', 'logic', 'dependencies', 'presentation', 'effects'] as const;
type Check = typeof checks[number];
type Status = 'pass' | 'conflict' | 'unknown';
type Atom = Readonly<{
  branch: string;
  owner: string;
  kind: 'intent' | 'subject' | 'operation' | 'presentation' | 'parameter' | 'condition' | 'goal' | 'reference' | 'effect';
  path: readonly (string | number)[];
  normalized: JsonValue;
  role: string;
  unit: string | null;
  normalization?: RecognitionLiteralNormalization;
  polarity: 'positive' | 'negative';
  scope: string;
}>;
type Obligation = Readonly<{ id: string; atom: Atom; start: number; end: number }>;
type Claim = Readonly<{ occurrence: string; atom: Atom; sourceObligations?: readonly string[] }>;
type Origin = Readonly<{ occurrence: string; kind: 'authorized_context' | 'registered_policy'; atom: Atom }>;
type Issue = Readonly<{ obligation: string; branch: string; quote: string }>;

/** R30–R34. Compare normalized typed occurrences from the one source binder
 * and candidate decoder. Only verified context/policy adapters create an Origin. */
export function compareRecognitionCoverage(input: Readonly<{
  original: string;
  obligations: readonly Obligation[];
  claims: readonly Claim[];
  origins: readonly Origin[];
  issues: readonly Issue[];
  hard: Readonly<Record<Check, Status>>;
  grammarComplete: boolean;
  model: boolean;
  readOnlyInterpretation: boolean;
  materialAlternative: boolean;
}>, budget: RecognitionWorkBudget) {
  const obligationKeys = new Map<string, string>(), byId = new Map<string, Obligation>();
  const issueIds = new Set<string>(), blocked = new Set<string>();
  const matched = new Set<string>(), occurrences = new Set<string>();
  const conflicts: string[] = [], unproved: string[] = [], modelOnly: string[] = [];
  for (const obligation of input.obligations) {
    budget.tick();
    if (!obligation.id || byId.has(obligation.id) || !Number.isSafeInteger(obligation.start) ||
        !Number.isSafeInteger(obligation.end) || obligation.start < 0 || obligation.end <= obligation.start ||
        obligation.end > input.original.length) throw new TypeError('ANALYZER_SOURCE_OCCURRENCE_INVALID');
    byId.set(obligation.id, obligation);
    obligationKeys.set(obligation.id, canonicalFinancial(obligation.atom));
  }
  for (const issue of input.issues) {
    budget.tick();
    const source = byId.get(issue.obligation);
    if (!source || issueIds.has(issue.obligation) || source.atom.branch !== issue.branch || !issue.quote ||
        input.original.slice(source.start, source.end) !== issue.quote) {
      conflicts.push(issue.obligation);
    } else {
      issueIds.add(issue.obligation);
      blocked.add(issue.branch);
    }
  }
  const trusted = new Map<string, string>();
  for (const origin of input.origins) {
    budget.tick();
    if (!origin.occurrence || trusted.has(origin.occurrence)) throw new TypeError('ANALYZER_SOURCE_ORIGIN_INVALID');
    trusted.set(origin.occurrence, canonicalFinancial(origin.atom));
  }
  const soft = new Set(['intent', 'subject', 'operation', 'presentation']);
  const hard = checks.map(check => input.hard[check] ?? 'unknown');
  const canInterpret = input.model && input.readOnlyInterpretation && !input.materialAlternative && hard.every(status => status === 'pass');
  for (const claim of input.claims) {
    budget.tick();
    if (!claim.occurrence || occurrences.has(claim.occurrence)) {
      conflicts.push(claim.occurrence);
      continue;
    }
    occurrences.add(claim.occurrence);
    const key = canonicalFinancial(claim.atom);
    if (claim.sourceObligations !== undefined) {
      budget.tick(claim.sourceObligations.length);
      if (claim.sourceObligations.length !== 1 ||
          claim.sourceObligations.some(id => obligationKeys.get(id) !== key || matched.has(id) || issueIds.has(id))) {
        // One actual occurrence must match one physical source obligation.
        // Registered sharing needs separate, authorized virtual occurrences,
        // not an array of obligations supplied by a semantic candidate.
        // An occurrence declared unresolved cannot simultaneously be a fact.
        conflicts.push(claim.occurrence);
      }
      else claim.sourceObligations.forEach(id => matched.add(id));
      continue;
    }
    if (trusted.get(claim.occurrence) === key) continue;
    if (canInterpret && soft.has(claim.atom.kind)) modelOnly.push(claim.occurrence);
    else unproved.push(claim.occurrence);
  }
  const missing = input.obligations.filter(row => !issueIds.has(row.id) && !matched.has(row.id)).map(row => row.id);
  const commonPass = hard.every(status => status === 'pass') && !missing.length && !unproved.length && !input.materialAlternative;
  const proof =
    conflicts.length || hard.includes('conflict') ? 'false' :
    commonPass && input.grammarComplete && !modelOnly.length ? 'true' :
    commonPass && canInterpret ? 'model_only' : 'unknown';
  return { proof, hard, missing, unproved, conflicts, modelOnly, blocked: [...blocked] } as const;
}
