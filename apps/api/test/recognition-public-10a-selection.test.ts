import { strict as assert } from 'node:assert';
import test from 'node:test';
import { parseAcceptanceFixture } from '../../../scripts/analyzer-acceptance-fixture.ts';
import { public10aCaseAddress, public10aMaxCases, public10aMaxSelectedTurns, public10aSignInAddress, selectPublic10ALedgerCases } from './recognition-public-10a-selection.ts';

const sample=(id:string,dataSet='standard_ledger',route='server',execution?:string)=>{
 const fixture=parseAcceptanceFixture(JSON.stringify({version:'cashneuro-acceptance-fixture/1',id,
  corpus:'public_dev',dataSet,...(execution?{execution}:{}),scenarios:[{id:'one',links:['S01'],variant:'baseline',
   turns:[{text:'Публичная тестовая реплика',status:'unsupported',route,checks:[{id:'no-write',path:'answer.proposal',op:'absent'}]}]}]}));
 const scenario=fixture.scenarios[0]!;
 return {caseId:id+'/'+scenario.id,turn:1,fixture,scenario,expected:scenario.turns[0]!,probeRequired:false};
};
test('public runner keeps official corpus order and explicitly reports unsupported lanes or datasets',()=>{
 const rows=[sample('beta'),sample('alpha','empty_workspace'),sample('gamma','standard_ledger','weak'),sample('delta','standard_ledger','server','isolated_read')];
 assert.deepEqual(selectPublic10ALedgerCases(rows,['delta/one','gamma/one','alpha/one','beta/one']).map(({caseId,blocked})=>[caseId,blocked]),
  [['beta/one',null],['alpha/one','DATASET_NOT_SELECTED'],['gamma/one','LOCAL_ROUTE_NOT_DECLARED'],['delta/one','SPECIAL_EXECUTION_NOT_SUPPORTED']]);
});
test('public runner refuses unknown, duplicate, private or detached/misordered dialogue rows before executing',()=>{
 const row=sample('base');
 for(const ids of [[],['base/one','base/one'],['../case'],['unseeded/one']])assert.throws(()=>selectPublic10ALedgerCases([row],ids),/PUBLIC_10A_/u);
 assert.throws(()=>selectPublic10ALedgerCases([{...row,turn:2}],['base/one']),/SEQUENCE/u);
 assert.throws(()=>selectPublic10ALedgerCases([{...row,fixture:{...row.fixture,corpus:'independent_holdout'}}],['base/one']),/PUBLIC_ONLY/u);
});

test('the fixture reserves one IP per fresh official chat and respects realistic API admission limits',()=>{
 const addresses=Array.from({length:public10aMaxCases},(_,i)=>public10aCaseAddress(i));
 assert.equal(new Set([public10aSignInAddress,...addresses]).size,public10aMaxCases+1);
 assert.ok(addresses.every(ip=>/^192\.0\.2\.\d+$/u.test(ip)));
 assert.ok(public10aMaxCases<100);
 for(const ordinal of [-1,0.5,NaN,public10aMaxCases])assert.throws(()=>public10aCaseAddress(ordinal),/CASE_ADDRESS/u);
 // Validate the aggregate bound before accepting any of the turn bodies.
 const rows=Array(public10aMaxSelectedTurns+1).fill(sample('bounded'));
 assert.throws(()=>selectPublic10ALedgerCases(rows,['bounded/one']),/TURN_BUDGET/u);
});

test('each supported dataset has its own synthetic scope; mixed batches never reuse the wrong workspace',()=>{
 const rows=[sample('credit','credit_ledger'),sample('goals','goal_history'),sample('common'),sample('empty','empty_workspace')];
 const ids=rows.map(row=>row.caseId);
 assert.deepEqual(selectPublic10ALedgerCases(rows,ids,'credit_ledger').map(c=>c.blocked),
  [null,'DATASET_NOT_SELECTED','DATASET_NOT_SELECTED','DATASET_NOT_SELECTED']);
 assert.deepEqual(selectPublic10ALedgerCases(rows,ids,'goal_history').map(c=>c.blocked),
  ['DATASET_NOT_SELECTED',null,'DATASET_NOT_SELECTED','DATASET_NOT_SELECTED']);
 assert.deepEqual(selectPublic10ALedgerCases(rows,ids,'empty_workspace').map(c=>c.blocked),
  ['DATASET_NOT_SELECTED','DATASET_NOT_SELECTED','DATASET_NOT_SELECTED',null]);
 assert.throws(()=>selectPublic10ALedgerCases(rows,ids,'other' as never),/DATASET_INVALID/u);
});
