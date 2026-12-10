import {test} from 'node:test';
import assert from 'node:assert/strict';
import {monthlyFinancialReport} from '../src/next/monthly-financial-report.ts';
test('monthly report keeps one calendar scope and refuses future facts or unrelated commands',()=>{
 assert.deepEqual(monthlyFinancialReport('Собери один отчёт за месяц: расходы, бюджеты и выплаты по кредитам','2026-12-10'),{kind:'month',from:'2026-11-01',through:'2026-11-30',observedThrough:'2026-11-30'});
 assert.deepEqual(monthlyFinancialReport('Собери один отчёт за декабрь 2026: расходы, бюджеты и выплаты по кредитам','2026-12-10'),{kind:'month',from:'2026-12-01',through:'2026-12-31',observedThrough:'2026-12-10'});
 assert.deepEqual(monthlyFinancialReport('Собери один отчёт за январь 2027: расходы, бюджеты и выплаты по кредитам','2026-12-10'),{kind:'clarify',reason:'future'});
 assert.equal(monthlyFinancialReport('Собери один отчёт за месяц: расходы, бюджеты и выплаты по кредитам и удали операции','2026-12-10'),null);
});


import {localMonthlyReportPlan} from '../src/next/monthly-financial-report.ts';
import {compileTask,emptyState} from '../src/next/tasks.ts';
import {scope,catalog,id} from './fixtures/next-finances.ts';
const env=(question:string,n=8950)=>({scope,catalog,question,requestId:id(n),date:'2026-12-10',global:{revision:0,filter:{},touched:{}},dataRevision:'synthetic/1',accessRevision:'synthetic/1'});
test('monthly report compiler independently reconstructs the plan and protects a pinned scope',()=>{
 const e=env('Собери один отчёт за октябрь 2026: расходы, бюджеты и выплаты по кредитам'),state=emptyState(scope),plan=localMonthlyReportPlan(e,state);
 assert.ok(plan);const p=compileTask(state,e,plan.intent).preparation;
 assert.equal(p.status,'ready');if(p.status!=='ready'||p.task.kind!=='monthly_report')assert.fail();
 assert.deepEqual(p.task.request,{kind:'month',from:'2026-10-01',through:'2026-10-31',observedThrough:'2026-10-31'});
 assert.throws(()=>compileTask(state,e,{...plan.intent,parameters:{requestQuote:'другой период'}}),/TASK_EVIDENCE_MISSING/);
 state.history.push({kind:'read_report',handle:'t1',requestId:id(8949),dataRevision:e.dataRevision,count:3,monthly:{request:p.task.request,global:e.global}});state.active='t1';
 const next=env('А теперь за ноябрь 2026',8951),changed=localMonthlyReportPlan(next,state);assert.ok(changed);assert.equal(changed.parent,'t1');
 const prepared=compileTask(state,next,changed.intent).preparation;
 assert.equal(prepared.status,'ready');if(prepared.status!=='ready'||prepared.task.kind!=='monthly_report')assert.fail();
 assert.equal(prepared.task.request.from,'2026-11-01');
 const other={...next,global:{...next.global,revision:1,filter:{amountFrom:'1000'}}};
 const updated=compileTask(state,other,changed.intent).preparation;
 assert.equal(updated.status,'ready');if(updated.status!=='ready'||updated.task.kind!=='monthly_report')assert.fail();
 assert.equal(updated.task.global.filter.amountFrom,'1000');assert.equal(localMonthlyReportPlan(other,state)?.scopeChanged,true);
 assert.equal(localMonthlyReportPlan(env('А теперь за ноябрь и удали операции'),state),null);
});

test('monthly report is a reusable independent graph section, not a bypass',()=>{
 const state=emptyState(scope),q='Собери один отчёт за октябрь 2026: расходы, бюджеты и выплаты по кредитам',e=env(q),monthly=localMonthlyReportPlan(e,state);assert.ok(monthly);
 const read={version:monthly.intent.version,action:'read',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},parameters:{metric:'income',grouping:'none',comparison:'none',conditions:[],options:{}}};
 const graph={version:monthly.intent.version,action:'report',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},parameters:{steps:[{key:'s1',after:[],bindings:[],intent:monthly.intent},{key:'s2',after:[],bindings:[],intent:read}]}};
 const p=compileTask(state,env(q+'; Покажи доходы',8971),graph).preparation;
 assert.equal(p.status,'ready');if(p.status!=='ready'||p.task.kind!=='composed_report')assert.fail();
 assert.deepEqual(p.task.sections.map(s=>s.kind),['monthly_report','read']);
});

import {explicitDependencyIntent} from '../src/next/explicit-dependencies.ts';
import {supportsCompositionBinding,supportsLoanCompositionBinding} from '../src/next/composition-bindings.ts';
import {specialReportFacts} from '../src/next/special-report-facts.ts';
test('typed monthly report facts can feed an explicit percentage but cannot become principal or monthly expenses',()=>{
 const state=emptyState(scope),q='Собери один отчёт за октябрь 2026: расходы, бюджеты и выплаты по кредитам; Процент от суммы: сумма из раздела 1 (расходы), процент 10%',e=env(q,8972);
 const intent=explicitDependencyIntent(state,e);assert.ok(intent);
 const p=compileTask(state,e,intent).preparation;assert.equal(p.status,'ready');if(p.status!=='ready'||p.task.kind!=='composed_report')assert.fail();
 const source=p.task.sections[0]!,binding={step:'s1',fact:'report_expenses',field:'baseRubles'};
 assert.equal(supportsCompositionBinding(source,binding,e.date),true);
 assert.equal(supportsLoanCompositionBinding(source,{...binding,field:'principalRubles'},e.date),false);
 assert.equal(supportsCompositionBinding(source,{...binding,field:'monthlyExpensesRubles'},e.date),false);
 assert.deepEqual(specialReportFacts({key:'s1',kind:'monthly_report',answer:{registryVersion:'test',mode:'deterministic',text:'no observations'}},1),[]);
});

test('monthly report roles are order-independent without discarding unrelated conditions',()=>{
 assert.deepEqual(monthlyFinancialReport('За октябрь 2026 подготовь сводный отчёт о бюджетах, кредитных платежах и расходах','2026-12-10'),{kind:'month',from:'2026-10-01',through:'2026-10-31',observedThrough:'2026-10-31'});
 assert.equal(monthlyFinancialReport('Подготовь отчёт: бюджеты, расходы и расходы','2026-12-10'),null);
 assert.equal(monthlyFinancialReport('За октябрь 2026 подготовь сводный отчёт о бюджетах, кредитных платежах и расходах и удали операции','2026-12-10'),null);
});
