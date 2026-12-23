/** Operator-installed local source replay. The same mounted application,
 * owning tenant, dated source capture and display-only node are required on
 * issuance and cold read. No flags, HTTP parameters or provider credentials. */
import {isDeepStrictEqual as same} from 'node:util';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {officialShape,officialQuestion,type OfficialProfile} from './analyzer-recognition-official-intent.ts';
import type {VerifiedSource} from '../../../packages/analyzer/src/financial-sources.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {Config} from './types.ts';
import type {NextRecognitionPublicationContext,NextRecognitionStaged} from './analyzer-next-store.ts';
import {recognitionDeterministicRequestBinding,readRecognitionApplicationArchive,type RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {operatorStatementArchiveAllowsOwner} from './analyzer-statement-source-archive.ts';
import {bindRecognitionMarketDisplay,isRecognitionMarketCapture,recognitionMarketDisplayPorts,type MarketSnapshot} from './analyzer-recognition-market-display.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {publishRecognitionMarketRoot} from './analyzer-recognition-single-ledger-publication.ts';
import {HttpError} from './types.ts';
type Grant=Readonly<{runtime:RecognitionDeterministicRuntime;owner:string;capture:MarketSnapshot;profile:OfficialProfile}>;
const grants=new WeakMap<object,Grant>();
import {marketPrefix as prefix,marketProfileRuntimes} from './analyzer-recognition-market-marker.ts';
const idFor=(capture:MarketSnapshot)=>'m_'+Buffer.from(capture.digest,'hex').toString('base64url');
export function installRecognitionMarketProfile(config:Config,runtime:RecognitionDeterministicRuntime,owner:string,capture:MarketSnapshot,profile:OfficialProfile='market/1'){
 const archive=readRecognitionApplicationArchive(runtime,config.pool);
 if((profile!=='market/1'&&profile!=='official/2')||config.environment!=='test'||!archive||!operatorStatementArchiveAllowsOwner(archive,owner)||!isRecognitionMarketCapture(capture))throw Error('MARKET_PROFILE_UNAVAILABLE');
 const key=recognitionDeterministicRequestBinding(runtime);
 if(grants.has(key))throw Error('MARKET_PROFILE_ALREADY_SET');
 const grant=Object.freeze({runtime,owner,capture,profile});grants.set(key,grant);marketProfileRuntimes.add(runtime);return ()=>{if(grants.get(key)===grant){grants.delete(key);marketProfileRuntimes.delete(runtime);}};
}
function active(binding:unknown,owner:string):Grant|undefined{
 if(!binding||typeof binding!=='object')return;
 const g=grants.get(binding);
 if(!g||g.owner!==owner||!isRecognitionMarketCapture(g.capture))return;
 const a=readRecognitionApplicationArchive(g.runtime,g.runtime.pool);
 return a&&operatorStatementArchiveAllowsOwner(a,owner)&&recognitionDeterministicRequestBinding(g.runtime)===binding?g:undefined;
}
const fresh=(b:JsonObject)=>b.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(b)&&b.checkpointHead===null&&b.checkpointMac===null;
/** Caller must supply a coordinator-issued stage when writing, or the verified
 * original signed receipt when reading, never an externally parsed stage. */
export function marketDisplayAnswer(s:NextRecognitionStaged,text:string,day:string,c:MarketSnapshot,profile:OfficialProfile):Answer|null{
 const request=officialQuestion(text,profile),id=idFor(c);
 const p=s.outcomes[0]?.nodes?.[0],root=s.execution?.outputs[0],out=root?.outputs[0],f=out?.fact;
 if(!request||day!==c.at.slice(0,10)||!isRecognitionMarketCapture(c)||!s.planDigest||!p||!f||
  !same(s.outcomes,[{id,status:'semantic_ready',nodes:[{id,visible:true,proof:'true',...officialShape(request).signature,
   parameters:officialShape(request).parameters,requestedOutputs:[recognitionResultKey]}]}])||
  !root||s.execution?.outputs.length!==1||root.id!==id||root.outputs.length!==1||out?.key!==recognitionResultKey)return null;
 const head=prefix+day+'. Это не предложение банка и не подтверждение права на программу.';
 if(f.quality==='unavailable'){
  if(s.execution?.status!=='unavailable')return null;
  return {registryVersion,mode:'unavailable',text:head+'\nДанных недостаточно для подтверждения. Код источника: '+f.reason+'.'};
 }
 if(s.execution?.status!==(f.quality==='exact'?'ok':'partial')||f.referenceEligible||f.type!=='display_result'||f.role!=='display'||
  f.provenance.adapter!==officialShape(request).adapter||f.provenance.captureDigest!==c.digest||f.provenance.retrievedAt!==c.at)return null;
 const v=f.value;
 if(!v||typeof v!=='object'||Array.isArray(v)||v.sourceKind!=='synthetic_official_source_replay'||(request.kind==='market_reference'?v.product!==request.product:!same(v.request,request))||
  v.accessDay!==day||v.bankOffer!==false||v.personalEligibility!=='not_established'||!Array.isArray(v.sources)||!v.sources.length||v.sources.length>6)return null;
 // Only signed native source fields are projected. Do not reuse the UI field
 // for live financial sources: a synthetic capture must never be shown as live.
 const lines=[head];
 for(const row of v.sources as unknown as VerifiedSource[]){
  if(!row||typeof row.title!=='string'||row.retrievedAt!==c.at||!Array.isArray(row.facts)||!row.facts.length)return null;
  lines.push(row.title+' ('+row.url+')'+(row.publishedDate?' — опубликовано '+row.publishedDate:'')+'.',
   ...row.facts.map(fact=>fact.label+': '+fact.value),...(row.notice?[row.notice]:[]));
 }
 if(f.quality==='partial'&&request.kind==='market_reference')lines.push('Подтверждённой средневзвешенной ставки в источнике нет.');
 return {registryVersion,mode:'deterministic',text:lines.join('\n')};
}
/** Receipt time identifies the historical request; only the trusted current
 * database clock can authorize the capture for a present-day display. */
export function marketCaptureCurrent(at:string,recordedAt:string,now:Date|undefined){
 if(!now||!Number.isFinite(+now))return false;
 const capture=Date.parse(at),record=Date.parse(recordedAt),current=now.toISOString();
 return Number.isFinite(capture)&&Number.isFinite(record)&&capture<=record&&record<=+now&&
  at.slice(0,10)===recordedAt.slice(0,10)&&at.slice(0,10)===current.slice(0,10);
}
export function verifiedMarketDisplay(binding:unknown,owner:string,basis:JsonObject,staged:NextRecognitionStaged,
 text:string,recordedAt:string,now:Date|undefined,answer:Answer,stamp?:{generation:string;revision:string;computedAt:string}){
 const g=active(binding,owner);
 if(!g||!fresh(basis)||!marketCaptureCurrent(g.capture.at,recordedAt,now))return false;
 const a=marketDisplayAnswer(staged,text,recordedAt.slice(0,10),g.capture,g.profile);return !!a&&same(answer,{...a,...stamp});
}
export async function tryPublishMarketDisplay(ctx:NextRecognitionPublicationContext,deadline:number,
 runtime:RecognitionDeterministicRuntime,owner:string){
 const key=recognitionDeterministicRequestBinding(runtime),g=active(key,owner);
 if(!g||!fresh(ctx.basis)||ctx.requiresStrictCalculatorReply||!officialQuestion(ctx.environment.question,g.profile))return false;
 const day=ctx.calendar.now.toISOString().slice(0,10);
 if(day!==g.capture.at.slice(0,10)||Date.parse(g.capture.at)>ctx.calendar.now.getTime())throw new HttpError(409,'AI_STATE_CHANGED');
 const source=await ctx.readRecognitionExtraction(recognitionWorkBudget(deadline));
 if(source.status!=='issued')return false;
 const b=bindRecognitionMarketDisplay(source.source,idFor(g.capture),g.profile);if(!b)return false;
 await publishRecognitionMarketRoot(ctx,deadline,b,()=>active(key,owner)===g,
  recognitionMarketDisplayPorts(b,g.capture,day),s=>marketDisplayAnswer(s,ctx.environment.question,day,g.capture,g.profile));
 return true;
}
