import type {OperationsFilter} from '../../../finance-core/src/operations.ts';
import type {Condition} from '../task-context.ts';
import {foldSource,namedSourceRole,namedSourceSpans,sourceNameIndex,sourceOccurrences} from './source-literals.ts';
import type {Environment} from './tasks.ts';
import {isExactPeriodLiteral,periodExpression} from './period.ts';
import {singleWeekday} from './weekdays.ts';

import {legacyBankLiteral,ownerBankLiteral} from '../../../finance-core/src/bank-directory.ts';

export function explicitBankRole(question:string,expression:string):boolean{
 const q=foldSource(question),e=foldSource(expression).replace(/^"|"$/gu,'');
 if(!e)return false;
 return sourceOccurrences(expression,question).some(span=>/(?:^| )(?:банку|банке|банка|банк|всем банкам) "?$/u.test(q.slice(0,span.start).replace(/,?\s*$/u,' ')))||
  (e.startsWith('кроме ')&&q.includes('по всем банкам, '+e)||e.startsWith('кроме ')&&q.includes('по всем банкам '+e));
}
export function literalReadFilter(field:Condition,expression:string,owned?:readonly string[]):OperationsFilter|null{
 const text=foldSource(expression);
 if(field==='bank'){
  const exclude=text.startsWith('кроме '),name=exclude?text.slice(6):text;
  const bank=owned?ownerBankLiteral(name.replace(/^"|"$/gu,''),owned,true):legacyBankLiteral(name);
  return bank?(exclude?{excludedBank:bank}:{bankId:bank}):null;
 }
 if(field==='categories'&&/^(?:без категории|без назначенной категории|нет категории)$/u.test(text))return {uncategorized:true};
 if(field==='categories'&&/^(?:без подкатегории|есть категория, но нет подкатегории)$/u.test(text))
  return {noSubcategory:true,...(text.startsWith('есть')?{uncategorized:false}:{})};
 if(field==='counterparties'&&/^(?:без (?:(?:привязанного|выбранного|указанного|назначенного) )?контрагента|нет контрагента|без привязки к контрагенту|контрагент (?:еще )?не (?:указан|привязан|назначен)|без карточки контрагента)$/u.test(text))return {noCounterparty:true};
 if(field==='refund'&&/^(?:возврат|возвраты|возвраты покупок)$/u.test(text))return {refund:true};
 if(field==='inclusion'&&/^(?:включая исключенные операции|вместе с исключенными операциями|все списания|всех списаний|суммы всех списаний|общей суммы списаний)$/u.test(text))return {inclusion:'any',includeExcluded:true};
 if(field==='inclusion'&&/^(?:учтенные расходы|учтенными расходами|учтенные в аналитике расходы|мои расходы|в мои расходы)$/u.test(text))return {inclusion:'included'};
 if(field==='transfer'&&/^(?:перевод|переводы|переводов)$/u.test(text))return {transfer:true};
 if(field==='linked'&&/^(?:возвраты,? )?(?:еще не связаны с покупками|не привязанные к покупкам|не полностью связанные с покупками|не полностью привязанные к покупкам)$/u.test(text))return {refundRemainder:true};
 if(field==='linked'&&/^(?:возвраты без связи|непривязанных частей возвратов)$/u.test(text))return {refundRemainder:true};
 if(field==='linked'&&text==='без связи')return {linked:false};
 if(field==='possibleDuplicate'&&/^(?:возможные дубли|подозрительные дубли|возможные дубликаты)$/u.test(text))return {possibleDuplicate:true};
 if(field==='role'&&/^(?:не определен[аыо]? как доход или расход|с неопределенным финансовым смыслом|финансовый смысл которых (?:мы )?(?:еще )?не определили|неразобранные (?:операции|движения))$/u.test(text))return {role:'unresolved'};
 if(field==='inclusion'&&/^(?:исключен(?:о|ные|ных) из аналитики|по отключенному(?: от аналитики)?(?: счету)?|отключенный от аналитики счет)$/u.test(text))return {inclusion:'excluded',includeExcluded:true};
 if(field==='kind'&&/^возврат(?:ы|ов)?$/u.test(text))return {kind:'refund'};
 if(field==='kind'&&/^(?:покуп(?:ка|ку|ки|ок)|средний чек)$/u.test(text))return {kind:'purchase'};
 if(field==='amount'&&/^(?:платежи|списания|списаний|списано|списали)$/u.test(text))return {amountThrough:'-1',amountBasis:'signed_operation'};
 if(field==='amount'&&/^(?:поступления|поступлений|зачисления|зачислений|поступило|зачислено)$/u.test(text))return {amountFrom:'1',amountBasis:'signed_operation'};
 return null;
}

/** Recover one exact source slice for one closed, named condition. An
 * occurrence in another role or an ambiguous catalog can't supply evidence. */
export function namedReadEvidence(field:string,expression:string,env:Environment):string|null{
 if(sourceOccurrences(expression,env.question).length)return null;
 const spans=namedSourceSpans(env.question);
 if(field==='bank'){
  const wanted=literalReadFilter('bank',expression,env.ownedBankIds);
  if(!wanted)return null;
  const bankMatches=spans.flatMap(span=>{
   const filter=literalReadFilter('bank',span.text,explicitBankRole(env.question,span.text)?env.ownedBankIds:undefined);
   if(!filter)return [];
   const prefix=foldSource(env.question.slice(0,span.start));
   if(filter.excludedBank){
    if(/(?:^| )(?:не|без|кроме|исключая)$/u.test(prefix))return [];
   }else if(!/(?:^| )(?:по|в|у)$/u.test(prefix)||/(?:^| )(?:не|без|кроме|исключая) (?:по|в|у)$/u.test(prefix))return [];
   if(Object.values(env.catalog).some(items=>items.some(item=>foldSource(item.name)===foldSource(span.text))))return [];
   return [{...span,filter}];
  });
  const explicit=bankMatches.filter(hit=>!bankMatches.some(other=>other.start<=hit.start&&other.end>=hit.end&&other!==hit));
  return explicit.length===1&&explicit[0]!.filter.bankId===wanted.bankId&&explicit[0]!.filter.excludedBank===wanted.excludedBank?explicit[0]!.text:null;
 }
 if(field!=='categories'&&field!=='accounts'&&field!=='counterparties')return null;
 const names=env.catalog[field].map(item=>item.name);
 const hits=spans.flatMap(span=>{
  if(!namedSourceRole(field,span.start,env.question))return [];
  try{return [{...span,index:sourceNameIndex(field,span.text,env.question,names)}];}
  catch(error){if(error instanceof TypeError)return [];throw error;}
 });
 const explicit=hits.filter(hit=>!hits.some(other=>other.start<=hit.start&&other.end>=hit.end&&other!==hit));
 if(explicit.length!==1)return null;
 const hit=explicit[0]!;
 try{
  return sourceNameIndex(field,expression,expression,names)===hit.index?hit.text:null;
 }catch(error){if(error instanceof TypeError)return null;throw error;}
}

// The finance engine uses minutes. "С" includes the minute, "после" skips it.
export function clockFromQuestion(question:string){
 const source=foldSource(question);
 const explicit=/(?:^|\s)(после|с) (\d{1,2}):(\d{2})(?![\d:])/u.exec(source);
 const wholeHour=/(?:^|\s)после (\d{1,2}) часов(?![\p{L}\d])/u.exec(source);
 if(!explicit&&!wholeHour)return null;
 const h=Number(explicit?.[2]??wholeHour![1]),m=Number(explicit?.[3]??0);
 if(h>23||m>59)return null;
 const minutes=h*60+m+(explicit?.[1]==='с'?0:1);
 if(minutes>=24*60)return null;
 return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
}


/** Two explicit date roles or an exact bounded local clock with one weekday.
 * Only full utterances enter this proof; no partial match discards a clause. */
export function exactTemporalRead(question:string,date:string){
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 const dual=/^(?:найди|покажи|выведи) (покупки) ((?:за|в|с) .+?),? (?:проведенные|проведённые|проведенные банком|проведенные по счету) ((?:за|в|с) .+)$/u.exec(q);
 if(dual&&isExactPeriodLiteral(dual[2]!,date)&&isExactPeriodLiteral(dual[3]!,date))
  return {kind:'dual' as const,purchase:dual[1]!,operation:dual[2]!,posted:dual[3]!,operationPeriod:periodExpression(dual[2]!,dual[2]!,date),postedPeriod:periodExpression(dual[3]!,dual[3]!,date)};
 const window=/^(?:найди|покажи|выведи) (платежи|списания) (?:после \d{1,2}(?::\d{2}| часов)|с \d{1,2}:\d{2}),? (?:но )?до (полуночи|\d{1,2}:\d{2}),? (по (?:понедельникам|вторникам|средам|четвергам|пятницам|субботам|воскресеньям)) ((?:за|в|с) .+)$/u.exec(q);
 if(!window||!isExactPeriodLiteral(window[4]!,date))return null;
 const from=clockFromQuestion(q),weekday=singleWeekday(window[3]!);
 let through='23:59';
 if(window[2]!=='полуночи'){
  const [h=0,m=0]=window[2]!.split(':').map(Number);
  if(h>23||m>59||h*60+m===0)return null;
  const minute=h*60+m-1;through=String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
 }
 if(!from||from>through||weekday===null)return null;
 return {kind:'window' as const,amount:window[1]!,period:window[4]!,days:[weekday],clock:{from,through},operationPeriod:periodExpression(window[4]!,window[4]!,date)};
}
