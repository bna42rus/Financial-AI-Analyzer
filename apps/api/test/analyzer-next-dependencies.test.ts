import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateWidget,parseWidget} from '../../../packages/finance-core/src/overview.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {compileTask,emptyState,taskProjection,executeTask,finishTask} from '../../../packages/analyzer/src/next/tasks.ts';
import {compositionDomainError,compositionReadError,compositionResultsValid,partitionReadReportResults,readReportResultsValid} from '../../../packages/analyzer/src/next/composition-errors.ts';
import {presentNextResult} from '../src/analyzer-next-presenter.ts';
import type {Environment,ReportRead,CompositionSection,CompositionResult} from '../../../packages/analyzer/src/next/tasks.ts';
import {supportsCompositionBinding,resolveBoundCompositionInput,resolveBoundRead} from '../../../packages/analyzer/src/next/composition-bindings.ts';
import {calculateFinancial} from '../../../packages/analyzer/src/calculators.ts';
import {localCalculatorIntent} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {sealNextSession,restoreNextSession} from '../src/analyzer-next-checkpoint.ts';
import type {GeneralCalculatorInput} from '../../../packages/analyzer/src/next/calculation.ts';
import {PrototypeSession,workflowPrototypeVersion} from '../../../packages/analyzer/src/next/workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {account,catalog,id,rows,scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {dependentCompositionSignal,dependentAmountFilterRoles} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {executeNextTurn} from '../src/analyzer-next-turn.ts';
import {nextUnderstandingCall} from '../src/analyzer-next-understanding.ts';
import {nextCallFingerprint} from '../src/analyzer-next-model-call.ts';
import {nextReviewInput,nextReviewVersion} from '../src/analyzer-next-review.ts';
import {assistantWireBody} from '../src/assistant-transport.ts';
import type {AssistantJournal,AssistantModel} from '../src/assistant-workflow.ts';

const question='Расходы с 1 сентября по 31 октября 2025 года. На основе среднемесячных расходов рассчитай финансовую подушку на 6 месяцев, доступно 50 рублей.';
const env:Environment={scope,requestId:id(1990),question,date:'2026-12-05',global:{revision:0,filter:{accountIds:[account]},touched:{}},catalog,dataRevision:'1',accessRevision:'1'};
const presentation={format:'auto',detail:'normal'};
const envelope=<P>(action:string,parameters:P)=>({version:intentVersion,action,binding:{mode:'new'},parameters,presentation});
const edit=(field:string,value:unknown,quote:string)=>({field,op:'set',value,quote});
const read=envelope('read',{metric:'expenses',grouping:'none',comparison:'none',conditions:[{field:'period',op:'set',expression:'с 1 сентября по 31 октября 2025 года'}],options:{}});
const reserve=envelope('calculate',{calculator:'reserve',edits:[edit('reserveMonths',6,'6 месяцев'),edit('availableRubles','50','50 рублей')]});
const candidate=envelope('report',{steps:[
 {key:'ledger',after:[],bindings:[],intent:read},
 {key:'reserve',after:['ledger'],bindings:[{field:'monthlyExpensesRubles',step:'ledger',fact:'monthly_average'}],intent:reserve},
]});
const chain={...env,question:question+' Посчитай 25% от полученной суммы резерва.'};
const chained=structuredClone(candidate);
(chained.parameters as any).steps.push({key:'share',after:['reserve'],bindings:[{field:'baseRubles',step:'reserve',fact:'target'}],
 intent:envelope('calculate',{calculator:'percentage',edits:[edit('percent','25','25%')]})});
function readResult({query,monthlyEvidence}:ReportRead,empty=false){
 return calculateWidget(parseWidget({id:id(1991),name:'Учебный отчёт',metrics:[query.metric],grouping:query.grouping,filter:query.filter,
 comparison:query.comparison==='custom'?{kind:'custom',...query.options?.comparisonPeriod}:{kind:query.comparison},chart:'table'}),empty?[]:rows,catalog,{},new Date(env.date+'T12:00:00Z'),'Europe/Moscow',true,monthlyEvidence===true);
}

test('dependency contract uses a closed fact vocabulary and retains exact fingerprint',()=>{
 assert.equal(dependentCompositionSignal(question),true);
 assert.equal(dependentCompositionSignal('Расходы за октябрь. Посчитай 10% от 1000 рублей.'),false);
 const input:ProviderInput={version:workflowPrototypeVersion,question,date:env.date,context:taskProjection(emptyState(scope))};
 const call=nextUnderstandingCall(input),schema=call.schema as any;
 const props=schema.anyOf[0].properties.intent.anyOf.find((action:any)=>action.properties.action.enum[0]==='report').properties.parameters.properties.steps.items.properties;
 assert.equal(props.after.maxItems,4);assert.ok(props.bindings.items.properties.fact.enum.includes('monthly_average'));
 assert.ok(props.bindings.items.properties.field.enum.includes('monthlyExpensesRubles'));
 assert.ok(!props.bindings.items.properties.field.enum.includes('availableRubles'));
 assert.ok(Buffer.byteLength(assistantWireBody(call,{modelVersion:'openai/gpt-oss-120b',outputTokens:2400},'cashneuro-intent-prototype/1'))<=65536);
 assert.deepEqual(nextUnderstandingCall(input,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(call)}),call);
});

test('compiler admits a typed required input without a fabricated numeric literal',()=>{
 const state=emptyState(scope),compiled=compileTask(state,env,candidate);
 assert.equal(compiled.preparation.status,'ready');
 if(compiled.preparation.status!=='ready'||compiled.preparation.task.kind!=='composed_report')assert.fail('report');
 const [first,second]=compiled.preparation.task.sections;
 if(first?.kind!=='read'||second?.kind!=='bound_calculation')assert.fail('bound calculation');
 assert.equal(first.query.filter.from,'2025-09-01');assert.equal(first.query.filter.through,'2025-10-31');
 assert.equal(Object.hasOwn(second.input,'monthlyExpensesRubles'),false);
 assert.deepEqual(second.bindings,[{field:'monthlyExpensesRubles',step:'ledger',fact:'monthly_average'}]);
 assert.deepEqual(state,emptyState(scope));
 const input:ProviderInput={version:workflowPrototypeVersion,question,date:env.date,context:taskProjection(state)};
 const safe=nextReviewInput(input,{relevance:'financial',intent:compiled.intent},state,env);
 assert.match(JSON.stringify(safe),/"kind":"bound_calculation"/u);
 assert.ok(!JSON.stringify(safe).includes(account));
});

test('wrong units/roles, incomplete or future months, missing/overwritten inputs and lost dependency do not compile',()=>{
 const state=emptyState(scope);
 function check(mutate:(raw:any)=>void,questionText=question){
  const raw=structuredClone(candidate) as any;mutate(raw);
  assert.equal(compileTask(state,{...env,question:questionText},raw).preparation.status,'unsupported');
 }
 check(r=>{r.parameters.steps[1].bindings[0].fact='total';});
 check(r=>{r.parameters.steps[0].intent.parameters.metric='operation_count';});
 check(r=>{r.parameters.steps[0].intent.parameters.metric='income';});
 check(r=>{r.parameters.steps[0].intent.parameters.options.statistic='mean';});
 check(r=>{r.parameters.steps[1].bindings[0].field='availableRubles';});
 // Missing literal fields now create a reviewed pending composition; see dedicated tests.
 check(r=>{r.parameters.steps[1].intent.parameters.edits.push(edit('monthlyExpensesRubles','50','50 рублей'));});
 check(r=>{r.parameters.steps[1].after=[];r.parameters.steps[1].bindings=[];});
 check(r=>{r.parameters.steps[0].intent.parameters.conditions[0].expression='с 2 сентября по 31 октября 2025 года';},
  question.replace('с 1 сентября','с 2 сентября'));
 check(r=>{r.parameters.steps[0].intent.parameters.conditions[0].expression='декабрь 2026';},
  question.replace('с 1 сентября по 31 октября 2025 года','за декабрь 2026'));
 check(r=>{r.parameters.steps[1].after=[];r.parameters.steps[1].bindings=[];},question);
 assert.equal(compileTask(state,env,read).preparation.status,'unsupported');
 assert.deepEqual(state,emptyState(scope));
});

async function run(options:{empty?:boolean;accept?:boolean;chained?:boolean;noAI?:boolean;reviewEvidence?:string[];scenario?:{env:Environment;raw:unknown}}={}){
 const chosen=options.scenario?.env??(options.chained?chain:env),raw=options.scenario?.raw??(options.chained?chained:candidate);
 const actual=options.noAI?{...chosen,question:'Без ИИ. '+chosen.question}:chosen;
 const journal:AssistantJournal={receipt:{fingerprint:'a'.repeat(64),calls:[]},async persist(){},async reserve(){},async settle(){}};
 let sends=0,batches=0;
 const model:AssistantModel={bound:{modelVersion:'synthetic',inputTokens:131072,outputTokens:2400},async complete(call,before){
  await before();sends++;
  const accept=options.accept!==false;
  return {value:call.phase==='understand'?{relevance:'financial',intent:raw}:{version:nextReviewVersion,decision:accept?'accept':'reject',conditions:(options.reviewEvidence??[actual.question]).map(quote=>({quote,covered:accept}))},usage:{modelVersion:'synthetic',inputTokens:100,outputTokens:50}};
 }};
 const session=new PrototypeSession(scope);
 const reply=await executeNextTurn(session,actual,()=>model,journal,async()=>{},async()=>assert.fail('separate read forbidden'),'allow',{
  readReport:async queries=>{batches++;return queries.map(q=>({answer:{registryVersion,mode:'ai',text:'Учебный отчёт',query:q.query,result:readResult(q,options.empty)},dependencyIds:rows.map(r=>r.id)}));},
  readGraph:async (execute,_version,onRead)=>{batches++;return execute(async q=>{const result=readResult(q,options.empty);onRead({answer:{registryVersion,mode:'ai',text:'Учебный отчёт',query:q.query,result},dependencyIds:rows.map(r=>r.id)});return result;});},
 });
 return {reply,sends,batches,session};
}
test('an unavailable branch leaves a separate typed calculation chain executable',async()=>{
 const quotes=['Расходы с 1 сентября по 31 октября 2025 года','На основе среднемесячных расходов рассчитай финансовую подушку на 6 месяцев, доступно 50 рублей','Забронируй стол на четверых'];
 const e={...env,question:quotes.join('. ')+'.'};
 const raw=envelope('report',{steps:[
  ...candidate.parameters.steps.map((step,index)=>({...step,sourceQuote:quotes[index]})),
  {key:'booking',sourceQuote:quotes[2],after:[],bindings:[],intent:envelope('unavailable',{reason:'outside_finance'})},
 ]});
 const {reply,sends,batches}=await run({scenario:{env:e,raw},reviewEvidence:quotes});
 assert.equal(reply.result.status,'completed',JSON.stringify(reply.result));
 assert.equal(sends,2);assert.equal(batches,1);
 const sections=reply.answer.report!.sections;
 const funding=sections[1]?.calculation;
 if(funding?.kind!=='reserve')assert.fail('expected reserve calculation');
 assert.equal(funding.metrics[0]!.value,'86400');
 assert.equal(sections[2]?.error?.code,'TASK_COMPOSITION_OUTSIDE_FINANCE');
 const wrong=structuredClone(raw) as any;
 wrong.parameters.steps[1].after=['booking'];wrong.parameters.steps[1].bindings[0].step='booking';
 assert.equal(compileTask(emptyState(scope),e,wrong).preparation.status,'unsupported');
});
test('a reviewed numbered reference cannot substitute another compatible source, fact or literal',()=>{
 const quotes=['Собери денежные траты с 1 сентября по 31 октября 2025 года',
  'Сгруппировывать не нужно, просто сложи доходы за тот же период с 1 сентября по 31 октября 2025 года',
  'Процент от суммы: сумма из раздела 1 (итог), процент 10%'];
 const e={...env,question:quotes.join('. ')+'.'};
 const raw=envelope('report',{steps:[
  {key:'spending',sourceQuote:quotes[0],after:[],bindings:[],intent:read},
  {key:'income',sourceQuote:quotes[1],after:[],bindings:[],intent:envelope('read',{...read.parameters,metric:'income'})},
  {key:'percent',sourceQuote:quotes[2],after:['spending'],bindings:[{field:'baseRubles',step:'spending',fact:'total'}],intent:envelope('calculate',{calculator:'percentage',edits:[edit('percent','10','10%')]})},
 ]});
 assert.equal(compileTask(emptyState(scope),e,raw).preparation.status,'ready');
 const misplaced=structuredClone(raw);misplaced.parameters.steps[2]!.after=['income'];misplaced.parameters.steps[2]!.bindings[0]!.step='income';
 const wrongFact=structuredClone(raw);wrongFact.parameters.steps[2]!.bindings[0]!.fact='monthly_average';
 const overwritten=structuredClone(raw);overwritten.parameters.steps[2]!.intent=envelope('calculate',{calculator:'percentage',edits:[edit('percent','25','10%')]});
 for(const candidate of [misplaced,wrongFact,overwritten]){
  const result=compileTask(emptyState(scope),e,candidate).preparation;
  assert.equal(result.status,'unsupported');
  if(result.status==='unsupported')assert.equal(result.code,'TASK_COMPOSITION_BINDING_UNSUPPORTED');
 }
});
test('an unavailable financial source blocks its descendants and preserves the independent ledger read',async()=>{
 const quotes=['Получи из банка решение по моей заявке',
  'Процент от суммы: сумма из раздела 1 (итог), процент 10%',
  'По полученному результату посчитай долю',
  'Расходы с 1 сентября по 31 октября 2025 года'];
 const e={...env,question:quotes.join('. ')+'.'};
 const raw=envelope('report',{steps:[
  {key:'offer',sourceQuote:quotes[0],after:[],bindings:[],intent:envelope('unavailable',{reason:'capability_unavailable'})},
  {key:'cost',sourceQuote:quotes[1],after:['offer'],bindings:[],intent:envelope('calculate',{calculator:'percentage',edits:[edit('percent','10','10%')]})},
  {key:'share',sourceQuote:quotes[2],after:['cost'],bindings:[],intent:envelope('calculate',{calculator:'percentage',edits:[]})},
  {key:'ledger',sourceQuote:quotes[3],after:[],bindings:[],intent:read},
 ]});
 const {reply,sends,batches,session}=await run({scenario:{env:e,raw},reviewEvidence:quotes});
 assert.equal(reply.result.status,'completed',JSON.stringify(reply.result));
 assert.equal(sends,2);assert.equal(batches,1);
 const report=reply.answer.report!;
 assert.deepEqual(report.sections.map(section=>section.error?.code),[
  'TASK_COMPOSITION_CAPABILITY_UNAVAILABLE','TASK_COMPOSITION_DEPENDENCY_FAILED','TASK_COMPOSITION_DEPENDENCY_FAILED',undefined,
 ]);
 assert.ok(report.sections[3]?.answer);
 assert.ok(report.facts.some(fact=>fact.ref==='s4.total'&&fact.value==='28800'));
 assert.ok(report.facts.every(fact=>fact.ref.startsWith('s4.')));
 const saved=session.snapshot().history.at(-1);
 assert.ok(saved?.kind==='composed_report'&&saved.partial);

 const redirected=structuredClone(raw);redirected.parameters.steps[1]!.after=['ledger','offer'];
 const fabricated=structuredClone(raw);(fabricated.parameters.steps[1]!.bindings as unknown[])=[{field:'baseRubles',step:'offer',fact:'total'}];
 const unproven=structuredClone(raw);unproven.parameters.steps[2]!.sourceQuote='Посчитай 25% от 1000 рублей';
 for(const [request,plan] of [[e,redirected],[e,fabricated],[{...e,question:e.question.replace(quotes[2]!,'Посчитай 25% от 1000 рублей')},unproven]] as const){
  assert.equal(compileTask(emptyState(scope),request,plan).preparation.status,'unsupported');
 }
});
test('real ledger total becomes monthly flow, then reserve, then a second derived calculator',async()=>{
 const {reply,sends,batches,session}=await run({chained:true});
 assert.equal(reply.result.status,'completed',JSON.stringify(reply.result));assert.equal(sends,2);assert.equal(batches,1);
 const report=reply.answer.report!;assert.equal(report.sections.length,3);
 const reserve=report.sections[1]!.calculation,share=report.sections[2]!.calculation;
 if(reserve?.kind!=='reserve'||reserve.input.kind!=='reserve'||share?.kind!=='percentage'||share.input.kind!=='percentage')assert.fail('typed results');
 assert.equal(reserve.input.monthlyExpensesRubles,'144.00');
 assert.equal(reserve.metrics[0]!.value,'86400');assert.equal(reserve.metrics[2]!.value,'81400');
 assert.equal(share.input.baseRubles,'864.00');assert.equal(share.metrics[1]!.value,'21600');
 assert.ok(report.facts.some(f=>f.ref==='s1.monthly_average'&&f.value==='14400'&&f.periodMonths===1));
 assert.ok(report.facts.some(f=>f.ref==='s2.target'&&f.value==='86400'));
 assert.ok(report.narrative.some(n=>n.text.includes('сохранённым операциям')));
 assert.deepEqual(reply.dependencyIds,rows.map(r=>r.id));
 assert.equal(session.snapshot().history.at(-1)?.kind,'composed_report');
});
test('failed review and no-AI block execution; missing facts preserve only successful sections',async()=>{
 const rejected=await run({accept:false});assert.equal(rejected.reply.result.status,'failed');assert.equal(rejected.batches,0);
 const empty=await run({empty:true});assert.equal(empty.reply.result.status,'completed');
 assert.equal(empty.reply.answer.report?.sections[1]?.error?.code,'TASK_COMPOSITION_FACT_UNAVAILABLE');
 assert.ok(empty.reply.answer.report?.sections[0]?.answer);
 assert.ok(!empty.reply.answer.report?.facts.some(f=>f.ref.startsWith('s2.')));
 const stored=empty.session.snapshot().history.at(-1);assert.ok(stored?.kind==='composed_report'&&stored.partial);
 const noAI=await run({noAI:true});assert.equal(noAI.reply.result.status,'unsupported');assert.equal(noAI.sends,0);assert.equal(noAI.batches,0);
});

test('typed chain uses reserve shortfall as an explicit new savings target and retains the savings outcome',async()=>{
 const raw=structuredClone(candidate);
 (raw.parameters as any).steps.push({key:'goal',after:['reserve'],bindings:[{field:'targetRubles',step:'reserve',fact:'shortfall'}],
  intent:envelope('calculate',{calculator:'savings_goal',edits:[
   edit('initialRubles','0','0 рублей'),edit('annualRatePercent','0','0%'),edit('months',10,'10 месяцев')]})},
  {key:'share',after:['goal'],bindings:[{field:'baseRubles',step:'goal',fact:'ending'}],
   intent:envelope('calculate',{calculator:'percentage',edits:[edit('percent','25','25%')]})});
 const e={...env,question:question+' На основе недостающей суммы рассчитай план накопления на 10 месяцев, начальная сумма 0 рублей, ставка 0%. Посчитай 25% от полученной суммы.'};
 const {reply,sends,batches}=await run({scenario:{env:e,raw}});
 assert.equal(reply.result.status,'completed',JSON.stringify(reply.result));assert.equal(sends,2);assert.equal(batches,1);
 const report=reply.answer.report!;
 assert.equal(report.sections.length,4);
 const goal=report.sections[2]!.calculation,share=report.sections[3]!.calculation;
 if(goal?.kind!=='savings_goal'||goal.input.kind!=='savings_goal'||share?.kind!=='percentage'||share.input.kind!=='percentage')assert.fail('typed results');
 assert.equal(goal.input.targetRubles,'814.00');
 assert.equal(goal.metrics[1]!.value,'8140');
 assert.equal(goal.metrics[3]!.value,'81400');
 assert.equal(share.input.baseRubles,'814.00');assert.equal(share.metrics[1]!.value,'20350');
 assert.ok(report.facts.some(f=>f.ref==='s2.shortfall'&&f.value==='81400'));
 assert.ok(report.facts.some(f=>f.ref==='s3.ending'&&f.value==='81400'));
 const wrong=structuredClone(raw) as any;wrong.parameters.steps[2].bindings[0].fact='interest';
 assert.equal(compileTask(emptyState(scope),e,wrong).preparation.status,'unsupported');
});

test('scenario facts have explicit monetary roles; balances, unqualified reserve and unsupported facts stay unavailable',()=>{
 const inputs:{input:GeneralCalculatorInput;facts:[string,string][]}[]=[
  {input:{kind:'savings_goal',targetRubles:'1000',initialRubles:'0',annualRatePercent:'0',months:10},facts:[['target','1000.00'],['ending','1000.00']]},
  {input:{kind:'goal_term',targetRubles:'1000',initialRubles:'0',annualRatePercent:'0',monthlyAdditionRubles:'100'},facts:[['target','1000.00'],['ending','1000.00']]},
  {input:{kind:'loan_capacity',monthlyPaymentRubles:'100',annualRatePercent:'0',months:10},facts:[['principal','1000.00'],['payment','100.00'],['interest','0.00']]},
  {input:{kind:'loan_term',principalRubles:'1000',annualRatePercent:'0',monthlyPaymentRubles:'100'},facts:[['interest','0.00'],['total_paid','1000.00']]},
 ];
 for(const item of inputs){
  const source:CompositionSection={key:'source',kind:'calculation',input:item.input,presentation:{format:'auto',detail:'normal'}};
  const calculation=calculateFinancial(item.input);if(calculation.kind==='loan')assert.fail('non-loan scenario');
  const result:CompositionResult={key:'source',kind:'calculation',result:calculation};
  for(const [fact,value] of item.facts){
   const binding={field:'baseRubles',step:'source',fact};
   assert.equal(supportsCompositionBinding(source,binding,env.date),true);
   const resolved=resolveBoundCompositionInput({key:'next',kind:'bound_calculation',calculator:'percentage',input:{percent:'25'},bindings:[binding],asOf:env.date,presentation:{format:'auto',detail:'normal'}},[source],[result]);
   if(resolved.input.kind!=='percentage')assert.fail('percentage');
   assert.equal(resolved.input.baseRubles,value);
   for(const field of ['availableRubles','initialRubles','reserveRubles','monthlyExpensesRubles','monthlyIncomeRubles'])assert.equal(supportsCompositionBinding(source,{...binding,field},env.date),false);
   assert.equal(supportsCompositionBinding(source,{...binding,field:'targetRubles'},env.date),fact==='target');
  }
  assert.equal(supportsCompositionBinding(source,{field:'baseRubles',step:'source',fact:'unavailable'},env.date),false);
 }
});

test('explicit dependent principal is calculated from a confirmed read and can feed a later percentage',async()=>{
 const q='Расходы с 1 сентября по 31 октября 2025 года. На основе этой суммы рассчитай аннуитетный кредит под 0% на 12 месяцев. Посчитай 25% от полученной суммы платежа.';
 const e={...env,question:q};
 const loan=envelope('calculate',{calculator:'loan',edits:[edit('annualRatePercent','0','0%'),edit('months',12,'12 месяцев'),edit('payment','annuity','аннуитетный')]});
 const raw=envelope('report',{steps:[
  {key:'ledger',after:[],bindings:[],intent:read},
  {key:'loan',after:['ledger'],bindings:[{field:'principalRubles',step:'ledger',fact:'total'}],intent:loan},
  {key:'share',after:['loan'],bindings:[{field:'baseRubles',step:'loan',fact:'payment'}],intent:envelope('calculate',{calculator:'percentage',edits:[edit('percent','25','25%')]})}
 ]});
 const compiled=compileTask(emptyState(scope),e,raw).preparation;
 assert.equal(compiled.status,'ready');
 const {reply,sends,batches}=await run({scenario:{env:e,raw}});
 assert.equal(reply.result.status,'completed',JSON.stringify(reply.result));assert.equal(sends,2);assert.equal(batches,1);
 const report=reply.answer.report!;
 assert.equal(report.sections.length,3);
 const result=report.sections[1]!.calculation,share=report.sections[2]!.calculation;
 if(result?.kind!=='loan'||share?.kind!=='percentage'||share.input.kind!=='percentage')assert.fail('typed results');
 assert.equal(result.principalMinor,'28800');assert.equal(result.regularPaymentMinor,'2400');
 assert.equal(result.totalPaidMinor,'28800');assert.equal(result.interestMinor,'0');
 assert.equal(share.input.baseRubles,'24.00');assert.equal(share.metrics[1]!.value,'600');
 assert.ok(report.facts.some(f=>f.ref==='s1.total'&&f.value==='28800'));
 for(const mutation of [
  (r:any)=>{r.parameters.steps[1].bindings[0].fact='monthly_average';},
  (r:any)=>{r.parameters.steps[0].intent.parameters.metric='operation_count';},
  (r:any)=>{r.parameters.steps[1].intent.parameters.edits.pop();},
  (r:any)=>{r.parameters.steps[1].intent.parameters.edits.push(edit('principalRubles','120','12 месяцев'));},
  (r:any)=>{r.parameters.steps[1].bindings[0].field='availableRubles';},
 ]){
  const wrong=structuredClone(raw);mutation(wrong);
  assert.equal(compileTask(emptyState(scope),e,wrong).preparation.status,'unsupported');
 }
 const empty=await run({scenario:{env:e,raw},empty:true});
 assert.equal(empty.reply.result.status,'completed');
 // A verified zero total is available, but a loan cannot have zero principal.
 assert.equal(empty.reply.answer.report?.sections[1]?.error?.code,'TASK_COMPOSITION_VALUE_INVALID');
 assert.equal(empty.reply.answer.report?.sections[2]?.error?.code,'TASK_COMPOSITION_DEPENDENCY_FAILED');
 assert.ok(empty.reply.answer.report?.facts.some(f=>f.ref==='s1.total'&&f.value==='0'));
});

test('graph failures propagate transitively only along declared bindings, preserving an unrelated calculation',async()=>{
 const raw=structuredClone(chained);
 (raw.parameters as any).steps.push({key:'independent',after:[],bindings:[],intent:envelope('calculate',{calculator:'percentage',edits:[edit('baseRubles','1000','1000 рублей'),edit('percent','10','10%')]})});
 const e={...chain,question:chain.question+' Отдельно посчитай 10% от 1000 рублей.'};
 const {reply,session,batches}=await run({scenario:{env:e,raw},empty:true});
 assert.equal(reply.result.status,'completed',JSON.stringify(reply.result));assert.equal(batches,1);
 const r=reply.answer.report!;
 assert.deepEqual(r.sections.map(s=>s.error?.code??s.calculation?.kind??'read'),['read','TASK_COMPOSITION_FACT_UNAVAILABLE','TASK_COMPOSITION_DEPENDENCY_FAILED','percentage']);
 assert.equal(r.facts.filter(f=>/^s[23]\./u.test(f.ref)).length,0);
 assert.ok(r.facts.some(f=>f.ref==='s4.metric2'&&f.value==='10000'));
 assert.match(reply.answer.text,/Выполнена часть задачи/);
 const stored=session.snapshot().history.at(-1);assert.ok(stored?.kind==='composed_report'&&stored.partial);
});

test('authorization, snapshot and unknown executor failures remain atomic rather than section errors',async()=>{
 const p=compileTask(emptyState(scope),chain,chained).preparation;
 if(p.status!=='ready'||p.task.kind!=='composed_report')assert.fail('report');
 const prepared=p.task;
 for(const code of ['TASK_ACCESS_DENIED','TASK_RESULT_STALE','TASK_SUPERSEDED','UNEXPECTED_INTERNAL_FAILURE']){
  let guards=0;
  await assert.rejects(()=>executeTask(prepared,{guard:async()=>{if(++guards===3)throw new TypeError(code);},read:async()=>assert.fail('separate read'),
   readReport:async queries=>queries.map(q=>readResult(q,true))}),{message:code});
 }
 for(const code of ['TASK_ACCESS_DENIED','TASK_RESULT_STALE','UNEXPECTED_INTERNAL_FAILURE']){
  await assert.rejects(()=>executeTask(prepared,{guard:async()=>{},read:async()=>assert.fail('separate read'),
   readReport:async()=>{throw new TypeError(code);}}),{message:code});
 }
 await assert.rejects(()=>executeTask(prepared,{guard:async()=>{},read:async()=>assert.fail('separate read'),readReport:async()=>[]}),{message:'TASK_RESULT_KIND_MISMATCH'});
});

test('dependent reads use exact inclusive and strict amount comparisons, then expose a verified result to the next calculation',async()=>{
 for(const [phrase,field,expected,from,through] of [
  ['больше','amountAbove','15000','10001',undefined],
  ['не менее','amountAtLeast','25000','10000',undefined],
  ['меньше','amountBelow','3800',undefined,'9999'],
  ['не более','amountAtMost','13800',undefined,'10000'],
  ['не больше','amountAtMost','13800',undefined,'10000'],
  ['не выше','amountAtMost','13800',undefined,'10000'],
  ['не дороже','amountAtMost','13800',undefined,'10000'],
  ['не меньше','amountAtLeast','25000','10000',undefined],
  ['не ниже','amountAtLeast','25000','10000',undefined],
  ['не дешевле','amountAtLeast','25000','10000',undefined],
  ['более','amountAbove','15000','10001',undefined],
  ['менее','amountBelow','3800',undefined,'9999'],
 ] as const){
  const first='Посчитай 25% от 400 рублей.';
  const second='Посчитай расходы по операциям '+phrase+' полученной суммы с 1 сентября по 31 октября 2025 года.';
  const e={...env,question:first+' '+second+' Посчитай 10% от полученной суммы расходов.'};
  const raw=envelope('report',{steps:[
   {key:'threshold',after:[],bindings:[],intent:envelope('calculate',{calculator:'percentage',edits:[edit('baseRubles','400','400 рублей'),edit('percent','25','25%')]})},
   {key:'filtered',after:['threshold'],bindings:[{field,step:'threshold',fact:'share'}],intent:read},
   {key:'portion',after:['filtered'],bindings:[{field:'baseRubles',step:'filtered',fact:'total'}],intent:envelope('calculate',{calculator:'percentage',edits:[edit('percent','10','10%')]})},
  ]});
  assert.deepEqual(dependentAmountFilterRoles(second),[field]);
  assert.equal(compileTask(emptyState(scope),e,raw).preparation.status,'ready');
  const {reply,sends,batches}=await run({scenario:{env:e,raw}});
  assert.equal(reply.result.status,'completed',JSON.stringify(reply.result));assert.equal(sends,2);assert.equal(batches,1);
  const answer=reply.answer.report!.sections[1]!.answer!;
  assert.equal(answer.query?.filter.amountBasis,'absolute_operation');
  assert.equal(answer.query?.filter.amountFrom,from);assert.equal(answer.query?.filter.amountThrough,through);
  assert.deepEqual(answer.query?.filter.accountIds,[account]);
  assert.equal(answer.result?.totals.expenses,expected);
  assert.equal(reply.answer.report!.sections[2]!.calculation?.kind,'percentage');
  assert.ok(reply.answer.report!.facts.some(f=>f.ref==='s3.metric2'&&f.value===(BigInt(expected)/10n).toString()));
  const wrong=structuredClone(raw) as any;wrong.parameters.steps[1].bindings[0].field=field==='amountAbove'||field==='amountAtLeast'?'amountAtMost':'amountAbove';
  assert.equal(compileTask(emptyState(scope),e,wrong).preparation.status,'unsupported');
 }
});
test('read threshold intersects preserved literal bounds and rejects an impossible range',()=>{
 const source:CompositionSection={key:'threshold',kind:'calculation',presentation:presentation as any,input:{kind:'percentage',baseRubles:'400',percent:'25'}};
 const calculated=calculateFinancial(source.input);if(calculated.kind==='loan')assert.fail('percentage');
 const result:CompositionResult={kind:'calculation',key:'threshold',result:calculated};
 const query={name:'query_finances' as const,metric:'expenses' as const,grouping:'none' as const,comparison:'none' as const,filter:{accountIds:[account],amountFrom:'12000',amountThrough:'18000',amountBasis:'absolute_operation' as const}};
 const section:Extract<CompositionSection,{kind:'read'}>={kind:'read',key:'filtered',presentation:presentation as any,query,asOf:env.date,bindings:[{field:'amountAbove',step:'threshold',fact:'share'}]};
 assert.equal(resolveBoundRead(section,[source],[result]).query.filter.amountFrom,'12000');
 assert.equal(resolveBoundRead(section,[source],[result]).query.filter.amountThrough,'18000');
 assert.equal(section.query.filter.amountFrom,'12000');
 assert.throws(()=>resolveBoundRead({...section,bindings:[{field:'amountBelow',step:'threshold',fact:'share'}]},[source],[result]),/TASK_COMPOSITION_VALUE_INVALID/);
 assert.throws(()=>resolveBoundRead({...section,query:{...query,filter:{...query.filter,amountBasis:'signed_operation'}}},[source],[result]),/TASK_COMPOSITION_VALUE_INVALID/);
});

/** Exercise the executor, state commit and presenter independently of the
 * language model. Missing comparison dates are a real core read limitation. */
test('static and graph snapshots isolate unavailable comparison without dropping a genuine zero or independent calculation',async()=>{
 const p=compileTask(emptyState(scope),chain,chained).preparation;
 if(p.status!=='ready'||p.task.kind!=='composed_report'||p.task.sections[0]?.kind!=='read')assert.fail('report');
 const source=p.task.sections[0];
 const comparison:CompositionSection={...source,key:'comparison',query:{...source.query,comparison:'previous_same',filter:{accountIds:[account]}}};
 const zero:CompositionSection={...source,key:'zero'};
 const separate:CompositionSection={key:'separate',kind:'calculation',presentation:source.presentation,input:{kind:'percentage',baseRubles:'1000',percent:'10'}};
 const task={...p.task,sections:[comparison,zero,separate]};
 for(const graph of [false,true]){
  let batches=0,reads=0,guards=0;
  const zeroResult=readResult(zero,true);
  const out=await executeTask(task,{guard:async()=>{guards++;},read:async()=>assert.fail('separate read'),
   readReport:async queries=>{assert.equal(graph,false);batches++;return queries.map(q=>{reads++;return readResult(q,true);});},
   ...(graph?{readGraph:async run=>{batches++;return run(async q=>{reads++;return readResult(q,true);});}}:{}),
  });
  assert.equal(out.kind,'composed_report');if(out.kind!=='composed_report')assert.fail('report');
  assert.equal(batches,1);assert.equal(reads,2);assert.equal(guards,3);
  assert.deepEqual(out.sections.map(s=>s.kind==='error'?s.code:s.kind),['TASK_COMPOSITION_READ_COMPARISON_UNAVAILABLE','read','calculation']);
  assert.ok(compositionResultsValid(task.sections,out.sections));
  const finished=finishTask(p.state,chain,task,out);
  assert.ok(finished.applied);const stored=finished.state.history.at(-1);assert.ok(stored?.kind==='composed_report'&&stored.partial);
  const result={status:'completed' as const,outcome:out,replayed:false,understandingCalls:0,asOfRevision:chain.dataRevision,historical:false};
  const answer=presentNextResult(result,task,undefined,[{registryVersion,mode:'deterministic',text:'Учебный отчёт',query:zero.query,result:zeroResult}]);
  assert.match(answer.text,/2 из 3/);
  assert.equal(answer.report?.sections[0]?.error?.code,'TASK_COMPOSITION_READ_COMPARISON_UNAVAILABLE');
  assert.ok(answer.report?.facts.some(f=>f.ref==='s2.total'&&f.value==='0'));
  assert.ok(answer.report?.facts.some(f=>f.ref==='s3.metric2'&&f.value==='10000'));
  assert.ok(!answer.report?.facts.some(f=>f.ref.startsWith('s1.')));
  const forged=structuredClone(out);forged.sections[1]={key:'zero',kind:'error',code:'TASK_COMPOSITION_READ_COMPARISON_UNAVAILABLE'};
  assert.throws(()=>finishTask(p.state,chain,task,forged),/TASK_RESULT_KIND_MISMATCH/);
  assert.throws(()=>presentNextResult({...result,outcome:forged},task),/NEXT_RESULT_INVALID/);
 }
 const complete=readResult({...comparison,query:{...comparison.query,filter:source.query.filter}},true);
 assert.notEqual(complete.comparisonFilter,null);
 assert.equal(compositionReadError(comparison.query,complete),null);
 await assert.rejects(()=>executeTask({...task,sections:[comparison]},{guard:async()=>{},read:async()=>assert.fail('separate read'),readReport:async qs=>qs.map(q=>readResult(q,true))}),/TASK_COMPOSITION_READ_COMPARISON_UNAVAILABLE/);
});

test('a failed bound read blocks only its descendants, even when another read shares the same snapshot',async()=>{
 const p=compileTask(emptyState(scope),chain,chained).preparation;
 if(p.status!=='ready'||p.task.kind!=='composed_report'||p.task.sections[0]?.kind!=='read')assert.fail('report');
 const independent=p.task.sections[0];
 const presentation=independent.presentation;
 const sections:CompositionSection[]=[
  {key:'threshold',kind:'calculation',presentation,input:{kind:'percentage',baseRubles:'400',percent:'25'}},
  {key:'filtered',kind:'read',presentation,query:{...independent.query,filter:{...independent.query.filter,amountFrom:'12000',amountBasis:'absolute_operation'}},asOf:env.date,bindings:[{field:'amountBelow',step:'threshold',fact:'share'}]},
  {key:'descendant',kind:'bound_calculation',presentation,calculator:'percentage',input:{percent:'10'},asOf:env.date,bindings:[{field:'baseRubles',step:'filtered',fact:'total'}]},
  {...independent,key:'independent'},
 ];
 const task={...p.task,sections};let calls=0;
 const out=await executeTask(task,{guard:async()=>{},read:async()=>assert.fail('separate read'),readReport:async()=>assert.fail('batch forbidden'),
  readGraph:run=>run(async q=>{calls++;assert.deepEqual(q.query,independent.query);return readResult(q);})});
 if(out.kind!=='composed_report')assert.fail('report');
 assert.equal(calls,1);
 assert.deepEqual(out.sections.map(s=>s.kind==='error'?s.code:s.kind),['calculation','TASK_COMPOSITION_VALUE_INVALID','TASK_COMPOSITION_DEPENDENCY_FAILED','read']);
 const finished=finishTask(p.state,chain,task,out);assert.ok(finished.applied);
 const forged=structuredClone(out);
 const value=calculateFinancial({kind:'percentage',baseRubles:'100',percent:'10'});
 if(value.kind==='loan')assert.fail('calculation');
 forged.sections[2]={key:'descendant',kind:'bound_calculation',result:value,facts:[]};
 assert.equal(compositionResultsValid(sections,forged.sections),false);
 assert.throws(()=>finishTask(p.state,chain,task,forged),/TASK_RESULT_KIND_MISMATCH/);
 for(const code of ['TASK_ACCESS_DENIED','TASK_RESULT_STALE','TASK_SUPERSEDED','ANALYSIS_TOTAL_MISMATCH','UNEXPECTED_INTERNAL_FAILURE','CALCULATOR_PAYMENT_BELOW_INTEREST']){
  await assert.rejects(()=>executeTask(task,{guard:async()=>{},read:async()=>assert.fail('separate read'),
   readGraph:run=>run(async()=>{throw new TypeError(code);})}),{message:code});
 }
});

test('audited calculator domain failures preserve a separate result without masking read or invariant exceptions',async()=>{
 const p=compileTask(emptyState(scope),chain,chained).preparation;
 if(p.status!=='ready'||p.task.kind!=='composed_report'||p.task.sections[0]?.kind!=='read')assert.fail('report');
 const presentation=p.task.sections[0].presentation;
 const sections:CompositionSection[]=[
  {kind:'calculation',key:'credit',presentation,input:{kind:'loan_term',principalRubles:'100000',annualRatePercent:'12',monthlyPaymentRubles:'1'}},
  {kind:'calculation',key:'goal',presentation,input:{kind:'goal_term',targetRubles:'1000',initialRubles:'0',monthlyAdditionRubles:'0',annualRatePercent:'0'}},
  {kind:'calculation',key:'valid',presentation,input:{kind:'percentage',baseRubles:'1000',percent:'10'}},
 ];
 const task={...p.task,sections};
 const out=await executeTask(task,{guard:async()=>{},read:async()=>assert.fail('unexpected read')});
 if(out.kind!=='composed_report')assert.fail('report');
 assert.deepEqual(out.sections.map(s=>s.kind==='error'?s.code:s.kind),['CALCULATOR_PAYMENT_BELOW_INTEREST','CALCULATOR_GOAL_NOT_REACHED','calculation']);
 assert.ok(compositionResultsValid(sections,out.sections));
 assert.ok(finishTask(p.state,chain,task,out).applied);
 assert.equal(compositionDomainError(new TypeError('ANALYSIS_TOTAL_MISMATCH')),null);
 assert.equal(compositionDomainError(new TypeError('TASK_COMPOSITION_READ_COMPARISON_UNAVAILABLE')),null);
 assert.equal(compositionDomainError(new Error('CALCULATOR_GOAL_NOT_REACHED')),null);
 await assert.rejects(()=>executeTask({...task,sections:sections.slice(0,2)},{guard:async()=>{},read:async()=>assert.fail('unexpected read')}),/CALCULATOR_PAYMENT_BELOW_INTEREST/);
});

test('read-only report isolation retains original scopes, zero values and section numbers, never private failed results',async()=>{
 const p=compileTask(emptyState(scope),chain,chained).preparation;
 if(p.status!=='ready'||p.task.kind!=='composed_report'||p.task.sections[0]?.kind!=='read')assert.fail('report');
 const source=p.task.sections[0];
 const {sections:_,...header}=p.task;
 const queries:ReportRead[]=[
  {presentation:source.presentation,query:{...source.query,comparison:'previous_same',filter:{accountIds:[account]}}},
  {presentation:source.presentation,query:{...source.query,metric:'income'}},
  {presentation:source.presentation,query:{...source.query,comparison:'previous_same'}},
 ];
 const task={...header,kind:'read_report' as const,queries};
 const raw=queries.map(q=>readResult(q,true));
 assert.equal(raw[0]?.comparisonFilter,null);assert.notEqual(raw[2]?.comparisonFilter,null);
 const out=await executeTask(task,{guard:async()=>{},read:async()=>assert.fail('separate read'),readReport:async()=>raw});
 if(out.kind!=='read_report')assert.fail('read report');
 assert.deepEqual(out.unavailable,[{index:1,code:'TASK_COMPOSITION_READ_COMPARISON_UNAVAILABLE'}]);
 assert.deepEqual(out.results,raw.slice(1));
 assert.ok(readReportResultsValid(queries,out.results,out.unavailable));
 const committed=finishTask(p.state,chain,task,out);
 const stored=committed.state.history.at(-1);
 assert.ok(committed.applied&&stored?.kind==='read_report'&&stored.partial);
 assert.deepEqual(stored.parts,queries);
 const projected=taskProjection(committed.state).tasks.at(-1);
 assert.ok(projected?.kind==='read_report'&&projected.partial);
 const reportAnswers=queries.map((q,i)=>({registryVersion,mode:'deterministic' as const,text:'Учебный отчёт',query:q.query,result:raw[i]!}));
 const result={status:'completed' as const,outcome:out,replayed:false,understandingCalls:0,asOfRevision:chain.dataRevision,historical:false};
 const answer=presentNextResult(result,task,undefined,reportAnswers,'Какая разница между результатами?');
 assert.match(answer.text,/2 из 3/);
 assert.equal(answer.report?.sections[0]?.error?.code,'TASK_COMPOSITION_READ_COMPARISON_UNAVAILABLE');
 assert.equal(answer.report?.sections[0]?.answer,undefined);
 assert.ok(answer.report?.facts.some(f=>f.ref==='s2.total'&&f.value==='0'));
 assert.ok(!answer.report?.facts.some(f=>f.ref.startsWith('s1.')));
 assert.equal(answer.report?.sections[2]?.answer?.result?.comparisonFilter?.from,raw[2]?.comparisonFilter?.from);
 const forged=structuredClone(out);forged.unavailable![0]!.index=2;
 assert.throws(()=>finishTask(p.state,chain,task,forged),/TASK_RESULT_KIND_MISMATCH/);
 assert.throws(()=>presentNextResult({...result,outcome:forged},task,undefined,reportAnswers),/NEXT_RESULT_INVALID/);
 assert.deepEqual(partitionReadReportResults(queries.slice(1),raw.slice(1)),{results:raw.slice(1)});
 await assert.rejects(()=>executeTask({...task,queries:[queries[0]!]},{guard:async()=>{},read:async()=>assert.fail('separate read'),readReport:async()=>[raw[0]!]}),/TASK_COMPOSITION_READ_COMPARISON_UNAVAILABLE/);
});

test('partial read-report results exclude the failed adapter entry from the public result and saved dependencies',async()=>{
 const conditions=[{field:'period',op:'set',expression:'с 1 сентября по 31 октября 2025 года'}];
 const raw=envelope('report',{steps:[
  {key:'comparison',after:[],bindings:[],intent:envelope('read',{metric:'expenses',grouping:'none',comparison:'previous_same',conditions,options:{}})},
  {key:'income',after:[],bindings:[],intent:envelope('read',{metric:'income',grouping:'none',comparison:'none',conditions,options:{}})},
 ]});
 const e={...env,question:'Сравни расходы с 1 сентября по 31 октября 2025 года с предыдущим периодом. Покажи доходы с 1 сентября по 31 октября 2025 года отдельно.'};
 const p=compileTask(emptyState(scope),e,raw).preparation;
 assert.equal(p.status,'ready',JSON.stringify(p));
 if(p.status!=='ready'||p.task.kind!=='read_report')assert.fail('read report');
 assert.equal(p.task.queries[0]?.query.filter.from,'2025-09-01');
 assert.equal(p.task.queries[0]?.query.filter.through,'2025-10-31');
 let batches=0;
 const journal:AssistantJournal={receipt:{fingerprint:'a'.repeat(64),calls:[]},async persist(){},async reserve(){},async settle(){}};
 const model:AssistantModel={bound:{modelVersion:'synthetic',inputTokens:131072,outputTokens:2400},async complete(call,before){
  await before();
  return {value:call.phase==='understand'?{relevance:'financial',intent:raw}:{version:nextReviewVersion,decision:'accept',conditions:[{quote:e.question,covered:true}]},usage:{modelVersion:'synthetic',inputTokens:100,outputTokens:50}};
 }};
 const session=new PrototypeSession(scope);
 const reply=await executeNextTurn(session,e,()=>model,journal,async()=>{},async()=>assert.fail('separate read forbidden'),'allow',{
  readReport:async queries=>{batches++;return queries.map((q,i)=>{
   const complete=readResult(q,true);
   if(i===0)assert.notEqual(complete.comparisonFilter,null);
   // Simulate an unavailable comparison from an adapter after a valid dated request.
   const result=i===0?{...complete,comparisonFilter:null}:complete;
   return {answer:{registryVersion,mode:'ai',text:'Учебный отчёт',query:q.query,result},dependencyIds:[rows[i]!.id]};
  });},
 });
 assert.equal(reply.result.status,'completed',JSON.stringify(reply.result));
 if(reply.result.status!=='completed'||reply.result.outcome.kind!=='read_report')assert.fail('read report');
 assert.equal(batches,1);assert.equal(reply.result.outcome.results.length,1);
 assert.equal(reply.result.outcome.unavailable?.[0]?.index,1);
 assert.deepEqual(reply.dependencyIds,[rows[1]!.id]);
 assert.equal(reply.answer.report?.sections[0]?.answer,undefined);
 assert.ok(reply.answer.report?.facts.some(f=>f.ref==='s2.total'&&f.value==='0'));
 const stored=session.snapshot().history.at(-1);
 assert.ok(stored?.kind==='read_report'&&stored.partial);
});

test('typed graph passes actual duration and planned monthly payment into subsequent calculators',async()=>{
 const q='Рассчитай срок кредита 12000 рублей под 0% с платежом 1000 рублей в месяц. Используй полученный результат как срок вклада 24000 рублей под 12% с капитализацией.';
 const e={...env,question:q};
 const raw=envelope('report',{steps:[
  {key:'duration',after:[],bindings:[],intent:envelope('calculate',{calculator:'loan_term',edits:[edit('principalRubles','12000','12000 рублей'),edit('annualRatePercent','0','0%'),edit('monthlyPaymentRubles','1000','1000 рублей в месяц')]})},
  {key:'deposit',after:['duration'],bindings:[{field:'months',step:'duration',fact:'months'}],intent:envelope('calculate',{calculator:'deposit',edits:[edit('principalRubles','24000','24000 рублей'),edit('annualRatePercent','12','12%'),edit('capitalization',true,'с капитализацией')]})},
 ]});
 const compiled=compileTask(emptyState(scope),e,raw).preparation;
 assert.equal(compiled.status,'ready',JSON.stringify(compiled));
 if(compiled.status!=='ready'||compiled.task.kind!=='composed_report')assert.fail('report');
 const result=await executeTask(compiled.task,{guard:async()=>{},read:async()=>assert.fail('unexpected read')});
 if(result.kind!=='composed_report'||result.sections[1]?.kind!=='bound_calculation'||result.sections[1].result.kind!=='deposit')assert.fail('deposit');
 assert.equal(result.sections[1].result.input.months,12);
 assert.deepEqual(result.sections[1].facts.map(f=>[f.ref,f.unit,f.value]),[['s1.months','count','12']]);
 const wrong=structuredClone(raw) as any;wrong.parameters.steps[1].bindings[0].fact='interest';
 assert.equal(compileTask(emptyState(scope),e,wrong).preparation.status,'unsupported');
});
test('typed facts cover calculated money, count, percent and monthly roles without balance or annual-rate coercion',()=>{
 const scenarios:{input:GeneralCalculatorInput;fact:string;field:string;unit:string;value:string|number}[]=[
  {input:{kind:'loan_term',principalRubles:'12000',monthlyPaymentRubles:'1000',annualRatePercent:'0'},fact:'months',field:'months',unit:'count',value:12},
  {input:{kind:'savings_goal',targetRubles:'12000',initialRubles:'0',annualRatePercent:'0',months:12},fact:'monthly_addition',field:'monthlyAdditionRubles',unit:'money',value:'1000.00'},
  {input:{kind:'loan_capacity',monthlyPaymentRubles:'1000',annualRatePercent:'0',months:12},fact:'payment',field:'monthlyPaymentRubles',unit:'money',value:'1000.00'},
  {input:{kind:'real_return',netReturnPercent:'10',inflationPercent:'0'},fact:'return_percent',field:'percent',unit:'percent',value:'10.00'},
 ];
 for(const item of scenarios){
  const source:CompositionSection={key:'source',kind:'calculation',presentation:presentation as any,input:item.input};
  const calculation=calculateFinancial(item.input);if(calculation.kind==='loan')assert.fail('scenario');
  const outcome:CompositionResult={key:'source',kind:'calculation',result:calculation};
  const binding={field:item.field,step:'source',fact:item.fact};
  assert.ok(supportsCompositionBinding(source,binding,env.date));
  for(const field of ['availableRubles','initialRubles','annualRatePercent','newRatePercent'])assert.equal(supportsCompositionBinding(source,{...binding,field},env.date),false);
  if(item.unit!=='money')assert.equal(supportsCompositionBinding(source,{...binding,field:'baseRubles'},env.date),false);
  if(item.unit!=='count')assert.equal(supportsCompositionBinding(source,{...binding,field:'months'},env.date),false);
  const target=item.field==='months'?{calculator:'deposit',input:{principalRubles:'1000',annualRatePercent:'0',capitalization:true}}:
   item.field==='monthlyAdditionRubles'?{calculator:'goal_term',input:{targetRubles:'12000',initialRubles:'0',annualRatePercent:'0'}}:
   item.field==='monthlyPaymentRubles'?{calculator:'loan_term',input:{principalRubles:'12000',annualRatePercent:'0'}}:
   {calculator:'percentage',input:{baseRubles:'1000'}};
  const bound=resolveBoundCompositionInput({key:'next',kind:'bound_calculation',presentation:presentation as any,asOf:env.date,bindings:[binding],...target} as any,[source],[outcome]);
  assert.equal((bound.input as unknown as Record<string,unknown>)[item.field],item.value);
  assert.equal(bound.facts[0]?.unit,item.unit);
 }
});

const scheduleQuestion='Рассчитай аннуитетный кредит 900 рублей под 0% на 3 месяца. Рассчитай вклад 1000 рублей под 0% на 3 месяца с капитализацией и пополнением 100 рублей каждый месяц. С учетом рассчитанного графика кредита и вклада составь календарь денежных потоков: с 2027-01-01 по 2027-03-31, начальные ликвидные средства 1000 рублей, резерв 100 рублей, план частичный, график «Кредит» с 2027-01-31 в конце месяца, пополнения «Вклад» с 2027-01-31 в конце месяца, выплата «Закрытие» 2027-03-31 в конце месяца, дополнительный обязательный платеж «Аренда» 200 рублей 2027-02-01 подтвержден.';
const schedulePresentation={format:'auto' as const,detail:'normal' as const};
const scheduleInput={initialRubles:'1000',asOf:'2027-01-01',through:'2027-03-31',reserveRubles:'100',planCoverage:'partial',
 scheduleAnchors:[{step:'loan',fact:'payment_schedule',label:'Кредит',firstDate:'2027-01-31',dayRule:'end_of_month'},{step:'deposit',fact:'contribution_schedule',label:'Вклад',firstDate:'2027-01-31',dayRule:'end_of_month'},{step:'deposit',fact:'deposit_maturity',label:'Закрытие',firstDate:'2027-03-31',dayRule:'end_of_month'}],
 manualEntries:[{label:'Аренда',kind:'mandatory',certainty:'confirmed',amountRubles:'200',firstDate:'2027-02-01',repeat:'once'}]};
const scheduleBindings=[{field:'entries',step:'loan',fact:'payment_schedule'},{field:'entries',step:'deposit',fact:'contribution_schedule'},{field:'entries',step:'deposit',fact:'deposit_maturity'}];
const scheduleRaw=()=>envelope('report',{steps:[
 {key:'loan',after:[],bindings:[],intent:envelope('calculate',{calculator:'loan',edits:[edit('principalRubles','900','900 рублей'),edit('annualRatePercent','0','0%'),edit('months',3,'3 месяца'),edit('payment','annuity','аннуитетный')]})},
 {key:'deposit',after:[],bindings:[],intent:envelope('calculate',{calculator:'deposit',edits:[edit('principalRubles','1000','1000 рублей'),edit('annualRatePercent','0','0%'),edit('months',3,'3 месяца'),edit('capitalization',true,'с капитализацией'),edit('monthlyAdditionRubles','100','пополнением 100 рублей каждый месяц')]})},
 {key:'calendar',after:['loan','deposit'],bindings:scheduleBindings,intent:envelope('calculate',{calculator:'cashflow_calendar',edits:[
  edit('initialRubles','1000','начальные ликвидные средства 1000 рублей'),edit('asOf','2027-01-01','с 2027-01-01'),edit('through','2027-03-31','по 2027-03-31'),edit('reserveRubles','100','резерв 100 рублей'),edit('planCoverage','partial','план частичный'),
  edit('scheduleAnchors',scheduleInput.scheduleAnchors,'график «Кредит» с 2027-01-31 в конце месяца, пополнения «Вклад» с 2027-01-31 в конце месяца, выплата «Закрытие» 2027-03-31 в конце месяца'),
  edit('manualEntries',scheduleInput.manualEntries,'дополнительный обязательный платеж «Аренда» 200 рублей 2027-02-01 подтвержден')]})}
]});
test('calendar graph compiles multiple typed schedules, uses exact rows, keeps ordinary events and renders provenance',async()=>{
 const e={...env,question:scheduleQuestion},raw=scheduleRaw(),p=compileTask(emptyState(scope),e,raw).preparation;
 assert.equal(p.status,'ready',JSON.stringify(p));
 if(p.status!=='ready'||p.task.kind!=='composed_report')assert.fail('report');
 const out=await executeTask(p.task,{guard:async()=>{},read:async()=>assert.fail('unexpected read')});
 if(out.kind!=='composed_report'||out.sections[2]?.kind!=='bound_calculation')assert.fail(JSON.stringify(out));
 const r=out.sections[2].result;
 if(!('metrics'in r)||r.input.kind!=='cashflow_calendar'||!r.calendar)assert.fail('calendar');
 assert.equal(r.input.entries.length,8);
 assert.equal(r.calendar.rows.find(x=>x.date==='2027-02-28')?.mandatoryMinor,'30000');
 assert.equal(r.calendar.rows.find(x=>x.date==='2027-02-28')?.savingsMinor,'10000');
 assert.equal(r.calendar.rows.find(x=>x.date==='2027-03-31')?.conditionalIncomeMinor,'130000');
 assert.equal(r.metrics[0]!.value,'90000');assert.equal(r.metrics[3]!.value,'-40000');
 assert.equal(r.calendar.conservativeFirstShortageDate,'2027-03-31');
 assert.equal(r.calendar.conditionalFreeMinor,null);
 assert.deepEqual(out.sections[2].facts.map(f=>[f.ref,f.value]),[['s1.payment_schedule','3'],['s2.contribution_schedule','3'],['s2.deposit_maturity','1']]);
 assert.equal(r.input.scheduleAnchors,undefined);assert.equal(r.input.manualEntries,undefined);
 const stored=finishTask(p.state,e,p.task,out);assert.ok(stored.applied);
 const saved=stored.state.history.at(-1);assert.ok(saved?.kind==='composed_report'&&saved.calendar);
 assert.deepEqual(saved.calendar.input,r.input);
 const key=new Uint8Array(32).fill(3),restored=restoreNextSession(scope,sealNextSession(PrototypeSession.fromTrustedCheckpoint(scope,stored.state),key),key).snapshot();
 const q='Отмени в плане поток «Кредит»',follow=localCalculatorIntent(q,restored);assert.ok(follow);
 const changedEnv={...e,requestId:id(2050),question:q};
 const changed=compileTask(restored,changedEnv,follow).preparation;
 assert.equal(changed.status,'ready',JSON.stringify(changed));
 if(changed.status!=='ready'||changed.task.kind!=='calculation'||changed.task.input.kind!=='cashflow_calendar')assert.fail('calendar');
 assert.deepEqual(changed.task.input.entries,r.input.entries);assert.equal(changed.task.parent,saved.handle);
 const modified=calculateFinancial(changed.task.input);if(!('metrics'in modified)||!modified.calendar)assert.fail('calendar');
 assert.equal(modified.calendar.amendments?.cancelledEvents,3);assert.equal(modified.metrics[3]!.value,'50000');
 assert.equal(saved.calendar.input.amendments,undefined);
 const forged=structuredClone(out);if(forged.sections[2]?.kind!=='bound_calculation'||forged.sections[2].result.input.kind!=='cashflow_calendar')assert.fail('calendar');forged.sections[2].result.input.entries[0]!.amountRubles='1';
 assert.throws(()=>finishTask(p.state,e,p.task,forged),/TASK_RESULT_KIND_MISMATCH/);
 const answer=presentNextResult({status:'completed',outcome:out,replayed:false,understandingCalls:0,asOfRevision:e.dataRevision,historical:false},p.task);
 assert.equal(answer.report?.sections.length,3);assert.ok(answer.report?.narrative.some(n=>n.text.includes('Закрытие')));
 const pendingRaw=structuredClone(raw) as any;pendingRaw.parameters.steps[2].intent.parameters.edits=pendingRaw.parameters.steps[2].intent.parameters.edits.filter((e:any)=>e.field!=='scheduleAnchors');
 const pending=compileTask(emptyState(scope),e,pendingRaw).preparation;
 assert.equal(pending.status,'waiting');if(pending.status==='waiting')assert.ok(pending.missing.includes('scheduleAnchors'));
});
test('schedule transfer takes variable loan payments, actual prepayment and irregular contributions without treating account balances as cash',()=>{
 const loanInput={kind:'loan' as const,principalRubles:'900',annualRatePercent:'0',months:3,payment:'annuity' as const,prepayments:[{month:1,amountRubles:'300',strategy:'reduce_term' as const}]};
 const savingInput={kind:'savings_schedule' as const,initialRubles:'1000',annualRatePercent:'0',months:3,additions:[{month:2,amountRubles:'75'}]};
 const loan=calculateFinancial(loanInput),saving=calculateFinancial(savingInput);if(loan.kind!=='loan'||saving.kind==='loan')assert.fail('types');
 const previous:CompositionSection[]=[{key:'loan',kind:'loan',inputs:[loanInput],presentation:schedulePresentation},{key:'saving',kind:'calculation',input:savingInput,presentation:schedulePresentation}];
 const results:CompositionResult[]=[{key:'loan',kind:'loan',results:[loan]},{key:'saving',kind:'calculation',result:saving}];
 const section={key:'calendar',kind:'bound_calculation' as const,calculator:'cashflow_calendar' as const,asOf:env.date,presentation:schedulePresentation,bindings:[{field:'entries',step:'loan',fact:'payment_schedule'},{field:'entries',step:'saving',fact:'contribution_schedule'}],input:{...scheduleInput,manualEntries:[],scheduleAnchors:[{step:'loan',fact:'payment_schedule',label:'Кредит',firstDate:'2027-01-31',dayRule:'anchor'},{step:'saving',fact:'contribution_schedule',label:'Накопления',firstDate:'2027-01-31',dayRule:'anchor'}]}};
 const resolved=resolveBoundCompositionInput(section,previous,results);if(resolved.input.kind!=='cashflow_calendar')assert.fail('calendar');
 assert.deepEqual(resolved.input.entries.map(e=>[e.firstDate,e.kind,e.amountRubles]),[['2027-01-31','mandatory','600.00'],['2027-02-28','mandatory','300.00'],['2027-02-28','savings','75.00']]);
 const forged=structuredClone(results);if(forged[0]?.kind!=='loan')assert.fail('loan');forged[0].results[0]!.rows[0]!.extraMinor='99999';
 assert.throws(()=>resolveBoundCompositionInput(section,previous,forged),/TASK_COMPOSITION_FACT_UNAVAILABLE/);
 for(const patch of [{scheduleAnchors:[]},{scheduleAnchors:section.input.scheduleAnchors.map(a=>({...a,label:'same'}))},{scheduleAnchors:section.input.scheduleAnchors.map(a=>({...a,firstDate:'2027-04-01'}))},{manualEntries:[{label:'Кредит',kind:'mandatory',certainty:'confirmed',amountRubles:'10',firstDate:'2027-01-01',repeat:'once'}]}])
  assert.throws(()=>resolveBoundCompositionInput({...section,input:{...section.input,...patch}},previous,results),/TASK_COMPOSITION_VALUE_INVALID/);
 assert.equal(supportsCompositionBinding(previous[1]!,{field:'entries',step:'saving',fact:'payment_schedule'},env.date),false);
 assert.equal(supportsCompositionBinding(previous[0]!,{field:'baseRubles',step:'loan',fact:'payment_schedule'},env.date),false);
 assert.throws(()=>calculateFinancial({kind:'cashflow_calendar',...section.input,entries:[]}),/CALCULATOR_INPUT_INVALID/);
});
test('both calendar schedule binding schema and explicit dates are exposed in dependent understanding',()=>{
 const input:ProviderInput={version:workflowPrototypeVersion,question:scheduleQuestion,date:env.date,context:taskProjection(emptyState(scope))};
 const call=nextUnderstandingCall(input),props=(call.schema as any).anyOf[0].properties.intent.anyOf.find((a:any)=>a.properties.action.enum[0]==='report')?.properties.parameters.properties.steps.items.properties;
 assert.ok(props?.bindings.items.properties.field.enum.includes('entries'));
 assert.ok(props?.bindings.items.properties.fact.enum.includes('payment_schedule'));
 assert.ok(props?.bindings.items.properties.fact.enum.includes('deposit_opening'));
 assert.match(call.prompt,/funding/u);
 assert.match(call.prompt,/scheduleAnchors/u);
 assert.deepEqual(nextUnderstandingCall(input,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(call)}),call);
});

test('unique stored calendar supports repeated explicit cancellations without rewriting original events or independent edits',()=>{
 const input={kind:'cashflow_calendar' as const,initialRubles:'500',asOf:'2027-01-01',through:'2027-01-31',reserveRubles:'100',planCoverage:'partial' as const,entries:[
  {label:'Rent',kind:'mandatory' as const,certainty:'confirmed' as const,firstDate:'2027-01-10',amountRubles:'100',repeat:'once' as const},
  {label:'Rent',kind:'mandatory' as const,certainty:'confirmed' as const,firstDate:'2027-01-20',amountRubles:'100',repeat:'once' as const},
  {label:'Bonus',kind:'income' as const,certainty:'conditional' as const,firstDate:'2027-01-15',amountRubles:'300',repeat:'once' as const}],
 amendments:[{op:'change' as const,label:'Rent',kind:'mandatory' as const,from:'2027-01-10',through:'2027-01-10',amountRubles:'150'},{op:'change' as const,label:'Bonus',kind:'income' as const,from:'2027-01-15',through:'2027-01-15',remainingPercent:'50'}]};
 const state=emptyState(scope);state.history=[{kind:'composed_report',handle:'t1',requestId:id(2051),dataRevision:env.dataRevision,count:3,calendar:{section:3,input}}];state.active='t1';
 const q='Отмени в плане поток «Rent»',intent=localCalculatorIntent(q,state);assert.ok(intent);
 const next=compileTask(state,{...env,requestId:id(2052),question:q},intent).preparation;
 if(next.status!=='ready'||next.task.kind!=='calculation'||next.task.input.kind!=='cashflow_calendar')assert.fail('calendar');
 assert.deepEqual(next.task.input.entries,input.entries);
 assert.deepEqual(next.task.input.amendments,[input.amendments[1],{op:'cancel',label:'Rent',kind:'mandatory',from:'2027-01-01',through:'2027-01-31'}]);
 const noCalendar=structuredClone(state);const report=noCalendar.history[0];if(report?.kind!=='composed_report')assert.fail('report');delete report.calendar;
 assert.equal(localCalculatorIntent(q,noCalendar),null);
});


test('saved graph correction restores exact source edges, recomputes descendants, preserves independent sections and supports authenticated retry',async()=>{
 const {localReportRevision}=await import('../../../packages/analyzer/src/next/composition-revision.ts');
 const raw=structuredClone(chained) as any;raw.parameters.steps.push({key:'other',after:[],bindings:[],intent:envelope('calculate',{calculator:'percentage',edits:[edit('baseRubles','1000','1000 рублей'),edit('percent','10','10%')]})});
 const opening={...chain,question:chain.question+' Посчитай 10% от 1000 рублей.'};
 const {session,reply}=await run({scenario:{env:opening,raw}});
 assert.equal(reply.result.status,'completed',JSON.stringify(reply.result));
 const initial=session.snapshot(),last=initial.history.at(-1);assert.ok(last?.kind==='composed_report'&&last.graph);
 const key=new Uint8Array(32).fill(7),restored=restoreNextSession(scope,sealNextSession(session,key),key);
 const text='В разделе 2: запас 3 месяца',e={...opening,requestId:id(2097),question:text};
 const intent=localReportRevision(restored.snapshot(),text);assert.ok(intent);
 const p=compileTask(restored.snapshot(),e,intent).preparation;assert.ok(p.status==='ready'&&p.task.kind==='composed_report');
 assert.deepEqual(p.task.revisionInfo,{mode:'edit',edited:[2],affected:[2,3],refreshed:false});
 assert.deepEqual(p.task.sections[0],last.graph.sections[0]);assert.deepEqual(p.task.sections[3],last.graph.sections[3]);
 const journal:AssistantJournal={receipt:{fingerprint:'b'.repeat(64),calls:[]},async persist(){},async reserve(){assert.fail('provider reservation');},async settle(){assert.fail('provider settlement');}};
 const revised=await executeNextTurn(restored,e,()=>assert.fail('model selected'),journal,async()=>{},async()=>assert.fail('separate read'),'allow',{
 readGraph:async(run,_version,onRead)=>run(async q=>{const result=readResult(q);onRead({answer:{registryVersion,mode:'deterministic',text:'Отчёт',query:q.query,result},dependencyIds:rows.map(r=>r.id)});return result;})});
 assert.equal(revised.result.status,'completed',JSON.stringify(revised.result));assert.equal(revised.result.understandingCalls,0);
 const updatedReserve=revised.answer.report?.sections[1]?.calculation,updatedShare=revised.answer.report?.sections[2]?.calculation;
 assert.ok(updatedReserve?.kind==='reserve'&&updatedShare?.kind==='percentage');
 assert.equal(updatedReserve.metrics[0]?.value,'43200');assert.equal(updatedShare.metrics[1]?.value,'10800');
 assert.deepEqual(revised.answer.report?.sections[3]?.calculation,reply.answer.report?.sections[3]?.calculation);assert.deepEqual(revised.dependencyIds,rows.map(r=>r.id));
 assert.deepEqual(restored.snapshot().history[0],initial.history[0]);
 const corrected=restored.snapshot(),q='В разделе 2: запас 4 месяца',env2={...e,requestId:id(2098),question:q};
 const candidate=localReportRevision(corrected,q);assert.ok(candidate);
 const input:ProviderInput={version:workflowPrototypeVersion,question:q,date:e.date,context:taskProjection(corrected,q)},call=nextUnderstandingCall(input);
 const {assertClosedSchema}=await import('../../../packages/analyzer/src/closed-schema.ts');
 assert.doesNotThrow(()=>assertClosedSchema({relevance:'financial',intent:candidate},call.schema));
 assert.deepEqual(nextUnderstandingCall(input,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(call)}),call);
 const forged=structuredClone(candidate) as any;forged.parameters.steps[0].key='other';assert.equal(compileTask(corrected,env2,forged).preparation.status,'unsupported');
 const bound=structuredClone(candidate) as any;bound.parameters.steps[0].intent.parameters.edits=[edit('monthlyExpensesRubles','99',q)];assert.equal(compileTask(corrected,env2,bound).preparation.status,'unsupported');
 assert.equal(compileTask(corrected,{...env2,accessRevision:'2'},candidate).preparation.status,'unsupported');
 const refresh=compileTask(corrected,{...env2,dataRevision:'2'},candidate).preparation;assert.ok(refresh.status==='ready'&&refresh.task.kind==='composed_report'&&refresh.task.revisionInfo?.refreshed);
 assert.deepEqual(refresh.task.revisionInfo.affected,[1,2,3,4]);
 const retryQ='Повтори составной расчёт',retry=localReportRevision(corrected,retryQ);assert.ok(retry);
 const next=compileTask(corrected,{...e,requestId:id(2099),question:retryQ},retry).preparation;assert.ok(next.status==='ready'&&next.task.kind==='composed_report');
 assert.deepEqual(next.task.revisionInfo?.affected,[1,2,3,4]);
});

test('retry a partially failed graph refreshes the entire guarded snapshot, not an old zero or a guessed fact',async()=>{
 const {localReportRevision}=await import('../../../packages/analyzer/src/next/composition-revision.ts');
 const {session,reply}=await run({empty:true,chained:true});
 assert.equal(reply.result.status,'completed');assert.equal(reply.answer.report?.sections[1]?.error?.code,'TASK_COMPOSITION_FACT_UNAVAILABLE');
 const state=session.snapshot(),q='Повтори нерассчитанные разделы',next={...chain,requestId:id(2100),question:q,dataRevision:'2'};
 const intent=localReportRevision(state,q);assert.ok(intent);
 const p=compileTask(state,next,intent).preparation;assert.ok(p.status==='ready'&&p.task.kind==='composed_report');
 assert.deepEqual(p.task.revisionInfo?.affected,[1,2,3]);
 const result=await executeTask(p.task,{guard:async()=>{},read:async()=>assert.fail('read graph'),readGraph:async run=>run(async q=>readResult(q))});
 assert.ok(result.kind==='composed_report'&&result.sections.every(s=>s.kind!=='error'));
 assert.equal(finishTask(p.state,next,p.task,result).state.history.length,2);
});

test('multi-section correction is atomic, keeps unedited fields and exact read scope, and refuses quoted target swaps',async()=>{
 const {session}=await run({chained:true}),state=session.snapshot();
 const first='В разделе 1: период с 1 октября по 30 ноября 2025 года',second='В разделе 3: процент 50%',q=first+'; '+second;
 const e={...chain,requestId:id(2111),question:q};
 const revised={...envelope('report',{revision:'edit',steps:[
  {key:'ledger',sourceQuote:first,after:[],bindings:[],intent:envelope('read',{metric:null,grouping:null,comparison:null,conditions:[{field:'period',op:'set',expression:'с 1 октября по 30 ноября 2025 года'}],options:{}})},
  {key:'share',sourceQuote:second,after:[],bindings:[],intent:envelope('calculate',{calculator:'percentage',edits:[edit('percent','50','50%')]})}
 ]}),binding:{mode:'continue',conditions:'pin'}};
 const p=compileTask(state,e,revised).preparation;assert.ok(p.status==='ready'&&p.task.kind==='composed_report',JSON.stringify(p));
 const [ledger,reserve,share]=p.task.sections;
 assert.ok(ledger?.kind==='read'&&reserve?.kind==='bound_calculation'&&share?.kind==='bound_calculation');
 assert.equal(ledger.query.filter.from,'2025-10-01');assert.equal(ledger.query.filter.through,'2025-11-30');
 assert.deepEqual(ledger.query.filter.accountIds,[account]);assert.equal(reserve.input.reserveMonths,6);assert.equal(share.input.percent,'50');
 assert.deepEqual(p.task.revisionInfo?.edited,[1,3]);assert.deepEqual(p.task.revisionInfo?.affected,[1,2,3]);
 const {assertClosedSchema}=await import('../../../packages/analyzer/src/closed-schema.ts');
 const input:ProviderInput={version:workflowPrototypeVersion,question:q,date:e.date,context:taskProjection(state,q)};
 assert.doesNotThrow(()=>assertClosedSchema({relevance:'financial',intent:revised},nextUnderstandingCall(input).schema));
 const wrong=structuredClone(revised) as any;wrong.parameters.steps[0].sourceQuote=second;wrong.parameters.steps[1].sourceQuote=first;
 assert.equal(compileTask(state,e,wrong).preparation.status,'unsupported');
 const moved=structuredClone(revised) as any;moved.parameters.steps[1].intent.parameters.edits[0].quote='1 октября';
 assert.equal(compileTask(state,e,moved).preparation.status,'unsupported');
 assert.deepEqual(session.snapshot(),state);
});

test('revision targeting resolves inflected ordinals anywhere, unique named tools, and refuses duplicate names or mixed targets',async()=>{
 const {session}=await run({chained:true}),state=session.snapshot(),last=state.history.at(-1);
 assert.ok(last?.kind==='composed_report'&&last.graph);
 const {resolveRevisionSection,localReportRevision}=await import('../../../packages/analyzer/src/next/composition-revision.ts');
 for(const q of ['Поменяй запас во втором разделе на 3 месяца','Установи запас в разделе № 2 равным 3 месяцам','Исправь финансовую подушку: запас 3 месяца']){
  const target=resolveRevisionSection(q,last.graph);assert.equal(target?.index,1,q);
  const raw={...envelope('report',{revision:'edit',steps:[{key:'reserve',sourceQuote:q,after:[],bindings:[],intent:envelope('calculate',{calculator:'reserve',edits:[edit('reserveMonths',3,q.includes('месяцам')?'3 месяцам':'3 месяца')]})}]}),binding:{mode:'continue',conditions:'pin'}};
  const e={...chain,requestId:id(2112),question:q},p=compileTask(state,e,raw).preparation;assert.ok(p.status==='ready'&&p.task.kind==='composed_report',q);
  const input:ProviderInput={version:workflowPrototypeVersion,question:q,date:e.date,context:taskProjection(state,q)},c=nextUnderstandingCall(input);
  const {assertClosedSchema}=await import('../../../packages/analyzer/src/closed-schema.ts');assert.doesNotThrow(()=>assertClosedSchema({relevance:'financial',intent:raw},c.schema),q);
 }
 const multi='В разделе 2: запас 3 месяца; В разделе 3: процент 50%';
 const local=localReportRevision(state,multi);assert.ok(local?.action==='report'&&local.parameters.steps.length===2);
 assert.equal(compileTask(state,{...chain,requestId:id(2113),question:multi},local).preparation.status,'ready');
 assert.equal(resolveRevisionSection('Измени раздел 2 и раздел 3',last.graph),null);
 assert.equal(resolveRevisionSection('Измени финансовую подушку',{...last.graph,sections:[...last.graph.sections,last.graph.sections[1]!]}),null);
 assert.equal(resolveRevisionSection('Измени категорию «раздел 2»',last.graph),null);
});

test('entirely failed domain graph retains its authenticated inputs and can be corrected without inventing results',async()=>{
 const p=compileTask(emptyState(scope),chain,chained).preparation;
 if(p.status!=='ready'||p.task.kind!=='composed_report')assert.fail('report');
 const sections:CompositionSection[]=[
  {kind:'calculation',key:'credit',presentation:p.task.presentation,input:{kind:'loan_term',principalRubles:'100000',annualRatePercent:'12',monthlyPaymentRubles:'1'}},
  {kind:'calculation',key:'goal',presentation:p.task.presentation,input:{kind:'goal_term',targetRubles:'1000',initialRubles:'0',monthlyAdditionRubles:'0',annualRatePercent:'0'}},
 ];
 const task={...p.task,sections};
 await assert.rejects(()=>executeTask(task,{guard:async()=>{},read:async()=>assert.fail('unexpected read')}),/CALCULATOR_PAYMENT_BELOW_INTEREST/);
 const saved=finishTask(p.state,chain,task,{kind:'failed',code:'CALCULATOR_PAYMENT_BELOW_INTEREST'}).state;
 assert.equal(saved.history.length,0);assert.deepEqual(saved.failedComposition?.graph.sections,sections);
 const {localReportRevision}=await import('../../../packages/analyzer/src/next/composition-revision.ts');
 const q='Повтори составной расчёт',retry=localReportRevision(saved,q);assert.ok(retry);
 const repeated=compileTask(saved,{...chain,requestId:id(2114),question:q},retry).preparation;
 assert.ok(repeated.status==='ready'&&repeated.task.kind==='composed_report');
 assert.deepEqual(repeated.task.revisionInfo?.affected,[1,2]);
 const a='В разделе 1: ежемесячный платёж 10000 рублей',b='В разделе 2: ежемесячное пополнение 100 рублей',question=a+'; '+b;
 const correction={...envelope('report',{revision:'edit',steps:[
  {key:'credit',sourceQuote:a,after:[],bindings:[],intent:envelope('calculate',{calculator:'loan_term',edits:[edit('monthlyPaymentRubles','10000','10000 рублей')]})},
  {key:'goal',sourceQuote:b,after:[],bindings:[],intent:envelope('calculate',{calculator:'goal_term',edits:[edit('monthlyAdditionRubles','100','100 рублей')]})}
 ]}),binding:{mode:'continue',conditions:'pin'}};
 const next={...chain,requestId:id(2115),question},ready=compileTask(saved,next,correction).preparation;
 assert.ok(ready.status==='ready'&&ready.task.kind==='composed_report',JSON.stringify(ready));
 const out=await executeTask(ready.task,{guard:async()=>{},read:async()=>assert.fail('unexpected read')});
 assert.ok(out.kind==='composed_report'&&out.sections.every(s=>s.kind!=='error'));
 const finished=finishTask(ready.state,next,ready.task,out).state;
 assert.equal(finished.history.length,1);assert.equal(finished.failedComposition,undefined);
 const denied=finishTask(p.state,chain,task,{kind:'failed',code:'TASK_ACCESS_DENIED'}).state;
 assert.equal(denied.failedComposition,undefined);
});

test('legal and contractual numbered clauses never route a standalone financial request into graph revision',async()=>{
 const {revisionOrdinals,reportRevisionSignal}=await import('../../../packages/analyzer/src/next/composition-revision.ts');
 for(const q of ['Теперь прочая налоговая база по пункту 6 статьи 210 0 рублей','Учитывай пункт 2 договора','Налог по пункту № 5 статьи 214','Рассчитай сумму по пункту 3.2 положения','Платёж по разделу 4 договора']){
  assert.deepEqual(revisionOrdinals(q),[],q);assert.equal(reportRevisionSignal(q),false,q);
 }
 assert.deepEqual(revisionOrdinals('В разделе № 2: налог по пункту 6 статьи 210'),[1]);
 assert.deepEqual(revisionOrdinals('Измени пункт 3: платёж 100 рублей'),[2]);
});

test('a calendar month with no observed rows cannot silently become zero in a dependent reserve',async()=>{
 const compiled=compileTask(emptyState(scope),env,candidate).preparation;
 if(compiled.status!=='ready'||compiled.task.kind!=='composed_report')assert.fail('report');
 const out=await executeTask(compiled.task,{guard:async()=>{},read:async()=>assert.fail('graph only'),readGraph:run=>run(async q=>{
  const result=readResult(q);
  result.monthlyObservations=[{month:'2025-09',count:result.operationCount}];return result;
 })});
 assert.equal(out.kind,'composed_report');if(out.kind!=='composed_report')assert.fail();
 assert.deepEqual(out.sections[1],{key:'reserve',kind:'error',code:'TASK_COMPOSITION_FACT_UNAVAILABLE'});
});

test('graph adapter cannot substitute or bypass independently executed sections',async()=>{
 const p=compileTask(emptyState(scope),chain,chained).preparation;
 if(p.status!=='ready'||p.task.kind!=='composed_report')assert.fail('report');
 const guard=async()=>{},read=async()=>assert.fail('separate read');
 const valid=await executeTask(p.task,{guard,read,readGraph:run=>run(async q=>readResult(q))});
 if(valid.kind!=='composed_report')assert.fail('outcome');
 await assert.rejects(executeTask(p.task,{guard,read,readGraph:async()=>valid.sections}),/TASK_RESULT_KIND_MISMATCH/);
 await assert.rejects(executeTask(p.task,{guard,read,readGraph:async run=>{
  const sections=await run(async q=>readResult(q));
  const derived=sections.find(s=>s.kind==='bound_calculation');
  if(!derived||derived.kind!=='bound_calculation'||!('metrics'in derived.result))assert.fail('derived');
  derived.result.metrics[0]!.value='1';
  return sections;
 }}),/TASK_RESULT_KIND_MISMATCH/);
});
test('read result rejects changed comparison dates and non-temporal scope',()=>{
 const p=compileTask(emptyState(scope),env,candidate).preparation;
 if(p.status!=='ready'||p.task.kind!=='composed_report'||p.task.sections[0]?.kind!=='read')assert.fail('report');
 const query={...p.task.sections[0].query,comparison:'previous_month' as const};
 const result=readResult({query,presentation:{format:'auto',detail:'normal'}});
 assert.equal(compositionReadError(query,result),null);
 assert.throws(()=>compositionReadError(query,{...result,comparisonFilter:{...result.comparisonFilter!,from:'2020-01-01'}}),/TASK_RESULT_KIND_MISMATCH/);
 assert.throws(()=>compositionReadError(query,{...result,filter:{...result.filter,accountIds:[]}}),/TASK_RESULT_KIND_MISMATCH/);
});


test('a period total and its percentage remain a one-time sum; a monthly rate cannot become principal through percentages',()=>{
 const p=compileTask(emptyState(scope),env,candidate).preparation;
 if(p.status!=='ready'||p.task.kind!=='composed_report'||p.task.sections[0]?.kind!=='read')assert.fail('read');
 const ledger:Extract<CompositionSection,{kind:'read'}>={...p.task.sections[0],query:{...p.task.sections[0].query,filter:{...p.task.sections[0].query.filter,from:'2025-10-01',through:'2025-10-31'}}};
 const r=readResult({query:ledger.query,presentation:ledger.presentation,monthlyEvidence:true});
 const first:CompositionResult={kind:'read',key:ledger.key,result:r};
 const deposit=(step:string,fact:string)=>({key:'deposit',kind:'bound_calculation' as const,calculator:'deposit' as const,asOf:env.date,presentation:ledger.presentation,input:{annualRatePercent:'0',months:12,capitalization:true},bindings:[{field:'principalRubles',step,fact}]});
 const share=(key:string,step:string,fact:string)=>({key,kind:'bound_calculation' as const,calculator:'percentage' as const,asOf:env.date,presentation:ledger.presentation,input:{percent:'100'},bindings:[{field:'baseRubles',step,fact}]});
 const direct=resolveBoundCompositionInput(deposit(ledger.key,'total'),[ledger],[first]);
 assert.equal(direct.facts[0]?.flowRole,'period_total');assert.equal(direct.facts[0]?.periodMonths,1);
 for(const source of ['total','monthly_average'] as const){
  const s=share('share',ledger.key,source),resolved=resolveBoundCompositionInput(s,[ledger],[first]);
  const actual=calculateFinancial(resolved.input);if(actual.kind==='loan')assert.fail('percentage');
  const sr:CompositionResult={key:s.key,kind:'bound_calculation',result:actual,facts:resolved.facts};
  const s2=share('share2',s.key,'share'),second=resolveBoundCompositionInput(s2,[ledger,s],[first,sr]);
  const actual2=calculateFinancial(second.input);if(actual2.kind==='loan')assert.fail('percentage');
  const sr2:CompositionResult={key:s2.key,kind:'bound_calculation',result:actual2,facts:second.facts};
  if(source==='total'){
   const next=resolveBoundCompositionInput(deposit(s2.key,'share'),[ledger,s,s2],[first,sr,sr2]);
   assert.deepEqual(next.input,direct.input);assert.equal(next.facts[0]?.flowRole,'period_total');
  }else assert.throws(()=>resolveBoundCompositionInput(deposit(s2.key,'share'),[ledger,s,s2],[first,sr,sr2]),/TASK_COMPOSITION_FACT_UNAVAILABLE/);
 }
});

test('new deposit opening is a separate outflow and maturity must match the funded term',async()=>{
 const e={...env,question:scheduleQuestion},p=compileTask(emptyState(scope),e,scheduleRaw()).preparation;
 if(p.status!=='ready'||p.task.kind!=='composed_report')assert.fail('report');
 const out=await executeTask(p.task,{guard:async()=>{},read:async()=>assert.fail('unexpected read')});
 if(out.kind!=='composed_report')assert.fail('report');
 const previous=p.task.sections.slice(0,2),results=out.sections.slice(0,2);
 const section=p.task.sections[2];if(section?.kind!=='bound_calculation')assert.fail('calendar');
 const anchors=structuredClone(scheduleInput.scheduleAnchors).map(a=>a.fact==='deposit_maturity'?{...a,funding:'new_opening'}:a);
 const opening={step:'deposit',fact:'deposit_opening',label:'Открытие',firstDate:'2027-01-01',dayRule:'anchor'};
 const next={...section,bindings:[...section.bindings,{field:'entries',step:'deposit',fact:'deposit_opening'}],input:{...section.input,scheduleAnchors:[...anchors,opening]}};
 // Exercise the runtime intent parser and the full compiler, not only the resolver.
 const raw=structuredClone(scheduleRaw()) as any;
 const wording='график «Кредит» с 2027-01-31 в конце месяца, пополнения «Вклад» с 2027-01-31 в конце месяца, выплата «Закрытие» 2027-03-31 в конце месяца';
 const explicit=wording+', вклад открывается в плане, первоначальный взнос «Открытие» 2027-01-01, фиксированный день';
 raw.parameters.steps[2].bindings=next.bindings;
 raw.parameters.steps[2].intent.parameters.edits=raw.parameters.steps[2].intent.parameters.edits.map((x:any)=>x.field==='scheduleAnchors'?edit('scheduleAnchors',[...anchors,opening],explicit):x);
 const compiled=compileTask(emptyState(scope),{...e,question:scheduleQuestion.replace(wording,explicit)},raw).preparation;
 assert.equal(compiled.status,'ready',JSON.stringify(compiled));
 if(compiled.status!=='ready'||compiled.task.kind!=='composed_report')assert.fail('compiled funding');
 const complete=await executeTask(compiled.task,{guard:async()=>{},read:async()=>assert.fail('unexpected read')});
 if(complete.kind!=='composed_report'||complete.sections[2]?.kind!=='bound_calculation')assert.fail('funded calendar');
 assert.ok('metrics'in complete.sections[2].result);
 assert.equal(complete.sections[2].result.metrics[0]!.value,'-10000');
 const resolved=resolveBoundCompositionInput(next,previous,results);
 const r=calculateFinancial(resolved.input);if(!('metrics'in r)||!r.calendar)assert.fail('calendar');
 assert.equal(r.metrics[0]!.value,'-10000');assert.equal(r.calendar.rows[0]!.savingsMinor,'100000');
 for(const wrong of [{...opening,firstDate:'2027-02-01'},{...opening,firstDate:'2027-01-15'}]){
  assert.throws(()=>resolveBoundCompositionInput({...next,input:{...next.input,scheduleAnchors:[...anchors,wrong]}},previous,results));
 }
 assert.throws(()=>resolveBoundCompositionInput({...next,bindings:section.bindings,input:{...next.input,scheduleAnchors:anchors}},previous,results));
});


test('eight independent calculations keep every section and reject an over-limit or truncated graph',async()=>{
 const clauses=Array.from({length:8},(_,i)=>'Посчитай 10% от '+(1000+i*100)+' рублей.');
 const question=clauses.join(' '),e={...env,question};
 const {proveLocalComposition}=await import('../src/analyzer-next-verification.ts');
 const proof=proveLocalComposition(emptyState(scope),e);
 assert.ok(proof);
 const p=proof.compiled.preparation;
 if(p.status!=='ready'||p.task.kind!=='composed_report')assert.fail('eight sections');
 const out=await executeTask(p.task,{guard:async()=>{},read:async()=>assert.fail('read')});
 if(out.kind!=='composed_report')assert.fail('report');
 assert.equal(out.sections.length,8);
 for(const [i,s] of out.sections.entries()){
  if(s.kind!=='calculation'||!('metrics'in s.result))assert.fail('calculation');
  assert.equal(s.result.metrics[1]!.value,String(10000+i*1000));
 }
 assert.equal(presentNextResult({status:'completed',outcome:out,replayed:false,understandingCalls:0,asOfRevision:e.dataRevision,historical:false},p.task).report?.sections.length,8);
 const short=structuredClone(proof.intent);
 if(short.action!=='report')assert.fail('report');
 short.parameters.steps.pop();
 assert.notEqual(compileTask(emptyState(scope),e,short).preparation.status,'ready');
 const overflow=compileTask(emptyState(scope),{...e,question:question+' Посчитай 10% от 2000 рублей.'},proof.intent).preparation;
 assert.equal(overflow.status,'unsupported');if(overflow.status==='unsupported')assert.equal(overflow.code,'TASK_COMPOSITION_LIMIT');
 const input:ProviderInput={version:workflowPrototypeVersion,question,date:env.date,context:taskProjection(emptyState(scope))};
 const call=nextUnderstandingCall(input);
 assert.match(call.prompt,/до 8 самостоятельных разделов/u);
 assert.deepEqual(nextUnderstandingCall(input,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(call)}),call);
});


test('structural recovery recognizes read-only compositions but not writes or parameter fragments',async()=>{
 const {readOnlyCompositionEvidence,mayRecoverInterpretation,requiresIndependentStrongInterpretation,assessInterpretation}=await import('../src/analyzer-next-routing.ts');
 const q='Покажи расходы за октябрь 2025 года. Рассчитай вклад 10000 рублей под 10% на 12 месяцев. Посчитай 20% от 1500 рублей. Покажи доходы за сентябрь 2025 года.';
 const st=emptyState(scope);
 assert.equal(readOnlyCompositionEvidence(q)?.clauses.length,4);
 assert.equal(requiresIndependentStrongInterpretation(q),true);
 assert.equal(mayRecoverInterpretation(st,{...env,question:q}),true);
 assert.deepEqual(assessInterpretation({relevance:'financial',intent:{}},st,{...env,question:q}),{failure:'invalid_wire',eligible:true});
 assert.equal(readOnlyCompositionEvidence(q+' Удали операции.'),null);
 assert.equal(mayRecoverInterpretation(st,{...env,question:q+' Удали операции.'}),false);
 assert.equal(readOnlyCompositionEvidence('Рассчитай вклад 10000 рублей. Ставка 10%. Срок 12 месяцев.'),null);
 assert.equal(requiresIndependentStrongInterpretation('Посчитай 10% от 100 рублей. Посчитай 20% от 200 рублей.'),false);
 const pending=compileTask(st,env,candidate).preparation;
 const blocked={...st,failure:'TASK_RESULT_STALE'};
 assert.equal(mayRecoverInterpretation(blocked,{...env,question:q}),false);
 assert.equal(assessInterpretation({relevance:'ambiguous',intent:null},st,{...env,question:q}).eligible,false);
 assert.ok(pending);
});


test('lost independent action cannot execute even with a syntactically valid single result',async()=>{
 const {assessInterpretation,recoveryResultAllowed}=await import('../src/analyzer-next-routing.ts');
 const q='Покажи расходы за октябрь 2025 года. Посчитай 20% от 1500 рублей.',e={...env,question:q};
 const only=envelope('calculate',{calculator:'percentage',edits:[edit('baseRubles','1500','1500 рублей'),edit('percent','20','20%')]});
 const p=compileTask(emptyState(scope),e,only);
 assert.equal(p.preparation.status,'unsupported');
 assert.deepEqual(assessInterpretation({relevance:'financial',intent:only},emptyState(scope),e),{failure:'missing_evidence',detail:'composition_coverage',eligible:true});
 assert.equal(recoveryResultAllowed({...p.intent,action:'interface'} as any,p),false);
 assert.equal(recoveryResultAllowed(null,null),true);
 assert.equal(recoveryResultAllowed(p.intent,p),true);
});

test('complete independent reads are executed on server regardless of weak provider readiness',async()=>{
 const e={...env,question:'Сколько я потратил за октябрь 2025 года? Сколько я потратил за сентябрь 2025 года?'};
 const {proveIndependentReadComposition,independentlyVerifiedComposition}=await import('../src/analyzer-next-verification.ts');
 const state=emptyState(scope),proof=proveIndependentReadComposition(state,e);assert.ok(proof);
 assert.equal(independentlyVerifiedComposition(state,e,proof.compiled),true);
 const altered=structuredClone(proof.compiled);
 if(altered.preparation.status!=='ready'||altered.preparation.task.kind!=='read_report')assert.fail('read report');
 altered.preparation.task.queries.reverse();
 assert.equal(independentlyVerifiedComposition(state,e,altered),false);
 const journal:AssistantJournal={receipt:{fingerprint:'c'.repeat(64),calls:[]},async persist(){},async reserve(){assert.fail('reservation');},async settle(){assert.fail('settlement');}};
 for(const weakReady of [false,true]){
  const response=await executeNextTurn(new PrototypeSession(scope),e,()=>assert.fail('weak model'),journal,async()=>{},async()=>assert.fail('single read'),'allow',{
   weakReady,strong:()=>assert.fail('strong model'),readReport:async queries=>queries.map(q=>({answer:{registryVersion,mode:'deterministic',text:'Отчёт',query:q.query,result:readResult(q)},dependencyIds:[]}))
  });
  assert.equal(response.result.status,'completed',JSON.stringify(response.result));assert.equal(response.result.understandingCalls,0);
  assert.equal(response.answer.report?.sections.length,2);assert.equal(journal.receipt.calls.length,0);
 }
});


test('extended graph can reference section six, restore a checkpoint and edit only its dependent branch',async()=>{
 const clauses=Array.from({length:6},(_,i)=>'Посчитай 10% от '+(1000+i*100)+' рублей.');
 const question=clauses.join(' ')+' Рассчитай процент от суммы: сумма из раздела 6 (доля), процент 50%. Посчитай 5% от 100 рублей.';
 const e={...env,question};
 const {proveLocalComposition}=await import('../src/analyzer-next-verification.ts');
 const proof=proveLocalComposition(emptyState(scope),e);assert.ok(proof);
 const p=proof.compiled.preparation;
 if(p.status!=='ready'||p.task.kind!=='composed_report')assert.fail('eight sections');
 const out=await executeTask(p.task,{guard:async()=>{},read:async()=>assert.fail('read')});
 if(out.kind!=='composed_report'||out.sections[6]?.kind!=='bound_calculation'||!('metrics'in out.sections[6].result))assert.fail('dependency');
 assert.equal(out.sections[6].result.metrics[1]!.value,'7500');
 const stored=finishTask(p.state,e,p.task,out);assert.ok(stored.applied);
 const key=new Uint8Array(32).fill(11),restored=restoreNextSession(scope,sealNextSession(PrototypeSession.fromTrustedCheckpoint(scope,stored.state),key),key).snapshot();
 const {localReportRevision}=await import('../../../packages/analyzer/src/next/composition-revision.ts');
 const correction='В разделе 6: процент 20%',intent=localReportRevision(restored,correction);assert.ok(intent);
 const next=compileTask(restored,{...e,requestId:id(2500),question:correction},intent).preparation;
 if(next.status!=='ready'||next.task.kind!=='composed_report')assert.fail('revision');
 assert.deepEqual(next.task.revisionInfo?.affected,[6,7]);
 const recalculated=await executeTask(next.task,{guard:async()=>{},read:async()=>assert.fail('read')});
 if(recalculated.kind!=='composed_report'||recalculated.sections[6]?.kind!=='bound_calculation'||!('metrics'in recalculated.sections[6].result))assert.fail('dependent recalculation');
 assert.equal(recalculated.sections[6].result.metrics[1]!.value,'15000');assert.deepEqual(recalculated.sections[7],out.sections[7]);
});

test('fresh extended graph does not inherit pending calculation and historical weak/strong wires remain reproducible',async()=>{
 const {proveLocalComposition}=await import('../src/analyzer-next-verification.ts');
 const {extendNextUnderstandingContract,previousNextUnderstandingCall}=await import('../src/analyzer-next-understanding.ts');
 const {previousStrongPilotUnderstanding,strongPilotUnderstanding}=await import('../src/analyzer-next-strong-pilot.ts');
 const {independentFreshModelInput,availableTopLevelBindings}=await import('../src/analyzer-next-contract.ts');
 const missing='Рассчитай вклад 10000 рублей',initial=compileTask(emptyState(scope),{...env,question:missing},envelope('calculate',{calculator:'deposit',edits:[edit('principalRubles','10000','10000 рублей')]})).preparation;
 assert.equal(initial.status,'waiting');if(initial.status!=='waiting')assert.fail('pending');
 const question='Новый вопрос: '+Array.from({length:6},(_,i)=>'Посчитай 10% от '+(1000+i*100)+' рублей.').join(' '),e={...env,requestId:id(2501),question};
 const proof=proveLocalComposition(initial.state,e);assert.ok(proof);assert.equal(proof.compiled.preparation.status,'ready');assert.ok(initial.state.pending);
 const input:ProviderInput={version:workflowPrototypeVersion,question,date:env.date,context:taskProjection(initial.state,question)};
 const projected=independentFreshModelInput(input);
 for(const strong of [false,true]){
  const oldBase=strong?previousStrongPilotUnderstanding(projected,undefined,false):previousNextUnderstandingCall(projected,undefined,undefined,false);
  const old=availableTopLevelBindings(extendNextUnderstandingContract(oldBase,projected,undefined,true,true),projected);
  const call=strong?strongPilotUnderstanding(input):nextUnderstandingCall(input);
  const receipt={phase:'understand' as const,state:'sent' as const,fingerprint:nextCallFingerprint(old)};
  assert.notEqual(nextCallFingerprint(call),receipt.fingerprint);
  assert.deepEqual(strong?strongPilotUnderstanding(input,receipt):nextUnderstandingCall(input,receipt),old);
  const current={...receipt,fingerprint:nextCallFingerprint(call)};
  assert.deepEqual(strong?strongPilotUnderstanding(input,current):nextUnderstandingCall(input,current),call);
 }
});

test('known malformed weak interpretation of a dependency graph recovers once with independent strong input and weak review',async()=>{
 const q={...env,requestId:id(2502)};
 const journal:AssistantJournal={receipt:{fingerprint:'d'.repeat(64),calls:[]},async persist(){},async reserve(){},async settle(){}};
 let weakCalls=0,strongCalls=0,reads=0;
 const model=(name:string,complete:AssistantModel['complete']):AssistantModel=>({bound:{modelVersion:name,inputTokens:131072,outputTokens:2400},complete});
 const weak=model('weak',async(call,before)=>{await before();weakCalls++;return {value:call.phase==='understand'?{relevance:'financial',intent:{}}:{version:nextReviewVersion,decision:'accept',conditions:[{quote:q.question,covered:true}]},usage:{modelVersion:'weak',inputTokens:100,outputTokens:50}};});
 const strong=model('strong',async(call,before)=>{assert.equal(call.phase,'understand');assert.ok(!Object.hasOwn(call.input as object,'candidate'));await before();strongCalls++;return {value:{relevance:'financial',intent:candidate},usage:{modelVersion:'strong',inputTokens:100,outputTokens:50}};});
 const additional={strong:()=>strong,readReport:async(queries:ReportRead[])=>{reads++;return queries.map(part=>({answer:{registryVersion,mode:'deterministic' as const,text:'Отчёт',query:part.query,result:readResult(part)},dependencyIds:[]}));}};
 const reply=await executeNextTurn(new PrototypeSession(scope),q,()=>weak,journal,async()=>{},async()=>assert.fail('single read'),'allow',additional);
 assert.equal(reply.result.status,'completed',JSON.stringify(reply.result));assert.deepEqual([weakCalls,strongCalls,reads],[2,1,1]);
 assert.equal(journal.receipt.route?.reason,'invalid_interpretation');assert.deepEqual(journal.receipt.calls.map(c=>c.phase),['understand','understand','check_changes']);
 const replay=await executeNextTurn(new PrototypeSession(scope),q,()=>weak,journal,async()=>{},async()=>assert.fail('single read'),'replay_only',additional);
 assert.equal(replay.result.status,'completed',JSON.stringify(replay.result));assert.deepEqual([weakCalls,strongCalls,reads],[2,1,2]);
});

test('registered semantic calculation facts are executed and bound by exact stable key, never by position or untyped daily count',async()=>{
 const {explicitDependencyIntent}=await import('../../../packages/analyzer/src/next/explicit-dependencies.ts');
 const {financialMetric}=await import('../../../packages/analyzer/src/financial-metrics.ts');
 const question='Минимальный первоначальный взнос: цена 120000 рублей, ежемесячный платеж 1000 рублей, ставка 0%, срок 12 месяцев, ежемесячная страховка 0 рублей, разовые комиссии 0 рублей. Процент от суммы: сумма из раздела 1 (минимальный взнос), процент 25%.';
 const e={...env,requestId:id(2598),question};
 const state=emptyState(scope),intent=explicitDependencyIntent(state,e);
 assert.ok(intent,'registered source and exact fact label must share the local graph grammar');
 assert.deepEqual(intent.parameters.steps[1]?.bindings,[{field:'baseRubles',step:'s1',fact:'down_payment'}]);
 const p=compileTask(state,e,intent).preparation;
 assert.equal(p.status,'ready',JSON.stringify(p));
 if(p.status!=='ready'||p.task.kind!=='composed_report')assert.fail('report');
 const outcome=await executeTask(p.task,{guard:async()=>{},read:async()=>assert.fail('unexpected ledger read')});
 if(outcome.kind!=='composed_report'||outcome.sections[0]?.kind!=='calculation'||outcome.sections[1]?.kind!=='bound_calculation'||outcome.sections[1].result.kind!=='percentage'||outcome.sections[1].result.input.kind!=='percentage')assert.fail('calculation chain');
 assert.equal(financialMetric(outcome.sections[0].result,'down_payment','money'),'10800000');
 assert.equal(outcome.sections[1].result.input.baseRubles,'108000.00');
 assert.equal(financialMetric(outcome.sections[1].result,'share','money'),'2700000');
 assert.deepEqual(outcome.sections[1].facts.map(f=>[f.ref,f.value,f.unit]),[['s1.down_payment','10800000','money']]);
 const source=p.task.sections[0]!,target=p.task.sections[1]!;
 if(source.kind!=='calculation'||target.kind!=='bound_calculation')assert.fail('compiled graph');
 assert.ok(supportsCompositionBinding(source,{field:'targetRubles',step:source.key,fact:'down_payment'},e.date));
 for(const field of ['principalRubles','monthlyPaymentRubles','months','targetRubles'])assert.equal(supportsCompositionBinding(source,{field,step:source.key,fact:'payment'},e.date),false);
 const altered=structuredClone(outcome.sections[0]);
 if(!('metrics' in altered.result))assert.fail('tagged scenario metrics');
 for(const m of altered.result.metrics)delete m.metricId;
 assert.throws(()=>resolveBoundCompositionInput(target,[source],[altered]),/TASK_COMPOSITION_FACT_UNAVAILABLE/u);
 const duplicate=structuredClone(outcome.sections[0]);
 if(!('metrics' in duplicate.result))assert.fail('tagged scenario metrics');
 const metric=duplicate.result.metrics.find(m=>m.metricId==='down_payment');
 assert.ok(metric);duplicate.result.metrics.push(structuredClone(metric));
 assert.throws(()=>resolveBoundCompositionInput(target,[source],[duplicate]),/TASK_COMPOSITION_FACT_UNAVAILABLE/u);
 const daily:CompositionSection={key:'daily',kind:'calculation',presentation:presentation as any,input:{kind:'daily_allowance',availableRubles:'1200',commitmentsRubles:'0',reserveRubles:'0',asOf:'2026-12-05',through:'2026-12-16',availabilityBasis:'cash'}};
 for(const fact of ['daily','days','available','deficit'])for(const field of ['baseRubles','principalRubles','months','monthlyExpensesRubles'])
  assert.equal(supportsCompositionBinding(daily,{field,step:daily.key,fact},e.date),false,fact+' -> '+field);
});
