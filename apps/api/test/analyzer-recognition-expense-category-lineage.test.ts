import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {Link} from '../../../packages/finance-core/src/model.ts';
import {recognitionExpenseCategoryLineage} from '../src/analyzer-recognition-expense-category-lineage.ts';

const link=(id:string,sourceId:string,targetId:string,kind:Link['kind']='refund',other:Partial<Link>={}):Link=>({id,sourceId,targetId,kind,
 sourceComponentId:null,targetComponentId:null,amountMinor:'500',status:'confirmed',confidence:100,createdBy:'user',...other});
const terminal=(operationId:string,componentId:string|null=null,allocationId:string|null=null)=>({operationId,componentId,allocationId});
const budget=()=>recognitionWorkBudget(1000,()=>0);
const active=(...ids:string[])=>ids.map(id=>({id,active:true}));

test('scoped metric lineage ignores rejected relations, incoming excluded returns and other endpoints',()=>{
 const links=[link('excluded-return','B','A'),link('rejected','D','A','refund',{status:'rejected'}),
  link('sibling','A','E','own_transfer',{sourceComponentId:'A2'})];
 const evaluated=[...active('excluded-return','sibling'),{id:'rejected',active:false}];
 assert.deepEqual(recognitionExpenseCategoryLineage(['A'],[terminal('A','A1')],links,evaluated,budget()),['A']);
 assert.equal(recognitionExpenseCategoryLineage(['A','B'],[terminal('A','A1')],links,evaluated,budget()),null);
 assert.equal(recognitionExpenseCategoryLineage(['D'],[terminal('D',null,'rejected')],links,evaluated,budget()),null);
});

test('lineage includes a counted refund target, its active allocation parents and real remainder effects',()=>{
 const links=[link('original-refund','R','P','refund',{sourceComponentId:'r1'}),
  link('reverse-refund','V','R','reversal',{targetAllocationId:'original-refund'}),
  link('carve-refund-remainder','R','Z','own_transfer',{sourceAllocationId:'original-refund'})];
 assert.deepEqual(recognitionExpenseCategoryLineage(['V'],[terminal('V',null,'reverse-refund')],links,
  active('original-refund','reverse-refund'),budget()),['P','R','V']);
 // A generated endpoint is addressed by allocation ID, not its inherited
 // component. The matching portion loses exactly this descendant amount.
 assert.deepEqual(recognitionExpenseCategoryLineage(['R'],[terminal('R','r1','original-refund')],links,
  active('original-refund','carve-refund-remainder'),budget()),['P','R','Z']);
 assert.equal(recognitionExpenseCategoryLineage(['V'],[terminal('V',null,'reverse-refund')],links,
  active('reverse-refund'),budget()),null,'unverified parent is not silently discarded');
});
