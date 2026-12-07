import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,executeTask,finishTask,prepareTask,taskProjection} from '../../../packages/analyzer/src/next/tasks.ts';
import {calculateWidget,parseWidget} from '../../../packages/finance-core/src/overview.ts';
import {workflowPrototypeVersion} from '../../../packages/analyzer/src/next/workflow.ts';
import type {ProviderInput,Understanding} from '../../../packages/analyzer/src/next/workflow.ts';
import {parseIntent,intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {scope,catalog,account,food,taxi,id,rows} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {nextReviewInput,nextReviewCall,unprojectedNextReviewCall,strongRecoveryReviewCall,nextReviewPrompt,nextReviewSchema,reviewNextUnderstanding,nextReviewVersion,strongReviewProtocol} from '../src/analyzer-next-review.ts';
import {nextModelCall,nextCallFingerprint} from '../src/analyzer-next-model-call.ts';
import {expandedUnderstandingCall,nextUnderstandingCall} from '../src/analyzer-next-understanding.ts';
import type {AssistantModel,AssistantJournal,CompletionInput} from '../src/assistant-workflow.ts';
const question='Расходы за октябрь 2025 по категориям, только больше 120 рублей';
const state=emptyState(scope),env={scope,requestId:scope.chatId,question,date:'2026-11-28',global:{revision:0,filter:{accountIds:[account]},touched:{}},dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog};
const input:ProviderInput={version:workflowPrototypeVersion,question,date:env.date,context:taskProjection(state)};
const reply:Understanding={relevance:'financial',intent:parseIntent({version:intentVersion,action:'read',binding:{mode:'new'},parameters:{metric:'expenses',grouping:'category',comparison:null,conditions:[{field:'period',op:'set',expression:'октябрь 2025'},{field:'amount',op:'set',expression:'больше 120 рублей'}],options:{}},presentation:{format:'table',detail:'normal'}})};
async function harness(value:unknown){
 let calls=0,reserves=0;const bound={modelVersion:'synthetic-review',inputTokens:1000,outputTokens:500};
 const journal:AssistantJournal={receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},async reserve(){reserves++;},async settle(){}};
 const model:AssistantModel={bound,async complete(_i,before){await before();calls++;return {value,usage:{modelVersion:bound.modelVersion,inputTokens:100,outputTokens:50}};}};
 await nextModelCall(model,journal,{phase:'understand',prompt:'synthetic',input:{question},schema:{type:'object'}});
 return {model,journal,get calls(){return calls;},get reserves(){return reserves;}};
}
test('review sees resolved dates, strict money and presentation without any real scope or object identifiers',()=>{
 const projected:any=nextReviewInput(input,reply,state,env),text=JSON.stringify(projected);
 for(const hidden of [scope.ownerId,scope.chatId,scope.chatEpoch,scope.generation,account])assert.ok(!text.includes(hidden),hidden);
 assert.equal(projected.effect.query.filter.from,'2025-10-01');assert.equal(projected.effect.query.filter.through,'2025-10-31');assert.equal(projected.effect.query.filter.amountFrom,'12001');assert.deepEqual(projected.effect.query.filter.accountSelection,{selectedCount:1});assert.equal(projected.effect.presentation.format,'table');
 assert.equal(Object.hasOwn(projected,'expected'),false);assert.equal(Object.hasOwn(projected,'result'),false);assert.equal(state.history.length,0);
});
test('acceptance requires every cited source condition to be covered; rejection cannot silently repair the candidate',async()=>{
 const verdict={version:nextReviewVersion,decision:'accept',conditions:[{quote:'октябрь 2025',covered:true},{quote:'больше 120 рублей',covered:true}]},h=await harness(verdict),original=structuredClone(reply);
 assert.equal(await reviewNextUnderstanding(input,reply,state,env,h.model,h.journal),true);assert.deepEqual(reply,original);assert.equal(h.calls,2);
 const missing=await harness({...verdict,conditions:[{quote:'октябрь 2025',covered:true},{quote:'больше 120 рублей',covered:false}]});assert.equal(await reviewNextUnderstanding(input,reply,state,env,missing.model,missing.journal),false);
 const rejected=await harness({...verdict,decision:'reject'});assert.equal(await reviewNextUnderstanding(input,reply,state,env,rejected.model,rejected.journal),false);
});
test('empty, invented, duplicate or extended verdicts fail closed',async()=>{
 for(const value of [{version:nextReviewVersion,decision:'accept',conditions:[]},{version:nextReviewVersion,decision:'accept',conditions:[{quote:'ноябрь 2026',covered:true}]},{version:nextReviewVersion,decision:'accept',conditions:[{quote:'октябрь 2025',covered:true},{quote:'октябрь 2025',covered:true}]},{version:nextReviewVersion,decision:'accept',conditions:[{quote:'октябрь 2025',covered:true}],sql:'private-provider-value'}]){
  const h=await harness(value);await assert.rejects(reviewNextUnderstanding(input,reply,state,env,h.model,h.journal));assert.equal(h.calls,2);
 }
});
test('changed question or context is rejected before a review call or additional reserve',async()=>{
 for(const changed of [{...input,version:'foreign' as typeof input.version},{...input,question:question+' ещё'}, {...input,context:{...input.context,active:'t99'}}]){
  const h=await harness({});await assert.rejects(reviewNextUnderstanding(changed,reply,state,env,h.model,h.journal),/NEXT_REVIEW_CONTEXT_CHANGED/);assert.equal(h.calls,1);assert.equal(h.reserves,1);
 }
});
test('review quotes tolerate only source spelling; normalized duplicates and invented operators still fail',async()=>{
 const verdict={version:nextReviewVersion,decision:'accept',conditions:[{quote:'ОКТЯБРЬ 2025',covered:true},{quote:'больше  120 рублей',covered:true}]},h=await harness(verdict);
 assert.equal(await reviewNextUnderstanding(input,reply,state,env,h.model,h.journal),true);
 for(const conditions of [[{quote:'октябрь 2025',covered:true},{quote:'ОКТЯБРЬ 2025',covered:true}],[{quote:'>=120',covered:true}],[{quote:'октябрь 2024',covered:true}]]){
  const rejected=await harness({...verdict,conditions});await assert.rejects(reviewNextUnderstanding(input,reply,state,env,rejected.model,rejected.journal),/NEXT_REVIEW_EVIDENCE_INVALID/);
 }
});
test('safe terminal classifications still require an ordinary verdict; financial call fingerprints stay stable',async()=>{
 const legacy:CompletionInput={phase:'check_changes',protocol:nextReviewVersion,prompt:nextReviewPrompt,input:nextReviewInput(input,reply,state,env),schema:nextReviewSchema};
 const stored={phase:'check_changes' as const,state:'received' as const,fingerprint:nextCallFingerprint(legacy),usage:{modelVersion:'synthetic-review',inputTokens:100,outputTokens:50},value:{version:nextReviewVersion,decision:'accept',conditions:[{quote:question,covered:true}]}};
 assert.deepEqual(nextReviewCall(input,reply,state,env,stored),legacy);assert.notEqual(nextReviewCall(input,reply,state,env).prompt,nextReviewPrompt);
 for(const [relevance,question]of [['unrelated','Напиши стихотворение про снег.'],['ambiguous','Сколько?']]as const){
  const environment={...env,question},projected={...input,question},terminal:Understanding={relevance,intent:null};
  const call=nextReviewCall(projected,terminal,state,environment),effect=(call.input as any).effect;
  assert.notEqual(call.prompt,nextReviewPrompt);assert.equal(effect.status,relevance);assert.deepEqual((call.input as any).candidate,terminal);
  for(const decision of ['accept','reject']as const){
   const h=await harness({version:nextReviewVersion,decision,conditions:[{quote:question,covered:decision==='accept'}]});
   assert.equal(await reviewNextUnderstanding(projected,terminal,state,environment,h.model,h.journal),decision==='accept');assert.equal(h.calls,2);assert.equal(h.reserves,2);
  }
 }
});
test('source-valid legacy verdicts replay for identical effects; invalid or context-only citations cannot be reused or silently retried',async()=>{
 const legacy:CompletionInput={phase:'check_changes',protocol:nextReviewVersion,prompt:nextReviewPrompt,input:nextReviewInput(input,reply,state,env),schema:nextReviewSchema};
 for(const decision of ['accept','reject']as const){
  const verdict={version:nextReviewVersion,decision,conditions:[{quote:'октябрь 2025',covered:decision==='accept'}]},h=await harness(verdict);
  h.journal.receipt.calls.push({phase:'check_changes',state:'received',fingerprint:nextCallFingerprint(legacy),value:verdict,usage:{modelVersion:'synthetic-review',inputTokens:100,outputTokens:50}});
  assert.equal(await reviewNextUnderstanding(input,reply,state,env,h.model,h.journal,'replay_only'),decision==='accept');assert.equal(h.calls,1);assert.equal(h.reserves,1);
 }
 for(const quote of ['расходы по категориям','октябрь 2024','amountFrom=12001']){
  const verdict={version:nextReviewVersion,decision:'accept',conditions:[{quote,covered:true}]},h=await harness(verdict);
  const stored={phase:'check_changes' as const,state:'received' as const,fingerprint:nextCallFingerprint(legacy),value:verdict,usage:{modelVersion:'synthetic-review',inputTokens:100,outputTokens:50}};h.journal.receipt.calls.push(stored);
  assert.notEqual(nextCallFingerprint(nextReviewCall(input,reply,state,env,stored)),stored.fingerprint);
  await assert.rejects(reviewNextUnderstanding(input,reply,state,env,h.model,h.journal),/ASSISTANT_REQUEST_CHANGED/);assert.equal(h.calls,1);assert.equal(h.reserves,1);
 }
});

test('review receives effective report compatibility without IDs, even for equal-length selections',async()=>{
 for(const [secondCategory,scopeClass] of [['Продукты',1],['Такси',2],[null,2]] as const){
  let saved=emptyState(scope);
  for(const [i,category] of ['Продукты',secondCategory].entries()){
   const period=i?'октябрь 2025':'сентябрь 2025';
   const e={...env,requestId:id(100+i),question:'Расходы за '+period+(category?' в категории «'+category+'»':'')};
   const conditions=[{field:'period',op:'set',expression:period},...(category?[{field:'categories',op:'set',expression:category}]:[])];
   const p=prepareTask(saved,e,{...reply.intent,binding:{mode:'new'},parameters:{metric:'expenses',grouping:'none',comparison:null,conditions,options:{}}});
   if(p.status!=='ready')assert.fail(p.status);
   const result=await executeTask(p.task,{async guard(){},async read(query){
    return calculateWidget(parseWidget({id:id(90),name:'Тест',metrics:[query.metric],grouping:query.grouping,filter:query.filter,comparison:{kind:'none'},chart:'table',topN:10}),rows,catalog,{},new Date('2026-11-28T12:00:00Z'),'Europe/Moscow',true);
   }});
   saved=finishTask(p.state,e,p.task,result).state;
  }
  const e={...env,requestId:id(103),question:'Можно сопоставить эти отчёты за разные периоды?'};
  const original={...input,question:e.question,context:taskProjection(saved)};
  const terminal:Understanding={relevance:'ambiguous',intent:null};
  const call=nextReviewCall(original,terminal,saved,e);
  const {context:{reportScopes,...context},...payload}=call.input as any;
  assert.deepEqual(reportScopes,[{handle:'t1',scopeClass:1},{handle:'t2',scopeClass}]);
  const compare={version:intentVersion,action:'compare',binding:{mode:'new'},parameters:{scenarios:['t1','t2'],criterion:'value',objective:'max'},presentation:{format:'auto',detail:'normal'}};
  if(scopeClass===1)assert.equal(prepareTask(saved,e,compare).status,'ready');
  else assert.throws(()=>prepareTask(saved,e,compare),/TASK_COMPARISON_SCOPE_MISMATCH/);
  assert.deepEqual(context,JSON.parse(JSON.stringify(original.context)));
  for(const secret of [scope.ownerId,scope.chatId,account,food,taxi,'Учебный магазин','Продукты','Такси'])
   assert.equal(JSON.stringify(call.input).includes(secret),false,secret);
  assert.match(call.prompt,/несовместимые отчёты/);
  const legacy={...call,input:{...payload,context},prompt:call.prompt.split('\nreportScopes:')[0]!};
  const old=await harness({});
  const verdict={version:nextReviewVersion,decision:'reject',conditions:[{quote:e.question,covered:false}]};
  old.journal.receipt.calls.push({phase:'check_changes',state:'received',value:verdict,usage:{modelVersion:'synthetic-review',inputTokens:100,outputTokens:50},fingerprint:nextCallFingerprint(legacy)});
  assert.equal(await reviewNextUnderstanding(original,terminal,saved,e,old.model,old.journal,'replay_only'),false);
  assert.equal(old.calls,1);
 }
});

test('deposit review exposes the applied default and preserves a positive contribution and prior receipts',async()=>{
 const parameters={principalRubles:'100000',annualRatePercent:'12',months:2,capitalization:true};
 for(const addition of [undefined,'1000']){
  const e={...env,question:'Вклад 100000 рублей под 12% годовых на 2 месяца с капитализацией '+(addition?'и пополнением 1000 рублей в месяц.':'и без пополнений.')};
  const providerInput={...input,question:e.question};
  const candidate:Understanding={relevance:'financial',intent:parseIntent({version:intentVersion,action:'calculate',binding:{mode:'new'},parameters:{calculator:'deposit',edits:[
   ...Object.entries(parameters).map(([field,value])=>({field,op:'set',value,quote:e.question})),
   ...(addition?[{field:'monthlyAdditionRubles',op:'set',value:addition,quote:e.question}]:[]),
  ]},presentation:{format:'auto',detail:'normal'}})};
  const call=nextReviewCall(providerInput,candidate,state,e),payload=call.input as any;
  assert.equal(payload.effect.input.monthlyAdditionRubles,addition??'0');
  assert.equal(payload.candidate.intent.parameters.edits.some((edit:{field:string})=>edit.field==='monthlyAdditionRubles'),!!addition);
  const prospective=prepareTask(state,e,candidate.intent);
  if(prospective.status!=='ready')assert.fail(prospective.status);
  const result=await executeTask(prospective.task,{async guard(){},async read(){assert.fail('deposit uses no financial data');}});
  if(result.kind!=='calculation'||result.result.kind!=='deposit')assert.fail(result.kind);
  assert.equal(result.result.endingMinor,addition?'10402000':'10201000');
  if(!addition)assert.equal(result.result.interestMinor,'201000');
  const legacyInput=structuredClone(payload);
  if(!addition)delete legacyInput.effect.input.monthlyAdditionRubles;
  const legacy={...call,input:legacyInput,prompt:call.prompt.split('\nДля вклада effect.input.')[0]!};
  const old=await harness({});
  const verdict={version:nextReviewVersion,decision:'accept',conditions:[{quote:e.question,covered:true}]};
  old.journal.receipt.calls.push({phase:'check_changes',state:'received',value:verdict,usage:{modelVersion:'synthetic-review',inputTokens:100,outputTokens:50},fingerprint:nextCallFingerprint(legacy)});
  assert.equal(await reviewNextUnderstanding(providerInput,candidate,state,e,old.model,old.journal,'replay_only'),true);
  assert.equal(old.calls,1);
  const understanding=nextUnderstandingCall(providerInput);
  assert.match(understanding.prompt,/monthlyAdditionRubles=0/);
  const oldUnderstanding=expandedUnderstandingCall(providerInput);
  const oldReceipt={...old.journal.receipt.calls[0]!,fingerprint:nextCallFingerprint(oldUnderstanding)};
  assert.deepEqual(nextUnderstandingCall(providerInput,oldReceipt),oldUnderstanding);
 }
});


test('fresh task review omits abandoned inputs but retains the full compiled effect and exact old verdict wire',()=>{
 const initialQuestion='Кредит 100000 рублей на 12 месяцев';
 const prepared=prepareTask(emptyState(scope),{...env,question:initialQuestion,requestId:id(3320)},
  {version:intentVersion,action:'calculate',binding:{mode:'new'},parameters:{calculator:'loan',edits:[{field:'principalRubles',op:'set',value:'100000',quote:'100000 рублей'},{field:'months',op:'set',value:12,quote:'12 месяцев'}]},presentation:{format:'auto',detail:'normal'}});
 if(prepared.status!=='waiting')assert.fail('expected pending loan');
 const saved=prepared.state,question='Новая задача: покажи доходы за октябрь 2025',environment={...env,question,requestId:id(3321)};
 const original={version:workflowPrototypeVersion,question,date:environment.date,context:taskProjection(saved,question)} as const;
 const candidate:Understanding={relevance:'financial',intent:parseIntent({version:intentVersion,action:'read',binding:{mode:'new'},parameters:{metric:'income',grouping:'none',comparison:'none',conditions:[{field:'period',op:'set',expression:'октябрь 2025'}],options:{}},presentation:{format:'auto',detail:'normal'}})};
 const previous=unprojectedNextReviewCall(original,candidate,saved,environment),fresh=nextReviewCall(original,candidate,saved,environment);
 const before=previous.input as any,after=fresh.input as any;
 assert.ok(before.pendingInputs);assert.equal(after.pendingInputs,null);
 assert.deepEqual(after.context,{active:null,pending:null,tasks:[]});assert.deepEqual(after.effect,before.effect);assert.deepEqual(after.candidate,before.candidate);
 assert.equal(after.question,question);assert.ok(Buffer.byteLength(JSON.stringify(fresh.input))<Buffer.byteLength(JSON.stringify(previous.input)));
 assert.deepEqual(nextReviewCall(original,candidate,saved,environment,{phase:'check_changes',state:'received',fingerprint:nextCallFingerprint(previous)}),previous);
 assert.deepEqual(nextReviewCall(original,candidate,saved,environment,{phase:'check_changes',state:'received',fingerprint:nextCallFingerprint(fresh)}),fresh);
 const independent=strongRecoveryReviewCall(original,candidate,saved,environment,null);
 assert.deepEqual(independent.input,fresh.input);assert.equal(independent.protocol,strongReviewProtocol);
 const oldStrong={...previous,protocol:strongReviewProtocol,prompt:independent.prompt.replace(fresh.prompt,previous.prompt)};
 assert.deepEqual(strongRecoveryReviewCall(original,candidate,saved,environment,null,{phase:'check_changes',state:'received',fingerprint:nextCallFingerprint(oldStrong)}),oldStrong);
 assert.deepEqual(strongRecoveryReviewCall(original,candidate,saved,environment,null,{phase:'check_changes',state:'received',fingerprint:nextCallFingerprint(independent)}),independent);
 assert.equal(saved.pending?.draft.kind,'loan');
});
