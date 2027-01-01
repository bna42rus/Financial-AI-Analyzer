import {factDisplay} from '../fact-display.ts';
import {parseMoneyRange,parseQuotedMoney} from '../money-literals.ts';
import type {Fact} from '../report.ts';
import {questionQuote} from '../task-literals.ts';
import {resolveBudgetComparison} from './budget-decisions.ts';
import {resolveCatalogAnalysis} from './catalog-analysis.ts';
import {isExactPeriodLiteral,historicalReadPeriodExpression as periodExpression,periodFacts,quotedRolePeriod} from './period.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
import {spokenMoneyLiteral,spokenPercentLiteral} from './spoken-numbers.ts';
import {resolveSpendingPlan} from './spending-plans.ts';
import {resolveDirectScopedRead} from './direct-scoped-read.ts';
import type {DirectScopedRead} from './direct-scoped-read.ts';
import type {AggregateRead} from './aggregate-read.ts';
import type {BudgetComparison} from './budget-decisions.ts';
import type {CatalogAnalysis} from './catalog-analysis.ts';
import type {SpendingPlan} from './spending-plans.ts';
import type {Environment} from './tasks.ts';

type Groups={first:string[];second:string[]};
type Request=
 |Extract<AggregateRead,{mode:'other_transfer_frequency'|'merchant_threshold'|'daily_without_largest'}>
 |DirectScopedRead|CatalogAnalysis|SpendingPlan|BudgetComparison;
export type SpecializedRead={kind:'scoped_selection'}&Request;
export type SpecializedSubject={kind:'specialized_read';analysis:
 |{mode:'other_transfer_frequency';periodQuote:string|null;ownTransfers:'exclude'}
 |{mode:'merchant_threshold';periodQuote:string|null;sumAboveQuote:string;purchaseAtMostQuote:string}
 |{mode:'merchant_profile';periodQuote:string|null;merchantQuote:string}
 |{mode:'disabled_account';periodQuote:string|null;accountQuote:string}
 |{mode:'approximate_purchase';periodQuote:string|null;rangeQuote:string|null}
 |{mode:'counterparty_transfer';periodQuote:string|null;partyQuote:string;direction:'in'|'out'}
 |{mode:'latest_communication';periodQuote:string|null}
 |{mode:'expense_union';periodQuote:string|null;clauses:{categoryQuote:string;bankQuote:string|null}[];excludeQuote:string|null;excludeDelivery:boolean}
 |{mode:'party_rename_history';periodQuote:string|null;partyQuote:string}
 |{mode:'category_structure';periodQuote:string|null}
 |{mode:'budget_compare';periodQuote:string|null;categoryQuote:string;budgetQuote:string}
 |{mode:'spending_partition';periodQuote:string|null;partition:'necessity'|'purpose';groups:Groups|null}
 |{mode:'spending_target';periodQuote:string|null;targetQuote:string;categories:string[]|null}
 |{mode:'spending_alternatives';periodQuote:string|null;groups:Groups;percentQuotes:[string,string]}
 |{mode:'spending_comparison';periodQuote:string;previousQuote:string;categoryQuote:string}};

const en=(...values:string[])=>({type:'string',enum:values});
const q={type:'string',minLength:1,maxLength:160};
const optional=(schema:unknown)=>({anyOf:[schema,{type:'null'}]});
const closed=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const list=(items:unknown,minItems:number,maxItems:number)=>({type:'array',items,minItems,maxItems});
const names=list(q,1,5),groups=closed({first:names,second:names});
const analysis=(mode:string,fields:Record<string,unknown>={},periodQuote:unknown=optional(q))=>closed({mode:en(mode),periodQuote,...fields});
const clauses=list(closed({categoryQuote:q,bankQuote:optional(q)}),1,12);
export const specializedSubjectSchema=closed({kind:en('specialized_read'),analysis:{anyOf:[
 analysis('other_transfer_frequency',{ownTransfers:en('exclude')}),
 analysis('merchant_threshold',{sumAboveQuote:q,purchaseAtMostQuote:q}),
 analysis('merchant_profile',{merchantQuote:q}),
 analysis('disabled_account',{accountQuote:q}),
 analysis('approximate_purchase',{rangeQuote:optional(q)}),
 analysis('counterparty_transfer',{partyQuote:q,direction:en('in','out')}),
 analysis('latest_communication'),
 analysis('expense_union',{clauses,excludeQuote:optional(q),excludeDelivery:{type:'boolean'}}),
 analysis('party_rename_history',{partyQuote:q}),
 analysis('category_structure'),
 analysis('budget_compare',{categoryQuote:q,budgetQuote:q}),
 analysis('spending_partition',{partition:en('necessity','purpose'),groups:optional(groups)}),
 analysis('spending_target',{targetQuote:q,categories:optional(names)}),
 analysis('spending_alternatives',{groups,percentQuotes:list(q,2,2)}),
 analysis('spending_comparison',{categoryQuote:q,previousQuote:q},q),
]}});

/** Model affordance only. The compiler checks resolved roles and exact
 * evidence even when a client supplies a mode directly. */
export function suggestedSpecializedModes(question:string):Set<SpecializedMode>{
 const q=foldSource(question),modes=new Set<SpecializedMode>();
 if(/перевод|перечисл|отправл/u.test(q)&&/чащ|част|наибольш|лидер|больше всего|количеств|числ/u.test(q))modes.add('other_transfer_frequency');
 if(/переимен|смен\p{L}* (?:им[ея]|названи)|изменени\p{L}* (?:им[ея]|названи)/u.test(q))modes.add('party_rename_history');
 if(/категори/u.test(q)&&/структур|дерев|одноим|повторяющ|дубл|реорганиз/u.test(q))modes.add('category_structure');
 if(/магазин|торгов\p{L}* точк|продавц/u.test(q)&&/выше|больше|дороже|превыш|максим|предел/u.test(q))modes.add('merchant_threshold');
 if(/алиас|(?:разн|подтвержден)\p{L}* (?:вариант\p{L}* (?:имен|названи)|написани)|подтвержденн\p{L}* профил/u.test(q))modes.add('merchant_profile');
 if(/отключ\p{L}*|исключ\p{L}* из аналитик/u.test(q)&&/счет/u.test(q))modes.add('disabled_account');
 if(/покупк/u.test(q)&&/диапазон|примерно|приблизительн|около|(?:от|между)\s+\d+.{0,50}\s+(?:до|и)\s+\d+|\d\s*[–—-]\s*\d+(?=[\d ,.]*(?:₽|руб))/u.test(q))modes.add('approximate_purchase');
 if(/перевод|перевел|перевела/u.test(q)&&/контрагент|работодател|исходящ|входящ/u.test(q))modes.add('counterparty_transfer');
 if(/последн/u.test(q)&&/(?:пять|5)(?![\p{L}\p{N}])/u.test(q)&&/связ[ьи]/u.test(q))modes.add('latest_communication');
 if(/расход|трат|потрат/u.test(q)&&/доставк|категори/u.test(q)&&/кроме|исключ|\sбез\s|т[ -]?банк|сбер|тинькофф/u.test(q))modes.add('expense_union');
 if(/категори/u.test(q)&&/бюджет/u.test(q)&&/свер|сравн|отлич|разниц|расхожд/u.test(q))modes.add('budget_compare');
 if(/необязательн|обязательн.{0,30}(?:расход|трат|категори)|(?:расход|трат|категори).{0,30}обязательн|рабочи.{0,70}личн|личн.{0,70}рабочи/u.test(q))modes.add('spending_partition');
 if(/эконом|освобод|высвобод/u.test(q)||/сократ|выгод/u.test(q)&&/трат|расход|категори|такси|доставк/u.test(q)){
  if(/месяц|ежемесяч|цел/u.test(q))modes.add('spending_target');
  if(/сравн|выгод|вариант|сократ/u.test(q))modes.add('spending_alternatives');
 }
 if(/аптек|средн\p{L}* чек|изменени\p{L}* (?:расход|трат)/u.test(q))modes.add('spending_comparison');
 if(/крупнейш|сам\p{L}+\s+(?:дорог|крупн)|максимальн/u.test(q)&&/день|дни|календар/u.test(q))modes.add('daily_without_largest');
 return modes;
}
function distinctQuotes(a:string,b:string,question:string){
 return sourceOccurrences(a,question).some(x=>sourceOccurrences(b,question).some(y=>x.end<=y.start||y.end<=x.start));
}
export function resolveSpecializedRead(subject:SpecializedSubject,env:Environment):SpecializedRead{
 const {analysis:a}=subject;
 const src=(quote:string)=>{
  const literal=questionQuote(quote,env.question);
  if(!sourceOccurrences(literal,env.question).length)throw new TypeError('TASK_EVIDENCE_MISSING');
  return literal;
 };
 const periodQuote=(quote:string)=>{
  const literal=src(quote);
  if(!isExactPeriodLiteral(literal,env.date))throw new TypeError('TASK_PERIOD_UNSUPPORTED');
  quotedRolePeriod(literal,env.question,env.date);
  return literal;
 };
 const named=(quote:string)=>src(quote).replace(/^[«"“]|[»"”]$/gu,'');
 if(a.periodQuote===null&&periodFacts(env.question.replace(/[«"“][^»"”]*[»"”]/gu,' '),env.date).length)throw new TypeError('TASK_PERIOD_EVIDENCE_AMBIGUOUS');
 const period=a.periodQuote===null?undefined:periodQuote(a.periodQuote);
 const scoped=(request:Request):SpecializedRead=>({kind:'scoped_selection',...request});
 const quotedGroups=(g:Groups)=>({first:g.first.map(named),second:g.second.map(named)});
 const direct=(request:Parameters<typeof resolveDirectScopedRead>[0])=>resolveDirectScopedRead(request,env,period?quotedRolePeriod(period,env.question,env.date):{});
 if(a.mode==='merchant_profile')return direct({mode:a.mode,merchant:named(a.merchantQuote)});
 if(a.mode==='disabled_account')return direct({mode:a.mode,account:named(a.accountQuote)});
 if(a.mode==='counterparty_transfer')return direct({mode:a.mode,party:named(a.partyQuote),direction:a.direction});
 if(a.mode==='latest_communication'){
  if(!suggestedSpecializedModes(env.question).has(a.mode))throw new TypeError('TASK_EVIDENCE_MISSING');
  return direct({mode:a.mode});
 }
 if(a.mode==='approximate_purchase'){
  const rawRange=a.rangeQuote===null?null:purchaseRange(src(a.rangeQuote));
  if(!rawRange&&(!suggestedSpecializedModes(env.question).has(a.mode)||/от\s+[\d ]+.{0,60}\s+до\s+\d/u.test(foldSource(env.question))))throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');
  return {...direct({mode:a.mode}),...(rawRange?{amountFrom:rawRange.from,amountThrough:rawRange.through}:{})};
 }
 if(a.mode==='expense_union'){
  if(a.excludeDelivery&&!/доставк/u.test(foldSource(env.question)))throw new TypeError('TASK_EVIDENCE_MISSING');
  return direct({mode:a.mode,groups:a.clauses.map(c=>({category:named(c.categoryQuote),bank:c.bankQuote===null?undefined:named(c.bankQuote)})),exclude:a.excludeQuote===null?undefined:named(a.excludeQuote),excludeDelivery:a.excludeDelivery});
 }
 if(a.mode==='other_transfer_frequency'||a.mode==='merchant_threshold'){
  const {from,through}=period?periodExpression(period,period,env.date):env.global.filter;
  if(!from||!through||from>env.date)throw new TypeError('TASK_PERIOD_UNSUPPORTED');
  if(a.mode==='other_transfer_frequency')return scoped({mode:a.mode,period:{from,through}});
  const sumAboveMinor=parseQuotedMoney(src(a.sumAboveQuote),env.question);
  const purchaseAtMostMinor=parseQuotedMoney(src(a.purchaseAtMostQuote),env.question);
  if(BigInt(sumAboveMinor)<0n||BigInt(purchaseAtMostMinor)<0n||!distinctQuotes(a.sumAboveQuote,a.purchaseAtMostQuote,env.question))throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');
  return scoped({mode:a.mode,period:{from,through},sumAboveMinor,purchaseAtMostMinor});
 }
 if(a.mode==='party_rename_history')return scoped(resolveCatalogAnalysis({mode:a.mode,period,party:named(a.partyQuote)},env));
 if(a.mode==='category_structure')return scoped(resolveCatalogAnalysis({mode:a.mode,period},env));
 if(a.mode==='budget_compare')return scoped(resolveBudgetComparison({mode:a.mode,period,category:named(a.categoryQuote),budget:named(a.budgetQuote)},env));
 if(a.mode==='spending_partition')return scoped(resolveSpendingPlan({mode:a.mode,period,partition:a.partition,groups:a.groups?quotedGroups(a.groups):undefined},env));
 if(a.mode==='spending_target'){
  return scoped(resolveSpendingPlan({mode:a.mode,period,target:savingsTarget(src(a.targetQuote),env.question),labels:a.categories?.map(named)},env));
 }
 if(a.mode==='spending_comparison'){
  const previous=periodQuote(a.previousQuote);
  if(!distinctQuotes(a.periodQuote,previous,env.question))throw new TypeError('TASK_PERIOD_EVIDENCE_AMBIGUOUS');
  return scoped(resolveSpendingPlan({mode:a.mode,period,previous,label:named(a.categoryQuote)},env));
 }
 if(!distinctQuotes(...a.percentQuotes,env.question))throw new TypeError('TASK_EVIDENCE_MISSING');
 return scoped(resolveSpendingPlan({mode:a.mode,period,groups:quotedGroups(a.groups),percents:a.percentQuotes.map(value=>percentLiteral(src(value),env.question)) as [number,number]},env));
}

export function savingsTarget(literal:string,question:string){
 try{
  const amount=BigInt(parseQuotedMoney(literal,question));
  if(amount<=0n)throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');
  return (amount/100n).toString()+'.'+(amount%100n).toString().padStart(2,'0');
 }catch{
  const spoken=spokenMoneyLiteral(foldSource(literal),true);
  if(!spoken)throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');
  return spoken;
 }
}
export function percentLiteral(text:string,question:string){
 const source=foldSource(question);
 if(!sourceOccurrences(text,question).some(span=>!/[.,+\-]/u.test(source[span.start-1]??'')))throw new TypeError('TASK_EVIDENCE_MISSING');
 const numeric=/^(\d{1,3}(?:[.,]\d{1,2})?)\s*%$/u.exec(text)?.[1]??spokenPercentLiteral(foldSource(text))?.replace(/%$/u,'');
 const value=numeric===undefined?NaN:Number(numeric.replace(',','.'));
 if(!Number.isFinite(value)||value<0||value>100)throw new TypeError('TASK_EVIDENCE_MISSING');
 return value;
}

export function purchaseRange(quote:string){
 const text=foldSource(quote).replace(/^(?:в )?диапазон(?:е)?\s*/u,'');
 const match=/^от (.+?) до (.+)$/u.exec(text)??/^между (.+?) и (.+)$/u.exec(text)??/^(\d[^–—-]*?)\s*[–—-]\s*(\d.*)$/u.exec(text);
 if(!match)throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');
 const range=parseMoneyRange(match[1],match[2]);
 if(BigInt(range.from)<0n||BigInt(range.from)>BigInt(range.through))throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');
 return range;
}

// Each output names its scope and unit. Counts never bind to loan durations.
const selectionFacts=(label:string)=>({
 selection_total:{unit:'money',label},selection_count:{unit:'count',label:'Число выбранных операций'},
} as const);
export const specializedFactFields={
 merchant_profile:selectionFacts('Расходы по подтверждённому профилю магазина'),
 disabled_account:selectionFacts('Исключённые расходы по отключённому счёту'),
 approximate_purchase:selectionFacts('Валовая сумма покупок в диапазоне'),
 counterparty_transfer:selectionFacts('Сумма переводов по карточке контрагента и направлению'),
 latest_communication:selectionFacts('Сумма выбранных последних оплат связи'),
 expense_union:selectionFacts('Расходы по объединённой выборке'),
 other_transfer_frequency:{leading_transfer_total:{unit:'money',label:'Сумма переводов единственному лидеру'},leading_transfer_count:{unit:'count',label:'Число переводов единственному лидеру'}},
 merchant_threshold:{matched_merchant_count:{unit:'count',label:'Число подходящих магазинов'},matched_merchant_expenses:{unit:'money',label:'Чистые расходы по подходящим магазинам'}},
 daily_without_largest:{expenses_without_largest:{unit:'money',label:'Расходы без крупнейшей покупки'},daily_expenses_without_largest:{unit:'money',label:'Средние расходы за календарный день без крупнейшей покупки',flowRole:'daily_rate'}},
 party_rename_history:{transfers_before_rename:{unit:'money',label:'Переводы до переименования'},transfers_after_rename:{unit:'money',label:'Переводы после переименования'}},
 category_structure:{duplicate_category_groups:{unit:'count',label:'Число групп повторяющихся имён категорий'}},
 budget_compare:{category_expense_fact:{unit:'money',label:'Фактические расходы по категории'},budget_expense_fact:{unit:'money',label:'Фактические расходы по бюджету'}},
 spending_partition:{first_group_expenses:{unit:'money',label:'Расходы первой группы'},second_group_expenses:{unit:'money',label:'Расходы второй группы'},unassigned_expenses:{unit:'money',label:'Расходы без группы'}},
 spending_target:{projected_monthly_saving:{unit:'money',label:'Условная экономия за месяц',flowRole:'monthly_rate'}},
 spending_alternatives:{first_projected_saving:{unit:'money',label:'Условная экономия за месяц в первом варианте',flowRole:'monthly_rate'},second_projected_saving:{unit:'money',label:'Условная экономия за месяц во втором варианте',flowRole:'monthly_rate'}},
 spending_comparison:{earlier_category_expenses:{unit:'money',label:'Расходы категории за ранний период'},later_category_expenses:{unit:'money',label:'Расходы категории за поздний период'}},
} as const;
export type SpecializedMode=keyof typeof specializedFactFields;
export function isSpecializedMode(mode:string):mode is SpecializedMode{return Object.hasOwn(specializedFactFields,mode);}
export type SpecializedResult={text:string;values?:Record<string,string>;unavailable?:true};
export const specializedFactKeys=Object.values(specializedFactFields).flatMap(Object.keys);
export function specializedFields(mode:SpecializedMode):Readonly<Record<string,{unit:'money'|'count';label:string;flowRole?:Fact['flowRole']}>>{
 return specializedFactFields[mode];
}
export function validSpecializedResult(mode:SpecializedMode,result:SpecializedResult):boolean{
 if(!result||typeof result.text!=='string'||!result.text.length||result.text.length>20000||Object.keys(result).some(key=>!['text','values','unavailable'].includes(key)))return false;
 if(result.unavailable!==undefined)return result.unavailable===true&&result.values===undefined;
 if(result.values===undefined)return true;
 const fields=specializedFields(mode);
 return !!result.values&&typeof result.values==='object'&&!Array.isArray(result.values)&&Object.entries(result.values).every(([key,value])=>
  Object.hasOwn(fields,key)&&typeof value==='string'&&/^(?:0|-?[1-9][0-9]{0,29})$/u.test(value)&&(fields[key]!.unit==='money'||value[0]!=='-'));
}
export function specializedFacts(mode:SpecializedMode,result:SpecializedResult,index:number):Fact[]{
 const fields=specializedFields(mode);
 return Object.entries(result.values??{}).map(([key,value])=>{
  const {unit,label,flowRole}=fields[key]!;
  return {ref:'s'+index+'.'+key,value,unit,label,display:factDisplay(value,unit),
   ...(unit==='money'?{flow:true,flowRole:flowRole??'period_total',...(flowRole==='monthly_rate'?{periodMonths:1}:{})}:{})};
 });
}
export function specializedReviewRequest(request:SpecializedRead){
 switch(request.mode){
 case 'spending_partition':
 case 'spending_alternatives':{
  const {groups,...rest}=request;
  return {...rest,groupsSelection:{first:groups.first.length,second:groups.second.length}};
 }
 case 'spending_target':{
  const {groups,...rest}=request;
  return {...rest,categoryIds:groups};
 }
 case 'spending_comparison':{
  const {categories,...rest}=request;
  return {...rest,categoryIds:categories};
 }
 default:return request;
 }
}
