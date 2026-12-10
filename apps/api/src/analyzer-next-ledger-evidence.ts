import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {queryOperations,operationPartMatches} from '../../../packages/finance-core/src/operations.ts';
import type {OperationRow,OperationsCatalog} from '../../../packages/finance-core/src/operations.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';

import type {LedgerEvidence} from '../../../packages/analyzer/src/next/ledger-evidence.ts';
import {scopedSelection} from './analyzer-next-scoped-selection.ts';

const names={user:'вручную',personal_rule:'личным правилом',global_rule:'общим правилом',bank:'из сведений банка',
 deterministic_system_rule:'системным правилом',ai:'по подсказке Анализатора'} as const;

export function ledgerEvidence(input:LedgerEvidence,env:Environment,dataset:{catalog:OperationsCatalog;rows:OperationRow[];links?:readonly {id:string;kind:string;source_id:string;target_id:string}[];activeLinkIds?:ReadonlySet<string>}){
 if(input.kind==='scoped_selection')return scopedSelection(input,env,dataset);
 const {catalog,rows}=dataset;
 const say=(text:string,dependencyIds:string[]=[])=>({text,dependencyIds});
 if(input.kind==='category_children'){
  const children=catalog.categories.filter(c=>c.parentId===input.categoryId).map(c=>c.name+(c.hidden?' (скрыта)':''));
  return say(children.length?'Дочерние категории: '+children.join(', ')+'.':'У выбранной категории нет подкатегорий.');
 }
 if(input.kind==='refund_origin'){
  const base={...env.global.filter,calendarBasis:'operation' as const};
  const refundFilter={...base,...input.refund,metric:'refunds' as const};
  const purchaseFilter={...base,...input.purchase,metric:'gross_expenses' as const};
  const purchases=new Map(queryOperations(rows,catalog,{filter:purchaseFilter,sort:'date',direction:'asc',group:'none'}).operations.map(row=>[row.id,row]));
  const refunds=new Map(queryOperations(rows,catalog,{filter:refundFilter,sort:'date',direction:'asc',group:'none'}).operations.map(row=>[row.id,row]));
  const pairs=(dataset.links??[]).flatMap(link=>{
   if(link.kind!=='refund'||!dataset.activeLinkIds?.has(link.id))return [];
   const refund=refunds.get(link.source_id),purchase=purchases.get(link.target_id);
   if(!refund||!purchase)return [];
   const amount=refund.parts.filter(part=>part.basis.includes(link.id)&&operationPartMatches(part,refund,refundFilter)&&(part.included||refundFilter.includeExcluded)).reduce((n,part)=>n+BigInt(part.amountMinor),0n);
   return amount>0n?[{refund,purchase,amount}]:[];
  });
  const rule='В отчёте по датам операций чистые расходы уменьшаются в день возврата, а не задним числом в день покупки.';
  if(pairs.length!==1)return say(rule+' Не удалось однозначно подтвердить один учитываемый возврат, связанный с покупкой в указанном периоде. Уточните даты или сумму; без подтверждённой связи причину не предполагаю.');
  const {refund,purchase,amount}=pairs[0]!;
  const money=(amount/100n).toLocaleString('ru-RU').replace(/\s/gu,' ')+(amount%100n?','+(amount%100n).toString().padStart(2,'0'):'')+' ₽';
  return say('Подтверждена связь: покупка от '+operationDay(purchase.date)+', возврат от '+operationDay(refund.date)+'. Возврат уменьшает чистые расходы на '+money+'. '+rule,[purchase.id,refund.id]);
 }
 if(input.kind==='operation_dates'){
  const operations=queryOperations(rows,catalog,{filter:{...env.global.filter,from:input.date,through:input.date,calendarBasis:'operation',
   amountBasis:'absolute_operation',amountFrom:input.minor,amountThrough:input.minor,kind:'purchase'},sort:'date',direction:'asc',group:'none'}).operations;
  const row=operations.length===1?operations[0]:undefined;
  const rule='В отчёте по умолчанию отбор идёт по дате операции. Дата проводки используется при явном выборе этого признака.';
  if(!row)return say(rule+' По дате и сумме не удалось однозначно найти покупку.');
  return say('Дата операции — '+operationDay(row.date)+'. '+(row.postedDate?'Дата проводки — '+operationDay(row.postedDate)+'.':'Дата проводки не сохранена.')+' '+rule,[row.id]);
 }
 const target=catalog.categories.find(c=>c.id===input.categoryId);
 if(!target)return say('Не удалось однозначно определить категорию, о которой вы спрашиваете.');
 const operations=queryOperations(rows,catalog,{filter:{...env.global.filter,...input.period},sort:'date',direction:'asc',group:'none'}).operations
  .filter(row=>{
   const name=foldSource(row.classification.merchant.value);
   return (name===input.merchant||name.length>=4&&/^[а-я]+$/u.test(name)&&[name+'а',name+'я'].includes(input.merchant))&&
    (row.classification.category.value===target.id||row.classification.subcategory.value===target.id)&&BigInt(row.amountMinor)<0n;
  });
 const row=operations.length===1?operations[0]:undefined;
 if(!row)return say('Не нашёл однозначного списания с таким получателем и категорией. По совпадению названий причину назначения установить нельзя.');
 const selected=target.parentId?row.classification.subcategory:row.classification.category;
 const conflict=row.reviewReasons.some(r=>r==='category_conflict'||r==='conflicting_rules');
 const low=row.reviewReasons.includes('low_category_confidence');
 const quality=conflict?' Сохранён конфликт назначения категории или правил. Это повод для проверки, а не доказанная ошибка.':low?' Сохранён признак низкой уверенности в категории. Это кандидат на проверку, а не доказанная ошибка.':' По сохранённому источнику нет доказательства неправильности категории.';
 return say('В операции от '+operationDay(row.date)+' категория «'+target.name+'» назначена '+names[selected.source]+
  '. Это сохранённый источник назначения. Подробное условие правила по одной операции не видно.'+quality+
  (selected.userVerified?' Ручное подтверждение сохранено.':'')+' Без достаточного основания другую категорию не назначаю.',[row.id]);
}
