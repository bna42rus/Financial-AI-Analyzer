/** Coverage-aware history and counterfactual accounting. Never mutate the
 * financial graph, classify a payment permanently, or extrapolate a balance. */
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {createOperationSelector,operationPartMatches,temporalInformationKnown} from '../../../packages/finance-core/src/operations.ts';
import type {OperationRow,OperationsFilter} from '../../../packages/finance-core/src/operations.ts';
import {metricAmount} from '../../../packages/finance-core/src/metrics.ts';
import type {Metric} from '../../../packages/finance-core/src/metrics.ts';
import {assessStatementCoverage} from '../../../packages/finance-core/src/statement-coverage.ts';
import type {StatementCoverageStatus} from '../../../packages/finance-core/src/statement-coverage.ts';
import {observedRecurringCadence} from '../../../packages/analyzer/src/recurring-flows.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
import type {PurchaseAnalyticsRequest,PurchasePeriod} from '../../../packages/analyzer/src/next/purchase-analytics.ts';
import type {Dataset} from './analyzer-next-purchase-analysis.ts';

export const advancedLedgerModes=new Set(['quarter_coverage','income_floor','irregular_budget','category_budget_history','abnormal_categories','recurring_partition','loan_modes']);
const money=(n:bigint)=>factDisplay(n.toString(),'money'),sum=(a:Iterable<bigint>)=>[...a].reduce((x,y)=>x+y,0n);
const cmp=(a:bigint,b:bigint)=>a<b?-1:a>b?1:0;
const say=(text:string,ids:Iterable<string>=[])=>({text,dependencyIds:[...new Set(ids)]});
const day=(d:Date)=>d.toISOString().slice(0,10);
const startMonth=(s:string)=>s.slice(0,7)+'-01';
const addMonths=(s:string,n:number)=>{const d=new Date(startMonth(s)+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return day(d);};
const priorDay=(s:string)=>day(new Date(Date.parse(s+'T00:00:00Z')-86400000));
const endMonth=(s:string)=>priorDay(addMonths(s,1));
const cap=(a:string,b:string)=>a<b?a:b;
const span=(p:PurchasePeriod)=>p.from+' — '+p.through;
const stateLabel:Record<StatementCoverageStatus,string>={reconciled:'заявленные интервалы сверены',partial:'частичное покрытие',unverified:'покрытие не подтверждено'};
const evidenceNote=' Сверка заявленных выписок не подтверждает полноту всех личных финансов.';
function coverageStatus(dataset:Dataset,filter:OperationsFilter,p:PurchasePeriod):StatementCoverageStatus{
 const c=dataset.evidence?.coverage;
 if(!c||c.limited||c.basis==='posted'||p.from<c.from||p.through>c.through)return 'unverified';
 const ids=new Set(dataset.catalog.accounts.filter(a=>!a.mergedIntoId&&(!filter.accountIds||filter.accountIds.includes(a.id))&&(!filter.bankId||a.bankId===filter.bankId)&&(!filter.excludedBank||a.bankId!==filter.excludedBank)).map(a=>a.id));
 if(!ids.size||[...ids].some(id=>!c.accounts.some(a=>a.accountId===id)))return 'unverified';
 return assessStatementCoverage({...c,accounts:c.accounts.filter(a=>ids.has(a.accountId))},p).status;
}
function partitionMonths(p:PurchasePeriod){
 const months:{key:string;range:PurchasePeriod;full:boolean}[]=[];
 for(let m=startMonth(p.from);m<=p.through&&months.length<=120;m=addMonths(m,1)){
  const end=endMonth(m),from=m<p.from?p.from:m,through=cap(end,p.through);
  months.push({key:m.slice(0,7),range:{from,through},full:from===m&&through===end});
 }
 return months;
}
function percentageBps(delta:bigint,base:bigint){const n=delta*10000n;const b=(n<0n?-n:n)+base/2n;const v=b/base;return (n<0n?'−':'')+String(v/100n)+','+String(v%100n).padStart(2,'0')+'%';}
export function advancedLedgerAnalytics(request:Extract<PurchaseAnalyticsRequest,{period:PurchasePeriod}>,global:OperationsFilter,dataset:Dataset){
 const mode=request.analysis,p=request.period,asOf=dataset.evidence?.asOf;
 const end=asOf?cap(p.through,asOf):p.through,actual={from:p.from,through:end};
 const metric:Metric=mode==='income_floor'?'income':'expenses';
 if(global.metric&&(mode==='irregular_budget'||global.metric!==metric))return say('Показатель текущего фильтра несовместим с этим расчётом. Уточните область.');
 if(global.calendarBasis==='posted'||global.postedFrom||global.postedThrough)return say('Для этого расчёта необходимы даты операций без дополнительного интервала проводок. Фильтр не изменён.');
 if(end<p.from)return say('Выбран будущий период; фактические данные не прогнозируются.');
 const select=createOperationSelector(dataset.rows,dataset.catalog);
 const read=(period:PurchasePeriod,m:Metric,rows=dataset.rows)=>{
  const filter={...global,...period,metric:m};
  const found=(rows===dataset.rows?select:createOperationSelector(rows,dataset.catalog))(filter).filter(row=>temporalInformationKnown(row,filter));
  const parts=(row:OperationRow)=>row.parts.filter(part=>operationPartMatches(part,row,filter)&&(part.included||filter.includeExcluded));
  return {rows:found,parts,total:sum(found.flatMap(row=>parts(row).map(part=>metricAmount(m,part,row))))};
 };
 const prefix=span(actual)+'. '+(end<p.through?'Будущие даты не включены. ':'');
 const names=new Map(dataset.catalog.categories.map(c=>[c.id,c.name]));
 const ids=new Set<string>();
 if(mode==='quarter_coverage'){
  const quarters:{key:string;range:PurchasePeriod;full:boolean}[]=[];
  let d=new Date(startMonth(actual.from)+'T00:00:00Z');d.setUTCMonth(Math.floor(d.getUTCMonth()/3)*3);
  for(let q=day(d);q<=end&&quarters.length<=40;q=addMonths(q,3)){
   const last=priorDay(addMonths(q,3)),from=q<actual.from?actual.from:q,through=cap(last,end);
   quarters.push({key:q.slice(0,4)+' Q'+(Math.floor((Number(q.slice(5,7))-1)/3)+1),range:{from,through},full:from===q&&through===last});
  }
  if(quarters.length>40)return say('Выберите не более 40 кварталов.');
  const found=read(actual,'expenses'),byQuarter=new Map<string,bigint>();
  for(const row of found.rows){const d=operationDay(row.date),key=d.slice(0,4)+' Q'+(Math.floor((Number(d.slice(5,7))-1)/3)+1);byQuarter.set(key,(byQuarter.get(key)??0n)+sum(found.parts(row).map(part=>metricAmount('expenses',part,row))));}
  const lines=quarters.map(q=>{
   const coverage=coverageStatus(dataset,global,q.range),observed=byQuarter.get(q.key)??0n;
   return q.key+' ('+span(q.range)+'): '+(q.full&&coverage==='reconciled'?'Расходы по сверенным выпискам '+money(observed):'Сохранённые расходы '+money(observed)+'; полный квартальный итог неизвестен')+'; '+stateLabel[coverage]+(q.full?'':' ; неполный календарный квартал')+'.';
  });
  return say(prefix+'Кварталов: '+quarters.length+'. '+lines.join(' ')+' Нулевой сохранённый итог не означает нулевые расходы.'+evidenceNote,found.rows.map(row=>row.id));
 }
 if(mode==='income_floor'){
  const months=partitionMonths(actual);
  if(months.length>120)return say('Выберите не более 120 календарных месяцев.');
  // A restricted category/merchant selection cannot establish whole income.
  const allowed=new Set(['accountIds','bankId','excludedBank','from','through','calendarBasis','metric']);
  if(Object.keys(global).some(key=>!allowed.has(key)))return say(prefix+'Для базы бюджета нужны все доходы в выбранной области счетов, без отбора отдельных операций, категорий и сумм.');
  const found=read(actual,'income'),totals=new Map<string,bigint>();
  for(const row of found.rows){const key=operationDay(row.date).slice(0,7);totals.set(key,(totals.get(key)??0n)+sum(found.parts(row).map(part=>metricAmount('income',part,row))));}
  const complete=months.filter(m=>m.full&&coverageStatus(dataset,global,m.range)==='reconciled').map(m=>({key:m.key,value:totals.get(m.key)??0n}));
  const observed=complete.map(m=>m.value).sort(cmp);
  const items=months.slice(0,24).map(m=>m.key+': '+money(totals.get(m.key)??0n)+' ('+(m.full?stateLabel[coverageStatus(dataset,global,m.range)]:'неполный месяц')+')');
  const intro=prefix+'Полных месяцев со сверенными интервалами: '+complete.length+' из '+months.length+'. '+items.join('; ')+'. ';
  if(!observed.length)return say(intro+'Подтверждённый минимум не определён. Непроверенные месяцы не заменены нулями. Для расчёта бюджета нужны сверенные доходы, обязательные расходы и резерв.'+evidenceNote,found.rows.map(row=>row.id));
  const low=observed[0]!,n=observed.length,twice=n%2?observed[(n-1)/2]!*2n:observed[n/2-1]!+observed[n/2]!,base=twice<0n?-((-twice+1n)/2n):(twice+1n)/2n;
  return say(intro+'Минимум наблюдаемого сверенного дохода: '+money(low)+'. Базовый сценарий (медиана): '+money(base)+(twice%2n!==0n?' (округлено до копейки)':'')+'. Условный потолок всех расходов без накоплений: '+money(low>0n?low:0n)+'. '+(low<0n?'Наблюдаемый минимум отрицательный; имеется дефицит. ':'')+(n<3?'Мало наблюдений для оценки устойчивости. ':'')+'Это не свободный бюджет: обязательства и резерв нужно вычесть отдельно. Включённые доходы не равны всем поступлениям, если есть исключённые или неразобранные операции. История не гарантирует будущий доход.'+evidenceNote,found.rows.map(row=>row.id));
 }
 if(mode==='irregular_budget'||mode==='category_budget_history'){
  const months=partitionMonths(actual);
  if(months.length>120)return say('Выберите не более 120 календарных месяцев.');
  const allowed=new Set(['accountIds','bankId','excludedBank','from','through','calendarBasis','metric',...(mode==='category_budget_history'?['categoryIds','subcategoryIds']:[])]);
  if(Object.keys(global).some(key=>!allowed.has(key)))return say(prefix+'Для месячного плана нужен полный отбор по счетам'+(mode==='category_budget_history'?' и одной категории':'')+', без отдельных операций, сумм и дополнительных условий.');
  let label='';
  if(mode==='category_budget_history'){
   const roots=global.categoryIds??[],leaves=global.subcategoryIds??[];
   const selected=dataset.catalog.categories.find(c=>c.id===(leaves.length===1?leaves[0]:roots[0]));
   if(!selected||roots.length!==1||leaves.length>1||(leaves.length?selected.parentId!==roots[0]:selected.parentId!==null)||selected.hidden||!['expense','both'].includes(selected.role))
    return say(prefix+'Для расчёта месячного лимита выберите одну действующую расходную категорию или подкатегорию.');
   label='Категория: '+sanitizeText(selected.name)+'. ';
  }
  const collected=(m:Metric)=>{
   const f=read(actual,m),byMonth=new Map<string,bigint>(),seen=new Set<string>();
   for(const row of f.rows){const key=operationDay(row.date).slice(0,7),parts=f.parts(row);
    if(!parts.length)continue;ids.add(row.id);seen.add(key);byMonth.set(key,(byMonth.get(key)??0n)+sum(parts.map(part=>metricAmount(m,part,row))));
   }
   return {byMonth,seen};
  };
  const expenses=collected('expenses'),income=mode==='irregular_budget'?collected('income'):null;
  const primary=income??expenses;
  const full=months.filter(m=>m.full).map(m=>({key:m.key,verified:coverageStatus(dataset,global,m.range)==='reconciled',value:primary.byMonth.get(m.key)??0n,expense:expenses.byMonth.get(m.key)??0n,expenseObserved:expenses.seen.has(m.key)}));
  const reconciled=full.filter(m=>m.verified),sample=reconciled.length?reconciled:full.filter(m=>primary.seen.has(m.key));
  const listing=months.slice(0,24).map(m=>{
   const value=primary.byMonth.get(m.key),verified=m.full&&coverageStatus(dataset,global,m.range)==='reconciled';
   return m.key+': '+(value!==undefined?money(value):verified?money(0n):'нет подтверждённого итога')+' ('+(m.full?verified?'сверено':'покрытие не подтверждено':'неполный месяц')+')';
  });
  const intro=prefix+label+'Полных месяцев со сверенными интервалами: '+reconciled.length+' из '+months.length+'. '+listing.join('; ')+'. ';
  const noWrite=' Ничего не сохранено и не изменено.';
  if(!sample.length)return say(intro+'Недостаточно данных для числового плана. Неизвестные месяцы не заменены нулями.'+evidenceNote+noWrite,ids);
  const sorted=sample.map(m=>m.value).sort(cmp),n=sorted.length,low=sorted[0]!,high=sorted[n-1]!,twice=n%2?sorted[(n-1)/2]!*2n:sorted[n/2-1]!+sorted[n/2]!,median=twice<0n?-((-twice+1n)/2n):(twice+1n)/2n;
  const caveat=(reconciled.length?'Сценарий по сверенным заявленным интервалам. ':'Сверенных месяцев нет: это предварительный сценарий только по сохранённым наблюдениям. ')+(n<3?'Менее трёх сопоставимых месяцев; оценка неустойчива. ':'')+'Неполные месяцы и неизвестные нули не включены в базу. ';
  if(mode==='category_budget_history'){
   const typical=median>0n?median:0n,buffered=high>0n?high:0n;
   return say(intro+caveat+'Диапазон чистых расходов: '+money(low)+' — '+money(high)+'. Обычный месячный лимит (медиана): '+money(typical)+'. Более осторожный лимит (максимум истории): '+money(buffered)+'. Лимиты рассчитаны по чистым расходам с учётом возвратов, не являются прогнозом цены или утверждённым бюджетом.'+evidenceNote+noWrite,ids);
  }
  const baseline=low>0n?low:0n;
  const expenseSample=sample.filter(m=>m.verified||m.expenseObserved).map(m=>m.expense).sort(cmp);
  const peak=expenseSample.length===sample.length?expenseSample.at(-1):undefined;
  const stress=peak===undefined?'Сопоставимые расходы не подтверждены во всех выбранных месяцах; запас не рассчитан.':'Максимум наблюдаемых чистых расходов: '+money(peak)+'. Условная разница при минимальном доходе и максимальных расходах: '+money(low-peak)+'. Это не остаток счёта и не свободные деньги.';
  return say(intro+caveat+'Диапазон доходов: '+money(low)+' — '+money(high)+'. Медианный доход: '+money(median)+'. Консервативная база бюджета: '+money(baseline)+'. '+stress+' Сначала вычтите обязательные платежи, затем резерв и цели; остаток распределяйте на гибкие траты. Для точных сумм нужны подтверждённые обязательства (включая тело кредита, если оно вне расходов) и размер резерва. Не предполагаю постоянную зарплату.'+evidenceNote+noWrite,ids);
 }
 if(mode==='abnormal_categories'){
  if(actual.from!==startMonth(actual.from)||actual.from.slice(0,7)!==end.slice(0,7))return say('Для сравнения с личной историей выберите один календарный месяц от первого числа; для текущего месяца учитываются только прошедшие даты.');
  const full=end===endMonth(end),elapsed=Number(end.slice(8,10));
  const history=[-3,-2,-1].map(n=>{const from=addMonths(actual.from,n),last=endMonth(from),through=full?last:cap(from.slice(0,8)+String(elapsed).padStart(2,'0'),last);return {from,through};});
  const periods=[...history,actual],maps=periods.map(period=>{
   const f=read(period,'expenses'),totals=new Map<string,bigint>();
   for(const row of f.rows){ids.add(row.id);for(const part of f.parts(row)){const key=part.categoryId??'';totals.set(key,(totals.get(key)??0n)+metricAmount('expenses',part,row));}}
   return totals;
  });
  const comparable=full||history.every(h=>Number(h.through.slice(8,10))===elapsed);
  if(!comparable)return say(prefix+'У предыдущего месяца меньше календарных дней. Сравнение одинаковых отрезков невозможно; выберите более короткий интервал до общего числа месяца.');
  const keys=new Set(maps.flatMap(m=>[...m.keys()])),high:{name:string;now:bigint;base:bigint;delta:bigint}[]=[],zero:typeof high=[],negative:typeof high=[];
  for(const key of keys){
   const base=[...maps.slice(0,3).map(m=>m.get(key)??0n)].sort(cmp)[1]!,now=maps[3]!.get(key)??0n,delta=now-base;
   const row={name:sanitizeText(names.get(key)??'Без категории'),now,base,delta};
   if(base>0n&&now*100n>base*150n)high.push(row);
   else if(base===0n&&now>0n)zero.push(row);
   else if(base<0n)negative.push(row);
  }
  const allCovered=periods.every(period=>coverageStatus(dataset,global,period)==='reconciled');
  const ordered=(rows:typeof high)=>rows.sort((a,b)=>cmp(b.delta,a.delta)||a.name.localeCompare(b.name,'ru'));
  const line=(row:typeof high[number])=>row.name+': '+money(row.now)+', медиана '+money(row.base)+', изменение '+money(row.delta)+(row.base>0n?' ('+percentageBps(row.delta,row.base)+')':'; процент не определён');
  return say(prefix+'База — медиана трёх предшествующих '+(full?'календарных месяцев':'равных календарных отрезков')+' ('+history.map(span).join('; ')+'). Порог: строго больше 50%. '+(allCovered?'Все интервалы сверены. ':'Не все интервалы сверены: ниже только отклонения сохранённых сумм, а не подтверждённые аномалии. ')+'Рост выше порога: '+high.length+'. '+ordered(high).slice(0,20).map(line).join('; ')+'. Нулевая историческая база: '+zero.length+'. '+ordered(zero).slice(0,20).map(line).join('; ')+'. Отрицательная база: '+negative.length+'; процент для неё не рассчитывается. '+(high.length>20||zero.length>20?'Показаны первые 20 позиций каждой группы. ':'')+'Рост суммы трат не доказывает рост цен или причину изменения.'+evidenceNote,ids);
 }
 if(mode==='recurring_partition'){
  const gross=read(actual,'gross_expenses'),reduction=read(actual,'expense_reductions');
  const groups=new Map<string,{date:string;minor:bigint;id:string}[]>();let unknown=0n,regular=0n,single=0n;
  for(const row of gross.rows){
   ids.add(row.id);
   const identity=row.classification.counterparty.value?'party:'+row.classification.counterparty.value:row.classification.merchant.value.trim()?'merchant:'+foldSource(row.classification.merchant.value):null;
   const subtotals=new Map<string,bigint>();
   for(const part of gross.parts(row)){
    const value=metricAmount('gross_expenses',part,row);
    if(!identity||row.reviewReasons.includes('possible_duplicate')){unknown+=value;continue;}
    const key=JSON.stringify([row.accountId,identity,part.categoryId,part.subcategoryId,row.classification.kind.value]);
    subtotals.set(key,(subtotals.get(key)??0n)+value);
   }
   for(const [key,minor] of subtotals){const entries=groups.get(key)??[];entries.push({date:operationDay(row.date),minor,id:row.id});groups.set(key,entries);}
  }
  let regularGroups=0,singleGroups=0,unknownGroups=0;
  for(const entries of groups.values()){
   const total=sum(entries.map(e=>e.minor));
   if(entries.length>=3&&entries.length<=1000&&observedRecurringCadence(entries.map(e=>e.date))){regular+=total;regularGroups++;}
   else if(entries.length===1){single+=total;singleGroups++;}
   else{unknown+=total;unknownGroups++;}
  }
  for(const row of reduction.rows)ids.add(row.id);
  if(regular+single+unknown!==gross.total)throw new TypeError('LEDGER_PARTITION_MISMATCH');
  return say(prefix+'Наблюдаемая регулярность: '+money(regular)+' ('+regularGroups+' групп). Однократно наблюдаемые: '+money(single)+' ('+singleGroups+' групп). Неопределённые: '+money(unknown)+' ('+unknownGroups+' повторяющихся групп и платежи без однозначной идентификации). Валовые расходы: '+money(gross.total)+'. Уменьшения расходов: '+money(reduction.total)+'. Чистые расходы: '+money(gross.total-reduction.total)+'. Группы не пересекаются; возвраты и компенсации учтены отдельно. Регулярность требует не менее трёх наблюдений с поддержанным календарным ритмом. Однократное наблюдение не доказывает разовый платёж, регулярность не доказывает подписку или договор.'+evidenceNote,ids);
 }
 if(mode==='loan_modes'){
  const modes=dataset.evidence?.loanModes;
  if(!modes)return say('Изолированные проекции двух режимов недоступны; не подменяю их приблизительным вычитанием тела кредита.');
  if(global.kind&&global.kind!=='loan_payment'||global.kinds&&(!global.kinds.includes('loan_payment')||global.kinds.length!==1))return say('Текущий тип операций несовместим со сравнением платежей по кредитам.');
  const restrict={...global,kind:'loan_payment' as const};
  const calculate=(rows:OperationRow[],m:Metric)=>{
   const f={...restrict,...actual,metric:m},selected=createOperationSelector(rows,dataset.catalog)(f).filter(row=>temporalInformationKnown(row,f));
   for(const row of selected)ids.add(row.id);
   return sum(selected.flatMap(row=>row.parts.filter(part=>operationPartMatches(part,row,f)&&(part.included||f.includeExcluded)).map(part=>metricAmount(m,part,row))));
  };
  const cash=calculate(modes.cashflow,'expenses'),economic=calculate(modes.economic,'expenses'),unresolved=calculate(modes.economic,'unresolved'),principal=calculate(modes.cashflow,'loan_principal'),payments=calculate(modes.cashflow,'loan_payments');
  return say(prefix+'Кредитные платежи в выбранной области: '+money(payments)+'. Расходы в денежном режиме: '+money(cash)+'. Расходы в экономическом режиме: '+money(economic)+'. Разница расходов: '+money(cash-economic)+'. Размеченное тело кредита: '+money(principal)+'. Неопределённые части в экономическом режиме: '+money(unresolved)+'. Для сравнения гипотетически заменены режимы всех счетов на один режим за раз; ручные назначения, категории и остальные условия сохранены. Неизвестный состав платежа не восстановлен. Настройки и операции не изменены.',ids);
 }
 return say('Аналитический режим не поддержан.');
}
