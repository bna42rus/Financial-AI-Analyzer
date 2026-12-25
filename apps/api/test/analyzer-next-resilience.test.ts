import './analyzer-amount-read-evidence.test.ts';
import './analyzer-next-compact.test.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalog,id,scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {emptyState,taskProjection} from '../../../packages/analyzer/src/next/tasks.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {asksToReviewSubscriptions} from '../../../packages/analyzer/src/next/source-intent.ts';
import {localCalculatorClarification} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {PrototypeSession,workflowPrototypeVersion} from '../../../packages/analyzer/src/next/workflow.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {executeNextTurn} from '../src/analyzer-next-turn.ts';
import {independentProof,restoreBareUnderstanding} from '../src/analyzer-next-verification.ts';
import {nextUnderstandingCall} from '../src/analyzer-next-understanding.ts';
import {nextCallFingerprint,nextModelCall} from '../src/analyzer-next-model-call.ts';
import {assessInterpretation,requiresIndependentStrongInterpretation} from '../src/analyzer-next-routing.ts';
import {nextReviewCall,nextReviewVersion} from '../src/analyzer-next-review.ts';
import type {AssistantJournal,AssistantModel} from '../src/assistant-workflow.ts';
import {knownRoutingResponseFailure,routingLedgerSafe,routingResumeResults,selectRoutingCases,stopsRoutingRun} from '../../../scripts/analyzer-routing-selection.ts';

const question='Помогите с расчётом. Вклад 50000 рублей под 12% годовых на 2 месяца с ежемесячной капитализацией и без пополнений. Каков итог?';
const env={scope,requestId:id(90),question,date:'2026-12-05',global:{revision:0,filter:{},touched:{}},catalog,dataRevision:'1',accessRevision:'1'};
const bare={action:'calculate',binding:{mode:'new'},version:intentVersion,parameters:{edits:[
 {op:'set',field:'principalRubles',quote:'50000 рублей',value:'50000'},
 {op:'set',field:'annualRatePercent',quote:'12% годовых',value:'12'},
 {op:'set',field:'months',quote:'2 месяца',value:2},
 {op:'set',field:'capitalization',quote:'ежемесячной капитализацией',value:true},
 {op:'set',field:'monthlyAdditionRubles',quote:'без пополнений',value:'0'},
],calculator:'deposit'},presentation:{detail:'short',format:'auto'}};
const state=emptyState(scope);
const input:ProviderInput={version:workflowPrototypeVersion,question,date:env.date,context:taskProjection(state)};
const usage={modelVersion:'openai/gpt-oss-120b',inputTokens:2114,outputTokens:984};

test('RES01 exact captured bare wire restores only with complete proof, preserving input and money',()=>{
 const original=structuredClone(bare),proof=independentProof(state,env);
 assert.ok(proof);
 const restored=restoreBareUnderstanding(bare,state,env,proof);
 assert.ok(restored);assert.deepEqual(bare,original);assert.equal(restored.reply.relevance,'financial');
 const broken=[{...bare,extra:true},{...bare,version:'old'},{...bare,binding:null},{...bare,action:'propose'},
  {...bare,presentation:{format:'table',detail:'short'}},
  {...bare,parameters:{...bare.parameters,edits:bare.parameters.edits.map(edit=>edit.field==='monthlyAdditionRubles'?{...edit,value:'10'}:edit)}},
  {...bare,parameters:{...bare.parameters,edits:bare.parameters.edits.map(edit=>edit.field==='months'?{...edit,quote:'9 месяцев'}:edit)}}];
 for(const reply of broken)assert.equal(restoreBareUnderstanding(reply,state,env,proof),null);
 for(const text of [question+' И поясни, что изменит ставка.',question.replace('Каков итог?','Каков итог? Нужна таблица.'),question.replace('без пополнений','с пополнениями')]){
  assert.equal(independentProof(state,{...env,question:text}),null);
 }
});

const model:AssistantModel={bound:{modelVersion:usage.modelVersion,inputTokens:131072,outputTokens:2400},async complete(){assert.fail('provider call');}};
function journal(value:unknown){
 const result:AssistantJournal={receipt:{fingerprint:'f'.repeat(64),calls:[
  {phase:'understand',state:'received',value,usage,fingerprint:nextCallFingerprint(nextUnderstandingCall(input))},
 ]},async reserve(){assert.fail('reserve');},async settle(){assert.fail('settle');},async persist(){}};
 return result;
}
const authorize=async()=>{};
async function run(j:AssistantJournal,observed:string[]){
 return executeNextTurn(new PrototypeSession(scope),env,()=>model,j,authorize,async()=>assert.fail('no ledger read'),'replay_only',
  {diagnose:code=>observed.push(code)});
}
test('RES01/08 paid bare raw receipt replays without another reserve or provider call',async()=>{
 const j=journal(bare),before=structuredClone(j.receipt),observed:string[]=[];
 const {result}=await run(j,observed);
 assert.deepEqual(j.receipt,before);assert.deepEqual(observed,['bare_intent_v1']);
 assert.equal(result.status,'completed');
 if(result.status!=='completed'||result.outcome.kind!=='calculation'||result.outcome.result.kind!=='deposit')assert.fail('deposit');
 assert.equal(result.outcome.result.endingMinor,'5100500');
 assert.equal(result.outcome.result.interestMinor,'100500');
});

test('RES06 independently proven historical requests can survive an invalid or negative reviewer verdict',async()=>{
 const candidate={relevance:'financial' as const,intent:bare};
 for(const value of [
  {version:nextReviewVersion,decision:'accept',conditions:[{quote:'effect status is "ambiguous"',covered:true}]},
  {version:nextReviewVersion,decision:'reject',conditions:[{quote:'Каков итог?',covered:false}]},
 ]){
  const j=journal(candidate),observed:string[]=[];
  const compiled=assessInterpretation(candidate,state,env).prepared!.compiled;
  j.receipt.calls.push({phase:'check_changes',state:'received',value,usage,
   fingerprint:nextCallFingerprint(nextReviewCall(input,candidate as Parameters<typeof nextReviewCall>[1],state,env,undefined,compiled))});
  const before=structuredClone(j.receipt);
  assert.equal((await run(j,observed)).result.status,'completed');
  assert.deepEqual(j.receipt,before);
  assert.deepEqual(observed,[value.decision==='accept'?'review_invalid':'review_reject']);
 }
});

test('RES07/13 deadline blocks new slot, historical replay performs no paid dispatch',async()=>{
 const j=journal(bare),call=nextUnderstandingCall(input);
 assert.equal((await nextModelCall(model,j,call,0,'allow',false,0)).replayed,true);
 j.receipt.calls=[];
 await assert.rejects(nextModelCall(model,j,call,0,'allow',false,0),/TURN_DEADLINE/);
 assert.equal(j.receipt.calls.length,0);
 assert.equal(requiresIndependentStrongInterpretation('Нужны отдельные разделы по расходам и возвратам за сентябрь 2026 года.'),true);
 assert.equal(requiresIndependentStrongInterpretation('Нужны расходы за сентябрь и октябрь 2026 года.'),false);
 assert.equal(requiresIndependentStrongInterpretation('Объясни, почему расходы по дате покупки и проводки различаются.'),false);
 assert.equal(requiresIndependentStrongInterpretation('Объясни, почему расходы по дате покупки и проводки различаются. Сгруппируй отдельно.'),true);
 assert.equal(requiresIndependentStrongInterpretation('Покажи отдельно доходы и расходы, но я не указал какие отчёты.'),false);
});

test('RES12 selectors replay prerequisites only and safe known provider syntax errors do not stop the suite',()=>{
 const chat=(chatId:string)=>({chatId,chatEpoch:chatId});
 const base={text:'синтетический',check:()=>true};
 const cases=[{...base,name:'first',chat:chat('a')},{...base,name:'other',chat:chat('b'),independent:true},
  {...base,name:'last',chat:chat('a')}];
 const previous=routingResumeResults('RESULT_JSON {"case":"first","ok":true}\nRESULT_JSON {"case":"other","ok":true}');
 assert.deepEqual(selectRoutingCases(cases,{names:['last'],previous}).map(c=>c.name),['first','last']);
 assert.throws(()=>selectRoutingCases(cases,{names:['unknown']}),/CASE_UNKNOWN/);
 assert.equal(stopsRoutingRun('PROVIDER_REPLY_INVALID'),false);
 assert.equal(stopsRoutingRun('SEMANTIC_REVIEW_REJECTED'),false);
 for(const code of ['ASSISTANT_DELIVERY_UNKNOWN','AI_USER_COST_EXHAUSTED','ASSISTANT_MODEL_UNAVAILABLE','AI_CONTEXT_CHANGED'])
  assert.equal(stopsRoutingRun(code),true,code);
 const price={version:'synthetic-price',currency:'RUB' as const,inputRubPerMillion:'0.01',outputRubPerMillion:'0.02'};
 const safe={calls:1,heldAtoms:'0',spentAtoms:'30',inputTokens:1,outputTokens:1,models:[usage.modelVersion],
  billing:[{slot:'assistant_0',state:'settled',priceVersion:price.version,model:usage.modelVersion,reportedModel:usage.modelVersion,inputTokens:1,outputTokens:1,settledAtoms:'30',reservedAtoms:'50'}],
  transport:[{slot:'assistant_0',code:'BENCH_RESPONSE_INVALID',responsePhase:'JSON',state:'failed'}]};
 assert.equal(routingLedgerSafe(safe,false,price),true);
 assert.equal(routingLedgerSafe({...safe,billing:[{...safe.billing[0],reportedModel:undefined}]},false,price),false);
 assert.equal(routingLedgerSafe({...safe,billing:[{...safe.billing[0],reportedModel:'different-model'}]},false,price),false);
 assert.equal(routingLedgerSafe({...safe,spentAtoms:'11'},false,price),false);
 assert.equal(routingLedgerSafe({...safe,heldAtoms:'10'},true,price),false);
 assert.equal(routingLedgerSafe({...safe,billing:[{...safe.billing[0],priceVersion:'swapped'}]},true,price),false);
 assert.equal(stopsRoutingRun('PROVIDER_FAILED',knownRoutingResponseFailure(safe)),false);
 assert.equal(stopsRoutingRun('PROVIDER_FAILED',knownRoutingResponseFailure({...safe,transport:[{...safe.transport[0],slot:'assistant_1'}]})),true);
});

test('RES01 duplicate JSON keys are billed as a known response failure and remain unaccepted',async()=>{
 const {createCloudAssistantModel}=await import('../src/assistant-transport.ts');
 const transport=createCloudAssistantModel({apiKey:'synthetic-assistant-key-for-tests-only'},async()=>Response.json({
  model:usage.modelVersion,usage:{prompt_tokens:100,completion_tokens:50,total_tokens:150},
  choices:[{finish_reason:'stop',message:{role:'assistant',content:'{"relevance":"financial","\\u0072elevance":"unrelated","intent":null}'}}],
 }));
 let reserved=0;
 const j:AssistantJournal={receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},
  async reserve(){reserved++;},async settle(_index,settled){assert.equal(settled?.inputTokens,100);}};
 await assert.rejects(nextModelCall(transport,j,{phase:'understand',prompt:'synthetic',schema:{},input:{}},0,'allow'));
 assert.equal(reserved,1);assert.equal(j.receipt.calls[0]?.state,'failed');assert.equal(j.receipt.calls[0]?.transport?.responsePhase,'JSON');
});

test('RES08 version 2 semantic recovery preserves paid slot order and never resends',async()=>{
 const {strongPilotUnderstanding}=await import('../src/analyzer-next-strong-pilot.ts');
 const statefulJournal=journal({relevance:'financial',intent:{...bare,presentation:{format:'auto',detail:'normal'},
  parameters:{...bare.parameters,edits:bare.parameters.edits.map(edit=>edit.field==='capitalization'?{...edit,value:false}:edit)}}});
 const strongUsage={...usage,modelVersion:'deepseek-ai/DeepSeek-V4-Pro'};
 statefulJournal.receipt.route={version:'cashneuro-next-model-route/2',reason:'semantic_contradiction'};
 statefulJournal.receipt.calls.push({phase:'understand',state:'received',value:{relevance:'financial',intent:bare},
  usage:strongUsage,fingerprint:nextCallFingerprint(strongPilotUnderstanding(input))});
 const before=structuredClone(statefulJournal.receipt),observed:string[]=[];
 const {result}=await executeNextTurn(new PrototypeSession(scope),env,()=>model,statefulJournal,authorize,
  async()=>assert.fail('no ledger read'),'replay_only',{strong:()=>({...model,bound:{...model.bound,modelVersion:strongUsage.modelVersion}}),
   diagnose:code=>observed.push(code)});
 assert.equal(result.status,'completed');
 assert.equal(result.understandingCalls,2);
 assert.deepEqual(statefulJournal.receipt,before);
});


test('R11-06 typed clarification consumes one owned field and retains independent requests and recurring intent',()=>{
 const state=emptyState(scope);
 const pending={handle:'c1',parent:null,draft:{kind:'calculation',calculator:'deposit',input:{principalRubles:'120000',annualRatePercent:'10'}}} as NonNullable<typeof state.pending>;
 state.pending=pending;
 const unit=localCalculatorClarification('6 месяцев',state);
 if(unit?.action!=='calculate')assert.fail('unique duration role');
 assert.deepEqual(unit.parameters.edits,[{field:'months',op:'set',value:6,quote:'6 месяцев'}]);
 const spoken=localCalculatorClarification('на полгода',state);
 if(spoken?.action!=='calculate')assert.fail('unique spoken duration');
 assert.deepEqual(spoken.parameters.edits,[{field:'months',op:'set',value:6,quote:'на полгода'}]);
 for(const text of ['6','на полгода или год','на полгода и сравни с кредитом','с капитализацией и сравни с кредитом'])
  assert.equal(localCalculatorClarification(text,state),null);
 const term=localCalculatorClarification('Срок: 6 месяцев.',state);
 if(term?.action!=='calculate')assert.fail('explicit field');
 assert.equal(term.binding.mode,'answer');
 assert.deepEqual(term.parameters.edits,[{field:'months',op:'set',value:6,quote:'Срок: 6 месяцев.'}]);
 pending.draft={kind:'calculation',calculator:'deposit',input:{principalRubles:'120000',annualRatePercent:'10',months:6}};
 const capital=localCalculatorClarification('С ежемесячной капитализацией.',state);
 if(capital?.action!=='calculate')assert.fail('missing capitalization');
 assert.equal(capital.parameters.edits[0]?.op,'set');
 for(const text of ['Покажи подписки для проверки.','Подскажи, какие из моих подписок можно пересмотреть?'])
  assert.equal(asksToReviewSubscriptions(text),true);
 assert.equal(asksToReviewSubscriptions('Покажи регулярные платежи и кредиты'),false);
});
