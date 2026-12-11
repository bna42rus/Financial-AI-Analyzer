/** Closed whole-question grammar for correlated scopes. Literal user labels
 * are resolved only against the authenticated current catalog. No model IDs. */
import {foldSource,sourceNameIndex} from './source-literals.ts';
import {isExactPeriodLiteral,periodExpression} from './period.ts';
import {literalReadFilter} from './read-filters.ts';
import {calculatorRublesMinor} from '../calculators.ts';
import {recognizeCatalogEvidence,canonicalCatalogName} from '../../../finance-core/src/catalog-evidence.ts';
import type {Environment} from './tasks.ts';
import {canonicalGlobal} from './financial-equality.ts';
import {intentVersion} from './intent.ts';
import type {SimpleIntent} from './intent.ts';
import {parseSpendingPlan,resolveSpendingPlan} from './spending-plans.ts';
import {parseAggregateRead,resolveAggregateRead,resolveCohortEdit} from './aggregate-read.ts';
import type {AggregateRead,ParsedAggregate,CohortEditSubject} from './aggregate-read.ts';
import type {SpendingPlan,ParsedSpendingPlan,SavingsGoalProjection} from './spending-plans.ts';
import {parseBudgetComparison,resolveBudgetComparison} from './budget-decisions.ts';
import type {BudgetComparison,ParsedBudgetComparison} from './budget-decisions.ts';
import {parseCatalogAnalysis,resolveCatalogAnalysis} from './catalog-analysis.ts';
import type {CatalogAnalysis,ParsedCatalogAnalysis} from './catalog-analysis.ts';

type ScopeClause={categoryId:string;bankId?:string};
type Period={from?:string;through?:string};
type Request=
 |{mode:'expense_union';groups:ScopeClause[];excludedIds:string[];excludeDelivery:boolean;grouping?:'merchant'}
 |{mode:'merchant_profile';profile:string}
 |{mode:'counterparty_transfer';counterpartyId:string;direction:'in'|'out'}
 |{mode:'disabled_account';accountId:string}
 |{mode:'latest_communication';categoryId:string}
 |{mode:'approximate_purchase';amountFrom?:string;amountThrough?:string}
 |SpendingPlan|BudgetComparison|CatalogAnalysis|AggregateRead;
export type ScopedSelection={kind:'scoped_selection';period:Period}&Request;
export const directScopedModes=['expense_union','merchant_profile','counterparty_transfer','disabled_account','latest_communication','approximate_purchase'] as const;
type DirectMode=typeof directScopedModes[number];
export type DirectScopedRead=Extract<ScopedSelection,{mode:DirectMode}>;
export type ScopedSelectionSubject={kind:'scoped_selection';questionQuote:string};
type Parsed=
 |{mode:'expense_union';groups:{category:string;bank?:string}[];exclude?:string;excludeDelivery:boolean;period?:string}
 |{mode:'merchant_profile';merchant:string;period?:string}
 |{mode:'counterparty_transfer';party:string;direction:'in'|'out';period?:string}
 |{mode:'disabled_account';account:string;period?:string}
 |{mode:'latest_communication';period?:string}
 |{mode:'approximate_purchase';range?:[string,string];period?:string}
 |ParsedSpendingPlan|ParsedBudgetComparison|ParsedCatalogAnalysis|ParsedAggregate;
const quoted='"([^"\\r\\n]{1,160})"';
const tail='(?: ((?:за|с|в) .+))?$';
const clean=(s:string)=>foldSource(s).replace(/[.!?]+$/u,'').trimEnd();
const name=(s:string)=>s.replace(/^"|"$/gu,'');
const delivery='(?:доставок|доставки|доставку|доставки продуктов|доставок продуктов)';
export function parseScopedSelection(question:string):Parsed|null{
 const q=clean(question);if(q.length>1000)return null;
 const catalog=parseCatalogAnalysis(question);if(catalog)return catalog;
 const comparison=parseBudgetComparison(question);if(comparison)return comparison;
 const spending=parseSpendingPlan(question);if(spending)return spending;
 const aggregate=parseAggregateRead(question);if(aggregate)return aggregate;
 // A bounded list of correlated operands, with an optional shared exclusion.
 // Parse complete clauses; do not flatten the bank/category relation or
 // silently consume a third operand as part of a bank label.
 const unionPrefix=/^(?:покажи|посчитай|сумма) (?:расходы|расходов|траты) /u.exec(q);
 if(unionPrefix){
  let rest=q.slice(unionPrefix[0].length);
  const groups:{category:string;bank:string}[]=[];
  const operand=new RegExp('^(?:по )?категории '+quoted+' по ([\\p{L} -]{1,60}?)(?= и (?:по )?категории "|,? (?:кроме|исключая|без) | (?:за|с|в) |$)','u');
  while(groups.length<12){
   const match=operand.exec(rest);if(!match)break;
   groups.push({category:match[1]!,bank:match[2]!});rest=rest.slice(match[0].length);
   if(!/^ и (?:по )?категории "/u.test(rest))break;
   rest=rest.slice(3);
  }
  if(groups.length>=2){
   const exclusion=new RegExp('^,? (?:кроме|исключая|без) (?:категорию |категории )?'+quoted+'(?: ((?:за|с|в) .+))?$','u').exec(rest);
   const period=/^ ((?:за|с|в) .+)$/u.exec(rest);
   if(exclusion)return {mode:'expense_union',groups,exclude:exclusion[1]!,excludeDelivery:false,period:exclusion[2]};
   if(!rest||period)return {mode:'expense_union',groups,excludeDelivery:false,period:period?.[1]};
   return null;
  }
 }
 const naturalUnion=new RegExp('^(?:(?:покажи|посчитай) (?:расходы на )?)?продукты (т[ -]?банка|тинькофф) и транспорт (сбера|сбербанка),? (?:кроме|без) '+delivery+tail,'u').exec(q);
 if(naturalUnion)return {mode:'expense_union',groups:[{category:'продукты',bank:naturalUnion[1]!},{category:'транспорт',bank:naturalUnion[2]!}],excludeDelivery:true,period:naturalUnion[3]};
 const excluded=new RegExp('^(?:покажи|посчитай|найди) (?:расходы|траты) по категории '+quoted+',? (?:без|кроме|исключая) (?:категорию |категории )?'+quoted+tail,'u').exec(q);
 if(excluded)return {mode:'expense_union',groups:[{category:excluded[1]!}],exclude:excluded[2]!,excludeDelivery:false,period:excluded[3]};
 const food=new RegExp('^(?:покажи|посчитай|сколько потратил на|сколько ушло на) (?:расходы на |траты на )?продукты (?:без|кроме|исключая) '+delivery+tail,'u').exec(q);
 if(food)return {mode:'expense_union',groups:[{category:'продукты'}],excludeDelivery:true,period:food[1]};
 const profile=new RegExp('^(?:сколько (?:я )?потратил(?:а)? (?:в|во)|покажи расходы (?:в|во)|посчитай расходы (?:в|во)) ("[^"]+"|[\\p{L}\\p{N} ._-]{1,100}?) (?:с учетом разных написаний|со всеми подтвержденными вариантами названия|по подтвержденным вариантам названия|с учетом подтвержденных алиасов)'+tail,'u').exec(q);
 if(profile)return {mode:'merchant_profile',merchant:name(profile[1]!),period:profile[2]};
 const outgoing=new RegExp('^(?:сколько (?:я )?перевел(?:а)?|сколько (?:я )?переводил(?:а)?|покажи исходящие переводы|посчитай исходящие переводы) контрагенту ("[^"]+"|[\\p{L}\\p{N} -]{1,160}?)'+tail,'u').exec(q);
 if(outgoing)return {mode:'counterparty_transfer',party:name(outgoing[1]!),direction:'out',period:outgoing[2]};
 const incoming=new RegExp('^(?:покажи входящие переводы от|найди входящие переводы от|сколько входящих переводов от|посчитай входящие переводы от) (?:контрагента )?("[^"]+"|[\\p{L}\\p{N} -]{1,160}?)'+tail,'u').exec(q);
 if(incoming)return {mode:'counterparty_transfer',party:name(incoming[1]!),direction:'in',period:incoming[2]};
 const disabled=new RegExp('^(?:покажи|найди|посчитай|какие) расходы (?:попали )?на отключенный (?:от аналитики )?счет '+quoted+tail,'u').exec(q);
 if(disabled)return {mode:'disabled_account',account:disabled[1]!,period:disabled[2]};
 const latest=new RegExp('^(?:покажи|найди|выведи|перечисли) последние (?:пять|5) (?:оплат связи|платежей за связь|платежей по связи|списаний за связь)'+tail,'u').exec(q);
 if(latest)return {mode:'latest_communication',period:latest[1]};
 const approx=/^(?:найди|покажи) покупк[уи] (?:примерно на|около|приблизительно на) [\p{L}\d .,₽-]{1,120}(?: (?:в (?:начале|середине|конце)|за|с) [\p{L}\d -]{1,80})?$/u.exec(q);
 if(approx)return {mode:'approximate_purchase'};
 const explicit=/^(?:найди|покажи) покупки от ([\d ]+(?:[.,]\d{1,2})?) до ([\d ]+(?:[.,]\d{1,2})?) (?:рублей|рубля|₽) ((?:за|с|в) .+)$/u.exec(q);
 if(explicit)return {mode:'approximate_purchase',range:[explicit[1]!,explicit[2]!],period:explicit[3]};
 return null;
}
export function localScopedSelectionIntent(question:string):SimpleIntent|null{
 return parseScopedSelection(question)?{version:intentVersion,action:'explain',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},parameters:{subject:{kind:'scoped_selection',questionQuote:question.trim()}}}:null;
}
export function resolveScopedSelection(subject:ScopedSelectionSubject,env:Environment):ScopedSelection{
 if(clean(subject.questionQuote)!==clean(env.question))throw new TypeError('TASK_EVIDENCE_MISSING');
 const parsed=parseScopedSelection(env.question);if(!parsed)throw new TypeError('TASK_LEDGER_EVIDENCE_INVALID');
 if(parsed.mode==='merchant_threshold'||parsed.mode==='daily_without_largest'||parsed.mode==='cohort_refund_share'||parsed.mode==='other_transfer_frequency')return {kind:'scoped_selection',...resolveAggregateRead(parsed,env)};
 if(parsed.mode==='party_rename_history'||parsed.mode==='category_structure')return {kind:'scoped_selection',...resolveCatalogAnalysis(parsed,env)};
 if(parsed.mode==='budget_compare')return {kind:'scoped_selection',...resolveBudgetComparison(parsed,env)};
 if(parsed.mode==='spending_partition'||parsed.mode==='spending_target'||parsed.mode==='spending_alternatives'||parsed.mode==='spending_comparison')
  return {kind:'scoped_selection',...resolveSpendingPlan(parsed,env)};
 let period:Period={};
 if(parsed.period){if(!isExactPeriodLiteral(parsed.period,env.date))throw new TypeError('TASK_PERIOD_UNSUPPORTED');period=periodExpression(parsed.period,parsed.period,env.date);}
 return resolveDirectScopedRead(parsed,env,period);
}
export function resolveDirectScopedRead(parsed:Extract<Parsed,{mode:DirectMode}>,env:Environment,period:Period):DirectScopedRead{
 const category=(label:string,implicit=false)=>resolveOwnedCategory(label,env,implicit);
 const base={kind:'scoped_selection' as const,period};
 if(parsed.mode==='expense_union'){
  const groups=parsed.groups.map(g=>{
   const categoryId=category(g.category),bankId=g.bank?literalReadFilter('bank',g.bank)?.bankId:undefined;
   if(g.bank&&!bankId)throw new TypeError('TASK_ENTITY_MISSING');
   return {categoryId,...(bankId?{bankId}:{})};
  });
  const excludedIds=parsed.exclude?[category(parsed.exclude)]:[];
  if(parsed.excludeDelivery){
   // The canonical category labels come from the approved category tree.
   // Preserve the actual owner's IDs; ambiguous duplicates require selection.
   for(const label of ['доставка продуктов','доставка готовой еды']){
    const matches=env.catalog.categories.filter(c=>foldSource(c.name)===label&&['expense','both'].includes(c.role));
    if(matches.length>1)throw new TypeError('TASK_ENTITY_AMBIGUOUS');
    if(matches[0])excludedIds.push(matches[0].id);
   }
  }
  return {...base,mode:parsed.mode,groups,excludedIds,excludeDelivery:parsed.excludeDelivery};
 }
 if(parsed.mode==='merchant_profile'){
  const e=recognizeCatalogEvidence({merchantText:parsed.merchant,description:''});
  if(e.status!=='recognized'||e.provisional)throw new TypeError('TASK_ENTITY_MISSING');
  return {...base,mode:parsed.mode,profile:canonicalCatalogName(e.entry.name)};
 }
 if(parsed.mode==='counterparty_transfer'){
  const names=env.catalog.counterparties.map(c=>c.name);
  // An employer is an actual named counterparty, not a guessed source of income.
  const label=parsed.party==='работодателя'?'работодатель':parsed.party;
  const candidates=names.flatMap((n,i)=>foldSource(n)===foldSource(label)?[i]:[]);
  const i=candidates.length===1?candidates[0]!:sourceNameIndex('counterparties',parsed.party,env.question,names);
  return {...base,mode:parsed.mode,counterpartyId:env.catalog.counterparties[i]!.id,direction:parsed.direction};
 }
 if(parsed.mode==='disabled_account'){
  const a=env.catalog.accounts[sourceNameIndex('accounts',parsed.account,env.question,env.catalog.accounts.map(x=>x.name))]!;
  return {...base,mode:parsed.mode,accountId:a.id};
 }
 if(parsed.mode==='latest_communication')return {...base,mode:parsed.mode,categoryId:category('Связь и интернет',true)};
 if(!parsed.range)return {...base,mode:parsed.mode};
 const amountFrom=calculatorRublesMinor(parsed.range[0].replace(/\s/gu,'')),amountThrough=calculatorRublesMinor(parsed.range[1].replace(/\s/gu,''));
 if(BigInt(amountFrom)>BigInt(amountThrough))throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');
 return {...base,mode:parsed.mode,amountFrom,amountThrough};
}

export function resolveOwnedCategory(label:string,env:Environment,implicit=false){
  const categories=env.catalog.categories;
  const names=label.includes('/')?categories.map(c=>c.parentId?(categories.find(p=>p.id===c.parentId)?.name??'')+' / '+c.name:c.name):categories.map(c=>c.name);
  const index=implicit?names.map(foldSource).flatMap((n,i)=>n===foldSource(label)?[i]:[]):[sourceNameIndex('categories',label,env.question,names)];
  if(index.length!==1)throw new TypeError(index.length?'TASK_ENTITY_AMBIGUOUS':'TASK_ENTITY_MISSING');
  const c=categories[index[0]!]!;
  if(!['expense','both'].includes(c.role)||('hidden'in c&&c.hidden===true))throw new TypeError('TASK_ENTITY_MISSING');
  return c.id;
}

export type ExpenseUnion=Extract<ScopedSelection,{mode:'expense_union'}>;
/** Only resolved server-owned IDs are checkpointed. */
export type SpendingPartition=Extract<ScopedSelection,{mode:'spending_partition'}>;
export type SpendingSavings=Extract<ScopedSelection,{mode:'spending_target'|'spending_alternatives'}>;
export type ContextualScopedRead=ExpenseUnion|SpendingPartition|SpendingSavings;
export type CohortSelection=Extract<ScopedSelection,{mode:'cohort_refund_share'}>;
export type ScopedReadContext<T extends ContextualScopedRead|CohortSelection=ContextualScopedRead>={request:T;generation:string;accessRevision:string;dataRevision:string;globalKey:string;timezone?:string|null};
export type SavedScopedReadContext=ScopedReadContext<ContextualScopedRead|CohortSelection>;
export type ScopedUnionContext=ScopedReadContext<ExpenseUnion>;
export function isCohortContext(context:SavedScopedReadContext):context is ScopedReadContext<CohortSelection>{return context.request.mode==='cohort_refund_share';}
export function isOrdinaryScopedContext(context:SavedScopedReadContext):context is ScopedReadContext{return context.request.mode!=='cohort_refund_share';}
export function cohortEditSignal(question:string){
 const q=foldSource(question);
 return /замен|измени|поменя|смени|передвин|сдвин|теперь|пересчита|остав|сохрани/u.test(q)&&/покуп|возврат|когорт|окно/u.test(q);
}
export function isContextualScopedRead(request:ScopedSelection):request is ContextualScopedRead{return request.mode==='expense_union'||request.mode==='spending_partition'||request.mode==='spending_target'||request.mode==='spending_alternatives';}
export type ScopedUnionPatch={kind:'add'|'remove';category:string;bank:string}|{kind:'clear_delivery'}|{kind:'clear_exclusion'}|{kind:'merchant'}|{kind:'period';period:string};
export function scopedUnionPatch(question:string,date?:string,previous:Period={}):ScopedUnionPatch|null{
 const q=clean(question);
 const pair=/^(?:(?:а )?еще |а |теперь )?(добавь|убери|исключи) (?:расходы по категории |категорию |категории )?("[^"\r\n]{1,160}"|[\p{L}\p{N} -]{1,160}?) (?:в|по) ([\p{L} -]{1,60})$/u.exec(q);
 if(pair&&literalReadFilter('bank',pair[3]!)?.bankId)return {kind:pair[1]==='добавь'?'add':'remove',category:name(pair[2]!),bank:pair[3]!};
 if(/^(?:убери|сними|отмени) исключение доставк[иу]$|^доставку теперь тоже учитывай$|^(?:теперь )?учитывай (?:и )?доставку$/u.test(q))return {kind:'clear_delivery'};
 if(/^(?:убери|сними|отмени) (?:общее )?исключение$/u.test(q))return {kind:'clear_exclusion'};
 if(/^(?:(?:а )?теперь |а )?(?:разбей|разложи|покажи) (?:это |тот же итог )?по магазинам$/u.test(q))return {kind:'merchant'};
 const period=/^(?:(?:а )?теперь |а |и )?(за .+|с .+|в .+)$/u.exec(q);
 return period&&date&&isExactPeriodLiteral(period[1]!,date,previous)?{kind:'period',period:period[1]!}:null;
}
export function newScopedReadContext<T extends ContextualScopedRead|CohortSelection>(request:T,env:Environment):ScopedReadContext<T>{
 const through=request.period.through??env.global.filter.through??env.date;
 return {request:{...structuredClone(request),period:{from:request.period.from??env.global.filter.from,through:through>env.date?env.date:through}} as T,generation:env.scope.generation,accessRevision:env.accessRevision,dataRevision:env.dataRevision,globalKey:canonicalGlobal(env.global),...(request.mode==='cohort_refund_share'?{timezone:env.timezone??null}:{})};
}
export function newScopedUnionContext(request:ExpenseUnion,env:Environment):ScopedUnionContext{return newScopedReadContext(request,env);}
function assertScopedContext(context:SavedScopedReadContext,env:Environment){
 if(context.generation!==env.scope.generation||context.accessRevision!==env.accessRevision||context.dataRevision!==env.dataRevision||context.globalKey!==canonicalGlobal(env.global))throw new TypeError('TASK_SCOPED_UNION_STALE');
}
export function applyScopedCohortEdit(context:ScopedReadContext<CohortSelection>,subject:CohortEditSubject,env:Environment):CohortSelection{
 assertScopedContext(context,env);
 if(context.timezone!==(env.timezone??null)||!cohortEditSignal(env.question))throw new TypeError('TASK_COMPOSITION_CONTEXT_CHANGED');
 return {kind:'scoped_selection',...resolveCohortEdit(subject,context.request,env)};
}
export function applyScopedUnionPatch(context:ScopedReadContext,patch:ScopedUnionPatch,env:Environment):ExpenseUnion{
 assertScopedContext(context,env);
 if(context.request.mode!=='expense_union')throw new TypeError('TASK_SCOPED_UNION_CONFLICT');
 const request=structuredClone(context.request);
 if(patch.kind==='add'||patch.kind==='remove'){
  const categoryId=resolveOwnedCategory(patch.category,env),bankId=literalReadFilter('bank',patch.bank)?.bankId;
  if(!bankId)throw new TypeError('TASK_ENTITY_MISSING');
  const same=(g:ScopeClause)=>g.categoryId===categoryId&&g.bankId===bankId;
  if(patch.kind==='add'){
   if(!request.groups.some(same)){if(request.groups.length>=12)throw new TypeError('TASK_SCOPED_UNION_LIMIT');request.groups.push({categoryId,bankId});}
  }else{
   if(!request.groups.some(same)||request.groups.filter(g=>!same(g)).length===0)throw new TypeError('TASK_SCOPED_UNION_CONFLICT');
   request.groups=request.groups.filter(g=>!same(g));
  }
 }else if(patch.kind==='clear_delivery'){
  const deliveryIds=new Set(env.catalog.categories.filter(c=>['доставка продуктов','доставка готовой еды'].includes(foldSource(c.name))).map(c=>c.id));
  if(!request.excludeDelivery&&!request.excludedIds.some(id=>deliveryIds.has(id)))throw new TypeError('TASK_SCOPED_UNION_CONFLICT');
  request.excludeDelivery=false;request.excludedIds=request.excludedIds.filter(id=>!deliveryIds.has(id));
 }else if(patch.kind==='clear_exclusion'){
  request.excludeDelivery=false;request.excludedIds=[];
 }else if(patch.kind==='merchant')request.grouping='merchant';
 else if(patch.kind==='period'){
  if(!isExactPeriodLiteral(patch.period,env.date,request.period))throw new TypeError('TASK_PERIOD_UNSUPPORTED');
  const period=periodExpression(patch.period,env.question,env.date,request.period);
  if(!period.from||!period.through||period.from>env.date)throw new TypeError('TASK_PERIOD_UNSUPPORTED');
  request.period={from:period.from,through:period.through>env.date?env.date:period.through};
 }
 return request;
}

type PartitionGroup='first'|'second'|'unknown';
type PartitionPatch={kind:'partition_assign';label:string;group:PartitionGroup;partition?:'necessity'|'purpose'}|{kind:'partition_view';group:PartitionGroup;partition?:'necessity'|'purpose'}|{kind:'partition_all'}|{kind:'partition_read_only'};
type SavingsPatch={kind:'savings_percent';index:0|1;percent:number}|{kind:'savings_combine'}|{kind:'savings_separate'}|{kind:'savings_target';targetRubles:string}|{kind:'savings_goal';goal:SavingsGoalProjection}|{kind:'savings_clear_bonus'};
export type ScopedReadPatch=ScopedUnionPatch|PartitionPatch|SavingsPatch;
function partitionGroup(word:string):{group:PartitionGroup;partition?:'necessity'|'purpose'}|null{
 if(/^обязательн/u.test(word))return {group:'first',partition:'necessity'};
 if(/^необязательн/u.test(word))return {group:'second',partition:'necessity'};
 if(/^рабочи/u.test(word))return {group:'first',partition:'purpose'};
 if(/^личн/u.test(word))return {group:'second',partition:'purpose'};
 if(/^неопределенн/u.test(word))return {group:'unknown'};
 return null;
}
export function scopedReadPatch(question:string,context:ScopedReadContext,date:string):ScopedReadPatch|null{
 const request=context.request;
 if(request.mode==='expense_union')return scopedUnionPatch(question,date,request.period);
 const q=clean(question);
 if(request.mode==='spending_target'||request.mode==='spending_alternatives'){
  if(request.mode==='spending_target'){
   const target=/^(?:а )?теперь цель экономии ([\d ]+(?:[.,]\d{1,2})?) (?:рублей|рубля|₽) (?:в месяц|ежемесячно)$/u.exec(q);
   if(target)return {kind:'savings_target',targetRubles:target[1]!.replace(/\s/gu,'')};
  }else{
   const pct=/^(?:а )?теперь (?:первый|второй) вариант (?:на )?(\d{1,3}(?:[.,]\d{1,2})?)\s*%$/u.exec(q);
   if(pct){const percent=Number(pct[1]!.replace(',','.'));if(percent<=100)return {kind:'savings_percent',index:q.includes('первый')?0:1,percent};return null;}
   if(/^(?:а )?(?:сложи|объедини) (?:обе |общую )?экономию(?:,? если можно)?$/u.test(q))return {kind:'savings_combine'};
   if(/^(?:а )?(?:покажи|сравни) (?:эти |обе )?альтернативы отдельно$/u.test(q))return {kind:'savings_separate'};
   const goal=/^(?:с учетом (?:этой |общей )?экономии )?(?:рассчитай|посчитай) накопление на цель: цель ([\d ]+(?:[.,]\d{1,2})?) рублей; начальная сумма ([\d ]+(?:[.,]\d{1,2})?) рублей; ставка (\d{1,3}(?:[.,]\d{1,2})?)%; срок (\d{1,3}) месяцев(?:; премия в конце месяца (\d{1,3}): ([\d ]+(?:[.,]\d{1,2})?) рублей)?$/u.exec(q);
   if(goal){
    const money=(v:string)=>v.replace(/\s/gu,'').replace(',','.');
    const months=Number(goal[4]),month=Number(goal[5]);
    if(months<1||months>600||Number(goal[3]!.replace(',','.'))>100||goal[5]&&(month<1||month>months))return null;
    return {kind:'savings_goal',goal:{targetRubles:money(goal[1]!),initialRubles:money(goal[2]!),annualRatePercent:money(goal[3]!),months,additions:goal[5]?[{month,amountRubles:money(goal[6]!)}]:[]}};
   }
   if(/^(?:а )?премию (?:пока )?не учитывай$/u.test(q))return {kind:'savings_clear_bonus'};
  }
  const period=scopedUnionPatch(question,date,request.period);return period?.kind==='period'?period:null;
 }
 const assign=/^(?:(?:а )?теперь )?(?:"([^"\r\n]{1,160})"|([\p{L}\p{N} -]{1,160}?)) считай (обязательн\p{L}*|необязательн\p{L}*|рабочи\p{L}*|личн\p{L}*|неопределенн\p{L}*)(?: для меня)?$/u.exec(q);
 const target=assign?partitionGroup(assign[3]!):null;
 if(assign&&target)return {kind:'partition_assign',label:assign[1]??assign[2]!,...target};
 const show=/^(?:(?:а )?теперь )?(?:покажи|выведи) (?:теперь )?только (обязательные|необязательные|рабочие|личные|неопределенные)(?: расходы| траты)?$/u.exec(q),view=show?partitionGroup(show[1]!):null;
 if(view)return {kind:'partition_view',...view};
 if(/^(?:теперь )?(?:покажи|выведи) (?:снова )?все группы$/u.test(q))return {kind:'partition_all'};
 if(/^(?:нет,? )?(?:категории в приложении не меняй|не меняй категории в приложении|ничего не сохраняй)$/u.test(q))return {kind:'partition_read_only'};
 const period=scopedUnionPatch(question,date,request.period);return period?.kind==='period'?period:null;
}
export function applyScopedReadPatch(context:ScopedReadContext,patch:ScopedReadPatch,env:Environment):ContextualScopedRead{
 assertScopedContext(context,env);
 if(context.request.mode==='expense_union'){
  if(!['add','remove','clear_delivery','clear_exclusion','merchant','period'].includes(patch.kind))throw new TypeError('TASK_SCOPED_UNION_CONFLICT');
  return applyScopedUnionPatch(context,patch as ScopedUnionPatch,env);
 }
 const request=structuredClone(context.request);
 if(request.mode==='spending_target'||request.mode==='spending_alternatives'){
  if(patch.kind==='period'){
   const p=periodExpression(patch.period,env.question,env.date,request.period);
   if(!p.from||!p.through||p.through>=env.date)throw new TypeError('TASK_PERIOD_UNSUPPORTED');
   request.period={from:p.from,through:p.through};
  }else if(request.mode==='spending_target'&&patch.kind==='savings_target'){
   let minor:string;try{minor=calculatorRublesMinor(patch.targetRubles);}catch{throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');}
   if(BigInt(minor)<=0n)throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');request.targetMinor=minor;
  }else if(request.mode==='spending_alternatives'){
   if(patch.kind==='savings_percent')request.percents[patch.index]=patch.percent;
   else if(patch.kind==='savings_combine')request.combine=true;
   else if(patch.kind==='savings_separate'){delete request.combine;delete request.goal;}
   else if(patch.kind==='savings_goal'){
    if(!request.combine)throw new TypeError('TASK_SCOPED_UNION_CONFLICT');
    try{if(BigInt(calculatorRublesMinor(patch.goal.targetRubles))<=0n)throw Error();calculatorRublesMinor(patch.goal.initialRubles);for(const entry of patch.goal.additions)calculatorRublesMinor(entry.amountRubles);}catch{throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');}
    request.goal=patch.goal;
   }
   else if(patch.kind==='savings_clear_bonus'){if(!request.goal)throw new TypeError('TASK_SCOPED_UNION_CONFLICT');request.goal.additions=[];}
   else throw new TypeError('TASK_SCOPED_UNION_CONFLICT');
  }else throw new TypeError('TASK_SCOPED_UNION_CONFLICT');
  return request;
 }
 if(patch.kind==='partition_assign'||patch.kind==='partition_view'){
  if(patch.partition&&patch.partition!==request.partition)throw new TypeError('TASK_SCOPED_UNION_CONFLICT');
  if(patch.kind==='partition_assign'){
   const categoryId=resolveOwnedCategory(patch.label,env);
   const overrides=(request.overrides??[]).filter(o=>o.categoryId!==categoryId);
   if(overrides.length>=50)throw new TypeError('TASK_SCOPED_UNION_LIMIT');
   request.overrides=[...overrides,{categoryId,group:patch.group}];
   if(request.method!=='explicit')request.method='mixed';
   delete request.view;
  }else request.view=patch.group;
 }else if(patch.kind==='partition_all')delete request.view;
 else if(patch.kind==='period'){
  if(!isExactPeriodLiteral(patch.period,env.date,request.period))throw new TypeError('TASK_PERIOD_UNSUPPORTED');
  const p=periodExpression(patch.period,env.question,env.date,request.period);
  if(!p.from||!p.through||p.from>env.date)throw new TypeError('TASK_PERIOD_UNSUPPORTED');
  request.period={from:p.from,through:p.through>env.date?env.date:p.through};
 }else if(patch.kind!=='partition_read_only')throw new TypeError('TASK_SCOPED_UNION_CONFLICT');
 return request;
}
