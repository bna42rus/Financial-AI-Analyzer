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


test('impossible or noncanonical dates cannot become valid historical months by Date normalization',()=>{
 for(const from of ['2025-02-29','2025-02-30','2025-01-32','2025-2-01'])assert.equal(assessMonthlyFlow({from,through:'2025-03-31'},1,[{month:'2025-03',count:1}]),null,from);
 assert.equal(assessMonthlyFlow({from:'2024-02-01',through:'2024-02-29'},1,[{month:'2024-02',count:1}])?.months,1);
 assert.equal(assessMonthlyFlow({from:'2025-02-01',through:'2025-02-28'},1,[{month:'2025-02',count:1}])?.months,1);
 assert.equal(assessMonthlyFlow({from:'0099-12-01',through:'0100-01-31'},2,[{month:'0099-12',count:1},{month:'0100-01',count:1}])?.months,2);
 assert.equal(assessMonthlyFlow({from:'9999-12-01',through:'9999-12-31'},1,[{month:'9999-12',count:1}])?.months,1);
});
test('a total outside safe integer precision cannot establish historical evidence',()=>{
 assert.equal(assessMonthlyFlow(range,Number.MAX_SAFE_INTEGER,[{month:'2025-01',count:Number.MAX_SAFE_INTEGER-1},{month:'2025-02',count:1},{month:'2025-03',count:1}]),null);
});


test('two-year monthly evidence treats only reconciled empty months as zero',()=>{
 const long={from:'2024-01-01',through:'2025-12-31'};
 const rows=[{month:'2024-01',count:1},{month:'2025-12',count:2}];
 const full=statementCoverage(long,accounts,[{...long,accountId:'a',fileId:'long',reconciled:true}]);
 assert.deepEqual(assessMonthlyFlow(long,3,rows,full),{...long,status:'reconciled',months:24,observedMonths:2});
 const partial=statementCoverage(long,accounts,[{...long,through:'2025-11-30',accountId:'a',fileId:'partial',reconciled:true}]);
 assert.equal(assessMonthlyFlow(long,3,rows,partial)?.status,'partial');
 assert.equal(assessMonthlyFlow(long,1,[rows[0]!],partial),null);
});
