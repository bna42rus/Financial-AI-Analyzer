import { isDeepStrictEqual } from 'node:util';
import {
  lookupRecognitionFamily,
  recognitionFamilyForOwner,
  recognitionLeafSignature,
  verifyRecognitionProjection,
} from './analyzer-recognition-catalogue.ts';
import type { RecognitionProjection, RecognitionProjectionBasis } from './analyzer-recognition-catalogue.ts';
import { isRecognitionQuotedProjection } from './analyzer-recognition-dispatch.ts';
import type { RecognitionDispatch } from './analyzer-recognition-dispatch.ts';
import { decodeRecognitionSemantic, freezeRecognitionValue } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';
import { blockRecognitionConsumers } from './analyzer-recognition-dependencies.ts';
import type { RecognitionWorkBudget } from './analyzer-recognition-dependencies.ts';

type NewTask = JsonObject & { action: string; subject: string; operation?: string; parameters?: JsonObject };
type WorkBudget = RecognitionWorkBudget;
type CaseOutcome =
  | { status: 'context' | 'leaf'; task: JsonObject }
  | { status: 'candidate'; owner: string; task: NewTask }
  | { status: 'incomplete'; owner: string; task: NewTask; missingAlternatives: string[][] }
  | { status: 'pending'; reason: 'case_not_determined' | 'inherited_type_or_policy_incompatible'; task: JsonObject; candidateOwners: string[] }
  | { status: 'invalid'; reason: 'hidden_legacy_operation' | 'group_not_exposed' | 'source_case_not_exposed' |
      'unregistered_case_parameters' | 'ambiguous_complete_case' | 'unproved_history_change'; task: JsonObject };

function chooseCase(
  task: JsonObject,
  projection: RecognitionProjection,
  budget: WorkBudget,
  sourceCase: string | null,
): CaseOutcome {
  budget.tick();
  if (Object.hasOwn(task, 'context')) return { status: 'context', task };
  const fresh = task as NewTask;
  const family = lookupRecognitionFamily(fresh);
  if (!family) return { status: 'leaf', task };
  if (family === 'hidden') return { status: 'invalid', reason: 'hidden_legacy_operation', task };
  const allowed = projection.allowedCases['calc:' + family.signature.operation];
  if (!allowed?.length) return { status: 'invalid', reason: 'group_not_exposed', task };
  if (sourceCase !== null && !allowed.includes(sourceCase)) {
    return { status: 'invalid', reason: 'source_case_not_exposed', task };
  }
  const parameters = fresh.parameters ?? {};
  const keys = Object.keys(parameters);
  const viable = [];
  const complete = [];
  for (const candidate of family.cases) {
    budget.tick();
    if (!allowed.includes(candidate.owner) || (sourceCase !== null && sourceCase !== candidate.owner)) continue;
    const variants = candidate.variants.filter(variant => {
      budget.tick(keys.length + variant.required.length);
      return keys.every(key => variant.allowed.includes(key));
    });
    if (!variants.length) continue;
    viable.push({ owner: candidate.owner, variants });
    if (variants.some(variant => variant.required.every(key => Object.hasOwn(parameters, key)))) {
      complete.push(candidate.owner);
    }
  }
  const [exact] = complete;
  if (complete.length === 1 && exact) {
    return { status: 'candidate', owner: exact, task: { ...fresh, ...recognitionLeafSignature(exact) } };
  }
  if (complete.length > 1) return { status: 'invalid', reason: 'ambiguous_complete_case', task };
  const [only] = viable;
  if (!only) return { status: 'invalid', reason: 'unregistered_case_parameters', task };
  if (viable.length === 1) {
    return {
      status: 'incomplete',
      owner: only.owner,
      task: { ...fresh, ...recognitionLeafSignature(only.owner) },
      missingAlternatives: only.variants.map(variant => variant.required.filter(key => !Object.hasOwn(parameters, key))),
    };
  }
  return { status: 'pending', reason: 'case_not_determined', task, candidateOwners: viable.map(candidate => candidate.owner) };
}

function visitReferences(value: JsonValue, budget: WorkBudget, visit: (producer: string) => void): void {
  budget.tick();
  if (!value || typeof value !== 'object') return;
  if (!Array.isArray(value) && typeof value.ref === 'string' && typeof value.output === 'string' &&
      Object.keys(value).length === 2) {
    visit(value.ref);
    return;
  }
  for (const child of Object.values(value)) visitReferences(child, budget, visit);
}

/**
 * Structural case selection for a reply in its original request scope.
 * The sourceCase callback belongs to the existing independent source binder.
 * Candidate and incomplete rows still require C04 typed proof and validation.
 */
export function partitionRecognitionReply(
  text: string,
  projection: RecognitionProjection,
  basis: RecognitionProjectionBasis,
  budget: WorkBudget,
  sourceCaseFor?: (taskId: string) => string | null,
) {
  verifyRecognitionProjection(projection, basis);
  const frame = decodeRecognitionSemantic(text);
  const byId = new Map<string, Set<string>>();
  const rows = frame.tasks.map((task, i) => {
    const id = typeof task.id === 'string' ? task.id : '@' + i;
    if (byId.has(id)) throw new TypeError('ANALYZER_DUPLICATE_TASK_ID');
    byId.set(id, new Set());
    return { id, ...chooseCase(task, projection, budget, sourceCaseFor?.(id) ?? null) };
  });
  for (const row of rows) {
    visitReferences(row.task, budget, producer => byId.get(producer)?.add(row.id));
  }
  const blocked = blockRecognitionConsumers(byId, rows.filter(row => row.status === 'invalid' || row.status === 'pending').map(row => row.id), budget);
  return {
    frame,
    rows,
    blocked: [...blocked],
    candidateTasks: rows.filter(row => !blocked.has(row.id)).map(row => row.task),
  };
}

export type RecognitionQuotedReply = Readonly<{
  frame: Readonly<{ tasks: readonly JsonObject[]; issues?: readonly JsonObject[] }>;
  rows: readonly Readonly<ReturnType<typeof partitionRecognitionReply>['rows'][number]>[];
  blocked: readonly string[];
  candidateTasks: readonly JsonObject[];
}>;
const usedQuotes = new WeakSet<RecognitionDispatch>();
const quotedReplies = new WeakMap<RecognitionQuotedReply, Readonly<{
  projection: RecognitionProjection; basis: RecognitionProjectionBasis;
}>>();

/** Exactly one closed Semantic partition per C07 quote. The coordinator calls
 * this only after its dispatch port returns and its same-frame current check
 * passes. The seal is not a delivery receipt, source proof or command grant.
 * Diagnostic partitions never carry it. A rejected reply consumes the quote. */
export function partitionRecognitionQuotedReply(
  text: string, quote: RecognitionDispatch, projection: RecognitionProjection, budget: WorkBudget,
  sourceCaseFor?: (taskId: string) => string | null,
): RecognitionQuotedReply {
  if (!isRecognitionQuotedProjection(quote, projection) || usedQuotes.has(quote))
    throw new TypeError('ANALYZER_REPLY_QUOTE_MISMATCH');
  usedQuotes.add(quote);
  const closed = freezeRecognitionValue(partitionRecognitionReply(text, projection, quote.basis, budget, sourceCaseFor));
  quotedReplies.set(closed, Object.freeze({ projection, basis: quote.basis }));
  return closed;
}

export function isRecognitionQuotedReply(
  value: RecognitionQuotedReply, projection: RecognitionProjection,
  frame: Pick<RecognitionProjectionBasis, 'requestId' | 'sourceDigest' | 'basisDigest'>,
): boolean {
  const proof = quotedReplies.get(value);
  return !!proof && proof.projection === projection && proof.basis.requestId === frame.requestId &&
    proof.basis.sourceDigest === frame.sourceDigest && proof.basis.basisDigest === frame.basisDigest;
}

/** Additional C04 edit addresses, for an already authorized historical leaf. */
export function recognitionTransitionSlots(
  historical: Readonly<{ owner: string; variant: string }>,
  projection: RecognitionProjection,
  basis: RecognitionProjectionBasis,
  budget: WorkBudget,
) {
  verifyRecognitionProjection(projection, basis);
  const family = recognitionFamilyForOwner(historical.owner);
  if (!family) return [];
  const old = family.cases.find(entry => entry.owner === historical.owner)
    ?.variants.find(entry => entry.id === historical.variant);
  if (!old) throw new TypeError('ANALYZER_HISTORY_CASE_MISMATCH');
  const allowed = projection.allowedCases['calc:' + family.signature.operation] ?? [];
  const candidates = new Map<string, { owner: string; type: unknown }[]>();
  for (const entry of family.cases) {
    if (!allowed.includes(entry.owner)) continue;
    for (const variant of entry.variants) {
      for (const [key, type] of Object.entries(variant.slotTypes)) {
        budget.tick();
        if (Object.hasOwn(old.slotTypes, key)) continue;
        if (!candidates.has(key)) candidates.set(key, []);
        candidates.get(key)!.push({ owner: entry.owner, type });
      }
    }
  }
  return [...candidates].flatMap(([key, entries]) => {
    const type = entries[0]!.type;
    return entries.every(entry => isDeepStrictEqual(entry.type, type)) ? [{
      role: key, path: ['parameters', key], type, required: false, exists: false,
      transitionFamily: family.signature.operation, allowedOwners: [...new Set(entries.map(entry => entry.owner))],
    }] : [];
  });
}

/** Call once after C09 has authorized the historical node and C04 has proved the edit paths. */
export function rebindRecognitionCase(
  before: NewTask,
  edited: NewTask,
  historical: Readonly<{ owner: string; variant: string; changedTopKeys: readonly string[] }>,
  projection: RecognitionProjection,
  basis: RecognitionProjectionBasis,
  budget: WorkBudget,
  sourceCase: string | null,
): CaseOutcome {
  verifyRecognitionProjection(projection, basis);
  const { owner, variant, changedTopKeys } = historical;
  const family = recognitionFamilyForOwner(owner);
  if (!family) return { status: 'leaf', task: edited };
  const old = family.cases.find(entry => entry.owner === owner)?.variants.find(entry => entry.id === variant);
  if (!old || before.operation !== owner || edited.operation !== owner) throw new TypeError('ANALYZER_HISTORY_CASE_MISMATCH');
  const a = before.parameters ?? {}, b = edited.parameters ?? {};
  const changed = new Set(changedTopKeys);
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    budget.tick();
    if (!changed.has(key) && (!Object.hasOwn(a, key) || !Object.hasOwn(b, key) || !isDeepStrictEqual(a[key], b[key]))) {
      return { status: 'invalid', reason: 'unproved_history_change', task: edited };
    }
  }
  const outcome = chooseCase({ ...edited, ...family.signature }, projection, budget, sourceCase);
  if ((outcome.status !== 'candidate' && outcome.status !== 'incomplete') || outcome.owner === owner) return outcome;
  const newCase = family.cases.find(entry => entry.owner === outcome.owner)!;
  const keys = Object.keys(b);
  const transferable = newCase.variants.filter(entry => {
    budget.tick(keys.length);
    return keys.every(key => entry.allowed.includes(key) &&
      (changed.has(key) || (Object.hasOwn(old.slotTypes, key) && isDeepStrictEqual(old.slotTypes[key], entry.slotTypes[key]))));
  });
  const missing = transferable.map(entry => entry.required.filter(key => !Object.hasOwn(b, key)));
  if (outcome.status === 'candidate' && missing.some(fields => fields.length === 0)) return outcome;
  if (outcome.status === 'incomplete' && missing.length) return { ...outcome, missingAlternatives: missing };
  return {
    status: 'pending', reason: 'inherited_type_or_policy_incompatible', task: edited, candidateOwners: [outcome.owner],
  };
}
