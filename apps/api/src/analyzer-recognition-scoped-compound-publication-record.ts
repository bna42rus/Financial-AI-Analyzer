import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {freezeRecognitionValue} from './analyzer-recognition-wire.ts';
import type {NextRecognitionPublicationReply} from './analyzer-next-store.ts';
import type {RecognitionScopedCompoundStagedMarker,RecognitionScopedCompoundStagedPresentation} from './analyzer-recognition-scoped-compound-staged-projection.ts';

export const recognitionScopedCompoundWriterTestVersion='cashneuro-recognition-scoped-compound-writer-test/1';
export const recognitionBudgetedScopedCompoundWriterTestVersion='cashneuro-recognition-budgeted-scoped-compound-writer-test/1';
export const recognitionScopedCompoundPublicationVersion='cashneuro-recognition-scoped-compound-publication/1';
export const recognitionScopedCompoundPublicationPlaceholder='Этот отчёт доступен только в проверочном контуре.';

export type RecognitionScopedCompoundPublishedResult=Readonly<{
 version:typeof recognitionScopedCompoundPublicationVersion;
 reply:NextRecognitionPublicationReply;
 marker:RecognitionScopedCompoundStagedMarker;
 presentation:RecognitionScopedCompoundStagedPresentation;
}>;

export function scopedCompoundPublicationPlaceholderAnswer(generation:string,revision:string,computedAt:string){
 return freezeRecognitionValue({registryVersion,mode:'unavailable',text:recognitionScopedCompoundPublicationPlaceholder,
  generation,revision,computedAt} as const);
}

/** Convert only after authenticated C10 validation and, for the first reply,
 * the actual successful transaction. This function confers no read authority. */
export function presentPrivateScopedCompoundReply(signed:RecognitionScopedCompoundPublishedResult,replayed:boolean):NextRecognitionPublicationReply{
 const {reply,presentation}=signed;
 return {...reply,answer:{...reply.answer,mode:'ai',text:presentation.text},
  result:{...reply.result,replayed,understandingCalls:replayed?0:reply.result.understandingCalls}};
}
