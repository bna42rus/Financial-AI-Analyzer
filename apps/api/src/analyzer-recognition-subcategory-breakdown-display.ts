import {isDeepStrictEqual as same} from 'node:util';
import type {WidgetResult} from '../../../packages/finance-core/src/overview.ts';
import {metricAmount,metricMatches} from '../../../packages/finance-core/src/metrics.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import type {OperationRow,OperationsCatalog} from '../../../packages/finance-core/src/operations.ts';
import type {ExpenseCategoryTerminal} from '../../../packages/analyzer/src/analysis.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';

export const expenseSubcategoryBreakdownCap=50;
const key=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const minor=/^(?:0|-?[1-9][0-9]{0,62})$(?![\s\S])/u;
const labelOK=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=120&&v===v.trim()&&!key.test(v)&&!/[\p{Cc}\p{Cf}]/u.test(v);
const caption=(v:string)=>v.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const missing='no_subcategory',missingLabel='Без подкатегории';
export type ExpenseSubcategoryGroup=Readonly<{label:string;amountMinor:string}>;

/** A public projection will never carry an action, raw row, merchant, UUID
 * or filter. Distinct signed groups conserve the exact displayed sum. */
export function verifiedExpenseSubcategoryGroupValues(value:unknown,total:string):readonly ExpenseSubcategoryGroup[]|null{
 if(!Array.isArray(value)||!value.length||value.length>expenseSubcategoryBreakdownCap||!minor.test(total)||total==='0')return null;
 const labels=new Set<string>(),out:ExpenseSubcategoryGroup[]=[];
 let last:bigint|undefined,sum=0n;
 for(const row of value){
  if(!row||typeof row!=='object'||!labelOK(row.label)||labels.has(caption(row.label))||
    typeof row.amountMinor!=='string'||!minor.test(row.amountMinor)||row.amountMinor==='0'||
    !same(row,{label:row.label,amountMinor:row.amountMinor}))return null;
  const n=BigInt(row.amountMinor);
  if(last!==undefined&&n>last)return null;
  labels.add(caption(row.label));last=n;sum+=n;out.push({label:row.label,amountMinor:row.amountMinor});
 }
 return sum===BigInt(total)?out:null;
}

type LedgerRow=Pick<OperationRow,'id'|'date'|'parts'|'classification'|'reviewReasons'|'componentTypes'|'allocationKinds'>;
const terminalKey=(t:Pick<ExpenseCategoryTerminal,'componentId'|'allocationId'>)=>JSON.stringify([t.componentId,t.allocationId]);

/** Independently reconcile each child's signed minor subtotal against the
 * selected terminals of the unchanged parent predicate. A matching grand
 * total alone cannot witness that a refund or split belongs to this child.
 * Consume each terminal once from the same authorized snapshot: no new read,
 * guessing by label, or expanding the canonical contributor selection. */
export function expenseSubcategoryTerminalSums(
 operations:readonly LedgerRow[],operationIds:readonly string[],terminals:readonly ExpenseCategoryTerminal[],
 scope:Readonly<{categoryId:string;from:string;through:string}>,budget:RecognitionWorkBudget,
):ReadonlyMap<string,bigint>|null{
 if(!operationIds.length||operationIds.length>1000||!terminals.length||terminals.length>4000)return null;
 budget.tick(operationIds.length);
 const byOperation=new Map(operationIds.map(id=>[id,new Set<string>()]));
 if(byOperation.size!==operationIds.length)return null;
 for(const t of terminals){
  budget.tick();
  const ids=byOperation.get(t.operationId),key=terminalKey(t);
  if(!ids||ids.has(key))return null;
  ids.add(key);
 }
 const money=new Map<string,bigint>();let seenOperations=0;
 for(const o of operations){
  budget.tick();
  const expected=byOperation.get(o.id);
  const day=operationDay(o.date);
  if(day<scope.from||day>scope.through){if(expected)return null;continue;}
  if(expected&&!expected.size)return null;
  for(const p of o.parts){
   budget.tick();
   if(!p.included||p.categoryId!==scope.categoryId||!metricMatches('expenses',p,o))continue;
   if(!expected?.delete(terminalKey(p)))return null;
   const bucket=p.subcategoryId??missing;
   money.set(bucket,(money.get(bucket)??0n)+metricAmount('expenses',p,o));
   if(money.size>expenseSubcategoryBreakdownCap)return null;
  }
  if(expected?.size)return null;
  if(expected)seenOperations++;
 }
 return seenOperations===byOperation.size?money:null;
}

/** Verify the common widget's observed partition, never replace terminal
 * accounting with a separate sum or trust a chart's truncated preview. */
export function observedExpenseSubcategoryGroups(result:WidgetResult,total:string,categoryId:string,
 categories:OperationsCatalog['categories'],terminals:ReadonlyMap<string,bigint>):readonly ExpenseSubcategoryGroup[]|null{
 if(result.groupCount!==result.points.length||result.points.length>expenseSubcategoryBreakdownCap||
    !same(result.totals,{expenses:total})||result.comparisonFilter!==null)return null;
 const children=new Map(categories.filter(c=>c.parentId===categoryId&&c.role==='expense'&&!c.hidden).map(c=>[c.id,c.name]));
 const keys=new Set<string>(),rows:ExpenseSubcategoryGroup[]=[];
 const unseen=new Set([...terminals].filter(([,n])=>n!==0n).map(([id])=>id));
 for(const point of result.points){
  const none=point.key===missing,name=none?missingLabel:children.get(point.key),v=point.values?.expenses;
  if(!name||!labelOK(name)||point.label!==name||keys.has(point.key)||!none&&!key.test(point.key)||
    typeof v!=='string'||!minor.test(v)||BigInt(v)!==(terminals.get(point.key)??0n)||!same(point.values,{expenses:v})||point.previousFilter!==null||
    point.operationId!==undefined||point.budget!==undefined||
    !same(point.filter,{...result.filter,metric:'expenses',...(none?{noSubcategory:true}:{subcategoryIds:[point.key]})}))return null;
  keys.add(point.key);unseen.delete(point.key);
  if(v!=='0')rows.push({label:name,amountMinor:v});
 }
 return unseen.size?null:verifiedExpenseSubcategoryGroupValues(rows,total);
}
