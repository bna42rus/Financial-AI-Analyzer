/** Confirmed user-entered schedules and observed recurring expenses are
 * different evidence classes. Never add them to a guaranteed forecast. */
import type {PoolClient} from 'pg';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import {detectRecurringFlows} from '../../../packages/analyzer/src/recurring-flows.ts';
import type {FlowObservation} from '../../../packages/analyzer/src/recurring-flows.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {temporalInformationKnown} from '../../../packages/finance-core/src/operations.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
import {obligationBook,obligationRead} from './obligations.ts';
import {prepareFinance} from './finance.ts';
import {operationsDataset} from './operations.ts';
import {HttpError} from './types.ts';
export type UpcomingRequest={kind:'upcoming';days:number;mandatoryOnly:boolean};
export function upcomingPaymentRequest(q:string):UpcomingRequest|null{
 const mandatory=/^(?:покажи ближайшие обязательные платежи по известным графикам|какие обязательные платежи предстоят|покажи ближайшие обязательные платежи|покажи обязательные платежи|что из обязательных платежей предстоит)(?: (?:на ближайшие|в ближайшие|на) (\d{1,3}) (?:день|дня|дней)| (?:в|на) ближайшие две недели)?$/u.exec(q);
 if(mandatory)return {kind:'upcoming',days:mandatory[1]===undefined?14:Number(mandatory[1]),mandatoryOnly:true};
 const outgoing=/^(?:какие выплаты предстоят через две недели|что из платежей предстоит в ближайшие две недели|какие платежи предстоят в ближайшие две недели|покажи ближайшие платежи|покажи предстоящие платежи|какие выплаты предстоят|какие платежи предстоят)(?: (?:на ближайшие|в ближайшие|на) (\d{1,3}) (?:день|дня|дней))?$/u.exec(q);
 return outgoing?{kind:'upcoming',days:outgoing[1]===undefined?14:Number(outgoing[1]),mandatoryOnly:false}:null;
}
const shift=(day:string,n:number)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const money=(n:string|bigint)=>factDisplay(String(n),'money');
const info=(text:string,dependencyIds:string[]=[],clarification=false)=>({kind:'information' as const,text,dependencyIds:[...new Set(dependencyIds)],clarification});
export async function upcomingPayments(db:PoolClient,userId:string,env:Environment,request:UpcomingRequest){
 if(!Number.isSafeInteger(request.days)||request.days<1||request.days>90)return info('Укажите горизонт от 1 до 90 календарных дней, включая сегодня.',[],true);
 // Registry entries do not have a bank/category assignment. Refuse an
 // incompatible scoped request instead of silently reporting all accounts.
 if(Object.entries(env.global.filter).some(([k,v])=>k!=='calendarBasis'||v!=='operation'))return info('Сохранённые графики не имеют привязки к текущему банковскому или операционному фильтру. Снимите фильтры для общей проверки будущих платежей.',[],true);
 const from=env.date,through=shift(from,request.days-1),w=await prepareFinance(db,userId);
 if(w.revision!==env.dataRevision)throw new HttpError(409,'FINANCE_CHANGED');
 const book=await obligationBook(db,userId,w.generation);
 const selected=book.entries.filter(e=>e.enabled&&(e.entry.kind==='mandatory'||!request.mandatoryOnly&&e.entry.kind==='discretionary'));
 const confirmedIds=new Set(selected.filter(e=>e.entry.certainty==='confirmed').map(e=>e.id));
 const dependencies:string[]=[];
 let text='Ближайшие '+request.days+' календарных дней (включая сегодня): '+from+' — '+through+'. '+(request.mandatoryOnly?'Обязательные расходы. ':'Обязательные и необязательные расходы; доходы и накопления отдельно не включены. ');
 if(!selected.length)text+='Активных сохранённых графиков выбранных расходов нет. ';
 else{
  const result=await obligationRead(db,userId,{kind:'reconcile',generation:w.generation,selection:selected.map(({id,revision})=>({id,revision})),asOf:from,through});
  if(!('rows'in result))throw Error('OBLIGATION_RESULT_INVALID');
  dependencies.push(...result.dependencyIds);
  const known=result.rows.filter(r=>confirmedIds.has(r.obligationId)),conditional=result.rows.filter(r=>!confirmedIds.has(r.obligationId));
  const sum=(rows:typeof result.rows,field:'plannedMinor'|'remainingMinor')=>rows.reduce((n,r)=>n+BigInt(r[field]),0n);
  text+='Подтверждённые пользователем плановые события: '+known.length+'. План по этим событиям: '+money(sum(known,'plannedMinor'))+'. Остаток по подтверждённым связям оплаты: '+money(sum(known,'remainingMinor'))+'. Условные события: '+conditional.length+'. Условная плановая сумма: '+money(sum(conditional,'plannedMinor'))+'. ';
  const lines=result.rows.slice(0,30).map(r=>r.dueDate+' '+sanitizeText(r.label)+': '+money(r.plannedMinor)+', '+(confirmedIds.has(r.obligationId)?'сохранённые условия':'условно')+', подтверждённый факт '+money(r.actualMinor)+', остаток '+money(r.remainingMinor)+(r.staleCount?', устаревшие связи '+r.staleCount:'')+'.');
  text+=lines.join(' ')+(result.rows.length>30?' Показаны первые 30 событий; суммы рассчитаны по всем.':'')+' ';
 }
 text+='График — сохранённые пользователем условия, а не подтверждение банка. Отсутствие связи оплаты не доказывает, что платёж не сделан. ';
 // Observational history is intentionally a second, non-additive section.
 // Whole included expenses with no unresolved parts/review reasons only.
 const dataset=await operationsDataset(db,userId),historyFrom=shift(from,-365);
 const accounts=new Map(dataset.state.accounts.map(a=>[a.id,a.name]));
 const categories=new Map(dataset.state.categories.map(c=>[c.id,c.name]));
 const observations:FlowObservation[]=[];
 let incomplete=0;
 for(const row of dataset.operations){
  const day=operationDay(row.date);
  if(day<historyFrom||day>from||BigInt(row.amountMinor)>=0n||!['purchase','fee','insurance','interest','loan_payment'].includes(row.classification.kind.value))continue;
  const p=row.parts[0],merchant=row.classification.merchant.value.trim(),party=row.classification.counterparty.value;
  if(!temporalInformationKnown(row,{calendarBasis:'operation'})||row.reviewReasons.length||row.parts.length!==1||!p?.included||p.role!=='expense'||!p.categoryId||!merchant||BigInt(p.amountMinor)!==BigInt(row.amountMinor)){incomplete++;continue;}
  observations.push({accountId:row.accountId,identity:party?'party:'+party:'exact-merchant:'+foldSource(merchant),label:sanitizeText(merchant)+' / '+sanitizeText(accounts.get(row.accountId)??'Счёт'),categoryId:p.subcategoryId??p.categoryId,categoryLabel:categories.get(p.subcategoryId??p.categoryId)??'Категория',kind:'expense_candidate',date:day,amountMinor:String(-BigInt(p.amountMinor)),operationId:row.id});
  if(observations.length>3000)break;
 }
 if(observations.length>3000)return info(text+'Прогноз по истории не построен: слишком много наблюдений для этой ограниченной проверки. Не суммирую график с историческим прогнозом.',dependencies);
 const evidence=detectRecurringFlows(observations,from,{unidentifiedCount:0,ambiguousCount:incomplete,unusableDateCount:0});
 const candidates=evidence.flows.filter(f=>f.status==='observed_pattern'&&f.nextDate&&f.nextDate>=from&&f.nextDate<=through);
 text+='Отдельно, только возможные повторения по истории: '+candidates.length+'. ';
 if(candidates.length)text+=candidates.slice(0,20).map(f=>f.nextDate+' '+f.label+': типичная сумма '+money(f.typicalMinor)+', наблюдалось '+f.count+' раз, диапазон '+money(f.minimumMinor)+' — '+money(f.maximumMinor)+'.').join(' ')+' ';
 else text+='Подходящих ближайших дат по достаточной повторяемости не найдено. ';
 if(evidence.limited||candidates.length>20)text+='Историческая выборка или вывод ограничены. ';
 if(incomplete)text+='Неоднозначные или неполные наблюдения исключены из прогноза. ';
 return info(text+'Повторение не доказывает будущий платёж или договор. Показана только ближайшая возможная дата каждого наблюдаемого потока; возможное совпадение с сохранённым графиком не суммируется. Полнота истории не гарантирована. Напоминания и платежи не создавались.',[...dependencies,...observations.map(o=>o.operationId)]);
}
