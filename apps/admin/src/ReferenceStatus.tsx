import {useEffect,useState} from 'react';
import {api} from '../../web/src/server-client';
import {useAdminData,useAdminTime} from './admin-view';
import styles from './SourceDiagnostics.module.css';
type Item={id:string;title:string;status:'pending'|'outage'|'ok'|'stale'|'withdrawn'|'confirmation_required';expected:'guidance'|'values';quality:'guidance'|'values'|null;stale:boolean;incidentSince:string|null;recoveredAt:string|null;lastSnapshot:string|null;checkedAt:string|null;
 attempts:{role:'primary'|'reserve'|'independent';url:string;status:'verified'|'guidance'|'failed'|'not_needed'|'pending';error?:string}[];
 documents:{code:string|null;title:string;url:string;at:string;published:string|null;facts:{label:string;value:string}[];notice:string|null}[]};
type Report={version:'cashneuro-reference-status/1';sources:Item[]};
const titles={withdrawn:'Программа приостановлена; условия не используются',confirmation_required:'Требуется новое подтверждение программы',pending:'Первая проверка ещё не завершена',outage:'Нужна проверка',ok:'Данные доступны',stale:'Снимок устарел'};
const stateLabel={verified:'значения проверены',guidance:'только справка',failed:'не удалось получить данные',not_needed:'не запрашивали: основной дал данные',pending:'ещё не проверен'};
export function ReferenceStatus({refresh}:{refresh:number}){
 const {data,error,loading,reload}=useAdminData<Report>('/control/analyzer-sources',refresh);
 const [queued,setQueued]=useState<Record<string,{since:string;requested:number}>>({}),[sending,setSending]=useState(''),[failure,setFailure]=useState('');
 const time=useAdminTime();
 useEffect(()=>{const visible=()=>{if(document.visibilityState==='visible')reload();};
  const timer=setInterval(visible,300000);document.addEventListener('visibilitychange',visible);
  return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',visible);};},[]);

 const sources=data?.version==='cashneuro-reference-status/1'&&Array.isArray(data.sources)?data.sources:null;
 const waits=Object.entries(queued).filter(([id,q])=>Date.now()-q.requested<180000&&(sources?.find(s=>s.id===id)?.checkedAt??'')===q.since);
 useEffect(()=>{if(!waits.length)return;const id=setInterval(reload,15000);return()=>clearInterval(id);},[waits.length]); // Only while a manual check is pending.
 async function check(s:Item){
  setSending(s.id);setFailure('');
  try{await api('/control/analyzer-sources/recheck',{id:s.id});setQueued(v=>({...v,[s.id]:{since:s.checkedAt??'',requested:Date.now()}}));reload();}
  catch{setFailure('Не удалось поставить проверку в очередь. Если её уже запускали, подождите минуту.');}
  finally{setSending('');}
 }
 const active=sources?.filter(s=>s.status==='outage'||s.status==='withdrawn'||s.status==='confirmation_required'||s.stale)??[];
 return <div className={styles.source}>
  <h3>Источники данных</h3>
  {loading&&!sources&&<p role="status">Загружаем состояние источников…</p>}
  {(error||!loading&&!sources)&&<p role="alert">Состояние справочника неизвестно. <button onClick={reload}>Обновить</button></p>}
  {active.length>0&&<div role="status" className={styles.incident}><strong>Требуют внимания: {active.length}</strong><ul>{active.map(s=><li key={s.id}>{s.title}: {s.status==='withdrawn'?'официальный источник сообщил о приостановке; сохранённые ставки не используются':s.status==='confirmation_required'?'нет подтверждения действующих условий после обновления справочника':s.stale?'последняя версия устарела и не используется':s.expected==='values'?'ни один проверенный канал не подтвердил нужные значения':'подтверждённая справка недоступна'}. {s.lastSnapshot?'Последний снимок: '+time.format(s.lastSnapshot)+'.':'Сохранённых данных нет.'}</li>)}</ul></div>}
  {sources&&<details><summary>Все источники ({sources.length})</summary>{sources.map(s=><details key={s.id} className={styles.source}>
   <summary>{s.title} · {titles[s.status]}{s.quality==='guidance'?' · справка без ставки':''}</summary>
   <p>Проверено: {time.format(s.checkedAt)}. Последний сохранённый снимок: {time.format(s.lastSnapshot)}.</p>
   {s.incidentSince?<p>Инцидент с {time.format(s.incidentSince)}.</p>:s.recoveredAt&&<p>Восстановлено: {time.format(s.recoveredAt)}.</p>}
   <ul>{s.attempts.map(a=><li key={a.role}>{a.role==='primary'?'Основной':a.role==='reserve'?'Резерв':'Независимый официальный источник'}: {a.url} · {stateLabel[a.status]}{a.error?' ('+a.error+')':''}</li>)}</ul>
   {s.documents.length>0&&<details><summary>{s.stale?'Архивные значения (не для расчёта)':'Данные, доступные анализатору'}</summary>{s.documents.map((d,i)=><div key={i}><strong>{d.code?d.code+' · ':''}{d.title}</strong><p>{d.url} · получено {time.format(d.at)}{d.published?' · дата публикации/наблюдения: '+d.published:''}</p><ul>{d.facts.map((f,j)=><li key={j}>{f.label}: {f.value}</li>)}</ul>{d.notice&&<p>{d.notice}</p>}</div>)}</details>}
   <button type="button" disabled={!!sending||waits.some(([k])=>k===s.id)} onClick={()=>void check(s)}>{waits.some(([k])=>k===s.id)?'Проверка в очереди':'Проверить повторно'}</button>
  </details>)}</details>}
  {failure&&<p role="alert">{failure}</p>}
 </div>;
}
