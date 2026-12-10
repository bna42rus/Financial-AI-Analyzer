/** Closed, deterministic route. The model cannot invent saved amounts or
 * privately select an operation for a financial settlement. */
import type {PoolClient} from 'pg';
import {obligationBook,obligationRead,obligationRegistrySnapshot} from './obligations.ts';
import {personalDebtRequest,personalDebtBalances} from '../../../packages/analyzer/src/next/personal-debts.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
import {obligationLabelKey,selectRegistry} from '../../../packages/analyzer/src/obligations.ts';
import {intentVersion,parseIntent} from '../../../packages/analyzer/src/next/intent.ts';
import type {Intent} from '../../../packages/analyzer/src/next/intent.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import {prepareFinance} from './finance.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {HttpError} from './types.ts';
import {calculatorRublesMinor} from '../../../packages/analyzer/src/calculators.ts';
import {upcomingPaymentRequest,upcomingPayments} from './analyzer-next-upcoming.ts';

export type ObligationDialogResult={kind:'information';text:string;dependencyIds:string[];clarification?:boolean}|{kind:'calculation';intent:Intent;text:string;dependencyIds:string[]};
const info=(text:string,dependencyIds:string[]=[],clarification=false):ObligationDialogResult=>({kind:'information',text,dependencyIds,clarification});
const money=(minor:string)=>{const n=BigInt(minor),a=n<0n?-n:n;return (n<0n?'−':'')+String(a/100n)+(a%100n?','+String(a%100n).padStart(2,'0'):'')+' ₽';};
const kinds={income:'поступление',mandatory:'обязательный расход',discretionary:'необязательный расход',savings:'накопления'};
const statuses={unmatched:'нет подтверждённой оплаты',partial:'частично',matched:'совпало',overpaid:'превышение плана'};
const example='Например: «Рассчитай календарь по всем сохранённым обязательствам с 2027-01-01 по 2027-03-31, начальный остаток 50000 ₽, резерв 10000 ₽, с учётом фактических платежей». Или укажите вместо «всем» точные названия в кавычках через точку с запятой.';
const dates='с (\\d{4}-\\d{2}-\\d{2}) (?:по|до) (\\d{4}-\\d{2}-\\d{2})';
const scope='((?:всем |все )?сохраненн(?:ым|ые) обязательств(?:ам|а)(?: ("[^"]+"(?:\\s*;\\s*"[^"]+")*))?)';
const amount='((?:0|[1-9]\\d*)(?:[.,]\\d{1,2})?)\\s*(?:₽|руб(?:лей|ля|\\.)?)';
const planPattern=new RegExp('^(?:рассчитай|посчитай|построй|составь|пересчитай) (?:календарь|финансовый план|план денежных потоков) по '+scope+' '+dates+',? (?:начальный остаток|на начало|начальная ликвидность) '+amount+',? (?:защищенный )?резерв '+amount+'(?:,? (с учетом фактических платежей|по плану))?$','u');
const reconcilePattern=new RegExp('^(?:сверь|сравни|проверь) '+scope+' с факт(?:ом|ическими платежами) '+dates+'$','u');
export function obligationDialogRequest(question:string){
 const q=foldSource(question).replace(/[.!?]+$/u,'').trim();
 const personal=personalDebtRequest(q);if(personal)return personal;
 const upcoming=upcomingPaymentRequest(q);if(upcoming)return upcoming;
 if(/^(?:покажи|выведи|перечисли|какие у меня) (?:мои )?сохраненные обязательства$/u.test(q))return {kind:'list' as const};
 if(!/сохраненн(?:ые|ым) обязательств/u.test(q))return null;
 const plan=planPattern.exec(q),reconcile=reconcilePattern.exec(q);
 if(plan&&(!plan[2]||!/(?:всем|все) сохраненн/u.test(plan[1]!)))return {kind:'plan' as const,labels:plan[2]?.match(/"[^"]+"/gu)?.map(s=>s.slice(1,-1)),asOf:plan[3]!,through:plan[4]!,initialRubles:plan[5]!,reserveRubles:plan[6]!,useSettlements:plan[7]==='с учетом фактических платежей'};
 if(reconcile&&(!reconcile[2]||!/(?:всем|все) сохраненн/u.test(reconcile[1]!)))return {kind:'reconcile' as const,labels:reconcile[2]?.match(/"[^"]+"/gu)?.map(s=>s.slice(1,-1)),asOf:reconcile[3]!,through:reconcile[4]!};
 if(/^(?:удали|отмени|измени|добавь|приостанови|возобнови) /u.test(q)&&!/[;.!?]/u.test(q))return {kind:'clarify' as const};
 return null;
}
export async function obligationDialog(db:PoolClient,userId:string,env:Environment,request:NonNullable<ReturnType<typeof obligationDialogRequest>>):Promise<ObligationDialogResult>{
 if(request.kind==='personal_debts'){
  const result=personalDebtBalances(await obligationRegistrySnapshot(db,userId,env.dataRevision),env.date,request),fmt=(s:string)=>factDisplay(s,'money');
  const totals=[...(request.direction!=='receivable'?['Я должен: '+fmt(result.payableMinor)]:[]),...(request.direction!=='payable'?['Мне должны: '+fmt(result.receivableMinor)]:[])];
  const rows=result.rows.map(r=>sanitizeText(r.person)+' · '+sanitizeText(r.label)+' — '+(r.direction==='payable'?'я должен':'мне должны')+' '+fmt(r.remainingMinor)+'; подтверждено на '+r.confirmedAsOf+': '+fmt(r.confirmedMinor)+'; учтённые погашения: '+fmt(r.settledMinor)+(r.enabled?'':'; поток приостановлен, долг не списан')+(r.staleCount?'; устаревшие связи не вычтены: '+r.staleCount:'')+(r.overpaidMinor!=='0'?'; платежи сверх подтверждённого остатка '+fmt(r.overpaidMinor)+' требуют сверки':'')+'.');
  return info('Подтверждённые личные долги на '+env.date+' по реестру. '+totals.join('. ')+'.\n'+(rows.length?rows.join('\n'):'Нет подтверждённых записей этого направления; это не доказывает отсутствие долгов.')+(result.futureCount?'\nБудущие подтверждения исключены: '+result.futureCount+'.':'')+'\nУчтены только явно сохранённые остатки и подтверждённые связи погашения после даты остатка. Переводы без связи и обычные обязательства долгом не считаются. Проверьте актуальность подтверждённых остатков в панели «Обязательства». Никаких изменений не сделано.',result.dependencyIds);
 }
 if(request.kind==='upcoming')return upcomingPayments(db,userId,env,request);
 if(request.kind==='clarify')return info('Для расчёта укажите сохранённые потоки, период, начальные ликвидные средства и резерв. Изменение реестра требует подтверждения в панели «Обязательства». '+example,[],true);
 const w=await prepareFinance(db,userId),book=await obligationBook(db,userId,w.generation);
 if(request.kind==='list'){
  if(!book.entries.length)return info('В реестре пока нет сохранённых обязательств. Добавьте или подтвердите поток в панели «Обязательства».');
  return info('Сохранённые условия (не банковские договоры):\n'+book.entries.map(r=>r.entry.label+' — '+money(calculatorRublesMinor(r.entry.amountRubles))+', '+kinds[r.entry.kind]+', '+r.entry.firstDate+(r.entry.repeat==='once'?' разово':', каждые '+r.entry.interval+(r.entry.repeat==='days'?' дн.':' мес.')+' до '+r.entry.endDate)+(r.enabled?'':', приостановлен')+(r.entry.certainty==='conditional'?', условно':'')).join('\n'));
 }
 const labels=request.labels?.map(obligationLabelKey);
 if(labels&&new Set(labels).size!==labels.length)return info('Название потока повторяется. Укажите каждое обязательство только один раз.',[],true);
 const selected=book.entries.filter(r=>(request.kind==='reconcile'||r.enabled)&&(!labels||labels.includes(obligationLabelKey(r.entry.label))));
 if(!selected.length||labels&&selected.length!==labels.length)return info('Не все указанные обязательства найдены в доступной выборке. Проверьте точные названия и состояние записей в панели «Обязательства».',[],true);
 const selection=selected.map(({id,revision})=>({id,revision}));
 try{
  if(request.kind==='reconcile'){
   const r=await obligationRead(db,userId,{kind:'reconcile',generation:w.generation,selection,asOf:request.asOf,through:request.through});
   if(!('rows'in r))throw Error('OBLIGATION_RESULT_INVALID');
   if(r.rows.length>120)return info('Слишком много плановых событий для одного текстового отчёта. Выберите более короткий период или отдельные потоки.',[],true);
   const lines=r.rows.map(row=>row.dueDate+' · '+row.label+': план '+money(row.plannedMinor)+', подтверждённый факт '+money(row.actualMinor)+', отклонение '+money(row.deltaMinor)+'; '+statuses[row.status]+(row.staleCount?' (устаревшие связи: '+row.staleCount+')':''));
   return info('Сверка по явно подтверждённым связям. Отсутствие связи не доказывает отсутствие оплаты.\n'+(lines.length?lines.join('\n'):'В периоде нет плановых событий.')+(r.orphaned.length?'\nСвязей вне выбранного периода или актуального графика: '+r.orphaned.length+'.':''),r.dependencyIds);
  }
  const quote=env.question;
  if(quote.length>1000)return info('Сократите перечень названий. '+example,[],true);
  const input={registrySelection:{scope:request.labels?'include':'all',names:request.labels??[],settlementMode:request.useSettlements?'actual':'planned'},asOf:request.asOf,through:request.through,initialRubles:request.initialRubles,reserveRubles:request.reserveRubles,planCoverage:'partial'};
  const edits=Object.entries(input).map(([field,value])=>({field,op:'set',value,quote}));
  const intent=parseIntent({version:intentVersion,action:'calculate',binding:{mode:'new'},parameters:{calculator:'cashflow_calendar',edits},presentation:{format:'auto',detail:'normal'}});
  return {kind:'calculation',intent,text:'План по сохранённым потокам.',dependencyIds:[]};
 }catch(error){if(error instanceof TypeError||error instanceof HttpError&&error.status===400)return info('Не удалось построить расчёт по указанным условиям. Проверьте даты, сумму, горизонт (до 1096 дней) и число событий. '+example,[],true);throw error;}
}

export async function registryDialogRead(db:PoolClient,userId:string,env:Environment,request:import('../../../packages/analyzer/src/next/registry-read.ts').RegistryReadRequest){
 const w=await prepareFinance(db,userId),book=await obligationBook(db,userId,w.generation);
 if(w.revision!==env.dataRevision)throw new HttpError(409,'FINANCE_CHANGED');
 const rows=selectRegistry({revision:w.revision,entries:book.entries,settlements:[]},request.selection,false);
 if(request.view==='list'){
  return info('Сохранённые условия (не банковские договоры):\n'+(rows.length?rows.map(r=>r.entry.label+' — '+money(calculatorRublesMinor(r.entry.amountRubles))+', '+kinds[r.entry.kind]+', '+r.entry.firstDate+(r.entry.repeat==='once'?' разово':', каждые '+r.entry.interval+(r.entry.repeat==='days'?' дн.':' мес.')+' до '+r.entry.endDate)+(r.enabled?'':', приостановлен')+(r.entry.certainty==='conditional'?', условно':'')).join('\n'):'Нет записей в выбранной области.'));
 }
 if(!rows.length)return info('Нет записей в выбранной области.');
 return obligationDialog(db,userId,env,{kind:'reconcile',labels:rows.map(r=>r.entry.label),asOf:request.asOf,through:request.through});
}
