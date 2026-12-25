import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalog,id,rows,scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {createOperationSelector} from '../../../packages/finance-core/src/operations.ts';
import {calculateWidget,parseWidget} from '../../../packages/finance-core/src/overview.ts';
import {intentVersion,intentSchema,parseIntent,goalIntentSchema,savingsReviewIntentSchema,monthlyReportIntentSchema,publicBankScenarioIntentSchema,contractTermsIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {localReportIntent} from '../../../packages/analyzer/src/next/local-report.ts';
import {namedReadEvidence} from '../../../packages/analyzer/src/next/read-filters.ts';
import {emptyState,compileTask,taskProjection} from '../../../packages/analyzer/src/next/tasks.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {PrototypeSession,workflowPrototypeVersion} from '../../../packages/analyzer/src/next/workflow.ts';
import {compactUnderstandingCall,compactUnderstandingProtocol,normalizeUnderstandingWire} from '../src/analyzer-next-compact.ts';
import {assessInterpretation} from '../src/analyzer-next-routing.ts';
import {executeNextTurn} from '../src/analyzer-next-turn.ts';
import {nextUnderstandingCall,weakUnderstandingCall} from '../src/analyzer-next-understanding.ts';
import {nextCallFingerprint} from '../src/analyzer-next-model-call.ts';
import {assistantWireBody} from '../src/assistant-transport.ts';
import type {AssistantJournal,AssistantModel,CompletionInput} from '../src/assistant-workflow.ts';

const question='Сколько потратил на продукты по Т-Банку за октябрь 2026?';
const standardCatalog={...catalog,accounts:[...catalog.accounts,{...catalog.accounts[0]!,id:id(8),bankId:'sber',name:'Резерв'}]};
const env={scope,question,requestId:id(90),date:'2026-12-13',global:{revision:0,filter:{},touched:{}},catalog:standardCatalog,dataRevision:'1',accessRevision:'1'};
const state=emptyState(scope);
const input:ProviderInput={version:workflowPrototypeVersion,question,date:env.date,context:taskProjection(state,question)};
const usage={modelVersion:'openai/gpt-oss-120b',inputTokens:500,outputTokens:50};
const bound={modelVersion:usage.modelVersion,inputTokens:131072,outputTokens:2400};
const period={op:'set',field:'period',expression:'за октябрь 2026'};
const presentation={detail:'short',format:'auto'};
const condition=(field:string,expression:string)=>({op:'set',field,expression});
const term=(field:string,expression:string,negated=false)=>({field,quote:expression,negated,expression});
const wrap=<P extends object,E extends object=Record<never,never>>(parameters:P,extra:E={} as E)=>({relevance:'financial',intent:{action:'read',binding:{mode:'new'},version:intentVersion,parameters,presentation,...extra}});
// Exact source responses from the diagnostic run, including the misplaced field.
const first=wrap({metric:'expenses',options:{},grouping:null,comparison:null,conditions:[period]},
 {rowSelection:{anyOf:[[term('categories','продукты'),term('bank','Т-Банк')]],operation:'set'}});
const second=wrap({metric:'expenses',options:{},grouping:'none',comparison:'none',
 conditions:[period,condition('bank','Т-Банк'),condition('categories','продукты')]});
const ledger=Array.from([rows[0]!,rows[0]!,rows[3]!,rows[0]!],(row,i)=>{
 const amountMinor=['-240000','-160000','-500000','-700000'][i]!;
 return {...row,id:id(21+i),date:{precision:'day' as const,date:i===3?'2026-11-02':'2026-10-10'},
  accountId:i===1?id(8):row.accountId,amountMinor,parts:row.parts.map(part=>({...part,id:id(121+i),amountMinor}))};
});
const select=createOperationSelector(ledger,standardCatalog);
const unavailable:AssistantModel={bound,async complete(){assert.fail('provider dispatch');}};
const persist=async()=>{};
const never=async()=>assert.fail('unexpected accounting write');

test('both captured GPT-OSS replies normalize, compile, and replay with exact operation IDs and zero new calls',async()=>{
 const call=weakUnderstandingCall(input,undefined,true);
 assert.equal(call.protocol,compactUnderstandingProtocol);
 for(const [raw,labels] of [[first,['wire_layout_v1','source_wordform_v1']],[second,['source_wordform_v1']]] as const){
  const before=structuredClone(raw);
  assert.ok(assessInterpretation(raw,state,env).failure);
  const normalized=normalizeUnderstandingWire(raw,env);
  assert.deepEqual(normalized.normalizations,labels);
  const {prepared}=assessInterpretation(normalized.value,state,env);
  assert.ok(prepared);
  assert.deepEqual(raw,before);
  const task=prepared.compiled.preparation;
  assert.ok(task.status==='ready'&&task.task.kind==='read');
  const q=task.task.node.query;
  assert.deepEqual(select({...q.filter,metric:q.metric}).map(row=>row.id),[id(21)]);
  const journal:AssistantJournal={receipt:{fingerprint:'f'.repeat(64),calls:[
   {phase:'understand',state:'received',value:raw,usage,fingerprint:nextCallFingerprint(call)},
  ]},reserve:never,settle:never,persist};
  const replay=await executeNextTurn(new PrototypeSession(scope),env,()=>unavailable,journal,persist,async query=>{
   const selected=select({...query.filter,metric:query.metric});
   const result=calculateWidget(parseWidget({id:id(99),name:'Синтетическое испытание',metrics:[query.metric],filter:query.filter,
    grouping:query.grouping,period:'global',comparison:{kind:query.comparison}}),ledger,standardCatalog,{});
   assert.deepEqual(selected.map(row=>row.id),[id(21)]);
   return {answer:{mode:'deterministic',text:'synthetic',registryVersion:'analyzer/5',result,query},dependencyIds:selected.map(r=>r.id)};
  },'replay_only',{weakRecovery:true});
  assert.equal(replay.result.status,'completed',JSON.stringify(replay.result));
  assert.equal(replay.answer?.result?.totals.expenses,'240000');
  assert.deepEqual(journal.receipt.calls[0]!.value,before);
  assert.equal(journal.receipt.calls.length,1);
 }
});

test('scoped server grammar preserves category aliases, scoped exclusions, ordering and strict boundaries',()=>{
 const cases=[
  [question,[id(21)]],
  ['Сколько потратил по Сберу за октябрь 2026 на продукты?',[id(22)]],
  ['Покажи расходы за октябрь 2026 на продукты дороже 1600 рублей по Т-Банку.',[id(21)]],
  ['Покажи расходы на продукты за октябрь 2026 кроме Сбербанка.',[id(21)]],
  ['Посчитай расходы по Т-Банку за октябрь 2026 на продукты строго больше 2400 рублей.',[]],
  ['Покажи расходы по Т-Банку на продукты за октябрь 2026 не меньше 2400 рублей.',[id(21)]],
  ['Покажи расходы за октябрь 2026 по счёту «Резерв» на продукты.',[id(22)]],
 ] as const;
 for(const [text,ids] of cases){
  const next={...env,question:text};
  const local=localReportIntent(next,state);
  assert.ok(local,text);
  const p=compileTask(state,next,local).preparation;
  assert.ok(p.status==='ready'&&p.task.kind==='read',text);
  const q=p.task.node.query;
  assert.deepEqual(select({...q.filter,metric:q.metric}).map(row=>row.id),ids,text);
 }
 for(const text of [
  question.replace('за октябрь','и по Сберу за октябрь'),
  question.replace('за октябрь','или за октябрь'),
  question.replace('?','? Объясни неожиданное.'),
 ])assert.equal(localReportIntent({...env,question:text},state),null,text);
 assert.equal(localReportIntent({...env,catalog:{...standardCatalog,categories:[...catalog.categories,{...catalog.categories[0]!,id:id(9)}]}},state),null);
});

test('only proven word forms and technical layout recover; unknown fields, duplicates and negation are preserved',()=>{
 assert.equal(namedReadEvidence('bank','Т-Банк',env),'Т-Банку');
 assert.equal(namedReadEvidence('bank','Сбербанк',{...env,question:question.replace('Т-Банку','Сберу')}),'Сберу');
 assert.equal(namedReadEvidence('bank','Т-Банк',{...env,question:question.replace('по Т-Банку','кроме Т-Банку')}),null);
 assert.equal(namedReadEvidence('bank','кроме Т-Банк',{...env,question:question.replace('по Т-Банку','кроме Т-Банку')}),'кроме Т-Банку');
 assert.equal(namedReadEvidence('bank','Т-Банк',{...env,question:question.replace('по Т-Банку','по Т-Банку или по Сберу')}),null);
 assert.equal(namedReadEvidence('categories','Продукты',{...env,question:question.replace('на продукты','по категории продуктов')}),'продуктов');
 const conflicting=wrap({...first.intent.parameters,rowSelection:first.intent.rowSelection},{rowSelection:first.intent.rowSelection});
 assert.equal(normalizeUnderstandingWire(conflicting,env).issue,'wire_conflict');
 assert.equal(normalizeUnderstandingWire(wrap({...second.intent.parameters,options:{format:'table'}}),env).issue,'wire_conflict');
 const unknown=normalizeUnderstandingWire({relevance:'financial',intent:{action:'read',metric:'expenses',accountId:id(889)}},env);
 assert.equal(assessInterpretation(unknown.value,state,env).failure,'invalid_wire');
 const negated=wrap({...first.intent.parameters,rowSelection:{operation:'set',anyOf:[[term('bank','Т-Банк',true)]]}});
 assert.deepEqual(normalizeUnderstandingWire(negated,env).value,negated);
 const moved=normalizeUnderstandingWire({relevance:'financial',intent:{action:'read',metric:'expenses',options:{format:'number'}}},env);
 assert.deepEqual(moved.normalizations,['compact_wire_v1','wire_layout_v1']);
 assert.equal((moved.value as any).intent.presentation.format,'number');
});

test('compact graph keeps zero, explicit bindings, edges and non-financial envelopes at the canonical boundary',()=>{
 const frame={relevance:'financial',intent:{action:'report',steps:[
  {key:'base',intent:{action:'read',metric:'expenses',conditions:[period],rowSelection:{operation:'set',anyOf:[
   [term('categories','продукты'),term('bank','Т-Банку')],[term('bank','Сберу',true)],
  ]}}},
  {key:'use',after:['base'],bindings:[{field:'principalRubles',step:'base',fact:'total'}],intent:{action:'calculate',calculator:'deposit',
   edits:[{op:'set',field:'monthlyAdditionRubles',value:'0',quote:'без пополнений'}]}},
 ]}};
 const canonical=normalizeUnderstandingWire(frame,env).value as any;
 const report=parseIntent(canonical.intent);
 assert.equal(report.action,'report');
 if(report.action!=='report')assert.fail();
 assert.deepEqual(report.parameters.steps[0]!.after,[]);
 assert.deepEqual(report.parameters.steps[1]!.bindings,frame.intent.steps[1]!.bindings);
 assert.deepEqual(report.parameters.steps[1]!.after,['base']);
 assert.equal(canonical.intent.parameters.steps[1].intent.parameters.edits[0].value,'0');
 assert.throws(()=>parseIntent({...report,parameters:{steps:[report.parameters.steps[0],{...report.parameters.steps[1],after:[]}]}}));
 const unrelated={relevance:'unrelated',intent:null};
 assert.deepEqual(normalizeUnderstandingWire(unrelated,env).value,unrelated);
 const continued={mode:'continue',conditions:'pin'};
 const edit={relevance:'financial',intent:{action:'read',binding:continued,metric:null,conditions:[{op:'clear',field:'bank',expression:'без фильтра банка'}]}};
 const value=normalizeUnderstandingWire(edit,env).value as any;
 assert.deepEqual(value.intent.binding,continued);
 assert.equal(value.intent.parameters.metric,null);
 assert.equal(value.intent.parameters.conditions[0].op,'clear');
});

test('flat request is used by the transport and exact legacy fingerprints still resolve',t=>{
 const legacy=nextUnderstandingCall(input),current=weakUnderstandingCall(input,undefined,true);
 const receipt={fingerprint:nextCallFingerprint(legacy),phase:'understand',state:'received',value:second,usage} as const;
 assert.deepEqual(weakUnderstandingCall(input,receipt,true),legacy);
 assert.deepEqual(weakUnderstandingCall(input,{...receipt,fingerprint:nextCallFingerprint(current)},true),current);
 const compact={relevance:'financial',intent:{action:'read',metric:'expenses',conditions:[period,condition('categories','продукты'),condition('bank','Т-Банку')]}};
 const old=normalizeUnderstandingWire(compact,env).value;
 const contract=compactUnderstandingCall({phase:'understand',input,prompt:'',schema:intentSchema} satisfies CompletionInput);
 assertClosedSchema(compact.intent,contract.schema);
 const wireSize=(call:CompletionInput)=>{
  const body=assistantWireBody(call,bound,intentVersion);
  const schema=JSON.parse(body).messages[0].content.split('\nJSON Schema:\n')[1]!;
  return {http:Buffer.byteLength(body),prompt:Buffer.byteLength(call.prompt),schema:Buffer.byteLength(schema)};
 };
 const before=wireSize(legacy),after=wireSize(current),legacyFlat=wireSize(compactUnderstandingCall(legacy));
 assert.ok(legacyFlat.http<before.http,'the old technical compaction invariant');
 const response={legacy:Buffer.byteLength(JSON.stringify(old)),compact:Buffer.byteLength(JSON.stringify(compact))};
 t.diagnostic(JSON.stringify({family:'read',legacy:{...before,response:response.legacy},compact:{...after,response:response.compact}}));
 assert.ok(after.http<=before.http+8192&&after.http<=98304,JSON.stringify({before,after}));
 const exampleReplies={
  deposit:{action:'calculate',calculator:'deposit',edits:[
   {op:'set',field:'principalRubles',value:'75000',quote:'75000 рублей'},
   {op:'set',field:'annualRatePercent',value:'12',quote:'12% годовых'},
   {op:'set',field:'months',value:3,quote:'3 месяца'},
   {op:'set',field:'capitalization',value:true,quote:'Капитализация ежемесячная'},
   {op:'set',field:'monthlyAdditionRubles',value:'0',quote:'Пополнений нет'},
  ]},
  graph:{action:'report',steps:[
   {key:'oct',intent:{action:'read',metric:'expenses',conditions:[{field:'period',op:'set',expression:'за октябрь'},{field:'categories',op:'set',expression:'арендные'}]}},
   {key:'nov',intent:{action:'read',metric:'expenses',conditions:[{field:'period',op:'set',expression:'ноябрь'},{field:'categories',op:'set',expression:'арендные'}]}},
   {key:'savings',after:['nov'],bindings:[{field:'baseRubles',step:'nov',fact:'total'}],intent:{action:'calculate',calculator:'percentage',edits:[{op:'set',field:'percent',value:'15',quote:'15 процентов'}]}},
  ]},
 };
 const examples=[
  ['deposit','Рассчитай вклад 75000 рублей. Ставка 12% годовых. Срок 3 месяца. Капитализация ежемесячная. Пополнений нет.'],
  ['graph','Сравни арендные расходы за октябрь и ноябрь. Затем посчитай 15 процентов от расходов ноября.'],
 ] as const;
 for(const [family,question] of examples){
  const request={...input,question};
  const full=wireSize(nextUnderstandingCall(request)),flat=wireSize(weakUnderstandingCall(request,undefined,true));
  const reply={relevance:'financial',intent:exampleReplies[family]};
  const normalized=normalizeUnderstandingWire(reply,{...env,question});
  assert.equal(normalized.issue,undefined);
  t.diagnostic(JSON.stringify({family,legacy:{...full,response:Buffer.byteLength(JSON.stringify(normalized.value))},compact:{...flat,response:Buffer.byteLength(JSON.stringify(reply))}}));
  assert.ok(wireSize(compactUnderstandingCall(nextUnderstandingCall(request))).http<full.http,'legacy compact invariant '+family);
  assert.ok(flat.http<=full.http+8192&&flat.http<=98304,JSON.stringify({family,full,flat}));
 }
 assert.ok(Buffer.byteLength(JSON.stringify(compact))<Buffer.byteLength(JSON.stringify(old)));
});

test('the compact projection round-trips the strict shape of distinct intent families',()=>{
 const schema={anyOf:[...intentSchema.anyOf,goalIntentSchema,savingsReviewIntentSchema,monthlyReportIntentSchema,
  publicBankScenarioIntentSchema,contractTermsIntentSchema]};
 const wire=compactUnderstandingCall({phase:'understand',prompt:'',input,schema}).schema;
 const cases=[
  {action:'read',metric:'income',grouping:'account',comparison:'previous_year',conditions:[period]},
  {action:'calculate',calculator:'loan',edits:[]},
  {action:'calculate',calculator:'deposit',edits:[]},
  {action:'propose',payload:{kind:'create_category',name:'Такси',role:'expense'}},
  {action:'propose',payload:{kind:'manage',entity:'category',action:'merge',name:'Такси',sourceNames:['Дорога'],replacementName:'Транспорт',parentName:null}},
  {action:'compare',scenarios:['t1','t2'],criterion:'interest',objective:'min'},
  {action:'budgets',view:'actual'},
  {action:'advise',goal:'Сократить расходы',constraints:['Не трогать обязательные'],evidence:[]},
  {action:'explain',subject:{kind:'result',handle:'t1'}},
  {action:'source',kind:'currency',currency:'USD',amount:'0'},
  {action:'source',kind:'bank_offer_scenario',bank:'sber',product:'deposit',amountQuote:null,termQuote:null},
  {action:'monthly_report',requestQuote:'Отчёт за октябрь'},
  {action:'savings_review',requestQuote:'Проверь, как выполняется план экономии'},
  {action:'goal',purpose:'накопить',edits:[]},
  {action:'interface',command:'Открой аналитику'},
  {action:'clarify',question:'За какой период?',missing:['период']},
 ];
 for(const frame of cases){
  assert.doesNotThrow(()=>assertClosedSchema(frame,wire),frame.action+':'+JSON.stringify(frame));
  const result=normalizeUnderstandingWire({relevance:'financial',intent:frame},env).value as {intent:unknown};
  assert.doesNotThrow(()=>parseIntent(result.intent),frame.action+':'+JSON.stringify(frame));
  const canonical=parseIntent(result.intent);
  const {action,...flattened}=frame;
  const parameters='payload' in flattened?flattened.payload:flattened;
  const full=action==='read'?{grouping:null,comparison:null,conditions:[],options:{},...parameters}:parameters;
  assert.deepEqual(canonical,{version:intentVersion,action,binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},parameters:full});
 }
});
