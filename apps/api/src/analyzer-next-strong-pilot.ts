/** Synthetic admission probe. Only the root Staging pilot owns this model. */
import {compactUnderstandingWireSchema} from './assistant-transport.ts';
import {createDeepSeekStrongPilotTransport,deepSeekStrongPilotProfile} from './benchmark-transport.ts';
import {inspectCloudTaskModel} from './task-trial.ts';
import {nextUnderstandingCall} from './analyzer-next-understanding.ts';
import type {AssistantModel,CompletionInput} from './assistant-workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';

export const strongPilotProtocol='cashneuro-strong-direct/1';

export function strongPilotUnderstanding(input:ProviderInput):CompletionInput{
  const call=nextUnderstandingCall({version:input.version,question:input.question,date:input.date,context:input.context});
  return {...call,protocol:strongPilotProtocol,
    prompt:call.prompt+'\nСначала восстанови все существенные условия исходной реплики. При несовместимых трактовках заполни предусмотренное уточнение.'};
}

export async function admitStrongPilot(credentials:unknown,fetcher:typeof fetch){
  const profile=deepSeekStrongPilotProfile;
  const metadata=await inspectCloudTaskModel(credentials,fetcher,profile.model);
  const fields=metadata.numericMetadata;
  if(fields.context_length!==profile.contextTokens||fields.max_model_len!==profile.contextTokens||
      fields.max_input_tokens!==undefined&&fields.max_input_tokens<profile.inputTokens||
      fields.max_output_tokens!==undefined&&fields.max_output_tokens<profile.outputTokens){
    throw Error('STRONG_CATALOG_LIMITS_CHANGED');
  }
  const transport=createDeepSeekStrongPilotTransport(credentials,fetcher,(bound,prompt,input,schema)=>JSON.stringify({
    model:bound.modelVersion,
    messages:[
      {role:'system',content:prompt+'\nJSON Schema:\n'+JSON.stringify(compactUnderstandingWireSchema(schema))},
      {role:'user',content:JSON.stringify(input)},
    ],
    stream:false,
    max_completion_tokens:bound.outputTokens,
    response_format:{type:'json_object'},
  }));
  const model:AssistantModel=Object.freeze({bound:Object.freeze(transport.bound),
    async complete(call:CompletionInput,beforeDispatch:()=>Promise<void>){
      if(call.protocol!==strongPilotProtocol||call.phase!=='understand')throw Error('STRONG_PHASE_DENIED');
      return transport.complete(call.prompt,call.input,call.schema,beforeDispatch);
    },
  });
  return {model,profile,metadata};
}
