import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {createOperationSelector,operationPartMatches} from '../../../packages/finance-core/src/operations.ts';
import type {OperationRow,OperationsCatalog,OperationsFilter} from '../../../packages/finance-core/src/operations.ts';
import {metricAmount} from '../../../packages/finance-core/src/metrics.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import {ledgerModeInFamily,ledgerRequestSupported,merchantRankingLimit} from '../../../packages/analyzer/src/next/purchase-analytics.ts';
import type {PurchaseAnalyticsRequest,PurchasePeriod} from '../../../packages/analyzer/src/next/purchase-analytics.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
import {extendedLedgerAnalytics} from './analyzer-next-extended-ledger.ts';
import type {LedgerAdditionalEvidence} from './analyzer-next-extended-ledger.ts';

export type Dataset={catalog:OperationsCatalog;rows:OperationRow[];links:readonly {id:string;kind:string;source_id:string;target_id:string}[];activeLinkIds:ReadonlySet<string>;evidence?:LedgerAdditionalEvidence};
const sum=(values:readonly bigint[])=>values.reduce((a,b)=>a+b,0n);
const money=(minor:bigint)=>factDisplay(minor.toString(),'money');
const rounded=(n:bigint,d:bigint)=>n<0n?-((-n+d/2n)/d):(n+d/2n)/d;
const limit=' Расчёт по сохранённым операциям; полнота выписок не подтверждена.';
const name=(row:OperationRow)=>sanitizeText(row.classification.merchant.value||'Без названия');
const periodLabel=(p:PurchasePeriod)=>p.from+' — '+p.through;
const cmp=(a:bigint,b:bigint)=>a>b?-1:a<b?1:0;
function purchaseEffects(a:{count:number;gross:bigint},b:{count:number;gross:bigint}){
 if(!a.count||!b.count)return ' В одном из периодов нет покупок; разложение на частоту и средний чек не определяется.';
 const n=BigInt(a.count),m=BigInt(b.count),frequency=rounded((m-n)*a.gross,n);
 return ' Средний чек: '+money(rounded(a.gross,n))+' → '+money(rounded(b.gross,m))+'. Влияние количества покупок: '+money(frequency)+'. Влияние среднего чека: '+money(b.gross-a.gross-frequency)+'.';
}

/** Reuses the canonical terminal-part selector and metrics, not bank debits
 * or a second financial accounting engine. Each comparison is one snapshot.
 * Explicit period replaces only the ordinary operation-date range; every
 * other UI constraint, including fixed operation IDs, is preserved. */
export function purchaseAnalytics(request:PurchaseAnalyticsRequest,global:OperationsFilter,dataset:Dataset):{text:string;dependencyIds:string[];summary?:{medianTwice?:bigint;count?:number;remaining?:bigint}}{
 const say=(text:string,ids:Iterable<string>=[],summary?:{medianTwice?:bigint;count?:number;remaining?:bigint})=>({text,dependencyIds:[...new Set(ids)],summary});
 if(!ledgerRequestSupported(request))return say('Для этого режима не установлен допустимый расчёт.');
 if(!ledgerModeInFamily(request.analysis,'purchase'))return extendedLedgerAnalytics(request,global,dataset);
 if('period'in request&&request.comparison){
  const {comparison,...base}=request;
  const a=purchaseAnalytics(base,global,dataset),b=purchaseAnalytics({...base,period:comparison},global,dataset);
  let delta=' Сопоставление рассчитано заново на одной области данных.';
  if(a.summary?.remaining!==undefined&&b.summary?.remaining!==undefined)delta+=' Разница второго результата относительно первого: '+money(b.summary.remaining-a.summary.remaining)+'.';
  else if(a.summary?.medianTwice!==undefined&&b.summary?.medianTwice!==undefined){const difference=b.summary.medianTwice-a.summary.medianTwice;delta+=' Разница медианных чеков: '+(difference%2n===0n?money(difference/2n):money(difference/2n)+(difference>0n?' + 0,5 коп.':' − 0,5 коп.'))+'.';}
  else delta+=' Числовая разница не определена для неполного расчёта.';
  return say('Первый период: '+a.text+' Второй период: '+b.text+delta,[...a.dependencyIds,...b.dependencyIds]);
 }
 // A UI metric is an actual restriction, not permission to change its
 // meaning. Posted-date basis also needs its own explicit calendar contract.
 if(global.metric&&global.metric!=='expenses'||global.calendarBasis==='posted')
  return say('Для этого расчёта нужен отбор по расходам и датам операций. Текущий фильтр не изменён.');
 const select=createOperationSelector(dataset.rows,dataset.catalog);
 const read=(period:PurchasePeriod)=>{
  const filter={...global,...period,metric:'expenses' as const};
  const rows=select(filter);
  const portions=(row:OperationRow)=>row.parts.filter(p=>operationPartMatches(p,row,filter)&&(p.included||filter.includeExcluded));
  const purchases=rows.filter(row=>row.classification.kind.value==='purchase').map(row=>({row,amount:sum(portions(row).map(p=>metricAmount('gross_expenses',p,row)))})).filter(p=>p.amount>0n);
  const total=sum(rows.map(row=>sum(portions(row).map(p=>metricAmount('expenses',p,row)))));
  return {rows,portions,purchases,total,gross:sum(purchases.map(p=>p.amount))};
 };
 const sample=(p:{row:OperationRow;amount:bigint})=>operationDay(p.row.date)+' '+name(p.row)+' — '+money(p.amount);
 if('period'in request){
  const data=read(request.period),ids=data.rows.map(r=>r.id),ranked=[...data.purchases].sort((a,b)=>cmp(a.amount,b.amount)||operationDay(a.row.date).localeCompare(operationDay(b.row.date))||a.row.id.localeCompare(b.row.id));
  const prefix=periodLabel(request.period)+'. ';
  if(request.analysis==='above_median'){
   if(!ranked.length)return say(prefix+'Нет покупок для расчёта медианного чека.'+limit,ids);
   const n=ranked.length,mid=Math.floor(n/2),twice=n%2?ranked[mid]!.amount*2n:ranked[mid-1]!.amount+ranked[mid]!.amount;
   const selected=ranked.filter(p=>p.amount*2n>twice);
   const threshold=twice%2n===0n?money(twice/2n):money(twice/2n)+' + 0,5 коп.';
   return say(prefix+'Медианный чек: '+threshold+'. Покупок строго дороже: '+selected.length+' из '+n+'. Их сумма до возвратов: '+money(sum(selected.map(p=>p.amount)))+'.'+
    (selected.length?' '+selected.slice(0,20).map(sample).join('; ')+'.':'')+(selected.length>20?' Показаны первые 20 крупнейших покупок.':'')+limit,ids,{medianTwice:twice,count:selected.length});
  }
  if(ranked.length>3&&ranked[2]!.amount===ranked[3]!.amount)
   return say(prefix+'На границе трёх крупнейших покупок одинаковая сумма. Уточните, какие из равных покупок исключить; итог не изменён.'+limit,ids);
  const chosen=ranked.slice(0,3),removed=new Set(chosen.map(p=>p.row.id));
  // Do not guess refund attribution when the current UI selected only
  // a component of a purchase or a single allocation of the refund.
  if(chosen.some(p=>p.amount!==sum(p.row.parts.filter(part=>part.included||global.includeExcluded).map(part=>metricAmount('gross_expenses',part,p.row)))))
   return say(prefix+'Выбраны только части некоторых крупных покупок. Для исключения целых покупок и связанных возвратов уточните область расчёта.'+limit,ids);
  const active=new Map(dataset.links.filter(l=>['refund','expense_reimbursement','reversal'].includes(l.kind)&&dataset.activeLinkIds.has(l.id)).map(l=>[l.id,l]));
  let removedNet=0n,linkedReduction=0n;
  for(const row of data.rows)for(const p of data.portions(row)){
   if(removed.has(row.id)){removedNet+=metricAmount('expenses',p,row);continue;}
   if(BigInt(p.amountMinor)<=0n)continue;
   const targets=new Set(p.basis.flatMap(id=>{const link=active.get(id);return link&&link.source_id===row.id?[link.target_id]:[];}));
   if(![...targets].some(id=>removed.has(id)))continue;
   if([...targets].some(id=>!removed.has(id)))return say(prefix+'Один возврат относится к нескольким покупкам; невозможно однозначно исключить его без уточнения.'+limit,ids);
   const reduction=metricAmount('expense_reductions',p,row);linkedReduction+=reduction;
  }
  return say(prefix+'Исходные чистые расходы: '+money(data.total)+'. Исключаем покупок: '+chosen.length+'. Их валовая сумма: '+money(sum(chosen.map(p=>p.amount)))+'. Связанные уменьшения расходов в выбранном периоде: '+money(linkedReduction)+'. Чистые расходы без них: '+money(data.total-removedNet+linkedReduction)+'.'+
   (chosen.length?' '+chosen.map(sample).join('; ')+'.':'')+' Операции не изменены.'+limit,ids,{remaining:data.total-removedNet+linkedReduction});
 }
 const before=read(request.before),after=read(request.after),ids=[...before.rows,...after.rows].map(r=>r.id);
 const prefix=periodLabel(request.before)+' / '+periodLabel(request.after)+'. ';
 if(request.analysis==='frequency_change'){
  const n=BigInt(before.purchases.length),m=BigInt(after.purchases.length),delta=after.gross-before.gross;
  const start='Покупок: '+n+' → '+m+'. Сумма покупок до возвратов: '+money(before.gross)+' → '+money(after.gross)+'. Изменение: '+money(delta)+'.';
  // Exact identity: S1-S0=(N1-N0)*S0/N0+(S1/N1-S0/N0)*N1.
  // Round the first effect once and allocate only its rounding remainder
  // to the second so their displayed minor units conserve the total.
  const effects=purchaseEffects({count:before.purchases.length,gross:before.gross},{count:after.purchases.length,gross:after.gross});
  return say(prefix+start+effects+(n&&m?' Это арифметическое разложение, не доказательство причин.':'')+limit,ids);
 }
 // Store grouping follows the recorded merchant identity as displayed;
 // no fuzzy merge of names and no inference about the underlying company.
 const group=(data:ReturnType<typeof read>)=>{
  const result=new Map<string,{net:bigint;gross:bigint;count:number}>();
  for(const row of data.rows){
   const key=row.classification.merchant.value||'Без названия',value=result.get(key)??{net:0n,gross:0n,count:0};
   value.net+=sum(data.portions(row).map(p=>metricAmount('expenses',p,row)));result.set(key,value);
  }
  for(const p of data.purchases){const value=result.get(p.row.classification.merchant.value||'Без названия')!;value.count++;value.gross+=p.amount;}
  return result;
 };
 const a=group(before),b=group(after);
 const matches=[...a].flatMap(([merchant,x])=>{const y=b.get(merchant)??{net:0n,gross:0n,count:0};return y.net>x.net&&y.count<x.count?[{merchant,x,y,delta:y.net-x.net}]:[];})
  .sort((x,y)=>cmp(x.delta,y.delta)||x.merchant.localeCompare(y.merchant,'ru'));
 const maxRows=request.merchantDisplay?.top??merchantRankingLimit;
 const lines=matches.slice(0,maxRows).map(r=>{
  const label=sanitizeText(r.merchant)+': '+money(r.x.net)+' → '+money(r.y.net)+', покупок '+r.x.count+' → '+r.y.count+'.';
  if(!request.merchantDisplay?.explain)return label;
  const other=r.delta-(r.y.gross-r.x.gross);
  return label+purchaseEffects(r.x,r.y)+(other?' Разница между изменением чистых расходов и суммы покупок: '+money(other)+'.':'');
 });
 return say(prefix+'Магазинов с ростом чистых расходов и снижением числа покупок: '+matches.length+'.'+
  (lines.length?' '+lines.join(' '):'')+(matches.length>maxRows?' Показаны первые '+maxRows+' по росту расходов.':'')+
  (request.merchantDisplay?.explain&&lines.length?' Разложение арифметическое. Изменение среднего чека само по себе не подтверждает изменение цен.':'')+
  ' Группировка по сохранённым названиям, возвраты относятся к своему периоду и сохранённому получателю.'+limit,ids);
}
