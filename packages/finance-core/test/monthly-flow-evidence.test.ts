import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessMonthlyFlow} from '../src/monthly-flow-evidence.ts';
import {statementCoverage} from '../src/statement-coverage.ts';
const range={from:'2025-01-01',through:'2025-03-31'},accounts=[{id:'a',name:'A'}];
test('missing month is not a zero flow; observed months stay conditional',()=>{
 const rows=[{month:'2025-01',count:2},{month:'2025-03',count:1}];
 assert.equal(assessMonthlyFlow(range,3,rows),null);
 assert.equal(assessMonthlyFlow(range,4,[...rows,{month:'2025-02',count:1}])?.status,'unverified');
 assert.equal(assessMonthlyFlow(range,99,rows),null);
 assert.equal(assessMonthlyFlow(range,3,[...rows,{month:'2025-01',count:1}]),null);
});
test('reconciled empty intervals can establish zero for a missing month only on known accounts',()=>{
 const coverage=statementCoverage(range,accounts,[{...range,accountId:'a',fileId:'f',reconciled:true}]);
 const rows=[{month:'2025-01',count:2},{month:'2025-03',count:1}];
 assert.deepEqual(assessMonthlyFlow(range,3,rows,coverage),{...range,status:'reconciled',months:3,observedMonths:2});
 assert.equal(assessMonthlyFlow(range,0,[],coverage)?.observedMonths,0);
 const partial=statementCoverage(range,accounts,[{from:'2025-01-01',through:'2025-01-31',accountId:'a',fileId:'f',reconciled:true}]);
 assert.equal(assessMonthlyFlow(range,3,rows,partial),null);
 const other=statementCoverage(range,[...accounts,{id:'b',name:'B'}],[{...range,accountId:'a',fileId:'f',reconciled:true}]);
 assert.equal(assessMonthlyFlow(range,3,rows,other),null);
});
