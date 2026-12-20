import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionLedgerPresentation,projectRecognitionLedgerStyle} from './analyzer-recognition-ledger-presentation.ts';
import {projectRecognition} from './analyzer-recognition-catalogue.ts';
import {bindRecognitionGlossary,projectRecognitionGlossaryOffer} from './analyzer-recognition-glossary.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionContract,inspectRecognitionWireEnvelope} from './analyzer-recognition-dispatch.ts';
import {recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import {candidates} from './benchmark-transport.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

/** Ordered, additive accounting of actual HTTP UTF-8 bytes including nested
 * JSON escaping. Baseline includes fixed field names, empty context/registry
 * containers and a blank system string. Never returns user text or registry. */
export function attributePublicProbeBytes(encoded:string){
 const observed=JSON.parse(encoded), [system,user]=observed.messages, payload=JSON.parse(user.content);
 const sysPrefix='Protocol '+recognitionContract.transportVersion+'\n'+recognitionWire.prompt;
 if(system.content!==sysPrefix+'\nJSON Schema:\n'+JSON.stringify(recognitionWire.semanticSchema))throw Error('PROBE_WIRE_FORMAT_CHANGED');
 const view=(content:string,original:string,registry:unknown,context:unknown)=>JSON.stringify({...observed,messages:[
  {...system,content},{...user,content:JSON.stringify({original,registry,context})}]});
 const full=view(system.content,payload.original,payload.registry,payload.context);
 if(full!==encoded)throw Error('PROBE_WIRE_FORMAT_CHANGED');
 const stages=[view('','',{},[]),view(sysPrefix,'',{},[]),view(system.content,'',{},[]),view(system.content,payload.original,{},[]),
  view(system.content,payload.original,{},payload.context),full].map(x=>Buffer.byteLength(x,'utf8'));
 const [envelope,prompt,schema,original,context,all]=stages as [number,number,number,number,number,number];
 return {formula:'additive-escaped-wire/1',fixedEnvelope:envelope,protocolAndPrompt:prompt-envelope,schemaWithLabel:schema-prompt,
  originalBeyondEmpty:original-schema,contextBeyondEmptyArray:context-original,registryBeyondEmptyObject:all-context,total:all};
}

/** This literal is only an offline demonstrator that calls the real source
 * binder. Neither it nor a free caller can declare a complete family to C07. */
export const supportedGlossaryProbe=(pathBytes:number,compact:boolean)=>supportedProbe('glossary',pathBytes,compact);
export const supportedLedgerStyleProbe=(pathBytes:number,compact:boolean)=>supportedProbe('ledger_style',pathBytes,compact);
function supportedProbe(lane:'glossary'|'ledger_style',pathMaxRequestBytes:number,compact:boolean){
 const glossary=lane==='glossary';
 const original=glossary?'Термин: аннуитетный платёж. О чём тут вообще речь?':
  'Какая сумма доходов за октябрь 2026 года; подача ответа: «читаю на бегу»';
 // Fixture basis for the local calendar binder only. No account IDs, source
 // data, balances or cached results may be copied into the projected context.
 const scope:JsonObject={...(glossary?{}:{ownerId:'fixture',generation:'fixture-generation',chatId:'fixture-chat',chatEpoch:'fixture-epoch',
  dataRevision:'0',accessRevision:'0',globalRevision:0,asOf:'2026-12-18T19:00:00.000Z',timezone:'Europe/Moscow'}),
  registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
 const budget=()=>recognitionWorkBudget(1000,()=>0,65536),frame={requestId:'profile-probe-public-'+lane,
  sourceDigest:recognitionDigest(original),basisDigest:recognitionDigest(scope)};
 const held=issueRecognitionExtractionSource(frame,original,{basisDigest:frame.basisDigest,entities:[],complete:true},budget());
 if(held.status!=='issued')throw Error('PUBLIC_PROBE_SOURCE_UNAVAILABLE');
 try{
  const needs=[{id:'request'}];
  const glossaryOffer=glossary?bindRecognitionGlossary(held.source,scope,budget()):null;
  const styleOffer=glossary?null:bindRecognitionLedgerPresentation(held.source,scope,budget());
  const slice=glossaryOffer?projectRecognitionGlossaryOffer(glossaryOffer,held.source,needs):
   styleOffer?projectRecognitionLedgerStyle(styleOffer,held.source,needs):null;
  if(!slice)throw Error('PUBLIC_PROBE_SOURCE_UNAVAILABLE');
  const basis={...frame,contextDigest:recognitionDigest(slice.context)};
  const issued=projectRecognition(slice,basis,slice.context,recognitionWire.bytePolicy.semanticMaxRequestBytes);
  if(issued.status!=='projection_ready')throw Error('PUBLIC_PROBE_SOURCE_UNAVAILABLE');
  const r=inspectRecognitionWireEnvelope({original,model:candidates['cloud-oss'].model,maxOutputTokens:200,context:slice.context,
   basis,projection:issued.projection,pathMaxRequestBytes,compact});
  if(r.status!=='encoded')return {status:r.status,utf8Bytes:r.bytes,admission:'BLOCKED',paidCalls:0};
  return {status:glossary?'SUPPORTED_GLOSSARY_BODY_ONLY':'SUPPORTED_LEDGER_STYLE_BODY_ONLY',admission:'BLOCKED',paidCalls:0,
   representation:r.representation,wireDigest:r.wireDigest,leafCandidates:issued.projection.leafCandidates,
   sourceDigest:basis.sourceDigest,publicContextItems:slice.context.length,byteBreakdown:attributePublicProbeBytes(r.body)};
 }finally{retireRecognitionExtractionSource(held.source);}
}
