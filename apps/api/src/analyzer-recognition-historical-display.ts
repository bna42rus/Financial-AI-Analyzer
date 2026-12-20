import { matchesRecognitionLedgerTotalMetadata } from './analyzer-recognition-ledger-display.ts';
import type { executeRecognitionPlan } from './analyzer-recognition-execute.ts';
import { checkRecognitionHistoryBasis } from './analyzer-recognition-history-basis.ts';
import type { NextRecognitionPublicationReply } from './analyzer-next-store.ts';
import type { Answer } from '../../../packages/analyzer/src/types.ts';

type Stored = Pick<NextRecognitionPublicationReply, 'answer' | 'result'>;
const textFields = new Set(['text','mode','registryVersion','generation','revision','computedAt','timezone']);
const hex = /^[a-f0-9]{64}$(?![\s\S])/u;
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

/** Presentation only, not a history reader, ContextTask(view), capability or
 * proof that a row committed. A caller must first verify the authenticated,
 * mature record and current access/dependencies/active head inside its guarded
 * read. Both basis values must come from verified storage, NEVER an input DTO.
 * Missing erasure authority stays unavailable, even when both omit it.
 *
 * This deliberately replays only unstructured text. The one detachable
 * metadata shape is matched against the exact authenticated singleton ledger
 * output; no other rich result becomes actionable or a historical Ref. */
export function historicalRecognitionTextDisplay(saved: Stored, savedBasis: unknown, currentBasis: unknown,
  verifiedExecution?: Awaited<ReturnType<typeof executeRecognitionPlan>> | null): Readonly<Answer> | null {
  const basis = checkRecognitionHistoryBasis(savedBasis, currentBasis, 'view');
  if (basis.status !== 'compatible_basis_only' || !basis.dataRevisionChanged ||
      !record(savedBasis) || !record(savedBasis.scope) || !record(saved) ||
      !record(saved.answer) || !record(saved.result)) return null;
  const { answer, result } = saved;
  const mayDetach = (Object.hasOwn(answer,'query') || Object.hasOwn(answer,'analysis')) &&
    matchesRecognitionLedgerTotalMetadata(answer, verifiedExecution);
  const { asOf, dataRevision, zone } = basis.presentationBasis;
  if (result.status !== 'ok' || result.historical !== false || result.replayed !== false || result.understandingCalls !== 0 ||
      !result.planDigest || !hex.test(result.planDigest) || result.asOfRevision !== dataRevision ||
      answer.mode !== 'deterministic' || typeof answer.text !== 'string' || !answer.text.trim() ||
      typeof answer.registryVersion !== 'string' || !answer.registryVersion ||
      answer.generation !== savedBasis.scope.generation || answer.revision !== dataRevision || answer.computedAt !== asOf ||
      answer.timezone !== undefined && answer.timezone !== zone ||
      Reflect.ownKeys(answer).some(k => typeof k !== 'string' || (!textFields.has(k) && !(mayDetach && (k === 'query' || k === 'analysis' || k === 'followUp' && answer.followUp === true))))) return null;

  // Format the actual signed instant in the recorded zone, including its
  // UTC offset (local wall times can occur twice). Never parse money, dates
  // or markup from the saved text to construct a fact or a different result.
  const at = new Intl.DateTimeFormat('ru-RU', { timeZone:zone, calendar:'gregory', numberingSystem:'latn',
    year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit',
    hourCycle:'h23', timeZoneName:'shortOffset' }).format(new Date(asOf));
  return Object.freeze({ mode:'deterministic', registryVersion:answer.registryVersion, generation:answer.generation,
    revision:dataRevision, computedAt:asOf, timezone:zone,
    text:'Сохранённый расчёт от ' + at + ' (' + zone + '). Данные изменились; расчёт не выполнялся заново.\n' + answer.text });
}
