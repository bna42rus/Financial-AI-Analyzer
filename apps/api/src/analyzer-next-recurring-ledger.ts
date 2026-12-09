/** Read-only recurring audit, reusing canonical parts and the shared stream detector. */
import {createOperationSelector,operationPartMatches,temporalInformationKnown} from '../../../packages/finance-core/src/operations.ts';
import type {OperationsFilter} from '../../../packages/finance-core/src/operations.ts';
import {metricAmount} from '../../../packages/finance-core/src/metrics.ts';
import {recurringObservations,recurringCategoryTypes} from '../../../packages/analyzer/src/analysis.ts';
import {detectRecurringFlows} from '../../../packages/analyzer/src/recurring-flows.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
import type {PurchasePeriod} from '../../../packages/analyzer/src/next/purchase-analytics.ts';
import type {Dataset} from './analyzer-next-purchase-analysis.ts';
const modes=['recurring_increases','recurring_close_debits','subscription_check','recurring_next','utility_subscription_split'] as const;
type Mode=typeof modes[number];
export function isRecurringLedgerMode(mode:string):mode is Mode{return (modes as readonly string[]).includes(mode);}
const money=(n:bigint|string)=>factDisplay(String(n),'money');
const say=(text:string,ids:Iterable<string>=[])=>({text,dependencyIds:[...new Set(ids)]});
export function recurringLedgerAnalytics(mode:Mode,period:PurchasePeriod,global:OperationsFilter,dataset:Dataset){
 const prefix=period.from+' — '+period.through+'. ';
 const metric=mode==='utility_subscription_split'?'expenses':'gross_expenses';
 if(global.metric&&global.metric!==metric)return say(prefix+'Снимите несовместимый фильтр показателя; область не расширена.');
 if(global.calendarBasis==='posted')return say(prefix+'Для этой проверки выберите даты операций.');
 const asOf=dataset.evidence?.asOf;
 if(!asOf&&mode==='recurring_next')return say(prefix+'Дата расчёта не подтверждена; следующую дату не прогнозирую.');
 const end=asOf&&asOf<period.through?asOf:period.through;
 if(end<period.from)return say(prefix+'Период ещё не наступил.');
 const filter={...global,from:period.from,through:end,metric} as OperationsFilter;
 const rows=createOperationSelector(dataset.rows,dataset.catalog)(filter).filter(row=>temporalInformationKnown(row,filter));
 const note=' Расчёт по сохранённым данным; полнота истории не подтверждена.'+(end<period.through?' Будущие даты не учтены.':'');
 if(mode==='utility_subscription_split'){
  const types=recurringCategoryTypes(dataset.catalog),sums={utilities:0n,subscriptions:0n,other:0n,unknown:0n};
  for(const row of rows)for(const p of row.parts){
   if(!operationPartMatches(p,row,filter)||(!p.included&&!filter.includeExcluded))continue;
   const parent=types.get(p.categoryId??''),leaf=types.get(p.subcategoryId??'');
   const key=parent&&leaf&&parent!==leaf?'unknown':leaf??parent??(p.categoryId||p.subcategoryId?'other':'unknown');
   sums[key]+=metricAmount('expenses',p,row);
  }
  const total=Object.values(sums).reduce((a,b)=>a+b,0n);
  return say(prefix+'Коммунальные услуги: '+money(sums.utilities)+'. Подписки: '+money(sums.subscriptions)+'. Прочие категории: '+money(sums.other)+'. Не размечено или неоднозначно: '+money(sums.unknown)+'. Всего чистых расходов: '+money(total)+'. Возвраты уменьшают свою категорию; части учтены один раз. Категория не подтверждает договор.'+note,rows.map(r=>r.id));
 }
 const {observations,diagnostics}=recurringObservations(rows,dataset.catalog,filter,'gross_expenses',{accountLabels:true,strictReview:true});
 const evidence=detectRecurringFlows(observations,mode==='recurring_next'?asOf!:end,diagnostics,{includeSingles:mode==='subscription_check'});
 const valid=evidence.flows.filter(f=>mode==='recurring_increases'?!!f.increase:mode==='recurring_close_debits'?!!f.sameAmountCloseDates:mode==='subscription_check'?f.kind==='subscription_candidate':!!f.nextDate&&f.status==='observed_pattern');
 const count=mode==='recurring_increases'?'Потоков с ростом суммы: ':mode==='recurring_close_debits'?'Потоков с близкими одинаковыми суммами: ':mode==='subscription_check'?'Кандидатов на проверку подписок: ':'Потоков с возможной следующей датой: ';
 const lines=valid.slice(0,20).map(f=>{
  const label=sanitizeText(f.label)+', '+sanitizeText(f.categoryLabel)+': ';
  if(mode==='recurring_increases')return label+f.previousDate+' '+money(f.increase!.previousMinor)+' → '+f.lastDate+' '+money(f.increase!.lastMinor)+', рост '+money(BigInt(f.increase!.lastMinor)-BigInt(f.increase!.previousMinor))+'.';
  if(mode==='recurring_close_debits')return label+f.sameAmountCloseDates!.join(' и ')+', по '+money(f.closeAmountMinor!)+'.';
  if(mode==='subscription_check')return label+f.count+' спис., '+money(f.totalMinor!)+'. '+(f.count===1?'Одного наблюдения недостаточно для регулярности.':'Проверить назначение и необходимость.');
  return label+'следующая возможная дата '+f.nextDate+', последняя '+f.lastDate+', наблюдений '+f.count+', типичная сумма '+money(f.typicalMinor)+'.';
 });
 const caveat=mode==='recurring_increases'?' Рост суммы не доказывает изменение тарифа.':mode==='recurring_close_debits'?' Близкие списания не доказывают дубль. Ничего не удалено.':mode==='subscription_check'?' Категория и повторы не доказывают действующую подписку; отмена не выполнена.':' Даты условны, просроченные потоки не переносятся автоматически. Это не обязательства.';
 return say(prefix+count+valid.length+'. '+lines.join(' ')+caveat+' Исключены наблюдения с неясными данными: '+(evidence.unidentifiedCount+evidence.ambiguousCount+evidence.unusableDateCount)+'.'+(evidence.limited||valid.length>20?' Список ограничен, не полный итог.':'')+note,rows.map(r=>r.id));
}
