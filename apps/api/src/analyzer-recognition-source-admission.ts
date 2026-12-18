import { cleanAssistantQuestion } from '../../../packages/analyzer/src/assistant-plan.ts';
import { recognitionWorkBudget, RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';

/** Keep the privacy sanitizer authoritative. Its clean text is normally used
 * as-is, so the exact-source gate can keep rejecting changed input. Only when
 * every difference is an allowed numeric-grouping code point may the original
 * be selected for hashing, persistence, UTF-16 proof and transport. */
export async function preparePublishedRecognitionQuestion(raw:unknown) {
  const cleaned=cleanAssistantQuestion(raw);
  if(typeof raw!=='string'||raw===cleaned||raw.length!==cleaned.length||!/[\u00a0\u202f]/u.test(raw))return cleaned;
  const {hasOnlyRecognitionNumericSpacingDifferences}=await import('./analyzer-recognition-extraction.ts');
  try{
    // Before replay fingerprinting use a deterministic work allowance. A
    // scheduler pause must not make identical authenticated bytes look changed.
    if(hasOnlyRecognitionNumericSpacingDifferences(raw,cleaned,recognitionWorkBudget(1,()=>0,32768)))return raw;
  }catch(error){if(!(error instanceof RecognitionWorkLimit))throw error;}
  return cleaned;
}
