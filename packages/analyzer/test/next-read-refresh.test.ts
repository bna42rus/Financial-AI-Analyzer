import test from 'node:test';
import assert from 'node:assert/strict';
import {readRefreshRequest,localReadRefresh,exactReadRefreshIntent,readRefreshSummary,canOpenUnresolvedRead} from '../src/next/read-refresh.ts';
import {emptyState} from '../src/next/tasks.ts';
import type {ReadTask} from '../src/next/tasks.ts';
import type {Query} from '../src/registry.ts';
import type {WidgetResult} from '../../finance-core/src/overview.ts';
const scope={ownerId:'owner',chatId:'00000000-0000-4000-8000-000000000001',chatEpoch:'00000000-0000-4000-8000-000000000002',generation:'00000000-0000-4000-8000-000000000003'};
test('explicit revision requests preserve the original report rather than reading a new period',()=>{
 const state=emptyState(scope);
 for(const q of ['Пересчитай предыдущий ответ после распределения категорий','Сколько изменился мой итог после разбора?','Почему выросли расходы после импорта?','Обнови сохранённый отчёт по актуальным данным, без ИИ']){
  const i=localReadRefresh(q,state);assert.ok(i);assert.ok(exactReadRefreshIntent(i));
 }
 assert.deepEqual(readRefreshRequest('Почему снизились доходы после исправления?'),{kind:'cause',metric:'income'});
 for(const q of ['Не пересчитывай предыдущий ответ','Пересчитай предыдущий ответ за январь','Почему выросли расходы после импорта и сколько потрачено на такси?','Пересчитай кредит после распределения категорий'])assert.equal(readRefreshRequest(q),null);
});
test('revision comparison never substitutes a raw sum for another statistic or compares different scope',()=>{
 const query:Query={name:'query_finances',metric:'expenses',grouping:'none',comparison:'none',filter:{from:'2026-10-01',through:'2026-10-31'}};
 const widget=(q:Query,n:string,count:number)=>({filter:q.filter,comparisonFilter:null,totals:{expenses:n},operationCount:count}) as WidgetResult;
 const prior={node:{query},result:widget(query,'400000',2)} as ReadTask;
 assert.match(readRefreshSummary(prior,query,widget(query,'460000',3)),/Изменение: 600,00 ₽/u);
 const mean={...query,options:{statistic:'mean' as const}};
 assert.match(readRefreshSummary({...prior,node:{...prior.node,query:mean}},mean,widget(mean,'460000',3)),/разницу не вычисляю/u);
 assert.throws(()=>readRefreshSummary(prior,{...query,filter:{}},widget(query,'460000',3)),/TASK_READ_REFRESH_SCOPE_CHANGED/u);
});

test('complete additive partition gives exact group bridge, truncated partition gives none',()=>{
 const query:Query={name:'query_finances',metric:'expenses',grouping:'category',comparison:'none',filter:{}};
 const result=(a:string,b:string,count=2)=>({filter:{},comparisonFilter:null,totals:{expenses:(BigInt(a)+BigInt(b)).toString()},operationCount:2,groupCount:count,points:[{key:'a',label:'Продукты',values:{expenses:a}},{key:'b',label:'Транспорт',values:{expenses:b}}]}) as WidgetResult;
 const old=result('400000','60000'),current=result('460000','0'),prior={node:{query},result:old} as ReadTask;
 const text=readRefreshSummary(prior,query,current);
 assert.match(text,/Продукты — 600,00 ₽/u);assert.match(text,/Транспорт — −600,00 ₽/u);
 assert.doesNotMatch(readRefreshSummary(prior,query,result('460000','0',3)),/Полная сверка/u);
});

test('opening unresolved prior read cannot use changed revision or UI scope',()=>{
 const global={revision:0,filter:{},touched:{}};
 const query:Query={name:'query_finances',metric:'unresolved',grouping:'none',comparison:'none',filter:{}};
 const task={dataRevision:'10',node:{query,global}} as ReadTask;
 assert.equal(canOpenUnresolvedRead(task,{dataRevision:'10',global}),true);
 assert.equal(canOpenUnresolvedRead(task,{dataRevision:'11',global}),false);
 assert.equal(canOpenUnresolvedRead(task,{dataRevision:'10',global:{...global,revision:1}}),false);
 assert.equal(canOpenUnresolvedRead({...task,node:{...task.node,query:{...query,metric:'expenses'}}},{dataRevision:'10',global}),false);
 const i=localReadRefresh('Открой мне только непонятные операции из этого отчёта',emptyState(scope));assert.ok(i);assert.equal(i.presentation.format,'operations');
 assert.equal(readRefreshRequest('Открой только неопределённые операции из этого отчёта и удали их'),null);
});
