import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPilotSuite} from '../src/analyzer-next-pilot-suite.ts';
import {stressAmountWave,stressExecutionCases,stressFinalWave,stressLocalCases,stressLocalCategoryCase,stressPaidCases,stressRemainingWave} from '../src/analyzer-next-stress-cases.ts';
import {runDeliveryTurn} from '../src/analyzer-next-delivery-pilot.ts';
import {nextReviewVersion} from '../src/analyzer-next-review.ts';
import {PrototypeSession} from '../../../packages/analyzer/src/next/workflow.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {scope,catalog,id} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import type {AssistantJournal,AssistantModel} from '../src/assistant-workflow.ts';

const environment=(index:number,question:string)=>({
 scope,catalog,requestId:id(100000+index),question,date:'2026-11-25',dataRevision:'synthetic/1',accessRevision:'synthetic/1',
 global:{revision:0,filter:{},touched:{}},
});
function ledger(){
 const steps:number[]=[];
 const journal:AssistantJournal={receipt:{fingerprint:'0'.repeat(64),calls:[]},async persist(){},
  async reserve(step){steps.push(step);},async settle(){}};
 return {journal,steps};
}
test('stress campaign is deterministic, covers all domains and starts with negative controls on the existing ledger',()=>{
 const suite=createPilotSuite('stress',catalog);
 assert.equal(suite.limitRub,'100');
 const all=[...stressLocalCases(),...stressPaidCases];
 assert.equal(new Set(all.map(c=>c.id)).size,all.length);
 assert.ok(all.length>=2000);
 assert.ok(stressPaidCases.filter(c=>c.requiresModel).length>=150);
 for(let i=1;i<=24;i++)assert.ok(all.some(c=>c.block==='A'+String(i).padStart(2,'0')));
 for(let i=1;i<=12;i++)assert.ok(stressPaidCases.filter(c=>c.chain==='D'+String(i).padStart(2,'0')).length>=2);
 assert.deepEqual(stressPaidCases.slice(0,3).map(c=>c.id).sort(),['irrelevant-1','model-mixed-weather','unclear-1']);
 const amounts=stressPaidCases.filter(c=>stressAmountWave.has(c.id));
 assert.equal(amounts.length,2);
 assert.ok(amounts.every(c=>c.requiresModel&&c.chain===c.id));
 const remaining=stressPaidCases.filter(c=>stressRemainingWave.has(c.id));
 assert.equal(remaining.length,17);
 assert.ok(remaining.every(c=>c.requiresModel));
 assert.equal(stressFinalWave.size,4);
 assert.ok([...stressFinalWave].every(id=>stressRemainingWave.has(id)));
});
test('new independent and first dependent model cases really reach the model route',async()=>{
 const sessions=new Map<string,PrototypeSession>(),requiresLive=new Set<string>(),sentinel=Symbol('MODEL_ROUTE');
 let proven=0;
 for(const [index,c] of stressExecutionCases.entries()){
  if(requiresLive.has(c.chain))continue;
  const session=sessions.get(c.chain)??new PrototypeSession(scope);
  sessions.set(c.chain,session);
  const {journal,steps}=ledger(),started=runDeliveryTurn(c,session,environment(index,c.question),()=>{throw sentinel;},journal,async()=>{},'replay_only');
  if(c.requiresModel){
   await assert.rejects(started,error=>error===sentinel,c.id);
   requiresLive.add(c.chain);proven++;
  }else assert.equal((await started).matches,true,c.id);
  assert.deepEqual(steps,[],c.id);
 }
 assert.ok(proven>=130);
});
test('one known expense category and an exact date range run locally with the same result assertions',async()=>{
 const index=stressPaidCases.findIndex(c=>c.id===stressLocalCategoryCase),scenario=stressExecutionCases[index]!;
 assert.deepEqual(scenario,{...stressPaidCases[index],requiresModel:false});
 const {journal,steps}=ledger(),sentinel=Symbol('MODEL_ROUTE');
 const run=(question:string)=>runDeliveryTurn({...scenario,question},new PrototypeSession(scope),environment(index,question),
  ()=>{throw sentinel;},journal,async()=>{},'replay_only');
 const checked=await run(scenario.question);
 assert.equal(checked.matches,true,JSON.stringify(checked.result));
 assert.deepEqual(steps,[]);
 assert.deepEqual(journal.receipt.calls,[]);
 for(const question of [scenario.question.replace('«Такси»','«Неизвестная категория»'),
  scenario.question.replace('2025-10-12','2025-02-30'),
  scenario.question.slice(0,-1)+' и отдельно сумму возвратов.'])await assert.rejects(run(question),error=>error===sentinel);
});
test('off-topic case needs received understanding and review, and rejects manual replay gaps before dispatch',async()=>{
 const index=stressPaidCases.findIndex(c=>c.id==='irrelevant-1'),c=stressPaidCases[index]!,env=environment(index,c.question);
 const {journal,steps}=ledger(),phases:string[]=[];
 const usage={inputTokens:110,outputTokens:20,modelVersion:'synthetic-review/1'};
 const instance:AssistantModel={bound:{inputTokens:400,outputTokens:200,modelVersion:usage.modelVersion},async complete(input,before){
  phases.push(input.phase);await before();
  const value=input.phase==='understand'?{relevance:'unrelated',intent:null}:
   {version:nextReviewVersion,decision:'accept',conditions:[{quote:c.question,covered:true}]};
  assertClosedSchema(value,input.schema);assert.ok(!JSON.stringify(input.input).includes(scope.ownerId));
  return {value,usage};
 }};
 const run=(dispatch:'allow'|'replay_only')=>runDeliveryTurn(c,new PrototypeSession(scope),env,()=>instance,journal,async()=>{},dispatch);
 assert.equal((await run('replay_only')).matches,false);
 assert.deepEqual(phases,[]);
 assert.equal((await run('allow')).matches,true);
 assert.deepEqual(phases,['understand','check_changes']);
 assert.deepEqual(steps,[0,1]);
 assert.equal((await run('replay_only')).matches,true);
 assert.equal(steps.length,2);
});

test('retained stress replies preserve source conditions and checked outcomes through the normal workflow',async()=>{
 const output={format:'auto',detail:'normal'};
 const read=(metric:string,expression:string,extra:Record<string,unknown>={})=>({
  version:intentVersion,action:'read',binding:{mode:'new'},presentation:output,
  parameters:{metric,grouping:'none',comparison:'none',conditions:expression?[{field:'period',op:'set',expression}]:[],options:{},...extra},
 });
 const expenses=read('expenses','октябрь 2025');
 const refund=read('refunds','октябрь 2025');
 const loan=(principal:string)=>({...expenses,action:'calculate',parameters:{calculator:'loan',edits:[
   {field:'principalRubles',op:'set',value:principal,quote:`сумма займа ${principal} рублей`},
   {field:'annualRatePercent',op:'set',value:'0',quote:'ставка 0% годовых'},
   {field:'months',op:'set',value:3,quote:'ровно 3 месяцев'},
   {field:'payment',op:'set',value:'annuity',quote:'по договору платёж аннуитетный'},
 ]}});
 const gross=(period:string,name:string)=>read('gross_expenses','',{grouping:null,comparison:null,conditions:[
  {field:'period',op:'set',expression:period},{field:'categories',op:'set',expression:name},
 ]});
 const cases=[
  {id:'model-amount-investment-0',intent:{...expenses,action:'calculate',parameters:{calculator:'percentage',edits:[
   {field:'baseRubles',op:'set',value:'2400',quote:'Начал с 2400 рублей'},
   {field:'percent',op:'set',value:'-10',quote:'на минус 10%'},
   {field:'feesRubles',op:'set',value:'10',quote:'комиссия 10 рублей'},
  ]}}},
  {id:'model-amount-loan-4',intent:loan('24000')},
  {id:'model-amount-loan-0',intent:loan('2400')},
  {id:'model-ordinary-3-2',intent:gross('2025-09-10 по 2025-10-10','Продукты')},
  {id:'model-ordinary-3-3',intent:gross('2025-09-10 по 2025-10-10','Такси')},
  {id:'unclear-3',intent:read('gross_expenses','')},
  {id:'boundary-distraction-2',intent:null,relevance:'ambiguous'},
  ...[1,11,12].map(i=>({id:`model-dialog-interruption-${i}-3`,intent:{
   ...read('expenses','',{metric:null,grouping:'merchant',comparison:null}),binding:{mode:'continue',conditions:'pin'},parameters:{grouping:'merchant'},
  }})),
  {id:'model-dialog-interruption-2-3',intent:read('expenses','',{grouping:'merchant',comparison:null})},
  {id:'model-dialog-interruption-3-3',intent:{...read('expenses','',{grouping:'merchant'}),binding:{mode:'continue',conditions:'pin'}}},
  {id:'model-gross-and-refunds',intent:{...expenses,action:'report',parameters:{steps:[expenses,refund].map((intent,index)=>({key:'s'+index,intent,after:[],bindings:[]}))}}},
  {id:'model-change-across-months',intent:read('expenses','Октябрь 2025',{comparison:'previous_month',options:{statistic:'sum'}})},
  {id:'model-dialog-D09-2',intent:read('expenses','сентябрь 2025')},
  {id:'model-three-days',intent:read('expenses','9, 10 и 11 октября 2025 года')},
  {id:'model-only-transport',intent:read('expenses','',{conditions:[{field:'period',op:'set',expression:'октябрь 2025'},{field:'categories',op:'set',expression:'Такси'}]})},
  {id:'model-single-bank',intent:read('expenses','',{conditions:[{field:'period',op:'set',expression:'октябрьских списаний 2025 года'},{field:'bank',op:'set',expression:'Т-Банк'}]})},
  {id:'model-proof-only',intent:read('expenses','',{conditions:[{field:'period',op:'set',expression:'октябрь 2025'},{field:'categories',op:'set',expression:'«Продукты»'}]})},
  {id:'model-proof-only',intent:read('expenses','октябрьские',{grouping:'operation',conditions:[
   {field:'period',op:'set',expression:'октябрьские'},{field:'categories',op:'set',expression:'«Продукты»'},
  ]})},
  {id:'model-quarter-cut',intent:{...expenses,action:'report',parameters:{steps:[
   {key:'original',after:[],bindings:[],intent:read('gross_expenses','октябрь 2025',{conditions:[
    {field:'period',op:'set',expression:'октябрь 2025'},{field:'categories',op:'set',expression:'Такси'}]})},
   {key:'reduction',after:[],bindings:[],intent:{...expenses,action:'calculate',parameters:{calculator:'percentage',edits:[
    {field:'baseRubles',op:'set',value:'0',quote:'исходно'},{field:'percent',op:'set',value:'25',quote:'урезаю ровно на 25%'},
   ]}}},
  ]}}},
  {id:'model-identify-subscriptions',intent:read('gross_expenses','',{grouping:'none',comparison:null,options:{purpose:'recurring'}})},
  {id:'model-different-tax-brackets',intent:{...expenses,action:'calculate',parameters:{calculator:'tax_by_rules',edits:[
   {field:'incomeRubles',op:'set',value:'1100',quote:'доход 1100 рублей'},
   {field:'exemptionRubles',op:'set',value:'100',quote:'освобождено 100'},
   {field:'bands',op:'set',value:[{upToRubles:'400',ratePercent:'10'},{upToRubles:null,ratePercent:'15'}],quote:'Для первых 400 рублей базы возьми 10%, для остатка 15%'},
  ]}}},
  {id:'model-budget-view',intent:{...expenses,action:'budgets',parameters:{view:'forecast',names:['Учебный план']}}},
  {id:'model-dialog-interruption-15-3',intent:read('expenses','',{grouping:'merchant'})},
  {id:'model-dialog-interruption-9-3',intent:{...read('expenses','',{grouping:'category'}),binding:{mode:'continue',conditions:'merge_ui'}}},
  {id:'model-dialog-D01-2',intent:{...expenses,action:'explain',parameters:{subject:{kind:'concept',question:'Что освобождает уменьшение только «Такси» на четверть за тот же октябрь 2025?'}}}},
  {id:'model-dialog-D01-3',intent:{kind:'create_budget',name:'Поездки осенью',amountRubles:'13.50',period:'month',basis:'net',categoryName:'Такси',applyFrom:'next'}},
  {id:'model-dialog-D02-2',intent:{...expenses,action:'calculate',parameters:{calculator:'loan',edits:[
   {field:'prepayments',op:'set',value:[{month:2,amountRubles:'9000',strategy:'reduce_term'}],quote:'один внеплановый взнос 9000 рублей после второго месяца'},
  ]}}},
  {id:'model-dialog-D02-3',intent:{...expenses,action:'calculate',parameters:{calculator:'loan',edits:[
   {field:'prepayments',op:'set',value:[{month:2,amountRubles:'9000',strategy:'reduce_payment'}],quote:'пусть теперь уменьшится обычный платёж'},
  ]}}},
  {id:'model-dialog-D02-4',intent:{...expenses,action:'compare',parameters:{scenarios:['t1','t2'],criterion:'interest',objective:'min'}}},
  {id:'model-dialog-D03-2',intent:{...expenses,action:'calculate',parameters:{calculator:'loan',edits:[
   {field:'annualRatePercent',op:'set',value:'0',quote:'0%'},{field:'payment',op:'set',value:'annuity',quote:'аннуитет'},
  ]}}},
  {id:'model-dialog-D03-3',intent:{...expenses,action:'calculate',parameters:{calculator:'loan',edits:[
   {field:'months',op:'set',value:40,quote:'за 40 месяцев'},
  ]}}},
  {id:'model-dialog-D06-2',intent:{...expenses,action:'propose',parameters:{kind:'category',name:'Такси',patch:{name:'Учебные поездки'}}}},
  {id:'model-dialog-D06-3',intent:read('expenses','',{conditions:[
   {field:'period',op:'set',expression:'сентябрь 2025'},{field:'categories',op:'set',expression:'старую категорию «Такси»'},
  ]})},
  {id:'model-dialog-D08-2',intent:{...expenses,action:'bulk_operations',parameters:{comment:'Проверка выборки'}}},
  {id:'model-party-draft',intent:{...expenses,action:'propose',parameters:{kind:'counterparty',name:'Хозяин квартиры',patch:{}}}},
  {id:'model-extra-payment',intent:{...expenses,action:'calculate',parameters:{calculator:'loan',edits:[
   {field:'principalRubles',op:'set',value:'24000',quote:'24000 рублей'},
   {field:'annualRatePercent',op:'set',value:'0',quote:'нулевую ставку'},{field:'months',op:'set',value:12,quote:'12 месяцев'},
   {field:'payment',op:'set',value:'annuity',quote:'платеж аннуитетный'},
   {field:'prepayments',op:'set',value:[{month:4,amountRubles:'6000',strategy:'reduce_term'}],quote:'досрочно 6000 рублей и сокращу срок'},
  ]}}},
  {id:'model-cash-calendar',intent:{...expenses,action:'calculate',parameters:{calculator:'cash_schedule',edits:[
   {field:'initialRubles',op:'set',value:'1200',quote:'В начале дня 2025-10-01 у меня 1200 рублей'},
   {field:'asOf',op:'set',value:'2025-10-01',quote:'2025-10-01'},
   {field:'through',op:'set',value:'2025-10-09',quote:'до 2025-10-09'},
   {field:'events',op:'set',value:[{date:'2025-10-03',kind:'expense',amountRubles:'1400'},{date:'2025-10-06',kind:'income',amountRubles:'800'}],
    quote:'расход 2025-10-03 на 1400 рублей и доход 2025-10-06 на 800 рублей'},
  ]}}},
  {id:'model-dialog-D10-2',intent:{...expenses,action:'calculate',binding:{mode:'continue',conditions:'pin'},parameters:{calculator:'savings_goal',
   edits:[{field:'months',op:'set',value:'6',quote:'6 месяцев'}]}}},
  {id:'model-dialog-D10-2',intent:{...expenses,action:'calculate',binding:{mode:'continue',conditions:'merge_ui'},parameters:{calculator:'savings_goal',
   edits:[{field:'months',op:'set',value:6,quote:'только 6 месяцев'}]}}},
  {id:'model-dialog-D10-3',intent:{...expenses,action:'calculate',parameters:{calculator:'goal_term',edits:[
   {field:'monthlyAdditionRubles',op:'set',value:'1000',quote:'по 1000 рублей'},
   {field:'annualRatePercent',op:'set',value:'0',quote:'при 0%'},
  ]}}},
  {id:'model-dialog-D11-2',intent:{...expenses,action:'propose',parameters:{kind:'answer_operations',patch:{inclusion:'exclude'}}}},
 ] as const;
 for(const observed of cases){
  const session=new PrototypeSession(scope),c=stressPaidCases.find(c=>c.id===observed.id)!;
  const chain=stressPaidCases.filter(step=>step.chain===c.chain);
  for(const [index,step] of chain.entries()){
   const {journal}=ledger(),usage={inputTokens:110,outputTokens:20,modelVersion:'synthetic-review/1'};
   const model:AssistantModel={bound:{inputTokens:400,outputTokens:200,modelVersion:usage.modelVersion},async complete(input,before){
    await before();
    if(input.phase==='check_changes'&&step.id===observed.id&&stressFinalWave.has(step.id)){
     if(step.id.startsWith('model-amount-loan-'))assert.match(input.prompt,/возвращает ежемесячный платёж.*явное «комиссий нет»/u);
     if(step.id==='model-dialog-interruption-3-3')assert.match(input.prompt,/сверяет общий итог новой разбивки/u);
    }
    return {value:input.phase==='understand'
     ?step.id===observed.id?{relevance:'relevance' in observed?observed.relevance:'financial',intent:observed.intent}
       :cases.find(caseReply=>caseReply.id===step.id)?{relevance:'financial',intent:cases.find(caseReply=>caseReply.id===step.id)!.intent}:{relevance:'unrelated',intent:null}
     :{version:nextReviewVersion,decision:'accept',conditions:[{quote:step.question,covered:true}]},usage};
   }};
   const result=await runDeliveryTurn(step,session,environment(index,step.question),()=>model,journal,async()=>{},'allow');
   assert.equal(result.matches,true,step.id+' '+JSON.stringify(result.result));
   if(step.id==='model-dialog-interruption-3-3')assert.match(result.answer.text,/Итог совпадает с предыдущей сводкой\./u);
   if(step.id===c.id)break;
  }
 }
});
