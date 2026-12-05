import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateWidget,parseWidget} from '../../../packages/finance-core/src/overview.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {compileTask,emptyState,taskProjection} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Environment,ReportRead} from '../../../packages/analyzer/src/next/tasks.ts';
import {PrototypeSession,workflowPrototypeVersion} from '../../../packages/analyzer/src/next/workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {account,catalog,id,rows,scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {executeNextTurn} from '../src/analyzer-next-turn.ts';
import {nextReviewInput,nextReviewVersion} from '../src/analyzer-next-review.ts';
import {nextUnderstandingCall} from '../src/analyzer-next-understanding.ts';
import {localCalculatorClarification} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {restoreNextSession,sealNextSession} from '../src/analyzer-next-checkpoint.ts';
import type {AssistantJournal,AssistantModel} from '../src/assistant-workflow.ts';

const question='Расходы с 1 сентября по 31 октября 2025 года. На основе среднемесячных расходов рассчитай финансовую подушку на 6 месяцев. Посчитай процент от полученной суммы резерва.';
const env:Environment={scope,requestId:id(2400),question,date:'2026-12-05',timezone:'Europe/Moscow',global:{revision:0,filter:{accountIds:[account]},touched:{}},catalog,dataRevision:'1',accessRevision:'1'};
const presentation={format:'auto',detail:'normal'};
const envelope=(action:string,parameters:unknown,binding:unknown={mode:'new'})=>({version:intentVersion,action,binding,parameters,presentation});
const edit=(field:string,value:unknown,quote:string)=>({field,op:'set',value,quote});
const read=envelope('read',{metric:'expenses',grouping:'none',comparison:'none',conditions:[{field:'period',op:'set',expression:'с 1 сентября по 31 октября 2025 года'}],options:{}});
const reserve=envelope('calculate',{calculator:'reserve',edits:[edit('reserveMonths',6,'6 месяцев')]});
const share=envelope('calculate',{calculator:'percentage',edits:[]});
const candidate=envelope('report',{steps:[
 {key:'ledger',after:[],bindings:[],intent:read},
 {key:'reserve',after:['ledger'],bindings:[{field:'monthlyExpensesRubles',step:'ledger',fact:'monthly_average'}],intent:reserve},
 {key:'share',after:['reserve'],bindings:[{field:'baseRubles',step:'reserve',fact:'target'}],intent:share},
]});
const response=(n:number,question:string)=>({...env,requestId:id(2400+n),question});
function waiting(){
 const compiled=compileTask(emptyState(scope),env,candidate);
 if(compiled.preparation.status!=='waiting')assert.fail('expected composed clarification');
 return compiled.preparation;
}
function value(field:string,value:unknown,quote:string,handle:string,calculator='reserve'){
 return envelope('calculate',{calculator,edits:[edit(field,value,quote)]},{mode:'answer',clarification:handle,option:null});
}
function readResult({query}:ReportRead){
 return calculateWidget(parseWidget({id:id(2410),name:'Учебный отчёт',metrics:[query.metric],grouping:query.grouping,filter:query.filter,
 comparison:{kind:'none'},chart:'table'}),rows,catalog,{},new Date(env.date+'T12:00:00Z'),'Europe/Moscow',true);
}

test('complete graph is saved before asking only the first unbound missing field',()=>{
 const p=waiting();assert.deepEqual(p.missing,['availableRubles']);
 assert.deepEqual(p.composition,{step:2,count:3,calculator:'reserve'});
 const draft=p.state.pending?.draft;
 if(draft?.kind!=='composed_report')assert.fail('draft');
 assert.equal(draft.sections.length,3);assert.equal(draft.sections[0]?.kind,'read');
 assert.equal(p.state.history.length,0);assert.equal(p.state.running,null);
 const input:ProviderInput={version:workflowPrototypeVersion,question,date:env.date,context:taskProjection(emptyState(scope))};
 const reviewed=nextReviewInput(input,{relevance:'financial',intent:compileTask(emptyState(scope),env,candidate).intent},emptyState(scope),env);
 assert.match(JSON.stringify(reviewed),/"kind":"composed_report"/u);assert.ok(!JSON.stringify(reviewed).includes(account));
 assert.ok(!JSON.stringify(reviewed).includes(scope.chatId));
 const projected=taskProjection(p.state).pending!;
 assert.deepEqual(projected.missing,['availableRubles']);assert.equal(projected.composition?.step,2);
 const follow:ProviderInput={version:workflowPrototypeVersion,question:'50 рублей',date:env.date,context:taskProjection(p.state)};
 const wire=nextUnderstandingCall(follow);
 assert.match(wire.prompt,/context\.pending\.composition/u);
 assert.ok(!JSON.stringify(wire.input).includes(account));
});

test('wrong handle, wrong calculator, conflicting field, stale revision, filters, date, generation or timezone preserve pending',()=>{
 const p=waiting(),state=p.state,handle=state.pending!.handle,e=response(1,'50 рублей'),valid=value('availableRubles','50','50 рублей',handle);
 const denied=[
  compileTask(state,e,value('availableRubles','50','50 рублей','q999')).preparation,
  compileTask(state,e,value('baseRubles','50','50 рублей',handle,'percentage')).preparation,
  compileTask(state,e,value('monthlyExpensesRubles','50','50 рублей',handle)).preparation,
  compileTask(state,{...e,dataRevision:'2'},valid).preparation,
  compileTask(state,{...e,accessRevision:'2'},valid).preparation,
  compileTask(state,{...e,date:'2026-12-06'},valid).preparation,
  compileTask(state,{...e,timezone:'Etc/UTC'},valid).preparation,
  compileTask(state,{...e,global:{...e.global,revision:1}},valid).preparation,
  compileTask(state,e,read).preparation,
 ];
 for(const item of denied){assert.equal(item.status,'unsupported');assert.deepEqual(item.state,state);}
 const invalidGeneration=structuredClone(state);invalidGeneration.scope.generation=id(99);invalidGeneration.book.scope.generation=id(99);
 const stale=compileTask(invalidGeneration,{...e,scope:invalidGeneration.scope},valid).preparation;
 assert.equal(stale.status,'unsupported');
 assert.deepEqual(stale.state,invalidGeneration);
 assert.equal(localCalculatorClarification('50',state),null);
 assert.equal(localCalculatorClarification('50%',state),null);
 const prepared=compileTask(state,e,valid).preparation;
 if(prepared.status!=='waiting')assert.fail('next clarification');
 assert.deepEqual(prepared.missing,['percent']);assert.equal(prepared.composition?.step,3);
 assert.notEqual(prepared.state.pending?.handle,handle);
 const newTask=compileTask(state,response(2,'Новый расчёт: 10% от 100 рублей'),envelope('calculate',{calculator:'percentage',edits:[edit('percent','10','10%'),edit('baseRubles','100','100 рублей')]})).preparation;
 assert.equal(newTask.status,'ready');assert.equal(newTask.state.pending,null);
});

test('multiple clarifications survive checkpoint and complete the original chain without extra model calls',async()=>{
 let session=new PrototypeSession(scope),sends=0,batches=0;
 const journal=():AssistantJournal=>({receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},async reserve(){},async settle(){}});
 const model:AssistantModel={bound:{modelVersion:'synthetic',inputTokens:131072,outputTokens:2400},async complete(call,before){
  await before();sends++;
  return {value:call.phase==='understand'?{relevance:'financial',intent:candidate}:{version:nextReviewVersion,decision:'accept',conditions:[{quote:question,covered:true}]},usage:{modelVersion:'synthetic',inputTokens:100,outputTokens:50}};
 }};
 const run=(e:Environment,j=journal())=>executeNextTurn(session,e,()=>model,j,async()=>{},async()=>assert.fail('separate read'),'allow',{
  readReport:async queries=>{batches++;return queries.map(q=>({answer:{registryVersion,mode:'deterministic',text:'Учебный отчёт',query:q.query,result:readResult(q)},dependencyIds:rows.map(r=>r.id)}));}
 });
 const first=await run(env);assert.equal(first.result.status,'waiting');assert.equal(sends,2);assert.equal(batches,0);
 assert.match(first.answer.text,/раздела 2 из 3/u);
 const key=new Uint8Array(32).fill(7);
 session=restoreNextSession(scope,sealNextSession(session,key),key);
 const before=session.snapshot();
 const help=await run(response(1,'Что ты умеешь?'));assert.equal(help.result.status,'explanation');assert.deepEqual(session.snapshot(),before);
 const second=await run(response(2,'50 рублей'));assert.equal(second.result.status,'waiting',JSON.stringify(second.result));assert.equal(sends,2);assert.equal(batches,0);assert.match(second.answer.text,/раздела 3 из 3/u);
 session=restoreNextSession(scope,sealNextSession(session,key),key);
 const final=await run(response(3,'Без ИИ. 25%'));assert.equal(final.result.status,'completed',JSON.stringify(final.result));assert.equal(sends,2);assert.equal(batches,1);
 assert.equal(final.result.understandingCalls,0);assert.equal(session.snapshot().pending,null);
 const report=final.answer.report!;assert.equal(report.sections.length,3);
 const a=report.sections[1]!.calculation,b=report.sections[2]!.calculation;
 if(a?.kind!=='reserve'||a.input.kind!=='reserve'||b?.kind!=='percentage'||b.input.kind!=='percentage')assert.fail('results');
 assert.equal(a.input.availableRubles,'50');assert.equal(a.input.monthlyExpensesRubles,'144.00');assert.equal(a.metrics[0]!.value,'86400');
 assert.equal(b.metrics[1]!.value,'21600');assert.deepEqual(final.dependencyIds,rows.map(r=>r.id));
});

test('rejecting the proposed clarification never commits the saved graph',async()=>{
 const session=new PrototypeSession(scope);
 const result=await session.run(env,{async understand(){return {relevance:'financial',intent:candidate};}},{current:()=>env,async authorize(){},
  async review(){return false;},tools:{async guard(){assert.fail('unreviewed execution');},async read(){assert.fail('unreviewed read');}}});
 assert.equal(result.status,'failed');assert.deepEqual(session.snapshot(),emptyState(scope));
});

test('a clarification cannot apply a standalone implicit edit to previously saved conditions',()=>{
 const text='Расходы за октябрь 2025. Рассчитай вклад под 12% годовых на 2 месяца с капитализацией и пополнениями 500 рублей.';
 const initial={...env,question:text};
 const deposit=envelope('calculate',{calculator:'deposit',edits:[
  edit('annualRatePercent','12','12% годовых'),edit('months',2,'2 месяца'),
  edit('capitalization',true,'с капитализацией'),edit('monthlyAdditionRubles','500','500 рублей')]});
 const raw=envelope('report',{steps:[
  {key:'ledger',after:[],bindings:[],intent:envelope('read',{metric:'expenses',grouping:'none',comparison:'none',conditions:[{field:'period',op:'set',expression:'октябрь 2025'}],options:{}})},
  {key:'deposit',after:[],bindings:[],intent:deposit},
 ]});
 const p=compileTask(emptyState(scope),initial,raw).preparation;
 if(p.status!=='waiting')assert.fail('expected pending deposit');
 assert.deepEqual(p.missing,['principalRubles']);
 // The wrong reply must not silently clear the saved monthly contribution
 // through the general calculatorDraft source-normalisation helper.
 const q=response(5,'без пополнений');
 const wrong=value('principalRubles','50','без пополнений',p.state.pending!.handle,'deposit');
 const rejected=compileTask(p.state,q,wrong).preparation;
 assert.equal(rejected.status,'unsupported');assert.deepEqual(rejected.state,p.state);
 const valid=value('principalRubles','5000','5000 рублей',p.state.pending!.handle,'deposit');
 const completed=compileTask(p.state,response(6,'5000 рублей'),valid).preparation;
 if(completed.status!=='ready'||completed.task.kind!=='composed_report')assert.fail('composed task');
 const section=completed.task.sections[1];
 if(section?.kind!=='calculation'||section.input.kind!=='deposit')assert.fail('deposit');
 assert.equal(section.input.principalRubles,'5000');assert.equal(section.input.monthlyAdditionRubles,'500');
});
