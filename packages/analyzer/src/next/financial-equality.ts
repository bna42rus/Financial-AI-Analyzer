/** Ordered value equality by default. Only declared set-valued operation
 * filters are normalized as sets, never graph edges, scenario order,
 * amendment order, metric rows, or arbitrary arrays. */
import type {OperationsFilter} from '../../../finance-core/src/operations.ts';
import type {Query} from '../registry.ts';
import type {GlobalSnapshot} from '../task-context.ts';
export function canonicalFinancial(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonicalFinancial).join(',')+']';
 if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonicalFinancial((value as Record<string,unknown>)[k])).join(',')+'}';
 // undefined is not the same semantic value as null.
 return value===undefined?'undefined':JSON.stringify(value)??'undefined';
}
const setFields=['weekdays','kinds','roles','facets','sources','ruleIds','reasons','statuses','excludedCategoryIds','accountIds','categoryIds','subcategoryIds','counterpartyIds','operationIds'] as const;
export function normalizedFinancialFilter(filter:OperationsFilter):OperationsFilter{
 const result=structuredClone(filter);
 for(const field of setFields){const values=result[field];if(Array.isArray(values))Object.assign(result,{[field]:[...values].sort((a,b)=>canonicalFinancial(a).localeCompare(canonicalFinancial(b)))});}
 if(result.rowSelection){
  const compare=(a:unknown,b:unknown)=>canonicalFinancial(a).localeCompare(canonicalFinancial(b));
  result.rowSelection=result.rowSelection.map(alternative=>alternative.map(clause=>({...clause,filter:normalizedFinancialFilter(clause.filter)})).sort(compare)).sort(compare);
 }
 return result;
}
export const canonicalFilter=(filter:OperationsFilter)=>canonicalFinancial(normalizedFinancialFilter(filter));
export const canonicalGlobal=(global:GlobalSnapshot)=>canonicalFinancial({...global,filter:normalizedFinancialFilter(global.filter)});
export const canonicalQuery=(query:Query)=>canonicalFinancial({...query,filter:normalizedFinancialFilter(query.filter)});
