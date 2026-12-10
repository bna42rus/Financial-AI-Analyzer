import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateAdvancedDepositClose,advancedDepositRequest} from '../src/next/advanced-deposit-close.ts';
import type {AdvancedDepositCloseInput} from '../src/next/advanced-deposit-close.ts';
import {emptyState} from '../src/next/tasks.ts';
const input:AdvancedDepositCloseInput={principalMinor:10000000n,months:6,elapsedMonths:3,capitalization:true,rates:[{month:1,annualRateBps:1200n},{month:3,annualRateBps:600n}],additions:[{month:1,minor:1000000n},{month:3,minor:500000n},{month:5,minor:2000000n}],early:{kind:'recalculate',annualRateBps:0n,capitalization:false},paidMinor:0n,feesMinor:10000n,taxMinor:0n};
test('early deposit contract retains contributions and rates, without counting future contributions as a loss',()=>{
 const r=calculateAdvancedDepositClose(input);
 assert.equal(r.normalAccruedMinor,'267055');assert.equal(r.contributedMinor,'11500000');assert.equal(r.payoutMinor,'11490000');assert.equal(r.plannedContributedMinor,'13500000');assert.equal(r.earlyRows.length,3);
 assert.throws(()=>calculateAdvancedDepositClose({...input,rates:[...input.rates,{month:3,annualRateBps:800n}]}));
 assert.throws(()=>calculateAdvancedDepositClose({...input,elapsedMonths:6}));
 assert.throws(()=>calculateAdvancedDepositClose({...input,paidMinor:1n}));
 assert.throws(()=>calculateAdvancedDepositClose({...input,feesMinor:999999999n}));
});
test('explicit noncapitalized prior distributions can exceed recalculated interest but never create extra cash',()=>{
 const r=calculateAdvancedDepositClose({...input,capitalization:false,paidMinor:100000n});
 assert.equal(r.payoutMinor,'11390000');assert.equal(r.totalNetMinor,'11490000');
});
