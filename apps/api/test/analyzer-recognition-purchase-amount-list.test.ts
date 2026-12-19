import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import {metricContributorDigest} from '../src/analyzer-recognition-metric-selection.ts';
import type {MetricContributorBinding} from '../src/analyzer-recognition-metric-selection.ts';
import {maxRecognitionPurchaseListRows,projectPurchaseAmountList,validPurchaseAmountList} from '../src/analyzer-recognition-purchase-amount-list.ts';
import type {PurchaseAmountContributorRow} from '../src/analyzer-recognition-purchase-amount-list.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';

const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const basis={ownerId:'synthetic-owner',generation:id(1),dataRevision:'7'};
const period={start:'2026-10-01',end:'2026-11-01'};
const manifest={from:period.start,through:'2026-10-31',digest:'f'.repeat(64),fileIds:[id(2)]};
const query:Query={name:'query_finances',metric:'expenses',comparison:'none',grouping:'operation',filter:{from:period.start,
 through:manifest.through,kind:'purchase',amountBasis:'absolute_operation',amountFrom:'100001'}};
const rows:readonly PurchaseAmountContributorRow[]=[
 {operationId:id(11),day:'2026-10-03',wholeMinor:'-120000',contributionMinor:'50100'},
 {operationId:id(10),day:'2026-10-03',wholeMinor:'-100001',contributionMinor:'100001'},
 {operationId:id(12),day:'2026-10-20',wholeMinor:'120050',contributionMinor:'-3050'},
];
function fixture(snapshot=rows,scoped=query){
 const sum=snapshot.reduce((s,row)=>s+BigInt(row.contributionMinor),0n).toString();
 const binding:MetricContributorBinding={requestId:id(4),basisDigest:recognitionDigest(basis),planDigest:'a'.repeat(64),
  stepId:'ledger-purchase-amount',queryDigest:recognitionDigest(scoped),metric:'expenses',statistic:'sum',
  from:period.start,through:manifest.through,sum};
 const operationIds=snapshot.map(r=>r.operationId).sort();
 return {rows:snapshot,query:scoped,period,basis,quality:'exact' as const,manifest,
  selection:{binding,operationIds,digest:metricContributorDigest(binding,operationIds)??'invalid-fixture'}};
}

test('a complete projection is deterministic and separates whole amounts from signed applicable parts',()=>{
 const input=fixture(), result=projectPurchaseAmountList(input);
 assert.ok(result);
 assert.deepEqual(result.rows,[{day:'2026-10-20',purchaseMinor:'120050',expenseMinor:'-3050'},
  {day:'2026-10-03',purchaseMinor:'100001',expenseMinor:'100001'},{day:'2026-10-03',purchaseMinor:'120000',expenseMinor:'50100'}]);
 assert.equal(result.totalMinor,'147051');assert.equal(result.count,3);
 assert.deepEqual(projectPurchaseAmountList(fixture([...rows].reverse())),result);
 for(const row of rows)assert.equal(JSON.stringify(result).includes(row.operationId),false);
 assert.equal(Object.isFrozen(result.rows),true);
 const meta={query,period,count:3,totalMinor:'147051',selectionDigest:input.selection.digest,windowDigest:manifest.digest};
 assert.equal(validPurchaseAmountList(result,meta),true);
 assert.equal(validPurchaseAmountList({...result,rows:[{...result.rows[0],operationId:id(12)},...result.rows.slice(1)]},meta),false);
 assert.equal(validPurchaseAmountList({...result,rows:result.rows.slice(1)},meta),false);
 assert.equal(validPurchaseAmountList({...result,rows:[...result.rows].reverse()},meta),false);
 assert.equal(validPurchaseAmountList(result,{...meta,windowDigest:'e'.repeat(64)}),false);
});

test('the threshold is compared to the whole signed operation magnitude at exact kopeck boundaries',()=>{
 const equal={...rows[0]!,wholeMinor:'-100000'};
 assert.equal(projectPurchaseAmountList(fixture([equal])),null);
 const inclusive:Query={...query,filter:{...query.filter,amountFrom:'100000'}};
 assert.ok(projectPurchaseAmountList(fixture([equal],inclusive)));
 const exact:Query={...query,filter:{...query.filter,amountFrom:'100000',amountThrough:'100000'}};
 assert.ok(projectPurchaseAmountList(fixture([equal],exact)));
 assert.equal(projectPurchaseAmountList(fixture(rows,exact)),null);
 const max:Query={...query,filter:{...query.filter,amountFrom:'9223372036854775807'}};
 assert.ok(projectPurchaseAmountList(fixture([{...equal,wholeMinor:'-9223372036854775808'}],max)));
 assert.equal(projectPurchaseAmountList(fixture([{...equal,wholeMinor:'-9223372036854775809'}],max)),null);
});

test('stale tenant, wrong query/period/receipt or a substituted selected row cannot project',()=>{
 const input=fixture();
 assert.equal(projectPurchaseAmountList({...input,basis:{...basis,ownerId:'other'}}),null);
 assert.equal(projectPurchaseAmountList({...input,basis:{...basis,dataRevision:'8'}}),null);
 assert.equal(projectPurchaseAmountList({...input,query:{...query,filter:{...query.filter,amountFrom:'100000'}}}),null);
 assert.equal(projectPurchaseAmountList({...input,query:{...query,grouping:'none'}}),null);
 assert.equal(projectPurchaseAmountList({...input,query:{...query,filter:{...query.filter,kind:'refund'}}}),null);
 assert.equal(projectPurchaseAmountList({...input,rows:[{...rows[0]!,operationId:id(17)},...rows.slice(1)]}),null);
 assert.equal(projectPurchaseAmountList({...input,rows:[rows[0]!,rows[0]!,rows[2]!]}),null);
 assert.equal(projectPurchaseAmountList({...input,rows:[{...rows[0]!,contributionMinor:'50101'},...rows.slice(1)]}),null);
 assert.equal(projectPurchaseAmountList(fixture([{...rows[0]!,day:'2026-09-30'}])),null);
 assert.equal(projectPurchaseAmountList(fixture([{...rows[0]!,day:'2026-10-32'}])),null);
});

test('refuse partial windows and more than a full bounded page rather than calling a prefix complete',()=>{
 const input=fixture();
 assert.equal(projectPurchaseAmountList({...input,quality:'partial'}),null);
 assert.equal(projectPurchaseAmountList({...input,manifest:{...manifest,fileIds:[]}}),null);
 assert.equal(projectPurchaseAmountList({...input,manifest:{...manifest,fileIds:[id(2),id(2)]}}),null);
 assert.equal(projectPurchaseAmountList({...input,manifest:{...manifest,through:'2026-10-30'}}),null);
 const max=Array.from({length:maxRecognitionPurchaseListRows},(_,i)=>({...rows[0]!,operationId:id(100+i)}));
 assert.equal(projectPurchaseAmountList(fixture(max))?.count,maxRecognitionPurchaseListRows);
 assert.equal(projectPurchaseAmountList(fixture([...max,{...rows[0]!,operationId:id(250)}])),null);
 const empty=projectPurchaseAmountList(fixture([]));
 assert.ok(empty);assert.deepEqual(empty.rows,[]);assert.equal(empty.totalMinor,'0');
 assert.equal(projectPurchaseAmountList({...fixture([]),quality:'partial'}),null);
});
