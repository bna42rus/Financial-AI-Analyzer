import {useState} from 'react';
import {SelectField} from '../../web/src/SelectField';
import {useAdminData,useAdminTime} from './admin-view';
import shell from './ServerAdmin.module.css';
import styles from '../../web/src/ServerAccess.module.css';

type DiagnosticRow = {bucket:string;status:string;route:string|null;cause:string|null;code:string|null;server_ms:number|null;
  calls:number;unknown:number;paid_atoms:string;held_atoms:string;models:string[]};
type Journal = {version:string;generatedAt:string;sampleLimited:boolean;omitted:number;records:DiagnosticRow[];
  summary:{requests:number;pending?:number;dispatching?:number;errors:number;completed:number;limited:number;calls:number;unknown:number;paid_atoms:string;held_atoms:string;
   timing_samples:number;avg_server_ms:number|null}};
const statuses:Record<string,string>={completed:"Выполнен",explanation:"Объяснение",waiting:"Нужны данные",failed:"Ошибка",ambiguous:"Уточнение",unrelated:"Вне финансов",unsupported:"Недоступная задача",pending:"В обработке",cancelled:"Отменён",discarded:"Результат отменён",unknown:"Статус неизвестен"};

function rubles(atoms:string){
 const value=BigInt(atoms),fraction=(value%1_000_000_000n).toString().padStart(9,'0').replace(/0+$/u,'');
 return (value/1_000_000_000n).toLocaleString('ru-RU')+(fraction?','+fraction:'')+' ₽';
}

export function ServerAnalyzerDiagnostics({refresh}:{refresh:number}){
 const [days,setDays]=useState('7'),[errors,setErrors]=useState(false),time=useAdminTime();
 const {data,error,loading}=useAdminData<Journal>('/control/analyzer-diagnostics?days='+days+'&errors='+(errors?'1':'0'),refresh);
 const journal=loading||error?null:data;
 function download(){
  if(!journal)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(journal,null,2)],{type:'application/json'}));
  const anchor=document.createElement('a');
  anchor.href=url;
  anchor.download='cashneuro-analyzer-'+journal.generatedAt.slice(0,10)+'.json';
  anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section className={styles.card}>
  <div className={shell.filters}>
   <SelectField aria-label="Период журнала Анализатора" value={days} onChange={event=>setDays(event.target.value)}>
    <option value="1">Последние сутки</option><option value="7">Последние 7 дней</option><option value="30">Последние 30 дней</option>
   </SelectField>
   <label><input type="checkbox" checked={errors} onChange={event=>setErrors(event.target.checked)}/> Только ошибки</label>
   <button className={styles.secondary} disabled={!journal} onClick={download}>Скачать журнал JSON</button>
  </div>
  {loading&&<p role="status">Загружаем журнал…</p>}
  {error&&<p role="alert" className={styles.error}>Журнал недоступен. {error}</p>}
  {journal&&<>
   <dl className={shell.detailList}>
    <div><dt>Запросы</dt><dd>{journal.summary.requests}</dd></div>
    {journal.summary.pending!==undefined&&<div><dt>В обработке</dt><dd>{journal.summary.pending}, отправлено модели: {journal.summary.dispatching??0}</dd></div>}
    <div><dt>Выполнено</dt><dd>{journal.summary.completed}</dd></div>
   <div><dt>Уточнения и ограничения</dt><dd>{journal.summary.limited}</dd></div>
   <div><dt>Ошибки</dt><dd>{journal.summary.errors}</dd></div>
    <div><dt>Вызовы моделей</dt><dd>{journal.summary.calls}</dd></div>
    <div><dt>Списано</dt><dd>{rubles(journal.summary.paid_atoms)}</dd></div>
    <div><dt>Удержано</dt><dd>{rubles(journal.summary.held_atoms)}. Неизвестная доставка: {journal.summary.unknown}</dd></div>
    <div><dt>Среднее время на сервере</dt><dd>{journal.summary.avg_server_ms===null?'Нет замеров':journal.summary.avg_server_ms+' мс ('+journal.summary.timing_samples+' замеров)'}</dd></div>
   </dl>
   {journal.sampleLimited&&<p>Показатели рассчитаны по последним 5 000 запросам.</p>}
   {journal.omitted>0&&<p>В журнал вошли 250 записей. Ещё {journal.omitted} за выбранный период.</p>}
   {journal.records.length===0&&<p>За выбранный период записей нет.</p>}
   <div className={shell.records}>{journal.records.map((row,index)=><article key={index}>
    <strong>{statuses[row.status]??row.status}</strong>
    <p>{time.format(row.bucket)} · {row.calls} выз.{row.server_ms===null?'':' · '+row.server_ms+' мс'} · {rubles(row.paid_atoms)}</p>
    {(row.route||row.models.length>0)&&<p>{[row.route,...row.models].filter(Boolean).join(' · ')}</p>}
    {(row.cause||row.code)&&<p>{[row.cause,row.code].filter(Boolean).join(' → ')}</p>}
   </article>)}</div>
  </>}
 </section>;
}
