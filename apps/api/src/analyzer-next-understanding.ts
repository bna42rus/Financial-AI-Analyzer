import {nextCallFingerprint} from './analyzer-next-model-call.ts';
import type {CallReceipt,CompletionInput} from './assistant-workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {understandingPrompt,understandingSchema} from '../../../packages/analyzer/src/next/understanding.ts';
import {calculationUnderstandingPrompt,calculationUnderstandingSchema,groupedCalculationSchema,groupedCalculationPrompt} from '../../../packages/analyzer/src/next/calculation-understanding.ts';

export function nextUnderstandingCall(input:ProviderInput,stored?:CallReceipt):CompletionInput{
 const legacy:CompletionInput={phase:'understand',prompt:understandingPrompt,input,schema:understandingSchema};
 // Reuse only this exact old input. Sent/unknown/failed states still pass
 // through nextModelCall's ordinary refusal; compatibility never retries them.
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(legacy))return legacy;
 if(stored?.phase==='understand'){
  const previous:CompletionInput={phase:'understand',prompt:calculationUnderstandingPrompt,input,schema:calculationUnderstandingSchema};
  if(stored.fingerprint===nextCallFingerprint(previous))return previous;
 }
 return {phase:'understand',prompt:groupedCalculationPrompt,input,schema:groupedCalculationSchema};
}
