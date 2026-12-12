/** Specialized guarded reads. No mutation, external quotes, or second
 * accounting engine. Native amounts are not allocated to terminal parts
 * unless the selected contribution is the complete original debit. */
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {createOperationSelector,operationPartMatches,temporalInformationKnown} from '../../../packages/finance-core/src/operations.ts';
import type {OperationsFilter,OperationRow} from '../../../packages/finance-core/src/operations.ts';
import {metricAmount} from '../../../packages/finance-core/src/metrics.ts';
import type {Metric} from '../../../packages/finance-core/src/metrics.ts';
import {assessStatementCoverage,matchedStatementDays,statementCoverageAssessmentText} from '../../../packages/finance-core/src/statement-coverage.ts';
import type {StatementCoverage} from '../../../packages/finance-core/src/statement-coverage.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
import {ledgerModeInFamily,ledgerRequestSupported} from '../../../packages/analyzer/src/next/purchase-analytics.ts';
import type {PurchaseAnalyticsRequest,PurchasePeriod} from '../../../packages/analyzer/src/next/purchase-analytics.ts';
import type {Dataset} from './analyzer-next-purchase-analysis.ts';
import {advancedLedgerAnalytics} from './analyzer-next-advanced-ledger.ts';
import {reviewLedgerAnalytics} from './analyzer-next-review-ledger.ts';
import {recurringLedgerAnalytics} from './analyzer-next-recurring-ledger.ts';

export type NativePurchaseFact={minor:string;currency:string;booked:string;conflict?:true};
export type LedgerAdditionalEvidence={asOf:string;native?:ReadonlyMap<string,NativePurchaseFact>;coverage?:StatementCoverage;loanModes?:{cashflow:OperationRow[];economic:OperationRow[]}};
type Response={text:string;dependencyIds:string[]};
const sum=(values:readonly bigint[])=>values.reduce((a,b)=>a+b,0n);
const money=(n:bigint)=>factDisplay(n.toString(),'money');
const round=(n:bigint,d:bigint)=>n<0n?-((-n+d/2n)/d):(n+d/2n)/d;
const label=(p:PurchasePeriod)=>p.from+' — '+p.through;
const abs=(n:bigint)=>n<0n?-n:n;
const compare=(a:bigint,b:bigint)=>a<b?-1:a>b?1:0;
const dayMs=86400000;
const day=(ms:number)=>new Date(ms).toISOString().slice(0,10);
const days=(p:PurchasePeriod)=>(Date.parse(p.through)-Date.parse(p.from))/dayMs+1;
const gapNote=' Пропуски не означают отсутствие операций или потерянные файлы.';
const observationNote=' Результат по сохранённым данным с известными датами операций; не гарантия полноты личных финансов.';
const say=(text:string,ids:Iterable<string>=[]):Response=>({text,dependencyIds:[...new Set(ids)]});
const accountScopeFields=new Set(['from','through','postedFrom','postedThrough','calendarBasis','accountIds','bankId','excludedBank']);
function describeMatchedDays(dates:string[]){
 const ranges:PurchasePeriod[]=[];
 for(const date of dates){
  const last=ranges.at(-1);
  if(last&&Date.parse(date)-Date.parse(last.through)===dayMs)last.through=date;
  else ranges.push({from:date,through:date});
 }
 return ranges.slice(0,6).map(range=>range.from===range.through?range.from:label(range)).join(', ')+(ranges.length>6?' и ещё '+(ranges.length-6)+' отрезков':'');
}
function scopedCoverage(dataset:Dataset,filter:OperationsFilter,period:PurchasePeriod):StatementCoverage|undefined{
 const coverage=dataset.evidence?.coverage;
 if(!coverage||period.from<coverage.from||period.through>coverage.through)return undefined;
 const accounts=new Set(dataset.catalog.accounts.filter(a=>!a.mergedIntoId&&(!filter.accountIds||filter.accountIds.includes(a.id))&&(!filter.bankId||filter.bankId===a.bankId)&&(!filter.excludedBank||filter.excludedBank!==a.bankId)).map(a=>a.id));
 return {...coverage,accounts:coverage.accounts.filter(a=>accounts.has(a.accountId))};
}
function nativeAmount(amount:bigint,currency:string){
 // The storage contract records integer minor units. Avoid assuming an
 // exponent for unrecognized currencies. These common currencies use
 // two decimal positions; JPY uses no fractional minor unit.
 if(['RUB','USD','EUR','CNY','GBP','CHF','HKD','CAD','AUD'].includes(currency))return money(amount).replace(/ ₽$/u,' '+currency);
 if(currency==='JPY')return amount.toLocaleString('ru-RU')+' JPY';
 return amount.toString()+' мин. ед. '+currency;
}
export function extendedLedgerAnalytics(request:PurchaseAnalyticsRequest,global:OperationsFilter,dataset:Dataset):Response{
 const analysis=request.analysis,asOf=dataset.evidence?.asOf;
 if(!ledgerRequestSupported(request)||ledgerModeInFamily(analysis,'purchase'))return say('Для этого режима не установлен допустимый расчёт.');
 if('period'in request&&request.comparison){
  const {comparison,...base}=request;
  const a=extendedLedgerAnalytics(base,global,dataset),b=extendedLedgerAnalytics({...base,period:comparison},global,dataset);
  return say('Первый период: '+a.text+' Второй период: '+b.text+' Оба результата пересчитаны на одной области данных; разные показатели не суммируются.',[...a.dependencyIds,...b.dependencyIds]);
 }
 if(ledgerModeInFamily(analysis,'advanced')&&'period'in request)return advancedLedgerAnalytics(request,global,dataset);
 if('period'in request&&ledgerModeInFamily(analysis,'review'))return reviewLedgerAnalytics(analysis,request.period,global,dataset);
 if('period'in request&&ledgerModeInFamily(analysis,'recurring'))return recurringLedgerAnalytics(analysis,request.period,global,dataset);
 const metric:Metric=analysis==='income_stability'?'income':'expenses';
 if(analysis!=='statement_gaps'&&global.metric&&global.metric!==metric)return say('Текущий показатель фильтра не совместим с этим расчётом. Уточните область; фильтр не изменён.');
 if(analysis!=='statement_gaps'&&global.calendarBasis==='posted')return say('Для этого расчёта необходимы даты операций. Даты проводки не подменены датами операций.');
 const select=createOperationSelector(dataset.rows,dataset.catalog);
 const read=(period:PurchasePeriod,requestedMetric:Metric)=>{
  const filter={...global,...period,metric:requestedMetric};
  const rows=select(filter).filter(row=>temporalInformationKnown(row,filter));
  const portions=(row:OperationRow)=>row.parts.filter(p=>operationPartMatches(p,row,filter)&&(p.included||filter.includeExcluded));
  return {rows,portions,total:sum(rows.map(r=>sum(portions(r).map(p=>metricAmount(requestedMetric,p,r)))))};
 };
 if(analysis==='expense_period_change'&&'before'in request){
  const {before,after}=request;
  if(asOf&&(before.through>asOf||after.through>asOf))return say('Один из периодов ещё не завершён. Укажите два завершённых интервала; будущие расходы не считаю фактом.');
  if(request.coveredComparison){
   const selected=[before,after] as const;
   const matched=matchedStatementDays(scopedCoverage(dataset,global,{from:before.from,through:after.through}),before,after);
   const count=matched[0].length;
   if(!count)return say('Нет сопоставимых дат, сверенных выписками по всем выбранным счетам. Сравнение расходов не рассчитано.'+gapNote);
   const limit=' Сопоставлены одинаковые порядковые дни от начала каждого интервала. Вне сравнения: '+(days(before)-count)+' дн. в первом периоде и '+(days(after)-count)+' дн. во втором. Неизвестные даты не включены, полные итоги за исходные периоды не следуют из этого сравнения.';
   const prefix='Сверенные даты в каждом периоде: '+count+'. '+matched.map(describeMatchedDays).join(' / ')+'.';
   const rows=selected.map((period,i)=>{
    const included=new Set(matched[i]),data=read(period,'expenses');
    return data.rows.filter(row=>included.has(operationDay(row.date))).map(row=>({id:row.id,date:operationDay(row.date),amount:sum(data.portions(row).map(part=>metricAmount('expenses',part,row)))}));
   });
   const ids=rows.flatMap(r=>r.map(row=>row.id));
   if(request.coveredComparison==='limits')return say(prefix+limit+' Нулевой итог на сверенной дате означает ноль по сохранённым операциям выбранных счетов и фильтров.'+observationNote,ids);
   if(request.coveredComparison==='weekdays'){
    const isWeekend=(d:string)=>[0,6].includes(new Date(d+'T00:00:00Z').getUTCDay());
    const groups=[false,true].map(weekend=>{
     const averages=matched.map((dates,i)=>{
      const n=dates.filter(d=>isWeekend(d)===weekend).length;
      return n?money(round(sum(rows[i]!.filter(row=>isWeekend(row.date)===weekend).map(row=>row.amount)),BigInt(n)))+' за день ('+n+' дн.)':'нет сверенных дней';
     });
     return (weekend?'Выходные: ':'Будни: ')+averages.join(' → ')+'.';
    });
    return say(prefix+' '+groups.join(' ')+limit,ids);
   }
   const totals=rows.map(period=>sum(period.map(row=>row.amount)));
   return say(prefix+' Расходы по сверенным датам: '+totals.map(money).join(' → ')+'. Разница: '+money(totals[1]!-totals[0]!)+'.'+limit,ids);
  }
  const a=read(before,'expenses'),b=read(after,'expenses');
  const n=days(before),m=days(after),delta=b.total-a.total;
  return say((request.eventDate?'До события (':'Первый период (')+label(before)+', '+n+' дн.): '+money(a.total)+'. '+(request.eventDate?'После события (':'Второй период (')+label(after)+', '+m+' дн.): '+money(b.total)+'. Разница чистых расходов: '+money(delta)+'. Средние расходы за календарный день: '+money(round(a.total,BigInt(n)))+' → '+money(round(b.total,BigInt(m)))+'.'+(n!==m?' Длительность интервалов различается; суммы напрямую несопоставимы.':' Сравниваются равные интервалы.')+(request.eventDate?' Дата события '+request.eventDate+' включена в период «после».':'')+' Изменение не доказывает влияние события.'+observationNote,[...a.rows,...b.rows].map(r=>r.id));
 }
 if(!('period'in request))return say('Этот аналитический режим требует один период.');
 const period=request.period,actualEnd=asOf&&period.through>asOf?asOf:period.through,prefix=label(period)+'. '+(actualEnd<period.through?'Фактические данные проверяются не позднее '+actualEnd+'. ':'');
 if(analysis==='statement_gaps'){
  if(Object.keys(global).some(key=>!accountScopeFields.has(key)))return say(prefix+'Покрытие выписками проверяется по счетам и датам, а не по категориям, операциям или суммам. Снимите несовместимые фильтры.');
  const end=asOf&&period.through>asOf?asOf:period.through;
  if(end<period.from)return say(prefix+'Запрошен будущий период; наличие выписок по будущим датам не проверяется.');
  const actual={from:period.from,through:end},basis=global.calendarBasis??'operation',c=scopedCoverage(dataset,global,actual);
  if(!c||c.limited)return say(prefix+'Проверка заявленных периодов ограничена; полнота не подтверждена.'+gapNote);
  const accounts=c.accounts;
  if(!accounts.length)return say(prefix+'Нет известных счетов в выбранной области для проверки.'+gapNote);
  const items=accounts.slice(0,12).map(a=>{
   const gaps=a.uncovered.flatMap(g=>{const from=g.from<actual.from?actual.from:g.from,through=g.through>actual.through?actual.through:g.through;return from<=through?[{from,through}]:[];});
   const covered=days(actual)-gaps.reduce((n,g)=>n+days(g),0);
   return sanitizeText(a.label)+': подтверждено дней '+covered+' из '+days(actual)+'. '+(gaps.length?'Непроверенные интервалы: '+gaps.slice(0,3).map(label).join('; ')+(gaps.length>3?'; ещё '+(gaps.length-3):'')+'.':'Непроверенных интервалов нет.')+(a.balanceConflictFiles?' В заявленных выписках выявлены противоречивые остатки.':'');
  });
  const assessment=assessStatementCoverage(c,actual,basis);
  return say(prefix+'Проверка '+(basis==='posted'?'по датам проводки':'по датам операций')+'. '+statementCoverageAssessmentText(assessment)+' '+items.join(' ')+(accounts.length>12?' Показаны первые 12 счетов.':'')+(end!==period.through?' Будущие даты после '+end+' не проверялись.':'')+gapNote);
 }
 if(analysis==='income_stability'){
  const end=asOf&&period.through>asOf?asOf:period.through;
  if(end<period.from)return say(prefix+'Нет завершившейся части периода; доход не прогнозируется.');
  const actual={from:period.from,through:end};
  const data=read(actual,'income'),counts=new Map<string,bigint>(),ids=data.rows.map(r=>r.id);
  for(const row of data.rows){
   const key=operationDay(row.date).slice(0,7);
   counts.set(key,(counts.get(key)??0n)+sum(data.portions(row).map(p=>metricAmount('income',p,row))));
  }
  const months:{key:string;range:PurchasePeriod;full:boolean;value:bigint}[]=[];
  let cursor=new Date(actual.from.slice(0,7)+'-01T00:00:00Z');
  while(cursor.toISOString().slice(0,10)<=actual.through&&months.length<=120){
   const start=cursor.toISOString().slice(0,10),key=start.slice(0,7);
   cursor=new Date(Date.UTC(cursor.getUTCFullYear(),cursor.getUTCMonth()+1,1));
   const last=day(cursor.getTime()-dayMs),from=start<actual.from?actual.from:start,through=last>actual.through?actual.through:last;
   months.push({key,range:{from,through},full:from===start&&through===last,value:counts.get(key)??0n});
  }
  if(months.length>120)return say(prefix+'Для помесячной статистики выберите не более 120 календарных месяцев.');
  const full=months.filter(m=>m.full),values=full.map(m=>m.value).sort(compare),n=values.length;
  const listed=months.slice(0,24).map(m=>m.key+': '+money(m.value)+(m.full?'':' (неполный месяц)')).join('; ');
  let text=prefix+'Доходы по сохранённым операциям: '+(listed||'нет данных')+'.'+(months.length>24?' Показаны первые 24 месяца; статистика рассчитана по всем.':'')+' Полных календарных месяцев: '+n+'.';
  if(n){
   const med=n%2?values[(n-1)/2]!*2n:values[n/2-1]!+values[n/2]!;
   text+=' Минимум: '+money(values[0]!)+'. Максимум: '+money(values[n-1]!)+'. Медиана: '+(med%2n===0n?money(med/2n):money(round(med,2n))+' (округлено до копейки)')+'. Размах: '+money(values[n-1]!-values[0]!)+'.';
  }
  if(n<2)text+=' Для оценки устойчивости необходимо минимум два полных месяца.';
  const coverage=scopedCoverage(dataset,global,actual);
  if(coverage)text+=' '+statementCoverageAssessmentText(assessStatementCoverage(coverage,actual));
  else text+=' Покрытие заявленными сверенными интервалами не подтверждено.';
  return say(text+' Учтены операции с известными датами. Нулевой сохранённый доход не доказывает отсутствие дохода. Неполные месяцы не включены в статистику. История не гарантирует будущий доход.',ids);
 }
 if(actualEnd<period.from)return say(prefix+'Период ещё не наступил. Будущие операции не считаю фактом.');
 const data=read({from:period.from,through:actualEnd},'expenses'),ids=data.rows.map(r=>r.id);
 const purchases=data.rows.filter(r=>r.classification.kind.value==='purchase').map(row=>({row,amount:sum(data.portions(row).map(p=>metricAmount('gross_expenses',p,row)))})).filter(p=>p.amount>0n);
 const sample=(row:OperationRow)=>operationDay(row.date)+' '+sanitizeText(row.classification.merchant.value||'Без названия');
 if(analysis==='native_currency'){
  const groups=new Map<string,{count:number;booked:bigint;native:bigint;known:number}>(),native=dataset.evidence?.native;
  for(const {row,amount} of purchases){
   const fact=native?.get(row.id),valid=fact&&/^[A-Z]{3}$/u.test(fact.currency)&&/^-?\d+$/u.test(fact.minor)&&/^-?\d+$/u.test(fact.booked);
   const currency=valid?fact.currency:fact?.conflict?'противоречивые данные':'не указана';
   const g=groups.get(currency)??{count:0,booked:0n,native:0n,known:0};
   g.count++;g.booked+=amount;
   if(valid&&BigInt(fact.booked)===BigInt(row.amountMinor)&&BigInt(row.amountMinor)<0n&&amount===abs(BigInt(row.amountMinor))&&BigInt(fact.minor)!==0n){
    g.native+=abs(BigInt(fact.minor));g.known++;
   }
   groups.set(currency,g);
  }
  const ordered=[...groups].sort(([a],[b])=>a.localeCompare(b,'ru'));
  const detail=ordered.slice(0,20).map(([currency,g])=>currency+': покупок '+g.count+', учтено в расходах до возвратов '+money(g.booked)+'. '+(g.known?'Исходная сумма по '+g.known+' из '+g.count+': '+nativeAmount(g.native,currency)+'.':'Исходная сумма не подтверждена.'));
  return say(prefix+'Покупок: '+purchases.length+'. Сумма учтённых покупок в рублях: '+money(sum(purchases.map(p=>p.amount)))+'. '+(detail.join(' ')||'Нет покупок в выбранной области.')+(ordered.length>20?' Показаны первые 20 валют.':'')+' Использованы сохранённые рублёвые суммы, не текущие курсы. Неизвестные валюты, противоречивые сведения и неполные исходные суммы не восстановлены.'+observationNote,ids);
 }
 if(analysis==='split_parts'){
  if(!global.categoryIds?.length&&!global.subcategoryIds?.length)return say(prefix+'Укажите категорию или подкатегорию, части которой нужно показать.');
  const selected=purchases.filter(p=>p.row.decompositionActive&&new Set(p.row.parts.filter(part=>BigInt(part.amountMinor)<0n).map(part=>part.role+'/'+(part.categoryId??'')+'/'+(part.subcategoryId??''))).size>1);
  const cats=new Map(dataset.catalog.categories.map(c=>[c.id,c.name]));
  const parts=(row:OperationRow)=>data.portions(row).filter(p=>metricAmount('gross_expenses',p,row)>0n);
  const total=sum(selected.map(p=>p.amount)),parents=sum(selected.map(p=>abs(BigInt(p.row.amountMinor))));
  const detail=selected.slice(0,20).map(p=>{
   const terminal=parts(p.row),line=terminal.slice(0,40).map(part=>sanitizeText(cats.get(part.subcategoryId??part.categoryId??'')??'Без категории')+' '+money(metricAmount('gross_expenses',part,p.row))).join('; ');
   return sample(p.row)+': банковское списание '+money(abs(BigInt(p.row.amountMinor)))+', выбранные части '+money(p.amount)+'. Части: '+line+(terminal.length>40?'; ещё '+(terminal.length-40):'')+'.';
  });
  return say(prefix+'Смешанных покупок с выбранными частями: '+selected.length+'. Выбранных частей: '+selected.reduce((n,p)=>n+parts(p.row).length,0)+'. Сумма выбранных частей: '+money(total)+'. Полные списания по этим покупкам: '+money(parents)+'. '+(detail.join(' ')||'Размеченные смешанные покупки не найдены.')+(selected.length>20?' Показаны первые 20 покупок.':'')+' Полные списания приведены для сверки и не добавляются к выбранным частям.'+observationNote,selected.map(p=>p.row.id));
 }
 if(analysis==='refund_remaining'){
  // Cohort of selected whole purchases; return evidence is deliberately
  // read by confirmed links up to the period end, not by guessing a merchant.
  // Never infer that an unreturned amount is a debt owed by the merchant.
  const cutoff=asOf&&period.through>asOf?asOf:period.through;
  const cohort=new Map(purchases.filter(p=>p.amount===abs(BigInt(p.row.amountMinor))).map(p=>[p.row.id,p]));
  const partialScope=purchases.length-cohort.size;
  const active=new Map(dataset.links.filter(l=>l.kind==='refund'&&dataset.activeLinkIds.has(l.id)&&cohort.has(l.target_id)).map(l=>[l.id,l]));
  const returns=new Map<string,bigint>(),uncertain=new Set<string>(),deps=new Set<string>(purchases.map(p=>p.row.id));
  const allRefundLinks=new Map(dataset.links.filter(l=>l.kind==='refund'&&dataset.activeLinkIds.has(l.id)).map(l=>[l.id,l]));
  const visible=new Set(global.operationIds??dataset.rows.map(r=>r.id));
  for(const row of dataset.rows){
   const knownDate=temporalInformationKnown(row,{from:'0001-01-01',through:cutoff});
   if(knownDate&&operationDay(row.date)>cutoff)continue;
   for(const part of row.parts){
    if(BigInt(part.amountMinor)<=0n||part.role!=='expense')continue;
    const matches=[...new Set(part.basis)].flatMap(id=>{const link=allRefundLinks.get(id);return link?.source_id===row.id?[link]:[];});
    if(!matches.some(l=>active.has(l.id)))continue;
    if(matches.length!==1||!visible.has(row.id)||!knownDate){
     for(const link of matches)if(cohort.has(link.target_id))uncertain.add(link.target_id);
     continue;
    }
    const target=matches[0]!.target_id;if(!cohort.has(target))continue;
    returns.set(target,(returns.get(target)??0n)+BigInt(part.amountMinor));deps.add(row.id);
   }
  }
  const entries=[...cohort.values()].flatMap(p=>{
   const returned=returns.get(p.row.id)??0n;
   if(returned>p.amount){uncertain.add(p.row.id);return [];}
   return returned>0n&&returned<p.amount&&!uncertain.has(p.row.id)?[{...p,returned,remaining:p.amount-returned}]:[];
  });
  const detail=entries.slice(0,20).map(p=>sample(p.row)+': покупка '+money(p.amount)+', подтверждённый возврат '+money(p.returned)+', невозвращённая часть '+money(p.remaining)+'.');
  return say(prefix+'Частично возвращённых покупок: '+entries.length+'. Невозвращённая часть: '+money(sum(entries.map(p=>p.remaining)))+'. '+(detail.join(' ')||'Однозначно подтверждённых частичных возвратов не найдено.')+(entries.length>20?' Показаны первые 20 покупок.':'')+(partialScope||uncertain.size?' Неоднозначные или частично выбранные покупки не оценены: '+(partialScope+uncertain.size)+'.':'')+' Учтены активные подтверждённые связи возвратов по состоянию на '+cutoff+'; отбор периода относится к покупкам. Невозвращённая часть не означает, что продавец обязан её вернуть.'+observationNote,deps);
 }
 return say('Для этого режима не установлен допустимый расчёт.');
}
