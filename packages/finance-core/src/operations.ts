import {recognizeCatalogEvidence} from './catalog-evidence.ts';
import type {OperationDisplayName} from './operation-name.ts';
import {object,choice,uuid,dateFact,operationDay,kinds} from './model.ts';
import type {BankDate,Semantics,Account,Category} from './model.ts';
import {parsePersistedMinor} from './money.ts';
import {aggregate} from './graph.ts';
import type {Projection} from './graph.ts';
import type {ReviewStatus} from './review.ts';
import {reviewStatus} from './review.ts';
import {metrics,metricMatches,metricAmount} from './metrics.ts';
import type {Metric} from './metrics.ts';
import {safeText,sanitizeText} from '../../privacy/src/text.ts';
export const operationColumns=['date','merchant','amount','account','kind','role','category','status','bank','subcategory','counterparty','comment','confidence','source','rule','postedDate','inclusion','import','bankCategory','id'] as const;
export type Column=typeof operationColumns[number];
export const defaultColumns:Column[]=['date','merchant','amount','account','kind','role','category','status'];
export const sortFields=['date','amount','merchant','category','confidence','status'] as const;
export const groupFields=['none','date','category','subcategory','merchant','counterparty','account','kind'] as const;
const roles=['expense','income','neutral','unresolved','mixed'] as const;
const facets=['kind','role','category','subcategory','merchant','counterparty'] as const;
const sources=['user','personal_rule','global_rule','ai','bank','deterministic_system_rule'] as const;
export const operationFilterKinds=[...kinds,'expense_reimbursement'] as const;
export type OperationsFilter={rowSelection?:RowSelection;weekdays?:number[];timeFrom?:string;timeThrough?:string;calendarBasis?:'operation'|'posted';kinds?:(typeof operationFilterKinds[number])[];roles?:typeof roles[number][];facets?:typeof facets[number][];sources?:typeof sources[number][];ruleIds?:string[];reasons?:string[];statuses?:ReviewStatus[];description?:string;excludedCategoryIds?:string[];merchantExact?:boolean;noSubcategory?:boolean;noCounterparty?:boolean;metric?:Metric;from?:string;through?:string;accountIds?:string[];bankId?:string;excludedBank?:string;categoryIds?:string[];subcategoryIds?:string[];kind?:string;role?:string;amountFrom?:string;amountThrough?:string;amountBasis?:'signed_operation'|'absolute_operation';search?:string;merchant?:string;counterpartyIds?:string[];reason?:string;status?:string;facet?:'kind'|'role'|'category'|'subcategory';confidenceFrom?:number;confidenceThrough?:number;source?:string;inclusion?:'any'|'included'|'excluded';includeExcluded?:boolean;refund?:boolean;transfer?:boolean;linked?:boolean;refundRemainder?:true;comment?:string;ruleId?:string;postedFrom?:string;postedThrough?:string;batchId?:string;fileId?:string;possibleDuplicate?:boolean;attention?:boolean;uncategorized?:boolean;operationIds?:string[]};
const rowSelectionFields=['accountIds','bankId','excludedBank','categoryIds','subcategoryIds','excludedCategoryIds','uncategorized','noSubcategory','counterpartyIds','noCounterparty','merchant','merchantExact','amountFrom','amountThrough','amountBasis','kind','role'] as const;
export type RowSelection=Array<Array<{negated:boolean;filter:Pick<OperationsFilter,typeof rowSelectionFields[number]>}>>;
export type OperationsQuery={filter:OperationsFilter;sort:typeof sortFields[number];direction:'asc'|'desc';group:typeof groupFields[number]};
export type OperationsView={filter:OperationsFilter;period:'all'|'fixed'|'current_month'|'previous_month'|'last_30_days';columns:Column[];widths:Partial<Record<Column,number>>;sort:OperationsQuery['sort'];direction:OperationsQuery['direction'];group:OperationsQuery['group'];density:'comfortable'|'compact';pageSize?:number|'all'};
export const standardOperationsViewId='10000000-0000-4000-8000-999999999998';
export const standardOperationsViewName='Стандартный список';
export const defaultOperationsView=():OperationsView=>({filter:{},period:'all',columns:[...defaultColumns],widths:{},sort:'date',direction:'desc',group:'none',density:'comfortable',pageSize:50});
export type OperationRow=Projection&{displayName?:OperationDisplayName;componentTypes?:Record<string,string>;allocationKinds?:Record<string,string>;classification:Semantics;comment:string;description?:string;reviewStatus?:ReturnType<typeof reviewStatus>;postedDate?:BankDate|null;bankCategory?:string;imports?:{batchId:string;fileId:string}[];linked?:boolean;groupKey?:string};
export type OperationsCatalog={accounts:Account[];categories:Category[];counterparties:{id:string;name:string}[]};
function strings(value:unknown,max=100){if(!Array.isArray(value)||value.length>max)throw new TypeError('INVALID_FILTER');const ids=value.map(uuid);if(new Set(ids).size!==ids.length)throw new TypeError('DUPLICATE_FILTER');return ids;}
export function parseOperationsFilter(value:unknown):OperationsFilter{
 const r=object(value,['rowSelection','weekdays','timeFrom','timeThrough','calendarBasis','excludedCategoryIds','merchantExact','noSubcategory','noCounterparty','metric','from','through','accountIds','bankId','excludedBank','categoryIds','subcategoryIds','kind','role','amountFrom','amountThrough','amountBasis','search','merchant','counterpartyIds','reason','status','facet','confidenceFrom','confidenceThrough','source','inclusion','includeExcluded','refund','transfer','linked','refundRemainder','comment','ruleId','postedFrom','postedThrough','batchId','fileId','possibleDuplicate','attention','uncategorized','operationIds','kinds','roles','facets','sources','ruleIds','description','reasons','statuses']),f:OperationsFilter={};
 if('metric'in r)f.metric=choice(r.metric,metrics);
 if('calendarBasis'in r)f.calendarBasis=choice(r.calendarBasis,['operation','posted']);
 for(const key of ['timeFrom','timeThrough'] as const)if(key in r){if(typeof r[key]!=='string'||! /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(r[key]))throw new TypeError('INVALID_CLOCK_FILTER');f[key]=r[key] as string;}
 if('weekdays'in r){if(!Array.isArray(r.weekdays)||r.weekdays.length>7||new Set(r.weekdays).size!==r.weekdays.length||r.weekdays.some(d=>!Number.isInteger(d)||d<0||d>6))throw new TypeError('INVALID_WEEKDAY_FILTER');if(r.weekdays.length)f.weekdays=r.weekdays as number[];}
 for(const k of ['from','through','postedFrom','postedThrough'] as const)if(k in r)f[k]=(dateFact({precision:'day',date:r[k]}) as {date:string}).date;
 if(f.from&&f.through&&f.from>f.through||f.postedFrom&&f.postedThrough&&f.postedFrom>f.postedThrough)throw new TypeError('INVALID_RANGE');
 for(const k of ['accountIds','categoryIds','subcategoryIds','counterpartyIds','operationIds','excludedCategoryIds','ruleIds'] as const)if(k in r)f[k]=strings(r[k],k==='operationIds'?1000:100);
 for(const k of ['bankId','excludedBank','search','merchant','comment','reason','description'] as const)if(k in r)f[k]=safeText(r[k],k==='comment'?1000:160);
 for(const k of ['search','merchant','comment','description'] as const)if(!(k==='merchant'&&r.merchantExact===true)&&searchExpressionError(f[k]))throw new TypeError('INVALID_SEARCH_EXPRESSION');
 const picks=<T extends string>(v:unknown,options:readonly T[])=>{if(!Array.isArray(v)||!v.length||v.length>options.length||new Set(v).size!==v.length)throw new TypeError('INVALID_FILTER');return v.map(x=>choice(x,options));};
 if('reasons'in r){if(!Array.isArray(r.reasons)||!r.reasons.length||r.reasons.length>100)throw new TypeError('INVALID_FILTER');f.reasons=[...new Set(r.reasons.map(x=>safeText(x,160)))];}
 if('statuses'in r)f.statuses=picks(r.statuses,['none','recommended','required','verified']);
 if('kinds'in r)f.kinds=picks(r.kinds,operationFilterKinds);if('roles'in r)f.roles=picks(r.roles,roles);if('facets'in r)f.facets=picks(r.facets,facets);if('sources'in r)f.sources=picks(r.sources,sources);
 for(const k of ['ruleId','batchId','fileId'] as const)if(k in r)f[k]=uuid(r[k]);
 for(const k of ['amountFrom','amountThrough'] as const)if(k in r){parsePersistedMinor(r[k]);f[k]=r[k] as string;}
 if('amountBasis'in r)f.amountBasis=choice(r.amountBasis,['signed_operation','absolute_operation']);
 if(f.amountBasis==='absolute_operation'&&[f.amountFrom,f.amountThrough].some(v=>v!==undefined&&BigInt(v)<0n))throw new TypeError('INVALID_ABSOLUTE_AMOUNT');
 if(f.amountFrom!==undefined&&f.amountThrough!==undefined&&BigInt(f.amountFrom)>BigInt(f.amountThrough))throw new TypeError('INVALID_RANGE');
 if('kind' in r)f.kind=choice(r.kind,kinds);if('role' in r)f.role=choice(r.role,['expense','income','neutral','unresolved','mixed']);
 if('status' in r)f.status=choice(r.status,['none','recommended','required','verified']);if('facet' in r)f.facet=choice(r.facet,['kind','role','category','subcategory']);
 if('source' in r)f.source=choice(r.source,['user','personal_rule','global_rule','ai','bank','deterministic_system_rule']);
 if('inclusion' in r)f.inclusion=choice(r.inclusion,['any','included','excluded']);
 for(const k of ['confidenceFrom','confidenceThrough'] as const)if(k in r){if(typeof r[k]!=='number'||!Number.isInteger(r[k])||r[k]<0||r[k]>100)throw new TypeError('INVALID_CONFIDENCE');f[k]=r[k];}
 if(f.confidenceFrom!==undefined&&f.confidenceThrough!==undefined&&f.confidenceFrom>f.confidenceThrough)throw new TypeError('INVALID_RANGE');
 if('refundRemainder' in r){if(r.refundRemainder!==true)throw new TypeError('INVALID_REFUND_REMAINDER');f.refundRemainder=true;}
 for(const k of ['includeExcluded','refund','transfer','linked','possibleDuplicate','attention','uncategorized','merchantExact','noSubcategory','noCounterparty'] as const)if(k in r){if(typeof r[k]!=='boolean')throw new TypeError('INVALID_BOOLEAN');f[k]=r[k];}
 if('rowSelection' in r)f.rowSelection=parseRowSelection(r.rowSelection);
 return f;
}
function parseRowSelection(value:unknown):RowSelection{
 const bounded=(items:unknown):unknown[]=>{
  if(!Array.isArray(items)||!items.length||items.length>4)throw new TypeError('INVALID_ROW_SELECTION');
  return items;
 };
 return bounded(value).map(alternative=>bounded(alternative).map(raw=>{
  const clause=object(raw,['negated','filter']);
  if(typeof clause.negated!=='boolean')throw new TypeError('INVALID_ROW_SELECTION');
  const filter=parseOperationsFilter(object(clause.filter,[...rowSelectionFields]));
  const effective=Object.keys(filter).some(key=>!['amountBasis','merchantExact'].includes(key));
  if(!effective)throw new TypeError('INVALID_ROW_SELECTION');
  return {negated:clause.negated,filter};
 }));
}
export function parseOperationsQuery(value:unknown):OperationsQuery{const r=object(value,['filter','sort','direction','group']);return {filter:parseOperationsFilter(r.filter??{}),sort:choice(r.sort??'date',sortFields),direction:choice(r.direction??'desc',['asc','desc']),group:choice(r.group??'none',groupFields)};}
export function parseOperationsView(value:unknown):OperationsView{const r=object(value,['filter','period','columns','widths','sort','direction','group','density','pageSize']),q=parseOperationsQuery({filter:r.filter??{},sort:r.sort,direction:r.direction,group:r.group});
 if(!Array.isArray(r.columns)||!r.columns.length||r.columns.length>operationColumns.length)throw new TypeError('INVALID_COLUMNS');const columns=r.columns.map(v=>choice(v,operationColumns));if(new Set(columns).size!==columns.length||!columns.includes('merchant'))throw new TypeError('INVALID_COLUMNS');
 const w=object(r.widths??{},[...operationColumns]),widths:OperationsView['widths']={};for(const k of Object.keys(w) as Column[]){const n=w[k];if(typeof n!=='number'||!Number.isInteger(n)||n<80||n>600)throw new TypeError('INVALID_WIDTH');widths[k]=n;}
 const period=choice(r.period??'all',['all','fixed','current_month','previous_month','last_30_days']);if(period==='fixed'&&(!q.filter.from||!q.filter.through))throw new TypeError('FIXED_PERIOD_REQUIRED');
 if(period!=='fixed'){delete q.filter.from;delete q.filter.through;}
 const pageSize=r.pageSize;if(pageSize!==undefined&&pageSize!=='all'&&(typeof pageSize!=='number'||!Number.isSafeInteger(pageSize)||pageSize<10))throw new TypeError('INVALID_PAGE_SIZE');
 return {...q,period,columns,widths,...(pageSize!==undefined?{pageSize}:{}),density:choice(r.density??'comfortable',['comfortable','compact'])};
}
export function periodFilter(view:OperationsView,now=new Date(),timezone='Europe/Moscow'):OperationsFilter{const f={...view.filter};if(view.period==='fixed'||view.period==='all')return f;const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now),part=(type:string)=>parts.find(p=>p.type===type)!.value,day=part('year')+'-'+part('month')+'-'+part('day'),d=new Date(day+'T00:00:00Z'),format=(v:Date)=>v.toISOString().slice(0,10);
 if(view.period==='last_30_days'){f.through=day;d.setUTCDate(d.getUTCDate()-29);f.from=format(d);}else{if(view.period==='previous_month')d.setUTCMonth(d.getUTCMonth()-1,1);else d.setUTCDate(1);f.from=format(d);f.through=view.period==='current_month'?day:format(new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)));}return f;}
const folded=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('ru').trim();
// AND binds more tightly than OR. Operands are literal, case-insensitive substrings.
export function searchExpressionError(value?:string):string{
 if(!value?.trim())return '';
 if(sanitizeText(value)!==value.trim())return 'Уберите реквизиты из поиска.';
 const terms=value.split(/[&|]/);
 return terms.length>20||terms.some(term=>!term.trim())?'Введите слова с обеих сторон & и | (до 20 условий).':'';
}
function operationSearch(value?:string):(text:string)=>boolean{
 if(!value?.trim())return ()=>true;
 const terms=value.split('|').map(group=>group.split('&').map(folded));
 return text=>{const normalized=folded(text);return terms.some(group=>group.every(term=>term.length>0&&normalized.includes(term)));};
}
/** A confirmed allocation may cover only part of a return. Inspect terminal
 * positive root/component remainders rather than the row-level linked flag.
 * Do not change the generic linked predicate used by other operation searches. */
export function operationPartMatches(p:Projection['parts'][number],o:OperationRow,f:OperationsFilter){return (!f.refundRemainder||o.classification.kind.value==='refund'&&BigInt(p.amountMinor)>0n&&p.allocationId===null)&&(!f.kinds||f.kinds.includes(o.classification.kind.value)||f.kinds.includes('expense_reimbursement')&&metricMatches('reimbursements',p,o))&&(!f.metric||metricMatches(f.metric,p,o)&&(p.included||f.includeExcluded===true||f.metric==='attention'||f.metric==='operation_count'))&&(f.uncategorized===undefined||(p.categoryId===null)===f.uncategorized)&&(!f.categoryIds||(p.categoryId!==null&&f.categoryIds.includes(p.categoryId)||p.subcategoryId!==null&&f.categoryIds.includes(p.subcategoryId)))&&(!f.excludedCategoryIds||((!p.categoryId||!f.excludedCategoryIds.includes(p.categoryId))&&(!p.subcategoryId||!f.excludedCategoryIds.includes(p.subcategoryId))))&&(f.noSubcategory===undefined||(p.subcategoryId===null)===f.noSubcategory)&&(!f.subcategoryIds||p.subcategoryId!==null&&f.subcategoryIds.includes(p.subcategoryId))&&(!f.role||f.role==='mixed'||p.role===f.role)&&(!f.roles||f.roles.includes(p.role)||f.roles.includes('mixed')&&o.analyticsRole==='mixed')&&(!f.inclusion||f.inclusion==='any'||p.included===(f.inclusion==='included'));}
export function temporalInformationKnown(o:OperationRow,f:OperationsFilter){
 const d=f.calendarBasis==='posted'?o.postedDate:o.date;if(!d)return false;if(d.precision==='instant'&&typeof d.sourceOffsetMinutes!=='number')return false;
 return !(f.timeFrom||f.timeThrough)||d.precision==='instant'||!!d.time;
}
function temporalMatches(o:OperationRow,f:OperationsFilter){
 if(!f.weekdays?.length&&!f.timeFrom&&!f.timeThrough)return true;if(!temporalInformationKnown(o,f))return false;const d=(f.calendarBasis==='posted'?o.postedDate:o.date)!;
 if(f.weekdays?.length&&!f.weekdays.includes(new Date(operationDay(d)+'T00:00:00Z').getUTCDay()))return false;
 if(!f.timeFrom&&!f.timeThrough)return true;const time=d.precision==='day'?d.time!.slice(0,5):new Date(Date.parse(d.instant)+d.sourceOffsetMinutes!*60000).toISOString().slice(11,16);
 return f.timeFrom&&f.timeThrough&&f.timeFrom>f.timeThrough?time>=f.timeFrom||time<=f.timeThrough:(!f.timeFrom||time>=f.timeFrom)&&(!f.timeThrough||time<=f.timeThrough);
}
function selectOperationRows(rows:OperationRow[],catalog:OperationsCatalog,q:OperationsQuery,sortRows=true){
 const f=q.filter,accounts=new Map(catalog.accounts.map(a=>[a.id,a])),categories=new Map(catalog.categories.map(c=>[c.id,c.name])),parties=new Map(catalog.counterparties.map(p=>[p.id,p.name])),selected=f.operationIds?new Set(f.operationIds):null;
 const matchesSearch=operationSearch(f.search),matchesMerchant=operationSearch(f.merchant),matchesComment=operationSearch(f.comment),matchesDescription=operationSearch(f.description);
 const facet=(o:OperationRow)=>o.classification[f.facet??f.facets?.[0]??'category'];
 const matchesFacet=(o:OperationRow)=>(f.facets??[f.facet??'category']).some(key=>{const v=o.classification[key];return (f.confidenceFrom===undefined||v.confidence>=f.confidenceFrom)&&(f.confidenceThrough===undefined||v.confidence<=f.confidenceThrough)&&(!f.source||v.source===f.source)&&(!f.sources||f.sources.includes(v.source))&&(!f.ruleIds||!f.facets||v.ruleId!=null&&f.ruleIds.includes(v.ruleId));});
 const partMatches=(p:Projection['parts'][number],o:OperationRow)=>operationPartMatches(p,o,f);
 const baseRows=rows.filter(o=>{const day=operationDay(o.date),posted=o.postedDate?operationDay(o.postedDate):null,s=o.classification,a=accounts.get(o.accountId),amount=BigInt(o.amountMinor);
 const testedAmount=f.amountBasis==='absolute_operation'&&amount<0n?-amount:amount;
 return temporalMatches(o,f)&&(!selected||selected.has(o.id))&&(!f.from||day>=f.from)&&(!f.through||day<=f.through)&&(!f.accountIds||f.accountIds.includes(o.accountId))&&(!f.bankId||a?.bankId===f.bankId)&&(!f.excludedBank||a?.bankId!==f.excludedBank)&&(!f.kind||s.kind.value===f.kind)&&(!f.role||f.role!=='mixed'||o.analyticsRole==='mixed')&&o.parts.some(p=>partMatches(p,o))&&
 (f.amountFrom===undefined||testedAmount>=BigInt(f.amountFrom))&&(f.amountThrough===undefined||testedAmount<=BigInt(f.amountThrough))&&(f.merchantExact?s.merchant.value===(f.merchant??''):matchesMerchant([s.merchant.value,o.displayName?.compositeLabel??''].join(' ')))&&(f.noCounterparty===undefined||(s.counterparty.value===null)===f.noCounterparty)&&(!f.counterpartyIds||s.counterparty.value!==null&&f.counterpartyIds.includes(s.counterparty.value))&&(!f.reason||o.reviewReasons.includes(f.reason))&&(!f.reasons||f.reasons.some(reason=>o.reviewReasons.includes(reason)))&&(f.attention===undefined||!!o.reviewReasons.length===f.attention)&&(!f.status||(o.reviewStatus??reviewStatus(o.reviewReasons,s))===f.status)&&(!f.statuses||f.statuses.includes(o.reviewStatus??reviewStatus(o.reviewReasons,s)))&&
 matchesFacet(o)&&(f.transfer===undefined||['transfer_in','transfer_out','own_transfer'].includes(s.kind.value)===f.transfer)&&(f.refund===undefined||['refund','expense_reimbursement','reversal'].includes(s.kind.value)===f.refund)&&(f.linked===undefined||!!o.linked===f.linked)&&matchesComment(o.comment)&&matchesDescription(o.description??'')&&(!f.ruleId||Object.values(s).some(v=>v.ruleId===f.ruleId))&&(!f.ruleIds||!!f.facets||Object.values(s).some(v=>v.ruleId!=null&&f.ruleIds!.includes(v.ruleId)))&&
 (!f.postedFrom||posted!==null&&posted>=f.postedFrom)&&(!f.postedThrough||posted!==null&&posted<=f.postedThrough)&&(!f.batchId||!!o.imports?.some(i=>i.batchId===f.batchId&&(!f.fileId||i.fileId===f.fileId)))&&(!f.fileId||!!o.imports?.some(i=>i.fileId===f.fileId))&&(f.possibleDuplicate===undefined||o.reviewReasons.includes('possible_duplicate')===f.possibleDuplicate)&&
 (!f.search?.trim()||matchesSearch([s.merchant.value,(()=>{const e=recognizeCatalogEvidence({merchantText:s.merchant.value,description:o.description??''});return e.status==='recognized'?e.entry.aliases.join(' '):'';})(),o.displayName?.compositeLabel??'',o.description??'',o.comment,a?.name??'',categories.get(s.category.value??'')??'',parties.get(s.counterparty.value??'')??''].join(' ')));});
 const found=f.rowSelection?selectLogicalParts(baseRows,catalog,f.rowSelection,partMatches):baseRows;
 if(!sortRows)return {found,ordered:found};
 const groupKey=(o:OperationRow)=>q.group==='date'?operationDay(o.date):q.group==='category'?[...new Set(o.parts.map(p=>p.categoryId?categories.get(p.categoryId)??'Без категории':'Без категории'))].sort().join(' / '):q.group==='subcategory'?[...new Set(o.parts.map(p=>p.subcategoryId?categories.get(p.subcategoryId)??'Без подкатегории':'Без подкатегории'))].sort().join(' / '):q.group==='merchant'?(o.displayName?.title??o.classification.merchant.value):q.group==='counterparty'?parties.get(o.classification.counterparty.value??'')??'Без контрагента':q.group==='account'?accounts.get(o.accountId)?.name??'Счёт':q.group==='kind'?o.classification.kind.value:'';
 // Date and source-local time conversion is independent of the other
 // row being compared. Cache the exact existing sort keys once per row.
 const dateKeys=new WeakMap<OperationRow,{day:string;clock:string}>();
 const dateKey=(o:OperationRow)=>{
  let key=dateKeys.get(o);
  if(!key){key={day:operationDay(o.date),clock:o.date.precision==='instant'?new Date(Date.parse(o.date.instant)+(o.date.sourceOffsetMinutes??0)*60000).toISOString().slice(11,19):o.date.time??''};dateKeys.set(o,key);}
  return key;
 };
 const compare=(a:OperationRow,b:OperationRow)=>{if(q.sort==='amount'){const x=BigInt(a.amountMinor),y=BigInt(b.amountMinor);return x<y?-1:x>y?1:0;}if(q.sort==='confidence')return facet(a).confidence-facet(b).confidence;if(q.sort==='date'){const x=dateKey(a),y=dateKey(b);return x.day.localeCompare(y.day)||x.clock.localeCompare(y.clock);}if(q.sort==='merchant')return (a.displayName?.compositeLabel??a.classification.merchant.value).localeCompare(b.displayName?.compositeLabel??b.classification.merchant.value,'ru');if(q.sort==='category')return [...new Set(a.parts.map(p=>categories.get(p.categoryId??'')??''))].sort().join(' / ').localeCompare([...new Set(b.parts.map(p=>categories.get(p.categoryId??'')??''))].sort().join(' / '),'ru');return (a.reviewStatus??reviewStatus(a.reviewReasons,a.classification)).localeCompare(b.reviewStatus??reviewStatus(b.reviewReasons,b.classification));};
 const ordered=found.map(o=>({...o,groupKey:groupKey(o)})).sort((a,b)=>(q.group!=='none'?a.groupKey.localeCompare(b.groupKey,'ru'):0)||(q.direction==='desc'?-1:1)*compare(a,b)||a.id.localeCompare(b.id));
 return {found,ordered};
}
/** Evaluate OR/AND/NOT over authorized terminal parts. A part that
 * satisfies overlapping alternatives contributes once. */
function selectLogicalParts(rows:OperationRow[],catalog:OperationsCatalog,selection:RowSelection,baseMatches:(part:Projection['parts'][number],row:OperationRow)=>boolean):OperationRow[]{
 const alternatives=selection.map(clause=>clause.map(({negated,filter})=>{
  const ids=new Set(selectOperationRows(rows,catalog,{filter,sort:'date',direction:'asc',group:'none'},false).found.map(row=>row.id));
  return (part:Projection['parts'][number],row:OperationRow)=>negated!==(ids.has(row.id)&&operationPartMatches(part,row,filter));
 }));
 const selected:OperationRow[]=[];
 for(const row of rows){
  const parts=row.parts.filter(part=>baseMatches(part,row)&&alternatives.some(clause=>clause.every(predicate=>predicate(part,row))));
  if(parts.length)selected.push(parts.length===row.parts.length?row:{...row,parts});
 }
 return selected;
}
/** A calculation reads selection only. It does not need the operations page's
 * independent aggregate and metric total. Use exactly the same predicates
 * and deterministic ordering as queryOperations. */
export type OperationSelector=(filter:OperationsFilter)=>readonly OperationRow[];
export function createOperationSelector(rows:OperationRow[],catalog:OperationsCatalog):OperationSelector{
 // Scope is a single immutable ledger/catalog snapshot. Never retain across
 // requests or edits. Bounded LRU limits temporary row references for groups.
 const memo=new Map<string,readonly OperationRow[]>();
 return filter=>{
  // Preserve ordered expressions and distinguish empty arrays, false
  // and absent fields.
  const key=JSON.stringify(Object.fromEntries(Object.keys(filter).sort().map(k=>[k,filter[k as keyof OperationsFilter]])));
  const old=memo.get(key);
  if(old){memo.delete(key);memo.set(key,old);return old;}
  const selected=selectOperationRows(rows,catalog,{filter,sort:'date',direction:'asc',group:'none'}).ordered;
  if(memo.size>=8)memo.delete(memo.keys().next().value!);
  memo.set(key,selected);
  return selected;
 };
}
export function queryOperations(rows:OperationRow[],catalog:OperationsCatalog,q:OperationsQuery){
 const f=q.filter,{found,ordered}=selectOperationRows(rows,catalog,q);
 const partMatches=(p:Projection['parts'][number],o:OperationRow)=>operationPartMatches(p,o,f);
 // Filter terminal portions, after reconciliation against the entire graph. A mixed
 // operation's unmatched part must not leak into category/role/inclusion totals.
 const summary=aggregate(found.map(o=>({...o,parts:o.parts.filter(p=>partMatches(p,o))})),{includeExcluded:f.includeExcluded===true});
 const metricMinor=f.metric?(['operation_count','attention'].includes(f.metric)?BigInt(found.length):found.reduce((sum,o)=>sum+o.parts.filter(p=>partMatches(p,o)&&(p.included||f.includeExcluded)).reduce((n,p)=>n+metricAmount(f.metric!,p,o),0n),0n)).toString():null;
 return {operations:ordered,summary:{...summary,metricMinor},total:ordered.length};
}
