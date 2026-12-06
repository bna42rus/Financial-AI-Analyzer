import {test} from 'node:test';
import assert from 'node:assert/strict';
import {statementCoverage,statementCoverageText,assessStatementCoverage} from '../src/statement-coverage.ts';
const range={from:'2026-09-01',through:'2026-09-30'},accounts=[{id:'a',name:'Первый счёт'},{id:'b',name:'Второй счёт'}];
test('coverage unions overlapping and adjacent periods without double counting; gaps remain explicit',()=>{
 const r=statementCoverage(range,accounts,[
 {accountId:'a',fileId:'1',from:'2026-08-20',through:'2026-09-10',reconciled:true},
 {accountId:'a',fileId:'2',from:'2026-09-08',through:'2026-09-20',reconciled:true},
 {accountId:'a',fileId:'3',from:'2026-09-21',through:'2026-09-25',reconciled:true},
 {accountId:'a',fileId:'4',from:'2026-09-26',through:'2026-09-30',reconciled:false}
 ]);
 assert.equal(r.days,30);assert.equal(r.accounts[0]!.coveredDays,25);assert.equal(r.accounts[0]!.overlapDays,3);
 assert.deepEqual(r.accounts[0]!.uncovered,[{from:'2026-09-26',through:'2026-09-30'}]);assert.equal(r.accounts[0]!.declaredFiles,4);assert.equal(r.accounts[0]!.reconciledFiles,3);
 assert.equal(r.accounts[1]!.coveredDays,0);assert.deepEqual(r.accounts[1]!.uncovered,[range]);assert.match(statementCoverageText(r),/не подтверждено/);
 const covered=statementCoverage(range,accounts,[{...range,accountId:'a',fileId:'1',reconciled:true}]);assert.match(statementCoverageText(covered),/1 из 2/);
});
test('limited evidence, duplicate files and reversed periods cannot prove coverage',()=>{
 assert.equal(statementCoverage(range,accounts,[{...range,accountId:'a',fileId:'1',reconciled:true}],true).accounts[0]!.coveredDays,0);
 assert.throws(()=>statementCoverage(range,accounts,[{...range,accountId:'a',fileId:'1',reconciled:true},{...range,accountId:'a',fileId:'1',reconciled:true}]),/DUPLICATE/);
 assert.throws(()=>statementCoverage({from:'2026-09-30',through:'2026-09-01'},accounts,[]),/INVALID_COVERAGE_SCOPE/);
});

test('coverage assessment separates unknown, partial and internally reconciled periods, including subwindows',()=>{
 const a={...range,accountId:'a',fileId:'1',reconciled:true};
 const b={accountId:'b',fileId:'2',from:'2026-09-11',through:'2026-09-30',reconciled:true};
 const evidence=statementCoverage(range,accounts,[a,b]);
 assert.equal(assessStatementCoverage(undefined,range).status,'unverified');
 assert.equal(assessStatementCoverage(statementCoverage(range,accounts,[]),range).status,'unverified');
 assert.deepEqual(assessStatementCoverage(evidence,range),{...range,status:'partial',knownAccounts:2,reconciledAccounts:1,coveredAccountDays:50,requiredAccountDays:60});
 assert.equal(assessStatementCoverage(evidence,{from:'2026-09-11',through:'2026-09-30'}).status,'reconciled');
 assert.equal(assessStatementCoverage(evidence,{from:'2026-09-01',through:'2026-09-10'}).coveredAccountDays,10);
 assert.equal(assessStatementCoverage(statementCoverage(range,accounts,[a,b],true),range).status,'unverified');
});
test('inconsistent aggregate coverage and forged complete intervals fail closed',()=>{
 const e=statementCoverage(range,accounts,[{...range,accountId:'a',fileId:'1',reconciled:true}]);
 const reject=(patch:typeof e)=>assert.throws(()=>assessStatementCoverage(patch,range),/INVALID_COVERAGE_EVIDENCE/);
 reject({...e,days:29});reject({...e,limited:true});
 reject({...e,accounts:[e.accounts[0]!,e.accounts[0]!]});
 reject({...e,accounts:[{...e.accounts[0]!,coveredDays:29}]});
 reject({...e,accounts:[{...e.accounts[0]!,reconciledFiles:0}]});
 reject({...e,accounts:[{...e.accounts[1]!,uncovered:[{from:'2026-09-01',through:'2026-09-15'},{from:'2026-09-15',through:'2026-09-30'}]}]});
 assert.throws(()=>assessStatementCoverage(e,{from:'2026-08-31',through:'2026-09-30'}),/INVALID_COVERAGE_EVIDENCE/);
});

test('posting coverage cannot be used as operation-date coverage',()=>{
 const posted=statementCoverage(range,[accounts[0]!],[{...range,accountId:'a',fileId:'1',reconciled:true}],false,'posted');
 assert.equal(posted.basis,'posted');
 assert.equal(assessStatementCoverage(posted,range,'posted').status,'reconciled');
 assert.equal(assessStatementCoverage(posted,range,'posted').basis,'posted');
 assert.throws(()=>assessStatementCoverage(posted,range),/INVALID_COVERAGE_EVIDENCE/);
 assert.throws(()=>assessStatementCoverage(statementCoverage(range,accounts,[]),range,'posted'),/INVALID_COVERAGE_EVIDENCE/);
 assert.match(statementCoverageText(posted),/по дате проводки/);
});
