/** Offline diagnostic; not imported by main/server. It never uses credentials,
 * instantiates a provider, asks for a budget reservation, or returns a quote. */
import {isDeepStrictEqual as same} from 'node:util';
import {attributePublicProbeBytes} from './analyzer-recognition-probe-retention.ts';
import {baseMonthlyCost,tokenPrice,tokenCost} from '../../../packages/analyzer/src/cost.ts';
import {candidates,completionEndpoints} from './benchmark-transport.ts';
import {recognitionWire,recognitionDigest} from './analyzer-recognition-wire.ts';
import {projectRecognition} from './analyzer-recognition-catalogue.ts';
import {recognitionContract,inspectRecognitionWireEnvelope,prepareRecognitionDispatch} from './analyzer-recognition-dispatch.ts';
import type {RecognitionCertificate} from './analyzer-recognition-dispatch.ts';
const primary=candidates['cloud-oss'],ids=['narrow','broad'] as const,maxOutputTokens=200,turnMs=45000,tailMs=2000;
export type ProfileProbeId=typeof ids[number];
const version='cashneuro-recognition-profile-probe/1',claimVersion='cashneuro-recognition-public-profile-claims/1';
const invalid=():never=>{throw Error('PUBLIC_PROFILE_CLAIMS_INVALID');};
const digest=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(v);
const name=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$(?![\s\S])/u.test(v);
const num=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
function exact(v:unknown,keys:readonly string[]):v is Record<string,unknown>{
 if(!v||typeof v!=='object'||Object.getPrototypeOf(v)!==Object.prototype||Reflect.ownKeys(v).length!==keys.length)return false;
 return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return d?.enumerable&&Object.hasOwn(d,'value');});
}
const hashContract={...recognitionContract,planHash:recognitionWire.planHash,bytePolicyHash:recognitionDigest(recognitionWire.bytePolicy)};
const outer=(sourceSha256:string)=>({version,sourceSha256,status:'OFFLINE_ONLY',admission:'BLOCKED',paidCalls:0,
 liveProviderContacted:false,contract:hashContract,provider:primary.provider,endpoint:completionEndpoints[primary.provider],
 model:primary.model,outputCapForProbe:maxOutputTokens,turnMs,tailMs});
function source(id:ProfileProbeId){
 const original=id==='narrow'?'Объясни расчёт комиссии в гипотетическом примере.':'Сравни условия и общую стоимость двух условных вариантов.';
 const context:string[]=[],basis={requestId:'public-probe-'+id,sourceDigest:recognitionDigest(original),
  basisDigest:recognitionDigest({scope:'synthetic',id}),contextDigest:recognitionDigest(context)};
 const p=projectRecognition(id==='narrow'?{candidates:['calc:fee_assessment'],complete:true}:{candidates:[],complete:false},
  basis,context,recognitionWire.bytePolicy.semanticMaxRequestBytes);
 if(p.status!=='projection_ready')throw Error('PUBLIC_PROFILE_PROJECTION_UNAVAILABLE');
 return {original,context,basis,projection:p.projection};
}
export function profileProbeBody(id:ProfileProbeId,pathMaxRequestBytes:number,compact:boolean){
 if(!ids.includes(id)||!num(pathMaxRequestBytes,1,1_000_000_000)||typeof compact!=='boolean')return invalid();
 return inspectRecognitionWireEnvelope({...source(id),model:primary.model,maxOutputTokens,pathMaxRequestBytes,compact});
}
export function recognitionProfileChallenge(sourceSha256:string,pathBytes:number=recognitionWire.bytePolicy.semanticMaxRequestBytes,compact=false){
 if(!digest(sourceSha256))return invalid();
 return {...outer(sourceSha256),pathBytes,compact,metadataSource:'CHECKED_OUT_WEAK_PROVIDER_CATALOGUE_NOT_LIVE',counterStatus:'NO_COUNTER_RECEIPTS',
  requiredClaimsFormat:claimVersion,samples:ids.map(id=>{
   const r=profileProbeBody(id,pathBytes,compact);return r.status==='encoded'?
    {id,status:'ENCODED',utf8Bytes:r.bytes,wireDigest:r.wireDigest,representation:r.representation,byteBreakdown:attributePublicProbeBytes(r.body)}:{id,status:r.status,utf8Bytes:r.bytes};
  })};
}
/** Empty public claim form, deliberately invalid until actual evidence is supplied. */
export function recognitionProfileClaimForm(sourceSha256:string,pathBytes:number=recognitionWire.bytePolicy.semanticMaxRequestBytes,compact=false){
 const manifest=recognitionProfileChallenge(sourceSha256,pathBytes,compact);
 return {version:claimVersion,sourceSha256,certificate:{
  contract:recognitionContract,primaryProfileId:null,revision:null,provider:primary.provider,endpoint:completionEndpoints[primary.provider],
  model:primary.model,counterId:null,templateHash:null,deploymentScope:'staging',pathMaxRequestBytes:pathBytes,
  maxRequestBytes:Math.min(pathBytes,recognitionWire.bytePolicy.semanticMaxRequestBytes),contextLimit:null,outputLimit:null,
  p95Ms:null,timeoutMs:null,features:compact?['registry_compact']:[],price:{...primary.price}},
  samples:manifest.samples.map(s=>({id:s.id,wireDigest:s.wireDigest??null,counterId:null,templateHash:null,model:primary.model,
   method:null,inputBound:null,monthlyCount:null}))};
}
function cert(v:unknown):RecognitionCertificate{
 const keys=['contract','primaryProfileId','revision','provider','endpoint','model','counterId','templateHash','deploymentScope',
  'pathMaxRequestBytes','maxRequestBytes','contextLimit','outputLimit','p95Ms','timeoutMs','features','price'];
 if(!exact(v,keys)||!exact(v.contract,Object.keys(recognitionContract))||!same(v.contract,recognitionContract)||
  v.deploymentScope!=='staging'||!name(v.primaryProfileId)||!name(v.revision)||!name(v.counterId)||!digest(v.templateHash)||
  v.provider!==primary.provider||v.endpoint!==completionEndpoints[primary.provider]||v.model!==primary.model||
  !num(v.pathMaxRequestBytes,1,1_000_000_000)||v.maxRequestBytes!==Math.min(v.pathMaxRequestBytes,recognitionWire.bytePolicy.semanticMaxRequestBytes)||
  !num(v.contextLimit,1,primary.contextTokens)||!num(v.outputLimit,maxOutputTokens,v.contextLimit)||
  !num(v.timeoutMs,1,90000)||!num(v.p95Ms,1,v.timeoutMs)||
  !(same(v.features,[])||same(v.features,['registry_compact']))||!exact(v.price,Object.keys(primary.price))||
  !same(tokenPrice(v.price),primary.price))return invalid();
 return v as unknown as RecognitionCertificate;
}
export async function inspectRecognitionProfileClaims(value:unknown,sourceSha256:string){
 if(!digest(sourceSha256)||!exact(value,['version','sourceSha256','certificate','samples'])||
  value.version!==claimVersion||value.sourceSha256!==sourceSha256||!Array.isArray(value.samples)||value.samples.length!==ids.length)return invalid();
 const certificate=cert(value.certificate),rows=[];let total=0n,countedCalls=0;
 for(const [index,id] of ids.entries()){
  const s=value.samples[index];
  if(!exact(s,['id','wireDigest','counterId','templateHash','model','method','inputBound','monthlyCount'])||
   s.id!==id||!digest(s.wireDigest)||s.counterId!==certificate.counterId||s.templateHash!==certificate.templateHash||s.model!==certificate.model||
   (s.method!=='exact'&&s.method!=='certified_upper')||!num(s.inputBound,1,certificate.contextLimit)||!num(s.monthlyCount,0,1_000_000))return invalid();
  const profile=await prepareRecognitionDispatch({...source(id),deploymentScope:'staging',primaryProfileId:certificate.primaryProfileId,
    requiredFeatures:[],maxOutputTokens,deadline:turnMs,tailMs},certificate,{
    now:()=>0,current:async()=>true,countTokens:async(_b,hash)=>{
     countedCalls++;
     if(s.wireDigest!==hash)throw Error('PROFILE_PROBE_COUNTER_MISMATCH');
     return {wireDigest:hash,counterId:certificate.counterId,model:certificate.model,
      templateHash:certificate.templateHash,method:s.method as 'exact'|'certified_upper',inputBound:s.inputBound as number};
    }});
  if(profile.status!=='ready'){rows.push({id,status:profile.status});continue;}
  // Validate and discard the quote. The CLI has no send path or keys.
  const ceiling=profile.quote.reserveAtoms;
  if(ceiling!==tokenCost(primary.price,s.inputBound,maxOutputTokens))return invalid();
  total+=ceiling*BigInt(s.monthlyCount);
  rows.push({id,status:'MATCHED_PUBLIC_CLAIM',bytes:profile.quote.bytes,wireDigest:profile.quote.wireDigest,
   representation:profile.quote.representation,ceilingAtoms:ceiling.toString(),monthlyCount:s.monthlyCount});
 }
 const matched=rows.every(r=>r.status==='MATCHED_PUBLIC_CLAIM');
 const anyVolume=value.samples.some(s=>s.monthlyCount>0);
 return {...outer(sourceSha256),claimsComparison:matched?'MATCHED_TWO_SAMPLES':'MISMATCH_OR_LIMIT',counterChecks:countedCalls,samples:rows,
  declaredMixCeiling:matched&&anyVolume?{atoms:total.toString(),atMost100Rub:total<=baseMonthlyCost}:null,
  verifiedLiveUsage:false,remaining:['TRUSTED_PROFILE_AND_COUNTER_PROVENANCE','ACTUAL_END_TO_END_PATH_AND_USAGE',
   'SOURCE_BOUND_SEMANTIC_REBIND_AND_INDEPENDENT_QUALITY','OBSERVED_MONTHLY_MIX','EXPLICIT_LIVE_TRIAL_BUDGET_AND_RELEASE_ADMISSION']};
}
