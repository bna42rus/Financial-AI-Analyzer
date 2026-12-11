import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseAggregateRead,resolveAggregateRead,resolveAggregateSubject,resolveCohortEdit,reportExclusionLiteral,resolveReportExclusion,refundCohortSummary,validRefundCohortResult} from '../src/next/aggregate-read.ts';
import {scope,catalog,id,rows} from './fixtures/next-finances.ts';
import {aggregateRead} from '../../../apps/api/src/analyzer-next-aggregate-read.ts';
import {emptyState} from '../src/next/tasks.ts';
const env={scope,requestId:id(988),question:'',date:'2026-12-03',global:{revision:0,filter:{},touched:{}},accessRevision:'synthetic/1',dataRevision:'synthetic/1',catalog};
test('aggregate thresholds are independent from row amount filters',()=>{
 const q='Где сумма больше 1000, а отдельной покупки дороже 600 нет за октябрь 2026',parsed=parseAggregateRead(q);assert.ok(parsed);
 const request=resolveAggregateRead(parsed,env);assert.deepEqual(request,{mode:'merchant_threshold',period:{from:'2026-10-01',through:'2026-10-31'},sumAboveMinor:'100000',purchaseAtMostMinor:'60000'});
 if(request.mode!=='merchant_threshold')assert.fail();
 const data=[{...rows[0]!,date:{precision:'day' as const,date:'2026-10-01'},amountMinor:'-60000',parts:rows[0]!.parts.map(p=>({...p,amountMinor:'-60000'}))},{...rows[1]!,date:{precision:'day' as const,date:'2026-10-02'},amountMinor:'-50000',parts:rows[1]!.parts.map(p=>({...p,amountMinor:'-50000'}))}];
 const output=aggregateRead(request,env,{catalog,rows:data});assert.match(output.text,/не больше 600,00 ₽: 1\./);
 assert.match(aggregateRead({...request,sumAboveMinor:'110000'},env,{catalog,rows:data}).text,/не больше 600,00 ₽: 0\./);
 assert.match(aggregateRead({...request,purchaseAtMostMinor:'59999'},env,{catalog,rows:data}).text,/не больше 599,99 ₽: 0\./);
 assert.throws(()=>resolveAggregateRead(parseAggregateRead(q+' и удали операции')!,env),/TASK_PERIOD_UNSUPPORTED/);
});
test('whole-month denominator and next month are proven; incomplete periods are refused',()=>{
 const p=parseAggregateRead('Какой процент расходов на покупки за октябрь 2026 вернули в следующем месяце');assert.ok(p);
 assert.deepEqual(resolveAggregateRead(p,env),{mode:'cohort_refund_share',period:{from:'2026-10-01',through:'2026-10-31'},next:{from:'2026-11-01',through:'2026-11-30'}});
 assert.throws(()=>resolveAggregateRead(parseAggregateRead('Какой процент расходов за ноябрь 2026 вернули в следующем месяце')!,env),/TASK_PERIOD_UNSUPPORTED/);
 assert.throws(()=>resolveAggregateRead(parseAggregateRead('Расходы на день без крупнейшей покупки с 1 по 5 ноября 2026, раздели на все дни месяца')!,env),/TASK_PERIOD_UNSUPPORTED/);
 const literal=reportExclusionLiteral('Убери из отчёта только ту покупку на 3000, возврат оставь');assert.equal(literal,'3000');
 assert.throws(()=>resolveReportExclusion(literal!,emptyState(scope),env),/TASK_REPORT_EXCLUSION_STALE/);
 assert.equal(reportExclusionLiteral('Убери из отчёта только ту покупку на 3000, возврат оставь и сохрани правило'),null);
});
test('typed aggregate evidence requires distinct period spans and preserves stated year and calendar denominator',()=>{
 const period={...env,question:'Сравни долю возвратов с 1 по 14 ноября 2026 по покупкам за октябрь 2026.'};
 const cohort={kind:'aggregate_read',analysis:{mode:'cohort_refund_share',purchaseQuote:'октябрь 2026',refundWindow:{kind:'period',quote:'с 1 по 14 ноября 2026'}}} as const;
 assert.deepEqual(resolveAggregateSubject(cohort,period),{mode:'cohort_refund_share',period:{from:'2026-10-01',through:'2026-10-31'},next:{from:'2026-11-01',through:'2026-11-14'}});
 assert.throws(()=>resolveAggregateSubject({...cohort,analysis:{...cohort.analysis,refundWindow:{kind:'period',quote:'октябрь 2026'}}},period),/TASK_PERIOD_EVIDENCE_AMBIGUOUS/);
 const daily={kind:'aggregate_read',analysis:{mode:'daily_without_largest',periodQuote:'октябрь 2026',exclusionQuote:'пропустив самую дорогую покупку',divisorQuote:'все календарные дни'}} as const;
 const question='Посчитай на все календарные дни октября: октябрь 2026, пропустив самую дорогую покупку.';
 assert.deepEqual(resolveAggregateSubject(daily,{...env,question}),{mode:'daily_without_largest',period:{from:'2026-10-01',through:'2026-10-31'}});
 assert.throws(()=>resolveAggregateSubject({...daily,analysis:{...daily.analysis,divisorQuote:'дни с покупками'}},{...env,question:question.replace('все календарные дни','дни с покупками')}),/TASK_EVIDENCE_MISSING/);
 const cohortFacts=refundCohortSummary(610000n,40000n);
 assert.equal(cohortFacts.shareBps,'656');
 assert.ok(validRefundCohortResult({text:'Расчёт возвратов',cohort:cohortFacts}));
 assert.equal(validRefundCohortResult({text:'Расчёт возвратов',cohort:{...cohortFacts,shareBps:'655'}}),false);
});

test('aggregate reads retain the ordinary operation date and disclose missing clock evidence',()=>{
 const p=parseAggregateRead('Расходы на день без крупнейшей покупки за октябрь 2026, раздели на все дни месяца');
 assert.ok(p);
 const request=resolveAggregateRead(p,env);
 const data={
  catalog,
  rows:[
   {...rows[0]!,date:{precision:'instant' as const,instant:'2026-10-01T22:30:00Z'},amountMinor:'-60000',parts:rows[0]!.parts.map(part=>({...part,amountMinor:'-60000'}))},
   {...rows[1]!,date:{precision:'day' as const,date:'2026-10-02',time:'22:30'},amountMinor:'-50000',parts:rows[1]!.parts.map(part=>({...part,amountMinor:'-50000'}))}
  ]
 };
 const ordinary=aggregateRead(request,env,data);
 assert.match(ordinary.text,/Исходные чистые расходы: 1.100,00 ₽/u);
 assert.deepEqual(ordinary.dependencyIds,data.rows.map(row=>row.id));
 const late=aggregateRead(request,{...env,global:{...env.global,filter:{timeFrom:'22:00'}}},data);
 assert.match(late.text,/Исходные чистые расходы: 500,00 ₽/u);
 assert.match(late.text,/без достаточных сведений о дате или времени: 1\./u);
 assert.deepEqual(late.dependencyIds,[data.rows[1]!.id]);
});

test('cohort editing proves both ISO periods independently and rejects swapped explicit roles',()=>{
 const prior={mode:'cohort_refund_share',period:{from:'2026-08-01',through:'2026-08-31'},next:{from:'2026-09-01',through:'2026-09-30'}} as const;
 const e={...env,question:'Измени период покупок на 2026-10, окно возвратов на 2026-11.'};
 const update={kind:'cohort_edit',purchaseQuote:'2026-10',refundWindow:{kind:'period',quote:'2026-11'}} as const;
 assert.deepEqual(resolveCohortEdit(update,prior,e),{mode:'cohort_refund_share',period:{from:'2026-10-01',through:'2026-10-31'},next:{from:'2026-11-01',through:'2026-11-30'}});
 assert.throws(()=>resolveCohortEdit({...update,purchaseQuote:'2026-11',refundWindow:{kind:'period',quote:'2026-10'}},prior,e),/TASK_PERIOD_EVIDENCE_MISMATCH/);
 assert.deepEqual(resolveCohortEdit({...update,refundWindow:null},prior,e).next,prior.next);
});
