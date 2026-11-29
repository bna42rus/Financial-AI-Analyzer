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
 const grouped:CompletionInput={phase:'understand',prompt:groupedCalculationPrompt,input,schema:groupedCalculationSchema};
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(grouped))return grouped;

 const pendingHandle=input.context.pending?.handle;
 const schema=structuredClone(groupedCalculationSchema);
 for(const action of schema.anyOf[0]!.properties.intent!.anyOf){
  const binding=action.properties.binding;
  binding.anyOf=binding.anyOf.filter((branch:any)=>branch.properties.mode.enum[0]!=='answer'||pendingHandle);
  const answer=binding.anyOf.find((branch:any)=>branch.properties.mode.enum[0]==='answer');
  if(answer){
   answer.properties.clarification={type:'string',enum:[pendingHandle]};
   answer.properties.option={type:'null'};
  }
 }
 const prompt=groupedCalculationPrompt+
  '\nИспользуй answer только для ответа на реально заданное сервером уточнение с context.pending.handle. Если пользователь задаёт новую задачу и просит уточнить недостающий параметр, выбери new, передай известные значения и оставь недостающее поле незаданным. Уточнение сформирует сервер.';
 return {...grouped,prompt,schema};
}
