import {isExactPeriodLiteral,periodExpression} from './period.ts';
import type {OperationsFilter} from '../../../finance-core/src/operations.ts';
import type {GlobalSnapshot} from '../task-context.ts';
import {foldSource} from './source-literals.ts';
import {literalReadFilter} from './read-filters.ts';

export type PurchasePeriod={from:string;through:string};
export type PurchaseAnalyticsRequest=
 |{kind:'purchase_analysis';analysis:'above_median'|'without_top_three';period:PurchasePeriod;comparison?:PurchasePeriod}
 |{kind:'purchase_analysis';analysis:'frequency_change'|'merchant_increase';before:PurchasePeriod;after:PurchasePeriod};

/** Whole-question local grammar. Neither an unqualified "ordinary check"
 * nor arbitrary additional clauses get silently translated to this route. */
export function purchaseAnalyticsRequest(question:string,date:string):PurchaseAnalyticsRequest|null{
 const text=question.trim().replace(/[.!?]+$/u,'').trimEnd();
 const median=/^(?:какие покупки (?:дороже|выше) медианного чека|покажи покупки (?:дороже|выше) медианной суммы покупки|найди покупки строго дороже медианного чека|покажи покупки дороже медианы покупок) ((?:за|с|в) .+)$/iu.exec(text);
 const top=/^(?:сколько (?:я )?потратил(?:[а])? бы без трех крупнейших покупок|сколько потратил бы без трёх крупнейших покупок|посчитай расходы без трех самых дорогих покупок|посчитай расходы без трёх самых дорогих покупок|покажи чистые расходы без трех крупнейших покупок|покажи чистые расходы без трёх крупнейших покупок|исключи из расчета три крупнейшие покупки|исключи из расчёта три крупнейшие покупки) ((?:за|с|в) .+)$/iu.exec(text);
 const frequency=/^(?:расходы на покупки выросли из-за частоты или среднего чека|сравни влияние количества покупок и среднего чека на расходы|разложи изменение расходов на покупки на частоту и средний чек|почему изменилась сумма покупок: частота или средний чек)[:?]? ((?:за|с|в) .+?) и ((?:за|с|в) .+)$/iu.exec(text);
 const merchant=/^(?:в каких магазинах траты выросли, а покупок стало меньше|какие магазины: расходы выросли, число покупок снизилось|найди магазины с ростом чистых расходов и снижением количества покупок|где покупаю реже, но трачу больше)[:?]? ((?:за|с|в) .+?) и ((?:за|с|в) .+)$/iu.exec(text);
 const period=(quote:string):PurchasePeriod|null=>{
  if(!isExactPeriodLiteral(quote,date))return null;
  try{const p=periodExpression(quote,quote,date);return p.from&&p.through?{from:p.from,through:p.through}:null;}catch{return null;}
 };
 if(median||top){const p=period((median??top)![1]!);return p?{kind:'purchase_analysis',analysis:median?'above_median':'without_top_three',period:p}:null;}
 const pair=frequency??merchant;
 if(!pair)return null;
 const a=period(pair[1]!),b=period(pair[2]!);
 if(!a||!b)return null;
 // Only disjoint, chronological comparison periods. Overlap changes the
 // meaning of the causal decomposition and must not be hidden.
 const [before,after]=a.from<b.from?[a,b]:[b,a];
 if(before.through>=after.from)return null;
 return {kind:'purchase_analysis',analysis:frequency?'frequency_change':'merchant_increase',before,after};
}


export const purchaseModes=['above_median','without_top_three','frequency_change','merchant_increase'] as const;
export type PurchaseMode=typeof purchaseModes[number];
export const purchaseFilterFields=['categories','accounts','bank','merchant','amount'] as const;
export type PurchaseScopeEdit={field:typeof purchaseFilterFields[number];op:'set'|'clear';quote:string};
export type PurchaseSubject={kind:'purchase_analysis';mode:'new'|'continue';analysis:PurchaseMode|null;periods:string[];target:'auto'|'before'|'after'|'compare';conditions:PurchaseScopeEdit[]};
export type PurchaseContext={version:1;generation:string;accessRevision:string;request:PurchaseAnalyticsRequest;filter:OperationsFilter;global:GlobalSnapshot;fixedOperationIds:string[]|null};
export type PurchaseExecution=PurchaseAnalyticsRequest&{scopeFilter:OperationsFilter};
const en=(values:readonly string[])=>({type:'string',enum:values});
const quote={type:'string',minLength:1,maxLength:400};
export const purchaseSubjectSchema={type:'object',additionalProperties:false,required:['kind','mode','analysis','periods','target','conditions'],properties:{
 kind:en(['purchase_analysis']),mode:en(['new','continue']),analysis:{anyOf:[en(purchaseModes),{type:'null'}]},
 periods:{type:'array',maxItems:2,items:quote},target:en(['auto','before','after','compare']),
 conditions:{type:'array',maxItems:5,items:{type:'object',additionalProperties:false,required:['field','op','quote'],properties:{field:en(purchaseFilterFields),op:en(['set','clear']),quote}}}
}};
export function purchaseContextProjection(context:PurchaseContext){
 const {request,filter}=context;
 return {analysis:request.analysis,periods:'period'in request?[request.period,...(request.comparison?[request.comparison]:[])]:[request.before,request.after],
  scopeFields:purchaseFilterFields.filter(f=>f==='categories'?!!(filter.categoryIds||filter.subcategoryIds||filter.excludedCategoryIds):f==='accounts'?!!filter.accountIds:f==='bank'?!!(filter.bankId||filter.excludedBank):f==='merchant'?!!filter.merchant:filter.amountFrom!==undefined||filter.amountThrough!==undefined),
  fixedSelection:context.fixedOperationIds!==null};
}
export function purchaseModelSignal(question:string){
 const q=foldSource(question);
 return /медиан.{0,30}(?:чек|покуп)|покуп.{0,30}медиан|(?:тр[её]х|три|3).{0,30}(?:крупн|дорог).{0,25}покуп|частот.{0,40}средн.{0,15}чек|(?:реже|меньше покупок).{0,40}(?:больше|вырос)|(?:вырос|больше).{0,40}(?:реже|меньше покупок)/u.test(q);
}
/** Only complete local edits. Unknown or compound edits go through the
 * reviewed semantic contract. No per-financial-function filter parser. */
export function localPurchaseContinuation(question:string,context:PurchaseContext,date:string):PurchaseSubject|null{
 const text=question.trim().replace(/[.!?]+$/u,'').trimEnd();
 const q=foldSource(text).replace(/^(?:(?:а|и|теперь|тогда)[:,]?\s+)+/u,'').replace(/^то же самое,?\s*(?:но )?/u,'');
 const base:PurchaseSubject={kind:'purchase_analysis',mode:'continue',analysis:null,periods:[],target:'auto',conditions:[]};
 // A list of independently recognized edits is atomic. Do not ignore a
 // clause or accept two conflicting changes of the same condition group.
 const clauses=q.split(/;\s*|,\s+|\s+и\s+(?=только |по категории |по счету |без ограничения |исключи )/u);
 if(clauses.length>1&&clauses.length<=6&&clauses.every(Boolean)){
  const plans=clauses.map(clause=>localPurchaseContinuation(clause,context,date));
  if(plans.every(Boolean)){
   const edits=plans.flatMap(plan=>plan!.conditions),dates=plans.filter(plan=>plan!.periods.length),modes=plans.filter(plan=>plan!.analysis!==null);
   if(edits.length<=5&&new Set(edits.map(e=>e.field)).size===edits.length&&dates.length<=1&&modes.length<=1)return {...base,analysis:modes[0]?.analysis??null,periods:dates[0]?.periods??[],target:dates[0]?.target??'auto',conditions:edits};
   return null;
  }
 }
 const reference='period'in context.request?context.request.period:context.request.after;
 const isPeriod=(s:string)=>isExactPeriodLiteral(s,date,reference);
 if(/^(?:повтори(?: расчет)?|пересчитай(?: заново)?|обнови (?:расчет|результат)|те же условия|то же самое)$/u.test(q))return base;
 const pair=/^(?:сравни|сопоставь) (.+?) и (.+)$/u.exec(q);
 if(pair&&isPeriod(pair[1]!)&&isPeriod(pair[2]!))return {...base,periods:[pair[1]!,pair[2]!],target:'compare'};
 const comparison=/^(?:сравни|сопоставь)(?: (?:это|результат|полученный результат))? с (.+)$/u.exec(q);
 if(comparison&&isPeriod(comparison[1]!))return {...base,periods:[comparison[1]!],target:'compare'};
 const side=/^(?:замени|измени|возьми) (базовый|первый|второй|целевой) период(?: на)? (.+)$/u.exec(q);
 if(side&&isPeriod(side[2]!))return {...base,periods:[side[2]!],target:/^(?:базовый|первый)$/.test(side[1]!)?'before':'after'};
 if(/^(?:за |в |с |сегодня$|вчера$|позавчера$|последние )/u.test(q)&&isPeriod(q))return {...base,periods:[q]};
 if(/^(?:почему (?:так )?(?:сильно )?(?:выросли|изменились) расходы|из-за чего (?:выросли|изменились) расходы)$/u.test(q)&&(!('period'in context.request)||context.request.comparison))
  return {...base,analysis:'frequency_change'};
 if(/^(?:без (?:трех|3) (?:крупнейших|самых дорогих) покупок|исключи из расчета (?:три|3) (?:крупнейшие|самые дорогие) покупки)$/u.test(q))return {...base,analysis:'without_top_three'};
 const clear=[['categories',/^(?:по всем категориям|без ограничения по категориям|сними фильтр по категориям)$/u],['accounts',/^(?:по всем счетам|без ограничения по счетам)$/u],['bank',/^(?:по всем банкам|без ограничения по банку)$/u],['merchant',/^(?:по всем магазинам|без ограничения по магазину)$/u],['amount',/^(?:без порога по сумме|сними порог по сумме)$/u]] as const;
 for(const [field,re] of clear)if(re.test(q))return {...base,conditions:[{field,op:'clear',quote:q}]};
 const account=/^(?:только )?по счету ("[^"]{1,160}")$/u.exec(q);
 if(account)return {...base,conditions:[{field:'accounts',op:'set',quote:account[1]!}]};
 const merchant=/^(?:только )?(?:в магазине|по магазину) ("[^"]{1,160}")$/u.exec(q);
 if(merchant)return {...base,conditions:[{field:'merchant',op:'set',quote:merchant[1]!}]};
 const bank=/^(?:только )?по ([\p{L} -]{1,60})$/u.exec(q);
 if(bank&&literalReadFilter('bank',bank[1]!))return {...base,conditions:[{field:'bank',op:'set',quote:bank[1]!}]};
 const amount=/^(?:только (?:покупки )?)?((?:(?:строго )?(?:дороже|больше|дешевле|меньше)|не менее|не более|от|до) [\d \u00a0\u202f]+(?:[.,]\d{1,2})? ?(?:рублей|рубля|рубль|₽))$/u.exec(q);
 if(amount)return {...base,conditions:[{field:'amount',op:'set',quote:amount[1]!}]};
 const category=/^(?:только (?:по (?:категории )?|в категории |категория )?|по категории |в категории |возьми категорию )("[^"]{1,160}"|[\p{L}\p{N} -]{1,160})$/u.exec(q);
 if(category)return {...base,conditions:[{field:'categories',op:'set',quote:category[1]!}]};
 const exclude=/^(?:исключи|без|кроме) (?:категорию )?("[^"]{1,160}"|[\p{L}\p{N} -]{1,160})$/u.exec(q);
 if(exclude)return {...base,conditions:[{field:'categories',op:'set',quote:q}]};
 return null;
}
export function purchaseClearEvidence(edit:PurchaseScopeEdit){
 const q=foldSource(edit.quote);
 const patterns:Record<PurchaseScopeEdit['field'],RegExp>={categories:/^(?:по всем категориям|без ограничения по категориям|сними фильтр по категориям)$/u,accounts:/^(?:по всем счетам|без ограничения по счетам)$/u,bank:/^(?:по всем банкам|без ограничения по банку)$/u,merchant:/^(?:по всем магазинам|без ограничения по магазину)$/u,amount:/^(?:без порога по сумме|сними порог по сумме)$/u};
 return patterns[edit.field].test(q);
}
