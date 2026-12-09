import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildFinancialOracleCandidates} from './analyzer-financial-oracle-candidates.mjs';
const corpus=buildFinancialOracleCandidates();
const byId=id=>{const c=corpus.cases.find(c=>c.id===id);assert.ok(c,id);return c.expected;};
test('pending finance vectors are reproducible, distinct and explicitly not admitted to public acceptance',()=>{
 const frozen=JSON.parse(readFileSync(new URL('../docs/architecture/analyzer-financial-oracle-candidates.json',import.meta.url),'utf8'));
 assert.deepEqual(corpus,frozen);assert.equal(corpus.status,'CANDIDATE_NOT_WIRED');assert.equal(corpus.paidCalls,0);
 const groups=new Map();for(const c of corpus.cases){assert.equal(c.status,'CANDIDATE_NOT_WIRED');assert.equal(c.mustNotWrite,true);assert.ok(c.question.length>10);const group=groups.get(c.task)||[];group.push(c);groups.set(c.task,group);}
 assert.equal(groups.size,32);assert.equal(new Set(corpus.cases.map(c=>c.id)).size,corpus.cases.length);for(const g of groups.values()){assert.equal(g.length,4);assert.equal(new Set(g.map(c=>c.variant)).size,4);assert.equal(new Set(g.map(c=>JSON.stringify(c.input))).size,4);}
});
test('hand-computed independent oracle anchors and financial invariants',()=>{
 assert.deepEqual(byId('correlated-filters-baseline'),{kind:'answer',ids:['a','b'],total:30000});
 assert.equal(byId('correlated-filters-boundary').total,0);
 assert.equal(byId('top-three-exclusion-baseline').remaining,30000);
 assert.equal(byId('top-three-exclusion-boundary').kind,'clarification');
 assert.equal(byId('goal-budget-gap-boundary').shortfall,3000000);
 assert.equal(byId('bonus-savings-plan-boundary').monthly,0);
 assert.equal(byId('loan-accounting-modes-baseline').economicExpense,55000);
 assert.equal(byId('variable-deposit-conversational').endingBalance,6075250);
 assert.equal(byId('refund-capacity-boundary').kind,'reject');
 assert.equal(byId('daily-allowance-structural').daily,0);
 for(const c of corpus.cases){const x=c.expected;if(c.task==='N60'&&x.denominator)assert.equal(x.frequencyNumerator+x.checkNumerator,x.delta*x.denominator);if(c.task==='N63'&&x.kind==='proposal')assert.equal(x.from+x.to,x.total);if(c.task==='N34')assert.equal(x.reserve+x.goal+x.unallocated,Math.max(0,c.input.income-c.input.essential));if(c.task==='N66')assert.equal(x.delta,x.accountContribution+x.refundContribution);}
});
