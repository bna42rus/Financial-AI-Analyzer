/** Explicit replay of a saved read, not a reconstruction from a model summary. */
import {foldSource} from './source-literals.ts';
import {canonicalFilter,canonicalQuery} from './financial-equality.ts';
import {factDisplay} from '../report.ts';
import {intentVersion} from './intent.ts';
import type {Intent,SimpleIntent} from './intent.ts';
import type {ReadTask,State} from './tasks.ts';
import type {Query} from '../registry.ts';
import type {WidgetResult} from '../../../finance-core/src/overview.ts';
export type ReadRefreshRequest={kind:'refresh'|'difference'|'cause';metric?:Query['metric']};
type ReadIntent=Extract<SimpleIntent,{action:'read'}>;
export function readRefreshRequest(question:string):ReadRefreshRequest|null{
 const q=foldSource(question).replace(/[,;.]?\s*(?:без (?:обращения к )?ии|не используй ии)[.!?]*$/u,'').replace(/[.!?]+$/u,'').trim();
 const refresh=/^(?:а )?(?:пересчитай|обнови|повтори) (?:предыдущий|последний|сохраненный) (?:ответ|отчет|анализ)(?: (?:после (?:разбора|импорта|исправления|исправлений|распределения категорий|изменения категорий)|по актуальным данным|на актуальных данных|с текущими данными))?$/u.exec(q);
 if(refresh)return {kind:'refresh'};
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
 return {version:intentVersion,action:'read',binding:{mode:'continue',conditions:'pin'},parameters:{metric:null,grouping:null,comparison:null,conditions:[],options:{}},presentation:{format:'auto',detail:'normal'}};
}
export function exactReadRefreshIntent(intent:Intent):boolean{
 return intent.action==='read'&&intent.binding.mode==='continue'&&intent.binding.conditions==='pin'&&intent.parameters.metric===null&&intent.parameters.grouping===null&&intent.parameters.comparison===null&&!intent.parameters.conditions.length&&!Object.keys(intent.parameters.options).length;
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
 return prefix+'Было: '+factDisplay(before,unit)+'. Сейчас: '+factDisplay(after,unit)+'. Изменение: '+factDisplay(delta,unit)+'. Операций по расчёту: '+previous.result.operationCount+' → '+current.operationCount+'. ';
}
