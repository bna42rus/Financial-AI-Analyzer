import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseAcceptanceFixture,evaluateFixtureTurn,routeObservationSummary} from './analyzer-acceptance-fixture.ts';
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
