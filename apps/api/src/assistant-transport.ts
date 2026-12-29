import {flashModel,flashOutputBound,flashRoute,flashInputBound} from '../../../packages/analyzer/src/cloud-model-prices.ts';
import { createBenchmarkTransport, createRecognitionHttpPort, createFlashCompletionTransport } from './benchmark-transport.ts';
import { assistantVersion } from '../../../packages/analyzer/src/assistant-plan.ts';
import type { AssistantJournal, AssistantModel, CompletionInput } from './assistant-workflow.ts';
import type { RecognitionCertificate, RecognitionDispatch } from './analyzer-recognition-dispatch.ts';

/** Reuse the durable request journal and the HTTP executor with the exact quoted body. */
export async function callRecognitionPrimary(
  credentials: unknown,
  fetcher: typeof fetch,
  active: RecognitionCertificate,
  quote: RecognitionDispatch,
  journal: AssistantJournal,
  dispatch: 'allow' | 'replay_only',
) {
  const { recognitionCallContract, recognitionDispatchBody } = await import('./analyzer-recognition-dispatch.ts');
  const { nextModelCall } = await import('./analyzer-next-model-call.ts');
  const body = recognitionDispatchBody(quote, active);
  const cert = quote.certificate,recognitionContract=recognitionCallContract(quote);
  const model = cert.provider === 'yandex' ? /^gpt:\/\/[a-z0-9]{20}\/(.+)$/u.exec(cert.model)?.[1] : cert.model;
  if (!model) throw new TypeError('ANALYZER_DISPATCH_MISMATCH');
  const call: CompletionInput = Object.freeze({
    phase: 'understand',
    protocol: recognitionContract.transportVersion,
    prompt: recognitionContract.promptHash,
    schema: recognitionContract.schemaHash,
    input: Object.freeze({ wireDigest: quote.wireDigest, profile: cert.primaryProfileId, revision: cert.revision }),
  });
  const adapter: AssistantModel = {
    bound: quote.bound,
    async complete(input, beforeDispatch, observeBytes, deadline) {
      if (input !== call) throw new TypeError('ANALYZER_DISPATCH_MISMATCH');
      const send = createRecognitionHttpPort({ provider: cert.provider, model, contextTokens: cert.contextLimit, price: cert.price },
        credentials, fetcher, { ...cert.contract, ...cert });
      return send(body, beforeDispatch, observeBytes, deadline);
    },
  };
  return nextModelCall(adapter, journal, call, 0, dispatch, false, quote.deadline - quote.tailMs);
}

/** Explicit credentials/fetch only. No environment key lookup or runtime
 * enablement. Reuses the existing strict HTTP/usage/unknown-delivery parser. */
export function createCloudAssistantModel(credentials: unknown, fetcher: typeof fetch, purpose: 'assistant'|'classification' = 'assistant', experimentalProtocol?:'cashneuro-intent-prototype/1',flash=false,historicalFlashFixture=false): AssistantModel {
  if(experimentalProtocol!==undefined&&(experimentalProtocol!=='cashneuro-intent-prototype/1'||purpose!=='assistant'))throw Error('ASSISTANT_TRANSPORT_CHANGED');
  let expected: CompletionInput | undefined;
  if(flash&&purpose==='classification')throw Error('CLASSIFICATION_MODEL_CHANGED');
  const build=(bound:AssistantModel['bound'],prompt:string,input:unknown,schema:unknown)=>{
    if (!expected || prompt !== expected.prompt || input !== expected.input || schema !== expected.schema) throw Error('ASSISTANT_TRANSPORT_CHANGED');
    return assistantWireBody(expected,bound,experimentalProtocol);
  };
  if(historicalFlashFixture&&(!flash||fetcher===globalThis.fetch||(credentials as {apiKey?:string}).apiKey!=='synthetic-assistant-key-for-tests-only'))throw Error('AGENT_TEST_PROVIDER_REQUIRED');
  const transport=flash?createFlashCompletionTransport(credentials,fetcher,build,98304):
    createBenchmarkTransport('cloud-oss',credentials,fetcher,'empty-tools',(_candidate,...args)=>build(...args),90000,purpose==='assistant'?98304:65536);
  // Reserve exactly the same output ceiling sent to HTTP. Classification
  // batches need more space than the bounded multi-step assistant plan.
  transport.bound.outputTokens=purpose==='classification'?4096:flash&&!historicalFlashFixture?flashOutputBound:2400;
  Object.freeze(transport.bound);
  let running = false;
  return { bound: transport.bound, async complete(input, beforeDispatch,observeBytes,deadline) {
    if((input.protocol==='cashneuro-category-classification/4')!==(purpose==='classification'))throw Error('ASSISTANT_TRANSPORT_CHANGED');
    if(input.protocol!==undefined&&input.protocol!=='cashneuro-category-classification/4'&&
       !(experimentalProtocol==='cashneuro-intent-prototype/1'&&
          (input.protocol==='cashneuro-agent/1'&&input.phase==='agent_action'||input.protocol==='cashneuro-next-review/1'&&input.phase==='check_changes'||
           input.protocol==='cashneuro-understanding-compact/1'&&input.phase==='understand')))throw Error('ASSISTANT_TRANSPORT_CHANGED');
    if (running) throw Error('ASSISTANT_CONCURRENT_DISPATCH'); running = true; expected = input;
    try { const r = await transport.complete(input.prompt, input.input, input.schema, beforeDispatch,observeBytes,deadline); return { value: r.value, usage: r.usage }; }
    finally { expected = undefined; running = false; }
  } };
}

export function assistantWireBody(call:CompletionInput,bound:{modelVersion:string;outputTokens:number},protocol?:'cashneuro-intent-prototype/1'){
 // Agent tool schemas live once, in the system response contract. The user
 // context contains the offered tool/kind index, not a second schema copy.
 let payload=call.input;
 if(call.protocol==='cashneuro-agent/1'&&payload&&typeof payload==='object'&&'schemas'in payload&&Array.isArray(payload.schemas)){
  payload={...payload,schemas:payload.schemas.map((v:{tool:string;kind?:string})=>({tool:v.tool,...(v.kind?{kind:v.kind}:{})}))};
 }
 const encode=(schema:unknown)=>JSON.stringify({model:bound.modelVersion,...(bound.modelVersion===flashModel?{provider:flashRoute,truncate_prompt_tokens:flashInputBound}:{}),messages:[
  {role:'system',content:'Protocol '+(call.protocol??protocol??assistantVersion)+'\n'+call.prompt+'\nJSON Schema:\n'+JSON.stringify(schema)},
  {role:'user',content:JSON.stringify(payload)},
 ],temperature:0,stream:false,n:1,max_completion_tokens:bound.outputTokens,response_format:{type:'json_object'}});
 if(protocol&&call.phase==='understand')return encode(compactUnderstandingWireSchema(call.schema));
 const ordinary=encode(compactAssistantSchema(call.schema));
 if(protocol||Buffer.byteLength(ordinary)<62000)return ordinary;
 // The legacy extended schema crossed its supported body envelope. Use
 // equivalent enum/definition compaction without altering server validation.
 const compact=encode(compactUnderstandingWireSchema(call.schema));
 return Buffer.byteLength(compact)<Buffer.byteLength(ordinary)?compact:ordinary;
}

/** Deduplicate identical schema nodes, including calculator continuations.
 * The server keeps the original closed schema; no constraint is removed. */
export function compactAssistantSchema(schema: unknown,minLength=96,shortNames=false): unknown {
  const counts=new Map<string,number>(),nodes=new Map<string,any>();
  const walk=(v:any)=>{if(!v||typeof v!=='object')return;if(Array.isArray(v)){v.forEach(walk);return;}if(typeof v.type==='string'||Array.isArray(v.anyOf)||minLength<96&&Array.isArray(v.enum)){const key=JSON.stringify(v);if(key.length>=minLength){counts.set(key,(counts.get(key)??0)+1);nodes.set(key,v);}}Object.values(v).forEach(walk);};
  walk(schema);
  const names=new Map([...counts].filter(([,count])=>count>1).map(([key],i)=>[key,shortNames?i.toString(36):'d'+(i+1)]));
  const convert=(v:any,definition?:string):any=>{if(!v||typeof v!=='object')return v;if(Array.isArray(v))return v.map(x=>convert(x));const key=JSON.stringify(v),name=names.get(key);if(name&&key!==definition)return {$ref:'#/$defs/'+name};return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,convert(x)]));};
  const root=convert(schema);
  if(names.size)root.$defs=Object.fromEntries([...names].map(([key,name])=>[name,convert(nodes.get(key),key)]));
  // A repeated parent can leave its children referenced only once. Inline
  // those definitions instead of paying for a definition and a reference.
  if(root.$defs)for(;;){
    const uses=new Map<string,number>();
    const count=(v:any)=>{if(!v||typeof v!=='object')return;if(typeof v.$ref==='string')uses.set(v.$ref,(uses.get(v.$ref)??0)+1);Object.values(v).forEach(count);};count(root);
    const single=Object.entries(root.$defs).filter(([name])=>(uses.get('#/$defs/'+name)??0)<=1);if(!single.length)break;
    for(const [name,node]of single){delete root.$defs[name];const ref='#/$defs/'+name;const inline=(v:any):any=>{if(!v||typeof v!=='object')return v;if(v.$ref===ref)return node;for(const [key,x]of Object.entries(v))v[key]=inline(x);return v;};inline(root);}
  }
  return root;
}

/** JSON Schema string enums imply their type. Keep every accepted value and
 * the original journal fingerprint, which uses the server contract. */
export function compactUnderstandingWireSchema(schema:unknown):unknown{
 let logicalSelection=false,aggregate=false;
 const strip=(value:unknown):unknown=>{
  if(Array.isArray(value))return value.map(strip);
  if(!value||typeof value!=='object')return value;
  const object=value as Record<string,unknown>;
  if(Object.hasOwn(object,'rowSelection')&&Object.hasOwn(object,'groupFilter'))logicalSelection=true;
  if(Array.isArray(object.enum)&&object.enum.includes('aggregate_read'))aggregate=true;
  const stringEnum=object.type==='string'&&Array.isArray(object.enum)&&object.enum.every(entry=>typeof entry==='string');
  return Object.fromEntries(Object.entries(object).filter(([key])=>!stringEnum||key!=='type').map(([key,entry])=>[key,strip(entry)]));
 };
 const stripped=strip(schema);
 // The extended analytical contract repeats smaller schema nodes. Older
 // logical contracts retain their original serialized transport schema.
 return compactAssistantSchema(stripped,logicalSelection||aggregate?40:48,aggregate);
}
