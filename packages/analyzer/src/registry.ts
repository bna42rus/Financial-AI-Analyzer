import {resolveLexeme} from './next/lexicon.ts';
import {calendarDay} from '../../finance-core/src/budgets.ts';
import {lastObservedMonthYear} from './civil-day-window.ts';
import {metrics as coreMetrics} from '../../finance-core/src/metrics.ts';
import {groupings as coreGroupings} from '../../finance-core/src/overview.ts';
import {parseAnalysisOptions} from './analysis.ts';
import type {AnalysisOptions} from './analysis.ts';
import {object,choice} from '../../finance-core/src/model.ts';
import {parseOperationsFilter} from '../../finance-core/src/operations.ts';
import type {OperationsFilter} from '../../finance-core/src/operations.ts';
import {parseActionTool} from './actions.ts';
import type {ActionTool} from './actions.ts';
import {safeText} from '../../privacy/src/text.ts';
import {resolveScope} from './context.ts';

export const registryVersion='analyzer/5';
export const queryMetrics=coreMetrics.filter((m):m is Exclude<typeof coreMetrics[number],'budget'>=>m!=='budget');
export const queryGroupings=coreGroupings;
export const queryComparisons=['none','previous_same','previous_month','previous_year','custom'] as const;
export const registry=[
 {name:'query_finances',version:2,principal:'owner',access:'active_entitlement',scope:'filtered_current_finances',confirmation:'none'},
 {name:'set_inclusion',version:1,principal:'owner',access:'active_entitlement',scope:'fixed_answer_operations',confirmation:'preview_then_explicit_commit'},
 {name:'edit_operations',version:1,principal:'owner',access:'active_entitlement',scope:'fixed_answer_operations',confirmation:'backend_policy'},
 {name:'finance_action',version:1,principal:'owner',access:'active_entitlement',scope:'closed_backend_intents',confirmation:'backend_policy'},
] as const;
export type Query={name:'query_finances';metric:typeof queryMetrics[number];grouping:typeof queryGroupings[number];comparison:typeof queryComparisons[number];filter:OperationsFilter;options?:AnalysisOptions};
export type Tool=Query|ActionTool;

/** Executable read capability. Budget evaluation has its own adapter and
 * cannot be selected as a ledger metric. No provider-supplied scope. */
export const readCapability=Object.freeze({
 ...registry[0],
 effect:'read' as const,
 requires:'authorized_reconciled_ledger' as const,
 metrics:queryMetrics,
 groupings:queryGroupings,
 comparisons:queryComparisons,
 factUnit(metric:Query['metric']):'minor_rub'|'operation_count'{
  return metric==='attention'||metric==='operation_count'?'operation_count':'minor_rub';
 },
 parse:parseReadQuery,
});
function parseReadQuery(value:unknown):Query {
 const r=object(value,['name','metric','grouping','comparison','filter','options']);if(r.name!=='query_finances')throw new TypeError('UNKNOWN_ANALYZER_TOOL');
 const filter=parseOperationsFilter(r.filter??{});if(filter.metric)throw new TypeError('METRIC_FILTER_CONFLICT');
 const grouping=choice(r.grouping??'none',queryGroupings),options=r.options===undefined?undefined:parseAnalysisOptions(r.options);
 if(options?.groupFilter&&['none','operation'].includes(grouping))throw new TypeError('ANALYSIS_GROUP_SCOPE_CONFLICT');
 return {name:r.name,metric:choice(r.metric,queryMetrics),grouping,comparison:choice(r.comparison??'none',queryComparisons),filter,...(options?{options}:{})};
}
export function parseTool(value:unknown):Tool {
 if(value&&typeof value==='object'&&!Array.isArray(value)&&(value as {name?:unknown}).name!=='query_finances')return parseActionTool(value);
 return readCapability.parse(value);
}
export type Relevance='financial'|'adjacent'|'ambiguous'|'unrelated';
export type Interpretation={relevance:Relevance;query?:Query;periodFromQuestion:boolean;followUp:boolean};
const months=['январ','феврал','март','апрел','ма[йя]','июн','июл','август','сентябр','октябр','ноябр','декабр'];
/** Finite deterministic commands are explicitly separate from an AI classifier. */
export function interpret(text:string,global:OperationsFilter,context?:Query,now=new Date(),previousGlobal?:OperationsFilter,timezone='Etc/UTC'):Interpretation {
 const q=safeText(text,2000).toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/[?!.,]+$/g,'').trim();
 const financial=/(расход|доход|потрат|деньг|операци|категори|кредит|вклад|счет|банк|финанс|ставк|курс|налог|тариф|бюджет)/u.test(q);
 const followUp=/^а (по категориям|за .+)$/u.test(q);
 let metric:Query['metric']='expenses',grouping:Query['grouping']='none',comparison:Query['comparison']='none';
 let stem=q;
 const date=/ за (\d{4}-\d{2}-\d{2}) (?:по|—|до) (\d{4}-\d{2}-\d{2})$/u.exec(q);
 const month=new RegExp(' за ('+months.map(m=>m+'[а-я]*').join('|')+')(?: (20\\d{2}))?$','u').exec(q);
 const periodSuffix=date?.[0]??month?.[0];if(periodSuffix)stem=q.slice(0,-periodSuffix.length);
 if(followUp&&q.startsWith('а за ')&&!periodSuffix)return {relevance:'ambiguous',periodFromQuestion:false,followUp:false};
 if(followUp&&context){metric=context.metric;grouping=stem==='а по категориям'?'category':context.grouping;comparison=context.comparison;}
 else if(/^(сколько я потратил(?: за выбранный период)?|мои расходы|покажи расходы)$/u.test(stem)){}
 else if(/^(на что ушли деньги|расходы по категориям|покажи расходы по категориям)$/u.test(stem))grouping='category';
 else if(/^(мои доходы|покажи доходы|сколько я заработал)$/u.test(stem))metric='income';
 else if(/^(какие операции требуют внимания|операции требуют внимания|покажи операции для проверки)$/u.test(stem)){metric='attention';grouping='operation';}
 else if(/^(покажи крупные расходы|крупнейшие расходы)$/u.test(stem))grouping='operation';
 else if(/^сравни расходы с предыдущим периодом$/u.test(stem))comparison='previous_same';
 else return {relevance:followUp||q.length<8?'ambiguous':financial?'financial':'unrelated',periodFromQuestion:false,followUp:false};
 let filter:OperationsFilter=resolveScope(global,followUp&&context?context.filter:undefined,previousGlobal).filter;
 if(date)filter={...filter,from:date[1],through:date[2]};
 if(month){
  const term=resolveLexeme('calendar_month',month[1]!,false);if(term.status!=='known')return {relevance:'ambiguous',periodFromQuestion:false,followUp};
  const n=months.findIndex(m=>new RegExp('^'+m).test(term.canonical));
  const bound=followUp&&context?filter:global;
  if(!month[2]&&(bound.from||bound.through)&&(!bound.from||!bound.through||bound.from.slice(0,4)!==bound.through.slice(0,4)))return {relevance:'ambiguous',periodFromQuestion:false,followUp};
  const year=month[2]?Number(month[2]):bound.from&&bound.through?Number(bound.from.slice(0,4)):lastObservedMonthYear(calendarDay(now,timezone),n+1);filter={...filter,from:`${year}-${String(n+1).padStart(2,'0')}-01`,through:new Date(Date.UTC(year,n+1,0)).toISOString().slice(0,10)};}
 filter=parseOperationsFilter(filter);
 if(comparison!=='none'&&(!filter.from||!filter.through))return {relevance:'ambiguous',periodFromQuestion:false,followUp:false};
 return {relevance:'financial',query:{name:'query_finances',metric,grouping,comparison,filter},periodFromQuestion:!!periodSuffix,followUp};
}
/** No provider SQL, transcripts, credentials or transaction dump in this contract. */
export interface AnalyzerAdapter {readonly id:string;readonly model:string;readonly version:string;plan(input:{text:string;context?:Query;query:Query;registryVersion:string}):Promise<{tool:unknown;inputTokens:number;outputTokens:number}>}
export function tokenUsage(value:unknown){if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>1000000)throw new TypeError('INVALID_PROVIDER_USAGE');return value;}

