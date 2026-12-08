import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseAcceptanceFixture,evaluateFixtureTurn,routeObservationSummary} from './analyzer-acceptance-fixture.ts';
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
