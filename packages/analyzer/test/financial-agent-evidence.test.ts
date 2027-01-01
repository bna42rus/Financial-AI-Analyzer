import test from 'node:test';
import assert from 'node:assert/strict';
import {inputEvidence,conversationalLink} from '../src/agent/input-evidence.ts';
import {evidencePlan} from '../src/agent/evidence-plan.ts';
import {prepareAgentContext} from '../src/agent/context.ts';
import {LedgerScopeBook,nativeReadAdapters} from '../src/agent/read-tools.ts';
import {agentVersion} from '../src/agent/contracts.ts';
import type {AgentMemo} from '../src/agent/answer.ts';
import type {Environment} from '../src/next/tasks.ts';
const scope={ownerId:'tenant',chatId:'chat',chatEpoch:'3',generation:'4'};
const basis={...scope,requestId:'i',dataRevision:'r',accessRevision:'a',globalRevision:0};
const env=(question:string)=>({scope,requestId:'q',question,date:'2026-03-16',global:{revision:0,filter:{}},dataRevision:'r',accessRevision:'a',catalog:{accounts:[],categories:[],counterparties:[]}} as Environment);
const history=(q:string):AgentMemo=>({version:agentVersion,requestId:'a',question:q,answer:'Ранее рассчитанное значение.',date:'2026-03-16',dataRevision:'r',accessRevision:'a',globalRevision:0,status:'complete',known:inputEvidence(q).known});
test('unseen literals: amounts retain semantic roles, flexible form and estimate provenance',()=>{
 const r=inputEvidence('Цель — семь миллионов. Получаю 143000 на руки, трачу примерно 85000, отложено 260000.');
 const v=(f:string)=>r.known.find(k=>k.field===f);
 assert.equal(v('targetRubles')?.value,'700000000');assert.equal(v('monthlyIncomeRubles')?.value,'14300000');assert.equal(v('monthlyLivingRubles')?.value,'8500000');assert.equal(v('monthlyLivingRubles')?.estimate,true);assert.equal(v('initialRubles')?.value,'26000000');
 for(const q of ['Доход 46000 долларов.','Трачу 45000 в год.','У брата зарплата 72000.','Получаю 84000 или 92000.'])assert.equal(inputEvidence(q).known.filter(v=>v.unit==='money').length,0,q);
 assert.equal(inputEvidence('Если трачу 35000, что изменится?').known.find(k=>k.field==='monthlyLivingRubles')?.conditional,true);
});
test('chat operands survive data refresh, scenario alternatives do not become possessions, unknown money has no binding',()=>{
 const m=history('Цель 7000000. Если отложено 150000, рассчитай срок.');const q='Получаю 160000 на руки. Трачу 95000.';
 const c=prepareAgentContext({...env(q),dataRevision:'s'},m);assert.ok(c.previous);assert.equal(c.previous.answer,null);
 assert.equal(c.known.find(v=>v.field==='targetRubles')?.value,'700000000');assert.ok(!c.known.some(v=>v.field==='initialRubles'));
 assert.equal(prepareAgentContext({...env(q),accessRevision:'z'},m).previous,null);
 for(const t of ['Новая цель: накопить на обучение.','Что такое овердрафт?'])assert.ok(!conversationalLink(t,m,inputEvidence(t).known));
 assert.ok(!inputEvidence('Обсуждались 780 тысяч рублей.').known.some(v=>v.field==='initialRubles'));
});
test('same-chat read selection intersects owner filters; stale selection cannot issue unscoped handles',()=>{
 const m:AgentMemo={...history('Какие мои расходы за март 2026?'),selection:{label:'мой банк',filter:{bankId:'tbank'}}};const e=env('А теперь сравни расходы.');
 const c=prepareAgentContext(e,m);assert.ok(c.previous&&c.issuedQueries.length);assert.ok(c.issuedQueries.every(s=>s.query.filter.bankId==='tbank'&&s.query.filter.from==='2026-03-01'));
 const withPeriod={...m,periods:[{source:'апрель 2026',period:{from:'2026-04-01',through:'2026-04-30'}}]};
 assert.ok(prepareAgentContext(e,withPeriod).issuedQueries.every(s=>s.query.filter.from==='2026-04-01'&&!s.exploratory));
 const stale=prepareAgentContext({...e,dataRevision:'s'},m);assert.ok(stale.inheritedBlocked);assert.equal(stale.issuedQueries.length,0);
 const conflict=prepareAgentContext({...e,global:{...e.global,filter:{bankId:'sber'}}},m);assert.equal(conflict.issuedQueries.length,0);
 assert.equal(prepareAgentContext(env('Что значит доходность?'),m).contextCandidate,null);
});
test('read menu is scope-specific and redundant compatible fields do not change the slice',()=>{
 const book=new LedgerScopeBook(basis),ref=book.issue(basis,'Мои расходы',{name:'query_finances',metric:'expenses',grouping:'none',comparison:'none',filter:{bankId:'tbank'}});
 const other=book.issue(basis,'доходы',{name:'query_finances',metric:'income',grouping:'none',comparison:'none',filter:{bankId:'tbank'}});
 const query=nativeReadAdapters(basis,book,{ledger:async()=>{throw Error('unused');}},()=>false).find(a=>a.descriptor.id==='ledger.query')!;
 const call=(args:Record<string,unknown>)=>query.parse({args,bindings:[]} as any,{basis} as any) as {query:{metric:string;filter:{bankId:string}}};
 for(const args of [{scopeRef:ref},{scopeRef:ref,metric:'expenses',grouping:'none'},{scopeRef:ref,metric:'expenses',grouping:'category'}]){
  assert.equal(call(args).query.filter.bankId,'tbank');assert.equal(call(args).query.metric,'expenses');
 }
 for(const args of [{scopeRef:other,metric:'expenses'},{scopeRef:ref,filter:{}},{scopeRef:'r98'},{scopeRef:ref,ownerId:'different'}])assert.throws(()=>call(args));
 assert.throws(()=>book.resolve({...basis,ownerId:'different'},ref));
});
test('personal evidence on demand; general guidance and forbidden history use do not become data reads',()=>{
 assert.ok(evidencePlan('Посмотри выплаты по кредиту, интересует основной долг и комиссии.').debt);
 assert.ok(evidencePlan('По моей истории помоги понять, сколько смогу накопить.').personal);
 assert.ok(evidencePlan('Без моих операций объясни принцип.').unavailable);
 assert.ok(!evidencePlan('Что такое расходы домохозяйства?').personal);
});

test('user scenario rate and horizon are typed; a quote search and negation are not operands',async()=>{
 const {inputEvidence}=await import('../src/agent/input-evidence.ts');
 for(const q of ['Ставку 8% считаем только условным примером, не предложением банка.','Допустим 7,5% годовых для расчёта.']){
  const r=inputEvidence(q).known.filter(v=>v.field==='annualRatePercent');assert.equal(r.length,1);assert.equal(r[0]?.conditional,true);
 }
 for(const q of ['Я не говорил, что ставка 8%.','Какие банки сейчас дают под 8%?','Сравни ставку 8% или 12%.','Не используйте ставку 8%.','Сократим расходы, допустим 8% для примера.','Ставку 3% в месяц считаем условным примером.'])assert.ok(!inputEvidence(q).known.some(v=>v.field==='annualRatePercent'),q);
 assert.equal(inputEvidence('Цель на десять лет.').known.find(v=>v.field==='months')?.value,'120');
 assert.deepEqual(inputEvidence('Выписка за 10 лет, а цель на два года.').known.filter(v=>v.field==='months').map(v=>v.value),['24']);
});

test('unbound topic is user-only with no figures or handles and does not outlive its authorization',()=>{
 const m={...history('Коплю 375000 рублей на поездку, запас не трогать.'),answer:'Чужой результат 12456',selection:{label:'частный банк',filter:{bankId:'tbank'}}};
 const e=env('Поездка теперь намечена на зиму. Как это изменит решение?'),c=prepareAgentContext(e,m);
 assert.equal(c.previous,null);assert.ok(c.contextCandidate?.question.includes('запас не трогать'));assert.doesNotMatch(JSON.stringify(c.contextCandidate),/375000|12456|tbank|частный банк/);assert.equal(c.inherited,null);assert.ok(!c.known.some(k=>k.value==='37500000'));
 for(const patch of [{date:'2026-03-17'},{dataRevision:'x'},{accessRevision:'x'},{global:{revision:1,filter:{}}}])assert.equal(prepareAgentContext({...e,...patch},m).contextCandidate,null);
 for(const q of ['Новая тема: что купить?','Что означает доходность?','Накопления поменялись. Мои операции не используй.'])assert.equal(prepareAgentContext(env(q),m).contextCandidate,null);
});

test('on-demand plan capability has an owner witness and no unresolved narrower filter',async()=>{
 const {wholePlanCandidate,planningAnchor,conversationPolicy}=await import('../src/agent/conversation-policy.ts');
 assert.equal(wholePlanCandidate('Мне иногда платят за смены. Как спланировать учёбу?'),true);
 assert.equal(wholePlanCandidate('Коплю на обучение, доход меняется. Как распределить взносы?'),true);
 for(const q of ['Расскажи о способах накопления','Мне нужна сумма в категории «Такси»','У коллеги накопления. Как выбрать?','Мне нужен план только за март','Мне нужен расчёт по банковской карте','Мой остаток на счете?'])assert.equal(wholePlanCandidate(q),false,q);
 for(const q of ['Мои операции не используй.','Без моей истории скажи общие принципы.','Не обращайся к моим выпискам.'])assert.equal(conversationPolicy(q).deny,true,q);
 assert.equal(planningAnchor('чужая ситуация'),false);
});

test('an additive grouped projection may cover only the same scoped scalar, not a different time, measure, selection or statistic',async()=>{
 const {sameAdditiveProjection:fits}=await import('../src/agent/loop.ts');
 const q={name:'query_finances' as const,metric:'expenses' as const,grouping:'none' as const,comparison:'none' as const,filter:{bankId:'tbank',from:'2026-10-01',through:'2026-10-31'}};
 const g={...q,grouping:'category' as const};assert.ok(fits(q,g));
 for(const b of [{...g,metric:'income' as const},{...g,filter:{...g.filter,bankId:'sber'}},{...g,filter:{...g.filter,from:'2026-10-02'}},{...g,comparison:'previous' as const},{...g,options:{statistic:'mean' as const}}])assert.equal(fits(q,b),false);
});

test('sole historical month uses the latest occurrence on the supplied civil day; forecasts/explicit years and comparison ambiguity are not rewritten',async()=>{
 const {historicalReadPeriodFacts:hist,historicalReadPeriodExpression:single,periodExpression}=await import('../src/next/period.ts');
 const {interpret}=await import('../src/registry.ts');
 const october='Расходы за октябрь',q='За октябрь и за февраль';
 for(const [d,want] of [['2026-09-30','2025-10-01'],['2026-10-01','2026-10-01'],['2026-12-31','2026-10-01'],['2027-01-01','2026-10-01'],['2027-10-01','2027-10-01']] as const){
  assert.equal(hist(october,d)[0]!.period.from,want);assert.equal(single('октябрь',october,d).from,want);
  assert.equal(interpret('Мои расходы за октябрь',{},undefined,new Date(d+'T12:00:00Z')).query?.filter.from,want);
 }
 assert.equal(single('за февраль','Расходы за февраль','2024-02-03').through,'2024-02-29');
 assert.equal(single('в октябре','Траты в октябре до 2000 рублей','2027-01-01').from,'2026-10-01');
 assert.equal(single('в октябре в этом году','Траты в октябре в этом году','2027-01-01').from,'2027-10-01');
 assert.equal(single('октябрь 2028','Траты за октябрь 2028','2027-01-01').from,'2028-10-01');
 assert.equal(hist('Траты «Май» за октябрь','2027-01-01').length,1);
 assert.equal(periodExpression('в октябре','Планирую поездку в октябре','2027-01-01').from,'2027-10-01'); // a goal date is not a history read
 assert.throws(()=>single('2027-10',october,'2027-01-01'),/MISMATCH/);
 assert.throws(()=>hist(q,'2027-01-01'),/AMBIGUOUS/);
 assert.throws(()=>hist('Что будет за следующий октябрь?','2027-01-01'),/AMBIGUOUS/);
 const ctx=prepareAgentContext(env(q),undefined,undefined,true);assert.ok(ctx.calendarUnresolved);assert.equal(ctx.issuedQueries.length,0); // no wider 12m fallback
 const prior={from:'2023-03-01',through:'2023-03-31'};assert.equal(single('май','А за май?','2027-01-01',prior).from,'2023-05-01');
 assert.deepEqual(hist('Сравни за октябрь 2025 и за февраль 2026','2027-01-01').map(f=>f.period.from),['2025-10-01','2026-02-01']);
 assert.equal(hist('Расходы за октябрь', '2027-01-01')[0]!.period.through,'2026-10-31');
});
