/** Explicit replay of a saved read, not a reconstruction from a model summary. */
import {foldSource} from './source-literals.ts';
import {canonicalFilter,canonicalQuery,canonicalGlobal} from './financial-equality.ts';
import {factDisplay} from '../report.ts';
import {intentVersion} from './intent.ts';
import type {Intent,SimpleIntent} from './intent.ts';
import type {ReadTask,State,Environment} from './tasks.ts';
import type {Query} from '../registry.ts';
import type {WidgetResult} from '../../../finance-core/src/overview.ts';
export type ReadRefreshRequest={kind:'refresh'|'difference'|'cause'|'open_unresolved';metric?:Query['metric']};
type ReadIntent=Extract<SimpleIntent,{action:'read'}>;
export function readRefreshRequest(question:string):ReadRefreshRequest|null{
 const q=foldSource(question).replace(/[,;.]?\s*(?:без (?:обращения к )?ии|не используй ии)[.!?]*$/u,'').replace(/[.!?]+$/u,'').trim();
 if(/^(?:открой(?: мне)? только (?:непонятные|неопределенные) операции из (?:этого|предыдущего) отчета|покажи только (?:эти |те )?неопределенные операции из (?:этого|предыдущего) ответа|открой операции с неопределенным смыслом из этого расчета)$/u.test(q))return {kind:'open_unresolved',metric:'unresolved'};
 const refresh=/^(?:а )?(?:пересчитай|обнови|повтори) (?:предыдущий|последний|сохраненный) (?:ответ|отчет|анализ)(?: (?:после (?:разбора|импорта|исправления|исправлений|распределения категорий|изменения категорий)|по актуальным данным|на актуальных данных|с текущими данными))?$/u.exec(q);
 if(refresh)return {kind:'refresh'};
 if(/^(?:а )?что изменилось в (?:расчете|отчете|результате) после (?:исправления|изменения) категории$/u.test(q))return {kind:'difference'};
 const diff=/^(?:а )?(?:на сколько|насколько|сколько) изменил(?:ся|ись) (?:мой |наш )?(итог|расходы|траты|доходы)(?: (?:после (?:разбора|импорта|исправления|исправлений|распределения категорий|изменения категорий)|с предыдущего расчета))?$/u.exec(q);
 if(diff)return {kind:'difference',...(diff[1]==='итог'?{}:{metric:diff[1]==='доходы'?'income':'expenses'})};
 const cause=/^почему (?:выросли|снизились|изменились) (расходы|траты|доходы) после (?:импорта|исправления|исправлений|разбора|распределения категорий|изменения категорий)$/u.exec(q);
 if(cause)return {kind:'cause',metric:cause[1]==='доходы'?'income':'expenses'};
 return null;
}
export function localReadRefresh(question:string,state:State):ReadIntent|null{
 const request=readRefreshRequest(question);
 if(!request)return null;
 const active=state.history.find(t=>t.handle===state.active);
 // A generic repeat in another task family belongs to its own adapter.
 if(request.kind==='refresh'&&active&&active.kind!=='read'&&!/(?:распределения категорий|изменения категорий|импорта|исправлен|разбора)/u.test(foldSource(question)))return null;
 return {version:intentVersion,action:'read',binding:{mode:'continue',conditions:'pin'},parameters:{metric:null,grouping:null,comparison:null,conditions:[],options:{}},presentation:{format:request.kind==='open_unresolved'?'operations':'auto',detail:'normal'}};
}
export function exactReadRefreshIntent(intent:Intent):boolean{
 return intent.action==='read'&&intent.binding.mode==='continue'&&intent.binding.conditions==='pin'&&intent.parameters.metric===null&&intent.parameters.grouping===null&&intent.parameters.comparison===null&&!intent.parameters.conditions.length&&!Object.keys(intent.parameters.options).length&&!intent.parameters.groupFilter&&!intent.parameters.rowSelection;
}
/** Only a complete, additive partition of the exact totals is evidence of
 * where the observed difference occurred. Truncated top-N never qualifies. */
export function readRefreshBreakdown(query:Query,previous:WidgetResult,current:WidgetResult){
 if(query.grouping==='none'||query.comparison!=='none'||query.options?.statistic&&query.options.statistic!=='sum'||query.options?.purpose&&query.options.purpose!=='summary'||query.options?.analysisMode||query.options?.groupFilter)return null;
 const collect=(r:WidgetResult)=>{
  if(r.groupCount!==r.points.length||r.points.length>200||r.totals[query.metric]===undefined)return null;
  const rows=new Map<string,{label:string;value:bigint}>();
  for(const p of r.points){
   const key=query.grouping==='operation'?p.operationId:p.key,v=p.values[query.metric];
   if(!key||rows.has(key)||typeof v!=='string'||! /^-?(?:0|[1-9]\d*)$/u.test(v))return null;
   rows.set(key,{label:p.label,value:BigInt(v)});
  }
  if([...rows.values()].reduce((s,p)=>s+p.value,0n)!==BigInt(r.totals[query.metric]!))return null;
  return rows;
 };
 const before=collect(previous),after=collect(current);if(!before||!after)return null;
 const changes=[...new Set([...before.keys(),...after.keys()])].flatMap(key=>{
  const a=before.get(key),b=after.get(key),delta=(b?.value??0n)-(a?.value??0n);
  return delta===0n?[]:[{key,label:b?.label??a!.label,delta}];
 });
 changes.sort((a,b)=>{const abs=(v:bigint)=>v<0n?-v:v;return abs(a.delta)>abs(b.delta)?-1:abs(a.delta)<abs(b.delta)?1:a.key.localeCompare(b.key);});
 return changes;
}
export function readRefreshSummary(previous:ReadTask,query:Query,current:WidgetResult):string{
 if(canonicalQuery(previous.node.query)!==canonicalQuery(query))throw new TypeError('TASK_READ_REFRESH_SCOPE_CHANGED');
 const prefix='Повторный расчёт по сохранённым условиям на актуальных данных. ';
 const scopeSame=canonicalFilter(previous.result.filter)===canonicalFilter(current.filter)&&
  (previous.result.comparisonFilter===null&&current.comparisonFilter===null||
   previous.result.comparisonFilter!==null&&current.comparisonFilter!==null&&canonicalFilter(previous.result.comparisonFilter)===canonicalFilter(current.comparisonFilter));
 const metric=query.metric,options=query.options;
 const before=previous.result.totals[metric],after=current.totals[metric];
 if(!scopeSame||options?.statistic&&options.statistic!=='sum'||options?.analysisMode||options?.purpose&&options.purpose!=='summary'||before===undefined||after===undefined)
  return prefix+'Сопоставимая прежняя величина запрошенного показателя не подтверждена; разницу не вычисляю. ';
 const unit=metric==='operation_count'||metric==='attention'?'count':'money';
 const delta=(BigInt(after)-BigInt(before)).toString();
 const changes=readRefreshBreakdown(query,previous.result,current);
 const breakdown=changes===null?'':changes.length?'Изменившихся групп или отдельных операций: '+changes.length+'. Полная сверка разницы по сохранённой разбивке: '+changes.slice(0,8).map(c=>c.label+' — '+factDisplay(c.delta.toString(),unit)).join('; ')+(changes.length>8?'; остальные — '+factDisplay(changes.slice(8).reduce((n,c)=>n+c.delta,0n).toString(),unit):'')+'. ':'Разбивка не изменилась. ';
 return prefix+'Было: '+factDisplay(before,unit)+'. Сейчас: '+factDisplay(after,unit)+'. Изменение: '+factDisplay(delta,unit)+'. Операций по расчёту: '+previous.result.operationCount+' → '+current.operationCount+'. '+breakdown;
}

/** Exact prior unresolved selection, never an old result after data or UI
 * revision changed. The normal owner-scoped operations endpoint remains
 * responsible for access at the moment the user opens the list. */
export function canOpenUnresolvedRead(task:ReadTask,env:Pick<Environment,'dataRevision'|'global'>):boolean{
 return task.dataRevision===env.dataRevision&&task.node.query.metric==='unresolved'&&task.node.query.comparison==='none'&&!task.node.query.options?.groupFilter&&
  canonicalGlobal(task.node.global)===canonicalGlobal(env.global);
}
