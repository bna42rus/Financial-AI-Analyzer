/** Read-only, exact scoped terminal-part union. A parent matching two
 * clauses contributes each selected terminal portion only once. */
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {createOperationSelector,operationPartMatches,temporalInformationKnown} from '../../../packages/finance-core/src/operations.ts';
import type {OperationsCatalog,OperationRow,OperationsFilter} from '../../../packages/finance-core/src/operations.ts';
import {metricAmount} from '../../../packages/finance-core/src/metrics.ts';
import type {Metric} from '../../../packages/finance-core/src/metrics.ts';
import {recognizeCatalogEvidence,canonicalCatalogName} from '../../../packages/finance-core/src/catalog-evidence.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
import type {ScopedSelection} from '../../../packages/analyzer/src/next/scoped-selection.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import {spendingPlan} from './analyzer-next-spending-plans.ts';
import {isAggregateRead} from '../../../packages/analyzer/src/next/aggregate-read.ts';
import {aggregateRead} from './analyzer-next-aggregate-read.ts';
import type {SpecializedResult} from '../../../packages/analyzer/src/next/specialized-read.ts';
const money=(n:bigint)=>factDisplay(n.toString(),'money');
const say=(text:string,dependencyIds:string[]=[],scopedContextAccepted?:true,values?:Record<string,string>):SpecializedResult&{dependencyIds:string[];scopedContextAccepted?:true}=>({text,dependencyIds:[...new Set(dependencyIds)],...(scopedContextAccepted?{scopedContextAccepted}:{}),...(values?{values}:{unavailable:true})});
export function scopedSelection(input:ScopedSelection,env:Environment,dataset:{catalog:OperationsCatalog;rows:OperationRow[];links?:readonly {id:string;kind:string;source_id:string;target_id:string}[];activeLinkIds?:ReadonlySet<string>}){
 if(isAggregateRead(input))return aggregateRead(input,env,dataset);
 if(input.mode==='budget_compare')throw new TypeError('BUDGET_EVIDENCE_REQUIRED');
 if(input.mode==='party_rename_history'||input.mode==='category_structure')throw new TypeError('CATALOG_EVIDENCE_REQUIRED');
 if(input.mode==='spending_partition'||input.mode==='spending_target'||input.mode==='spending_alternatives'||input.mode==='spending_comparison')return spendingPlan(input,env,dataset);
 const global=env.global.filter;
 if(input.mode==='approximate_purchase'&&(input.amountFrom===undefined||input.amountThrough===undefined||!(input.period.from??global.from)||!(input.period.through??global.through)))return say('Уточните допустимый диапазон суммы и точные даты поиска (включая год). Укажите обе границы суммы и периода. Автоматический допуск не выбран; совпадения пока не искал.');
 const metric:Metric=input.mode==='counterparty_transfer'?(input.direction==='in'?'transfers_in':'transfers_out'):input.mode==='latest_communication'||input.mode==='approximate_purchase'?'gross_expenses':'expenses';
 if(global.metric&&global.metric!==metric)return say('Снимите несовместимый фильтр показателя; область поиска не расширена.');
 if(global.calendarBasis==='posted'||global.postedFrom||global.postedThrough)return say('Для этой выборки выберите даты операций; даты проводки не подменены.');
 const through=input.period.through??global.through??env.date;
 const filter:OperationsFilter={...global,...input.period,through:through>env.date?env.date:through,metric};
 if(filter.from&&filter.from>filter.through!)return say('Выбранный период ещё не наступил.');
 const accounts=new Map(dataset.catalog.accounts.map(a=>[a.id,a])),categories=new Map(dataset.catalog.categories.map(c=>[c.id,c]));
 const label=(id:string)=>sanitizeText(categories.get(id)?.name??'Категория');
 const party=(id:string)=>sanitizeText(dataset.catalog.counterparties.find(c=>c.id===id)?.name??'Контрагент');
 if(input.mode==='disabled_account'){
  const a=accounts.get(input.accountId);
  if(!a||a.analyticsEnabled||a.mergedIntoId)return say('Выбранный счёт не подтверждён как отключённый от аналитики. Настройки не изменены.');
  if(filter.accountIds&&!filter.accountIds.includes(input.accountId))return say('Отключённый счёт вне выбранной области. Фильтры и настройки счёта сохранены.');
  if(filter.inclusion==='included')return say('Снимите фильтр включённых операций, чтобы увидеть исключённые части. Настройки счёта не изменены.');
  filter.inclusion='excluded';filter.includeExcluded=true;
 }
 const source=createOperationSelector(dataset.rows,dataset.catalog)(filter);
 const rows=source.filter(row=>temporalInformationKnown(row,filter));
 const profile=(row:OperationRow)=>recognizeCatalogEvidence({merchantText:row.classification.merchant.value,description:row.description??'',bankCategory:row.bankCategory});
 let exclusions=0n,uncertain=0,knownExcluded=0;
 const results:{row:OperationRow;amount:bigint}[]=[];
 for(const row of rows){
  if(input.mode==='disabled_account'&&row.accountId!==input.accountId)continue;
  if(input.mode==='counterparty_transfer'&&row.classification.counterparty.value!==input.counterpartyId)continue;
  if(input.mode==='merchant_profile'){
   const evidence=profile(row);
   if(evidence.status!=='recognized'||evidence.provisional||canonicalCatalogName(evidence.entry.name)!==input.profile){if(evidence.status==='conflict'||evidence.status==='needs_context')uncertain++;continue;}
  }
  if(input.mode==='approximate_purchase'&&(row.classification.kind.value!=='purchase'||(-BigInt(row.amountMinor))<BigInt(input.amountFrom!)||(-BigInt(row.amountMinor))>BigInt(input.amountThrough!)))continue;
  if(input.mode==='latest_communication'&&row.reviewReasons.some(r=>['possible_duplicate','category_conflict','low_category_confidence','category_not_defined','unresolved_role'].includes(r)))continue;
  let amount=0n,matched=false;
  for(const p of row.parts){
   if(!operationPartMatches(p,row,filter)||(!p.included&&!filter.includeExcluded))continue;
   const belongs=(id:string)=>p.categoryId===id||p.subcategoryId===id;
   if(input.mode==='latest_communication'&&!belongs(input.categoryId))continue;
   if(input.mode==='expense_union'){
    if(!input.groups.some(g=>belongs(g.categoryId)&&(!g.bankId||accounts.get(row.accountId)?.bankId===g.bankId)))continue;
    const value=metricAmount(metric,p,row);
    const e=input.excludeDelivery?profile(row):null;
    const deliveryProfile=e?.status==='recognized'&&!e.provisional&&(e.entry.delivery===true||e.target==='grocery_delivery'||e.target==='meal_delivery');
    const confirmedDelivery=deliveryProfile&&row.parts.length===1;
    if(deliveryProfile&&!confirmedDelivery&&!input.excludedIds.some(belongs))uncertain++;
    if(input.excludedIds.some(belongs)||confirmedDelivery){exclusions+=value;knownExcluded++;continue;}
    if(input.excludeDelivery&&e&&(e.status==='conflict'||e.status==='needs_context'))uncertain++;
   }
   amount+=metricAmount(metric,p,row);matched=true;
  }
  if(matched)results.push({row,amount});
 }
 const selected=input.mode==='latest_communication'?[...results].reverse().slice(0,5):results;
 const total=selected.reduce((n,r)=>n+r.amount,0n);
 const byMerchant=new Map<string,bigint>();
 if(input.mode==='expense_union'&&input.grouping==='merchant')for(const {row,amount} of selected){
  const merchant=row.classification.merchant.value?.trim()||'Без названия';
  byMerchant.set(merchant,(byMerchant.get(merchant)??0n)+amount);
 }
 if(byMerchant.size&&[...byMerchant.values()].reduce((a,b)=>a+b,0n)!==total)throw new TypeError('LEDGER_PARTITION_MISMATCH');
 const merchantDetail=byMerchant.size?'По магазинам: '+[...byMerchant].sort((a,b)=>a[1]>b[1]?-1:a[1]<b[1]?1:a[0].localeCompare(b[0],'ru')).slice(0,20).map(([m,v])=>sanitizeText(m)+': '+money(v)).join('; ')+'. '+(byMerchant.size>20?'Первые 20 из '+byMerchant.size+' групп; итог по всем. ':''):'';
 const detail=selected.slice(0,20).map(({row,amount})=>operationDay(row.date)+' '+sanitizeText(row.classification.merchant.value||'Без названия')+': '+money(amount)).join('; ');
 const prefix=input.mode==='expense_union'?'Объединённая выборка: '+input.groups.map(g=>label(g.categoryId)+(g.bankId?' / '+g.bankId:'')).join(' ИЛИ ')+'. Исключённые выбранные части: '+money(exclusions)+', частей '+knownExcluded+'. '+(input.excludeDelivery?'Исключена подтверждённая по категории или профилю доставка. Для остальных способ получения не подтверждён. ':'')+'Каждая выбранная часть учитывается один раз. ':
  input.mode==='merchant_profile'?'Подтверждённый профиль «'+sanitizeText(input.profile)+'». Использованы признанные варианты названия, не поиск по подстроке. ':
  input.mode==='counterparty_transfer'?(input.direction==='in'?'Входящие':'Исходящие')+' переводы, контрагент «'+party(input.counterpartyId)+'». Только сохранённая карточка и направление перевода; назначение денег не предполагаю. ':
  input.mode==='disabled_account'?'Отключённый счёт «'+sanitizeText(accounts.get(input.accountId)!.name)+'». Показаны исключённые расходные части; настройки счёта не изменены. ':
  input.mode==='latest_communication'?'Последние '+selected.length+' оплат связи по дате операции, максимум 5. Всего подходящих операций: '+results.length+'. ':
  'Покупки в явно указанном диапазоне '+money(BigInt(input.amountFrom!))+' — '+money(BigInt(input.amountThrough!))+'. ';
 const values={selection_count:String(selected.length),...(rows.length&&source.length===rows.length?{selection_total:total.toString()}:{})};
 return say(prefix+'Период: '+(filter.from??'с начала доступной истории')+' — '+filter.through+'. Операций: '+selected.length+'. Сумма: '+money(total)+'. '+merchantDetail+(detail?'Операции: '+detail+'.':'Совпадений нет.')+(selected.length>20?' Показаны первые 20; итог рассчитан по всем.':'')+(uncertain?' Есть неоднозначные сведения о получателях или способе покупки: '+uncertain+'.':'')+(source.length!==rows.length?' Операции с неподтверждённой датой не включены.':'')+' Расчёт по сохранённой истории; полнота выписок не подтверждена. Никаких изменений не сделано.',selected.map(r=>r.row.id),input.mode==='expense_union'?true:undefined,values);
}
