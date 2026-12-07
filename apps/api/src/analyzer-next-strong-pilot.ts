import {freshScenarioContract,unlabelledScenarioContract} from './analyzer-next-fresh-scenario-contract.ts';
import {scalarContinuationContract} from './analyzer-next-scalar-contract.ts';
import {compositionRevisionContract} from './analyzer-next-revision-contract.ts';
import {sourceCompositionContract} from './analyzer-next-source-composition-contract.ts';
import {registryUnderstandingContract} from './analyzer-next-registry-contract.ts';
import {bankOfferContract} from './analyzer-next-bank-contract.ts';
import {cashflowCalendarContract} from './analyzer-next-cashflow-contract.ts';
import {standaloneInvestmentContract,standaloneInvestmentGraphContract,bondCalendarContract,historicalDepositTaxContract,investmentDiagnosticContract} from './analyzer-next-investment-contract.ts';
/** DeepSeek interpretation profile for isolated synthetic Staging. */
import {setTimeout as delay} from 'node:timers/promises';
import {object} from '../../../packages/finance-core/src/model.ts';
import {compactUnderstandingWireSchema} from './assistant-transport.ts';
import {BenchmarkFailure,candidates,createDeepSeekStrongPilotTransport,deepSeekStrongPilotProfile} from './benchmark-transport.ts';
import {inspectCloudTaskModel,inspectCloudTaskModels} from './task-trial.ts';
import {nextCallFingerprint} from './analyzer-next-model-call.ts';
import {previousNextUnderstandingCall} from './analyzer-next-understanding.ts';
import {compactCompositionContract,extendedCompositionFactContract,boundLoanCompositionContract,typedCompositionContract,coherentTypedCompositionContract,educationalCompositionContract} from './analyzer-next-composition-contract.ts';
import {strongReviewProtocol} from './analyzer-next-review.ts';
import type {AssistantModel,CallReceipt,CompletionInput} from './assistant-workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';

export const strongPilotProtocol='cashneuro-strong-direct/1';

import {goalUnderstandingContract} from './analyzer-next-goal-contract.ts';

export function strongPilotUnderstanding(input:ProviderInput,stored?:CallReceipt):CompletionInput{
 const previous=previousStrongPilotUnderstanding(input,stored);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(previous))return previous;
 const {version,question,date,context}=input;
 const projected={version,question,date,context};
 const compacted=compactCompositionContract(previous,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(compacted))return compacted;
 const extended=extendedCompositionFactContract(compacted,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(extended))return extended;
 const bound=boundLoanCompositionContract(extended,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(bound))return bound;
 const goal=goalUnderstandingContract(bound,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(goal))return goal;
 const typed=typedCompositionContract(goal,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(typed))return typed;
 const coherent=coherentTypedCompositionContract(typed,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(coherent))return coherent;
 const education=educationalCompositionContract(coherent,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(education))return education;
 const investment=standaloneInvestmentContract(education,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(investment))return investment;
 const graph=standaloneInvestmentGraphContract(investment,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(graph))return graph;
 const calendar=bondCalendarContract(graph);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(calendar))return calendar;
 const historicalTax=historicalDepositTaxContract(calendar);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(historicalTax))return historicalTax;
 const diagnostic=investmentDiagnosticContract(historicalTax,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(diagnostic))return diagnostic;
 const bank=bankOfferContract(diagnostic,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(bank))return bank;
 const oldCashflow=cashflowCalendarContract(bank,projected,true);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(oldCashflow))return oldCashflow;
 const cashflow=cashflowCalendarContract(bank,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(cashflow))return cashflow;
 const registry=registryUnderstandingContract(cashflow,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(registry))return registry;
 const source=sourceCompositionContract(registry,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(source))return source;
 const revision=compositionRevisionContract(source,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(revision))return revision;
 const scalar=scalarContinuationContract(revision,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(scalar))return scalar;
 const fresh=freshScenarioContract(scalar,projected);
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(fresh))return fresh;
 return unlabelledScenarioContract(fresh,projected);
}

/** Keep the complete previous role and fingerprint search for paid receipts. */
export function previousStrongPilotUnderstanding(input:ProviderInput,stored?:CallReceipt):CompletionInput{
  const {version,question,date,context}=input;
  const call=previousNextUnderstandingCall({version,question,date,context},stored,call=>({...call,protocol:strongPilotProtocol,
    prompt:call.prompt+'\nСначала восстанови все существенные условия исходной реплики. При несовместимых трактовках заполни предусмотренное уточнение.'}));
  if(stored?.fingerprint===nextCallFingerprint(call))return call;
  return {...call,protocol:strongPilotProtocol,prompt:call.prompt+
    '\nВыполни независимый разбор исходной реплики. Покрой каждое запрошенное действие, условие и формат. Не подставляй предположения при неоднозначности.'};
}

const strongCatalogModels=[candidates['cloud-oss'].model,deepSeekStrongPilotProfile.model];
const transientCatalogCodes=new Set(['ECONNRESET','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_SOCKET','EAI_AGAIN','TIMEOUT']);
type CatalogFailure={attempt:number;networkCode:string;retrying:boolean};

async function readStrongPilotCatalog(credentials:unknown,fetcher:typeof fetch,report:(failure:CatalogFailure)=>void){
  for(let attempt=1;;attempt++){
    try{
      const models=await inspectCloudTaskModels(credentials,fetcher,strongCatalogModels,6000);
      return models.map(model=>({...model,catalogHttpCalls:attempt}));
    }catch(error){
      if(!(error instanceof BenchmarkFailure)||error.code!=='TASK_TRIAL_CATALOG_UNAVAILABLE'||!error.networkCode)throw error;
      const retrying=attempt<3&&transientCatalogCodes.has(error.networkCode);
      report({attempt,networkCode:error.networkCode,retrying});
      if(!retrying)throw error;
      await delay(250*attempt);
    }
  }
}

/** One bounded catalog read shared by both admissions within this root pilot run. */
export function strongPilotCatalogInspector(report:(failure:CatalogFailure)=>void):typeof inspectCloudTaskModel{
  let read:ReturnType<typeof readStrongPilotCatalog>|undefined;
  let admittedKey:unknown;
  let admittedFetcher:typeof fetch|undefined;
  return async(credentials,fetcher,model=candidates['cloud-oss'].model)=>{
    if(!strongCatalogModels.some(candidate=>candidate===model))throw Error('STRONG_CATALOG_MODEL_DENIED');
    const key=object(credentials,['apiKey']).apiKey;
    if(!read){
      admittedKey=key;
      admittedFetcher=fetcher;
      read=readStrongPilotCatalog(credentials,fetcher,report);
    }
    if(admittedKey!==key||admittedFetcher!==fetcher)throw Error('STRONG_CATALOG_IDENTITY_CHANGED');
    const models=await read;
    return models.find(entry=>entry.model===model)!;
  };
}

export async function admitStrongPilot(credentials:unknown,fetcher:typeof fetch,inspectModel=inspectCloudTaskModel){
  const profile=deepSeekStrongPilotProfile;
  const metadata=await inspectModel(credentials,fetcher,profile.model);
  const fields=metadata.numericMetadata;
  if(metadata.model!==profile.model||fields.context_length!==profile.contextTokens||fields.max_model_len!==profile.contextTokens||
      fields.max_input_tokens!==undefined&&fields.max_input_tokens<profile.inputTokens||
      fields.max_output_tokens!==undefined&&fields.max_output_tokens<profile.outputTokens){
    throw Error('STRONG_CATALOG_LIMITS_CHANGED');
  }
  return {model:createStrongSyntheticModel(credentials,fetcher),profile,metadata};
}

export function createStrongSyntheticModel(credentials:unknown,fetcher:typeof fetch):AssistantModel{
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
  return Object.freeze({bound:Object.freeze(transport.bound),
    async complete(call:CompletionInput,beforeDispatch:()=>Promise<void>,observeBytes?:(bytes:number)=>void,deadline?:number){
      if(!(call.protocol===strongPilotProtocol&&call.phase==='understand')&&
         !(call.protocol===strongReviewProtocol&&call.phase==='check_changes'))throw Error('STRONG_PHASE_DENIED');
      return transport.complete(call.prompt,call.input,call.schema,beforeDispatch,observeBytes,deadline);
    },
  });
}
