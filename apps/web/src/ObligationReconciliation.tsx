import {useState,useRef,useEffect} from 'react';
import type {FormEvent} from 'react';
import type {Obligation,ObligationBook,ObligationOccurrence,ObligationSettlement} from '../../../packages/analyzer/src/obligations';
import {api} from './server-client';
import {formatMoney} from './demo/overview';
import base from './App.module.css';
import styles from './ServerAnalyzer.module.css';
import own from './ObligationsPanel.module.css';
type Candidate={id:string;date:string;amountMinor:string;fingerprint:string;label:string;accountId:string};
type Result={rows:ObligationOccurrence[];orphaned:ObligationSettlement[];candidates:Candidate[];limited:boolean};
const status={unmatched:'Нет подтверждённой оплаты',partial:'Частично',matched:'Совпало',overpaid:'Превышение плана'};
export function ObligationReconciliation({row,generation,disabled,onChanged,onClose,onAccessError}:{row:Obligation;generation:string;disabled:boolean;onChanged:(book:ObligationBook)=>void;onClose:()=>void;onAccessError:(error:unknown)=>boolean}){
 const [from,setFrom]=useState(''),[through,setThrough]=useState(''),[due,setDue]=useState<string|null>(null),[result,setResult]=useState<Result|null>(null),[candidate,setCandidate]=useState<Candidate|null>(null),[unlink,setUnlink]=useState<ObligationSettlement|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const running=useRef(false),alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const locked=disabled||busy;
 const request=(dueDate?:string)=>api<Result>('/finance/obligations',{kind:'reconcile',generation,selection:[{id:row.id,revision:row.revision}],asOf:from,through,...(dueDate?{dueDate}:{})});
 async function run<T>(action:()=>Promise<T>,apply:(result:T)=>void){if(disabled||running.current)return;running.current=true;setBusy(true);setError('');try{const r=await action();if(alive.current)apply(r);}catch(e){if(alive.current&&!onAccessError(e))setError(e instanceof Error?e.message:'Не удалось сверить платежи.');}finally{running.current=false;if(alive.current)setBusy(false);}}
 function clear(){setResult(null);setDue(null);setCandidate(null);setUnlink(null);}
 function read(e:FormEvent){e.preventDefault();clear();void run(()=>request(),setResult);}
 function choose(date:string){setCandidate(null);setUnlink(null);setDue(date);void run(()=>request(date),setResult);}
 function save(){if(!candidate||!due)return;void run(async()=>{const book=await api<ObligationBook>('/finance/obligations-change',{kind:'match',generation,id:row.id,revision:row.revision,dueDate:due,operationId:candidate.id,fingerprint:candidate.fingerprint});if(alive.current){onChanged(book);setCandidate(null);setResult(null);}return request(due);},setResult);}
 function remove(){if(!unlink)return;void run(async()=>{const book=await api<ObligationBook>('/finance/obligations-change',{kind:'unlink',generation,id:row.id,revision:row.revision,dueDate:unlink.dueDate,operationId:unlink.id});if(alive.current){onChanged(book);setUnlink(null);setResult(null);}return request(due??undefined);},setResult);}
 function matchLine(m:ObligationSettlement){return <div key={m.id}>{m.actualDate} · {formatMoney(m.amountMinor)} · {m.valid?'подтверждено':'связь устарела'} <button type="button" className={base.button} disabled={locked} onClick={()=>{setCandidate(null);setUnlink(m);}}>Отменить связь</button></div>;}
 return <section className={own.form} aria-label="Сверка обязательства">
  <header className={own.header}><h4>План и факт: {row.entry.label}</h4><button type="button" className={base.button} disabled={busy} onClick={onClose}>Закрыть сверку</button></header>
  <p>Совпадение суммы или даты не доказывает оплату. Выберите операцию целиком; она не может быть связана с другим событием. Отсутствие подтверждённой связи не означает, что оплаты не было.</p>
  {error&&<p role="alert" className={base.error}>{error}</p>}{busy&&<p role="status">Проверяем операции…</p>}
  <form onSubmit={read} aria-label="Период сверки" className={own.form}>
   <label>Начало сверки<input required disabled={locked} type="date" value={from} onChange={e=>{setFrom(e.target.value);clear();}}/></label><label>Конец сверки<input required disabled={locked} type="date" min={from} value={through} onChange={e=>{setThrough(e.target.value);clear();}}/></label>
   <button type="submit" className={base.primaryButton} disabled={locked}>Показать план и факт</button>
  </form>
  {result&&<><div className={styles.tableWrap} role="region" aria-label="Плановые и фактические платежи" tabIndex={0}><table><thead><tr><th>Дата</th><th>План</th><th>Подтверждённый факт</th><th>Осталось по плану</th><th>Отклонение</th><th>Статус</th></tr></thead><tbody>{result.rows.map(r=><tr key={r.dueDate}><td>{r.dueDate}</td><td>{formatMoney(r.plannedMinor)}</td><td>{formatMoney(r.actualMinor)}</td><td>{formatMoney(r.remainingMinor)}</td><td>{formatMoney(r.deltaMinor)}</td><td>{status[r.status]}{r.staleCount?' · устаревшие связи: '+r.staleCount:''}<div>{r.matches.map(matchLine)}</div><button type="button" className={base.button} disabled={locked} onClick={()=>choose(r.dueDate)}>Найти операцию</button></td></tr>)}</tbody></table></div>
  {!result.rows.length&&<p>В этом периоде нет событий по текущему графику.</p>}
  {!!result.orphaned.length&&<div><h4>Связи вне выбранного периода или актуального графика</h4>{result.orphaned.map(matchLine)}</div>}
  {due&&<div aria-label="Кандидаты операций"><h4>Кандидаты для {due}</h4><p>По направлению платежа и датам в пределах 31 дня. Назначение проверьте самостоятельно.</p>{result.limited&&<p>Показаны ближайшие 200 операций.</p>}
  {!result.candidates.length?<p>Нет доступных кандидатов.</p>:<div className={styles.tableWrap} role="region" aria-label="Кандидаты платежей" tabIndex={0}><table><thead><tr><th>Дата</th><th>Операция</th><th>Сумма</th><th/></tr></thead><tbody>{result.candidates.map(c=><tr key={c.id}><td>{c.date}</td><td>{c.label}</td><td>{formatMoney(c.amountMinor)}</td><td><button type="button" className={base.button} disabled={locked} onClick={()=>{setCandidate(c);setUnlink(null);}}>Выбрать</button></td></tr>)}</tbody></table></div>}</div>}
  {candidate&&<div role="group" aria-label="Подтверждение связи"><p>Связать «{candidate.label}» от {candidate.date}, {formatMoney(candidate.amountMinor)}, с событием {due}? Банковская операция не изменится.</p><div className={own.actions}><button type="button" className={base.primaryButton} disabled={locked} onClick={save}>Подтвердить оплату</button><button type="button" className={base.button} disabled={locked} onClick={()=>setCandidate(null)}>Отмена</button></div></div>}
  {unlink&&<div role="group" aria-label="Подтверждение отмены связи"><p>Отменить сопоставление операции от {unlink.actualDate} с событием {unlink.dueDate}? Операция сохранится.</p><div className={own.actions}><button type="button" className={base.primaryButton} disabled={locked} onClick={remove}>Подтвердить отмену связи</button><button type="button" className={base.button} disabled={locked} onClick={()=>setUnlink(null)}>Отмена</button></div></div>}
  </>}
 </section>;
}
