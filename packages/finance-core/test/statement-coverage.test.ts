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

test('conflicting balances invalidate overlapping evidence but never unrelated accounts or months',async()=>{
 const {conflictingStatementBalances,applyBalanceConflicts}=await import('../src/statement-balance-continuity.ts');
 const a={accountId:'a',fileId:'a1',from:'2026-09-01',through:'2026-09-15',openingMinor:'10000',closingMinor:'12000',flows:[{date:'2026-09-10',amountMinor:'2000'}]};
 const b={accountId:'a',fileId:'a2',from:'2026-09-15',through:'2026-09-30',openingMinor:'12000',closingMinor:'11000',flows:[{date:'2026-09-20',amountMinor:'-1000'}]};
 const c={...b,fileId:'a3',openingMinor:'13000',closingMinor:'12000'};
 assert.equal(conflictingStatementBalances(range,[a,b]).size,0);
 assert.deepEqual([...conflictingStatementBalances(range,[a,b,c])].sort(),['a1','a2','a3']);
 const adjacent={...b,from:'2026-09-16'};
 assert.equal(conflictingStatementBalances(range,[a,adjacent]).size,0);
 assert.equal(conflictingStatementBalances(range,[a,{...adjacent,openingMinor:'0',closingMinor:'-1000'}]).size,2);
 const intervals=[{...a,reconciled:true},{...b,reconciled:true},{...c,reconciled:true},{...range,accountId:'a',fileId:'legacy',reconciled:true},{...range,accountId:'b',fileId:'independent',reconciled:true}];
 const r=statementCoverage(range,accounts,applyBalanceConflicts(intervals,conflictingStatementBalances(range,[a,b,c])));
 assert.equal(r.accounts[0]!.coveredDays,0);assert.equal(r.accounts[0]!.balanceConflictFiles,4);
 assert.equal(r.accounts[1]!.coveredDays,30);
 assert.match(statementCoverageText(r),/противоречивые остатки/);
 assert.equal(assessStatementCoverage(r,range).status,'partial');
});


test('runtime coverage inputs require actual boolean evidence and stable nonempty identities',()=>{
 const good={...range,accountId:'a',fileId:'1',reconciled:true};
 for(const bad of [{...good,reconciled:'false'},{...good,reconciled:1},{...good,reconciled:null},{...good,balanceConflict:'false'},{...good,fileId:''},{...good,accountId:' '}]){
  assert.throws(()=>statementCoverage(range,accounts,[bad as unknown as typeof good]),/INVALID_COVERAGE_INTERVAL/);
 }
 assert.throws(()=>statementCoverage(range,[{id:' ',name:'A'}],[good]),/INVALID_COVERAGE_SCOPE/);
 assert.throws(()=>statementCoverage(range,accounts,[good],'false' as unknown as boolean),/INVALID_COVERAGE_SCOPE/);
 const covered=statementCoverage(range,accounts,[good]);
 assert.throws(()=>assessStatementCoverage({...covered,basis:null} as unknown as typeof covered,range),/INVALID_COVERAGE_EVIDENCE/);
 assert.throws(()=>assessStatementCoverage({...covered,accounts:[null]} as unknown as typeof covered,range),/INVALID_COVERAGE_EVIDENCE/);
 assert.throws(()=>assessStatementCoverage({...covered,accounts:[{...covered.accounts[1]!,uncovered:[null]}]} as unknown as typeof covered,range),/INVALID_COVERAGE_EVIDENCE/);
 assert.equal(assessStatementCoverage(statementCoverage(range,accounts,[{...good,reconciled:false}]),range).status,'unverified');
});
