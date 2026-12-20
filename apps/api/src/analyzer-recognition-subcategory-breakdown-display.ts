import {isDeepStrictEqual as same} from 'node:util';
import type {WidgetResult} from '../../../packages/finance-core/src/overview.ts';
import type {OperationsCatalog} from '../../../packages/finance-core/src/operations.ts';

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

/** Verify the common widget's observed partition, never replace terminal
 * accounting with a separate sum or trust a chart's truncated preview. */
export function observedExpenseSubcategoryGroups(result:WidgetResult,total:string,categoryId:string,
 categories:OperationsCatalog['categories']):readonly ExpenseSubcategoryGroup[]|null{
 if(result.groupCount!==result.points.length||result.points.length>expenseSubcategoryBreakdownCap||
    !same(result.totals,{expenses:total})||result.comparisonFilter!==null)return null;
 const children=new Map(categories.filter(c=>c.parentId===categoryId&&c.role==='expense'&&!c.hidden).map(c=>[c.id,c.name]));
 const keys=new Set<string>(),rows:ExpenseSubcategoryGroup[]=[];
 for(const point of result.points){
  const none=point.key===missing,name=none?missingLabel:children.get(point.key),v=point.values?.expenses;
  if(!name||!labelOK(name)||point.label!==name||keys.has(point.key)||!none&&!key.test(point.key)||
    typeof v!=='string'||!minor.test(v)||!same(point.values,{expenses:v})||point.previousFilter!==null||
    point.operationId!==undefined||point.budget!==undefined||
    !same(point.filter,{...result.filter,metric:'expenses',...(none?{noSubcategory:true}:{subcategoryIds:[point.key]})}))return null;
  keys.add(point.key);
  if(v!=='0')rows.push({label:name,amountMinor:v});
 }
 return verifiedExpenseSubcategoryGroupValues(rows,total);
}
