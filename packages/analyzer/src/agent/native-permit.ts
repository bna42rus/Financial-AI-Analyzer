import {flashModel,flashOutputBound,isFlashPrice} from '../cloud-model-prices.ts';
/** Distinct operator authority, never interchangeable with legacy 1–3-slot
 * acceptance or with an ordinary paid account. Contains no password or text. */
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {acceptanceQuestionHash} from '../staging-acceptance-authorization.ts';
import {rubAmount,tokenCost,tokenPrice,type DispatchBound,type TokenPrice} from '../cost.ts';
import {parseAgentLimits,type AgentLimits} from './limits.ts';
export const nativeAgentVersion='cashneuro-native-agent-permit/1' as const;
export type NativeRequest={id:string;chatId:string;chatEpoch:string;questionSha256:string;publicResearch:boolean};
export const targetedVersion='cashneuro-agent-targeted-diagnostic/1' as const;
type CommonPermit={runId:string;campaignId:string;campaignStartsAt:string;campaignExpiresAt:string;campaignCapRub:string;userId:string;dataset:'empty_workspace'|'standard_ledger'|'goal_history'|'credit_ledger';
 releaseSha:string;sourceSha256:string;manifestSha256:string;parentScope:string;budgetCohort:string;webPolicySha256:string|null;generation:string;dataRevision:string;globalRevision:number;
 sealSha256:string|null;policy:AgentLimits;bound:DispatchBound;price:TokenPrice;quoteAtoms:string;capRub:string;startsAt:string;expiresAt:string;requests:NativeRequest[]};
export type NativeAgentPermit=CommonPermit&{version:typeof nativeAgentVersion;offlineSha256:string};
export type TargetedPermit=CommonPermit&{version:typeof targetedVersion;targetedSha256:string};
export type AgentSpendScope=NativeAgentPermit|TargetedPermit;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u,hash=/^[a-f0-9]{64}$/u;
export const denyNative=():never=>{throw new Error('STAGING_AGENT_AUTHORITY_DENIED');};
const keys=(a:unknown,v:string)=>!!a&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).sort().join(' ')===v.split(' ').sort().join(' ');
const is=(r:RegExp,v:unknown)=>typeof v==='string'&&r.test(v);
const stamp=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function nativeAgentQuote(n:number,max:number,b:DispatchBound,p:TokenPrice){
 if(!Number.isSafeInteger(n)||n<1||n>25||!Number.isSafeInteger(max)||max<1||max>8||!keys(b,'modelVersion inputTokens outputTokens')||!['openai/gpt-oss-120b',flashModel].includes(b.modelVersion)||b.modelVersion===flashModel&&(!isFlashPrice(p)||b.inputTokens!==131072||![2400,flashOutputBound].includes(b.outputTokens))||![b.inputTokens,b.outputTokens].every(v=>Number.isSafeInteger(v)&&v>0&&v<=1048576))return denyNative();
 return BigInt(n)*BigInt(max)*tokenCost(tokenPrice(p),b.inputTokens,b.outputTokens);
}
// An exception to the four-request diagnostic cap applies only to the exact
// ordered, seven-turn, one-chat M13 fixture; all other grants keep the old cap.
function exactLongMemory(a:AgentSpendScope){return a.requests.length===7&&a.dataset==='standard_ledger'&&a.campaignCapRub==='90.00'&&a.policy.maxModelCalls===3&&a.requests.every(r=>!r.publicResearch&&r.chatId===a.requests[0]!.chatId&&r.chatEpoch===a.requests[0]!.chatEpoch)&&createHash('sha256').update(a.requests.map(r=>r.questionSha256).join('|')).digest('hex')==='03944bab47cf95a0ae920812f8ef526f4b015bdd764db2fa07a0cac51020fd7f';}
function parseScope(v:unknown,diagnostic:boolean):AgentSpendScope{
 const evidence=diagnostic?'targetedSha256':'offlineSha256';
 if(!keys(v,'version runId campaignId campaignStartsAt campaignExpiresAt campaignCapRub userId dataset releaseSha sourceSha256 manifestSha256 '+evidence+' parentScope budgetCohort webPolicySha256 generation dataRevision globalRevision sealSha256 policy bound price quoteAtoms capRub startsAt expiresAt requests'))return denyNative();
 const a=v as AgentSpendScope;
 if(a.version!==(diagnostic?targetedVersion:nativeAgentVersion)||!is(uuid,a.campaignId)||a.campaignId===a.runId||!stamp(a.campaignStartsAt)||!stamp(a.campaignExpiresAt)||!is(/^(?:0|[1-9]\d{0,3})(?:\.\d{1,2})?$/u,a.campaignCapRub)||rubAmount(a.campaignCapRub)>1000_000_000_000n||!is(uuid,a.runId)||!is(/^[a-zA-Z0-9_-]{1,256}$/u,a.userId)||!['empty_workspace','standard_ledger','goal_history','credit_ledger'].includes(a.dataset)||
 !is(/^[a-f0-9]{40}$/u,a.releaseSha)||![a.sourceSha256,a.manifestSha256,(v as Record<string,unknown>)[evidence],a.parentScope,a.budgetCohort].every(x=>is(hash,x))||!is(uuid,a.generation)||
 !is(/^(?:0|[1-9]\d{0,18})$/u,a.dataRevision)||!Number.isSafeInteger(a.globalRevision)||a.globalRevision<0||
 !(a.dataset==='empty_workspace'?a.sealSha256===null:is(hash,a.sealSha256))||!stamp(a.startsAt)||!stamp(a.expiresAt)||
 Date.parse(a.expiresAt)<=Date.parse(a.startsAt)||Date.parse(a.expiresAt)-Date.parse(a.startsAt)>7200000||
 !Array.isArray(a.requests)||!a.requests.length||a.requests.length>25||new Set(a.requests.map(r=>r?.id)).size!==a.requests.length||
 !a.requests.every(r=>keys(r,'id chatId chatEpoch questionSha256 publicResearch')&&typeof r.publicResearch==='boolean'&&[r.id,r.chatId,r.chatEpoch].every(x=>is(uuid,x))&&is(hash,r.questionSha256)))return denyNative();
 const policy=parseAgentLimits(a.policy);if(a.webPolicySha256===null?policy.maxExternalRequests!==0||a.requests.some(r=>r.publicResearch):!is(hash,a.webPolicySha256)||policy.maxExternalRequests!==2||!a.requests.some(r=>r.publicResearch))return denyNative();
 if(!is(/^(?:0|[1-9]\d{0,3})(?:\.\d{1,2})?$/u,a.capRub)||rubAmount(a.capRub)>1000_000_000_000n||!is(/^[1-9]\d{0,12}$/u,a.quoteAtoms))return denyNative();
 const q=nativeAgentQuote(a.requests.length,policy.maxModelCalls,a.bound,a.price);
 if(Date.parse(a.campaignStartsAt)>Date.parse(a.startsAt)||Date.parse(a.expiresAt)>Date.parse(a.campaignExpiresAt)||Date.parse(a.campaignExpiresAt)-Date.parse(a.campaignStartsAt)>86400000||rubAmount(a.capRub)>rubAmount(a.campaignCapRub)||q.toString()!==a.quoteAtoms||q>rubAmount(a.capRub))return denyNative();if(diagnostic&&(policy.maxModelCalls>3||rubAmount(a.campaignCapRub)>100_000_000_000n||a.webPolicySha256!==null||a.requests.length>4&&!exactLongMemory(a)||a.manifestSha256!=='5c61b470cdce4f265d860953cda768397e40637720c586fe97c32cbcf131976e'))return denyNative();return structuredClone(a);
}
export const parseNativeAgentPermit=(v:unknown):NativeAgentPermit=>parseScope(v,false) as NativeAgentPermit;
export const parseTargetedPermit=(v:unknown):TargetedPermit=>parseScope(v,true) as TargetedPermit;
export function assertNativeAgentRequest(a:AgentSpendScope,x:{releaseSha:string;sourceSha256:string;manifestSha256:string;now:Date;userId:string;body:unknown;bound:DispatchBound;price:TokenPrice}){
 if(!keys(x.body,'id chatId chatEpoch generation globalRevision text'))return denyNative();const b=x.body as Record<string,unknown>,r=a.requests.find(i=>i.id===b.id);
 if(!r||!Number.isFinite(x.now.getTime())||x.now.getTime()<Date.parse(a.startsAt)||x.now.getTime()>=Date.parse(a.expiresAt)||a.releaseSha!==x.releaseSha||a.sourceSha256!==x.sourceSha256||a.manifestSha256!==x.manifestSha256||a.userId!==x.userId||
 b.chatId!==r.chatId||b.chatEpoch!==r.chatEpoch||b.generation!==a.generation||b.globalRevision!==a.globalRevision||acceptanceQuestionHash(b.text)!==r.questionSha256||
 !isDeepStrictEqual(a.bound,x.bound)||!isDeepStrictEqual(a.price,x.price))return denyNative();return r;
}
export const nativeHash=(s:Uint8Array|string)=>createHash('sha256').update(s).digest('hex');

export const nativeRequestPolicy=(a:AgentSpendScope,id:string)=>({...a.policy,maxExternalRequests:a.requests.find(r=>r.id===id)?.publicResearch?a.policy.maxExternalRequests:0});
