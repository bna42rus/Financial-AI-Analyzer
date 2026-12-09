import type {OperationsFilter} from '../../../finance-core/src/operations.ts';
import type {Condition} from '../task-context.ts';
import {foldSource} from './source-literals.ts';

const banks=[
 {id:'tbank',name:/^(?:т[ -]?банк(?:у|а|е)?|тинькофф|t-?bank)$/u},
 {id:'sber',name:/^(?:сбер(?:банк)?(?:у|а|е)?|sber(?:bank)?)$/u},
 {id:'ozon',name:/^(?:ozon|озон)(?:[ -]банк(?:у|а|е)?)?$/u},
] as const;

export function literalReadFilter(field:Condition,expression:string):OperationsFilter|null{
 const text=foldSource(expression);
 if(field==='bank'){
  const exclude=text.startsWith('кроме '),name=exclude?text.slice(6):text;
  const bank=banks.find(entry=>entry.name.test(name));
  return bank?(exclude?{excludedBank:bank.id}:{bankId:bank.id}):null;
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
