import {tokenCost} from './cost.ts';
import type {DispatchBound,TokenPrice} from './cost.ts';
export const cloudOssModel='openai/gpt-oss-120b';
// Classifier/old receipts keep their original price. New analyzer dispatches
// have an independent, immutable, dated internal provider+tariff identity.
export const flashModel='deepseek-ai/DeepSeek-V4.1-Flash-1214';
// Cloud.ru's observed wire label for this dated, provider-locked deployment.
// Never use this family label as a requested model or as a price selector.
export const flashReportedAlias='deepseek-ai/DeepSeek-V4.1-Flash' as const;
export const flashPrice=Object.freeze({version:'cloud-internal-261229-flash1214',currency:'RUB',inputRubPerMillion:'24.4122',outputRubPerMillion:'122'} as const);
export const flashContext=1048576;
export const flashOutputBound=8192; // includes reasoning and final content
export const flashInputBound=131072; // also sent as the Cloud.ru prompt-token cap
export const flashRoute=Object.freeze({only:Object.freeze(['Cloud.ru']),allow_fallbacks:false,max_price:Object.freeze({prompt:24.4122,completion:122})});
export const isFlashPrice=(p:TokenPrice)=>p.version===flashPrice.version&&p.currency==='RUB'&&p.inputRubPerMillion===flashPrice.inputRubPerMillion&&p.outputRubPerMillion===flashPrice.outputRubPerMillion;


export const deepSeekStrongPilotProfile=Object.freeze({
  version:'cashneuro-deepseek-v4-pro-synthetic/1',
  provider:'cloud',
  model:'deepseek-ai/DeepSeek-V4-Pro',
  hosting:'cloud_ru_internal',
  dataClass:'synthetic_only',
  contextTokens:1048576,
  maxRequestBytes:65536,
  inputTokens:73728,
  outputTokens:4096,
  timeoutMs:90000,
  price:Object.freeze({version:'cloud-internal-261203-deepseek-v4-pro',currency:'RUB',inputRubPerMillion:'183',outputRubPerMillion:'732'}),
} as const);

/** Exact request-bound quote, not an ordinary project spending limit.
 * A weak-only permit encodes its roster in the strictly validated quote.
 * Keeping the v1 envelope allows old mixed permits to remain readable. */
export type AcceptanceModelMode='mixed'|'weak_only';
type WeakQuote=Pick<DispatchBound,'inputTokens'|'outputTokens'>&{price:TokenPrice};
function denied():never{throw Error('STAGING_ACCEPTANCE_AUTHORIZATION_DENIED');}
export function acceptanceBatchQuote(requests:number,weak:WeakQuote,mode:AcceptanceModelMode='mixed'){
 if(!Number.isSafeInteger(requests)||requests<1||requests>25||!['mixed','weak_only'].includes(mode))return denied();
 const each=BigInt(mode==='weak_only'?3:2)*tokenCost(weak.price,weak.inputTokens,weak.outputTokens);
 const strong=deepSeekStrongPilotProfile;
 return BigInt(requests)*(each+(mode==='mixed'?tokenCost(strong.price,strong.inputTokens,strong.outputTokens):0n));
}
export function acceptanceBatchMode(requests:number,weak:WeakQuote,quoteAtoms:string):AcceptanceModelMode{
 if(quoteAtoms===acceptanceBatchQuote(requests,weak,'weak_only').toString())return 'weak_only';
 if(quoteAtoms===acceptanceBatchQuote(requests,weak,'mixed').toString())return 'mixed';
 return denied();
}
