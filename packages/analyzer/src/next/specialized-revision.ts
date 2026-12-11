import {calculatorRublesMinor} from '../calculators.ts';
import {parseQuotedMoney} from '../money-literals.ts';
import {questionQuote} from '../task-literals.ts';
import {resolveCatalogAnalysis} from './catalog-analysis.ts';
import {completeMonth} from './aggregate-read.ts';
import {isExactPeriodLiteral,quotedRolePeriod} from './period.ts';
import {resolveDirectScopedRead,resolveOwnedCategory,scopedUnionPatch,applyScopedUnionPatch,newScopedReadContext} from './scoped-selection.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
import {resolveSpendingPlan} from './spending-plans.ts';
import {purchaseRange,percentLiteral,savingsTarget} from './specialized-read.ts';
import type {SpecializedMode,SpecializedRead} from './specialized-read.ts';
import type {Environment} from './tasks.ts';

const fieldsByMode={
 expense_union:['scopeOperation'],
 merchant_profile:['merchant'],
 counterparty_transfer:['party','direction'],
 disabled_account:['account'],
 latest_communication:[],
 approximate_purchase:['range'],
 other_transfer_frequency:[],
 merchant_threshold:['sumAbove','purchaseAtMost'],
 daily_without_largest:[],
 party_rename_history:['party'],
 category_structure:[],
 budget_compare:['category','budget'],
 spending_partition:['firstGroup','secondGroup'],
 spending_target:['target','categories'],
 spending_alternatives:['firstGroup','secondGroup','firstPercent','secondPercent'],
 spending_comparison:['previous','category'],
} as const satisfies Record<SpecializedMode,readonly string[]>;
const publicBankFields=['amount','term'] as const;
type Field='period'|typeof fieldsByMode[SpecializedMode][number]|typeof publicBankFields[number];
export type SpecializedEditSubject={kind:'specialized_edit';edits:{field:Field;quotes:string[]}[]};

const quote={type:'string',minLength:1,maxLength:220};
const en=(...values:string[])=>({type:'string',enum:values});
const closed=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
export function specializedEditSchema(mode?:SpecializedMode|'public_bank_scenario'){
 const fields=mode==='public_bank_scenario'?publicBankFields:mode?fieldsByMode[mode]:[...new Set([...Object.values(fieldsByMode).flat(),...publicBankFields])];
 return closed({kind:en('specialized_edit'),edits:{type:'array',minItems:1,maxItems:5,items:closed({
  field:en(...(mode==='public_bank_scenario'?[]:['period']),...fields),quotes:{type:'array',minItems:1,maxItems:5,items:quote},
 })}});
}

function fail():never{throw new TypeError('TASK_COMPOSITION_REVISION_CONFLICT');}
export function applySpecializedEdit(request:SpecializedRead,subject:SpecializedEditSubject,env:Environment):SpecializedRead{
 const {question,date}=env;
 const fields:readonly string[]=fieldsByMode[request.mode];
 const edits=new Map<Field,string[]>();
 for(const {field,quotes} of subject.edits){
  if(field!=='period'&&!fields.includes(field)||edits.has(field))fail();
  if(!['firstGroup','secondGroup','categories'].includes(field)&&quotes.length!==1)fail();
  edits.set(field,quotes.map(quote=>{
   const value=questionQuote(quote,question);
   if(!sourceOccurrences(value,question).length)fail();
   return value;
  }));
 }
 const value=(field:Field)=>edits.get(field)?.[0];
 const named=(text:string)=>text.replace(/^[«"“]|[»"”]$/gu,'');
 const name=(field:Field)=>{const text=value(field);return text===undefined?undefined:named(text);};
 const period=(field:'period'|'previous',old:SpecializedRead['period'])=>{
  const text=value(field);
  if(text===undefined)return old;
  if(!isExactPeriodLiteral(text,date,old))fail();
  const next=quotedRolePeriod(text,question,date,old);
  if(!next.from||!next.through||next.from>date)fail();
  return {from:next.from,through:next.through};
 };
 // The plan's requested calendar bounds stay pinned. Its executor limits
 // observation to the current snapshot when the plan is replayed.
 const p=period('period',request.period);
 const category=name('category');
 switch(request.mode){
 case 'merchant_profile':{
  const merchant=name('merchant');
  return merchant===undefined?{...request,period:p}:resolveDirectScopedRead({mode:request.mode,merchant},env,p);
 }
 case 'disabled_account':{
  const account=name('account');
  return account===undefined?{...request,period:p}:resolveDirectScopedRead({mode:request.mode,account},env,p);
 }
 case 'counterparty_transfer':{
  const party=name('party'),directionQuote=value('direction');
  let direction=request.direction;
  if(directionQuote!==undefined){
   const q=foldSource(directionQuote);
   const incoming=/^входящ\p{L}*(?: перевод\p{L}*)?$/u.test(q),outgoing=/^исходящ\p{L}*(?: перевод\p{L}*)?$/u.test(q);
   if(incoming===outgoing)fail();
   direction=incoming?'in':'out';
  }
  return party===undefined?{...request,direction,period:p}:resolveDirectScopedRead({mode:request.mode,party,direction},env,p);
 }
 case 'approximate_purchase':{
  const quote=value('range'),range=quote===undefined?null:purchaseRange(quote);
  return {...request,period:p,...(range?{amountFrom:range.from,amountThrough:range.through}:{})};
 }
 case 'expense_union':{
  const operation=value('scopeOperation');
  if(operation===undefined)return {...request,period:p};
  const patch=scopedUnionPatch(operation,date,request.period);
  if(!patch||patch.kind==='period')fail();
  const updated=applyScopedUnionPatch(newScopedReadContext(request,env),patch,{...env,question:operation});
  return {...updated,period:p};
 }
 case 'party_rename_history':{
  const party=name('party');
  if(party===undefined)return {...request,period:p};
  const resolved=resolveCatalogAnalysis({mode:request.mode,party},env);
  if(resolved.mode!==request.mode)fail();
  return {...request,partyId:resolved.partyId,period:p};
 }
 case 'budget_compare':return {...request,period:p,categoryId:category===undefined?request.categoryId:resolveOwnedCategory(category,env),budget:name('budget')??request.budget};
 case 'category_structure':
 case 'latest_communication':return {...request,period:p};
 }
 if(!p.from||!p.through)fail();
 const bounded={from:p.from,through:p.through};
 switch(request.mode){
 case 'other_transfer_frequency':return {...request,period:bounded};
 case 'daily_without_largest':
  if(!completeMonth(bounded)||bounded.through>=date)fail();
  return {...request,period:bounded};
 case 'merchant_threshold':{
  const amount=(field:'sumAbove'|'purchaseAtMost',prior:string)=>{
   const quote=value(field);
   const minor=quote===undefined?prior:parseQuotedMoney(quote,question);
   if(BigInt(minor)<0n)fail();
   return minor;
  };
  return {...request,period:bounded,sumAboveMinor:amount('sumAbove',request.sumAboveMinor),purchaseAtMostMinor:amount('purchaseAtMost',request.purchaseAtMostMinor)};
 }
 case 'spending_comparison':{
  const previous=period('previous',request.previous);
  if(!previous.from||!previous.through||previous.through>=bounded.from)fail();
  const categories=category===undefined?request.categories:[resolveOwnedCategory(category,env)];
  return {...request,period:bounded,previous:{from:previous.from,through:previous.through},categories,label:category??request.label};
 }
 case 'spending_target':{
  const target=value('target');
  const groups=edits.get('categories')?.map(label=>resolveOwnedCategory(named(label),env))??request.groups;
  return {...request,period:bounded,groups:validatedGroups(groups,env),targetMinor:target===undefined?request.targetMinor:calculatorRublesMinor(savingsTarget(target,question).replace(/ рублей$/u,''))};
 }
 case 'spending_partition':
 case 'spending_alternatives':{
  const {groups}=request;
  const first=edits.get('firstGroup')?.map(named),second=edits.get('secondGroup')?.map(named);
  const updated={first:first?.map(label=>resolveOwnedCategory(label,env))??groups.first,second:second?.map(label=>resolveOwnedCategory(label,env))??groups.second};
  if(request.mode==='spending_partition'){
   if(!first&&!second)return {...request,period:bounded};
   validatedGroups([...updated.first,...updated.second],env);
   const {overrides,...base}=request;
   const remaining=overrides?.filter(item=>!updated.first.includes(item.categoryId)&&!updated.second.includes(item.categoryId));
   return {...base,period:bounded,groups:updated,method:'explicit',...(remaining?.length?{overrides:remaining}:{})};
  }
  if(first)validatedGroups(updated.first,env);
  if(second)validatedGroups(updated.second,env);
  const percent=(field:'firstPercent'|'secondPercent',prior:number)=>{const quote=value(field);return quote===undefined?prior:percentLiteral(quote,question);};
  return {...request,period:bounded,groups:updated,percents:[percent('firstPercent',request.percents[0]),percent('secondPercent',request.percents[1])],
   labels:[first?.join(', ')??request.labels[0],second?.join(', ')??request.labels[1]]};
 }
 }
}

function validatedGroups(ids:string[],env:Environment){
 for(const [index,id] of ids.entries()){
  if(ids.slice(index+1).some(other=>other===id||env.catalog.categories.some(category=>
   category.id===id&&category.parentId===other||category.id===other&&category.parentId===id)))fail();
 }
 return ids;
}
