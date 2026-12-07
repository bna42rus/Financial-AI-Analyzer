import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateWidget,parseWidget} from '../../../packages/finance-core/src/overview.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {compileTask,emptyState,taskProjection,executeTask,finishTask} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Environment,ReportRead} from '../../../packages/analyzer/src/next/tasks.ts';
import {PrototypeSession,workflowPrototypeVersion} from '../../../packages/analyzer/src/next/workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {account,catalog,id,rows,scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {executeNextTurn} from '../src/analyzer-next-turn.ts';
import {nextReviewInput,nextReviewVersion} from '../src/analyzer-next-review.ts';
import {nextUnderstandingCall} from '../src/analyzer-next-understanding.ts';
import {strongPilotUnderstanding} from '../src/analyzer-next-strong-pilot.ts';
import {proveLocalComposition} from '../src/analyzer-next-verification.ts';
import {presentNextResult} from '../src/analyzer-next-presenter.ts';
import {localCalculatorClarification} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {localComposedLoanClarification} from '../../../packages/analyzer/src/next/local-loan.ts';
import {localComposedReadClarification} from '../../../packages/analyzer/src/next/local-report.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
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
function readResult({query,monthlyEvidence}:ReportRead){
 return calculateWidget(parseWidget({id:id(2410),name:'Учебный отчёт',metrics:[query.metric],grouping:query.grouping,filter:query.filter,
 comparison:{kind:'none'},chart:'table'}),rows,catalog,{},new Date(env.date+'T12:00:00Z'),'Europe/Moscow',true,monthlyEvidence===true);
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

test('independent composed loan preserves all conditions and the other report through a checkpoint and local clarification',async()=>{
 const q='Расходы за октябрь 2025. Рассчитай аннуитетный кредит 12000 рублей на 12 месяцев, ставку пока не знаю.';
 const e=response(10,q);
 const raw=envelope('report',{steps:[
  {key:'ledger',after:[],bindings:[],intent:envelope('read',{metric:'expenses',grouping:'none',comparison:'none',conditions:[{field:'period',op:'set',expression:'октябрь 2025'}],options:{}})},
  {key:'loan',after:[],bindings:[],intent:envelope('calculate',{calculator:'loan',edits:[
   edit('principalRubles','12000','12000 рублей'),edit('months',12,'12 месяцев'),edit('payment','annuity','аннуитетный')]})},
 ]});
 let session=new PrototypeSession(scope),sends=0,batches=0;
 const journal=():AssistantJournal=>({receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},async reserve(){},async settle(){}});
 const model:AssistantModel={bound:{modelVersion:'synthetic',inputTokens:131072,outputTokens:2400},async complete(call,before){
  await before();sends++;
  return {value:call.phase==='understand'?{relevance:'financial',intent:raw}:{version:nextReviewVersion,decision:'accept',conditions:[{quote:q,covered:true}]},usage:{modelVersion:'synthetic',inputTokens:100,outputTokens:50}};
 }};
 const run=(e:Environment)=>executeNextTurn(session,e,()=>model,journal(),async()=>{},async()=>assert.fail('separate read'),'allow',{
  readReport:async queries=>{batches++;return queries.map(q=>({answer:{registryVersion,mode:'deterministic',text:'Учебный отчёт',query:q.query,result:readResult(q)},dependencyIds:rows.map(r=>r.id)}));}
 });
 const first=await run(e);assert.equal(first.result.status,'waiting',JSON.stringify(first.result));assert.equal(sends,2);assert.equal(batches,0);
 const key=new Uint8Array(32).fill(11);
 session=restoreNextSession(scope,sealNextSession(session,key),key);
 const state=session.snapshot(),pending=taskProjection(state).pending!;
 assert.deepEqual(pending.missing,['annualRatePercent']);
 assert.deepEqual(pending.composition,{step:2,count:2,calculator:'loan'});
 assert.equal(localComposedLoanClarification('0',state),null);
 assert.equal(localComposedLoanClarification('12 месяцев',state),null);
 assert.equal(localComposedLoanClarification('0% и поменяй срок',state),null);
 const wire=nextUnderstandingCall({version:workflowPrototypeVersion,question:'Ставка составляет ноль процентов',date:e.date,context:taskProjection(state)});
 assert.match(wire.prompt,/context\.pending\.composition/u);
 const invalid=value('months',24,'24 месяца',pending.handle,'loan');
 const rejected=compileTask(state,response(11,'24 месяца'),invalid).preparation;
 assert.equal(rejected.status,'unsupported');assert.deepEqual(rejected.state,state);
 const answer=value('annualRatePercent','0','0%',pending.handle,'loan');
 assert.equal(compileTask(state,{...response(12,'0%'),dataRevision:'2'},answer).preparation.status,'unsupported');
 const completed=await run(response(13,'Без ИИ. Ставка составляет ноль процентов'));
 assert.equal(completed.result.status,'completed',JSON.stringify(completed.result));assert.equal(sends,2);assert.equal(batches,1);
 assert.equal(completed.result.understandingCalls,0);assert.equal(session.snapshot().pending,null);
 const report=completed.answer.report!;assert.equal(report.sections.length,2);
 const result=report.sections[1]!.calculation;
 if(result?.kind!=='loan')assert.fail('loan');
 assert.equal(result.input.principalRubles,'12000');assert.equal(result.input.months,12);assert.equal(result.input.payment,'annuity');
 assert.equal(result.regularPaymentMinor,'100000');assert.equal(result.interestMinor,'0');assert.equal(result.totalPaidMinor,'1200000');
});

test('missing loan fields may be answered in successive turns and both payment variants count towards the section limit',()=>{
 const text='Расходы за октябрь 2025. Рассчитай кредит.';
 const e=response(20,text);
 const ledger={key:'ledger',after:[],bindings:[],intent:envelope('read',{metric:'expenses',grouping:'none',comparison:'none',conditions:[{field:'period',op:'set',expression:'октябрь 2025'}],options:{}})};
 const child={key:'loan',after:[],bindings:[],intent:envelope('calculate',{calculator:'loan',edits:[]})};
 const raw=envelope('report',{steps:[ledger,child]});
 const first=compileTask(emptyState(scope),e,raw).preparation;
 if(first.status!=='waiting')assert.fail('waiting');
 assert.deepEqual(first.missing,['principalRubles','annualRatePercent','months']);
 const second=compileTask(first.state,response(21,'1000 рублей'),value('principalRubles','1000','1000 рублей',first.state.pending!.handle,'loan')).preparation;
 if(second.status!=='waiting')assert.fail('waiting');
 assert.deepEqual(second.missing,['annualRatePercent','months']);
 const third=compileTask(second.state,response(22,'0%'),value('annualRatePercent','0','0%',second.state.pending!.handle,'loan')).preparation;
 if(third.status!=='waiting')assert.fail('waiting');
 assert.deepEqual(third.missing,['months']);
 const local=localComposedLoanClarification('10 месяцев',third.state);
 assert.ok(local);
 const final=compileTask(third.state,response(23,'10 месяцев'),local).preparation;
 if(final.status!=='ready'||final.task.kind!=='composed_report')assert.fail('ready');
 const section=final.task.sections[1];
 if(section?.kind!=='loan')assert.fail('loan');
 assert.deepEqual(section.inputs.map(x=>x.payment),['annuity','differentiated']);
 const fifth=envelope('report',{steps:[ledger,...[1,2,3,4].map(n=>({...child,key:'loan'+n}))]});
 const over=compileTask(emptyState(scope),response(24,'Расходы за октябрь 2025. Рассчитай кредит. Рассчитай кредит. Рассчитай кредит. Рассчитай кредит.'),fifth).preparation;
 assert.equal(over.status,'unsupported');
});

test('fully covered independent loan clause is local both before and after clarification',async()=>{
 const e=response(30,'Расходы за октябрь 2025. 12000 рублей на 12 месяцев — посчитай кредит, ставку пока не знаю.');
 const session=new PrototypeSession(scope);
 const journal=():AssistantJournal=>({receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},async reserve(){assert.fail('local reservation');},async settle(){assert.fail('local settlement');}});
 let reads=0;
 const run=(e:Environment)=>executeNextTurn(session,e,()=>assert.fail('model'),journal(),async()=>{},async()=>assert.fail('separate read'),'allow',{
  readReport:async queries=>{reads++;return queries.map(q=>({answer:{registryVersion,mode:'deterministic',text:'Учебный отчёт',query:q.query,result:readResult(q)},dependencyIds:rows.map(r=>r.id)}));}
 });
 const p=await run(e);
 assert.equal(p.result.status,'waiting',JSON.stringify(p.result));assert.equal(p.result.understandingCalls,0);assert.equal(reads,0);
 const completed=await run(response(31,'0%'));
 assert.equal(completed.result.status,'completed',JSON.stringify(completed.result));assert.equal(completed.result.understandingCalls,0);assert.equal(reads,1);
 const sections=completed.answer.report!.sections;
 assert.equal(sections.length,3);assert.equal(sections[1]!.calculation?.kind,'loan');assert.equal(sections[2]!.calculation?.kind,'loan');
 for(const section of sections.slice(1)){
  if(section.calculation?.kind!=='loan')assert.fail('loan');
  assert.equal(section.calculation.totalPaidMinor,'1200000');assert.equal(section.calculation.interestMinor,'0');
 }
});

test('dependent composition preserves a loan with unknown rate and calculates the referenced payment only after clarification',async()=>{
 const q='Рассчитай аннуитетный кредит 12000 рублей на 12 месяцев, ставку пока не знаю. Посчитай 25% от полученной суммы платежа.';
 const e=response(40,q);
 const raw=envelope('report',{steps:[
  {key:'loan',after:[],bindings:[],intent:envelope('calculate',{calculator:'loan',edits:[
   edit('principalRubles','12000','12000 рублей'),edit('months',12,'12 месяцев'),edit('payment','annuity','аннуитетный')]})},
  {key:'share',after:['loan'],bindings:[{field:'baseRubles',step:'loan',fact:'payment'}],intent:envelope('calculate',{calculator:'percentage',edits:[edit('percent','25','25%')]})}
 ]});
 const compiled=compileTask(emptyState(scope),e,raw).preparation;
 if(compiled.status!=='waiting')assert.fail('expected reviewed draft');
 assert.deepEqual(compiled.missing,['annualRatePercent']);
 assert.deepEqual(compiled.composition,{step:1,count:2,calculator:'loan'});
 // Without an explicit variant, the same source could refer to two different payments.
 const ambiguous=structuredClone(raw) as any;ambiguous.parameters.steps[0].intent.parameters.edits.pop();
 assert.equal(compileTask(emptyState(scope),e,ambiguous).preparation.status,'unsupported');
 const wrong=structuredClone(raw) as any;wrong.parameters.steps[1].bindings[0].field='availableRubles';
 assert.equal(compileTask(emptyState(scope),e,wrong).preparation.status,'unsupported');
 let session=new PrototypeSession(scope),sends=0;
 const journal=():AssistantJournal=>({receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},async reserve(){},async settle(){}});
 const model:AssistantModel={bound:{modelVersion:'synthetic',inputTokens:131072,outputTokens:2400},async complete(call,before){
  await before();sends++;
  return {value:call.phase==='understand'?{relevance:'financial',intent:raw}:{version:nextReviewVersion,decision:'accept',conditions:[{quote:q,covered:true}]},usage:{modelVersion:'synthetic',inputTokens:100,outputTokens:50}};
 }};
 const run=(e:Environment)=>executeNextTurn(session,e,()=>model,journal(),async()=>{},async()=>assert.fail('no ledger read'),'allow');
 const first=await run(e);assert.equal(first.result.status,'waiting',JSON.stringify(first.result));assert.equal(sends,2);
 const key=new Uint8Array(32).fill(13);session=restoreNextSession(scope,sealNextSession(session,key),key);
 const completed=await run(response(41,'Без ИИ. 0%'));
 assert.equal(completed.result.status,'completed',JSON.stringify(completed.result));assert.equal(sends,2);
 const report=completed.answer.report!;assert.equal(report.sections.length,2);
 const loan=report.sections[0]!.calculation,share=report.sections[1]!.calculation;
 if(loan?.kind!=='loan'||share?.kind!=='percentage'||share.input.kind!=='percentage')assert.fail('results');
 assert.equal(loan.regularPaymentMinor,'100000');assert.equal(share.input.baseRubles,'1000.00');assert.equal(share.metrics[1]!.value,'25000');
 assert.ok(report.facts.some(f=>f.ref==='s1.payment'&&f.value==='100000'));
 assert.equal(session.snapshot().pending,null);
});

test('metric-only composed clarification preserves the read scope and other calculation across a checkpoint',async()=>{
 const q='Покажи итог за октябрь 2025 по категориям, пока не решил какой показатель. Посчитай 25% от 1000 рублей.';
 const e=response(50,q);
 const raw=envelope('report',{steps:[
  {key:'ledger',after:[],bindings:[],intent:envelope('read',{metric:null,grouping:'category',comparison:'none',conditions:[{field:'period',op:'set',expression:'октябрь 2025'}],options:{}})},
  {key:'share',after:[],bindings:[],intent:envelope('calculate',{calculator:'percentage',edits:[edit('baseRubles','1000','1000 рублей'),edit('percent','25','25%')]})}
 ]});
 const compiled=compileTask(emptyState(scope),e,raw).preparation;
 if(compiled.status!=='waiting')assert.fail('expected pending read');
 assert.deepEqual(compiled.missing,['metric']);
 assert.deepEqual(compiled.composition,{step:1,count:2,action:'read'});
 const state=compiled.state,pending=state.pending!;
 const local=localComposedReadClarification('расходы',state);
 assert.ok(local);assert.equal(localComposedReadClarification('расходы за ноябрь',state),null);
 assert.equal(localComposedReadClarification('доходы и расходы',state),null);
 const wire=nextUnderstandingCall({version:workflowPrototypeVersion,question:'расходы',date:e.date,context:taskProjection(state)});
 assert.doesNotThrow(()=>assertClosedSchema({relevance:'financial',intent:local},wire.schema));
 const wrong=structuredClone(local) as any;wrong.parameters.conditions=[{field:'period',op:'set',expression:'ноябрь 2025'}];
 assert.equal(compileTask(state,response(51,'расходы за ноябрь 2025'),wrong).preparation.status,'unsupported');
 assert.throws(()=>assertClosedSchema({relevance:'financial',intent:wrong},wire.schema));
 const stale=compileTask(state,{...response(52,'расходы'),dataRevision:'2'},local).preparation;
 assert.equal(stale.status,'unsupported');assert.deepEqual(stale.state,state);
 let session=new PrototypeSession(scope),sends=0,reads=0;
 const journal=():AssistantJournal=>({receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},async reserve(){},async settle(){}});
 const model:AssistantModel={bound:{modelVersion:'synthetic',inputTokens:131072,outputTokens:2400},async complete(call,before){
  await before();sends++;
  return {value:call.phase==='understand'?{relevance:'financial',intent:raw}:{version:nextReviewVersion,decision:'accept',conditions:[{quote:q,covered:true}]},usage:{modelVersion:'synthetic',inputTokens:100,outputTokens:50}};
 }};
 const run=(e:Environment)=>executeNextTurn(session,e,()=>model,journal(),async()=>{},async()=>assert.fail('separate read'),'allow',{
  readReport:async queries=>{reads++;assert.equal(queries.length,1);const query=queries[0]!.query;assert.equal(query.metric,'expenses');assert.equal(query.grouping,'category');assert.equal(query.filter.from,'2025-10-01');assert.equal(query.filter.through,'2025-10-31');assert.deepEqual(query.filter.accountIds,[account]);return queries.map(q=>({answer:{registryVersion,mode:'deterministic',text:'Учебный отчёт',query:q.query,result:readResult(q)},dependencyIds:rows.map(r=>r.id)}));}
 });
 const first=await run(e);assert.equal(first.result.status,'waiting',JSON.stringify(first.result));assert.equal(sends,2);assert.equal(reads,0);
 const key=new Uint8Array(32).fill(17);session=restoreNextSession(scope,sealNextSession(session,key),key);
 const completed=await run(response(53,'Без ИИ. расходы'));
 assert.equal(completed.result.status,'completed',JSON.stringify(completed.result));assert.equal(sends,2);assert.equal(reads,1);
 assert.equal(completed.result.understandingCalls,0);assert.equal(session.snapshot().pending,null);
 const sections=completed.answer.report!.sections;assert.equal(sections.length,2);
 const share=sections[1]!.calculation;if(share?.kind!=='percentage')assert.fail('share');
 assert.equal(share.metrics[1]!.value,'25000');
});

test('explicit corrections in the current composed section preserve dependencies and other sections',()=>{
 const p=waiting(),state=p.state,handle=state.pending!.handle;
 const draft=state.pending!.draft;if(draft.kind!=='composed_report')assert.fail('draft');
 const q='Исправь срок резерва на 9 месяцев',e=response(90,q);
 const local=localCalculatorClarification(q,state);assert.ok(local);
 const corrected=compileTask(state,e,local).preparation;if(corrected.status!=='waiting')assert.fail('still missing available');
 assert.deepEqual(corrected.missing,['availableRubles']);
 const next=corrected.state.pending!.draft;if(next.kind!=='composed_report')assert.fail('draft');
 assert.deepEqual(next.sections[0],draft.sections[0]);assert.deepEqual(next.sections[2],draft.sections[2]);
 const section=next.sections[1];if(section?.kind!=='bound_calculation')assert.fail('reserve');
 assert.equal(section.input.reserveMonths,9);
 assert.deepEqual(section.bindings,(draft.sections[1] as typeof section).bindings);
 const q2='Доступно 50 рублей, а срок резерва исправь на 8 месяцев',local2=localCalculatorClarification(q2,corrected.state);assert.ok(local2);
 const second=compileTask(corrected.state,response(91,q2),local2).preparation;
 if(second.status!=='waiting')assert.fail('next clarification');assert.deepEqual(second.missing,['percent']);
 const bad=value('monthlyExpensesRubles','500','Исправь ежемесячные расходы на 500 рублей',handle,'reserve');
 assert.equal(compileTask(state,response(92,'Исправь ежемесячные расходы на 500 рублей'),bad).preparation.status,'unsupported');
});

test('optional computed contribution is a bound input, not a default zero or a missing user field',async()=>{
 const q='Рассчитай ежемесячный взнос на цель 12000 рублей при начальной сумме 0 рублей, ставке 0% и сроке 12 месяцев. Используй полученный результат как ежемесячное пополнение вклада 24000 рублей под 0% на 12 месяцев.';
 const e=response(101,q);
 const raw=envelope('report',{steps:[
  {key:'goal',after:[],bindings:[],intent:envelope('calculate',{calculator:'savings_goal',edits:[edit('targetRubles','12000','12000 рублей'),edit('initialRubles','0','0 рублей'),edit('annualRatePercent','0','0%'),edit('months',12,'12 месяцев')]})},
  {key:'deposit',after:['goal'],bindings:[{field:'monthlyAdditionRubles',step:'goal',fact:'monthly_addition'}],intent:envelope('calculate',{calculator:'deposit',edits:[edit('principalRubles','24000','24000 рублей'),edit('annualRatePercent','0','0%'),edit('months',12,'12 месяцев')]})}
 ]});
 const p=compileTask(emptyState(scope),e,raw).preparation;
 assert.equal(p.status,'waiting',JSON.stringify(p));if(p.status!=='waiting')assert.fail('waiting');
 assert.deepEqual(p.missing,['capitalization']);
 const local=localCalculatorClarification('Без капитализации',p.state);assert.ok(local);
 const compiled=compileTask(p.state,response(102,'Без капитализации'),local).preparation;
 assert.equal(compiled.status,'ready',JSON.stringify(compiled));if(compiled.status!=='ready'||compiled.task.kind!=='composed_report')assert.fail('report');
 const out=await executeTask(compiled.task,{guard:async()=>{},read:async()=>assert.fail('unexpected read')});
 if(out.kind!=='composed_report'||out.sections[1]?.kind!=='bound_calculation'||out.sections[1].result.kind!=='deposit')assert.fail('deposit');
 assert.equal(out.sections[1].result.input.monthlyAdditionRubles,'1000.00');
 assert.equal(out.sections[1].result.endingMinor,'3600000');
 const explicit=structuredClone(raw) as any;explicit.parameters.steps[1].intent.parameters.edits.push(edit('capitalization',false,'без капитализации'));
 const complete=compileTask(emptyState(scope),{...e,question:q.slice(0,-1)+' без капитализации.'},explicit).preparation;
 assert.equal(complete.status,'ready',JSON.stringify(complete));
 const conflict=structuredClone(raw) as any;conflict.parameters.steps[1].intent.parameters.edits.push(edit('monthlyAdditionRubles','0','без пополнений'));
 assert.equal(compileTask(emptyState(scope),{...e,question:q.slice(0,-1)+' без пополнений.'},conflict).preparation.status,'unsupported');
});
test('explicit correction of payment type in a bound loan preserves the binding and completes missing rate',async()=>{
 const q='Расходы с 1 сентября по 31 октября 2025 года. На основе этой суммы рассчитай аннуитетный кредит на 12 месяцев.';
 const e=response(105,q);
 const raw=envelope('report',{steps:[
  {key:'ledger',after:[],bindings:[],intent:read},
  {key:'loan',after:['ledger'],bindings:[{field:'principalRubles',step:'ledger',fact:'total'}],intent:envelope('calculate',{calculator:'loan',edits:[edit('months',12,'12 месяцев'),edit('payment','annuity','аннуитетный')]})},
 ]});
 const p=compileTask(emptyState(scope),e,raw).preparation;
 if(p.status!=='waiting')assert.fail('expected pending loan: '+JSON.stringify(p));
 assert.deepEqual(p.missing,['annualRatePercent']);
 const answer='Не аннуитетный, а дифференцированный; ставка 0%';
 const local=localCalculatorClarification(answer,p.state);assert.ok(local);
 const result=compileTask(p.state,response(106,answer),local).preparation;
 assert.equal(result.status,'ready',JSON.stringify(result));
 if(result.status!=='ready'||result.task.kind!=='composed_report'||result.task.sections[1]?.kind!=='bound_loan')assert.fail('bound loan');
 assert.equal(result.task.sections[1].input.payment,'differentiated');
 assert.deepEqual(result.task.sections[1].bindings,[{field:'principalRubles',step:'ledger',fact:'total'}]);
 const out=await executeTask(result.task,{guard:async()=>{},read:async()=>assert.fail('separate read'),readReport:async queries=>queries.map(q=>readResult(q))});
 if(out.kind!=='composed_report'||out.sections[1]?.kind!=='bound_loan')assert.fail('loan result');
 assert.equal(out.sections[1].result.input.payment,'differentiated');
 assert.equal(out.sections[1].result.principalMinor,'28800');
});

test('mixed theory and exact calculation use the shared graph, including an explicit same-sentence continuation',async()=>{
 for(const q of [
  'Что такое капитализация? Посчитай 25% от 1000 рублей. Объясни этот расчёт.',
  'Посчитай 25% от 1000 рублей и объясни этот расчёт.',
  'Что такое капитализация и посчитай 25% от 1000 рублей.',
 ]){
  const e=response(110,q),proof=proveLocalComposition(emptyState(scope),e);
  assert.ok(proof,q);
  const p=proof.compiled.preparation;
  if(p.status!=='ready'||p.task.kind!=='composed_report')assert.fail('report '+JSON.stringify(p));
  const out=await executeTask(p.task,{guard:async()=>{},read:async()=>assert.fail('read')});
  if(out.kind!=='composed_report')assert.fail('report');
  assert.ok(out.sections.some(s=>s.kind==='calculation'));
  assert.ok(out.sections.some(s=>s.kind==='explanation'));
  const r={status:'completed' as const,outcome:out,replayed:false,understandingCalls:0,asOfRevision:e.dataRevision,historical:false};
  const answer=presentNextResult(r,p.task,undefined,[]);
  assert.ok(answer.report?.narrative.some(n=>n.kind==='explanation'));
  assert.ok(answer.report?.facts.some(f=>f.value==='25000'));
  const forged=structuredClone(out),index=forged.sections.findIndex(s=>s.kind==='explanation');
  forged.sections[index]={key:forged.sections[index]!.key,kind:'explanation',text:'Выдуманная сумма 999999 рублей'};
  assert.throws(()=>finishTask(p.state,e,p.task,forged),/TASK_RESULT_KIND_MISMATCH/);
  assert.throws(()=>presentNextResult({...r,outcome:forged},p.task,undefined,[]),/NEXT_RESULT_INVALID/);
  const input:ProviderInput={version:workflowPrototypeVersion,question:q,date:e.date,context:taskProjection(emptyState(scope))};
  for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
   const call=build(input);
   // As in parseIntent, validate the bounded graph frame and each child
   // separately; embedding calculator edits exceeds the legacy depth cap.
   const schema=structuredClone(call.schema) as any;
   const graph=schema.anyOf[0].properties.intent.anyOf.find((x:any)=>x.properties.action.enum[0]==='report');
   assert.ok(graph,q+' / '+build.name);
   const child=graph.properties.parameters.properties.steps.items.properties.intent;
   graph.properties.parameters.properties.steps.items.properties.intent={type:'null'};
   assert.equal(proof.intent.action,'report');
   if(proof.intent.action!=='report')assert.fail('report');
   const frame={...proof.intent,parameters:{steps:proof.intent.parameters.steps.map(step=>({...step,intent:null}))}};
   assert.doesNotThrow(()=>assertClosedSchema({relevance:'financial',intent:frame},schema),q+' / '+build.name+' / frame');
   for(const step of proof.intent.parameters.steps)assert.doesNotThrow(()=>assertClosedSchema(step.intent,child),q+' / '+build.name+' / '+step.key);
  }
 }
 for(const q of ['Что такое капитализация? Посчитай 25% от 1000 рублей. Удали операции.',
 'Что такое капитализация? Посчитай 25% от 1000 рублей. Объясни причины расходов.',
 'Объясни этот расчёт. Посчитай 25% от 1000 рублей.'])assert.equal(proveLocalComposition(emptyState(scope),response(111,q)),null,q);
});
test('a pending mixed report retains educational sections across checkpoint and completes locally',async()=>{
 let session=new PrototypeSession(scope);
 const q='Что такое капитализация? Вклад 10000 рублей под 0% на 12 месяцев. Объясни этот расчёт.';
 const e=response(120,q);
 const firstProof=proveLocalComposition(emptyState(scope),e);
 assert.ok(firstProof);
 const journal=():AssistantJournal=>({receipt:{fingerprint:'f'.repeat(64),calls:[]},async persist(){},async reserve(){assert.fail('provider reserve');},async settle(){assert.fail('provider settle');}});
 const run=(e:Environment)=>executeNextTurn(session,e,()=>assert.fail('provider'),journal(),async()=>{},async()=>assert.fail('ledger'),'allow');
 const first=await run(e);
 assert.equal(first.result.status,'waiting',JSON.stringify(first.result));
 if(first.result.status!=='waiting'||first.result.preparation.status!=='waiting')assert.fail('waiting');
 assert.deepEqual(first.result.preparation.missing,['capitalization']);
 const key=new Uint8Array(32).fill(11);session=restoreNextSession(scope,sealNextSession(session,key),key);
 const completed=await run(response(121,'Без капитализации'));
 assert.equal(completed.result.status,'completed',JSON.stringify(completed.result));
 assert.equal(completed.result.understandingCalls,0);
 assert.ok(completed.answer.report?.narrative.some(n=>n.text.includes('Капитализация')));
 assert.ok(completed.answer.report?.narrative.some(n=>n.text.includes('10 000,00 ₽')||n.text.includes('10 000,00 ₽')));
 assert.equal(session.snapshot().pending,null);
});
test('a failed source blocks its own explanation but preserves independent education and calculations',async()=>{
 const q='Рассчитай срок кредита 12000 рублей под 12% с платежом 1 рубль. Объясни этот расчёт. Что такое капитализация? Посчитай 25% от 1000 рублей.';
 const e=response(130,q),raw=envelope('report',{steps:[
  {key:'loan',after:[],bindings:[],intent:envelope('calculate',{calculator:'loan_term',edits:[edit('principalRubles','12000','12000 рублей'),edit('annualRatePercent','12','12%'),edit('monthlyPaymentRubles','1','1 рубль')]})},
  {key:'explain',after:['loan'],bindings:[],intent:envelope('explain',{subject:{kind:'result',handle:'loan'}})},
  {key:'theory',after:[],bindings:[],intent:envelope('explain',{subject:{kind:'concept',question:'Что такое капитализация?'}})},
  {key:'share',after:[],bindings:[],intent:envelope('calculate',{calculator:'percentage',edits:[edit('percent','25','25%'),edit('baseRubles','1000','1000 рублей')]})},
 ]});
 const p=compileTask(emptyState(scope),e,raw).preparation;
 if(p.status!=='ready'||p.task.kind!=='composed_report')assert.fail('report '+JSON.stringify(p));
 const out=await executeTask(p.task,{guard:async()=>{},read:async()=>assert.fail('ledger')});
 if(out.kind!=='composed_report')assert.fail('report');
 assert.deepEqual(out.sections.map(s=>s.kind==='error'?s.code:s.kind),['CALCULATOR_PAYMENT_BELOW_INTEREST','TASK_COMPOSITION_DEPENDENCY_FAILED','explanation','calculation']);
 const wrong=structuredClone(raw) as any;wrong.parameters.steps[1].intent.parameters.subject.handle='share';wrong.parameters.steps[1].after=['share'];
 assert.equal(compileTask(emptyState(scope),e,wrong).preparation.status,'unsupported');
});

test('standalone investment contracts offer both role-specific calculator schemas without changing legacy model fingerprints',()=>{
 for(const question of ['Сколько получится при покупке облигаций по номиналу с купонами?','Рассчитай инвестиционную траекторию с ежемесячными взносами и инфляцией.']){
  const input:ProviderInput={version:workflowPrototypeVersion,question,date:env.date,context:taskProjection(emptyState(scope))};
  const kind=question.includes('облигаций')?'bond_cashflow':'portfolio_cashflow';
  for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
   const call=build(input),schema=call.schema as any;
   const branch=schema.anyOf[0].properties.intent.anyOf.find((a:any)=>a.properties.action.enum[0]==='calculate');
   assert.ok(branch.properties.parameters.anyOf.some((b:any)=>b.properties.calculator.enum[0]===kind),kind+' '+build.name);
  }
 }
});

test('historical deposit tax fact can feed a distinct percentage calculation, never a monthly income or reserve',async()=>{
 const source='Налог с процентов по вкладам: налоговый год 2025, статус резидент РФ, учитываемые проценты по всем банкам 300000 рублей, применимый остаток превышения 0 рублей, прочая налоговая база по пункту 6 статьи 210 0 рублей.';
 const question=source+' Посчитай 10% от полученной суммы налога.';
 const e=response(139,question);
 const tax=envelope('calculate',{calculator:'ru_deposit_tax',edits:[
  edit('taxYear',2025,'налоговый год 2025'),edit('residency','resident','статус резидент РФ'),edit('eligibleInterestRubles','300000','учитываемые проценты по всем банкам 300000 рублей'),edit('eligibleCarryoverRubles','0','применимый остаток превышения 0 рублей'),edit('otherAggregateBaseRubles','0','прочая налоговая база по пункту 6 статьи 210 0 рублей')
 ]});
 const report=envelope('report',{steps:[
  {key:'tax',intent:tax,after:[],bindings:[]},
  {key:'part',intent:envelope('calculate',{calculator:'percentage',edits:[edit('percent','10','10%')]}),after:['tax'],bindings:[{field:'baseRubles',step:'tax',fact:'tax'}]}
 ]});
 const compiled=compileTask(emptyState(scope),e,report),p=compiled.preparation;
 if(p.status!=='ready'||p.task.kind!=='composed_report')assert.fail('report '+JSON.stringify(p));
 const out=await executeTask(p.task,{guard:async()=>{},read:async()=>assert.fail('read')});
 if(out.kind!=='composed_report'||out.sections[1]?.kind!=='bound_calculation')assert.fail('bound');
 const result=out.sections[1].result;if(!('metrics'in result))assert.fail('metrics');assert.equal(result.metrics[1]!.value,'117000');
 const forged=structuredClone(report);
 (forged.parameters as any).steps[1].bindings[0].fact='monthly_income';
 const unsupported=compileTask(emptyState(scope),e,forged).preparation;assert.equal(unsupported.status,'unsupported');
});
