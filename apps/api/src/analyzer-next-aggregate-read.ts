/** Group predicates, whole purchases and refund cohorts use canonical parts. */
import {createOperationSelector,operationPartMatches,temporalInformationKnown} from '../../../packages/finance-core/src/operations.ts';
import type {OperationRow,OperationsCatalog,OperationsFilter} from '../../../packages/finance-core/src/operations.ts';
import {metricAmount,metricMatches} from '../../../packages/finance-core/src/metrics.ts';
import type {Metric} from '../../../packages/finance-core/src/metrics.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
import {completeMonth,refundCohortSummary} from '../../../packages/analyzer/src/next/aggregate-read.ts';
import type {AggregateRead,AggregateResult} from '../../../packages/analyzer/src/next/aggregate-read.ts';
import type {SpecializedResult} from '../../../packages/analyzer/src/next/specialized-read.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
type Dataset={catalog:OperationsCatalog;rows:OperationRow[];links?:readonly {id:string;kind:string;source_id:string;target_id:string}[];activeLinkIds?:ReadonlySet<string>};
const sum=(values:Iterable<bigint>)=>{let total=0n;for(const value of values)total+=value;return total;};
const money=(n:bigint)=>factDisplay(n.toString(),'money');
const round=(n:bigint,d:bigint)=>n<0n?-((-n+d/2n)/d):(n+d/2n)/d;
const say=(text:string,ids:Iterable<string>=[])=>({text:text+' Расчёт по сохранённой истории; полнота выписок не подтверждена. Никаких изменений не сделано.',dependencyIds:[...new Set(ids)]});
const name=(row:OperationRow)=>sanitizeText(row.classification.merchant.value?.trim()||'Без названия');
const cmp=(a:bigint,b:bigint)=>a>b?-1:a<b?1:0;
export function aggregateRead(input:AggregateRead,env:Environment,dataset:Dataset):AggregateResult&SpecializedResult&{dependencyIds:string[]}{
 const global=input.mode==='report_exclude_purchase'?input.scopeFilter:env.global.filter;
 const metric:Metric=input.mode==='other_transfer_frequency'?'other_transfers_out':'expenses';
 if(global.metric&&global.metric!==metric)return say('Текущий показатель несовместим с этим расчётом. Фильтры не изменены.');
 if(global.calendarBasis==='posted'||global.postedFrom||global.postedThrough)return say('Для этого расчёта нужны даты операций, а не даты проводки.');
 const p=input.period,select=createOperationSelector(dataset.rows,dataset.catalog);
 const read=(period:typeof p,m:Metric)=>{
  const filter:OperationsFilter={...global,...period,through:period.through>env.date?env.date:period.through,metric:m};
  const rows=select(filter);
  const {weekdays,timeFrom,timeThrough,...withoutClock}=filter;
  // Match the standard read: only a weekday or clock constraint requires
  // source-local time. The ordinary date filter still uses operationDay().
  const unknown=weekdays?.length||timeFrom||timeThrough
   ?select(withoutClock).filter(row=>!temporalInformationKnown(row,filter)).length
   :0;
  const parts=(row:OperationRow)=>row.parts.filter(part=>operationPartMatches(part,row,filter)&&(part.included||filter.includeExcluded)&&metricMatches(m,part,row));
  return {filter,rows:rows.map(row=>{
   const selected=parts(row);
   return {row,parts:selected,net:sum(selected.map(part=>metricAmount(m,part,row))),gross:sum(selected.map(part=>metricAmount('gross_expenses',part,row)))};
  }).filter(r=>r.parts.length>0),unknown};
 };
 const data=read(p,metric),ids=data.rows.map(r=>r.row.id);
 const prefix=p.from+' — '+data.filter.through+'. ';
 const uncertainty=data.unknown?' Операций без достаточных сведений о дате или времени: '+data.unknown+'.':'';
 const purchases=data.rows.filter(r=>r.row.classification.kind.value==='purchase'&&r.gross>0n);
 const isWhole=(r:typeof purchases[number])=>r.gross===-BigInt(r.row.amountMinor)&&r.gross===r.net&&r.row.parts.every(part=>part.role==='expense'&&(part.included||data.filter.includeExcluded));
 const total=sum(data.rows.map(r=>r.net));
 if(input.mode==='merchant_threshold'){
  const threshold=BigInt(input.sumAboveMinor),cap=BigInt(input.purchaseAtMostMinor);
  const groups=new Map<string,{net:bigint;max:bigint;count:number;partial:boolean}>();
  let unnamed=0;
  for(const entry of data.rows){
   const key=entry.row.classification.merchant.value?.trim();if(!key){unnamed++;continue;}
   const g=groups.get(key)??{net:0n,max:0n,count:0,partial:false};
   g.net+=entry.net;
   if(entry.row.classification.kind.value==='purchase'&&entry.gross>0n){g.count++;if(entry.gross>g.max)g.max=entry.gross;if(!isWhole(entry))g.partial=true;}
   groups.set(key,g);
  }
  const eligible=[...groups].filter(([,g])=>g.count>0&&!g.partial&&g.net>threshold&&g.max<=cap).sort((a,b)=>cmp(a[1].net,b[1].net)||a[0].localeCompare(b[0],'ru'));
  const detail=eligible.slice(0,20).map(([m,g])=>sanitizeText(m)+': чистые расходы '+money(g.net)+', максимальная покупка '+money(g.max)+', покупок '+g.count+'.').join(' ');
  const incomplete=[...groups.values()].some(g=>g.partial)||unnamed>0;
  return {...say(prefix+'Магазинов с чистой суммой строго больше '+money(threshold)+' и максимальной отдельной покупкой не больше '+money(cap)+': '+eligible.length+'. '+detail+
   (eligible.length>20?' Показаны первые 20.':'')+' Сумма и максимум проверены после группировки; крупные покупки не отфильтрованы из исходных данных.'+
   (incomplete?' Частично выбранные покупки и операции без названия не использованы для подтверждения максимума.':'')+uncertainty,ids),
   ...(!incomplete&&!data.unknown&&data.rows.length?{values:{matched_merchant_count:String(eligible.length),matched_merchant_expenses:sum(eligible.map(([,g])=>g.net)).toString()}}:{})};
 }
 if(input.mode==='other_transfer_frequency'){
  const groups=new Map<string,{count:number;total:bigint}>(),parties=new Map(dataset.catalog.counterparties.map(c=>[c.id,c.name]));
  let unknown=0;let unknownSum=0n,max=0;
  for(const entry of data.rows){
   if(entry.net<=0n)continue;
   const id=entry.row.classification.counterparty.value;
   if(!id||!parties.has(id)){unknown++;unknownSum+=entry.net;continue;}
   const g=groups.get(id)??{count:0,total:0n};g.count++;g.total+=entry.net;groups.set(id,g);max=Math.max(max,g.count);
  }
  const leaders=[...groups].filter(([,g])=>g.count===max).sort((a,b)=>a[0].localeCompare(b[0]));
  const leader=leaders.length===1&&!unknown&&!data.unknown?leaders[0]![1]:null;
  return {...say(prefix+'Контрагентов с наибольшим числом исходящих переводов: '+leaders.length+'. '+leaders.slice(0,20).map(([id,g])=>sanitizeText(parties.get(id)!)+': переводов '+g.count+', '+money(g.total)+'.').join(' ')+(leaders.length>20?' Показаны первые 20 равных лидеров.':'')+
   ' Свои подтверждённые переводы исключены по финансовым частям, не по похожему имени. Без установленного контрагента: '+unknown+' операций на '+money(unknownSum)+'. Неизвестные получатели не объединены в одного.'+uncertainty,ids),
   ...(leader?{values:{leading_transfer_total:leader.total.toString(),leading_transfer_count:String(leader.count)}}:{})};
 }
 if(input.mode==='cohort_refund_share'){
  if(!dataset.links||!dataset.activeLinkIds)return say(prefix+'Нет подтверждённых сведений о связях возвратов; доля не рассчитана.',ids);
  if(purchases.some(r=>!isWhole(r)))return say(prefix+'В выборке есть части покупок; долю возвратов целых покупок нельзя определить однозначно.',ids);
  const gross=sum(purchases.map(r=>r.gross));
  if(gross<=0n)return say(prefix+'Нет положительной базы покупок; процент не определён.',ids);
  const cohort=new Map(purchases.map(r=>[r.row.id,r.gross]));
  const links=new Map(dataset.links.filter(l=>l.kind==='refund'&&dataset.activeLinkIds!.has(l.id)).map(l=>[l.id,l]));
  const returns=read(input.next,'refunds'),matched=new Map<string,bigint>(),used=new Set<string>(),unclear=new Set<string>();
  for(const entry of returns.rows)for(const part of entry.parts){
   const candidates=[...new Set(part.basis)].flatMap(id=>{const link=links.get(id);return link?.source_id===entry.row.id?[link]:[];});
   if(!candidates.length){unclear.add(entry.row.id);continue;}
   if(!candidates.some(l=>cohort.has(l.target_id)))continue;
   if(candidates.length!==1){unclear.add(entry.row.id);continue;}
   const target=candidates[0]!.target_id;if(!cohort.has(target))continue;
   matched.set(target,(matched.get(target)??0n)+metricAmount('refunds',part,entry.row));used.add(entry.row.id);
  }
  const deps=[...new Set([...ids,...returns.rows.map(r=>r.row.id)])];
  if([...matched].some(([id,v])=>v>cohort.get(id)!))return say(prefix+'Есть противоречивые суммы возвратов; процент не рассчитан.',deps);
  const returned=sum(matched.values()),summary=refundCohortSummary(gross,returned),bps=BigInt(summary.shareBps);
  return {...say(prefix+'Валовая сумма покупок: '+money(gross)+'. Подтверждённые возвраты за '+input.next.from+' — '+input.next.through+': '+money(returned)+'. Доля подтверждённых возвратов: '+(bps/100n).toString()+','+(bps%100n).toString().padStart(2,'0')+'%. Связанных операций возврата: '+used.size+'. Неоднозначные возвраты: '+unclear.size+'. Знаменатель — валовые выбранные покупки исходного '+(completeMonth(p)?'месяца, не чистые расходы':'периода')+'. Возвраты других покупок и неподтверждённые связи не включены; фильтры сохранены.'+uncertainty+
   (returns.unknown?' Возвратов без достаточных сведений о дате или времени: '+returns.unknown+'.':''),deps),...(data.unknown||returns.unknown?{}:{cohort:summary})};
 }
 let chosen:typeof purchases[number]|undefined;
 if(input.mode==='report_exclude_purchase'){
  // The saved widget counts every row in its scope. The exclusion counts
  // only rows that contribute to expenses, including refunds.
  if(total!==BigInt(input.expectedTotalMinor)||select(input.scopeFilter).length!==input.expectedCount)
   return say(prefix+'Исходная выборка не совпадает с сохранённым отчётом. Повторите исходный расчёт; ничего не исключено.',ids);
  const matches=purchases.filter(r=>-BigInt(r.row.amountMinor)===BigInt(input.amountMinor));
  if(matches.length!==1||!isWhole(matches[0]!))return say(prefix+'Уточните единственную целиком выбранную покупку на '+money(BigInt(input.amountMinor))+'. Исходный отчёт не изменён.',ids);
  chosen=matches[0];
 }else{
  const ranked=[...purchases].sort((a,b)=>cmp(a.gross,b.gross));
  if(!ranked.length||ranked[1]?.gross===ranked[0]!.gross||ranked.some(r=>!isWhole(r)))return say(prefix+'Нельзя однозначно выбрать одну крупнейшую целую покупку. Уточните покупку или область; исходные расходы сохранены.',ids);
  chosen=ranked[0];
 }
 if(!chosen)throw new TypeError('TASK_REPORT_EXCLUSION_SCOPE');
 const remaining=total-chosen.net,refunds=sum(data.rows.flatMap(r=>r.parts.map(part=>metricAmount('refunds',part,r.row))));
 const detail='Исходные чистые расходы: '+money(total)+'. Исключена только покупка '+operationDay(chosen.row.date)+' '+name(chosen.row)+' на '+money(chosen.net)+'. Возвраты сохранены: '+money(refunds)+'. Чистые расходы после исключения: '+money(remaining)+'. Операций после исключения: '+(data.rows.length-1)+'.';
 if(input.mode==='report_exclude_purchase')return say(prefix+detail+' Это предварительный пересчёт, исходный отчёт не изменён.'+uncertainty,ids);
 const days=BigInt(Math.round((Date.parse(p.through)-Date.parse(p.from))/86400000)+1);
 const average=round(remaining,days);
 return {...say(prefix+detail+' Все календарные дни месяца: '+days+'. Средние расходы на день: '+money(average)+'. Дни без операций входят в знаменатель; крупнейшая покупка выбрана один раз до исключения.'+uncertainty,ids),
  ...(!data.unknown?{values:{expenses_without_largest:remaining.toString(),daily_expenses_without_largest:average.toString()}}:{})};
}
