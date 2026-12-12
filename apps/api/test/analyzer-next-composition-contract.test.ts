import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {intentVersion,parseIntent} from '../../../packages/analyzer/src/next/intent.ts';
import {compileTask,emptyState,executeTask,taskProjection} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import {PrototypeSession,workflowPrototypeVersion} from '../../../packages/analyzer/src/next/workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {account,catalog,id,scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {nextUnderstandingCall,previousNextUnderstandingCall,unprojectedNextUnderstandingCall,extendSemanticGraph} from '../src/analyzer-next-understanding.ts';
import {strongPilotUnderstanding,previousStrongPilotUnderstanding,unprojectedStrongPilotUnderstanding,createStrongSyntheticModel} from '../src/analyzer-next-strong-pilot.ts';
import {nextCallFingerprint} from '../src/analyzer-next-model-call.ts';
import {compactCompositionContract,extendedCompositionFactContract,boundLoanCompositionContract,typedCompositionContract} from '../src/analyzer-next-composition-contract.ts';
import {assistantWireBody} from '../src/assistant-transport.ts';
import {executeNextTurn} from '../src/analyzer-next-turn.ts';
import {proveLocalComposition} from '../src/analyzer-next-verification.ts';
import type {AssistantJournal,CompletionInput} from '../src/assistant-workflow.ts';

const question='Расходы с 1 сентября по 31 октября 2025 года. На основе среднемесячных расходов рассчитай финансовую подушку на 6 месяцев.';
const env:Environment={scope,requestId:id(2500),question,date:'2026-12-05',global:{revision:0,filter:{accountIds:[account]},touched:{}},catalog,dataRevision:'1',accessRevision:'1'};
const presentation={format:'auto',detail:'normal'};
const envelope=(action:string,parameters:unknown,binding:unknown={mode:'new'})=>({version:intentVersion,action,binding,parameters,presentation});
const report=envelope('report',{steps:[
 {key:'ledger',after:[],bindings:[],intent:envelope('read',{metric:'expenses',grouping:'none',comparison:'none',conditions:[{field:'period',op:'set',expression:'с 1 сентября по 31 октября 2025 года'}],options:{}})},
 {key:'reserve',after:['ledger'],bindings:[{field:'monthlyExpensesRubles',step:'ledger',fact:'monthly_average'}],intent:envelope('calculate',{calculator:'reserve',edits:[{field:'reserveMonths',op:'set',value:6,quote:'6 месяцев'}]})},
]});
const pending=compileTask(emptyState(scope),env,report).preparation;
if(pending.status!=='waiting')assert.fail('expected pending composition');
const input=(q:string,state=emptyState(scope)):ProviderInput=>({version:workflowPrototypeVersion,question:q,date:env.date,context:taskProjection(state)});
const weakBytes=(c:CompletionInput)=>Buffer.byteLength(assistantWireBody(c,{modelVersion:'openai/gpt-oss-120b',outputTokens:2400},'cashneuro-intent-prototype/1'));
async function strongBytes(c:CompletionInput){
 let bytes=0;
 const model=createStrongSyntheticModel({apiKey:'synthetic-contract-test'},async(_url,init)=>{
  bytes=Buffer.byteLength(String(init?.body));
  const body=JSON.parse(String(init?.body));
  assert.equal(body.max_completion_tokens,4096);
  assert.equal(JSON.parse(body.messages[1].content).question,(c.input as ProviderInput).question);
  return Response.json({model:body.model,usage:{prompt_tokens:100,completion_tokens:10,total_tokens:110},choices:[{finish_reason:'stop',message:{role:'assistant',content:'{"relevance":"ambiguous","intent":null}'}}]});
 });
 await model.complete(c,async()=>{});
 assert.ok(bytes>0);return bytes;
}
const actions=(c:CompletionInput)=>(c.schema as any).anyOf[0].properties.intent.anyOf as any[];

test('a saved partial report exposes only explicitly replaced nodes on both transports',async t=>{
 const state=emptyState(scope);state.active='t1';
 state.history.push({kind:'composed_report',handle:'t1',requestId:id(2506),dataRevision:env.dataRevision,count:3,partial:true,graph:{
  sections:[{key:'source',kind:'unavailable',code:'TASK_COMPOSITION_CAPABILITY_UNAVAILABLE',presentation:{format:'auto',detail:'normal'}},
   {key:'share',kind:'blocked',after:['source'],presentation:{format:'auto',detail:'normal'}},
   {key:'kept',kind:'explanation',subject:{kind:'concept',question:'Что такое резерв?'},presentation:{format:'auto',detail:'normal'}}],
  presentation:{format:'auto',detail:'normal'},date:env.date,timezone:null,generation:scope.generation,global:env.global,accessRevision:env.accessRevision,
  errors:[{key:'source',code:'TASK_COMPOSITION_CAPABILITY_UNAVAILABLE'},{key:'share',code:'TASK_COMPOSITION_DEPENDENCY_FAILED'}],
 }});
 const q='Замени раздел 1 на расходы за октябрь 2025',i={...input(q,state),context:taskProjection(state,q)};
 const read=envelope('read',{metric:'expenses',grouping:'none',comparison:'none',conditions:[{field:'period',op:'set',expression:'октябрь 2025'}],options:{}});
 const step={key:'source',sourceQuote:q,intent:read,after:[],bindings:[]};
 const raw=envelope('report',{revision:'replace',steps:[step]},{mode:'continue',conditions:'pin'});
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const c=build(i),schema=c.schema as any,body=schema.anyOf[0].properties.intent;
  assert.equal(body.properties.parameters.properties.revision.enum[0],'replace');
  assert.doesNotThrow(()=>assertClosedSchema(step,body.properties.parameters.properties.steps.items));
  assert.throws(()=>assertClosedSchema({...step,key:'kept'},body.properties.parameters.properties.steps.items));
  const bytes=build===nextUnderstandingCall?weakBytes(c):await strongBytes(c);
  t.diagnostic('REPLACEMENT_WIRE '+bytes);
  assert.ok(bytes<=(build===nextUnderstandingCall?98304:65536));
 }
 const next=compileTask(state,{...env,question:q},raw).preparation;
 assert.equal(next.status,'ready');
 if(next.status!=='ready'||next.task.kind!=='composed_report')assert.fail('expected composed report');
 assert.deepEqual(next.task.sections.map(s=>s.kind),['read','blocked','explanation']);
 assert.equal(next.task.revisionInfo?.mode,'replace');
 assert.equal(compileTask(state,{...env,question:q},envelope('report',{revision:'replace',steps:[{...step,key:'kept'}]},{mode:'continue',conditions:'pin'})).preparation.status,'unsupported');
 const dependent='Замени раздел 2: Процент от суммы: сумма из раздела 1 (итог), процент 10%';
 const repaired=envelope('report',{revision:'replace',steps:[step,{
  key:'share',sourceQuote:dependent,after:['source'],bindings:[{field:'baseRubles',step:'source',fact:'total'}],
  intent:envelope('calculate',{calculator:'percentage',edits:[{field:'percent',op:'set',value:'10',quote:'10%'}]}),
 }]},{mode:'continue',conditions:'pin'});
 const both=compileTask(state,{...env,question:q+'. '+dependent},repaired).preparation;
 assert.equal(both.status,'ready');
 if(both.status!=='ready'||both.task.kind!=='composed_report')assert.fail('expected composed report');
 assert.deepEqual(both.task.sections.map(section=>section.kind),['read','bound_calculation','explanation']);
 assert.deepEqual(both.task.revisionInfo?.affected,[1,2]);
});

test('a disclosed deposit contract is checked once and its calculation may change only the proposed closure',async t=>{
 const terms='Проверь условия договора вклада: начальная сумма 100000 рублей, срок 12 месяцев, прошло 2 месяца, без капитализации, без пересчёта, 1 месяц: 12% годовых, пополнений нет, выплат нет, комиссий нет, налога нет';
 const evaluation='Рассчитай закрытие через 3 месяца по условиям из раздела 1 (условия договора)';
 const q=terms+'. '+evaluation+'.';
 const edit=(field:string,value:unknown,quote:string)=>({field,op:'set',value,quote});
 const steps=[
  {key:'contract',sourceQuote:terms,after:[],bindings:[],intent:envelope('contract',{calculator:'deposit_contract_monthly',edits:[
   edit('principalRubles','100000','100000 рублей'),edit('months',12,'12 месяцев'),edit('elapsedMonths',2,'2 месяца'),edit('capitalizationType','none','без капитализации'),
   edit('closePolicy','preserve','без пересчёта'),edit('rateSchedule',[{month:1,annualRatePercent:'12'}],'1 месяц: 12% годовых'),
   edit('contributionSchedule',[],'пополнений нет'),edit('paidInterestRubles','0','выплат нет'),edit('feesRubles','0','комиссий нет'),edit('taxRubles','0','налога нет'),
  ]})},
  {key:'evaluation',sourceQuote:evaluation,after:['contract'],bindings:[{field:'contract',step:'contract',fact:'verified_contract_terms'}],
   intent:envelope('calculate',{calculator:'deposit_contract_monthly',edits:[edit('elapsedMonths',3,'3 месяца')]})},
 ];
 const e={...env,question:q},raw=envelope('report',{steps});
 const prepared=compileTask(emptyState(scope),e,raw).preparation;
 assert.equal(prepared.status,'ready');
 if(prepared.status!=='ready')assert.fail('expected contract report');
 const result=await executeTask(prepared.task,{async guard(){},async read(){return assert.fail('unexpected ledger read');}});
 if(result.kind!=='composed_report'||result.sections[1]?.kind!=='bound_calculation')assert.fail('expected deposit calculation');
 assert.equal(result.sections[1].result.input.kind,'deposit_contract_monthly');
 assert.ok('metrics'in result.sections[1].result&&result.sections[1].result.metrics.some(metric=>metric.metricId==='ending'&&metric.value==='10300000'));
 const wrong=structuredClone(steps) as any;
 wrong[1].intent.parameters.edits=[edit('feesRubles','3','3 месяца')];
 assert.equal(compileTask(emptyState(scope),e,envelope('report',{steps:wrong})).preparation.status,'unsupported');
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const c=build(input(q));
  const offered=actions(c).filter(a=>a.properties.action.enum[0]==='report');
  assert.ok(offered.some(branch=>{
   try{for(const s of steps)assertClosedSchema(s,branch.properties.parameters.properties.steps.items);return true;}catch{return false;}
  }));
  const bytes=build===nextUnderstandingCall?weakBytes(c):await strongBytes(c);
  t.diagnostic('CONTRACT_GRAPH_WIRE '+bytes);
  assert.ok(bytes<=(build===nextUnderstandingCall?98304:65536));
 }
});

test('a follow-up question within a single savings goal keeps the ordinary goal contract',()=>{
 const q='Хочу накопить на отпуск, нужно 180 тысяч рублей. Зарплата 90 тысяч, на жизнь 70 тысяч, уже накоплено 20 тысяч. Сколько откладывать?';
 const e={...env,question:q},value=envelope('goal',{purpose:'отпуск',edits:[]});
 assert.equal(compileTask(emptyState(scope),e,value).preparation.status,'ready');
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const current=build(input(q));
  assert.ok(actions(current).some(action=>action.properties.action.enum[0]==='goal'));
 }
});

test('both model transports expose specialized sources in a dependent graph and reject a count as money',async t=>{
 const quotes=[
  'Кто был наиболее частым получателем исходящих переводов за октябрь 2025 без перечислений между моими счетами',
  'Процент от суммы: сумма из раздела 1 (сумма переводов лидеру), процент 10%',
  'Оцени, есть ли одноимённые узлы в дереве расходных категорий за октябрь 2025',
  'Как высвободить 700 рублей ежемесячно в категории «Продукты» на базе истории за октябрь 2025',
 ];
 const i=input(quotes.join('. ')+'.');
 const transfer=envelope('explain',{subject:{kind:'specialized_read',analysis:{mode:'other_transfer_frequency',periodQuote:'за октябрь 2025',ownTransfers:'exclude'}}});
 const catalogCheck=envelope('explain',{subject:{kind:'specialized_read',analysis:{mode:'category_structure',periodQuote:'за октябрь 2025'}}});
 const percentage=envelope('calculate',{calculator:'percentage',edits:[{field:'percent',op:'set',quote:'10%',value:'10'}]});
 const saving=envelope('explain',{subject:{kind:'specialized_read',analysis:{mode:'spending_target',periodQuote:'за октябрь 2025',categories:['Продукты'],targetQuote:'700 рублей'}}});
 const steps=[
  {key:'transfer',sourceQuote:quotes[0],after:[],bindings:[],intent:transfer},
  {key:'percent',sourceQuote:quotes[1],after:['transfer'],bindings:[{field:'baseRubles',step:'transfer',fact:'leading_transfer_total'}],intent:percentage},
  {key:'catalog',sourceQuote:quotes[2],after:[],bindings:[],intent:catalogCheck},
  {key:'saving',sourceQuote:quotes[3],after:[],bindings:[],intent:saving},
 ];
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const c=build(i),schemas=actions(c).filter(a=>a.properties.action.enum[0]==='report');
  assert.ok(schemas.some(s=>{
   const step=s.properties.parameters.properties.steps.items;
   try{for(const child of steps)assertClosedSchema(child,step);return true;}catch{return false;}
  }));
  const bytes=build===nextUnderstandingCall?weakBytes(c):await strongBytes(c);
  t.diagnostic('SPECIALIZED_GRAPH_WIRE '+bytes);
  assert.ok(bytes<=(build===nextUnderstandingCall?98304:65536));
  assert.deepEqual(build(i,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(c)}),c);
 }
 const state=emptyState(scope);
 const question={...env,question:i.question};
 const wrong=structuredClone(steps);
 wrong[1]!.bindings[0]!.fact='leading_transfer_count';
 wrong[1]!.sourceQuote=quotes[1]!.replace('сумма переводов лидеру','число переводов единственному лидеру');
 assert.equal(compileTask(state,{...question,question:i.question.replace(quotes[1]!,wrong[1]!.sourceQuote)},envelope('report',{steps:wrong})).preparation.status,'unsupported');
 const short=structuredClone(transfer) as any;
 short.parameters.subject.analysis.periodQuote='октябрь';
 assert.throws(()=>compileTask(state,{...env,question:quotes[0]!},short),/TASK_PERIOD_EVIDENCE_MISMATCH/);
});

test('pending composition advertises only the actual missing fields, explanation and terminal decisions',async t=>{
 const i=input('Сейчас у меня отложено пять тысяч рублей.',pending.state);
 const current=nextUnderstandingCall(i),old=previousNextUnderstandingCall(i);
 assert.deepEqual(actions(current).map(a=>a.properties.action.enum[0]),['calculate','explain']);
 const calculation=actions(current)[0].properties;
 assert.deepEqual(calculation.parameters.anyOf.map((a:any)=>a.properties.calculator.enum[0]),['reserve']);
 const fields=calculation.parameters.anyOf[0].properties.edits.items.anyOf;
 assert.deepEqual(fields.flatMap((f:any)=>f.properties.field.enum),['availableRubles']);
 assert.deepEqual(fields.map((f:any)=>f.properties.op.enum),[['set']]);
 const value={relevance:'financial',intent:envelope('calculate',{calculator:'reserve',edits:[{field:'availableRubles',op:'set',value:'5000',quote:'пять тысяч рублей'}]},{mode:'answer',clarification:pending.state.pending!.handle,option:null})};
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const c=build(i);
  assert.doesNotThrow(()=>assertClosedSchema(value,c.schema));
  assert.doesNotThrow(()=>parseIntent(value.intent));
  assert.equal(compileTask(pending.state,{...env,requestId:id(2501),question:i.question},value.intent).preparation.status,'ready');
  assert.doesNotThrow(()=>assertClosedSchema({relevance:'ambiguous',intent:null},c.schema));
  assert.doesNotThrow(()=>assertClosedSchema({relevance:'unrelated',intent:null},c.schema));
  assert.doesNotThrow(()=>assertClosedSchema({relevance:'adjacent',intent:envelope('explain',{subject:{kind:'concept',question:'Что такое резерв?'}})},c.schema));
  for(const [field,op] of [['monthlyExpensesRubles','set'],['availableRubles','clear']]){
   const wrong=structuredClone(value) as any;wrong.intent.parameters.edits[0].field=field;wrong.intent.parameters.edits[0].op=op;
   if(op==='clear'){delete wrong.intent.parameters.edits[0].value;delete wrong.intent.parameters.edits[0].quote;}
   assert.throws(()=>assertClosedSchema(wrong,c.schema));
  }
  const stale=structuredClone(value) as any;stale.intent.binding.clarification='q999';assert.throws(()=>assertClosedSchema(stale,c.schema));
  assert.deepEqual((c.input as ProviderInput).context,i.context);
 }
 const w0=weakBytes(old),w1=weakBytes(current);
 const s0=await strongBytes(previousStrongPilotUnderstanding(i)),s1=await strongBytes(strongPilotUnderstanding(i));
 assert.ok(w1<w0*.4);assert.ok(s1<s0*.4);
 t.diagnostic('COMPOSITION_WIRE pending weak '+w0+' -> '+w1+'; strong '+s0+' -> '+s1+' bytes');
});

test('dependent graph retains all prior child capabilities and omits impossible standalone actions',async t=>{
 const i=input(question),old=previousNextUnderstandingCall(i),fresh=nextUnderstandingCall(i);
 const graph=actions(fresh).find(a=>a.properties.action.enum[0]==='report');
 assert.deepEqual(actions(fresh).map(a=>a.properties.action.enum[0]),['report']);
 const oldGraph=actions(old).find(a=>a.properties.action.enum[0]==='report');
 const graphWithoutLoan=structuredClone(graph.properties.parameters);
 const fields=graphWithoutLoan.properties.steps.items.properties.bindings.items.properties.field;
 assert.ok(fields.enum.includes('principalRubles'));
 const oldFields=oldGraph.properties.parameters.properties.steps.items.properties.bindings.items.properties.field.enum;
 const oldFacts=oldGraph.properties.parameters.properties.steps.items.properties.bindings.items.properties.fact.enum;
 for(const field of ['monthlyPaymentRubles','monthlyAdditionRubles','months','reserveMonths','percent'])assert.ok(fields.enum.includes(field));
 const facts=graphWithoutLoan.properties.steps.items.properties.bindings.items.properties.fact;
 for(const fact of ['months','return_percent','monthly_addition','tax','payout','net_result'])assert.ok(facts.enum.includes(fact));
 fields.enum=fields.enum.filter((field:string)=>oldFields.includes(field));
 facts.enum=facts.enum.filter((fact:string)=>oldFacts.includes(fact));
 const child=graphWithoutLoan.properties.steps.items.properties.intent;
 const oldStep=oldGraph.properties.parameters.properties.steps.items.properties;
 if(!oldStep.sourceQuote)delete graphWithoutLoan.properties.steps.items.properties.sourceQuote;
 child.anyOf=child.anyOf.filter((a:any)=>a.properties.action.enum[0]!=='unavailable'&&a.properties.parameters.properties?.subject?.properties?.kind?.enum?.[0]!=='aggregate_read');
 for(const action of child.anyOf??[child]){
  if(action.properties.action.enum[0]==='read'){
   delete action.properties.parameters.properties.groupFilter;
   delete action.properties.parameters.properties.rowSelection;
  }
  if(action.properties.action.enum[0]!=='calculate')continue;
  const oldParameters=oldStep.intent.anyOf.find((a:any)=>a.properties.action.enum[0]==='calculate').properties.parameters;
  const branchFrame=(branch:any,kind:string)=>({...branch,properties:{...branch.properties,
   calculator:{...branch.properties.calculator,enum:[kind]},edits:{...branch.properties.edits,items:null}}});
  const editFor=(edit:any,field:string)=>({...edit,properties:{...edit.properties,field:{...edit.properties.field,enum:[field]}}});
  for(const prior of oldParameters.anyOf)for(const kind of prior.properties.calculator.enum){
   const current=action.properties.parameters.anyOf.find((b:any)=>b.properties.calculator.enum.includes(kind));
   assert.ok(current,kind);
   assert.deepEqual(branchFrame(current,kind),branchFrame(prior,kind));
   for(const edit of prior.properties.edits.items.anyOf)for(const field of edit.properties.field.enum){
    assert.ok(current.properties.edits.items.anyOf.some((e:any)=>e.properties.field.enum.includes(field)&&isDeepStrictEqual(editFor(e,field),editFor(edit,field))),kind+'.'+field);
   }
  }
  action.properties.parameters=oldParameters;
 }
 assert.deepEqual(graphWithoutLoan,oldGraph.properties.parameters);
 assert.match(fresh.prompt,/reserve\.shortfall, savings_goal\.target/);
 assert.match(strongPilotUnderstanding(i).prompt,/reserve\.shortfall, savings_goal\.target/);
 assert.deepEqual(graph.properties.presentation.properties.format.enum,['auto']);
 assert.deepEqual(graph.properties.presentation.properties.detail.enum,['normal']);
 assert.ok(!JSON.stringify(graph).includes('"propose"'));
 assert.deepEqual((fresh.input as ProviderInput).context,i.context);
 const w0=weakBytes(old),w1=weakBytes(fresh),s0=await strongBytes(previousStrongPilotUnderstanding(i)),s1=await strongBytes(strongPilotUnderstanding(i));
 t.diagnostic('COMPOSITION_WIRE dependency weak '+w0+' -> '+w1+'; strong '+s0+' -> '+s1+' bytes');
 assert.ok(w1<w0,'weak '+w0+' -> '+w1);assert.ok(s1<s0,'strong '+s0+' -> '+s1);
});

test('both model roles reconstruct exact pre-optimization and new fingerprints',()=>{
 for(const i of [input(question),input('У меня пять тысяч рублей',pending.state)]){
  for(const [old,build] of [[previousNextUnderstandingCall,nextUnderstandingCall],[previousStrongPilotUnderstanding,strongPilotUnderstanding]] as const){
   for(const c of [old(i),compactCompositionContract(old(i),i),extendedCompositionFactContract(compactCompositionContract(old(i),i),i),boundLoanCompositionContract(extendedCompositionFactContract(compactCompositionContract(old(i),i),i),i),typedCompositionContract(boundLoanCompositionContract(extendedCompositionFactContract(compactCompositionContract(old(i),i),i),i),i),build(i)])for(const state of ['sent','received','unknown'] as const){
    const receipt={phase:'understand' as const,state,fingerprint:nextCallFingerprint(c)};
    assert.deepEqual(build(i,receipt),c);
    assert.notEqual(nextCallFingerprint(build({...i,question:i.question+' Уточни.'},receipt)),receipt.fingerprint);
   }
  }
 }
 for(const i of [input('Сравни вклад с кредитом, покажи оба расчёта.'),input('Расходы за октябрь. Посчитай 12,5% от 2800 рублей.')]){
  for(const [old,build] of [[previousNextUnderstandingCall,nextUnderstandingCall],[previousStrongPilotUnderstanding,strongPilotUnderstanding]] as const){
   const legacy=old(i);
   assert.deepEqual(build(i,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(legacy)}),legacy);
   const prior=registeredGraphContract(registeredCalculatorContract(legacy,i),i);
   const current=registeredProposalContract(prior,i);
   assert.deepEqual(build(i),extendSemanticGraph(boundedMixedUnderstandingContract(current,i),i));
   assert.deepEqual(build(i,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(prior)}),prior);
   const beforeSimilar=registeredProposalContract(prior,i,true);
   for(const historical of [beforeSimilar,boundedMixedUnderstandingContract(beforeSimilar,i),current,build(i)])for(const state of ['sent','received','unknown'] as const){
    assert.deepEqual(build(i,{phase:'understand',state,fingerprint:nextCallFingerprint(historical)}),historical);
   }
  }
 }
});

test('fully parsed independent report with missing calculator input asks locally without reading the ledger',async()=>{
 const e={...env,question:'Расходы за октябрь 2025. На сколько месяцев хватит накоплений без дохода?'};
 const proof=proveLocalComposition(emptyState(scope),e);
 assert.equal(proof?.compiled.preparation.status,'waiting');
 const session=new PrototypeSession(scope);
 const journal:AssistantJournal={receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},async reserve(){assert.fail('model reserve');},async settle(){assert.fail('model settle');}};
 const reply=await executeNextTurn(session,e,()=>assert.fail('model selection'),journal,async()=>{},async()=>assert.fail('ledger read'),'allow',{
  readReport:async()=>assert.fail('premature batch read'),
 });
 assert.equal(reply.result.status,'waiting');
 if(reply.result.status!=='waiting'||reply.result.preparation.status!=='waiting')assert.fail('waiting result');
 assert.deepEqual(reply.result.preparation.missing,['initialRubles','monthlyExpensesRubles']);
 assert.equal(reply.result.preparation.composition?.step,2);
 assert.equal(reply.result.understandingCalls,0);assert.equal(journal.receipt.calls.length,0);
 assert.equal(session.snapshot().pending?.draft.kind,'composed_report');
 for(const question of [e.question+' Объясни причины расходов.',env.question,'Расходы за октябрь 2025. На сколько месяцев хватит накоплений без дохода и покажи график?']){
  assert.equal(proveLocalComposition(emptyState(scope),{...e,question}),null,question);
 }
});

test('typed graph prompt publishes the source inventory without contradicting newly allowed destinations',()=>{
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const c=build(input(question));
  assert.ok(c.prompt.includes('loan_term: months, interest, total_paid'));
  assert.ok(c.prompt.includes('insurance_case: payout, shortfall, cost'));
  assert.ok(!c.prompt.includes('principalRubles в bindings предназначен только для loan'));
  assert.ok(!c.prompt.includes('Остальные условия кредита — буквальные edits;'));
 }
});


test('source spans cover the entire single-sentence graph and preserve typed dependencies',async()=>{
 const {sourceQuotedClauses,sourceCompositionSignal}=await import('../../../packages/analyzer/src/next/independent-composition.ts');
 const first='Расходы с 1 сентября по 31 октября 2025 года',second='рассчитай финансовую подушку на 6 месяцев на основе среднемесячных расходов';
 const q=first+', а затем '+second+'.';
 const quoted=structuredClone(report) as any;
 quoted.parameters.steps[0].sourceQuote=first;quoted.parameters.steps[1].sourceQuote=second;
 assert.equal(sourceCompositionSignal(q),true);
 assert.equal(sourceCompositionSignal('Вернись к расчёту кредита и покажи график ежемесячных платежей.'),false);
 assert.equal(sourceCompositionSignal('Верни сводку трат по категориям и покажи её за сентябрь.'),false);
 assert.deepEqual(sourceQuotedClauses(q,quoted.parameters.steps),[first,second]);
 assert.equal(compileTask(emptyState(scope),{...env,question:q},quoted).preparation.status,'waiting');
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const i=input(q),c=build(i),graph=actions(c).find(a=>a.properties.action.enum[0]==='report');
  assert.ok(graph.properties.parameters.properties.steps.items.required.includes('sourceQuote'));
  assert.ok(graph.properties.parameters.properties.steps.items.properties.bindings.items.properties.fact.enum.includes('monthly_average'));
  assert.deepEqual(build(i,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(c)}),c);
 }
 for(const changed of [q.replace(', а затем ', ', но не '),q+' Не учитывай продукты.',q.replace(', а затем ', ', кроме аренды, а затем ')]){
  assert.equal(sourceQuotedClauses(changed,quoted.parameters.steps),null);
  assert.equal(compileTask(emptyState(scope),{...env,question:changed},quoted).preparation.status,'unsupported');
 }
 const missing=structuredClone(quoted);delete missing.parameters.steps[1].sourceQuote;assert.throws(()=>parseIntent(missing));
 assert.equal(sourceQuotedClauses(q,[{sourceQuote:second},{sourceQuote:first}]),null);
 assert.equal(sourceQuotedClauses('Покажи «А и Б», затем рассчитай вклад',[{sourceQuote:'Покажи «А'},{sourceQuote:'Б», затем рассчитай вклад'}]),null);
 assert.equal(sourceQuotedClauses('100, 5 рублей',[{sourceQuote:'100'},{sourceQuote:'5 рублей'}]),null);
 assert.equal(compileTask(emptyState(scope),{...env,question:q},report).preparation.status,'unsupported');
});


test('explicit fresh task keeps the original text, discards implicit pending scope and reduces both actual HTTP bodies',async t=>{
 const i=input('Новая задача: рассчитай кредит 300000 рублей под 12% на 24 месяца.',pending.state);
 for(let n=1;n<=40;n++)i.context.tasks.push({handle:'t'+n,kind:'calculation',calculator:'deposit',input:{principalRubles:String(n*10000),annualRatePercent:'10.5',months:24,capitalization:true,monthlyAdditionRubles:'3000'}});
 i.context.active='t40';
 const untouched=structuredClone(i);
 const oldWeak=unprojectedNextUnderstandingCall(i),oldStrong=unprojectedStrongPilotUnderstanding(i);
 const current=nextUnderstandingCall(i),strong=strongPilotUnderstanding(i);
 for(const [old,fresh,build] of [[oldWeak,current,nextUnderstandingCall],[oldStrong,strong,strongPilotUnderstanding]] as const){
  assert.deepEqual((fresh.input as ProviderInput).context,{active:null,pending:null,tasks:[]});
  assert.equal((fresh.input as ProviderInput).question,i.question);
  const a=actions(fresh).find(a=>a.properties.action.enum[0]==='calculate');
  assert.ok(a);assert.deepEqual(a.properties.binding.anyOf.map((b:any)=>b.properties.mode.enum[0]),['new']);
  for(const candidate of [old,fresh])for(const state of ['sent','received','unknown'] as const){
   const receipt={phase:'understand' as const,state,fingerprint:nextCallFingerprint(candidate)};
   assert.deepEqual(build(i,receipt),candidate);
   assert.notEqual(nextCallFingerprint(build({...i,question:i.question.replace('300000','400000')},receipt)),receipt.fingerprint);
  }
 }
 assert.deepEqual(i,untouched);
 const w0=weakBytes(oldWeak),w1=weakBytes(current),s0=await strongBytes(oldStrong),s1=await strongBytes(strong);
 t.diagnostic('FRESH_SCOPE_WIRE weak '+w0+' -> '+w1+'; strong '+s0+' -> '+s1+' bytes');
 assert.ok(w1<w0*.75,'weak '+w0+' -> '+w1);assert.ok(s1<s0*.75,'strong '+s0+' -> '+s1);
});

test('composed correction retains one calculator, preserves missing fields and rejects bound input edits on server',()=>{
 const q='Исправь срок резерва на 9 месяцев',i=input(q,pending.state);
 const clarification={mode:'answer',clarification:pending.state.pending!.handle,option:null};
 const value={relevance:'financial',intent:envelope('calculate',{calculator:'reserve',edits:[{field:'reserveMonths',op:'set',value:9,quote:q}]},clarification)};
 for(const [build,old] of [[nextUnderstandingCall,unprojectedNextUnderstandingCall],[strongPilotUnderstanding,unprojectedStrongPilotUnderstanding]] as const){
  const before=old(i),fresh=build(i);
  assert.throws(()=>assertClosedSchema(value,before.schema));
  assert.doesNotThrow(()=>assertClosedSchema(value,fresh.schema));
  assert.deepEqual(actions(fresh).map(a=>a.properties.action.enum[0]),['calculate','explain']);
  assert.deepEqual(actions(fresh)[0].properties.parameters.anyOf.map((p:any)=>p.properties.calculator.enum[0]),['reserve']);
  assert.equal(nextCallFingerprint(build(i,{phase:'understand',state:'received',fingerprint:nextCallFingerprint(before)})),nextCallFingerprint(before));
 }
 const e={...env,requestId:id(2507),question:q};
 const resolved=compileTask(pending.state,e,value.intent).preparation;
 assert.equal(resolved.status,'waiting');
 if(resolved.status!=='waiting')assert.fail('missing available');
 assert.deepEqual(resolved.missing,['availableRubles']);
 assert.equal((resolved.state.pending!.draft as any).sections[1].input.reserveMonths,9);
 assert.deepEqual((resolved.state.pending!.draft as any).sections[0],(pending.state.pending!.draft as any).sections[0]);
 const invalid='Исправь ежемесячные расходы на 9000 рублей';
 const boundEdit=envelope('calculate',{calculator:'reserve',edits:[{field:'monthlyExpensesRubles',op:'set',value:'9000',quote:invalid}]},clarification);
 const rejected=compileTask(pending.state,{...e,question:invalid},boundEdit).preparation;
 assert.equal(rejected.status,'unsupported');
});


import {registeredExtensionCapabilities,baseWireCalculatorCapabilities} from '../../../packages/analyzer/src/calculators.ts';
import {decisionMetadata} from '../../../packages/analyzer/src/next/decision-scenario-calculators.ts';
import {compactRegisteredCalculatorBranch,registeredCalculatorCatalog,registeredCalculatorContract,registeredGraphContract,registeredProposalContract,boundedMixedUnderstandingContract,understandingEnvelopeBytes} from '../src/analyzer-next-capability-contract.ts';

test('registration-driven semantic wire offers every current extension without a task-specific phrase and preserves strict runtime validation',async t=>{
 const q='Хочу сравнить возможные денежные решения на заданных условиях, но сначала проверь каких данных не хватает.';
 const i=input(q),kinds=registeredExtensionCapabilities.map(c=>c.kind).sort();
 assert.ok(kinds.length>=9);assert.ok(kinds.every(k=>!baseWireCalculatorCapabilities.some(c=>c.kind===k)));
 const branch=compactRegisteredCalculatorBranch()!;
 assert.deepEqual(branch.properties!.calculator!.enum!.slice().sort(),kinds);
 for(const k of kinds)assert.ok(registeredCalculatorCatalog().includes(k+' — '));
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const c=build(i),calc=actions(c).find(a=>a.properties.action.enum[0]==='calculate');
  assert.ok(calc);
  const advertised=calc.properties.parameters.anyOf.flatMap((b:any)=>b.properties.calculator.enum);
  assert.ok(kinds.every(k=>advertised.includes(k)));
  for(const k of kinds){
   const value={relevance:'financial',intent:envelope('calculate',{calculator:k,edits:[]})};
   assert.doesNotThrow(()=>assertClosedSchema(value,c.schema),k);
   assert.doesNotThrow(()=>parseIntent(value.intent),k);
  }
  assert.deepEqual(build(i,{phase:'understand',state:'received',fingerprint:nextCallFingerprint(c)}),c);
  if(build===nextUnderstandingCall)assert.ok(weakBytes(c)<98304);
  else t.diagnostic('REGISTERED_STRONG_WIRE '+await strongBytes(c)+' bytes');
 }
 // The broad model-only union is not permission to mix fields between kinds.
 assert.throws(()=>parseIntent(envelope('calculate',{calculator:'daily_allowance',edits:[{field:'cardBalanceRubles',op:'set',value:'100',quote:'100 рублей'}]})));
 assert.throws(()=>parseIntent(envelope('calculate',{calculator:'credit_holiday',edits:[{field:'holidayMonths',op:'set',value:'2',quote:'2 месяца'}]})));
 assert.throws(()=>parseIntent(envelope('calculate',{calculator:'unknown_formula',edits:[]})));
});

test('each registered pending draft advertises only the authenticated calculator and missing inputs, including arbitrary follow-up wording',()=>{
 for(const cap of registeredExtensionCapabilities){
  const k=cap.kind,meta=decisionMetadata(k)!;
  const e={...env,requestId:id(2510),question:'Рассчитай '+meta.names[0]};
  const prepared=compileTask(emptyState(scope),e,envelope('calculate',{calculator:k,edits:[]})).preparation;
  assert.equal(prepared.status,'waiting',k);
  if(prepared.status!=='waiting')assert.fail(k);
  assert.deepEqual([...prepared.missing].sort(),[...cap.requiredFields].sort(),k);
  const i=input('Уточняю условия по этому расчёту.',prepared.state);
  for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
   const c=build(i),calculate=actions(c).find(a=>a.properties.action.enum[0]==='calculate');
   assert.ok(calculate,k);
   const branches=calculate.properties.parameters.anyOf;
   assert.deepEqual(branches.flatMap((b:any)=>b.properties.calculator.enum),[k]);
   const binding=calculate.properties.binding.anyOf[0];
   assert.deepEqual(binding.properties.mode.enum,['answer']);assert.deepEqual(binding.properties.clarification.enum,[prepared.state.pending!.handle]);
   const fields=branches[0].properties.edits.items.anyOf.flatMap((e:any)=>e.properties.field.enum);
   assert.deepEqual([...new Set(fields)].sort(),[...cap.requiredFields].sort());
   assert.ok(branches[0].properties.edits.items.anyOf.every((e:any)=>e.properties.op.enum[0]==='set'));
   assert.deepEqual(build(i,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(c)}),c);
  }
 }
});


import {localExplicitCalculatorIntent,calculatorGrammarInventory} from '../../../packages/analyzer/src/next/local-calculators.ts';
test('every existing calculator exposes its actual schema, required fields and grammar through one inventory',()=>{
 const inventory=calculatorGrammarInventory(),kinds=inventory.map(c=>c.kind);
 assert.equal(new Set(kinds).size,kinds.length);
 assert.ok(kinds.length>=40);
 for(const entry of inventory){
  assert.ok(entry.names.length>0,entry.kind);
  assert.ok(entry.fields.every(f=>f.labels.length>0),entry.kind);
 }
 for(const cap of [...baseWireCalculatorCapabilities,...registeredExtensionCapabilities])assert.ok(kinds.includes(cap.kind as never),cap.kind);
});
test('whole labelled proof takes priority over broad loan comparison, and no model or ledger is used',async()=>{
 const questions=[
  'Рассчитай Кредитка или кредит: срок 1 месяцев, платеж кредита 10000 рублей, ставка кредита 0%, долг по кредиту 40000 рублей, платеж карты 10000 рублей, ставка карты 0%, долг по карте 40000 рублей, доступно 10000 рублей',
  'Кредитка или кредит: доступно 10000 рублей; долг по карте 40000 рублей; ставка карты 0%; платеж карты 10000 рублей; долг по кредиту 40000 рублей; ставка кредита 0%; платеж кредита 10000 рублей; срок 1 месяцев',
  'Процент от суммы: сумма 1000 рублей; процент 10%',
 ];
 for(const [index,question] of questions.entries()){
  const local=localExplicitCalculatorIntent(question);assert.ok(local,question);
  const e={...env,requestId:id(2590+index),question};
  const compiled=compileTask(emptyState(scope),e,local);
  assert.equal(compiled.preparation.status,'ready',JSON.stringify(compiled.preparation.status==='ready'?{}:{status:compiled.preparation.status,code:'code' in compiled.preparation?compiled.preparation.code:null,question}));
  const session=new PrototypeSession(scope);
  const journal:AssistantJournal={receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},async reserve(){assert.fail('model reserve');},async settle(){assert.fail('model settle');}};
  const reply=await executeNextTurn(session,e,()=>assert.fail('model selection'),journal,async()=>{},async()=>assert.fail('ledger read'));
  assert.equal(reply.result.status,'completed',question+' '+JSON.stringify(reply.result));
  assert.equal(reply.result.understandingCalls,0);assert.equal(journal.receipt.calls.length,0);
  assert.equal(session.snapshot().history.at(-1)?.kind,'calculation');
 }
 assert.equal(localExplicitCalculatorIntent(questions[0]+'; удали операции'),null);
 assert.equal(localExplicitCalculatorIntent('Процент от суммы: сумма 1000 рублей; сумма 2000 рублей; процент 10%'),null);
});

test('registered report projection exposes all new calculations and typed facts to both models without widening runtime acceptance',()=>{
 const i=input(question);
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const c=build(i),graph=actions(c).find(a=>a.properties.action.enum[0]==='report');
  const step=graph.properties.parameters.properties.steps.items.properties;
  const calculation=step.intent.anyOf.find((a:any)=>a.properties.action.enum[0]==='calculate');
  const offered=calculation.properties.parameters.anyOf.flatMap((b:any)=>b.properties.calculator.enum);
  for(const cap of registeredExtensionCapabilities){
   assert.ok(offered.includes(cap.kind),cap.kind);
   const child=envelope('calculate',{calculator:cap.kind,edits:[]});
   assert.doesNotThrow(()=>assertClosedSchema(child,calculation),cap.kind);
   assert.doesNotThrow(()=>parseIntent(child),cap.kind);
  }
  const facts=step.bindings.items.properties.fact.enum;
  for(const k of ['daily_allowance','minimum_down_payment','credit_holiday'])assert.ok(c.prompt.includes(k));
  assert.ok(c.prompt.includes('роль=ключи'));
  assert.ok(!facts.includes('metric1'));
  const invalid=envelope('report',{steps:[{key:'a',after:[],bindings:[],intent:envelope('calculate',{calculator:'daily_allowance',edits:[{field:'cardBalanceRubles',op:'set',value:'100',quote:'100 рублей'}]})}]});
  assert.throws(()=>parseIntent(invalid));
  assert.deepEqual(build(i,{phase:'understand',state:'received',fingerprint:nextCallFingerprint(c)}),c);
 }
 const pendingInput=input('Уточняю сумму.',pending.state),before=nextUnderstandingCall(pendingInput);
 assert.equal(registeredGraphContract(before,pendingInput),before);
});

test('single-sentence dependent registry graph fits both actual model transports and refuses a truncated standalone calculation',async t=>{
 const first='Рассчитай аннуитетный кредит 3000 рублей под 0% на 3 месяца';
 const second='используя рассчитанный график кредита, составь план денежных потоков вместе с моими обязательствами «Аренда» с 2026-10-01 по 2026-12-31, остаток 10000 рублей, резерв 500 рублей, платежи по кредиту с 10 октября 2026 ежемесячно в тот же день';
 const q=first+', а затем '+second+'.',i=input(q);
 const edit=(field:string,value:unknown,quote:string)=>({field,op:'set',value,quote});
 const loan=envelope('calculate',{calculator:'loan',edits:[edit('principalRubles','3000',first),edit('annualRatePercent','0',first),edit('months',3,first),edit('payment','annuity',first)]});
 const calendar=envelope('calculate',{calculator:'cashflow_calendar',edits:[edit('registrySelection',{scope:'include',names:['Аренда'],settlementMode:'planned'},second),edit('asOf','2026-10-01',second),edit('through','2026-12-31',second),edit('initialRubles','10000',second),edit('reserveRubles','500',second),edit('scheduleAnchors',[{step:'credit',fact:'payment_schedule',label:'Новый кредит',firstDate:'2026-10-10',dayRule:'anchor'}],second)]});
 const value={relevance:'financial',intent:envelope('report',{steps:[{key:'credit',sourceQuote:first,after:[],bindings:[],intent:loan},{key:'calendar',sourceQuote:second,after:['credit'],bindings:[{field:'entries',step:'credit',fact:'payment_schedule'}],intent:calendar}]})};
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const c=build(i),offered=actions(c).map(a=>a.properties.action.enum[0]);
  assert.ok(offered.includes('report')&&offered.every(a=>a==='report'||a==='clarify'));
  // Match parseIntent's bounded frame/child validation; a nested calendar
  // intentionally cannot consume the entire legacy schema depth budget.
  const frame=structuredClone(c.schema) as any;
  const report=frame.anyOf.find((e:any)=>e.properties?.relevance?.enum?.includes('financial')).properties.intent.anyOf.find((a:any)=>a.properties.action.enum[0]==='report');
  const step=report.properties.parameters.properties.steps.items.properties;
  const child=step.intent;step.intent={type:'null'};
  const shallow=structuredClone(value) as any;
  for(const s of shallow.intent.parameters.steps)s.intent=null;
  assert.doesNotThrow(()=>assertClosedSchema(shallow,frame));
  for(const intent of [loan,calendar])assert.doesNotThrow(()=>assertClosedSchema(intent,child));
  assert.doesNotThrow(()=>parseIntent(value.intent));
  assert.throws(()=>assertClosedSchema({relevance:'financial',intent:loan},c.schema));
  assert.deepEqual(build(i,{phase:'understand',state:'received',fingerprint:nextCallFingerprint(c)}),c);
  const bytes=build===nextUnderstandingCall?weakBytes(c):await strongBytes(c);
  t.diagnostic('REGISTRY_SOURCE_GRAPH_WIRE '+bytes);
  assert.ok(bytes<=(build===nextUnderstandingCall?98304:65536),'transport limit: '+bytes);
 }
 const rejected=compileTask(emptyState(scope),{...env,question:q},loan).preparation;
 assert.equal(rejected.status,'unsupported');
});

import {localChangeCapabilities,localChangeSchema,parseNextChange,changeNeedsSelection} from '../../../packages/analyzer/src/next/change.ts';
import type {LocalChange} from '../../../packages/analyzer/src/next/change.ts';

test('local proposal registration is complete in both real model transports and remains preview-only',async t=>{
 const examples:Record<LocalChange['kind'],LocalChange>={
  split_purchase:{kind:'split_purchase',parts:[{category:'Продукты',amountMinor:'12000'},{category:'Дом',amountMinor:'8000'}]},
  link_refund:{kind:'link_refund',amountMinor:null},
  undo_chat_change:{kind:'undo_chat_change'},
  undo_chat_counterparty_merge:{kind:'undo_chat_counterparty_merge'},
  revise_rule_merchant:{kind:'revise_rule_merchant',name:'Покупки',merchant:'Магазин'},
  selected_shop_rule:{kind:'selected_shop_rule',category:'Продукты'},
  categorize_purchases:{kind:'categorize_purchases',category:'Продукты',subcategory:null},
  similar_purchase_category:{kind:'similar_purchase_category'},
  register_selected_counterparty:{kind:'register_selected_counterparty',name:'Учебный получатель'},
  reduce_budget_limit:{kind:'reduce_budget_limit',name:'Продукты',amountMinor:'200000',applyFrom:'current'},
  transfer_budget_limit:{kind:'transfer_budget_limit',fromName:'Продукты',toName:'Транспорт',amountMinor:'100000',applyFrom:'next'},
 };
 const i=input('Измени категорию выбранных операций.');
 assert.equal(localChangeSchema.anyOf.length,Object.keys(examples).length);
 for(const change of Object.values(examples)){
  assert.deepEqual(parseNextChange(change),change);
  assert.equal(changeNeedsSelection(change.kind),localChangeCapabilities[change.kind].needsSelection);
  assert.throws(()=>parseNextChange({...change,unexpected:true} as unknown as LocalChange));
  if(changeNeedsSelection(change.kind)){
   assert.throws(()=>compileTask(emptyState(scope),{...env,question:i.question},envelope('propose',change)),['similar_purchase_category','register_selected_counterparty'].includes(change.kind)?/TASK_EVIDENCE_MISSING/:/TASK_CHANGE_SCOPE_REQUIRED/);
  }
  if(change.kind==='reduce_budget_limit'||change.kind==='transfer_budget_limit')
   assert.throws(()=>compileTask(emptyState(scope),{...env,question:i.question},envelope('propose',change)),/TASK_EVIDENCE_MISSING/);
 }
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const c=build(i),proposal=actions(c).find(a=>a.properties.action.enum[0]==='propose');
  assert.ok(proposal);
  const kinds=proposal.properties.parameters.anyOf.flatMap((b:any)=>b.properties.kind.enum);
  assert.equal(kinds.length,new Set(kinds).size);
  for(const change of Object.values(examples)){
   const raw=envelope('propose',change);
   if('localOnly'in localChangeCapabilities[change.kind]){
    assert.throws(()=>assertClosedSchema({relevance:'financial',intent:raw},c.schema));
    continue;
   }
   assert.doesNotThrow(()=>assertClosedSchema({relevance:'financial',intent:raw},c.schema),change.kind);
   assert.equal(parseIntent(raw).action,'propose');
   assert.ok(c.prompt.includes(change.kind+':'));
  }
  const bytes=build===nextUnderstandingCall?weakBytes(c):await strongBytes(c);
  assert.ok(bytes<=(build===nextUnderstandingCall?98304:65536));
  t.diagnostic('REGISTERED_PROPOSAL_WIRE '+bytes);
  assert.deepEqual(build(i,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(c)}),c);
  assert.ok(!JSON.stringify(actions(build(input('Сколько потратил за октябрь?')))).includes('split_purchase'));
  assert.ok(!JSON.stringify(actions(build(input('У меня пять тысяч рублей',pending.state)))).includes('split_purchase'));
 }
});

test('mixed contextual understanding fits both transports without losing purchase or proposal affordances',async t=>{
 const i=input('Оставь прежний тип аналитики, отбирай только покупки по категории «Продукты» в ноябре 2026.');
 i.date='2026-12-09';
 i.context.purchaseAnalytics={analysis:'above_median',periods:[{from:'2026-10-01',through:'2026-10-31'}],scopeFields:['accounts'],fixedSelection:false};
 const reply=envelope('explain',{subject:{kind:'purchase_analysis',mode:'continue',analysis:null,periods:['в ноябре 2026'],target:'auto',conditions:[{field:'categories',op:'set',quote:'«Продукты»'}]}});
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const c=build(i);
  t.diagnostic('CONTEXTUAL_MIXED_ESTIMATE '+understandingEnvelopeBytes(c));
  assert.doesNotThrow(()=>assertClosedSchema({relevance:'financial',intent:reply},c.schema));
  assert.deepEqual(parseIntent(reply),reply);
  const kinds=actions(c).find(a=>a.properties.action.enum[0]==='propose')?.properties.parameters.anyOf.flatMap((b:any)=>b.properties.kind.enum);
  assert.ok(kinds&&Object.entries(localChangeCapabilities).every(([k,c])=>kinds.includes(k)!==('localOnly'in c)));
  assert.deepEqual((c.input as ProviderInput).context,i.context);
  const bytes=build===nextUnderstandingCall?weakBytes(c):await strongBytes(c);
  assert.ok(bytes<=(build===nextUnderstandingCall?98304:65536));
  t.diagnostic('CONTEXTUAL_MIXED_WIRE '+bytes);
  assert.deepEqual(build(i,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(c)}),c);
 }
});


test('both model profiles expose calendar and monthly deposit contracts and pin pending answers to exact missing fields and handle',()=>{
 const q='Если я расторгну банковский депозит досрочно, сколько выплатят при разных ставках?';
 const i=input(q);
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const c=build(i),calculate=actions(c).find(a=>a.properties.action.enum[0]==='calculate');
  assert.ok(calculate,'contract calculation schema');
  const kinds=calculate.properties.parameters.anyOf.flatMap((b:any)=>b.properties.calculator.enum);
  for(const k of ['deposit_contract_daily','deposit_contract_monthly']){
   assert.ok(kinds.includes(k),k);
   const child=envelope('calculate',{calculator:k,edits:[]});
   assert.doesNotThrow(()=>assertClosedSchema(child,calculate),k);
   assert.doesNotThrow(()=>parseIntent(child),k);
  }
  assert.deepEqual(build(i,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(c)}),c);
 }
 const draft=compileTask(emptyState(scope),{...env,requestId:id(2880),question:q},envelope('calculate',{calculator:'deposit_contract_daily',edits:[]})).preparation;
 assert.equal(draft.status,'waiting');if(draft.status!=='waiting')assert.fail('expected pending contract');
 const p=input('Уточняю условия договора.',draft.state);
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const call=build(p),calculate=actions(call).find(a=>a.properties.action.enum[0]==='calculate');
  assert.ok(calculate);
  const branches=calculate.properties.parameters.anyOf;
  assert.deepEqual(branches.flatMap((b:any)=>b.properties.calculator.enum),['deposit_contract_daily']);
  assert.deepEqual(calculate.properties.binding.anyOf[0].properties.clarification.enum,[draft.state.pending!.handle]);
  const edits=branches[0].properties.edits.items.anyOf;
  assert.deepEqual(edits.flatMap((e:any)=>e.properties.field.enum).sort(),[...draft.missing].sort());
  assert.ok(edits.every((e:any)=>e.properties.op.enum[0]==='set'));
  assert.doesNotThrow(()=>assertClosedSchema(envelope('calculate',{calculator:'deposit_contract_daily',edits:[{field:'principalRubles',op:'set',value:'100000',quote:'100000 рублей'}]},{mode:'answer',clarification:draft.state.pending!.handle,option:null}),calculate));
  assert.throws(()=>assertClosedSchema(envelope('calculate',{calculator:'deposit_contract_daily',edits:[{field:'principalRubles',op:'set',value:'100000',quote:'100000 рублей'}]},{mode:'new'}),calculate));
  assert.throws(()=>assertClosedSchema(envelope('calculate',{calculator:'deposit_contract_daily',edits:[{field:'closeRatePercent',op:'set',value:'10',quote:'10%'}]},{mode:'answer',clarification:draft.state.pending!.handle,option:null}),calculate));
  assert.deepEqual(build(p,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(call)}),call);
 }
});


test('registered salary and custom formula are offered to both model profiles and preserve an exact pending handle',()=>{
 for(const [q,kind] of [['Как распределить доход с учётом обязательных расходов и целей?','salary_allocation'],['Посчитай мой коэффициент по формуле A / B.','custom_formula_money']] as const){
  const i=input(q);
  for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
   const call=build(i),calculate=actions(call).find(a=>a.properties.action.enum[0]==='calculate');
   assert.ok(calculate,kind);assert.ok(calculate.properties.parameters.anyOf.flatMap((b:any)=>b.properties.calculator.enum).includes(kind),kind);
   assert.doesNotThrow(()=>assertClosedSchema(envelope('calculate',{calculator:kind,edits:[]}),calculate));
   assert.deepEqual(build(i,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(call)}),call);
  }
  const prepared=compileTask(emptyState(scope),{...env,requestId:id(2885),question:q},envelope('calculate',{calculator:kind,edits:[]})).preparation;
  assert.equal(prepared.status,'waiting');if(prepared.status!=='waiting')assert.fail();
  const p=input('Уточняю условия.',prepared.state);
  for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
   const call=build(p),calculate=actions(call).find(a=>a.properties.action.enum[0]==='calculate');
   assert.ok(calculate);assert.deepEqual(calculate.properties.parameters.anyOf.flatMap((b:any)=>b.properties.calculator.enum),[kind]);
   assert.deepEqual(calculate.properties.binding.anyOf[0].properties.clarification.enum,[prepared.state.pending!.handle]);
  }
 }
});


test('dimensioned and bounded calculators are admitted on both model transports, including mixed requests',async t=>{
 for(const [q,kind] of [['Проверь комиссию с минимальным и максимальным ограничением тарифа','fee_tariff_bounded'],['Хочу рассчитать показатель отношения накоплений к месячным расходам','custom_formula_duration'],['Распредели зарплату по моей очередности приоритетов','priority_allocation'],['Посчитай мой коэффициент по пользовательской формуле','financial_expression']] as const){
  const i=input(q);
  for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
   const c=build(i),a=actions(c).filter(a=>a.properties.action.enum[0]==='calculate');
   assert.ok(a.some(s=>s.properties.parameters.anyOf.some((b:any)=>b.properties.calculator.enum.includes(kind))),kind);
   t.diagnostic('EXTENDED_KIND '+kind+' '+(build===nextUnderstandingCall?'weak':'strong'));
   const bytes=build===nextUnderstandingCall?weakBytes(c):await strongBytes(c);
   assert.ok(bytes<=(build===nextUnderstandingCall?98304:65536),kind+' '+bytes);
   assert.deepEqual(build(i,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(c)}),c);
  }
 }
 const q='Рассчитай комиссию по тарифу с минимумом и максимумом; рассчитай мой показатель по пользовательской формуле; посчитай досрочное закрытие вклада по меняющимся ставкам';
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const i=input(q),c=build(i);
  const reports=actions(c).filter(a=>a.properties.action.enum[0]==='report');
  const kinds=reports.flatMap(a=>{
   const child=a.properties.parameters.properties?.steps?.items?.properties?.intent;
   return (child?.anyOf??[child]).filter((a:any)=>a?.properties?.action?.enum?.[0]==='calculate').flatMap((a:any)=>a.properties.parameters.anyOf.flatMap((b:any)=>b.properties.calculator.enum));
  });
  for(const kind of ['fee_tariff_bounded','financial_expression','deposit_contract_daily','deposit_contract_monthly'])assert.ok(kinds.includes(kind),kind+' missing from composed model contract');
  assert.deepEqual(build(i,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(c)}),c);
  t.diagnostic('EXTENDED_MIXED_ESTIMATE '+understandingEnvelopeBytes(c));
  const bytes=build===nextUnderstandingCall?weakBytes(c):await strongBytes(c);
  t.diagnostic('EXTENDED_MIXED_BYTES '+bytes);
  assert.ok(bytes<=(build===nextUnderstandingCall?98304:65536));
 }
});

import {nextReviewVersion,nextReviewCall} from '../src/analyzer-next-review.ts';
import {independentlyVerified} from '../src/analyzer-next-verification.ts';
import type {AssistantModel} from '../src/assistant-workflow.ts';
test('natural tariff translation is admitted on both transports, independently reviewed and replayed without dispatch',async t=>{
 const q='Рассчитай комиссию. Сумма операции 15 000 рублей; порог 10 000 рублей; ставка 2%. Если сумма не больше порога, комиссия нулевая; иначе процент берётся со всей суммы.';
 const e={...env,requestId:id(2890),question:q,global:{revision:0,filter:{},touched:{}}};
 const variables=[{key:'a',label:'сумма операции',unit:'money',value:'15000'},{key:'b',label:'порог',unit:'money',value:'10000'},{key:'r',label:'ставка',unit:'percent',value:'2'}];
 const candidate=(formula='if(a<=b,a*0,a*r)')=>({relevance:'financial' as const,intent:envelope('calculate',{calculator:'financial_expression',edits:[{field:'formulaName',op:'set',value:'комиссию',quote:q},{field:'formulaExpression',op:'set',value:formula,quote:q},{field:'formulaVariables',op:'set',value:variables,quote:q}]})});
 const i=input(q),state=emptyState(scope),compiled=compileTask(state,e,candidate().intent);
 assert.equal(compiled.preparation.status,'ready');
 assert.equal(independentlyVerified(state,e,compiled),false);
 for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
  const c=build(i);
  assert.doesNotThrow(()=>assertClosedSchema(candidate(),c.schema));
  const bytes=build===nextUnderstandingCall?weakBytes(c):await strongBytes(c);
  t.diagnostic('SEMANTIC_FORMULA_WIRE '+bytes);
  assert.ok(bytes<=(build===nextUnderstandingCall?98304:65536));
  assert.deepEqual(build(i,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(c)}),c);
 }
 const review=nextReviewCall(i,{relevance:'financial',intent:compiled.intent},state,e,undefined,compiled);
 assert.match(review.prompt,/НЕ доказательство смысла формулы/u);
 assert.deepEqual(nextReviewCall(i,{relevance:'financial',intent:compiled.intent},state,e,{phase:'check_changes',state:'sent',fingerprint:nextCallFingerprint(review)},compiled),review);
 const weak='openai/gpt-oss-120b',strong='deepseek-ai/DeepSeek-V4-Pro';
 for(const mode of ['accept','reject','incomplete'] as const){
  const accepted=mode==='accept';
  const sent:{model:string;phase:string}[]=[],session=new PrototypeSession(scope);
  const journal:AssistantJournal={receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},async reserve(){},async settle(){}};
  const model=(name:string):AssistantModel=>({bound:{modelVersion:name,inputTokens:131072,outputTokens:2400},async complete(call,before){
   await before();sent.push({model:name,phase:call.phase});
   const conditions=[{quote:'Рассчитай комиссию',covered:true},{quote:'Сумма операции 15 000 рублей',covered:true},{quote:'порог 10 000 рублей',covered:true},{quote:'ставка 2%',covered:true},{quote:'Если сумма не больше порога, комиссия нулевая',covered:mode!=='reject'},{quote:'иначе процент берётся со всей суммы',covered:true}];
   const value=call.phase==='understand'?candidate(mode==='reject'?'if(a<b,a*0,a*r)':'if(a<=b,a*0,a*r)'):{version:nextReviewVersion,decision:mode==='reject'?'reject':'accept',conditions:mode==='incomplete'?[conditions[4]!]:conditions};
   return {value,usage:{modelVersion:name,inputTokens:100,outputTokens:50}};
  }});
  const run=await executeNextTurn(session,e,()=>model(weak),journal,async()=>{},async()=>assert.fail('no ledger read'),'allow',{strong:()=>model(strong)});
  assert.equal(run.result.status,accepted?'completed':'failed',JSON.stringify(run.result));
  assert.deepEqual(sent,[{model:strong,phase:'understand'},{model:weak,phase:'check_changes'}]);
  if(accepted){
   assert.equal(run.answer.calculation?.kind,'financial_expression');
   if(run.answer.calculation?.kind==='financial_expression')assert.equal(run.answer.calculation.metrics[0]?.value,'30000');
   const replay=await executeNextTurn(new PrototypeSession(scope),e,()=>model(weak),journal,async()=>{},async()=>assert.fail('no ledger read'),'replay_only',{strong:()=>model(strong)});
   assert.equal(replay.result.status,'completed',JSON.stringify(replay.result));
   assert.equal(sent.length,2);
  }else{
   if(run.result.status==='failed')assert.equal(run.result.code,'SEMANTIC_REVIEW_REJECTED');
   assert.equal(session.snapshot().history.length,0);
   assert.equal(run.answer.calculation,undefined);
  }
 }
});

import {formulaAwareReportClauses} from '../../../packages/analyzer/src/next/independent-composition.ts';
test('typed expression declarations form one independent section and a structural graph edit preserves its neighbour',async()=>{
 const formula='Пользовательская формула «Комиссия»: формула a*r; переменные A (сумма, рубли) = 15000 | R (ставка, %) = 2';
 const other='Посчитай 10% от 2000 рублей.';
 const q=formula+'; '+other,e={...env,requestId:id(2891),question:q,global:{revision:0,filter:{},touched:{}}};
 assert.deepEqual(formulaAwareReportClauses(q),[formula,other]);
 const proof=proveLocalComposition(emptyState(scope),e);
 assert.equal(proof?.compiled.preparation.status,'ready');
 const journal=():AssistantJournal=>({receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},async reserve(){assert.fail('model reserve');},async settle(){assert.fail('model settle');}});
 const session=new PrototypeSession(scope);
 const run=async(s:PrototypeSession,question:string,n:number)=>executeNextTurn(s,{...e,question,requestId:id(n)},()=>assert.fail('model selection'),journal(),async()=>{},async()=>assert.fail('ledger read'));
 const first=await run(session,q,2891);
 assert.equal(first.result.status,'completed',JSON.stringify(first.result));
 assert.equal(first.answer.report?.sections.length,2);
 const a=first.answer.report?.sections[0]?.calculation,b=first.answer.report?.sections[1]?.calculation;
 assert.equal(a?.kind,'financial_expression');assert.equal(b?.kind,'percentage');
 assert.equal(b.metrics[1]?.value,'20000');
 if(a?.kind==='financial_expression')assert.equal(a.metrics[0]?.value,'30000');
 const restored=PrototypeSession.fromTrustedCheckpoint(scope,session.snapshot());
 const changed=await run(restored,'В разделе 1 измени формулу на a*r+f; переменные F (надбавка, рубли) = 25',2892);
 assert.equal(changed.result.status,'completed',JSON.stringify(changed.result));
 const revised=changed.answer.report?.sections[0]?.calculation;
 assert.equal(revised?.kind,'financial_expression');
 if(revised?.kind==='financial_expression')assert.equal(revised.metrics[0]?.value,'32500');
 assert.deepEqual(changed.answer.report?.sections[1]?.calculation,b);
 assert.equal(changed.result.understandingCalls,0);
 const correction=await run(restored,'В разделе 1 теперь надбавка 50 рублей',2893);
 assert.equal(correction.result.status,'completed',JSON.stringify(correction.result));
 const revisedAgain=correction.answer.report?.sections[0]?.calculation;
 if(revisedAgain?.kind==='financial_expression')assert.equal(revisedAgain.metrics[0]?.value,'35000');
 assert.deepEqual(correction.answer.report?.sections[1]?.calculation,b);
});
