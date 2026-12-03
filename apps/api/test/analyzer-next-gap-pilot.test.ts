import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {gapCases,gapDate,gapFixture,assessGap,gapRecheckCases,ledgerProbeCases} from '../src/analyzer-next-gap-pilot.ts';
import {createPilotSuite} from '../src/analyzer-next-pilot-suite.ts';
import {calculateWidget,parseWidget} from '../../../packages/finance-core/src/overview.ts';
import {runDeliveryTurn} from '../src/analyzer-next-delivery-pilot.ts';
import type {AssistantJournal} from '../src/assistant-workflow.ts';
import {PrototypeSession} from '../../../packages/analyzer/src/next/workflow.ts';
import {id,scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';

test('each of the 111 previously uncovered tasks occurs once in a small batch',()=>{
 const acceptance=readFileSync(new URL('../../../docs/architecture/analyzer-v2/acceptance-20261202.md',import.meta.url),'utf8');
 const ids=[...acceptance.matchAll(/^\| (A\d\d-\d\d) \| — \| — \| — \|/gmu)].map(m=>m[1]);
 const catalogue=JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/coverage.json',import.meta.url),'utf8'));
 const tasks=gapCases.filter(c=>c.approved);
 assert.equal(ids.length,111);
 assert.deepEqual(tasks.map(c=>c.id),ids);
 assert.equal(new Set(tasks.map(c=>c.question)).size,111);
 let total=0;
 for(let batch=1;batch<=9;batch++){
  const suite=createPilotSuite('gaps',gapFixture.catalog,batch);
  assert.ok(suite.cases.length>0&&suite.cases.length<=17);
  assert.ok(suite.gapCases);
  const batchCases=suite.gapCases.filter(c=>c.approved);
  total+=batchCases.length;
  assert.ok(suite.gapCases.some(c=>c.requiresModel));
  for(const c of batchCases)assert.notEqual(c.question,catalogue.tasks.find((t:{id:string})=>t.id===c.id).question);
 }
 assert.equal(total,111);
 assert.throws(()=>createPilotSuite('gaps',gapFixture.catalog,0),/PILOT_GAP_BATCH_INVALID/u);
 assert.throws(()=>createPilotSuite('gaps',gapFixture.catalog,'1'),/PILOT_GAP_BATCH_INVALID/u);
});

test('first wave date fixtures distinguish off-by-one errors and both comparison intervals',()=>{
 const metric='expenses', now=new Date(gapDate+'T12:00:00Z');
 for(const c of gapCases.filter(c=>c.batch===1&&c.expected['answer.query.filter.from'])){
  const filter={from:c.expected['answer.query.filter.from'],through:c.expected['answer.query.filter.through']};
  const comp=c.expected['answer.result.comparisonFilter.from']?
   {kind:'custom',from:c.expected['answer.result.comparisonFilter.from'],through:c.expected['answer.result.comparisonFilter.through']}:{kind:'none'};
  const result=calculateWidget(parseWidget({id:scope.chatId,name:'Проверка календаря',metrics:[metric],filter,comparison:comp,
   grouping:'none',chart:'table',topN:10}),gapFixture.rows,gapFixture.catalog,{},now,'Europe/Moscow',true);
  assert.equal(result.totals.expenses,c.expected['answer.analysis.value'],c.id);
  if(comp.kind==='custom')assert.equal((BigInt(result.totals.expenses!)-BigInt(result.previousTotals.expenses!)).toString(),c.expected['answer.analysis.comparison.difference']);
 }
 const posted=gapFixture.rows.find(row=>row.id===id(418))!;
 assert.deepEqual(posted.date,{precision:'day',date:'2025-08-31'});
 assert.deepEqual(posted.postedDate,{precision:'day',date:'2025-09-02'});
});

test('the oracle never accepts unverified text or an absent model receipt',()=>{
 const manual=gapCases.find(c=>c.id==='A02-10')!;
 const result={result:{status:'explanation'},answer:{text:'Сравните обе даты'}};
 assert.equal(assessGap(manual,result,true).status,'REVIEW');
 assert.equal(assessGap(manual,result,false).status,'FAIL');
 const scalar=gapCases.find(c=>c.id==='A10-05')!;
 assert.equal(assessGap(scalar,{result:{status:'completed'},answer:{calculation:{kind:'loan_capacity',metrics:[{value:'1880000'}]}}},true).status,'REVIEW');
 assert.equal(assessGap(scalar,{result:{status:'completed'},answer:{calculation:{kind:'loan_capacity',metrics:[{value:'1800000'}]}}},true).status,'FAIL');
});


test('the marked language probes reach the model via normal routing',async()=>{
 const signal=Symbol('model required');
 for(const [index,c] of gapCases.entries()){
  if(!c.requiresModel)continue;
  const journal:AssistantJournal={receipt:{fingerprint:'0'.repeat(64),calls:[]},async persist(){},
   async reserve(){assert.fail('unexpected reservation');},async settle(){assert.fail('unexpected settlement');}};
  const env={scope,requestId:id(index+5000),question:c.question,date:gapDate,global:{revision:0,filter:{},touched:{}},
   dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog:gapFixture.catalog};
  await assert.rejects(runDeliveryTurn(c,new PrototypeSession(scope),env,()=>{throw signal;},journal,async()=>{},'replay_only',gapFixture),
   error=>error===signal,c.id);
 }
});

test('first-party corrected server tools satisfy the original oracles and independent phrasings',async()=>{
 const candidate=await import('../src/analyzer-next-gap-pilot.ts');
 const frame={version:'cashneuro-intent-prototype/1',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'}} as const;
 const edit=(field:string,expression:string)=>({field,expression,op:'set'});
 const read=(metric:string,conditions:ReturnType<typeof edit>[],grouping='none',base?:{from:string;through:string})=>
  ({...frame,action:'read',parameters:{metric,conditions,grouping,comparison:base?'custom':'none',options:base?{comparisonPeriod:base}:{}}});
 const report=(...reads:ReturnType<typeof read>[])=>({...frame,action:'report',parameters:{steps:reads.map((intent,i)=>({key:'s'+(i+1),intent,after:[],bindings:[]}))}});
 const explain=(subject:object)=>({...frame,action:'explain',parameters:{subject}});
 const date=(quote:string)=>edit('period',quote);
 const Oct=date('за октябрь 2025');
 const frames:Record<string,object>={
  'A01-08':read('turnover',[date('с 1 по 31 октября 2025')]),
  'A01-10':read('unresolved',[Oct]),
  'A02-02':read('expenses',[date('От понедельника нынешней недели до её воскресенья')]),
  'A02-03':read('expenses',[date('месяц перед нынешним')]),
  'A02-04':read('expenses',[date('три закончившихся календарных месяца')]),
  'A02-05':read('expenses',[date('ровно девяносто календарных дней')]),
  'A02-07':read('expenses',[date('с 1 по 10 ноября 2025 включительно')],'none',{from:'2025-10-01',through:'2025-10-10'}),
  'A02-10':explain({kind:'operation_dates',dateQuote:'31 августа 2025',amountQuote:'37 ₽'}),
  'A03-04':read('expenses',[Oct,edit('merchant','«ВкусВилл»')]),
  'A03-06':report(read('expenses',[date('В октябре 2025'),edit('categories','«Транспорт»')],'category'),read('expenses',[date('В октябре 2025')])),
  'A03-07':report(read('expenses',[Oct,edit('categories','такси')],'category'),read('expenses',[Oct,edit('categories','каршеринг')],'category')),
  'A03-08':explain({kind:'category_children',categoryQuote:'«Кафешки»'}),
  'A03-10':explain({kind:'category_origin',merchantQuote:'«МегаФона»',categoryQuote:'«Мобильной связи»',periodQuote:'за октябрь 2025'}),
  'A04-03':report(read('expenses',[Oct,edit('accounts','«Учебному счёту»')],'account'),read('expenses',[Oct,edit('accounts','«Запасной карте»')],'account')),
  'A04-04':read('transfers_out',[Oct,edit('counterparties','«Арендодателю»')]),
  'A04-05':read('transfers_in',[Oct,edit('counterparties','«Работодатель»')]),
  'A04-06':read('own_transfers',[date('За октябрь 2025')]),
  'A04-07':read('other_transfers_out',[date('октябрьских исходящих переводов 2025'),edit('counterparties','без привязанного контрагента')],'operation'),
  'A04-08':read('expenses',[date('Октябрь 2025'),edit('bank','Т-Банк'),edit('categories','«Продукты»'),edit('kind','покупки'),edit('amount','строго больше 1 000 ₽')]),
  'A04-09':read('transfers_out',[date('2025-10-16 / 2025-10-31'),edit('counterparties','«Арендодатель»')],'none',{from:'2025-10-01',through:'2025-10-15'}),
  'A04-10':read('expenses',[Oct,edit('accounts','«Резервному счёту»'),edit('inclusion','По отключённому')]),
 };
 const equivalents=[
  ['A01-10','Сведи в одну сумму неразобранные движения за октябрь 2025. Мне важно, чтобы они не смешивались с доходом.',read('unresolved',[Oct])],
  ['A02-02','Каков итог расходов за всю текущую календарную неделю, включая воскресенье?',read('expenses',[date('всю текущую календарную неделю')])],
  ['A02-05','Дай траты за последние 90 дней вместе с сегодняшним днём.',read('expenses',[date('последние 90 дней')])],
  ['A03-08','Какие подкатегории находятся непосредственно под «Кафешки»?',explain({kind:'category_children',categoryQuote:'«Кафешки»'})],
  ['A04-04','Итог исходящих по получателю «Арендодатель» интересует за октябрь 2025.',read('transfers_out',[Oct,edit('counterparties','«Арендодатель»')])],
  ['A04-07','Покажи чужие исходящие, у которых контрагент не указан, за октябрь 2025. Собственные переводы не бери.',
   read('other_transfers_out',[Oct,edit('counterparties','контрагент не указан')],'operation')],
 ] as const;
 assert.equal(Object.keys(frames).length,21);
 const scenarios=[
  ...candidate.gapRecheckCases.filter(c=>!c.id.endsWith('-alt')).map(c=>({c,intent:frames[c.id]!})),
  ...equivalents.map(([key,question,intent])=>{
   const c=candidate.gapRecheckCases.find(c=>c.id===key+'-alt')!;
   assert.equal(c.question,question);
   return {c,intent};
  }),
 ];
 for(const [index,{c,intent}] of scenarios.entries()){
  const journal:AssistantJournal={receipt:{fingerprint:'0'.repeat(64),calls:[]},async persist(){},async reserve(){},async settle(){}};
  const env={scope,requestId:id(index+8000),question:c.question,date:gapDate,global:{revision:0,filter:{},touched:{}},
   dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog:gapFixture.catalog};
  const model={
   bound:{inputTokens:64000,outputTokens:32000,modelVersion:'fixture-v1'},
   async complete(input:{phase:string},before?:()=>Promise<void>){
    await before?.();
    const value=input.phase==='understand'?{relevance:'financial',intent}:{version:'cashneuro-next-review/1',decision:'accept',conditions:[{quote:c.question,covered:true}]};
    return {value,usage:{inputTokens:1000,outputTokens:100,modelVersion:'fixture-v1'}};
   },
  };
  const out=await runDeliveryTurn(c,new PrototypeSession(scope),env,()=>model,journal,async()=>{},'allow',gapFixture);
  const assessment=assessGap(c,out,true);
  assert.equal(assessment.status,'PASS',JSON.stringify({id:c.id,question:c.question,assessment,result:out.result}));
 }
});

test('ledger evidence rejects invented fields and keeps alternate calendar meanings distinct',async()=>{
 const {resolveLedgerEvidence}=await import('../../../packages/analyzer/src/next/ledger-evidence.ts');
 const {periodExpression}=await import('../../../packages/analyzer/src/next/period.ts');
 const env={scope,requestId:id(9100),question:'Какие подкатегории в «Кафешки»?',date:gapDate,
  global:{revision:0,filter:{},touched:{}},dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog:gapFixture.catalog};
 assert.throws(()=>resolveLedgerEvidence({kind:'category_children',categoryQuote:'«Продукты»'},env),/TASK_EVIDENCE_MISSING/u);
 assert.throws(()=>resolveLedgerEvidence({kind:'category_children',categoryQuote:'«Кафешки»'},{...env,catalog:{...gapFixture.catalog,categories:[]}}),/TASK_ENTITY_MISSING/u);
 const interval=(quote:string,today=gapDate)=>periodExpression(quote,quote,today);
 assert.deepEqual(interval('эту неделю'),{from:'2026-11-23',through:'2026-11-25'});
 assert.deepEqual(interval('всю текущую календарную неделю'),{from:'2026-11-23',through:'2026-11-29'});
 assert.deepEqual(interval('последние 90 календарных дней','2024-03-01'),{from:'2023-12-03',through:'2024-03-01'});
 assert.deepEqual(interval('три завершившихся календарных месяца','2026-01-19'),{from:'2025-10-01',through:'2025-12-31'});
 assert.throws(()=>periodExpression('2026-11-01 / 2026-11-30','последние 90 календарных дней',gapDate),/TASK_PERIOD_EVIDENCE_MISMATCH/u);
});

test('recorded model plans reach the correct server outcome after repairing their representation and grounding their scope',async()=>{
 const frame={version:'cashneuro-intent-prototype/1',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'}} as const;
 const read=(metric:string,grouping:string|null,edits:[string,string][],options:object={})=>({...frame,action:'read',parameters:{
  metric,grouping,conditions:edits.map(([field,expression])=>({field,expression,op:'set'})),comparison:'comparisonPeriod'in options?'custom':'none',options}});
 const explain=(subject:object)=>({...frame,action:'explain',parameters:{subject}});
 const oct:[string,string]=['period','за октябрь 2025'];
 const cases:Record<string,object>={
  'A01-10':read('turnover','none',[oct,['kind','финансовый смысл которых мы ещё не определили']]),
  'A01-10-alt':read('unresolved',null,[oct],{format:'auto',detail:'normal'}),
  'A02-02-alt':read('expenses','none',[['period','текущую календарную неделю, включая воскресенье']]),
  'A02-03':read('gross_expenses',null,[['period','месяц перед нынешним, строго от его первого до последнего числа']]),
  'A02-05':read('expenses','none',[['period','ровно девяносто календарных дней, считая сегодня девяностым']]),
  'A02-05-alt':read('expenses','none',[['period','за последние 90 дней вместе с сегодняшним днём']]),
  'A02-07':read('expenses',null,[['period','1 по 10 ноября 2025 включительно']],{comparisonPeriod:{from:'2025-10-01',through:'2025-10-10'}}),
  'A02-10':explain({kind:'concept',question:gapRecheckCases.find(c=>c.id==='A02-10')!.question}),
  'A03-07':read('expenses','category',[oct,['categories','такси и каршеринг']]),
  'A03-10':explain({kind:'category_origin',merchantQuote:'МегаФона',categoryQuote:'Мобильной связи',periodQuote:'октябрь 2025'}),
  'A04-05':read('transfers_in','none',[['period','октябрь 2025'],['counterparties','Работодатель']]),
  'A04-07':read('transfers_out','none',[['period','октябрьских'],['kind','исходящих'],['counterparties','без привязанного контрагента']]),
  'A04-07-alt':read('transfers_out','none',[oct,['counterparties','контрагент не указан']]),
  'A04-09':read('transfers_out',null,[['period','первая половина октября 2025'],['counterparties','Контрагент «Арендодатель»']],
   {comparisonPeriod:{from:'2025-10-16',through:'2025-10-31'}}),
  'A04-10':read('expenses','none',[['period','октябрь 2025'],['accounts','Резервный счёт']]),
 };
 for(const [index,[key,intent]] of Object.entries(cases).entries()){
  const c=gapRecheckCases.find(c=>c.id===key)!;
  const journal:AssistantJournal={receipt:{fingerprint:'0'.repeat(64),calls:[]},async persist(){},async reserve(){},async settle(){}};
  const env={scope,requestId:id(index+9400),question:c.question,date:gapDate,global:{revision:0,filter:{},touched:{}},
   dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog:gapFixture.catalog};
  const model={bound:{inputTokens:64000,outputTokens:32000,modelVersion:'fixture-v1'},
   async complete(input:{phase:string;input:unknown;prompt:string},before?:()=>Promise<void>){
    await before?.();
    if(input.phase==='check_changes'){
     if(['A04-05','A04-07','A04-07-alt'].includes(key))assert.ok((input.input as {verifiedCounterpartyQuote?:string}).verifiedCounterpartyQuote,key);
     if(key==='A02-10')assert.match(input.prompt,/operation_dates/u);
    }
    return {value:input.phase==='understand'?{relevance:'financial',intent}:{version:'cashneuro-next-review/1',decision:'accept',conditions:[{quote:c.question,covered:true}]},
     usage:{inputTokens:1000,outputTokens:100,modelVersion:'fixture-v1'}};
   }};
  const checked=await runDeliveryTurn(c,new PrototypeSession(scope),env,()=>model,journal,async()=>{},'allow',gapFixture);
  const assessment=assessGap(c,checked,true);
  assert.equal(assessment.status,'PASS',JSON.stringify({key,assessment,result:checked.result}));
 }
 assert.deepEqual(gapRecheckCases.filter(c=>ledgerProbeCases.has(c.id)).map(c=>c.batch),[1,1,1,2,2,2,2,2]);
});

test('an accepted income plan cannot include non-transfer income in an explicitly named transfer subset',async()=>{
 const scenario=gapRecheckCases.find(c=>c.id==='A04-05')!;
 const env={scope,requestId:id(9500),question:scenario.question,date:gapDate,global:{revision:0,filter:{},touched:{}},
  dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog:gapFixture.catalog};
 const employer=gapFixture.catalog.counterparties.find(c=>c.name==='Работодатель')!;
 const incoming=gapFixture.rows.find(row=>row.classification.counterparty.value===employer.id&&row.classification.kind.value==='transfer_in')!;
 const samePartyNonTransfer={...incoming,id:id(9501),classification:{...incoming.classification,kind:{...incoming.classification.kind,value:'other' as const}}};
 const fixture={...gapFixture,rows:[...gapFixture.rows,samePartyNonTransfer]};
 const intent={version:'cashneuro-intent-prototype/1',action:'read',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},
  parameters:{metric:'income',grouping:'none',comparison:'none',conditions:[
   {field:'period',op:'set',expression:'за октябрь 2025'},{field:'counterparties',op:'set',expression:'«Работодатель»'}],options:{}}};
 const receipt:AssistantJournal={receipt:{fingerprint:'0'.repeat(64),calls:[]},async persist(){},async reserve(){},async settle(){}};
 const model={bound:{inputTokens:64000,outputTokens:32000,modelVersion:'fixture-v1'},
  async complete(input:{phase:string;input:unknown},before?:()=>Promise<void>){
   await before?.();
   if(input.phase==='check_changes'){
    const data=input.input as {effect:{query:{metric:string;filter:{counterpartySelection:{selectedCount:number}}}}};
    assert.equal(data.effect.query.metric,'transfers_in');
    assert.equal(data.effect.query.filter.counterpartySelection.selectedCount,1);
   }
   return {value:input.phase==='understand'?{relevance:'financial',intent}:{version:'cashneuro-next-review/1',decision:'accept',conditions:[{quote:'за октябрь 2025',covered:true}]},
    usage:{inputTokens:1000,outputTokens:100,modelVersion:'fixture-v1'}};
  }};
 const result=await runDeliveryTurn(scenario,new PrototypeSession(scope),env,()=>model,receipt,async()=>{},'allow',fixture);
 assert.equal(assessGap(scenario,result,true).status,'PASS',JSON.stringify(result));
 assert.equal(result.answer?.analysis?.value,'80000');

 const {groundLedgerIntent}=await import('../../../packages/analyzer/src/next/ledger-intent.ts');
 const {parseIntent}=await import('../../../packages/analyzer/src/next/intent.ts');
 const raw=parseIntent(intent);
 const rephrased=groundLedgerIntent(raw,{...env,question:'Сколько мне пришло переводами от «Работодателя» за октябрь 2025?'});
 assert.equal(rephrased.action==='read'&&rephrased.parameters.metric,'transfers_in');
 const outboundEnv={...env,question:'Сумма переводов в адрес контрагента «Работодатель» за октябрь 2025'};
 const outbound=groundLedgerIntent(raw,outboundEnv);
 assert.equal(outbound.action==='read'&&outbound.parameters.metric,'transfers_out');
 if(raw.action!=='read')throw new Error('test draft must be a read');
 assert.throws(()=>groundLedgerIntent({...raw,parameters:{...raw.parameters,metric:'transfers_in'}},outboundEnv),/TASK_TRANSFER_SCOPE_CONFLICT/);
 assert.throws(()=>groundLedgerIntent(raw,{...env,question:'Сколько исходящих переводов от «Работодателя» за октябрь?'}),/TASK_TRANSFER_SCOPE_CONFLICT/);
 for(const question of ['Покажи весь доход, включая переводы от «Работодателя».',
  'Покажи доходы и отдельно переводы от «Работодателя».','Посчитай доход без переводов от «Работодателя».'])
  assert.equal(groundLedgerIntent(raw,{...env,question}),raw);
});

test('explicit local-only financial requests use the server or stop before model creation and reservation',async()=>{
 const scenario=gapRecheckCases[0]!;
 const env={scope,requestId:id(9510),question:'',date:gapDate,global:{revision:0,filter:{},touched:{}},
  dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog:gapFixture.catalog};
 const session=new PrototypeSession(scope);
 const denyModel=()=>{throw new Error('model must not be created');};
 const denied=async()=>{throw new Error('model accounting must not be called');};
 const receipt:AssistantJournal={receipt:{fingerprint:'0'.repeat(64),calls:[]},persist:denied,reserve:denied,settle:denied};
 for(const [i,question] of ['Мои расходы за октябрь 2025. Без ИИ.', 'Не используй нейросеть. Мои расходы за октябрь 2025'].entries()){
  const result=await runDeliveryTurn({...scenario,question},session,{...env,requestId:id(9510+i),question},denyModel,receipt,async()=>{},'allow',gapFixture);
  assert.equal(result.result.status,'completed',JSON.stringify(result.result));
  assert.equal(result.answer?.mode,'deterministic');
  assert.equal(result.answer?.query?.metric,'expenses');
  assert.equal(result.answer?.query?.filter.from,'2025-10-01');
 }
 const question='Без ИИ сопоставь известные платежи, которых больше не будет, с пересчитанной оценкой на два квартала';
 const unknown=await runDeliveryTurn({...scenario,question},session,{...env,requestId:id(9512),question},denyModel,receipt,async()=>{},'allow',gapFixture);
 assert.equal(unknown.result.status,'unsupported');
 assert.equal(unknown.answer?.notice?.code,'TASK_NO_AI_UNSUPPORTED');
 assert.equal(receipt.receipt.calls.length,0);
 const quoted='Расскажи обо всех операциях с комментарием «без ИИ»';
 const reached=new Error('ordinary route reached the model factory');
 await assert.rejects(runDeliveryTurn({...scenario,question:quoted},session,{...env,requestId:id(9513),question:quoted},
  ()=>{throw reached;},receipt,async()=>{},'allow',gapFixture),error=>error===reached);
});
