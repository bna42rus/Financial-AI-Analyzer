import {test} from 'node:test';
import assert from 'node:assert/strict';
import {savingsFollowup,nextComparableSavingsMonth} from '../src/next/savings-followup.ts';
test('savings review requires exactly one complete baseline and a later completed month',()=>{
 assert.deepEqual(nextComparableSavingsMonth('2026-10-01','2026-10-31','2026-12-01'),{from:'2026-11-01',through:'2026-11-30',complete:true});
 assert.equal(nextComparableSavingsMonth('2026-10-01','2026-10-15','2026-12-01'),null);
 assert.equal(nextComparableSavingsMonth('2026-11-01','2026-11-30','2026-12-10')?.complete,false);
 assert.equal(nextComparableSavingsMonth('2026-11-01','2026-11-30','2026-12-31')?.complete,false);
 assert.equal(savingsFollowup('Проверь, сработал ли прошлый план экономии через месяц и измени бюджет'),null);
 assert.deepEqual(savingsFollowup('Объясни основание экономии по категории «Продукты»'),{kind:'explain',category:'продукты'});
});


import {localSavingsReviewPlan,validateSavingsReviewResult} from '../src/next/savings-followup.ts';
import {compileTask,emptyState} from '../src/next/tasks.ts';
import {scope,catalog,id} from './fixtures/next-finances.ts';
test('savings review compiles the original request but cannot select a foreign or fabricated plan',()=>{
 const state=emptyState(scope),env={scope,catalog,requestId:id(8960),date:'2026-12-10',question:'Проверь, сработал ли прошлый план экономии через месяц',global:{revision:0,filter:{},touched:{}},dataRevision:'synthetic/1',accessRevision:'synthetic/1'};
 const plan=localSavingsReviewPlan(env,state);assert.ok(plan);assert.equal(plan.prior,null);
 const p=compileTask(state,env,plan.intent).preparation;assert.equal(p.status,'ready');if(p.status!=='ready'||p.task.kind!=='savings_review')assert.fail();
 assert.equal(p.task.prior,null);
 assert.throws(()=>compileTask(state,env,{...plan.intent,binding:{mode:'reference',handle:'t1',conditions:'pin'}}),/TASK_EVIDENCE_MISSING/);
 assert.equal(validateSavingsReviewResult({text:'Нужен сохранённый план',dependencyIds:[],clarification:true},plan.request,null,env.date),true);
 assert.equal(validateSavingsReviewResult({text:'Экономия 1000',dependencyIds:[],clarification:false},plan.request,null,env.date),false);
});
