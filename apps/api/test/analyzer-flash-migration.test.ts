import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Pool} from 'pg';
import {assistantTariffSource,checkAssistantStagingSettings} from '../src/analyzer-assistant-settings.ts';
import {classifierProvider,createStagingAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createCloudAssistantModel,assistantWireBody} from '../src/assistant-transport.ts';
import {inspectCloudTaskModel} from '../src/task-trial.ts';
import {flashPrice,flashContext,flashModel,flashInputBound,cloudOssModel,flashRoute} from '../../../packages/analyzer/src/cloud-model-prices.ts';
import {tokenCost} from '../../../packages/analyzer/src/cost.ts';
import type {CompletionInput} from '../src/assistant-workflow.ts';
const key={apiKey:'testing-synthetic-offline-key-only'},now=()=>new Date('2026-12-29T08:00:00Z');
const card={id:flashModel,context_length:flashContext,max_model_len:flashContext,structure_output:true,function_calling:true,reasoning:true,metadata:{provider:'cloud.ru',is_billable:true,type:'llm',prompt_tokens_cost:24.4122,generated_tokens_cost:122,endpoints:[{method:'POST',uri:'https://foundation-models.api.cloud.ru/v1/chat/completions'}]}};
const oldCard={id:cloudOssModel,context_length:131072,max_model_len:131072};
const catalog=(cards:any[]):typeof fetch=>async(url,options)=>{assert.equal(String(url),'https://foundation-models.api.cloud.ru/v1/models');assert.equal(options?.method,'GET');return Response.json({data:cards})};
const pool={async query(sql:string){return {rows:sql.includes('current_user')?[{role:'finance_api',name:'finance_staging'}]:[]};}} as unknown as Pool;
const previous={realm:'staging/finance',...key,allowedEmails:['owner@example.test'],sourceSha256:'a'.repeat(64),modelMetadataSha256:'b'.repeat(64),maximumCalls:10,
 admission:{budgetSha256:'c'.repeat(64),spentAtoms:'1000000000',calls:50,stageCapAtoms:'10000000000',stageMaximumCalls:60},monthly:{version:'cashneuro-staging-monthly/3',limitRub:null,activatedAt:'2026-10-17T15:00:00.000Z',ledgerReferenceRub:'100'},
 expiresAt:'2026-10-17T15:00:00Z',tariffCheckedAt:'2026-10-16T15:00:00Z',tariffSource:assistantTariffSource,
 cost:{projectId:'staging/monthly',projectPeriodStart:'2026-10-16T15:00:00Z',projectPeriodEnd:'2026-10-17T15:00:00Z',projectLimitRub:'9',price:{version:'old-immutable',currency:'RUB',inputRubPerMillion:'15.86',outputRubPerMillion:'61'}}};
const next=async()=>({...structuredClone(previous),analyzerPrimary:{version:'cashneuro-staging-model/1',model:flashModel,price:flashPrice,modelMetadataSha256:(await inspectCloudTaskModel(key,catalog([card]),flashModel)).modelMetadataSha256}});
const start=(s:unknown,c:any[]= [oldCard,card])=>createStagingAssistantProvider(pool,s,catalog(c),previous.sourceSha256,now,undefined,false,{isolateCatalog:true});
test('Flash membership and rights are independent of preserved classifier: same key, original ledger identity, no completion preflight',async()=>{
 const settings=await next(),before=JSON.stringify(previous),old=await start(previous),split=await start(settings),c=classifierProvider(split)!;
 assert.equal(split.readiness?.weak,'ready');assert.equal(c.readiness?.weak,'ready');
 assert.equal(split.forRequest().bound.modelVersion,flashModel);assert.equal(split.forNextRequest().bound.modelVersion,flashModel);
 assert.equal(c.forRequest('classification').bound.modelVersion,cloudOssModel);assert.deepEqual(c.policy,old.policy);
 assert.deepEqual(split.policy,{...old.policy,price:flashPrice});assert.throws(()=>split.forRequest('classification'),/CLASSIFICATION_MODEL_CHANGED/);
 assert.equal(JSON.stringify(previous),before);assert.deepEqual(Object.fromEntries(Object.entries(settings).filter(([k])=>k!=='analyzerPrimary')),previous);
 const reverted=await start(previous);assert.deepEqual(reverted.policy,old.policy);assert.equal(reverted.model.bound.modelVersion,cloudOssModel);
 assert.throws(()=>checkAssistantStagingSettings({...settings,realm:'production/finance'},now()));
 assert.throws(()=>checkAssistantStagingSettings({...settings,analyzerPrimary:{...settings.analyzerPrimary,price:previous.cost.price}},now()));
});
test('wrong provider price, metadata pin, capabilities or model never opens analyzer fallback; unrelated classifier stays ready',async()=>{
 const s=await next();
 const invalids=[[oldCard],[oldCard,card,card],[oldCard,{...card,context_length:1000}],[oldCard,{...card,structure_output:false}],[oldCard,{...card,metadata:{...card.metadata,provider:'external'}}],[oldCard,{...card,metadata:{...card.metadata,prompt_tokens_cost:25}}]];
 for(const cs of invalids){
  await assert.rejects(inspectCloudTaskModel(key,catalog(cs),flashModel));
  const p=await start(s,cs);assert.notEqual(p.readiness?.weak,'ready');assert.equal(classifierProvider(p)?.readiness?.weak,'ready');assert.equal(p.model.bound.modelVersion,flashModel);
  let reserve=0;await assert.rejects(p.forNextRequest().complete({} as any,async()=>{reserve++}));assert.equal(reserve,0);
 }
 const cp=await start(s,[card]);assert.equal(cp.readiness?.weak,'ready');assert.notEqual(classifierProvider(cp)?.readiness?.weak,'ready');
 const changed=await start({...s,analyzerPrimary:{...s.analyzerPrimary,modelMetadataSha256:'0'.repeat(64)}});assert.notEqual(changed.readiness?.weak,'ready');assert.equal(classifierProvider(changed)?.readiness?.weak,'ready');
});
const input={phase:'agent_action',protocol:'cashneuro-agent/1',prompt:'Сформируй ответ по данным',input:{facts:['Категория'],history:['учти срок'],schemas:[{tool:'calculate',kind:'deposit'}]},schema:{type:'object',properties:{}}} as CompletionInput;
const bound={modelVersion:flashModel,outputTokens:2400};
const reply=(model=flashModel,provider='Cloud.ru',i=100,o=50)=>({model,provider,usage:{prompt_tokens:i,completion_tokens:o,total_tokens:i+o,prompt_tokens_details:{cached_tokens:30},completion_tokens_details:{reasoning_tokens:20}},choices:[{finish_reason:'stop',message:{role:'assistant',content:'{"ok":true}',reasoning_content:'never expose thinking'}}]});
async function roundtrip(payload:any,override:CompletionInput=input){
 let posts=0,holds=0;
 const model=createCloudAssistantModel(key,async(url,o)=>{assert.equal(holds,1);assert.equal(String(url),'https://foundation-models.api.cloud.ru/v1/chat/completions');assert.equal(o?.redirect,'error');
  const b=JSON.parse(String(o!.body));assert.equal(b.model,flashModel);assert.deepEqual(b.provider,flashRoute);assert.equal(b.truncate_prompt_tokens,flashInputBound);assert.equal(b.max_completion_tokens,2400);assert.equal(b.models,undefined);posts++;return Response.json(payload);},'assistant','cashneuro-intent-prototype/1',true);
 try{return {value:await model.complete(override,async()=>{holds++}),posts,holds};}catch(e){return {error:e as any,posts,holds};}
}
test('candidate sees identical instructions, facts, schemas and history; only model, provider restriction and input ceiling change',async()=>{
 const old=JSON.parse(assistantWireBody(input,{...bound,modelVersion:cloudOssModel}));const n=JSON.parse(assistantWireBody(input,bound));
 const {provider,truncate_prompt_tokens,...rest}=n;assert.deepEqual(rest,{...old,model:flashModel});assert.deepEqual(provider,flashRoute);assert.equal(truncate_prompt_tokens,131072);
 const r=await roundtrip(reply());assert.deepEqual(r.value,{value:{ok:true},usage:{modelVersion:flashModel,inputTokens:100,outputTokens:50}});assert.equal(r.posts,1);assert.equal(r.holds,1);
 assert.equal(tokenCost(flashPrice,100,50),8541220n);
});
test('overlong context rejected before any hold/POST; no truncation as success, no retry, no foreign-model settlement',async()=>{
 const r=await roundtrip(reply(),{...input,prompt:'п'.repeat(52000)});assert.equal(r.posts,0);assert.equal(r.holds,0);assert.ok(r.error);
 for(const x of [reply(cloudOssModel),reply(flashModel,'External'),reply(flashModel,'Cloud.ru',131073),reply(flashModel,'Cloud.ru',100,2401)]){
  const q=await roundtrip(x);assert.ok(q.error);assert.equal(q.error.usage,undefined);assert.equal(q.posts,1);assert.equal(q.holds,1);
 }
 for(const x of [reply(flashModel,'Cloud.ru',131072),{...reply(),choices:[{finish_reason:'length',message:{role:'assistant',content:'{}'}}]}]){
  const q=await roundtrip(x);assert.ok(q.error);assert.equal(q.value,undefined);assert.equal(q.error.usage?.modelVersion,flashModel);assert.equal(q.posts,1);assert.equal(q.holds,1);
 }
});

test('exact observed family alias is recognized only for the fixed 1214 route; actual raw name survives billing',async()=>{
 const alias='deepseek-ai/DeepSeek-V4.1-Flash';
 for(const provider of [undefined,null,'Cloud.ru','cloud.ru']){
  const payload={...reply(alias),provider,usage:{prompt_tokens:41,completion_tokens:26,total_tokens:67}};
  const r=await roundtrip(payload);
  assert.deepEqual(r.value,{value:{ok:true},usage:{inputTokens:41,outputTokens:26,modelVersion:flashModel,wireModel:alias}});
  assert.equal(tokenCost(flashPrice,41,26),4172901n);assert.equal(r.posts,1);assert.equal(r.holds,1);
 }
 for(const v of [reply('deepseek-flash'),reply('DeepSeek-V4.1-Flash'),reply(alias+'-1017'),reply(alias.toLowerCase()),reply(alias,'external'),reply(alias,'Cloud.ru',131073),reply(alias,'Cloud.ru',10,2401)]){
  const r=await roundtrip(v);assert.equal(r.posts,1);assert.equal(r.holds,1);assert.ok(r.error);assert.equal(r.error.usage,undefined);
 }
 const invalid=await roundtrip({...reply(alias),choices:[{finish_reason:'length'}]});
 assert.equal(invalid.error.usage.wireModel,alias);assert.equal(invalid.error.usage.modelVersion,flashModel);assert.equal(invalid.error.responsePhase,'FINISH');
 const old=createCloudAssistantModel(key,async()=>Response.json(reply(alias)),'classification');
 await assert.rejects(old.complete({...input,protocol:'cashneuro-category-classification/4'} as CompletionInput,async()=>{}),e=>(e as any).usage?.modelVersion===null);
});
