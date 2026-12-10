/** Closed whole-question grammar for correlated scopes. Literal user labels
 * are resolved only against the authenticated current catalog. No model IDs. */
import {foldSource,sourceNameIndex} from './source-literals.ts';
import {isExactPeriodLiteral,periodExpression} from './period.ts';
import {literalReadFilter} from './read-filters.ts';
import {calculatorRublesMinor} from '../calculators.ts';
import {recognizeCatalogEvidence,canonicalCatalogName} from '../../../finance-core/src/catalog-evidence.ts';
import type {Environment} from './tasks.ts';
import {intentVersion} from './intent.ts';
import type {SimpleIntent} from './intent.ts';
import {parseSpendingPlan,resolveSpendingPlan} from './spending-plans.ts';
import type {SpendingPlan,ParsedSpendingPlan} from './spending-plans.ts';
import {parseBudgetComparison,resolveBudgetComparison} from './budget-decisions.ts';
import type {BudgetComparison,ParsedBudgetComparison} from './budget-decisions.ts';
import {parseCatalogAnalysis,resolveCatalogAnalysis} from './catalog-analysis.ts';
import type {CatalogAnalysis,ParsedCatalogAnalysis} from './catalog-analysis.ts';

type ScopeClause={categoryId:string;bankId?:string};
type Period={from?:string;through?:string};
type Request=
 |{mode:'expense_union';groups:ScopeClause[];excludedIds:string[];excludeDelivery:boolean}
 |{mode:'merchant_profile';profile:string}
 |{mode:'counterparty_transfer';counterpartyId:string;direction:'in'|'out'}
 |{mode:'disabled_account';accountId:string}
 |{mode:'latest_communication';categoryId:string}
 |{mode:'approximate_purchase';amountFrom?:string;amountThrough?:string}
 |SpendingPlan|BudgetComparison|CatalogAnalysis;
export type ScopedSelection={kind:'scoped_selection';period:Period}&Request;
export type ScopedSelectionSubject={kind:'scoped_selection';questionQuote:string};
type Parsed=
 |{mode:'expense_union';groups:{category:string;bank?:string}[];exclude?:string;excludeDelivery:boolean;period?:string}
 |{mode:'merchant_profile';merchant:string;period?:string}
 |{mode:'counterparty_transfer';party:string;direction:'in'|'out';period?:string}
 |{mode:'disabled_account';account:string;period?:string}
 |{mode:'latest_communication';period?:string}
 |{mode:'approximate_purchase';range?:[string,string];period?:string}
 |ParsedSpendingPlan|ParsedBudgetComparison|ParsedCatalogAnalysis;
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
 // Two correlated operands; the exclusion applies to both. The explicit
 // quote form also supports arbitrary owner categories, not just food/taxi.
 const union=new RegExp('^(?:покажи|посчитай|сумма) (?:расходы|расходов|траты) по категории '+quoted+' по ([\\p{L} -]+?) и (?:по )?категории '+quoted+' по ([\\p{L} -]+?),? (?:кроме|исключая) (?:категорию |категории )?'+quoted+tail,'u').exec(q);
 if(union)return {mode:'expense_union',groups:[{category:union[1]!,bank:union[2]!},{category:union[3]!,bank:union[4]!}],exclude:union[5]!,excludeDelivery:false,period:union[6]};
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
 if(parsed.mode==='party_rename_history'||parsed.mode==='category_structure')return {kind:'scoped_selection',...resolveCatalogAnalysis(parsed,env)};
 if(parsed.mode==='budget_compare')return {kind:'scoped_selection',...resolveBudgetComparison(parsed,env)};
 if(parsed.mode==='spending_partition'||parsed.mode==='spending_target'||parsed.mode==='spending_alternatives'||parsed.mode==='spending_comparison')
  return {kind:'scoped_selection',...resolveSpendingPlan(parsed,env)};
 let period:Period={};
 if(parsed.period){if(!isExactPeriodLiteral(parsed.period,env.date))throw new TypeError('TASK_PERIOD_UNSUPPORTED');period=periodExpression(parsed.period,parsed.period,env.date);}
 const category=(label:string,implicit=false)=>{
  const categories=env.catalog.categories;
  const names=label.includes('/')?categories.map(c=>c.parentId?(categories.find(p=>p.id===c.parentId)?.name??'')+' / '+c.name:c.name):categories.map(c=>c.name);
  const index=implicit?names.map(foldSource).flatMap((n,i)=>n===foldSource(label)?[i]:[]):[sourceNameIndex('categories',label,env.question,names)];
  if(index.length!==1)throw new TypeError(index.length?'TASK_ENTITY_AMBIGUOUS':'TASK_ENTITY_MISSING');
  const c=categories[index[0]!]!;
  if(!['expense','both'].includes(c.role)||('hidden'in c&&c.hidden===true))throw new TypeError('TASK_ENTITY_MISSING');
  return c.id;
 };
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
  const candidates=names.flatMap((n,i)=>foldSource(n)===label?[i]:[]);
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
