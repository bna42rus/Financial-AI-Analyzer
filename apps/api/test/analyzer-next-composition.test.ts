import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateWidget,parseWidget} from '../../../packages/finance-core/src/overview.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {compileTask,emptyState,taskProjection} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Environment,ReportRead} from '../../../packages/analyzer/src/next/tasks.ts';
import {PrototypeSession,workflowPrototypeVersion} from '../../../packages/analyzer/src/next/workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {independentReportClauses} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {account,catalog,id,rows,scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {executeNextTurn} from '../src/analyzer-next-turn.ts';
import {proveLocalComposition} from '../src/analyzer-next-verification.ts';
import {nextUnderstandingCall,expandedUnderstandingCall,extendSemanticGraph} from '../src/analyzer-next-understanding.ts';
import {nextCallFingerprint} from '../src/analyzer-next-model-call.ts';
import {nextReviewInput} from '../src/analyzer-next-review.ts';
import {assistantWireBody} from '../src/assistant-transport.ts';
import type {AssistantJournal,AssistantModel} from '../src/assistant-workflow.ts';
import {sealNextSession,restoreNextSession} from '../src/analyzer-next-checkpoint.ts';

const question='Расходы за октябрь 2025. Посчитай 12,5% от 2800 рублей.';
const env:Environment={scope,requestId:id(950),question,date:'2026-12-05',global:{revision:0,filter:{accountIds:[account]},touched:{}},catalog,dataRevision:'r1',accessRevision:'a1'};
const presentation={format:'auto',detail:'normal'};
const envelope=(action:string,parameters:unknown)=>({version:intentVersion,action,binding:{mode:'new'},parameters,presentation});
const read=envelope('read',{metric:'expenses',grouping:'none',comparison:'none',conditions:[{field:'period',op:'set',expression:'октябрь 2025'}],options:{}});
const calculate=envelope('calculate',{calculator:'percentage',edits:[
 {field:'percent',op:'set',value:'12.5',quote:'12,5%'},
 {field:'baseRubles',op:'set',value:'2800',quote:'2800 рублей'},
]});
const report=(intents:unknown[])=>envelope('report',{steps:intents.map((intent,index)=>({key:'s'+(index+1),after:[],bindings:[],intent}))});
const candidate=report([read,calculate]);
const readResult=({query}:ReportRead)=>calculateWidget(parseWidget({id:id(951),name:'Учебный отчёт',metrics:[query.metric],grouping:query.grouping,filter:query.filter,
 comparison:query.comparison==='custom'?{kind:'custom',...query.options?.comparisonPeriod}:{kind:query.comparison},chart:'table',topN:50}),rows,catalog,{},new Date(env.date+'T12:00:00Z'),'Europe/Moscow',true);

test('independent source sections preserve original text, decimal numbers and quoted separators',()=>{
 assert.deepEqual(independentReportClauses(question),['Расходы за октябрь 2025.','Посчитай 12,5% от 2800 рублей.']);
 assert.deepEqual(independentReportClauses('Расходы в «Магазин; Север». Посчитай 12.5% от 2800 рублей.'),['Расходы в «Магазин; Север».','Посчитай 12.5% от 2800 рублей.']);
 for(const text of ['Вклад под 12.5%','Расходы в «Магазин; Север. Посчитай 12%','Расходы;','а;б;в;г;д;е'])assert.equal(independentReportClauses(text),null);
});

test('one reviewed composition compiles complete source-scoped read and calculator plans',()=>{
 const state=emptyState(scope),compiled=compileTask(state,env,candidate);
 assert.equal(compiled.preparation.status,'ready');
 if(compiled.preparation.status!=='ready'||compiled.preparation.task.kind!=='composed_report')assert.fail('expected composed report');
 const sections=compiled.preparation.task.sections;
 assert.deepEqual(sections.map(s=>s.kind),['read','calculation']);
 if(sections[0]?.kind!=='read'||sections[1]?.kind!=='calculation')assert.fail('expected typed sections');
 assert.equal(sections[0].query.filter.from,'2025-10-01');
 assert.equal(sections[0].query.filter.through,'2025-10-31');
 assert.equal(sections[1].input.kind,'percentage');
 assert.deepEqual(state,emptyState(scope));
 const input:ProviderInput={version:workflowPrototypeVersion,question,date:env.date,context:taskProjection(state)};
 const safe=nextReviewInput(input,{relevance:'financial',intent:compiled.intent},state,env);
 assert.match(JSON.stringify(safe),/"kind":"composed_report"/u);
 assert.ok(!JSON.stringify(safe).includes(account));
});

test('no execution for foreign clause evidence, missing inputs, dependent steps or unsupported actions',()=>{
 const state=emptyState(scope);
 const wrong=structuredClone(candidate) as any;
 wrong.parameters.steps[1].intent.parameters.edits[1].quote='октябрь 2025';
 assert.throws(()=>compileTask(state,env,wrong),/TASK_EVIDENCE_MISSING|TASK_[A-Z_]+|INTENT_PROTOTYPE_INVALID/u);
 const missing=structuredClone(candidate) as any;
 missing.parameters.steps[1].intent.parameters.edits.pop();
 const incomplete=compileTask(state,{...env,question:'Расходы за октябрь 2025. Посчитай 12,5% от суммы.'},missing).preparation;
 assert.equal(incomplete.status,'waiting');
 if(incomplete.status==='waiting')assert.equal(incomplete.code,'TASK_COMPOSITION_INPUT_REQUIRED');
 const dependent=structuredClone(candidate) as any;dependent.parameters.steps[1].after=['s1'];
 assert.equal(compileTask(state,env,dependent).preparation.status,'unsupported');
 const unsupported=report([read,envelope('interface',{command:'compact'})]);
 assert.equal(compileTask(state,env,unsupported).preparation.status,'unsupported');
 assert.deepEqual(state,emptyState(scope));
});

test('complete local independent clauses execute together without any paid call and preserve checkpoint',async()=>{
 const state=emptyState(scope);assert.ok(proveLocalComposition(state,env));
 const session=new PrototypeSession(scope),journal:AssistantJournal={receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},async reserve(){assert.fail('paid reserve');},async settle(){assert.fail('paid settle');}};
 let batches=0,guards=0;
 const model:AssistantModel={bound:{modelVersion:'synthetic',inputTokens:1000,outputTokens:1000},async complete(){assert.fail('model dispatch');}};
 const reply=await executeNextTurn(session,env,()=>model,journal,async()=>{guards++;},async()=>assert.fail('not a separate ledger read'),'allow',{
  readReport:async queries=>{batches++;return queries.map(q=>({answer:{registryVersion,mode:'deterministic',text:'Учебный отчёт',query:q.query,presentation:q.presentation,result:readResult(q)},dependencyIds:[rows[2]!.id,rows[3]!.id]}));},
 });
 assert.equal(reply.result.status,'completed');
 assert.equal(reply.result.understandingCalls,0);assert.equal(journal.receipt.calls.length,0);assert.equal(batches,1);assert.ok(guards>=2);
 assert.equal(reply.answer.mode,'deterministic');
 const sections=reply.answer.report?.sections;assert.equal(sections?.length,2);
 assert.equal(sections?.[0]?.answer?.result?.totals.expenses,'16800');
 const result=sections?.[1]?.calculation;
 assert.equal(result?.kind,'percentage');
 if(result?.kind!=='percentage')assert.fail('percentage');
 assert.ok(result.metrics.some(metric=>metric.unit==='money'&&metric.value==='35000'));
 assert.deepEqual(reply.dependencyIds,[rows[2]!.id,rows[3]!.id]);
 const key=new Uint8Array(32).fill(7),restored=restoreNextSession(scope,sealNextSession(session,key),key);
 assert.deepEqual(restored.snapshot(),session.snapshot());
 assert.equal(restored.snapshot().history.at(-1)?.kind,'composed_report');
});

test('unproven composition is rejected by the ordinary semantic gate before reading',async()=>{
 const session=new PrototypeSession(scope);let reviews=0;
 const result=await session.run(env,{async understand(){return {relevance:'financial',intent:candidate};}},{current:()=>env,async authorize(){},
  async review(){reviews++;return false;},tools:{async guard(){assert.fail('unreviewed execution');},async read(){assert.fail('unreviewed read');},async readReport(){assert.fail('unreviewed report');}}});
 assert.equal(result.status,'failed');if(result.status==='failed')assert.equal(result.code,'SEMANTIC_REVIEW_REJECTED');
 assert.equal(reviews,1);assert.equal(session.snapshot().history.length,0);
});

test('expanded wire exposes independent calculate steps and retains exact earlier fingerprint',()=>{
 const input:ProviderInput={version:workflowPrototypeVersion,question,date:env.date,context:taskProjection(emptyState(scope))};
 const call=nextUnderstandingCall(input);
 assert.match(call.prompt,/read и calculate/u);
 const schema=call.schema as any;
 const step=schema.anyOf[0].properties.intent.anyOf.find((action:any)=>action.properties.action.enum[0]==='report').properties.parameters.properties.steps.items.properties.intent;
 assert.deepEqual(step.anyOf.map((action:any)=>action.properties.action.enum[0]),['read','calculate','unavailable','explain']);
 assert.equal(step.anyOf[3].properties.parameters.properties.subject.properties.analysis.properties.mode.enum[0],'cohort_refund_share');
 const body=assistantWireBody(call,{modelVersion:'openai/gpt-oss-120b',outputTokens:2400},'cashneuro-intent-prototype/1');
 assert.ok(Buffer.byteLength(body)<=65536);
 assert.deepEqual(nextUnderstandingCall(input,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(call)}),call);
 const prior=expandedUnderstandingCall(input);
 assert.deepEqual(nextUnderstandingCall(input,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(prior)}),prior);
});

test('parameter sentences and contextual comparisons do not open independent composition',()=>{
 for(const question of [
  'Рассчитай вклад 85000 рублей под 9% годовых на 3 месяца без пополнений. Сравни с другим вкладом под 8%.',
  'Рассчитай вклад 85000 рублей под 9% годовых на 3 месяца без пополнений. Пополнять можно не всегда.',
  'Расходы за октябрь 2025. Условия должны совпадать с прошлым отчётом.',
 ]){
  const input:ProviderInput={version:workflowPrototypeVersion,question,date:env.date,context:taskProjection(emptyState(scope))};
  const base=expandedUnderstandingCall(input);
  assert.deepEqual(nextUnderstandingCall(input).schema,extendSemanticGraph(registeredProposalContract(registeredCalculatorContract(base,input),input),input).schema,question);
  assert.deepEqual(nextUnderstandingCall(input,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(base)}),base,question);
 }
});

import {registeredCalculatorContract,registeredProposalContract} from '../src/analyzer-next-capability-contract.ts';
