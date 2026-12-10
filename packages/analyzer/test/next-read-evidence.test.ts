import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareTask,emptyState} from '../src/next/tasks.ts';
import {intentVersion} from '../src/next/intent.ts';
import {scope,catalog,id,account,rows} from './fixtures/next-finances.ts';
import {createOperationSelector,queryOperations} from '../../finance-core/src/operations.ts';
import {calculateWidget,parseWidget} from '../../finance-core/src/overview.ts';
import {decorateAnalysis} from '../src/analysis.ts';
import type {Query} from '../src/registry.ts';
import type {OperationSelector} from '../../finance-core/src/operations.ts';
import {sourceNameIndex} from '../src/next/source-literals.ts';
import {localReportIntent} from '../src/next/local-report.ts';
import {exactTemporalRead} from '../src/next/read-filters.ts';
import {eventExpenseDialogue} from '../src/next/event-expense-dialogue.ts';
import {resolveScopedSelection,newScopedUnionContext,scopedUnionPatch,applyScopedUnionPatch} from '../src/next/scoped-selection.ts';
import {parseUnderstanding} from '../src/next/workflow.ts';
import {periodExpression} from '../src/next/period.ts';
// Parameter fields transcribed from the operator's diagnostic screenshot.
// Presentation was not printed there; both supported forms are tested.
const question='За октябрь 2025 выведи траты по категориям со счёта «Учебный счёт». Сумма каждой операции строго больше 100 рублей.';
const raw=(amount='>=100',name='Учебный счет',format='auto')=>({version:intentVersion,action:'read',binding:{mode:'new'},parameters:{metric:'expenses',grouping:'category',comparison:null,conditions:[{field:'period',op:'set',expression:'2025-10-01/2025-10-31'},{field:'accounts',op:'set',expression:name},{field:'amount',op:'set',expression:amount}],options:{}},presentation:{format,detail:'normal'}});
const env=(text=question)=>({scope,requestId:id(930),question:text,date:'2026-11-25',global:{revision:0,filter:{accountIds:[account]},touched:{}},accessRevision:'synthetic/1',dataRevision:'synthetic/1',catalog});
test('observed canonical dates and ё spelling never hide a wrong inclusive money bound',()=>{
 for(const format of ['auto','table'])for(const name of ['Учебный счёт','Учебный счет'])assert.throws(()=>prepareTask(emptyState(scope),env(),raw('>=100',name,format)),/TASK_AMOUNT_LITERAL_REQUIRED/);
});
test('source literal keeps the strict one-cent boundary while equivalent account spelling binds the same owned account',()=>{
 const p=prepareTask(emptyState(scope),env(),raw('строго больше 100 рублей'));
 assert.equal(p.status,'ready');if(p.status!=='ready'||p.task.kind!=='read')throw Error('read');
 assert.deepEqual(p.task.node.query.filter,{accountIds:[account],from:'2025-10-01',through:'2025-10-31',amountBasis:'absolute_operation',amountFrom:'10001'});
});
test('name normalization accepts only whole catalog names, not fragments, foreign names or a shorter overlapping name',()=>{
 for(const name of ['Учебный','счет','Чужой счёт'])assert.throws(()=>prepareTask(emptyState(scope),env(),raw('строго больше 100 рублей',name)),/TASK_(?:ENTITY|EVIDENCE)/);
 const e=env(question.replaceAll('Учебный счёт','Учебный счёт Плюс'));e.catalog=structuredClone(catalog);e.catalog.accounts.push({...catalog.accounts[0]!,id:id(932),name:'Учебный счёт Плюс'});
 assert.throws(()=>prepareTask(emptyState(scope),e,{...raw('строго больше 100 рублей'),parameters:{...raw().parameters,conditions:[{field:'accounts',op:'set',expression:'Учебный счет'}]}}),/TASK_EVIDENCE_MISSING|TASK_ENTITY/);
});
test('duplicate normalized names and a changed year are rejected; a literal negation retains its inclusive upper bound',()=>{
 const e=env();e.catalog=structuredClone(catalog);e.catalog.accounts.push({...catalog.accounts[0]!,id:id(931),name:'Учебный счет'});
 assert.throws(()=>prepareTask(emptyState(scope),e,raw('строго больше 100 рублей')),/TASK_ENTITY_AMBIGUOUS/);
 assert.throws(()=>prepareTask(emptyState(scope),env(question.replace('октябрь 2025','октябрь 2024')),raw('строго больше 100 рублей')),/TASK_PERIOD/);
 const p=prepareTask(emptyState(scope),env(question.replace('строго больше','не больше')),raw('не больше 100 рублей'));if(p.status!=='ready'||p.task.kind!=='read')throw Error('read');assert.equal(p.task.node.query.filter.amountFrom,undefined);assert.equal(p.task.node.query.filter.amountThrough,'10000');
});
test('second observed reply resolves the whole request without changing strictness, account, year or presentation',()=>{
 for(const format of ['auto','table'])for(const accountPhrase of ['со счёта «Учебный счёт»','со счета "Учебный счет"']){
  const r=raw('строго больше 100 рублей',accountPhrase,format);r.parameters.conditions[0]!.expression='за октябрь 2025';
  const p=prepareTask(emptyState(scope),env(),r);assert.equal(p.status,'ready');if(p.status!=='ready'||p.task.kind!=='read')throw Error('read');
  assert.deepEqual(p.task.node.query.filter,{accountIds:[account],from:'2025-10-01',through:'2025-10-31',amountBasis:'absolute_operation',amountFrom:'10001'});assert.equal(p.task.presentation.format,format);
 }
});
test('all named fields accept only source-backed whole names, quotes and their own finite role wrappers',()=>{
 const names=['Учебный счёт','Кофе Ёж'];
 for(const expression of ['Учебный счет','"Учебный СЧЁТ"','со счета «Учебный счёт»','по счету "Учебный счет"','счет «Учебный счёт»'])assert.equal(sourceNameIndex('accounts',expression,'СО СЧЁТА «Учебный счёт», ПО СЧЁТУ «Учебный счёт». СЧЁТ «Учебный счёт».',names),0);
 for(const [field,expression,question] of [
  ['categories','по категории «Кофе Еж»','Расходы по категории "Кофе Ёж"'],
  ['categories','из категории "Кофе Ёж"','Покажи из категории «Кофе Ёж»'],
  ['counterparties','у контрагента «Кофе Еж»','Доходы у контрагента "Кофе Ёж"'],
  ['counterparties','от контрагента "Кофе Ёж"','Платежи от контрагента «Кофе Ёж»'],
 ] as const)assert.equal(sourceNameIndex(field,expression,question,names),1);
 for(const expression of ['кроме счёта «Учебный счёт»','без счёта «Учебный счёт»','не со счёта «Учебный счёт»','со счетов «Учебный счёт» и «Кофе Ёж»','со счёта «Учебный»'])assert.throws(()=>sourceNameIndex('accounts',expression,expression,names),/TASK_(?:ENTITY|EVIDENCE)/);
 assert.throws(()=>sourceNameIndex('categories','со счёта «Учебный счёт»','со счёта «Учебный счёт»',names),/TASK_ENTITY/);
 assert.throws(()=>sourceNameIndex('accounts','счёт Альфа','счёт Альфа',['Счёт Альфа','Альфа']),/TASK_ENTITY_AMBIGUOUS/);
 assert.equal(sourceNameIndex('accounts','«Счёт Альфа»','«Счёт Альфа»',['Счёт Альфа','Альфа']),0);
});
test('natural period spelling ignores case and spaces but never drops an explicit year or narrows a larger range',()=>{
 for(const [expression,question] of [['за октябрь 2025','За октябрь 2025 выведи расходы'],['ЗА ОКТЯБРЬ 2025','за октябрь 2025 расходы'],['за  октябрь\u00a02025','За октябрь 2025 расходы']] as const)assert.deepEqual(periodExpression(expression,question,'2026-11-25'),{from:'2025-10-01',through:'2025-10-31'});
 for(const [expression,question] of [['октябрь','За октябрь 2025'],['октябрь 2024','За октябрь 2025'],['с 1 по 3 октября 2025','С 1 по 17 октября 2025'],['октябрь','Расходы в Супероктябрьмагазине']] as const)assert.throws(()=>periodExpression(expression,question,'2026-11-25'),/TASK_(?:EVIDENCE|PERIOD)/);
});

test('a provider may omit quotation marks around an inflected catalog label, but the original quotation is still required',()=>{
 const field='counterparties',label='Поставщику';
 assert.equal(sourceNameIndex(field,label,'Сколько перевёл «Поставщику»?', ['Поставщик']),0);
 assert.throws(()=>sourceNameIndex(field,label,'Сколько перевёл Поставщику?', ['Поставщик']),/TASK_ENTITY_MISSING/);
 assert.throws(()=>sourceNameIndex(field,label,'Сколько перевёл «Поставщику»?', ['Поставщик','Поставщику']),/TASK_ENTITY_AMBIGUOUS/);
});

test('a provider may use a catalog label in the nominative only when the quoted inflection is unique',()=>{
 const field='counterparties',label='Евгений';
 assert.equal(sourceNameIndex(field,label,'Сколько перевёл «Евгению»?', ['Евгений']),0);
 assert.throws(()=>sourceNameIndex(field,label,'Сколько перевёл «Евгению»?', ['Евгений','Евгению']),/TASK_ENTITY_AMBIGUOUS/);
 assert.throws(()=>sourceNameIndex(field,label,'Сколько перевёл «Евгению С.»?', ['Евгений']),/TASK_EVIDENCE_MISSING/);
});

test('a misplaced display field can be moved without masking model contradictions or extra filters',()=>{
 const intent=raw(),envelope=(value:unknown)=>({relevance:'financial',intent:value}),state=emptyState(scope);
 const mislaid={...intent,parameters:{...intent.parameters,options:{format:'auto',detail:'normal'}}};
 assert.deepEqual(parseUnderstanding(envelope(mislaid),state,question).intent,intent);
 const conflict={...mislaid,parameters:{...mislaid.parameters,options:{format:'chart'}}};
 assert.throws(()=>parseUnderstanding(envelope(conflict),state,question),/INTENT_PROTOTYPE_INVALID/);
 const extra={...mislaid,parameters:{...mislaid.parameters,options:{format:'auto',ignoredFilter:'bad'}}};
 assert.throws(()=>parseUnderstanding(envelope(extra),state,question),/INTENT_PROTOTYPE_INVALID/);
});

test('single period totals compile without a model only when every word belongs to the request',()=>{
 const state=emptyState(scope);
 for(const [question,metric,from,through] of [
  ['Сколько я потратила за ноябрь 2024?', 'expenses','2024-11-01','2024-11-30'],
  ['За месяц до текущего посчитай сумму доходов', 'income','2026-10-01','2026-10-31'],
  ['Сколько расходов за полную текущую неделю, включая воскресенье?', 'expenses','2026-11-23','2026-11-29'],
 ] as const){
  const e=env(question),intent=localReportIntent(e,state);
  assert.equal(intent?.action,'read',question);
  const p=prepareTask(state,e,intent);
  if(p.status!=='ready'||p.task.kind!=='read')assert.fail('Expected a read for '+question);
  assert.equal(p.task.node.query.metric,metric);
  assert.deepEqual(p.task.node.query.filter,{accountIds:[account],from,through});
 }
 for(const question of [
  'Сколько я потратил за ноябрь 2024 без такси?', 'За ноябрь 2024 сколько я потратил по категориям?',
  'Сколько я потратил за октябрь и ноябрь 2024?', 'Сколько я потратил за ноябрь? И покажи график.',
  'Сколько я не потратил за ноябрь?', 'За неделю сколько расходов относительно прошлого месяца?',
 ])assert.equal(localReportIntent(env(question),state),null,question);
});


test('widget and analysis reuse the same authorized snapshot without changing totals or group statistics',()=>{
 const before=structuredClone(rows);
 const old:OperationSelector=filter=>queryOperations(rows,catalog,{filter,sort:'date',direction:'asc',group:'none'}).operations;
 const select=createOperationSelector(rows,catalog);
 for(const grouping of ['none','category','merchant','account','time'] as const)for(const statistic of ['sum','mean','median','min','max'] as const){
  const filter={from:'2025-10-01',through:'2025-10-31'},q:Query={name:'query_finances',metric:'expenses',grouping,comparison:'previous_month',filter,options:{statistic}};
  const w=parseWidget({id:id(975),name:'Тест',metrics:['expenses'],grouping,filter,period:'fixed',comparison:{kind:'previous_month'},chart:'table',granularity:'month'});
  const args=[w,rows,catalog,{},new Date('2025-11-01T00:00:00Z'),'Europe/Moscow',true,true] as const;
  const legacy=calculateWidget(...args,old),actual=calculateWidget(...args,select);
  const a=decorateAnalysis(q,rows,catalog,legacy,undefined,old),b=decorateAnalysis(q,rows,catalog,actual,undefined,select);
  assert.deepEqual(actual,legacy,grouping+'/'+statistic);assert.deepEqual(b,a,grouping+'/'+statistic);
  assert.equal(actual.totals.expenses,'16800');assert.equal(actual.previousTotals.expenses,'12000');
 }
 assert.deepEqual(rows,before);
});


test('physical debit and credit remain distinct from financial roles; absence of category and top retain their exact filters',()=>{
 const state=emptyState(scope);
 for(const [text,metric,extra,grouping,topN] of [
  ['Сколько всего поступило за октябрь 2026?','turnover',{amountFrom:'1',amountBasis:'signed_operation'},'none',undefined],
  ['Сколько всего списано за октябрь 2026?','turnover',{amountThrough:'-1',amountBasis:'signed_operation'},'none',undefined],
  ['Какие расходы без категории за октябрь 2026?','expenses',{uncategorized:true},'none',undefined],
  ['Топ-2 категорий за октябрь 2026','expenses',{},'category',2],
 ] as const){
  const e=env(text),intent=localReportIntent(e,state);assert.equal(intent?.action,'read',text);
  const p=prepareTask(state,e,intent);
  if(p.status!=='ready'||p.task.kind!=='read')assert.fail(text);
  assert.equal(p.task.node.query.metric,metric);assert.equal(p.task.node.query.grouping,grouping);
  assert.equal(p.task.node.query.options?.topN,topN);
  assert.deepEqual(p.task.node.query.filter,{accountIds:[account],from:'2026-10-01',through:'2026-10-31',...extra});
 }
 for(const text of ['Сколько поступило за октябрь 2026 без переводов?','Топ-2 категорий доходов за октябрь 2026','Топ-51 категорий за октябрь 2026','Расходы без категории за октябрь 2026 и перенеси их в кафе'])assert.equal(localReportIntent(env(text),state),null,text);
});
test('standard relative-date questions use a fixed clock, including cross-year and leap-day boundaries',()=>{
 const state=emptyState(scope);
 for(const [question,date,from,through] of [
  ['Сколько потратил сегодня?','2026-12-03','2026-12-03','2026-12-03'],
  ['Сколько потратил вчера?','2026-12-03','2026-12-02','2026-12-02'],
  ['Сколько потратил позавчера?','2026-12-03','2026-12-01','2026-12-01'],
  ['Сколько потратил за этот месяц?','2026-12-03','2026-12-01','2026-12-03'],
  ['Сколько потратил за прошлый месяц?','2026-12-03','2026-11-01','2026-11-30'],
  ['Сколько потратил позавчера?','2027-01-01','2026-12-30','2026-12-30'],
  ['Сколько потратил позавчера?','2024-03-02','2024-02-29','2024-02-29'],
 ] as const){
  const e={...env(question),date},intent=localReportIntent(e,state);
  assert.equal(intent?.action,'read',question);
  const p=prepareTask(state,e,intent);
  if(p.status!=='ready'||p.task.kind!=='read')assert.fail(question);
  assert.deepEqual(p.task.node.query.filter,{accountIds:[account],from,through});
  assert.equal(p.task.node.query.metric,'expenses');
 }
});

test('inflected physical movement and bank exclusion admit only a complete proved period',()=>{
 const state=emptyState(scope);
 for(const [question,from,through,metric,expected] of [
  ['Покажи сумму списаний с 1 октября по 30 ноября 2026','2026-10-01','2026-11-30','turnover',{amountThrough:'-1',amountBasis:'signed_operation',accountIds:[account]}],
  ['Посчитай сумму поступлений с 1 октября по 30 ноября 2026','2026-10-01','2026-11-30','turnover',{amountFrom:'1',amountBasis:'signed_operation',accountIds:[account]}],
  ['Покажи сумму зачислений с 1 по 30 ноября 2026','2026-11-01','2026-11-30','turnover',{amountFrom:'1',amountBasis:'signed_operation',accountIds:[account]}],
  ['Посчитай расходы по всем банкам, кроме Т-Банка с 1 по 30 ноября 2026','2026-11-01','2026-11-30','expenses',{excludedBank:'tbank'}],
  ['Покажи расходы по всем банкам кроме Сбера в октябре 2026','2026-10-01','2026-10-31','expenses',{excludedBank:'sber'}],
 ] as const){
  const e=env(question),intent=localReportIntent(e,state);
  assert.equal(intent?.action,'read',question);
  const p=prepareTask(state,e,intent);
  if(p.status!=='ready'||p.task.kind!=='read')assert.fail(question);
  assert.equal(p.task.node.query.metric,metric,question);
  assert.deepEqual(p.task.node.query.filter,{from,through,...expected},question);
 }
 for(const question of [
  'Покажи сумму списаний с 1 октября по 30 ноября 2026 без переводов',
  'Посчитай сумму поступлений с 1 октября по 30 ноября 2026 и перенеси их в продукты',
  'Посчитай расходы по всем банкам кроме неизвестного банка с 1 по 30 ноября 2026',
  'Посчитай расходы по всем банкам кроме Т-Банка с 1 по 31 ноября 2026',
  'Посчитай расходы по всем банкам кроме Т-Банка с 1 по 30 ноября 2026 и кроме Сбера',
 ])assert.equal(localReportIntent(env(question),state),null,question);
});

test('category exclusions preserve normalized whole source evidence, never invent a filter',()=>{
 const make=(expression:string)=>({...raw(),parameters:{...raw().parameters,conditions:[{field:'categories',op:'set',expression}]}});
 for(const [text,expression] of [['Расходы без Такси','без такси'],['Расходы БЕЗ «ТАКСИ»','без "такси"'],['Расходы, «Такси» не трогай','"такси" не трогай']] as const){
  const p=prepareTask(emptyState(scope),env(text),make(expression));
  if(p.status!=='ready'||p.task.kind!=='read')assert.fail(text);
  assert.deepEqual(p.task.node.query.filter.excludedCategoryIds,[catalog.categories[1]!.id]);
 }
 for(const [text,expression] of [['Расходы на Такси','без такси'],['Расходы без Продуктов','без такси'],['Расходы без ТаксиПлюс','без такси']] as const)
  assert.throws(()=>prepareTask(emptyState(scope),env(text),make(expression)),/TASK_EVIDENCE_MISSING/);
});


test('refund remainder is a part-level filter, not an inverse of the generic linked flag',async()=>{
 const {parseOperationsFilter,operationPartMatches}=await import('../../finance-core/src/operations.ts');
 const {facet}=await import('../../finance-core/src/model.ts');
 const filter=parseOperationsFilter({refundRemainder:true,metric:'turnover'});
 assert.throws(()=>parseOperationsFilter({refundRemainder:false}),/INVALID_REFUND_REMAINDER/);
 const source=structuredClone(rows[0]!);
 const linked={...source,classification:{...source.classification,kind:facet('refund' as const)},linked:true,amountMinor:'30000'};
 const part={...source.parts[0]!,amountMinor:'20000',role:'unresolved' as const,allocationId:null,basis:[]};
 const allocated={...part,amountMinor:'10000',allocationId:id(999),role:'expense' as const,basis:[id(999)]};
 const row={...linked,parts:[part,allocated]};
 assert.equal(operationPartMatches(part,row,filter),true);
 assert.equal(operationPartMatches(allocated,row,filter),false);
 assert.equal(operationPartMatches({...part,amountMinor:'-20000'},row,filter),false);
 assert.equal(operationPartMatches(part,source,filter),false);
 const selected=queryOperations([row],{...catalog,counterparties:[]},{filter,sort:'date',direction:'asc',group:'none'});
 assert.equal(selected.summary.metricMinor,'20000');
 assert.equal(queryOperations([row],{...catalog,counterparties:[]},{filter:{linked:false},sort:'date',direction:'asc',group:'none'}).total,0);
});

test('bounded transfer list retains its date and operation grouping, not a net-only answer',()=>{
 const state=emptyState(scope);
 for(const [text,grouping] of [
  ['Покажи переводы с 5 по 6 марта 2026','operation'],
  ['Найди мои переводы списком с 5 по 6 марта 2026','operation'],
  ['Покажи сальдо переводов с 5 по 6 марта 2026','none'],
 ] as const){
  const e=env(text),intent=localReportIntent(e,state);
  assert.equal(intent?.action,'read',text);
  const p=prepareTask(state,e,intent);
  if(p.status!=='ready'||p.task.kind!=='read')assert.fail(text);
  assert.equal(p.task.node.query.metric,'transfers');
  assert.equal(p.task.node.query.grouping,grouping);
  assert.deepEqual(p.task.node.query.filter,{accountIds:[account],from:'2026-03-05',through:'2026-03-06'});
 }
 for(const text of ['Покажи переводы за октябрь 2026 без переводов себе','Покажи переводы за октябрь 2026 и удали их','Покажи переводы за октябрь 2026 от Иванова','Покажи переводы за октябрь 2026 и ноябрь 2026'])
  assert.equal(localReportIntent(env(text),state),null,text);
});

test('savings keeps protected and loan categories in the exact historical expense basis',()=>{
 const custom=structuredClone(catalog);custom.categories[0]!.name='Еда вне дома';
 const filter={from:'2025-10-01',through:'2025-10-31'},w=parseWidget({id:id(975),name:'Тест',metrics:['expenses'],grouping:'category',filter,period:'fixed',comparison:{kind:'none'},chart:'table'});
 const query:Query={name:'query_finances',metric:'expenses',grouping:'category',comparison:'none',filter,options:{purpose:'savings'}};
 const original=calculateWidget(w,rows,custom,{},new Date('2025-11-01T00:00:00Z'),'Europe/Moscow',true);
 const a=decorateAnalysis(query,rows,custom,original);
 assert.equal(a.value,'16800');assert.equal(a.savings?.[0]?.baseMinor,'15000');assert.equal(a.savings?.[0]?.savingMinor,'1500');
 const protectedQuery:Query={...query,options:{purpose:'savings',savingsProtectedCategoryIds:[custom.categories[0]!.id]}};
 const protectedResult=calculateWidget(w,rows,custom,{},new Date('2025-11-01T00:00:00Z'),'Europe/Moscow',true);
 const b=decorateAnalysis(protectedQuery,rows,custom,protectedResult);
 assert.equal(b.value,a.value);assert.deepEqual(b.savings,[]);assert.deepEqual(protectedResult.totals,original.totals);
 for(const role of ['expense','neutral'] as const){
  const credit=structuredClone(rows[2]!);credit.id=id(991);credit.amountMinor='-5000';credit.analyticsRole=role;credit.classification.kind={...credit.classification.kind,value:'loan_payment'};
  credit.parts[0]={...credit.parts[0]!,amountMinor:'-5000',role,componentId:id(992)};credit.componentTypes={[id(992)]:'principal'};
  const ledger=[...rows,credit],before=structuredClone(ledger);
  const result=calculateWidget(w,ledger,custom,{},new Date('2025-11-01T00:00:00Z'),'Europe/Moscow',true);
  const a=decorateAnalysis(query,ledger,custom,result);
  assert.equal(a.value,role==='expense'?'21800':'16800');assert.deepEqual(a.savings,[]);
  const selected:Query={...query,filter:{...filter,categoryIds:[custom.categories[0]!.id]},options:{purpose:'savings',reductionPercent:20}};
  const widget=parseWidget({id:id(976),name:'Тест',metrics:['expenses'],grouping:'category',filter:selected.filter,period:'fixed',comparison:{kind:'none'},chart:'table'});
  const selectedResult=calculateWidget(widget,ledger,custom,{},new Date('2025-11-01T00:00:00Z'),'Europe/Moscow',true);
  assert.deepEqual(decorateAnalysis(selected,ledger,custom,selectedResult).savings,[]);
  assert.deepEqual(ledger,before);
 }
});

test('calendar means include empty days, preserve the per-operation mean and round signed sums',()=>{
 const filter={from:'2025-10-01',through:'2025-10-10'},query:Query={name:'query_finances',metric:'expenses',grouping:'none',comparison:'none',filter,options:{statistic:'mean',analysisMode:'calendar_daily_mean'}};
 const widget=parseWidget({id:id(977),name:'Тест',metrics:['expenses'],grouping:'none',filter,period:'fixed',comparison:{kind:'none'},chart:'table'});
 const result=calculateWidget(widget,rows,catalog,{},new Date('2025-11-01T00:00:00Z'),'Europe/Moscow',true);
 const a=decorateAnalysis(query,rows,catalog,result);
 assert.equal(a.value,'1500');assert.equal(a.mean,'15000');assert.equal(a.calendarDays,10);assert.equal(a.sum,'15000');
 const empty=calculateWidget(widget,[],catalog,{},new Date('2025-11-01T00:00:00Z'),'Europe/Moscow',true);
 assert.equal(decorateAnalysis(query,[],catalog,empty).value,'0');
});
test('category declines include comparison-only groups and sort by delta instead of current spend',()=>{
 const filter={from:'2025-10-01',through:'2025-10-31'},comparisonPeriod={from:'2025-09-01',through:'2025-09-30'};
 const query:Query={name:'query_finances',metric:'expenses',grouping:'category',comparison:'custom',filter,options:{analysisMode:'category_declines',topN:5,comparisonPeriod}};
 const widget=parseWidget({id:id(978),name:'Тест',metrics:['expenses'],grouping:'category',filter,period:'fixed',comparison:{kind:'custom',...comparisonPeriod},topN:1,chart:'table'});
 const result=calculateWidget(widget,rows,catalog,{},new Date('2025-11-01T00:00:00Z'),'Europe/Moscow',true);
 const before=result.totals.expenses,analysis=decorateAnalysis(query,rows,catalog,result);
 assert.equal(result.totals.expenses,before);
 assert.ok(result.points.every(p=>BigInt(p.values.expenses??'0')<BigInt(p.previous.expenses??'0')));
 assert.equal(result.groupCount,result.tablePoints?.length);
 assert.equal(result.points[0]?.label,analysis.comparison?.largestDecrease?.label);
});

test('daily average compiler limits a current month to elapsed dates and does not expose a wire-only mode',()=>{
 const e=env('Посчитай средние расходы за календарный день за ноябрь 2026');
 const intent=localReportIntent(e,emptyState(scope));assert.ok(intent);
 const p=prepareTask(emptyState(scope),e,intent);assert.equal(p.status,'ready');if(p.status!=='ready'||p.task.kind!=='read')throw Error('read');
 assert.equal(p.task.node.query.filter.through,'2026-11-25');
 assert.equal(p.task.node.query.options?.analysisMode,'calendar_daily_mean');
 const forged={...intent,parameters:{...intent.parameters,options:{statistic:'mean',analysisMode:'category_declines'}}};
 assert.throws(()=>prepareTask(emptyState(scope),e,forged));
 const rich=env('Покажи средние расходы за календарный день по категориям за октябрь 2026 со счёта «Учебный счёт»');
 const proposed={version:intentVersion,action:'read',binding:{mode:'new'},parameters:{metric:'expenses',grouping:'category',comparison:'none',conditions:[{field:'period',op:'set',expression:'за октябрь 2026'},{field:'accounts',op:'set',expression:'Учебный счёт'}],options:{statistic:'mean'}},presentation:{format:'auto',detail:'normal'}};
 const a=prepareTask(emptyState(scope),rich,proposed);
 assert.equal(a.status,'ready');if(a.status!=='ready'||a.task.kind!=='read')throw Error('read');
 assert.equal(a.task.node.query.options?.analysisMode,'calendar_daily_mean');
 assert.deepEqual(a.task.node.query.filter.accountIds,[account]);
 assert.throws(()=>prepareTask(emptyState(scope),rich,{...proposed,parameters:{...proposed.parameters,options:{statistic:'sum'}}}),/TASK_ANALYSIS_SCOPE_CONFLICT/);
});
test('daily comparisons use each calendar denominator, including grouped amounts and zero bases',()=>{
 const filter={from:'2025-10-01',through:'2025-10-31'},comparisonPeriod={from:'2025-09-01',through:'2025-09-30'};
 const query:Query={name:'query_finances',metric:'expenses',grouping:'category',comparison:'custom',filter,options:{statistic:'mean',analysisMode:'calendar_daily_mean',comparisonPeriod}};
 const widget=parseWidget({id:id(979),name:'Тест',metrics:['expenses'],grouping:'category',filter,period:'fixed',comparison:{kind:'custom',...comparisonPeriod},chart:'table'});
 const result=calculateWidget(widget,rows,catalog,{},new Date('2025-11-01T00:00:00Z'),'Europe/Moscow',true);
 const a=decorateAnalysis(query,rows,catalog,result);
 assert.equal(a.value,'542');assert.equal(a.previousValue,'400');assert.equal(a.calendarDays,31);assert.equal(a.previousCalendarDays,30);
 assert.equal(a.comparison?.difference,'142');assert.equal(a.comparison?.percentageChange,'35.50');
 assert.equal(result.points.find(p=>p.label==='Продукты')?.values.expenses,'484');
 assert.equal(result.points.find(p=>p.label==='Продукты')?.previous.expenses,'333');
});
test('decline ranking searches beyond the amount preview and keeps disappeared categories',()=>{
 const custom=structuredClone(catalog),ledger:typeof rows=[];
 for(let i=0;i<13;i++){
  const category=id(1200+i),name='Категория '+String(i).padStart(2,'0');custom.categories.push({id:category,name,parentId:null,role:'expense',hidden:false});
  for(const previous of [true,false]){
   if(!previous&&i===12)continue;
   const op=structuredClone(rows[0]!),amount=String(-(previous?(i+1)*10000:10000));
   op.id=id(1300+i*2+Number(previous));op.date={precision:'day',date:previous?'2025-09-10':'2025-10-10'};op.amountMinor=amount;
   op.classification.category={...op.classification.category,value:category};
   op.parts=[{...op.parts[0]!,id:id(1500+i*2+Number(previous)),categoryId:category,amountMinor:amount}];ledger.push(op);
  }
 }
 const filter={from:'2025-10-01',through:'2025-10-31'},comparisonPeriod={from:'2025-09-01',through:'2025-09-30'};
 const query:Query={name:'query_finances',metric:'expenses',grouping:'category',comparison:'custom',filter,options:{analysisMode:'category_declines',topN:5,comparisonPeriod}};
 const widget=parseWidget({id:id(980),name:'Тест',metrics:['expenses'],grouping:'category',filter,period:'fixed',comparison:{kind:'custom',...comparisonPeriod},topN:5,chart:'table'});
 const result=calculateWidget(widget,ledger,custom,{},new Date('2025-11-01T00:00:00Z'),'Europe/Moscow',true);
 assert.ok(!result.points.some(p=>p.label==='Категория 12'));
 const a=decorateAnalysis(query,ledger,custom,result);
 assert.equal(a.value,'120000');assert.equal(a.comparison?.previousValue,'910000');assert.equal(a.comparison?.largestDecrease?.difference,'-130000');
 assert.deepEqual(result.points.map(p=>p.label),['Категория 12','Категория 11','Категория 10','Категория 09','Категория 08']);
 assert.equal(result.groupCount,12);assert.equal(result.tablePoints?.length,12);
});

test('weekday daily denominators count calendar days of the requested partition, not transactions or all days',()=>{
 const run=(from:string,through:string,weekdays:number[])=>{
  const filter={from,through,weekdays};
  const query:Query={name:'query_finances',metric:'expenses',grouping:'none',comparison:'none',filter,options:{statistic:'mean',analysisMode:'calendar_daily_mean'}};
  const widget=parseWidget({id:id(984),name:'Тест',metrics:['expenses'],grouping:'none',filter,period:'fixed',comparison:{kind:'none'},chart:'table'});
  return decorateAnalysis(query,[],catalog,calculateWidget(widget,[],catalog,{},new Date('2026-12-01T00:00:00Z'),'Europe/Moscow',true));
 };
 const weekdays=[1,2,3,4,5],weekend=[0,6];
 assert.equal(run('2026-10-01','2026-10-31',weekdays).calendarDays,22);
 assert.equal(run('2026-10-01','2026-10-31',weekend).calendarDays,9);
 assert.equal(run('2026-10-02','2026-10-05',weekdays).calendarDays,2);
 const empty=run('2026-10-11','2026-10-11',weekdays);
 assert.equal(empty.calendarDays,0);assert.equal(empty.value,null);
 assert.equal(run('2026-10-11','2026-10-11',weekend).value,'0');
});
test('N18 and N65 local grammar preserves all metrics, weekday order and rejects extra conditions',()=>{
 const state=emptyState(scope);
 for(const [q,metrics] of [
  ['Покажи валовые расходы, все уменьшения расходов и чистые расходы за ноябрь 2026',['gross_expenses','expense_reductions','expenses']],
  ['Посчитай расходы до возвратов, возвраты и компенсации и чистые расходы за октябрь 2026',['gross_expenses','refunds','reimbursements','expenses']]
 ] as const){
  const intent=localReportIntent(env(q),state);
  assert.equal(intent?.action,'report',q);
  if(intent?.action!=='report')throw Error('report');
  assert.deepEqual(intent.parameters.steps.map(s=>s.intent.action==='read'?s.intent.parameters.metric:null),metrics);
 }
 const q='Сравни расходы в выходные и будни в среднем за день за октябрь 2026';
 const intent=localReportIntent(env(q),state);
 assert.equal(intent?.action,'report');
 if(intent?.action!=='report')throw Error('report');
 assert.deepEqual(intent.parameters.steps.map(s=>s.intent.action==='read'?s.intent.parameters.options.weekdays:null),[[0,6],[1,2,3,4,5]]);
 assert.equal(prepareTask(state,env(q),intent).status,'ready');
 for(const suffix of [' и измени категорию',' кроме такси',' по чужому счёту'])assert.equal(localReportIntent(env(q+suffix),state),null,q+suffix);
});

test('unresolved transfer query retains an exact transfer predicate and directional signed bounds',()=>{
 const state=emptyState(scope),q='Сколько из переводов я еще не разобрал за декабрь 2026';
 const e={...env(q),date:'2026-12-09'},intent=localReportIntent(e,state);
 assert.equal(intent?.action,'read');if(intent?.action!=='read')throw Error('read');
 const p=prepareTask(state,e,intent);assert.equal(p.status,'ready');
 if(p.status!=='ready'||p.task.kind!=='read')throw Error('read');
 assert.equal(p.task.node.query.metric,'unresolved');assert.equal(p.task.node.query.filter.transfer,true);
 assert.equal(p.task.node.query.grouping,'operation');
 const direction='Покажи неразобранные переводы: всего, поступления и списания за ноябрь 2026';
 const d=localReportIntent(env(direction),state);assert.equal(d?.action,'report');
 if(d?.action!=='report')throw Error('report');
 assert.equal(d.parameters.steps.length,3);assert.equal(prepareTask(state,env(direction),d).status,'ready');
 for(const bad of ['Покажи неразобранные переводы за октябрь 2026 и исправь их','Покажи неразобранные переводы: всего, поступления и поступления за ноябрь 2026'])assert.equal(localReportIntent(env(bad),state),null,bad);
});
test('expense reconciliation distinguishes confirmed reimbursements from refunds and preserves exact terminal contributions',()=>{
 const ledger=structuredClone(rows.slice(2)),make=(n:number,amount:string,reimbursement:boolean)=>{
  const o=structuredClone(rows[2]!);o.id=id(n);o.amountMinor=amount;
  o.classification.kind.value=reimbursement?'transfer_in':'refund';
  const p=o.parts[0]!;p.id=id(n+100);p.amountMinor=amount;
  if(reimbursement){p.basis=[id(n+200)];p.allocationId=id(n+200);o.allocationKinds={[id(n+200)]:'expense_reimbursement'};}
  return o;
 };
 ledger.push(make(985,'4000',false),make(986,'1500',true));
 const read=(metric:Query['metric'])=>{
  const filter={from:'2025-10-01',through:'2025-10-31'},query:Query={name:'query_finances',metric,grouping:'none',comparison:'none',filter,options:{}};
  const widget=parseWidget({id:id(987),name:'Тест',metrics:[metric],grouping:'none',filter,period:'fixed',comparison:{kind:'none'},chart:'table'});
  return decorateAnalysis(query,ledger,catalog,calculateWidget(widget,ledger,catalog,{},new Date('2025-11-01T00:00:00Z'),'Europe/Moscow',true)).value;
 };
 assert.equal(read('gross_expenses'),'16800');assert.equal(read('refunds'),'4000');assert.equal(read('reimbursements'),'1500');
 assert.equal(read('expense_reductions'),'5500');assert.equal(read('expenses'),'11300');
});

test('unresolved transfer sums exclude confirmed neutral parts and count each parent once',()=>{
 const make=(n:number,kind:'transfer_in'|'transfer_out'|'own_transfer'|'purchase',amount:string,parts:{role:'neutral'|'unresolved';amountMinor:string}[])=>{
  const o=structuredClone(rows[2]!);o.id=id(n);o.amountMinor=amount;o.decompositionActive=parts.length>1;
  o.classification.kind.value=kind;
  const template=o.parts[0]!;
  o.parts=parts.map((p,i)=>({...template,id:id(n*10+i),categoryId:null,subcategoryId:null,...p}));
  return o;
 };
 const ledger=[
  make(988,'transfer_out','-10000',[{role:'neutral',amountMinor:'-7000'},{role:'unresolved',amountMinor:'-2000'},{role:'unresolved',amountMinor:'-1000'}]),
  make(989,'transfer_in','4000',[{role:'unresolved',amountMinor:'4000'}]),
  make(990,'own_transfer','-5000',[{role:'neutral',amountMinor:'-5000'}]),
  make(991,'purchase','-9000',[{role:'unresolved',amountMinor:'-9000'}])
 ];
 const run=(amountFilter:Query['filter']={})=>{
  const filter={from:'2025-10-01',through:'2025-10-31',transfer:true,...amountFilter},query:Query={name:'query_finances',metric:'unresolved',grouping:'none',comparison:'none',filter,options:{}};
  const widget=parseWidget({id:id(992),name:'Тест',metrics:['unresolved'],grouping:'none',filter,period:'fixed',comparison:{kind:'none'},chart:'table'});
  return decorateAnalysis(query,ledger,catalog,calculateWidget(widget,ledger,catalog,{},new Date('2025-11-01T00:00:00Z'),'Europe/Moscow',true));
 };
 const total=run(),out=run({amountBasis:'signed_operation',amountThrough:'-1'}),incoming=run({amountBasis:'signed_operation',amountFrom:'1'});
 assert.equal(total.value,'7000');assert.equal(total.count,2);
 assert.equal(out.value,'3000');assert.equal(out.count,1);
 assert.equal(incoming.value,'4000');assert.equal(incoming.count,1);
 assert.equal(BigInt(total.value!),BigInt(out.value!)+BigInt(incoming.value!));
});

test('debit reconciliation builds explicit all/included scopes and rejects an unproved extra clause',()=>{
 const state=emptyState(scope);
 const q='Сверь все списания и учтенные расходы, объясни разницу за октябрь 2026';
 const intent=localReportIntent(env(q),state);
 assert.equal(intent?.action,'report');
 if(intent?.action!=='report')throw Error('report');
 assert.deepEqual(intent.parameters.steps.map(s=>s.intent.action==='read'?s.intent.parameters.metric:null),['turnover','gross_expenses','expenses','own_transfers','unresolved','turnover']);
 assert.equal(prepareTask(state,env(q),intent).status,'ready');
 const own='Посчитай сумму всех списаний с переводами, но без своих переводов за ноябрь 2026';
 const request=localReportIntent(env(own),state);
 assert.equal(request?.action,'report');
 assert.equal(prepareTask(state,env(own),request).status,'ready');
 for(const suffix of [' и поменяй категории',' кроме такси',' по неизвестному счету'])assert.equal(localReportIntent(env(q+suffix),state),null,q+suffix);
});

test('N57 top category share preserves the full denominator and rejects additional unsupported clauses',()=>{
 const q='Какая доля расходов приходится на три крупнейшие категории за октябрь 2026';
 const e=env(q),intent=localReportIntent(e,emptyState(scope));assert.ok(intent);
 const p=prepareTask(emptyState(scope),e,intent);assert.equal(p.status,'ready');
 if(p.status!=='ready'||p.task.kind!=='read')throw Error('read');
 assert.equal(p.task.node.query.options?.analysisMode,'top_category_share');
 assert.equal(p.task.node.query.options?.topN,3);
 assert.equal(localReportIntent(env(q+' и удали операции'),emptyState(scope)),null);
});

test('debit reconciliation accepts inflected exclusion and parenthetical inclusion without dropping either scope',()=>{
 for(const q of ['Рассчитай все списания, включая исключенные операции, исключая свои переводы за декабрь 2026','Сопоставь все списания, включая исключенные операции, с учтенными расходами и объясни разницу за декабрь 2026']){
  const e={...env(q),date:'2026-12-09'},intent=localReportIntent(e,emptyState(scope));assert.equal(intent?.action,'report',q);assert.equal(prepareTask(emptyState(scope),e,intent).status,'ready',q);
 }
});

// Use a separately known ledger total and known category amounts. Taking a
// larger rank than the available groups must never change the denominator.
test('category share evaluates the requested rank against the complete expense denominator',()=>{
 const filter={from:'2025-10-01',through:'2025-10-31',accountIds:[account]};
 for(const [n,top,total,bps,count] of [[1,'15000','16800','8929',1],[2,'16800','16800','10000',2],[50,'16800','16800','10000',2]] as const){
  const query:Query={name:'query_finances',metric:'expenses',grouping:'category',comparison:'none',filter,options:{analysisMode:'top_category_share',statistic:'sum',topN:n}};
  const widget=parseWidget({id:id(995),name:'Тест доли',metrics:['expenses'],grouping:'category',filter,period:'fixed',comparison:{kind:'none'},chart:'table',topN:n});
  const result=calculateWidget(widget,rows,catalog,{},new Date('2025-11-01T00:00:00Z'),'Europe/Moscow',true);
  const analysis=decorateAnalysis(query,rows,catalog,result);
  assert.deepEqual(analysis.categoryShare,{topMinor:top,totalMinor:total,percentageBps:bps,count});
  assert.equal(analysis.value,total);assert.equal(result.points.length,count);assert.equal(result.totals.expenses,total);
 }
});

test('correlated union patches preserve owned pair identity, scope, exclusion and exact period',()=>{
 const q='Покажи расходы по категории «Продукты» по Т-Банку и категории «Такси» по Сберу, кроме категории «Такси» за октябрь 2026';
 const e=env(q),r=resolveScopedSelection({kind:'scoped_selection',questionQuote:q},e);assert.equal(r.mode,'expense_union');if(r.mode!=='expense_union')throw Error('union');
 const context=newScopedUnionContext(r,e),patch=scopedUnionPatch('А ещё добавь продукты в Сбере');assert.ok(patch);
 const updated=applyScopedUnionPatch(context,patch,{...e,question:'А ещё добавь продукты в Сбере'});assert.equal(updated.groups.length,3);assert.deepEqual(updated.excludedIds,r.excludedIds);assert.deepEqual(updated.period,r.period);
 const again=newScopedUnionContext(updated,e);assert.deepEqual(applyScopedUnionPatch(again,patch,{...e,question:'А ещё добавь продукты в Сбере'}).groups,updated.groups);
 assert.throws(()=>applyScopedUnionPatch(context,patch,{...e,question:'А ещё добавь продукты в Сбере',dataRevision:'changed'}),/TASK_SCOPED_UNION_STALE/);
 assert.throws(()=>applyScopedUnionPatch(context,patch,{...e,question:'А ещё добавь продукты в Сбере',global:{...e.global,revision:e.global.revision+1}}),/TASK_SCOPED_UNION_STALE/);
 const clear=applyScopedUnionPatch(again,{kind:'clear_exclusion'},e);assert.deepEqual(clear.excludedIds,[]);assert.deepEqual(clear.groups,updated.groups);
 assert.equal(scopedUnionPatch('А еще добавь продукты в Сбере и удали операции'),null);
 for(const q of ['В ноябре сколько я потратил?','В каких магазинах покупаю реже, но трачу больше?','С 1 ноября покажи доходы'])assert.equal(scopedUnionPatch(q,e.date,r.period),null,q);
 assert.deepEqual(scopedUnionPatch('А теперь за январь 2025',e.date,r.period),{kind:'period',period:'за январь 2025'});
 assert.throws(()=>resolveScopedSelection({kind:'scoped_selection',questionQuote:q+' и удали операции'},env(q+' и удали операции')),/TASK_PERIOD_UNSUPPORTED/);
});

test('operation and posting dates stay independent, including missing posting evidence',()=>{
 const q='Покажи покупки за октябрь 2026, проведенные банком за ноябрь 2026',e=env(q),intent=localReportIntent(e,emptyState(scope));
 assert.ok(intent);assert.equal(intent.action,'read');if(intent.action!=='read')assert.fail();
 const p=prepareTask(emptyState(scope),e,intent);if(p.status!=='ready'||p.task.kind!=='read')assert.fail();
 const f=p.task.node.query.filter;assert.equal(f.from,'2026-10-01');assert.equal(f.through,'2026-10-31');assert.equal(f.postedFrom,'2026-11-01');assert.equal(f.postedThrough,'2026-11-30');assert.equal(f.kind,'purchase');
 const timed=[{...rows[0]!,date:{precision:'day' as const,date:'2026-10-31'},postedDate:{precision:'day' as const,date:'2026-11-01'}},{...rows[1]!,date:{precision:'day' as const,date:'2026-10-31'}},{...rows[2]!,date:{precision:'day' as const,date:'2026-11-01'},postedDate:{precision:'day' as const,date:'2026-10-31'}}];
 assert.deepEqual(createOperationSelector(timed,catalog)(f).map(r=>r.id),[rows[0]!.id]);
 const wrong=structuredClone(intent);const first=wrong.parameters.conditions.find(c=>c.field==='period')!,second=wrong.parameters.conditions.find(c=>c.field==='postedPeriod')!;
 if(first.op!=='set'||second.op!=='set')assert.fail();[first.expression,second.expression]=[second.expression,first.expression];
 assert.throws(()=>prepareTask(emptyState(scope),e,wrong),/TASK_(?:TEMPORAL|PERIOD)/);
});
test('strict evening and weekday constraints preserve both ends and reject model widening',()=>{
 const q='Покажи платежи после 22 часов, но до полуночи, по пятницам за октябрь 2026',e=env(q),intent=localReportIntent(e,emptyState(scope));
 assert.ok(intent);if(intent.action!=='read')assert.fail();const p=prepareTask(emptyState(scope),e,intent);if(p.status!=='ready'||p.task.kind!=='read')assert.fail();
 const f=p.task.node.query.filter;assert.equal(f.timeFrom,'22:01');assert.equal(f.timeThrough,'23:59');assert.deepEqual(f.weekdays,[5]);
 const dated=(n:number,date:string,time?:string)=>({...rows[0]!,id:id(n),date:{precision:'day' as const,date,...(time?{time}:{})}});
 const timed=[dated(971,'2026-10-02','22:00'),dated(972,'2026-10-02','22:01'),dated(973,'2026-10-02','23:59'),dated(974,'2026-10-03','22:30'),dated(975,'2026-10-02')];
 assert.deepEqual(createOperationSelector(timed,catalog)(f).map(r=>r.id).sort(),[id(972),id(973)]);
 const wrong=structuredClone(intent);delete wrong.parameters.options.clock;assert.throws(()=>prepareTask(emptyState(scope),e,wrong),/TASK_TEMPORAL_SCOPE_CONFLICT/);
 assert.equal(exactTemporalRead(q+' и удали операции',e.date),null);
 assert.equal(exactTemporalRead(q.replace('полуночи','21:00'),e.date),null);
});
test('event comparison keeps two weeks explicit and requests the actual event date',()=>{
 const initial=eventExpenseDialogue('Сравни расходы за две недели до переезда и после него','2026-12-03');assert.equal(initial?.kind,'waiting');if(initial?.kind!=='waiting')assert.fail();assert.equal(initial.fields.days,14);
 const next=eventExpenseDialogue('2026-11-04','2026-12-03',initial.fields);if(next?.kind!=='ready'||!('before' in next.request))assert.fail();assert.deepEqual(next.request.before,{from:'2026-10-21',through:'2026-11-03'});assert.deepEqual(next.request.after,{from:'2026-11-04',through:'2026-11-17'});
});
