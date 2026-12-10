/** Current, read-only accounting-quality inspection. A parent can have
 * several review reasons, but its selected terminal portions are counted once. */
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {createOperationSelector,operationPartMatches,temporalInformationKnown} from '../../../packages/finance-core/src/operations.ts';
import type {OperationRow,OperationsFilter} from '../../../packages/finance-core/src/operations.ts';
import {metricAmount} from '../../../packages/finance-core/src/metrics.ts';
import {assessStatementCoverage,statementCoverageAssessmentText} from '../../../packages/finance-core/src/statement-coverage.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
import type {PurchasePeriod} from '../../../packages/analyzer/src/next/purchase-analytics.ts';
import type {Dataset} from './analyzer-next-purchase-analysis.ts';

import type {LedgerFamilyMode} from '../../../packages/analyzer/src/next/purchase-analytics.ts';
type Mode=LedgerFamilyMode<'review'>;
const abs=(n:bigint)=>n<0n?-n:n;
const money=(n:bigint)=>factDisplay(n.toString(),'money');
const labels:Record<string,string>={user_requested_review:'отмечено пользователем',possible_duplicate:'возможный дубль',unresolved_role:'не определена финансовая роль',unresolved_transfer:'не определён смысл перевода',unlinked_refund:'не связан возврат',category_not_defined:'не определена категория',low_category_confidence:'низкая уверенность в категории',category_conflict:'конфликт категории',dependency_conflict:'конфликт связи',component_conflict:'конфликт частей операции',conflicting_rules:'конфликт правил',incomplete_credit_data:'неполные сведения о кредите',source_timezone_unknown:'неизвестен часовой пояс операции',posted_timezone_unknown:'неизвестен часовой пояс проводки',source_timezone_conflict:'конфликт даты операции',posted_timezone_conflict:'конфликт даты проводки',unsupported_installment_contract:'неподдерживаемая схема рассрочки'};
const say=(text:string,dependencyIds:string[]=[])=>({text,dependencyIds:[...new Set(dependencyIds)]});
export function reviewLedgerAnalytics(mode:Mode,period:PurchasePeriod,global:OperationsFilter,dataset:Dataset){
 const prefix=period.from+' — '+period.through+'. ';
 // A metric restriction cannot be silently removed: it could hide precisely
 // the unresolved portions the user asked to audit.
 if(global.metric&&global.metric!=='operation_count')return say(prefix+'Снимите фильтр показателя для проверки всех финансовых ролей. Текущая область не расширена.');
 if(global.calendarBasis==='posted')return say(prefix+'Для проверки сумм выберите даты операций. Даты проводок не подменены датами операций.');
 const end=dataset.evidence?.asOf&&dataset.evidence.asOf<period.through?dataset.evidence.asOf:period.through;
 if(end<period.from)return say(prefix+'Период ещё не наступил. Будущие операции не считаю фактом.');
 const filter={...global,from:period.from,through:end};
 const rows=createOperationSelector(dataset.rows,dataset.catalog)(filter).filter(row=>temporalInformationKnown(row,filter));
 const selected=rows.map(row=>{
  const parts=row.parts.filter(p=>operationPartMatches(p,row,filter));
  const included=parts.filter(p=>p.included||global.includeExcluded===true);
  const reviewReasons=[...new Set([...row.reviewReasons,...(parts.some(p=>p.role==='unresolved')?['unresolved_role']:[])])].sort();
  const total=parts.reduce((n,p)=>n+abs(BigInt(p.amountMinor)),0n);
  const unresolved=included.reduce((n,p)=>n+metricAmount('unresolved',p,row),0n);
  return {row,parts,included,reviewReasons,total,unresolved};
 });
 const flagged=selected.filter(p=>p.reviewReasons.length);
 const sum=(values:bigint[])=>values.reduce((a,b)=>a+b,0n);
 const sample=(row:OperationRow)=>operationDay(row.date)+' '+sanitizeText(row.classification.merchant.value||'Без названия');
 const scopeNote=' Ничего не изменено. Отсутствие признаков не подтверждает полноту выписок.'+(end<period.through?' Будущие даты после '+end+' не проверялись.':'');
 if(mode==='transfer_meaning'){
  // Use only canonical selected terminal parts. A parent can contain a
  // confirmed own transfer and an unresolved remainder; never assign the
  // entire transaction the role of one linked portion.
  const ownLinks=new Set(dataset.links.filter(l=>l.kind==='own_transfer'&&dataset.activeLinkIds.has(l.id)).map(l=>l.id));
  const groups=['own','income','expense','neutral','unresolved'] as const;
  type Group=typeof groups[number];
  const totals=new Map<Group,{incoming:bigint;outgoing:bigint}>(groups.map(g=>[g,{incoming:0n,outgoing:0n}]));
  const classified=selected.filter(item=>['transfer_in','transfer_out','own_transfer'].includes(item.row.classification.kind.value)).flatMap(item=>{
   const included=item.included.filter(p=>BigInt(p.amountMinor)!==0n);
   return included.length?[{row:item.row,parts:included.map(p=>({p,group:(p.role==='neutral'&&p.basis.some(id=>ownLinks.has(id))?'own':p.role) as Group}))}]:[];
  });
  const uncertain=classified.filter(item=>item.parts.some(x=>x.group==='unresolved'));
  for(const item of classified)for(const {p,group} of item.parts){
   const amount=BigInt(p.amountMinor),bucket=totals.get(group)!;
   if(amount>0n)bucket.incoming+=amount;else bucket.outgoing-=amount;
  }
  const describe=(group:Group,label:string)=>{const x=totals.get(group)!;return label+': входящие '+money(x.incoming)+', исходящие '+money(x.outgoing)+'.';};
  const incoming=sum([...totals.values()].map(x=>x.incoming)),outgoing=sum([...totals.values()].map(x=>x.outgoing));
  const details=uncertain.slice(0,20).map(item=>sample(item.row)+' — '+money(sum(item.parts.filter(x=>x.group==='unresolved').map(x=>abs(BigInt(x.p.amountMinor)))))).join('; ');
  return say(prefix+'Переводов в выбранной области: '+classified.length+'. Входящий оборот: '+money(incoming)+'. Исходящий оборот: '+money(outgoing)+'. '+
   [describe('own','Подтверждённые связи своих переводов'),describe('income','Назначенная роль дохода'),describe('expense','Назначенная роль расхода'),describe('neutral','Прочая назначенная нейтральная роль'),describe('unresolved','Неопределённый смысл')].join(' ')+
   ' Операций с неопределённым остатком: '+uncertain.length+'.'+(details?' Нуждается в вашем подтверждении: '+details+'.':'')+(uncertain.length>20?' Показаны первые 20.':'')+
   ' Входящий и исходящий обороты не являются доходами и расходами сами по себе. Сохранённая роль не доказывает личную цель перевода. Не угадываю по имени, знаку или сумме.'+scopeNote,classified.map(x=>x.row.id));
 }
 if(mode==='category_audit'){
  // A stored conflict is stronger evidence than a candidate, but it does
  // not establish that the user's manual category is objectively wrong.
  const conflicts=new Set(['category_conflict','conflicting_rules']),candidateReasons=new Set(['category_not_defined','low_category_confidence']);
  const audited=selected.flatMap(item=>{
   const eligible=item.included.filter(p=>p.role==='income'||p.role==='expense');
   if(!eligible.length)return [];
   const conflict=item.reviewReasons.some(r=>conflicts.has(r)),candidate=eligible.some(p=>!p.categoryId)||item.reviewReasons.some(r=>candidateReasons.has(r));
   if(!conflict&&!candidate)return [];
   const why=[...item.reviewReasons.filter(r=>conflicts.has(r)||candidateReasons.has(r)).map(r=>labels[r]??r)];
   if(eligible.some(p=>!p.categoryId)&&!why.includes('не определена категория'))why.push('не определена категория');
   return [{row:item.row,conflict,why,total:sum(eligible.map(p=>abs(BigInt(p.amountMinor))))}];
  });
  const recorded=audited.filter(x=>x.conflict),candidates=audited.filter(x=>!x.conflict);
  const items=audited.slice(0,20).map(x=>sample(x.row)+' — '+money(x.total)+' ('+x.why.join(', ')+')'+(x.row.classification.category.userVerified?' [ручное подтверждение]':'')).join('; ');
  return say(prefix+'Операций с сохранённым конфликтом назначения: '+recorded.length+'. Их сумма: '+money(sum(recorded.map(x=>x.total)))+
   '. Других кандидатов на проверку категории: '+candidates.length+'. Их сумма: '+money(sum(candidates.map(x=>x.total)))+
   '. Уникальных операций с признаками: '+audited.length+'.'+(items?' Причины: '+items+'.':'')+(audited.length>20?' Показаны первые 20.':'')+
   ' Суммы — по модулю выбранных доходных и расходных частей; группы операций не пересекаются. Сохранённый конфликт не доказывает ошибку. Ручные назначения не переопределяются; проверка не гарантирует правильность остальных категорий.'+scopeNote,audited.map(x=>x.row.id));
 }
 const byReason=new Map<string,{count:number;amount:bigint}>();
 for(const item of flagged)for(const reason of item.reviewReasons){
  const g=byReason.get(reason)??{count:0,amount:0n};g.count++;g.amount+=item.total;byReason.set(reason,g);
 }
 const breakdown=[...byReason].sort(([a],[b])=>a.localeCompare(b)).slice(0,30).map(([reason,g])=>(labels[reason]??'другая сохранённая причина')+': '+g.count+' оп., '+money(g.amount)).join('; ');
 const caveat=' Суммы — абсолютные суммы выбранных частей, а не убыток или сумма для автоматического исправления. Причины могут пересекаться; итог по причинам не складывается.';
 if(mode==='duplicate_review'){
  const candidates=flagged.filter(p=>p.reviewReasons.includes('possible_duplicate'));
  return say(prefix+'Операций с признаком возможного дубля: '+candidates.length+'. Сумма кандидатов: '+money(sum(candidates.map(p=>p.total)))+'. '+(candidates.slice(0,20).map(p=>sample(p.row)+': '+money(p.total)).join('; ')||'Сохранённых признаков возможных дублей нет.')+'.'+(candidates.length>20?' Показаны первые 20 кандидатов.':'')+' Признак возможного дубля не подтверждает, что это одна и та же операция. Совпадение суммы, даты или названия не является доказательством. Ничего не объединено и не удалено.',candidates.map(p=>p.row.id));
 }
 if(mode==='review_summary'){
  const included=sum(flagged.flatMap(p=>p.parts.filter(x=>x.included).map(x=>abs(BigInt(x.amountMinor)))));
  const excluded=sum(flagged.flatMap(p=>p.parts.filter(x=>!x.included).map(x=>abs(BigInt(x.amountMinor)))));
  return say(prefix+'Уникальных операций на проверку: '+flagged.length+'. Сумма на проверку: '+money(sum(flagged.map(p=>p.total)))+'. Включённых в аналитику частей: '+money(included)+'. Исключённых частей: '+money(excluded)+'. Неопределённые части в расчётной области: '+money(sum(flagged.map(p=>p.unresolved)))+'. '+(breakdown?'Причины: '+breakdown+'.':'В выбранной области сохранённых причин проверки нет.')+caveat+' Пустая очередь не доказывает полноту выписок.'+(end<period.through?' Будущие даты после '+end+' не проверялись.':''),flagged.map(p=>p.row.id));
 }
 const metric=(name:'expenses'|'income'|'gross_expenses'|'expense_reductions')=>sum(selected.flatMap(p=>p.included.map(x=>metricAmount(name,x,p.row))));
 const unresolved=sum(selected.map(p=>p.unresolved));
 const assignedFlagged=sum(flagged.flatMap(p=>p.included.filter(x=>x.role==='expense'||x.role==='income').map(x=>abs(BigInt(x.amountMinor)))));
 const c=dataset.evidence?.coverage,accounts=new Set(dataset.catalog.accounts.filter(a=>!a.mergedIntoId&&(!global.accountIds||global.accountIds.includes(a.id))&&(!global.bankId||a.bankId===global.bankId)&&(!global.excludedBank||a.bankId!==global.excludedBank)).map(a=>a.id));
 const coverage=c&&c.from<=period.from&&c.through>=end&&accounts.size&&[...accounts].every(id=>c.accounts.some(a=>a.accountId===id))?
  statementCoverageAssessmentText(assessStatementCoverage({...c,accounts:c.accounts.filter(a=>accounts.has(a.accountId))},{from:period.from,through:end})):'Покрытие заявленными сверенными интервалами не подтверждено.';
 return say(prefix+'Чистые расходы по сохранённым назначениям: '+money(metric('expenses'))+'. Доходы по сохранённым назначениям: '+money(metric('income'))+'. Валовые расходы: '+money(metric('gross_expenses'))+'. Уменьшения расходов: '+money(metric('expense_reductions'))+'. Неопределённые части в расчётной области: '+money(unresolved)+'. Учтённые доходные и расходные части операций с причинами проверки (по модулю): '+money(assignedFlagged)+'. Операций на проверку в выбранной области: '+flagged.length+'. '+coverage+' Назначенная роль не равна доказанной правильности операции. Неопределённые части не включены в доходы и расходы; их нельзя целиком прибавлять к расходам. Наличие или отсутствие причин проверки не гарантирует полноту истории.'+(end<period.through?' Будущие даты после '+end+' не проверялись.':''),selected.map(p=>p.row.id));
}
