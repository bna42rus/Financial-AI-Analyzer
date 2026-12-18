import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseAcceptanceFixture,evaluateFixtureTurn,routeObservationSummary} from './analyzer-acceptance-fixture.ts';
import {recognitionLegacyAssertions} from './analyzer-recognition-regression.ts';
import {acceptanceClockDay,calendarExpected} from './analyzer-calendar-oracle.ts';
const check={id:'groups',path:'answer.result.points',op:'point_values',value:{metric:'expenses',values:['100','200','200']}};
const data={version:'cashneuro-acceptance-fixture/1',id:'proof',corpus:'public_dev',dataSet:'standard_ledger',scenarios:[{id:'one',links:['S27'],variant:'baseline',turns:[{text:'Расходы',status:'completed',route:'server',checks:[check],rowSelections:[{path:'answer.result.points',labels:[1,2,3]}]}]}]};
const turn=()=>({scenario:'one',turn:1,links:['S27'],variant:'baseline',expected:parseAcceptanceFixture(JSON.stringify(data)).scenarios[0].turns[0]});
const receipt={calls:0,billing:[],heldAtoms:'0',timings:{calls:[],route:'server'}};
const response=(rows)=>({result:{status:'completed'},answer:{result:{points:rows}}});
const rows=[{operationId:'a',values:{expenses:'100'}},{operationId:'b',values:{expenses:'200'}},{operationId:'c',values:{expenses:'200'}}];
const labels=new Map([['a',1],['b',2],['c',3]]);
test('exact displayed group multiset and row identity catch same-total wrong data and duplicates',()=>{
 assert.deepEqual(evaluateFixtureTurn(turn(),response([...rows].reverse()),receipt,undefined,undefined,labels).checks,[]);
 assert.equal(evaluateFixtureTurn(turn(),response([{operationId:'a',values:{expenses:'300'}},rows[1],{operationId:'c',values:{expenses:'0'}}]),receipt,undefined,undefined,labels).checks[0].check,'groups');
 assert.equal(evaluateFixtureTurn(turn(),response([rows[0],rows[1],rows[1]]),receipt,undefined,undefined,labels).checks[0].check,'exact-displayed-rows');
 assert.equal(evaluateFixtureTurn(turn(),response(rows),receipt).checks[0].check,'exact-displayed-rows');
});
test('recognition regression retains the legacy assertion identity and checks the exact point sequence',()=>{
 const fixture=parseAcceptanceFixture(JSON.stringify(data)),scenario=fixture.scenarios[0];
 const migrated={caseId:'proof/one',fixture,scenario,turn:1,expected:scenario.turns[0],probeRequired:false};
 assert.deepEqual(recognitionLegacyAssertions(migrated,response(rows)),[{id:'old:groups',status:'PASS'}]);
 assert.deepEqual(recognitionLegacyAssertions(migrated,response([...rows].reverse())),[{id:'old:groups',status:'FAIL'}]);
});
test('closed fixture rejects arbitrary projection path, invalid labels and malformed point values',()=>{
 for(const patch of [{checks:[{...check,path:'answer.text'}]},{checks:[{...check,value:{metric:'__proto__',values:['1']}}]},{checks:[{...check,value:{metric:'expenses',values:[1]}}]},{rowSelections:[{path:'answer.result.points',labels:[1,1]}]}]){
  const copy=structuredClone(data);Object.assign(copy.scenarios[0].turns[0],patch);assert.throws(()=>parseAcceptanceFixture(JSON.stringify(copy)),/ACCEPTANCE_FIXTURE_INVALID/);
 }
});

test('a successful observation cannot conceal an expected route that failed, was different or not executed',()=>{
 const one={expected:'strong_direct',actual:'strong_direct',ok:true};
 assert.equal(routeObservationSummary([one,{expected:'strong_direct',actual:'weak_one',ok:false}],false).strong_direct.status,'FAIL');
 assert.equal(routeObservationSummary([one,{expected:'strong_direct',ok:false}],true).strong_direct.status,'BLOCKED');
 assert.equal(routeObservationSummary([one],false).strong_direct.status,'PASS');
});

test('relative calendar oracle independently resolves previous month, day, week, rolling and complete month boundaries',()=>{
 const g=(period,anchor,metric='expenses')=>calendarExpected({period,metric},anchor);
 assert.deepEqual(g('previous_month','2026-12-03'),{from:'2026-11-01',through:'2026-11-30',value:'740000',labels:[10,11,12,13,15,16,17]});
 assert.deepEqual(g('today','2026-12-03'),{from:'2026-12-03',through:'2026-12-03',value:'0',labels:[]});
 assert.deepEqual(g('yesterday','2026-12-03'),{from:'2026-12-02',through:'2026-12-02',value:'30000',labels:[19]});
 assert.deepEqual(g('current_week','2026-12-03'),{from:'2026-11-30',through:'2026-12-03',value:'110000',labels:[18,19]});
 assert.equal(g('last_three_complete_months','2026-12-03').from,'2026-09-01');
 assert.equal(g('last_three_complete_months','2026-12-03','income').value,'9230000');
 assert.equal(g('last_three_months','2027-05-31').from,'2027-02-28');
 assert.equal(g('last_three_months','2028-05-31').from,'2028-02-29');
 assert.equal(g('last_90_days','2026-12-03').from,'2026-09-05');
 assert.equal(acceptanceClockDay(new Date('2026-12-03T21:00:00Z')),'2026-12-04');
});
test('calendar fixture refuses incorrect anchor, period, amount or selection',()=>{
 const raw=structuredClone(data);const t=raw.scenarios[0].turns[0];delete t.rowSelections;
 t.checks=[{id:'grouping',path:'answer.query.grouping',op:'eq',value:'none'}];t.calendarOracle={period:'previous_month',metric:'expenses'};
 const parsed=parseAcceptanceFixture(JSON.stringify(raw)),turn={scenario:'one',turn:1,links:['S27'],variant:'baseline',expected:parsed.scenarios[0].turns[0]};
 const result={result:{status:'completed'},answer:{query:{metric:'expenses',grouping:'none',filter:{from:'2026-11-01',through:'2026-11-30'}},analysis:{value:'740000'}}};
 const labels=[10,11,12,13,15,16,17];
 assert.deepEqual(evaluateFixtureTurn(turn,result,receipt,labels,undefined,undefined,'2026-12-03').checks,[]);
 assert.ok(evaluateFixtureTurn(turn,result,receipt,labels,undefined,undefined,'2027-01-03').checks.length);
 assert.ok(evaluateFixtureTurn(turn,result,receipt,labels).checks.length);
 assert.ok(evaluateFixtureTurn(turn,result,receipt,[10],undefined,undefined,'2026-12-03').checks.length);
 t.selection=[1];assert.throws(()=>parseAcceptanceFixture(JSON.stringify(raw)),/ACCEPTANCE_FIXTURE_INVALID/);
});

test('goal acceptance vectors independently verify monthly balances, target patches and skipped contributions',async()=>{
 const {readFile}=await import('node:fs/promises');
 const fixture=parseAcceptanceFixture(await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/empty-goal-advice.json',import.meta.url),'utf8'));
 const selected=fixture.scenarios.filter(s=>/^goal-(skipped-payments|projected-gap|price-change)-/u.test(s.id));
 assert.equal(selected.length,12);
 const variants=['baseline','conversational','structural','boundary'];
 for(const family of ['skipped-payments','projected-gap','price-change']){
  assert.deepEqual(selected.filter(s=>s.id.startsWith('goal-'+family+'-')).map(s=>s.variant).sort(),[...variants].sort());
 }
 for(const s of selected){
  let initial,target,months,amounts;
  for(const [index,t] of s.turns.entries()){
   const q=t.text;
   const label=name=>new RegExp(name+' (\\d+) рублей','u').exec(q)?.[1];
   if(index===0){
    initial=label('начальная сумма');target=label('цель');months=Number(/срок (\d+) месяца/u.exec(q)?.[1]);
    assert.ok(initial&&target&&Number.isSafeInteger(months)&&months>0,s.id);
    assert.ok(q.includes('ставка 0%'),s.id);
   }else if(s.id.startsWith('goal-price-change-')){
    assert.match(q,/^Теперь цель \d+ рублей$/u);
    target=label('цель');assert.ok(target,s.id);
   }else{
    assert.match(q,/^Замени список пополнения в конце месяца:/u);
   }
   if(index===0||s.id.startsWith('goal-skipped-payments-')){
    const list=[...q.matchAll(/(\d+):(\d+) рублей/gu)];
    assert.equal(list.length,months,s.id);
    const previous=amounts;
    amounts=new Map(list.map(m=>[Number(m[1]),BigInt(m[2])*100n]));
    assert.equal(amounts.size,months,s.id);
    if(index){
     const changed=[...amounts.keys()].filter(m=>amounts.get(m)!==previous.get(m));
     assert.deepEqual(changed,[2,3],s.id);
     assert.equal(amounts.get(2),0n);assert.equal(amounts.get(3),0n);
    }
   }
   let balance=BigInt(initial)*100n;
   const schedule=Array.from({length:months},(_,i)=>{
    const month=i+1;assert.ok(amounts.has(month),s.id);
    const value=amounts.get(month);balance+=value;
    return {month,amountMinor:String(value),closingMinor:String(balance)};
   });
   const shortfall=BigInt(target)*100n-balance;
   const value={result:{status:'completed'},answer:{calculation:{kind:'savings_schedule',input:{initialRubles:initial,targetRubles:target,annualRatePercent:'0',months},metrics:[{value:String(balance)},{value:'0'},{value:String(balance)},{value:String(shortfall>0n?shortfall:0n)}],rows:schedule}}};
   const turn={scenario:s.id,links:s.links,variant:s.variant,turn:index+1,expected:t};
   const result=evaluateFixtureTurn(turn,value,receipt);
   assert.equal(result.statusOk,true,s.id);assert.equal(result.routeOk,true,s.id);
   assert.deepEqual(result.checks,[],s.id);
   const wrong=structuredClone(value);
   wrong.answer.calculation.rows[1].amountMinor=String(BigInt(schedule[1].amountMinor)+100n);
   assert.ok(evaluateFixtureTurn(turn,wrong,receipt).checks.some(c=>c.check==='amount-2'),s.id+' wrong monthly contribution');
   const wrongTarget=structuredClone(value);wrongTarget.answer.calculation.input.targetRubles=String(BigInt(target)+1n);
   assert.ok(evaluateFixtureTurn(turn,wrongTarget,receipt).checks.some(c=>c.check==='target'),s.id+' changed target');
   const mutation=structuredClone(value);mutation.answer.proposal={};
   assert.ok(evaluateFixtureTurn(turn,mutation,receipt).checks.some(c=>c.check==='no-write'),s.id+' write proposal');
  }
 }
});

test('vacation goal vectors independently reconcile available monthly money, ceiling rounding and infeasible deadlines',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {evaluateChecks}=await import('./analyzer-acceptance-fixture.ts');
 const fixture=parseAcceptanceFixture(await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/empty-goal-advice.json',import.meta.url),'utf8'));
 const facts={
  baseline:{target:360000,initial:30000,income:120000,expenses:90000,months:12},
  conversational:{target:180000,initial:20000,income:90000,expenses:70000,months:9},
  structural:{target:240000,initial:40000,income:125000,expenses:75000,months:5},
  boundary:{target:250000,initial:50000,income:100000,expenses:75000,months:8}
 };
 const selected=fixture.scenarios.filter(s=>s.id.startsWith('goal-vacation-deadline-'));
 assert.equal(selected.length,4);
 for(const s of selected){
  const {target,initial,income,expenses,months}=facts[s.variant];
  const q=s.turns[0].text;
  for(const amount of [target,initial,income,expenses])assert.ok(q.includes(String(amount))||amount%1000===0&&q.includes(String(amount/1000)+' тысяч'),s.id+' literal '+amount);
  const targetMinor=BigInt(target)*100n,initialMinor=BigInt(initial)*100n,available=BigInt(income-expenses)*100n;
  const need=targetMinor-initialMinor,ceil=(n,d)=>(n+d-1n)/d;
  const input={targetRubles:target+'.00',initialRubles:initial+'.00',annualRatePercent:'0'};
  const first={result:{status:'completed'},answer:{calculation:{kind:'goal_term',input,metrics:[{}, {value:String(available)},{value:String(ceil(need,available))}]}}};
  assert.equal(s.turns[0].route,'weak_review');assert.equal(s.turns[0].status,'completed');
  assert.deepEqual(evaluateChecks(first,s.turns[0].checks),[],s.id);
  if(s.variant==='boundary'){
   assert.equal(s.turns.length,3);assert.ok(ceil(need,7n)>available);
   const conflict={result:{status:'waiting',preparation:{code:'TASK_GOAL_BUDGET_CONFLICT'}},answer:{mode:'clarification',text:'доступно не более'}};
   const bad=evaluateFixtureTurn({scenario:s.id,links:s.links,variant:s.variant,turn:2,expected:s.turns[1]},conflict,receipt);
   assert.equal(bad.statusOk,true);assert.equal(bad.routeOk,true);assert.deepEqual(bad.checks,[]);
  }else assert.equal(s.turns.length,2);
  const required=ceil(need,BigInt(months));assert.ok(required<=available);
  const expected=s.turns.at(-1),projection={result:{status:'completed'},answer:{calculation:{kind:'savings_goal',input:{...input,months},metrics:[{}, {value:String(required)}],rows:Array.from({length:months},()=>({}))}}};
  assert.ok(expected.text.includes(String(months)));
  const turn={scenario:s.id,links:s.links,variant:s.variant,turn:s.turns.length,expected};
  const result=evaluateFixtureTurn(turn,projection,receipt);
  assert.equal(result.statusOk,true);assert.equal(result.routeOk,true);assert.deepEqual(result.checks,[],s.id);
  projection.answer.calculation.metrics[1].value=String(required-1n);
  assert.ok(evaluateFixtureTurn(turn,projection,receipt).checks.some(c=>c.check==='contribution'),s.id+' underfunded by one kopeck');
 }
});

test('deep financial vectors are reproducible, parseable and reject altered schedules',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildFinancialAcceptance}=await import('./analyzer-financial-deep-vectors.mjs');
 const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json',import.meta.url),'utf8');
 const raw=JSON.parse(bytes);
 assert.deepEqual(raw,buildFinancialAcceptance());
 const fixture=parseAcceptanceFixture(bytes);
 assert.equal(fixture.scenarios.length,76);
 assert.equal(fixture.scenarios.reduce((n,s)=>n+s.turns.length,0),116);
 assert.equal(fixture.corpus,'public_dev');
 const {evaluateChecks}=await import('./analyzer-acceptance-fixture.ts');
 for(const s of fixture.scenarios)for(const t of s.turns){
  const paths=t.checks.filter(c=>c.op==='eq'&&/\.rows$|\.days$/u.test(c.path));
  for(const check of paths){
   const projection={};let cursor=projection;const segments=check.path.split('.');
   for(const segment of segments.slice(0,-1)){cursor[segment]??={};cursor=cursor[segment];}
   cursor[segments.at(-1)]=structuredClone(check.value);
   assert.deepEqual(evaluateChecks(projection,[check]),[],s.id);
   if(check.value.length){
    const row=cursor[segments.at(-1)][0];
    row.closingMinor=String(BigInt(row.closingMinor)+1n);
    assert.deepEqual(evaluateChecks(projection,[check]),[{check:check.id,path:check.path,op:check.op}],s.id);
   }
  }
 }
});

test('deep planning fixtures reproduce inverse bounds and detect a one-kopeck or one-month deviation',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildPlanningAcceptance}=await import('./analyzer-planning-deep-vectors.mjs');
 const {evaluateChecks}=await import('./analyzer-acceptance-fixture.ts');
 const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/empty-planning-deep-variants.json',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(bytes),buildPlanningAcceptance());
 const fixture=parseAcceptanceFixture(bytes);
 assert.equal(fixture.scenarios.length,56);
 assert.equal(fixture.scenarios.flatMap(s=>s.turns).length,84);
 for(const scenario of fixture.scenarios)for(const turn of scenario.turns){
  for(const check of turn.checks.filter(c=>c.op==='eq'&&/\.metrics\.\d+\.value$/.test(c.path))){
   const segments=check.path.split('.'),projection={};let cursor=projection;
   for(const segment of segments.slice(0,-1)){cursor[segment]??={};cursor=cursor[segment];}
   cursor[segments.at(-1)]=check.value;
   assert.deepEqual(evaluateChecks(projection,[check]),[],scenario.id);
   cursor[segments.at(-1)]=String(BigInt(check.value)+1n);
   assert.equal(evaluateChecks(projection,[check]).length,1,scenario.id);
  }
 }
});

test('deep ledger fixtures are deterministic and preserve exact selected operation labels',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildLedgerAcceptance}=await import('./analyzer-ledger-deep-vectors.mjs');
 const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/standard-ledger-deep-analytics.json',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(bytes),buildLedgerAcceptance());
 const fixture=parseAcceptanceFixture(bytes);
 assert.equal(fixture.scenarios.length,71);
 assert.equal(fixture.scenarios.flatMap(s=>s.turns).length,103);
 for(const scenario of fixture.scenarios)for(const turn of scenario.turns){
  if(turn.selection)assert.equal(new Set(turn.selection).size,turn.selection.length,scenario.id);
 }
});

test('relative savings and recurring oracles change at month boundaries without accepting fabricated evidence',async()=>{
 const {calendarExpected,calendarAnalysisChecks,validCalendarOracle}=await import('./analyzer-calendar-oracle.ts');
 const {evaluateChecks}=await import('./analyzer-acceptance-fixture.ts');
 const base={period:'last_three_complete_months',metric:'expenses',analysis:'savings'};
 const recurring={...base,metric:'gross_expenses',analysis:'recurring'};
 const protectedSpec={...base,analysis:'savings_without_cafe'};
 assert.equal(validCalendarOracle({...base,metric:'income'}),false);
 assert.equal(validCalendarOracle({...recurring,period:'today'}),false);
 assert.deepEqual(calendarExpected(base,'2026-12-09'),{from:'2026-09-01',through:'2026-11-30',value:'1350000',labels:[1,2,3,4,8,10,11,12,13,15,16,17]});
 assert.equal(calendarExpected(base,'2027-01-01').value,'1460000');
 assert.deepEqual(calendarExpected(protectedSpec,'2026-12-09'),calendarExpected(base,'2026-12-09'));
 assert.equal(calendarAnalysisChecks(protectedSpec,calendarExpected(protectedSpec,'2026-12-09')).find(c=>c.id==='calendar-savings-count').value,0);
 assert.equal(calendarExpected(recurring,'2026-12-09').value,'1390000');
 const gold=calendarExpected(recurring,'2026-12-09'),checks=calendarAnalysisChecks(recurring,gold);
 const expected={answer:{analysis:{recurring:[
  {merchant:'Магазин A',count:2,totalMinor:'540000',regular:false},
  {merchant:'Магазин B',count:2,totalMinor:'360000',regular:false},
  {merchant:'Кафе D',count:2,totalMinor:'220000',regular:false},
  {merchant:'Такси C',count:2,totalMinor:'150000',regular:false},
  {merchant:'Связь E',count:2,totalMinor:'100000',regular:false}
 ]}}};
 assert.deepEqual(evaluateChecks(expected,checks),[]);
 expected.answer.analysis.recurring[0].count=3;
 assert.ok(evaluateChecks(expected,checks).some(c=>c.check==='calendar-count-0'));
 assert.equal(calendarAnalysisChecks(recurring,calendarExpected(recurring,'2027-01-01')).find(c=>c.id==='calendar-regular-0').value,true);
 assert.deepEqual(calendarExpected(base,'2025-01-01').labels,[]);
 assert.equal(calendarAnalysisChecks(base,calendarExpected(base,'2025-01-01'))[0].value,0);
});

test('dialogue vectors reproduce independently checked schedules, baseline amounts and previous-year boundaries',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildDialogueFixtures}=await import('./analyzer-dialogue-vectors.mjs');
 for(const f of buildDialogueFixtures()){
  const raw=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');
  assert.deepEqual(JSON.parse(raw),f);parseAcceptanceFixture(raw);
 }
 assert.deepEqual(calendarExpected({period:'previous_year',metric:'expenses'},'2027-01-01'),{from:'2026-01-01',through:'2026-12-31',value:'1460000',labels:[1,2,3,4,8,10,11,12,13,15,16,17,18,19]});
 assert.equal(calendarExpected({period:'previous_year',metric:'income'},'2026-12-09').value,'0');
});


test('scoped ledger vectors require every filter, preserve strict boundaries and match frozen exact labels',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildScopedLedgerAcceptance}=await import('./analyzer-scoped-ledger-vectors.mjs');
 const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/standard-ledger-scoped-conditions.json',import.meta.url),'utf8');
 const fixture=buildScopedLedgerAcceptance();assert.deepEqual(JSON.parse(bytes),fixture);parseAcceptanceFixture(bytes);
 assert.equal(fixture.scenarios.length,16);
 const intersections=fixture.scenarios.filter(s=>s.links.includes('A04-08'));
 assert.deepEqual(intersections.map(s=>s.turns[0].selection),[[1],[12],[1,10],[]]);
 assert.deepEqual(intersections.map(s=>s.turns[0].checks.find(c=>c.id==='value').value),['240000','200000','540000','0']);
 assert.deepEqual(intersections.map(s=>s.turns[0].checks.find(c=>c.id==='strict-threshold').value),['100001','160001','200001','300001']);
 for(const s of fixture.scenarios){assert.equal(s.turns[0].route,'server');assert.ok(s.turns[0].checks.some(c=>c.id==='no-write'));}
});


test('financial decision fixture reproduces independently computed schedules, signed returns and contract costs',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildFinancialDecisionAcceptance}=await import('./analyzer-financial-decision-vectors.mjs');
 const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/empty-financial-decision-variants.json',import.meta.url),'utf8');
 const f=buildFinancialDecisionAcceptance();assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);
 assert.equal(f.scenarios.length,45);
 const by=id=>f.scenarios.find(s=>s.id===id);
 const v=(id,turn,check)=>by(id).turns[turn].checks.find(c=>c.id===check).value;
 assert.equal(v('insurance-contract-comparison-boundary',0,'v1-metric-4'),'0');
 assert.equal(v('insurance-contract-comparison-conversational',0,'v2-metric-4'),'1100000');
 assert.equal(v('investment-growth-and-loss-boundary',0,'v2-metric-5'),'-110000');
 assert.equal(v('real-return-two-scenarios-baseline',0,'v2-real'),'-1.82');
 assert.equal(v('real-return-two-scenarios-boundary',0,'v2-real'),'-100.00');
 assert.equal(by('identical-real-return-conflict-boundary').turns[0].status,'unsupported');
 assert.equal(v('interest-free-installment-structural',0,'total'),'1234567');
 assert.equal(v('tax-rule-change-baseline',0,'metric-3'),'13000');
 assert.equal(v('tax-rule-change-baseline',3,'metric-3'),'13700');
});


test('analytical comparison fixture independently verifies exact selections and ratio, mean and date oracles',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildAnalyticalComparisonAcceptance}=await import('./analyzer-analytical-comparison-vectors.mjs');
 const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/standard-ledger-analytical-comparison.json',import.meta.url),'utf8');
 const f=buildAnalyticalComparisonAcceptance();assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);
 assert.equal(f.scenarios.length,80);
 const by=id=>f.scenarios.find(s=>s.id===id).turns[0];
 assert.equal(by('rank-category-declines-conversational').checks.find(c=>c.id==='through').value,'2026-12-03');
 assert.equal(by('compare-calendar-day-means-conversational').checks.find(c=>c.id==='calendar-days').value,3);
 assert.equal(by('compare-calendar-day-means-boundary').checks.find(c=>c.id==='percent-change').value,null);
 assert.equal(by('daily-calendar-mean-baseline').checks.find(c=>c.id==='days').value,31);
 assert.equal(by('daily-calendar-mean-baseline').checks.find(c=>c.id==='daily').value,'19677');
 assert.equal(by('day-versus-purchase-mean-baseline').checks.find(c=>c.id==='purchase-mean').value,'122000');
 assert.equal(by('rank-category-declines-conversational').checks.find(c=>c.id==='label-0').value,'Продукты');
 assert.equal(by('rank-expense-months-baseline').checks.find(c=>c.id==='month-0').value,'2026-11-01');
 assert.equal(by('expense-category-share-baseline').checks.find(c=>c.id==='share-bps').value,'984');
 assert.deepEqual(by('expense-category-share-baseline').sectionSelections[0].labels,[2]);
 assert.equal(by('expense-category-share-boundary').checks.find(c=>c.id==='sections').value,2);
 assert.equal(by('mean-purchase-comparison-baseline').checks.find(c=>c.id==='previous').value,'122000');
 assert.deepEqual(by('transfer-list-versus-net-baseline').selection,[5,6,7]);
 assert.equal(by('physical-debit-reconciliation-baseline').checks.find(c=>c.id==='total').value,'1110000');
 const refundOnly=f.scenarios.find(s=>s.id==='refund-date-conservation-boundary').turns;
 assert.equal(refundOnly[2].checks.find(c=>c.id==='total').value,'-40000');
 assert.deepEqual(refundOnly[2].selection,[13]);
});

test('live fixture registry resolves public live corpora and rejects isolated fixtures before execution',async()=>{
 const {loadPublicAcceptanceFixtures}=await import('./analyzer-v2-coverage.mjs');
 const {resolveBuiltinLiveFixture}=await import('./resolve-analyzer-live-fixture.mjs');
 const {acceptanceBatches}=await import('./analyzer-acceptance-batches.mjs');
 const {assertLiveAcceptanceFixture}=await import('./analyzer-acceptance-fixture.ts');
 const fs=await loadPublicAcceptanceFixtures(),plan=acceptanceBatches(fs);
 for(const f of fs){
  if(f.execution!==undefined){
   const code=f.execution==='isolated_read'?/ACCEPTANCE_ISOLATED_READ_ONLY/:/ACCEPTANCE_ISOLATED_PROPOSAL_ONLY/;
   assert.throws(()=>assertLiveAcceptanceFixture(f),code);
   await assert.rejects(resolveBuiltinLiveFixture(f.id),code);
   assert.ok(plan.isolatedProposalFixtures.some(s=>s.fixture===f.id));
   assert.ok(!plan.batches.some(b=>b.fixture===f.id));
  }
  else {assertLiveAcceptanceFixture(f);assert.ok((await resolveBuiltinLiveFixture(f.id)).endsWith('/'+f.id+'.json'));}
 }
 for(const id of ['../standard-ledger-variants','unknown',''])await assert.rejects(resolveBuiltinLiveFixture(id),/ACCEPTANCE_FIXTURE_UNKNOWN/);
 const copy=structuredClone(data);copy.scenarios[0].turns[0].checks=[{id:'kind',path:'answer.proposal.intent.kind',op:'eq',value:'operation'}];delete copy.scenarios[0].turns[0].rowSelections;
 copy.scenarios[0].turns[0].proposalOracle={source:'previous_read',labels:[1],impact:[1]};
 assert.throws(()=>parseAcceptanceFixture(JSON.stringify(copy)),/ACCEPTANCE_FIXTURE_INVALID/);
 copy.execution='isolated_proposal';assert.throws(()=>assertLiveAcceptanceFixture(parseAcceptanceFixture(JSON.stringify(copy))),/ACCEPTANCE_ISOLATED_PROPOSAL_ONLY/);
 copy.scenarios[0].turns[0].proposalOracle.labels=[1,1];assert.throws(()=>parseAcceptanceFixture(JSON.stringify(copy)),/ACCEPTANCE_FIXTURE_INVALID/);
});

test('isolated proposal corpus freezes exact labels, entity references and negative cases independently',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildProposalAcceptance}=await import('./analyzer-proposal-vectors.mjs');
 for(const f of buildProposalAcceptance()){
  const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');
  assert.deepEqual(JSON.parse(bytes),f);assert.equal(parseAcceptanceFixture(bytes).execution,'isolated_proposal');
 }
 const [ops,entities]=buildProposalAcceptance();
 assert.equal(ops.scenarios.length,44);assert.equal(entities.scenarios.length,52);
 const s=ops.scenarios.find(s=>s.id==='purchase-category-boundary');
 assert.deepEqual(s.turns[0].selection,[10,12,13]);assert.equal(s.turns[1].status,'failed');
 assert.equal(ops.scenarios.find(s=>s.id==='split-purchase-boundary').turns[1].checks[0].value,'ASSISTANT_SPLIT_SUM_MISMATCH');
});

test('linked proposal corpus freezes refund capacity, identity evidence and isolated-only labels',async()=>{
 const {readFile}=await import('node:fs/promises');const {buildLinkedProposalAcceptance}=await import('./analyzer-linked-proposal-vectors.mjs');
 const f=buildLinkedProposalAcceptance(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(bytes),f);assert.equal(parseAcceptanceFixture(bytes).scenarios.length,44);
 const s=f.scenarios.find(s=>s.id==='link-refund-conversational');assert.deepEqual(s.turns[1].proposalOracle.labels,[23,24]);assert.equal(s.turns[1].checks.find(c=>c.id==='amount').value,'15000');
 const bad=structuredClone(f);delete bad.execution;assert.throws(()=>parseAcceptanceFixture(JSON.stringify(bad)),/ACCEPTANCE_FIXTURE_INVALID/);
});

test('bank-information corpus preserves complete evidence and rejects action/current-rate suffixes',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildBankInformationAcceptance}=await import('./analyzer-bank-information-vectors.mjs');
 const {nextInformationText}=await import('../packages/analyzer/src/next/information.ts');
 const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/empty-bank-information.json',import.meta.url),'utf8');
 const raw=buildBankInformationAcceptance();assert.deepEqual(JSON.parse(bytes),raw);parseAcceptanceFixture(bytes);
 assert.equal(raw.scenarios.length,48);assert.equal(new Set(raw.scenarios.flatMap(s=>s.links)).size,12);
 for(const s of raw.scenarios){
  const t=s.turns[0],text=nextInformationText(t.text);
  assert.ok(text,s.id);
  for(const c of t.checks.filter(c=>c.op==='contains'))assert.ok(text.includes(c.value),s.id+' '+c.id+' '+c.value);
  const stem=t.text.replace(/[?!.]+$/u,'');
  for(const suffix of [' и измени мои операции','; посчитай кредит на 100000 рублей',' и назови текущую ставку сегодня'])
   assert.equal(nextInformationText(stem+suffix),null,s.id+' '+suffix);
 }
});

test('credit reconciliation freezes independent principal, costs and mixed accounting totals',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildCreditReconciliationScenarios}=await import('./analyzer-credit-reconciliation-vectors.mjs');
 const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/credit-ledger-variants.json',import.meta.url),'utf8');
 const fixture=parseAcceptanceFixture(bytes);
 assert.deepEqual(JSON.parse(bytes).scenarios.slice(6),buildCreditReconciliationScenarios());
 assert.equal(fixture.scenarios.length,10);
 const values=scenario=>scenario.turns.map(t=>t.checks.find(c=>c.id==='total').value);
 assert.deepEqual(values(fixture.scenarios[6]),['4000000','3000000','1000000','200000','2500000']);
 assert.deepEqual(values(fixture.scenarios[9]),['0','0','0','0','0']);
});

test('goal-history variants independently reconcile savings, confirmations, repeated application and restored baseline',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildGoalHistoryScenarios}=await import('./analyzer-goal-history-vectors.mjs');
 const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/goal-history-advice.json',import.meta.url),'utf8');
 const raw=JSON.parse(bytes);parseAcceptanceFixture(bytes);
 assert.deepEqual(raw.scenarios.slice(2),buildGoalHistoryScenarios());
 assert.equal(raw.scenarios.length,14);
 const value=(s,i,id)=>s.turns[i].checks.find(c=>c.id===id).value;
 const boundary=raw.scenarios.find(s=>s.id==='goal-history-budget-boundary');
 assert.equal(value(boundary,2,'contribution'),'500.00');assert.equal(value(boundary,2,'term'),'2');
 const decimals=raw.scenarios.find(s=>s.id==='goal-history-category-savings-structural');
 assert.equal(value(decimals,3,'contribution'),'32166.65');
 for(const s of raw.scenarios.slice(2))assert.ok(s.turns.every(t=>t.checks.some(c=>c.id==='no-write')));
});

test('disposable staging HTTP selector covers every registered fixture and rejects stale or ambiguous wiring',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {loadPublicAcceptanceFixtures}=await import('./analyzer-v2-coverage.mjs');
 const {publicAcceptanceHttpTests,publicAcceptanceHttpPattern}=await import('./analyzer-offline-test-selection.mjs');
 const fixtures=await loadPublicAcceptanceFixtures(),source=await readFile(new URL('../apps/api/test/analyzer-next-http.test.ts',import.meta.url),'utf8');
 const registrations=publicAcceptanceHttpTests(fixtures,source),regex=new RegExp(publicAcceptanceHttpPattern(fixtures,source),'u');
 assert.equal(registrations.length,fixtures.length);
 assert.ok(registrations.every(r=>regex.test(r.name)&&!regex.test(r.name+' extra')));
 const actual=source.split('\n').filter(l=>l.startsWith("test('")&&/run(?:LocalLedgerFixture|EmptyAcceptanceFixture|PopulatedAcceptanceFixture|RevisionAcceptanceFixture)\(t/.test(l)&&l.endsWith('));'));
 assert.equal(actual.length,fixtures.length);
 for(const line of actual)assert.throws(()=>publicAcceptanceHttpTests(fixtures,source.replace(line,'')),/ACCEPTANCE_HTTP_REGISTRATION_INVALID/);
 assert.throws(()=>publicAcceptanceHttpTests(fixtures,source+'\n'+actual[0]),/ACCEPTANCE_HTTP_REGISTRATION_INVALID/);
 const alternate=registrations.find(r=>r.seedProfile);assert.ok(alternate);const registration=actual.find(l=>l.includes("'"+alternate.name+"'"));assert.throws(()=>publicAcceptanceHttpTests(fixtures,source.replace(registration,registration.replace("'"+alternate.seedProfile+"'","'standard-ledger-isolated-read-refresh'"))),/ACCEPTANCE_HTTP_REGISTRATION_INVALID/);
 assert.throws(()=>publicAcceptanceHttpTests(fixtures.slice(1),source),/ACCEPTANCE_HTTP_REGISTRATION_INVALID/);
 const wrapper=await readFile(new URL('./check-analyzer-standard-staging.sh',import.meta.url),'utf8');
 assert.ok(wrapper.includes('analyzer-offline-test-selection.mjs'));assert.ok(wrapper.includes('--test-name-pattern="$pattern"'));
});
test('public live batches cannot substitute an unregistered fixture, modified oracle, dataset or scenario',async()=>{
 const {loadPublicAcceptanceFixtures}=await import('./analyzer-v2-coverage.mjs');
 const {assertRegisteredPublicAcceptanceFixture,selectAcceptanceScenarios}=await import('./analyzer-acceptance-fixture.ts');
 const all=await loadPublicAcceptanceFixtures(),f=all.find(f=>f.dataSet==='standard_ledger'&&!f.execution);
 assertRegisteredPublicAcceptanceFixture(f,all);
 const selected=selectAcceptanceScenarios(f,[f.scenarios[0].id]);assertRegisteredPublicAcceptanceFixture(selected,all);
 for(const change of [
  {id:'unknown'},{sha256:'f'.repeat(64)},{dataSet:'credit_ledger'},{scenarios:[]},
  {scenarios:[{...selected.scenarios[0],turns:[{...selected.scenarios[0].turns[0],text:'Modified'}]}]},
  {scenarios:[selected.scenarios[0],selected.scenarios[0]]}
 ])assert.throws(()=>assertRegisteredPublicAcceptanceFixture({...selected,...change},all),/ACCEPTANCE_PUBLIC_FIXTURE_NOT_REGISTERED/);
 assertRegisteredPublicAcceptanceFixture({...selected,corpus:'generated_holdout'},all);
});


test('remaining public fixtures reproduce independent gold and keep read/proposal boundaries',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildRemainingFixtures}=await import('./analyzer-remaining-block-vectors.mjs');
 const all=buildRemainingFixtures();assert.equal(all.length,3);
 for(const f of all){const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);}
 assert.equal(all.flatMap(f=>f.scenarios).length,24);
 const ids=new Map();for(const f of all)for(const s of f.scenarios)for(const id of s.links){const variants=ids.get(id)??new Set();variants.add(s.variant);ids.set(id,variants);}
 assert.deepEqual([...ids.get('X25')],['conversational']);ids.delete('X25');
 assert.equal(ids.size,6);for(const variants of ids.values())assert.equal(variants.size,4);
 const [deposit,recurring,isolated]=all;
 for(const s of deposit.scenarios){const values=t=>Object.fromEntries(t.checks.map(c=>[c.id,c.value]));const a=values(s.turns[0]),b=values(s.turns[1]);for(const k of ['principal','rate','term','addition','contributed'])assert.equal(a[k],b[k]);assert.ok(BigInt(a.interest)>=BigInt(b.interest));}
 assert.ok(recurring.scenarios.every(s=>s.turns[1].checks.some(c=>c.id==='no-write')));
 assert.ok(isolated.scenarios.filter(s=>s.links.includes('A08-05')).every(s=>s.turns[0].proposalOracle.impact.length===0));
});

// Independent candidate gold remains separate from the public acceptance manifest.
import './analyzer-financial-oracle-candidates.test.mjs';


test('purchase analytics fixtures freeze independently authored ledger values and preserve all route and write assertions',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildPurchaseAcceptance}=await import('./analyzer-purchase-acceptance-vectors.mjs');
 const all=buildPurchaseAcceptance();assert.equal(all.flatMap(f=>f.scenarios).length,17);
 for(const f of all){const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);}
 const scenarios=all.flatMap(f=>f.scenarios),get=(id,check)=>scenarios.find(s=>s.id===id).turns[0].checks.find(c=>c.id===check).value;
 assert.equal(get('without-top-three-structural','remaining'),'Чистые расходы без них: 6\u00a0500,00 ₽');
 assert.equal(get('frequency-change-baseline','frequency'),'Влияние количества покупок: 1\u00a0220,00 ₽');
 assert.equal(get('frequency-change-baseline','check'),'Влияние среднего чека: 480,00 ₽');
 assert.equal(get('merchant-increase-baseline','exact-merchant'),'Учебный магазин роста: 300,00 ₽ → 420,00 ₽, покупок 3 → 1.');
 assert.ok(scenarios.every(s=>s.turns[0].route==='server'&&s.turns[0].checks.some(c=>c.id==='no-write')));
});


test('purchase context dialogue gold is reproducible and asserts numeric changes rather than route alone',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildContextFixture}=await import('./analyzer-purchase-context-vectors.mjs');
 const f=buildContextFixture(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);
 assert.equal(f.scenarios.length,6);assert.equal(f.scenarios.flatMap(s=>s.turns).length,31);
 assert.ok(f.scenarios.every(s=>s.turns.length>=4&&s.turns.every(t=>t.checks.some(c=>c.id==='no-write'))));
});


test('extended ledger gold registers six independently computed financial obligations with four distinct cases each',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildExtendedFixtures}=await import('./analyzer-extended-ledger-vectors.mjs');
 const all=buildExtendedFixtures(),scenarios=all.flatMap(f=>f.scenarios);
 assert.equal(scenarios.length,24);
 for(const f of all){const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);}
 const groups=new Map();
 for(const s of scenarios){const list=groups.get(s.links[0])??[];list.push(s);groups.set(s.links[0],list);}
 assert.equal(groups.size,6);
 for(const group of groups.values())assert.deepEqual(group.map(s=>s.variant),['baseline','conversational','structural','boundary']);
 const check=(id,key)=>scenarios.find(s=>s.id===id).turns[0].checks.find(c=>c.id===key).value;
 assert.equal(check('income-stability-baseline','median'),'Медиана: 46\u00a0150,00 ₽');
 assert.equal(check('partial-refund-baseline','remaining'),'Невозвращённая часть: 2\u00a0000,00 ₽');
 assert.equal(check('mixed-parts-baseline','selected'),'Сумма выбранных частей: 700,00 ₽');
 assert.equal(check('native-currency-structural','booked'),'Сумма учтённых покупок в рублях: 6\u00a0500,00 ₽');
 assert.ok(scenarios.every(s=>s.turns.every(t=>t.route==='server'&&t.checks.some(c=>c.id==='no-write'))));
});


test('advanced history gold has independent numeric and safety oracles for seven directions',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildAdvancedLedgerFixtures}=await import('./analyzer-advanced-ledger-vectors.mjs');
 const fixtures=buildAdvancedLedgerFixtures(),all=fixtures.flatMap(f=>f.scenarios);
 const scenarios=all.filter(s=>s.variant!=='open');
 assert.equal(scenarios.length,28);
 const supplemental=all.filter(s=>s.variant==='open');
 assert.deepEqual(supplemental.map(s=>s.links),[['O310'],['O309']]);
 assert.ok(supplemental.every(s=>s.turns.length===4&&s.turns.every(t=>t.route==='server'&&t.checks.some(c=>c.id==='no-write'))));
 for(const f of fixtures){const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);}
 const groups=new Map();
 for(const s of scenarios){const list=groups.get(s.links[0])??[];list.push(s.variant);groups.set(s.links[0],list);}
 assert.equal(groups.size,7);for(const list of groups.values())assert.deepEqual(list,['baseline','conversational','structural','boundary']);
 const check=(id,key)=>scenarios.find(s=>s.id===id).turns[0].checks.find(c=>c.id===key).value;
 assert.equal(check('loan-modes-baseline','delta'),'Разница расходов: 30\u00a0000,00 ₽');
 assert.equal(check('recurring-partition-baseline','net'),'Чистые расходы: 1\u00a0100,00 ₽');
 assert.ok(scenarios.every(s=>s.turns.every(t=>t.route==='server'&&t.checks.some(c=>c.id==='no-write'))));
});


test('budget scenario fixtures are independently reproducible and no-write',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildBudgetScenarioFixtures}=await import('./analyzer-budget-scenario-vectors.mjs');
 const fs=buildBudgetScenarioFixtures();assert.equal(fs[0].scenarios.length,32);assert.equal(fs[1].scenarios.length,32);assert.ok(fs[1].scenarios.every(s=>s.id.startsWith('natural-')&&s.turns[0].text!==fs[0].scenarios.find(x=>'natural-'+x.id===s.id).turns[0].text));for(const f of fs){const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);}
 const scenarios=fs[0].scenarios;assert.ok(scenarios.every(s=>s.turns.every(t=>t.route==='server'&&t.checks.some(c=>c.id==='no-write'))));
 assert.equal(scenarios.find(s=>s.id==='delivery-savings-baseline').turns[0].checks.find(c=>c.id==='metric-4').value,'3640000');
 assert.equal(scenarios.find(s=>s.id==='bonus-goal-baseline').turns[0].checks.find(c=>c.id==='metric-1').value,'800000');
});


test('review quality independent fixture has four variants per obligation, correct absolute totals and no writes',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildReviewQualityFixtures}=await import('./analyzer-review-quality-vectors.mjs');
 const fixtures=buildReviewQualityFixtures();
 for(const f of fixtures){const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);}
 const cases=fixtures.flatMap(f=>f.scenarios);assert.equal(cases.length,32);
 for(const id of ['A06-04','A06-06','A06-07','A06-10','N04','N03','N06','N07'])assert.deepEqual(cases.filter(s=>s.links.includes(id)).map(s=>s.variant),['baseline','conversational','structural','boundary']);
 const value=(id,key)=>cases.find(s=>s.id===id).turns[0].checks.find(c=>c.id===key).value;
 assert.equal(value('review-amounts-baseline','total'),'Сумма на проверку: 2\u00a0700,00 ₽');assert.equal(value('reliability-baseline','unknown'),'Неопределённые части в расчётной области: 1\u00a0400,00 ₽');
 assert.ok(cases.every(s=>s.turns.every(t=>t.route==='server'&&t.checks.some(c=>c.id==='no-write'))));
});


test('upcoming payment fixtures distinguish saved schedules, conditional amounts and historical candidates',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildUpcomingFixtures}=await import('./analyzer-upcoming-vectors.mjs');
 const fixtures=buildUpcomingFixtures();
 for(const f of fixtures){const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);}
 const cases=fixtures.flatMap(f=>f.scenarios);assert.equal(cases.length,8);
 for(const id of ['A13-08','N39'])assert.deepEqual(cases.filter(s=>s.links.includes(id)).map(s=>s.variant),['baseline','conversational','structural','boundary']);
 const value=(id,key)=>cases.find(s=>s.id===id).turns[0].checks.find(c=>c.id===key).value;
 assert.equal(value('known-obligation-baseline','planned'),'План по этим событиям: 1\u00a0400,00 ₽');
 assert.equal(value('upcoming-two-weeks-baseline','planned'),'План по этим событиям: 1\u00a0550,00 ₽');
});


test('recurring audit fixtures freeze five obligations with independent monetary gold and read-only routes',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildRecurringAuditFixtures}=await import('./analyzer-recurring-audit-vectors.mjs');
 const fixtures=buildRecurringAuditFixtures();
 for(const f of fixtures){const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);}
 const cases=fixtures.flatMap(f=>f.scenarios);assert.equal(cases.length,20);
 for(const id of ['A16-03','A16-04','A16-05','A16-06','A16-08'])assert.deepEqual(cases.filter(s=>s.links.includes(id)).map(s=>s.variant),['baseline','conversational','structural','boundary']);
 const value=(id,key)=>cases.find(s=>s.id===id).turns[0].checks.find(c=>c.id===key).value;
 assert.equal(value('utility-subscription-baseline','total'),'Всего чистых расходов: 1\u00a0800,00 ₽');
 assert.ok(cases.every(s=>s.turns.every(t=>t.route==='server'&&t.checks.some(c=>c.id==='no-write'))));
});


test('scoped selection fixtures require exact persisted dependency selection and independently fixed gold',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildScopedSelectionFixtures}=await import('./analyzer-scoped-selection-vectors.mjs');
 const fixtures=buildScopedSelectionFixtures();
 for(const f of fixtures){const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);}
 const cases=fixtures.flatMap(f=>f.scenarios);assert.equal(cases.length,32);
 for(const id of ['A03-02','A03-04','A04-04','A04-05','A04-10','A06-01','A06-02','N15'])assert.deepEqual(cases.filter(s=>s.links.includes(id)).map(s=>s.variant),['baseline','conversational','structural','boundary']);
 const union=cases.find(s=>s.id==='correlated-union-baseline').turns[0];
 assert.deepEqual(union.dependencySelection,[21,24]);
 assert.equal(union.checks.find(c=>c.id==='total').value,'Сумма: 1\u00a0300,00 ₽');
 assert.ok(cases.every(s=>s.turns.every(t=>t.route==='server'&&Array.isArray(t.dependencySelection)&&t.checks.some(c=>c.id==='no-write'))));
});

test('decision scenarios have frozen independent arithmetic, four variants and no writes',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildDecisionScenarioFixtures}=await import('./analyzer-decision-scenario-vectors.mjs');
 const f=buildDecisionScenarioFixtures(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);assert.equal(f.scenarios.length,36);
 for(const id of ['A09-05','A09-06','A11-02','A11-08','A11-09','A12-05','A13-04','A13-09','N64'])assert.deepEqual(f.scenarios.filter(s=>s.links.includes(id)).map(s=>s.variant),['baseline','conversational','structural','boundary']);
 assert.ok(f.scenarios.every(s=>s.turns[0].route==='server'&&s.turns[0].checks.some(c=>c.id==='no-write')));
});

test('classification status and exact candidate scope have frozen independent gold',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildClassificationFixtures}=await import('./analyzer-classification-vectors.mjs');
 const [f]=buildClassificationFixtures(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);
 assert.equal(f.scenarios.length,12);for(const id of ['N01','N02','N14'])assert.deepEqual(f.scenarios.filter(s=>s.links.includes(id)).map(s=>s.variant),['baseline','conversational','structural','boundary']);
});

test('vehicle cash cost and actual transport comparison gold is reproducible',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildTransportFixtures}=await import('./analyzer-transport-vectors.mjs');const [f]=buildTransportFixtures(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);assert.equal(f.scenarios.length,4);
});

test('revision acceptance fixture requires isolated execution and exact frozen mutations',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildReadRefreshFixture}=await import('./analyzer-read-refresh-vectors.mjs');const f=buildReadRefreshFixture(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(bytes),f);const parsed=parseAcceptanceFixture(bytes);
 assert.equal(parsed.execution,'isolated_revision');assert.equal(parsed.scenarios.length,16);
 for(const id of ['N11','N47','N48','A06-09'])assert.deepEqual(parsed.scenarios.filter(s=>s.links.includes(id)).map(s=>s.variant).sort(),['baseline','boundary','conversational','structural']);
 const invalid=structuredClone(f);delete invalid.execution;assert.throws(()=>parseAcceptanceFixture(JSON.stringify(invalid)),/ACCEPTANCE_FIXTURE_INVALID/);
 const early=structuredClone(f);early.scenarios[0].turns[0].revisionMutation=early.scenarios[0].turns[1].revisionMutation;assert.throws(()=>parseAcceptanceFixture(JSON.stringify(early)),/ACCEPTANCE_FIXTURE_INVALID/);
});

test('historical budget and variable income oracles are frozen, independently specified and no-write',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildAdvancedLedgerFixtures}=await import('./analyzer-advanced-ledger-vectors.mjs');
 for(const f of buildAdvancedLedgerFixtures()){const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);}
 const cases=buildAdvancedLedgerFixtures()[0].scenarios.filter(s=>s.links.some(id=>id==='A08-01'||id==='A08-08'));
 assert.equal(cases.length,8);
 for(const id of ['A08-01','A08-08'])assert.deepEqual(cases.filter(s=>s.links.includes(id)).map(s=>s.variant),['baseline','conversational','structural','boundary']);
 assert.ok(cases.every(s=>s.turns.every(t=>t.route==='server'&&t.checks.some(c=>c.id==='no-write'))));
});

test('spending decision fixtures are independently reproducible and exact',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildSpendingPlanFixtures}=await import('./analyzer-spending-plan-vectors.mjs');
 const [f]=buildSpendingPlanFixtures(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);
 assert.equal(f.scenarios.length,20);
 for(const id of ['A07-04','A07-08','A07-10','N09','N10'])assert.deepEqual(f.scenarios.filter(s=>s.links.includes(id)).map(s=>s.variant),['baseline','conversational','structural','boundary']);
 assert.ok(f.scenarios.every(s=>s.turns.every(t=>t.route==='server'&&Array.isArray(t.dependencySelection)&&t.checks.some(c=>c.id==='no-write'))));
});

test('budget decision fixtures have exact proposal IDs, two-item preservation and independent facts',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildBudgetDecisionFixtures}=await import('./analyzer-budget-decision-vectors.mjs');
 const [f]=buildBudgetDecisionFixtures(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);
 assert.equal(f.scenarios.length,12);
 for(const id of ['N66','N63','A08-06'])assert.deepEqual(f.scenarios.filter(s=>s.links.includes(id)).map(s=>s.variant),['baseline','conversational','structural','boundary']);
 for(const s of f.scenarios.filter(s=>s.links.includes('N63'))){const t=s.turns[0];assert.equal(t.proposalOracle.references.length,2);assert.equal(Number(t.checks.find(c=>c.id==='first-limit').value)+Number(t.checks.find(c=>c.id==='second-limit').value),800000);}
});

test('catalog analysis gold binds rename identity and independent structure evidence',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildCatalogAnalysisFixtures}=await import('./analyzer-catalog-analysis-vectors.mjs');
 const [f]=buildCatalogAnalysisFixtures(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);assert.equal(f.scenarios.length,8);
 for(const id of ['A04-09','N08'])assert.deepEqual(f.scenarios.filter(s=>s.links.includes(id)).map(s=>s.variant),['baseline','conversational','structural','boundary']);
});

test('explicit salary and custom formula fixtures are frozen and independently checked',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildExplicitDecisionFixtures}=await import('./analyzer-explicit-decision-vectors.mjs');
 const [f]=buildExplicitDecisionFixtures(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);assert.equal(f.scenarios.length,15);
 assert.equal(f.scenarios.find(s=>s.id==='composed-formula-revision-dialogue').turns.length,4);
 assert.equal(f.scenarios.find(s=>s.id==='formula-structure-revision-dialogue').turns.length,5);
 assert.equal(f.scenarios.find(s=>s.id==='dimensioned-formula-dialogue').turns.length,4);
 assert.equal(f.scenarios.find(s=>s.id==='conditional-bank-formula-dialogue').turns.length,4);
 assert.equal(f.scenarios.find(s=>s.id==='power-formula-dialogue').turns.length,3);
 for(const id of ['A08-04','N54'])assert.deepEqual(f.scenarios.filter(s=>s.links.includes(id)&&s.variant!=='open').map(s=>s.variant),['baseline','conversational','structural','boundary']);
});

test('context selection scenarios retain exact operation identities and duplicate paths',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildContextSelectionFixtures}=await import('./analyzer-context-selection-vectors.mjs');
 const [f]=buildContextSelectionFixtures(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);assert.equal(f.scenarios.length,8);
 for(const id of ['N05','A22-04'])assert.deepEqual(f.scenarios.filter(s=>s.links.includes(id)).map(s=>s.variant),['baseline','conversational','structural','boundary']);
 for(const s of f.scenarios.filter(s=>s.links.includes('N05')))assert.deepEqual(s.turns[0].selection,s.turns[1].selection);
});

test('saved savings followup fixtures preserve independent scope and expected target differences',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildSavingsFollowupFixtures}=await import('./analyzer-savings-followup-vectors.mjs');
 const [f]=buildSavingsFollowupFixtures(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);assert.equal(f.scenarios.length,13);
 assert.equal(f.scenarios.find(s=>s.id==='savings-review-baseline').turns.length,5);
 for(const id of ['A07-07','A07-09'])assert.deepEqual(f.scenarios.filter(s=>s.links.includes(id)&&!s.id.startsWith('fresh-')).map(s=>s.variant),['baseline','conversational','structural','boundary']);
 const fresh=f.scenarios.find(s=>s.id==='fresh-savings-review-single-turn');
 assert.equal(fresh.turns.length,4);assert.deepEqual(fresh.turns[0].dependencySelection,[4,16]);
 assert.ok(fresh.turns[0].checks.some(c=>c.id==='compare-variance'&&c.value.includes('−400,00')));
});

test('similar category fixtures independently pin the changed subset, excluding manual anchors and outside operations',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildSimilarCategoryFixtures}=await import('./analyzer-similar-category-vectors.mjs');
 const [f]=buildSimilarCategoryFixtures(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);
 assert.equal(f.scenarios.length,4);for(const s of f.scenarios){const [read,proposal]=s.turns;assert.ok(proposal.proposalOracle.labels.every(id=>read.selection.includes(id)));assert.ok(proposal.proposalOracle.labels.length<read.selection.length);assert.deepEqual(proposal.proposalOracle.impact,proposal.proposalOracle.labels);}
});

test('monthly report independent oracles preserve all three sections and exact separate selections',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildMonthlyReportFixtures}=await import('./analyzer-monthly-report-vectors.mjs');
 const [f]=buildMonthlyReportFixtures(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);assert.equal(f.scenarios.length,4);
 for(const s of f.scenarios)assert.equal(s.turns[0].sectionSelections.length,2);
});

test('personal debt oracle has separate directions and exact verified settlement IDs',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildPersonalDebtFixtures}=await import('./analyzer-personal-debt-vectors.mjs');
 const [f]=buildPersonalDebtFixtures(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);assert.equal(f.scenarios.length,4);
 assert.deepEqual(f.scenarios.map(s=>s.turns[0].dependencySelection),[[21,22],[22],[21],[21,22]]);
});

test('advanced deposit oracle covers changing rates, contributions, prior payments and missing contract',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildAdvancedDepositCloseFixtures}=await import('./analyzer-advanced-deposit-close-vectors.mjs');
 const [f]=buildAdvancedDepositCloseFixtures(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);assert.equal(f.scenarios.length,8);
 assert.deepEqual(f.scenarios.map(s=>s.variant),['baseline','conversational','structural','boundary','open','open','open','open']);
 assert.deepEqual(f.scenarios.slice(4).map(s=>s.id),['daily-deposit-leap-and-flows','daily-deposit-rounding-at-credit','daily-deposit-rounding-per-day','daily-deposit-unknown-contract']);
 assert.deepEqual(f.scenarios.at(-1).turns.map(t=>t.status),['waiting','completed','completed','completed']);
});


test('open dialogue corpus is frozen, substantive, and registered with exact selections',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildOpenDialogueFixtures}=await import('./analyzer-open-dialogue-vectors.mjs');
 const fs=await buildOpenDialogueFixtures();assert.equal(fs.length,10);
 const seen=new Set();for(const f of fs){const bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);for(const s of f.scenarios){const k=JSON.stringify(s.turns.map(t=>t.text));assert.ok(!seen.has(k));seen.add(k);assert.ok(s.turns.every(t=>t.checks.length>1&&t.route==='server'));if(s.links.some(l=>/^D\d+$/.test(l)))assert.ok(s.turns.length>=4);}}
 assert.equal(seen.size,39);
 const aggregate=fs.find(f=>f.id==='standard-ledger-isolated-aggregate-reads');
 const parse=f=>parseAcceptanceFixture(JSON.stringify(f));
 for(const mutate of [
  f=>{delete f.execution;},
  f=>{f.scenarios[0].turns[1].dependencySelection=[21];},
  f=>{f.scenarios[0].turns[1].checks=f.scenarios[0].turns[1].checks.filter(c=>c.id!=='no-write');},
  f=>{f.scenarios[0].turns[1].route='strong';}
 ]){
  const copy=structuredClone(aggregate);mutate(copy);
  assert.throws(()=>parse(copy),/ACCEPTANCE_FIXTURE_INVALID/);
 }

 const required=new Map([['explicit-union-branch-and-exclusion',{turns:5,links:['N15','X01']}],['implicit-union-branch-and-exclusion',{turns:5,links:['D17','X02','X03']}],['temporary-partition-dialogue',{turns:6,links:['D16','N09']}],['savings-combination-goal-dialogue',{turns:5,links:['D22','N30','N31','N32','N33']}],['savings-overlap-prevents-double-count',{turns:2,links:['X38']}],['savings-target-revision',{turns:2,links:['A07-04']}]]);
 const scenarios=fs.flatMap(f=>f.scenarios);
 for(const [id,expected] of required){const matches=scenarios.filter(s=>s.id===id);assert.equal(matches.length,1,id);const s=matches[0];assert.equal(s.turns.length,expected.turns,id);assert.deepEqual(s.links,expected.links,id);assert.ok(s.turns.every(t=>Array.isArray(t.dependencySelection)&&t.checks.some(c=>c.id==='no-write'&&c.op==='absent')),id);}

});


test('external revision dialogue pins identity and only permits explicitly declared period changes',async()=>{
 const {readFile}=await import('node:fs/promises'),{buildRevisionDialogueFixture}=await import('./analyzer-open-dialogue-vectors.mjs');
 const f=await buildRevisionDialogueFixture(),bytes=await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+f.id+'.json',import.meta.url),'utf8');assert.deepEqual(JSON.parse(bytes),f);parseAcceptanceFixture(bytes);
 for(const mutate of [x=>{x.execution=undefined;},x=>{x.scenarios[0].turns[2].revisionQuery='anything';},x=>{delete x.scenarios[0].turns[2].selection;},x=>{x.scenarios[0].turns[2].checks=x.scenarios[0].turns[2].checks.filter(c=>c.id!=='from');}]){const wrong=JSON.parse(bytes);mutate(wrong);assert.throws(()=>parseAcceptanceFixture(JSON.stringify(wrong)),/ACCEPTANCE_FIXTURE_INVALID/);}
});
