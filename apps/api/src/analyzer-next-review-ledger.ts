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

type Mode='review_summary'|'result_reliability'|'duplicate_review';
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
