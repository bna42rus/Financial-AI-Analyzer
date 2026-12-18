import { createHash } from 'node:crypto';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { extractRecognitionEvidence } from './analyzer-recognition-extraction.ts';
type Evidence = ReturnType<typeof extractRecognitionEvidence>;
export type RecognitionSourceFrame = Readonly<{ requestId: string; sourceDigest: string; basisDigest: string }>;
const unresolved = (reason: string) => ({ status: 'unresolved' as const, reason });

export type RecognitionExtractionSource = Readonly<{ frame: RecognitionSourceFrame; evidence: Evidence }>;
const issuedSources = new WeakSet<RecognitionExtractionSource>();

/** Called once by the server extraction port with its authorized entity snapshot.
 * Expose the same frozen evidence to other binders. Never rehydrate authority
 * from a JSON copy. coordinateRecognitionTurn snapshots its port payloads with
 * structuredClone: keep the original handle in the request-scoped server port
 * and check its frame against the current authorized destination on every use.
 * This does not authorize the catalog or grant a ticket: those are store duties. */
export function issueRecognitionExtractionSource(frame: RecognitionSourceFrame, original: string,
  entities: Parameters<typeof extractRecognitionEvidence>[1], budget: RecognitionWorkBudget) {
  if (!frame.requestId || frame.basisDigest.length !== 64 || !/^[a-f0-9]{64}$/u.test(frame.basisDigest) ||
    !entities.complete || entities.basisDigest !== frame.basisDigest || !original.length || original.length > 16384)
    return unresolved('unavailable_basis');
  try {
    budget.tick(original.length);
    if (frame.sourceDigest !== createHash('sha256').update(JSON.stringify(original)).digest('hex'))
      return unresolved('source_changed');
    const evidence = extractRecognitionEvidence(original, entities, frame.basisDigest, budget);
    if (evidence.incomplete.length) return unresolved('incomplete_extraction');
    const source = Object.freeze({ evidence, frame: Object.freeze({ requestId: frame.requestId,
      sourceDigest: frame.sourceDigest, basisDigest: frame.basisDigest }) });
    issuedSources.add(source);
    return { status: 'issued' as const, source };
  } catch (error) {
    if (error instanceof RecognitionWorkLimit) return unresolved('work_limit');
    throw error;
  }
}

export function isIssuedRecognitionExtractionSource(source: RecognitionExtractionSource) {
  return issuedSources.has(source);
}

/** The owning request retires authority on stale guard or after completion.
 * A retained handle's immutable bytes do not establish current authority. */
export function retireRecognitionExtractionSource(source: RecognitionExtractionSource) {
  issuedSources.delete(source);
}
