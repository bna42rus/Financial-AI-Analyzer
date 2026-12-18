import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { canonicalFinancial } from '../../../packages/analyzer/src/next/financial-equality.ts';

export const recognitionPublicationVersion = 'cashneuro-recognition-publication/1';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const hex = /^[0-9a-f]{64}$/u;

type Scope = Readonly<{ ownerId: string; chatId: string; chatEpoch: string; generation: string }>;

/** The caller must take these values from the authorized request, the original
 * validated plan (if any), and the exact records it will publish. Digests do
 * not authorize an input, restore a sealed plan, or verify a calculation. */
export type RecognitionPublicationEvidence = Readonly<{
  requestId: string;
  requestFingerprint: string;
  sourceDigest: string;
  scope: Scope;
  basisDigest: string;
  planDigest: string | null;
  resultDigest: string;
  dependencyDigest: string;
}>;

export type RecognitionPublicationReceipt = Readonly<Omit<RecognitionPublicationEvidence, 'scope'> & {
  version: typeof recognitionPublicationVersion;
  scopeDigest: string;
  mac: string;
}>;

type Statement = Omit<RecognitionPublicationReceipt, 'mac'>;
const fields = ['version', 'requestId', 'requestFingerprint', 'sourceDigest', 'scopeDigest', 'basisDigest',
  'planDigest', 'resultDigest', 'dependencyDigest', 'mac'] as const;

const isHex = (value: unknown) => typeof value === 'string' && value.length === 64 && hex.test(value);
const isUuid = (value: unknown) => typeof value === 'string' && value.length === 36 && uuid.test(value);

function statement(evidence: RecognitionPublicationEvidence): Statement {
  const { requestId, requestFingerprint, sourceDigest, scope, basisDigest, planDigest, resultDigest, dependencyDigest } = evidence;
  if (!isUuid(requestId) || !scope || typeof scope.ownerId !== 'string' || scope.ownerId.length === 0 || scope.ownerId.length > 256 ||
      !isUuid(scope.chatId) || !isUuid(scope.chatEpoch) || !isUuid(scope.generation) ||
      ![requestFingerprint, sourceDigest, basisDigest, resultDigest, dependencyDigest].every(isHex) ||
      (planDigest !== null && !isHex(planDigest))) throw new TypeError('ANALYZER_PUBLICATION_EVIDENCE_INVALID');

  const scopeDigest = createHash('sha256').update(recognitionPublicationVersion + '/scope\0')
    .update(canonicalFinancial([scope.ownerId, scope.chatId, scope.chatEpoch, scope.generation])).digest('hex');
  return { version: recognitionPublicationVersion, requestId, requestFingerprint, sourceDigest,
    scopeDigest, basisDigest, planDigest, resultDigest, dependencyDigest };
}

function mac(statement: Statement, key: Uint8Array): Buffer {
  if (!(key instanceof Uint8Array) || key.byteLength !== 32) throw new TypeError('ANALYZER_PUBLICATION_KEY_INVALID');
  return createHmac('sha256', key).update(recognitionPublicationVersion + '\0')
    .update(canonicalFinancial(statement)).digest();
}

/** Staging only. The existing commit transaction must still check its lease,
 * revisions, access, cancellation, dependencies and publication atomically. */
export function prepareRecognitionPublication(
  evidence: RecognitionPublicationEvidence, wrappingKey: Uint8Array,
): RecognitionPublicationReceipt {
  const payload = statement(evidence);
  return Object.freeze({ ...payload, mac: mac(payload, wrappingKey).toString('hex') });
}

/** Compare against evidence reconstructed from separately authorized durable
 * records, never values copied from the candidate. A matching receipt alone
 * cannot prove that a transaction committed, that the basis is still current,
 * or that its recorded dependencies are still accessible. */
export function matchesRecognitionPublication(
  candidate: unknown, evidence: RecognitionPublicationEvidence, wrappingKey: Uint8Array,
): boolean {
  const expected = statement(evidence);
  const expectedMac = mac(expected, wrappingKey);
  if (!candidate || typeof candidate !== 'object' || Object.getPrototypeOf(candidate) !== Object.prototype ||
      Reflect.ownKeys(candidate).length !== fields.length) return false;
  const raw = candidate as RecognitionPublicationReceipt;
  if (!fields.every(key => Object.hasOwn(raw, key)) || !isHex(raw.mac)) return false;
  return timingSafeEqual(Buffer.from(raw.mac, 'hex'), expectedMac) &&
    fields.every(key => key === 'mac' || raw[key] === expected[key]);
}
