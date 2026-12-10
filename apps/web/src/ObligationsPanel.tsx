import {useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import type {CalendarEntry} from '../../../packages/analyzer/src/cashflow-calendar';
import type {Obligation,ObligationBook,ObligationEntry,PersonalDebt} from '../../../packages/analyzer/src/obligations';
import type {RecurringFlow} from '../../../packages/analyzer/src/recurring-flows';
import type {CalculatorResult} from '../../../packages/analyzer/src/calculators';
import {api} from './server-client';
import {CalculatorDetails} from './CalculatorDetails';
import {ObligationReconciliation} from './ObligationReconciliation';
import {formatMoney} from './demo/overview';
import base from './App.module.css';
import styles from './ServerAnalyzer.module.css';
import own from './ObligationsPanel.module.css';

type Draft={id:string;revision:string|null;label:string;kind:CalendarEntry['kind']|'';certainty:CalendarEntry['certainty']|'';amountRubles:string;firstDate:string;repeat:CalendarEntry['repeat']|'';interval:string;endDate:string;dayRule:CalendarEntry['dayRule']|'';enabled:boolean;debtDirection:PersonalDebt['direction']|'';debtPerson:string;debtAsOf:string};
type Plan={result:CalculatorResult;included:string[];outsideWindow:string[];selection:{id:string;revision:string}[];generation:string;settlementSummary:{linkedOperations:number;reflectedBeforeOpening:number;actualWithinWindow:number;staleLinks:number}};
const kinds={income:'Поступление',mandatory:'Обязательный расход',discretionary:'Необязательный расход',savings:'Накопления'};
function rubles(minor:string){const n=BigInt(minor);return (n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');}
const newDraft=(candidate?:RecurringFlow):Draft=>({id:crypto.randomUUID(),revision:null,label:candidate?.label??'',kind:'',certainty:'',amountRubles:candidate?rubles(candidate.typicalMinor):'',firstDate:'',repeat:'',interval:'1',endDate:'',dayRule:'',enabled:true,debtDirection:'',debtPerson:'',debtAsOf:''});
const editDraft=(row:Obligation):Draft=>({...row.entry,id:row.id,revision:row.revision,enabled:row.enabled,interval:String(row.entry.interval??1),endDate:row.entry.endDate??'',dayRule:row.entry.dayRule??'',debtDirection:row.entry.personalDebt?.direction??'',debtPerson:row.entry.personalDebt?.person??'',debtAsOf:row.entry.personalDebt?.confirmedAsOf??''});
function formEntry(d:Draft):ObligationEntry{
 if(!d.kind||!d.certainty||!d.repeat)throw new Error('Укажите вид, подтверждённость и периодичность потока.');
 if(d.repeat==='months'&&!d.dayRule)throw new Error('Укажите правило календарного дня.');
 if(d.debtDirection&&(!d.debtPerson.trim()||!d.debtAsOf||d.repeat!=='once'||d.certainty!=='confirmed'||d.kind!==(d.debtDirection==='payable'?'mandatory':'income')))throw new Error('Для личного долга укажите человека, дату подтверждения остатка и разовый подтверждённый поток нужного направления.');
 return {label:d.label.trim(),kind:d.kind,certainty:d.certainty,amountRubles:d.amountRubles,firstDate:d.firstDate,repeat:d.repeat,...(d.repeat==='once'?{}:{interval:Number(d.interval),endDate:d.endDate,...(d.repeat==='months'?{dayRule:d.dayRule as CalendarEntry['dayRule']}:{})}),...(d.debtDirection?{personalDebt:{person:d.debtPerson.trim(),direction:d.debtDirection,confirmedAsOf:d.debtAsOf}}:{})};
}
export function ObligationsPanel({candidate,disabled,onClose,onAccessError,onDialog}:{candidate?:RecurringFlow;disabled:boolean;onClose:()=>void;onAccessError:(e:unknown)=>boolean;onDialog?:(question:string)=>void}){
 const [book,setBook]=useState<ObligationBook|null>(null),[draft,setDraft]=useState<Draft|null>(()=>candidate?newDraft(candidate):null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState<string[]>([]),[remove,setRemove]=useState<Obligation|null>(null);
 const [sourceCandidate,setSourceCandidate]=useState(candidate);
 const [asOf,setAsOf]=useState(''),[through,setThrough]=useState(''),[initial,setInitial]=useState(''),[reserve,setReserve]=useState(''),[complete,setComplete]=useState(false),[plan,setPlan]=useState<Plan|null>(null);
 const [useSettlements,setUseSettlements]=useState(false),[reconcile,setReconcile]=useState<string|null>(null);
 const alive=useRef(true),running=useRef(false);
 const locked=disabled||busy;
 function accept(next:ObligationBook){setBook(next);setSelected([]);setComplete(false);setPlan(null);}
 function report(e:unknown){if(alive.current&&!onAccessError(e))setError(e instanceof Error?e.message:'Не удалось выполнить действие.');}
 async function run<T>(action:()=>Promise<T>,apply:(result:T)=>void){
  if(disabled||running.current)return;
  running.current=true;setBusy(true);setError('');
  try{const result=await action();if(alive.current)apply(result);}
  catch(e){report(e);}finally{running.current=false;if(alive.current)setBusy(false);}
 }
 function load(){void run(()=>api<ObligationBook>('/finance/obligations',{kind:'list'}),accept);}
 useEffect(()=>{alive.current=true;const controller=new AbortController();running.current=true;setBusy(true);
  void api<ObligationBook>('/finance/obligations',{kind:'list'},controller.signal).then(result=>{if(!controller.signal.aborted&&alive.current)accept(result);}).catch(e=>{if(!controller.signal.aborted)report(e);}).finally(()=>{if(!controller.signal.aborted){running.current=false;if(alive.current)setBusy(false);}});
  return()=>{alive.current=false;controller.abort();};
 },[]);
 function field<K extends keyof Draft>(key:K,value:Draft[K]){setDraft(d=>d?{...d,[key]:value}:d);}
 function save(e:FormEvent){e.preventDefault();if(!book||!draft)return;
  let entry:ObligationEntry;try{entry=formEntry(draft);}catch(e){report(e);return;}
  void run(()=>api<ObligationBook>('/finance/obligations-change',{kind:'save',generation:book.generation,id:draft.id,revision:draft.revision,entry,enabled:draft.enabled}),next=>{accept(next);setDraft(null);setSourceCandidate(undefined);});
 }
 function toggle(row:Obligation){if(!book)return;void run(()=>api<ObligationBook>('/finance/obligations-change',{kind:'save',generation:book.generation,id:row.id,revision:row.revision,entry:row.entry,enabled:!row.enabled}),accept);}
 function deleteRow(){if(!book||!remove)return;void run(()=>api<ObligationBook>('/finance/obligations-change',{kind:'delete',generation:book.generation,id:remove.id,revision:remove.revision}),next=>{accept(next);setRemove(null);if(draft?.id===remove.id)setDraft(null);});}
 function calculate(e:FormEvent){e.preventDefault();if(!book)return;setPlan(null);
  const selection=book.entries.filter(row=>selected.includes(row.id)&&row.enabled).map(({id,revision})=>({id,revision}));
  void run(()=>api<Plan>('/finance/obligations',{kind:'plan',generation:book.generation,selection,initialRubles:initial,reserveRubles:reserve,asOf,through,planCoverage:complete?'declared_complete':'partial',useSettlements}),setPlan);
 }
 const active=book?.entries.filter(row=>row.enabled)??[],allSelected=active.length>0&&active.every(row=>selected.includes(row.id));
 const reconciliationRow=book?.entries.find(row=>row.id===reconcile);
 function dialogQuestion(){
  const names=active.filter(row=>selected.includes(row.id)).map(row=>row.entry.label);
  if(!allSelected&&names.some(n=>/[«»"“”]/u.test(n)))return report(new Error('Для текстового выбора используйте названия без кавычек или выберите все активные потоки.'));
  const target=allSelected?'всем сохранённым обязательствам':'сохранённым обязательствам '+names.map(n=>'«'+n+'»').join('; ');
  const question='Рассчитай календарь по '+target+' с '+asOf+' по '+through+', начальный остаток '+initial+' ₽, резерв '+reserve+' ₽'+(useSettlements?', с учётом фактических платежей':', по плану');
  if(question.length>1000)return report(new Error('Сократите перечень потоков.'));
  onDialog?.(question);
 }
 return <section className={own.panel} aria-label="Реестр обязательств">
  <header className={own.header}><h3>Обязательства и будущие поступления</h3><button type="button" className={base.button} disabled={busy} onClick={onClose}>Закрыть</button></header>
  <p>Сохранённые условия доступны в других диалогах. Это ваш план, а не сведения о действующем договоре или текущем банковском остатке. Реальные операции не меняются.</p>
  {error&&<p role="alert" className={base.error}>{error}</p>}
  {busy&&<p role="status">Обновляем реестр…</p>}
  <div className={own.actions}><button type="button" className={base.button} disabled={locked} onClick={load}>Обновить список</button><button type="button" className={base.primaryButton} disabled={locked||!book} onClick={()=>{setSourceCandidate(undefined);setDraft(newDraft());}}>Добавить поток</button></div>
  {draft&&<form className={own.form} onSubmit={save} aria-label="Условия потока">
   <h4>{draft.revision===null?'Новый поток':'Изменить поток'}</h4>
   {sourceCandidate&&draft.revision===null&&<p>Наблюдение: {sourceCandidate.label} · {sourceCandidate.count} операций · типичная сумма {formatMoney(sourceCandidate.typicalMinor)}{sourceCandidate.nextDate?' · возможная следующая дата '+sourceCandidate.nextDate:''}. История не подтверждает будущее событие. Проверьте сумму и самостоятельно задайте условия.</p>}
   <label>Личный долг<select aria-label="Личный долг" value={draft.debtDirection} onChange={e=>{const direction=e.target.value as Draft['debtDirection'];setDraft(d=>d?{...d,debtDirection:direction,...(direction?{kind:direction==='payable'?'mandatory' as const:'income' as const,certainty:'confirmed' as const,repeat:'once' as const}:{})}:d);}}><option value="">Не личный долг</option><option value="payable">Я должен человеку</option><option value="receivable">Человек должен мне</option></select></label>
   {draft.debtDirection&&<><label>Человек<input required maxLength={80} value={draft.debtPerson} onChange={e=>field('debtPerson',e.target.value)}/></label><label>Дата подтверждения остатка долга<input required type="date" value={draft.debtAsOf} onChange={e=>field('debtAsOf',e.target.value)}/></label><p>Введите оставшуюся сумму долга на конец указанной даты. Первая дата — срок возврата. Только явно подтверждённые последующие погашения уменьшают этот остаток. Приостановка потока не списывает долг.</p></>}
   <label>Название<input required maxLength={80} value={draft.label} onChange={e=>field('label',e.target.value)}/></label>
   <label>Вид<select aria-label="Вид" required value={draft.kind} onChange={e=>field('kind',e.target.value as Draft['kind'])}><option value="">Выберите</option>{Object.entries(kinds).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
   <label>Уверенность<select aria-label="Уверенность" required value={draft.certainty} onChange={e=>field('certainty',e.target.value as Draft['certainty'])}><option value="">Выберите</option><option value="confirmed">Подтверждаю условие</option><option value="conditional">Условный поток</option></select></label>
   <label>Сумма, ₽<input required inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" value={draft.amountRubles} onChange={e=>field('amountRubles',e.target.value)}/></label>
   <label>Первая дата<input required type="date" value={draft.firstDate} onChange={e=>field('firstDate',e.target.value)}/></label>
   <label>Периодичность<select aria-label="Периодичность" required value={draft.repeat} onChange={e=>field('repeat',e.target.value as Draft['repeat'])}><option value="">Выберите</option><option value="once">Разово</option><option value="days">Каждые N дней</option><option value="months">Каждые N месяцев</option></select></label>
   {!!draft.repeat&&draft.repeat!=='once'&&<><label>Интервал<input required type="number" min={1} max={draft.repeat==='months'?120:366} value={draft.interval} onChange={e=>field('interval',e.target.value)}/></label><label>Повторять до (включительно)<input required type="date" min={draft.firstDate} value={draft.endDate} onChange={e=>field('endDate',e.target.value)}/></label></>}
   {draft.repeat==='months'&&<label>Правило дня<select aria-label="Правило дня" required value={draft.dayRule} onChange={e=>field('dayRule',e.target.value as Draft['dayRule'])}><option value="">Выберите</option><option value="anchor">День первой даты (в коротком месяце — последний день)</option><option value="end_of_month">Последний день месяца</option></select></label>}
   <label className={own.check}><input type="checkbox" checked={draft.enabled} onChange={e=>field('enabled',e.target.checked)}/>Использовать в будущих планах</label>
   <div className={own.actions}><button type="submit" className={base.primaryButton} disabled={locked||!book}>Подтвердить и сохранить</button><button type="button" className={base.button} disabled={locked} onClick={()=>setDraft(null)}>Отмена</button></div>
  </form>}
  {book&&<><h4>Сохранённые потоки</h4>{!book.entries.length?<p>Нет сохранённых потоков.</p>:<div className={styles.tableWrap} role="region" aria-label="Сохранённые потоки" tabIndex={0}><table><thead><tr><th>В план</th><th>Поток</th><th>Условия</th><th>Действия</th></tr></thead><tbody>{book.entries.map(row=><tr key={row.id}><td><input aria-label={'Выбрать '+row.entry.label} type="checkbox" disabled={locked||!row.enabled} checked={selected.includes(row.id)} onChange={e=>{setSelected(s=>e.target.checked?[...s,row.id]:s.filter(id=>id!==row.id));setComplete(false);setPlan(null);}}/></td><td>{row.entry.label}<small>{row.entry.personalDebt?' · '+(row.entry.personalDebt.direction==='payable'?'Я должен: ':'Мне должен: ')+row.entry.personalDebt.person+' · остаток на '+row.entry.personalDebt.confirmedAsOf:''} · {kinds[row.entry.kind]}{!row.enabled?' · приостановлен':''}</small></td><td>{row.entry.amountRubles} ₽ · {row.entry.firstDate}{row.entry.repeat!=='once'?' · каждые '+row.entry.interval+(row.entry.repeat==='days'?' дн.':' мес.')+' до '+row.entry.endDate:''} · {row.entry.certainty==='confirmed'?'подтверждено вами':'условно'}</td><td><div className={own.actions}><button type="button" className={base.button} disabled={locked} onClick={()=>{setSourceCandidate(undefined);setDraft(editDraft(row));}}>Изменить</button><button type="button" className={base.button} disabled={locked} onClick={()=>toggle(row)}>{row.enabled?'Приостановить':'Возобновить'}</button><button type="button" className={base.button} disabled={locked} onClick={()=>setReconcile(row.id)}>Сверить с фактом</button><button type="button" className={base.button} disabled={locked} onClick={()=>setRemove(row)}>Удалить</button></div></td></tr>)}</tbody></table></div>}
  {remove&&<div className={own.form} role="group" aria-label="Подтверждение удаления"><p>Удалить «{remove.entry.label}» из реестра? Реальные операции и ранее рассчитанные сценарии не изменятся.</p><div className={own.actions}><button type="button" className={base.primaryButton} disabled={locked} onClick={deleteRow}>Удалить запись</button><button type="button" className={base.button} disabled={locked} onClick={()=>setRemove(null)}>Отмена</button></div></div>}
  {reconciliationRow&&<ObligationReconciliation key={reconciliationRow.id+':'+reconciliationRow.revision} row={reconciliationRow} generation={book.generation} disabled={locked} onChanged={accept} onClose={()=>setReconcile(null)} onAccessError={onAccessError}/>}
  <form className={own.form} aria-label="Расчёт календаря" onSubmit={calculate}>
   <h4>Рассчитать календарь по выбранным потокам</h4>
   <div className={own.actions}><button type="button" className={base.button} disabled={locked||!active.length} onClick={()=>{setSelected(active.map(row=>row.id));setPlan(null);}}>Выбрать все активные</button><span>Выбрано: {selected.length}</span></div>
   <label>Начало<input required type="date" value={asOf} onChange={e=>{setAsOf(e.target.value);setPlan(null);}}/></label><label>Конец<input required type="date" min={asOf} value={through} onChange={e=>{setThrough(e.target.value);setPlan(null);}}/></label>
   <label>Ликвидные деньги на начало, ₽<input required inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" value={initial} onChange={e=>{setInitial(e.target.value);setPlan(null);}}/></label><label>Защищённый резерв, ₽<input required inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" value={reserve} onChange={e=>{setReserve(e.target.value);setPlan(null);}}/></label>
   <label className={own.check}><input type="checkbox" checked={complete&&allSelected} disabled={!allSelected||locked} onChange={e=>{setComplete(e.target.checked);setPlan(null);}}/>Я указал все существенные будущие поступления и расходы на этот период</label>
   <label className={own.check}><input type="checkbox" checked={useSettlements} onChange={e=>{setUseSettlements(e.target.checked);setPlan(null);}}/>Учесть подтверждённые фактические платежи (начальный остаток уже включает деньги до начала периода)</label>
   <div className={own.actions}><button type="submit" className={base.primaryButton} disabled={locked||!selected.length}>Рассчитать без ИИ</button>{onDialog&&<button type="button" className={base.button} disabled={locked||complete||!selected.length||!asOf||!through||!initial||!reserve} onClick={dialogQuestion}>Рассчитать в диалоге (частичный план)</button>}</div>
  </form>
  {plan&&<div aria-label="Результат календаря"><p>Сценарий по сохранённой выборке. Учтено потоков: {plan.included.length}.{plan.outsideWindow.length?' Вне периода: '+book.entries.filter(r=>plan.outsideWindow.includes(r.id)).map(r=>r.entry.label).join(', ')+'.':''}</p>{useSettlements&&<p>Подтверждённых операций: {plan.settlementSummary.linkedOperations}; до начала периода: {plan.settlementSummary.reflectedBeforeOpening}; внутри периода: {plan.settlementSummary.actualWithinWindow}. {plan.settlementSummary.staleLinks?'Устаревшие связи не учтены: '+plan.settlementSummary.staleLinks+'.':''} Неоплаченные события до начала периода не переносятся автоматически.</p>}<CalculatorDetails value={plan.result}/></div>}</>}
 </section>;
}
