import {useState} from 'react';
import {SelectField} from '../../web/src/SelectField';
import {useAdminData,useAdminTime} from './admin-view';
import {parseAnalyzerDiagnostics,diagnosticStatuses,diagnosticRoutes,diagnosticCauses} from './analyzer-diagnostics';
import {AnalyzerRequestReview} from './AnalyzerRequestReview';
import {ReferenceStatus} from './ReferenceStatus';
import layout from './SourceDiagnostics.module.css';
import shell from './ServerAdmin.module.css';
import styles from '../../web/src/ServerAccess.module.css';

function rubles(atoms:string){
 const value=BigInt(atoms),fraction=(value%1_000_000_000n).toString().padStart(9,'0').replace(/0+$/u,'');
 return (value/1_000_000_000n).toLocaleString('ru-RU')+(fraction?','+fraction:'')+' ₽';
}
const ms=(n:number|null|undefined)=>n===null||n===undefined?'Нет замеров':n.toLocaleString('ru-RU')+' мс';
export function ServerAnalyzerDiagnostics({refresh}:{refresh:number}){
 const [days,setDays]=useState('7'),[errors,setErrors]=useState(false);
 return <section className={styles.card}>
  <div className={layout.filters}>
   <SelectField aria-label="Период журнала Анализатора" value={days} onChange={event=>setDays(event.target.value)}>
    <option value="1">Последние сутки</option><option value="7">Последние 7 дней</option><option value="30">Последние 30 дней</option>
   </SelectField>
   <label className={layout.check}><input type="checkbox" checked={errors} onChange={event=>setErrors(event.target.checked)}/> Только ошибки и ограничения</label>
  </div>
  <ReferenceStatus refresh={refresh}/>
  <AnalyzerRequestReview key={days+':'+refresh} days={Number(days)} refresh={refresh}/>
  <DiagnosticsJournal key={days+':'+errors+':'+refresh} days={days} errors={errors} refresh={refresh}/>
 </section>;
}
function DiagnosticsJournal({days,errors,refresh}:{days:string;errors:boolean;refresh:number}){
 const time=useAdminTime();
 const {data,error,loading,reload}=useAdminData<unknown>('/control/analyzer-diagnostics?days='+days+'&errors='+(errors?'1':'0'),refresh);
 const journal=loading||error?null:parseAnalyzerDiagnostics(data);
 const invalid=!loading&&!error&&!journal;
 function download(){
  if(!journal)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(journal,null,2)],{type:'application/json'}));
  const anchor=document.createElement('a');anchor.href=url;anchor.download='cashneuro-analyzer-'+journal.generatedAt.slice(0,10)+'.json';anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <>
  <div className={layout.filters}>
   <button className={styles.secondary} disabled={loading} onClick={reload}>Обновить журнал</button>
   <button className={styles.secondary} disabled={!journal} onClick={download}>Скачать журнал JSON</button>
  </div>
  {loading&&<p role="status">Загружаем журнал…</p>}
  {(error||invalid)&&<p role="alert" className={styles.error}>Журнал недоступен. {invalid?'Ответ не прошёл проверку формата.':error}</p>}
  {journal&&<>
   <p>Обновлено: {time.format(journal.generatedAt)}. Сводка запросов и расходов не зависит от фильтра ошибок.</p>
   <dl className={layout.summary} aria-label="Главное за период">
    <div><dt>Запросов за период</dt><dd>{journal.summary.requests}</dd></div>
    <div><dt>Ошибок обработки</dt><dd>{journal.summary.errors}</dd></div>
    <div><dt>Списано по квитанциям</dt><dd>{journal.monetary?rubles(journal.monetary.paid_atoms):'Нет полной сводки'}</dd></div>
   </dl>
   {journal.financialAgent&&journal.financialAgent.runs>0&&<section aria-label="Финансовый помощник"><h3>Финансовый помощник</h3>
    <p>Диалоговых запросов: {journal.financialAgent.runs}. Завершено: {journal.financialAgent.complete}, частичных ответов: {journal.financialAgent.partial}, уточнений: {journal.financialAgent.clarify}, без результата: {journal.financialAgent.unavailable}.</p>
    <p>Завершённых действий с данными: {journal.financialAgent.finishedTools}.</p>
    {journal.financialAgent.sourceProblems>0&&<p role="status">Внешних шагов без результата: {journal.financialAgent.sourceProblems}. Проверьте раздел источников; это не обязательно отказ всех сайтов.</p>}
    {journal.financialAgent.truncated&&<p>Показаны данные ограниченной выборки за период.</p>}
   </section>}
   <h3>Запросы из сохранённых диалогов</h3>
   {journal.summary.requests===0?<p>За этот период сохранённых запросов нет. Скорость и качество по ним оценить нельзя.</p>:<>
   <dl className={shell.detailList}>
    <div><dt>Запросы</dt><dd>{journal.summary.requests}</dd></div>
    {journal.summary.pending!==undefined&&<div><dt>В обработке</dt><dd>{journal.summary.pending}, отправлено модели: {journal.summary.dispatching??0}</dd></div>}
    <div><dt>Выполнено</dt><dd>{journal.summary.completed}</dd></div>
    <div><dt>Уточнения и ограничения</dt><dd>{journal.summary.limited}</dd></div>
    <div><dt>Ошибки</dt><dd>{journal.summary.errors}</dd></div>
    {journal.summary.cancelled!==undefined&&<div><dt>Отменено</dt><dd>{journal.summary.cancelled}</dd></div>}
    {journal.summary.unrelated!==undefined&&<div><dt>Вне финансов</dt><dd>{journal.summary.unrelated}</dd></div>}
    {journal.summary.recovered!==undefined&&<div><dt>Успех после выявленной ошибки</dt><dd>{journal.summary.recovered}</dd></div>}
    <div><dt>Подтверждённые вызовы моделей</dt><dd>{journal.summary.calls}</dd></div>
    <div><dt>Среднее время обработки до сохранения</dt><dd>{ms(journal.summary.avg_server_ms)} ({journal.summary.timing_samples} замеров)</dd></div>
    {journal.summary.p50_server_ms!==undefined&&<div><dt>Медиана / p95</dt><dd>{ms(journal.summary.p50_server_ms)} / {ms(journal.summary.p95_server_ms)}</dd></div>}
   </dl>
   {journal.routeCounts&&Object.keys(journal.routeCounts).length>0&&<><h3>Распределение маршрутов</h3><dl className={shell.detailList}>{Object.entries(journal.routeCounts).map(([route,n])=><div key={route}><dt>{diagnosticRoutes[route]}</dt><dd>{n}</dd></div>)}</dl></>}
   </>}
   {journal.sampleLimited&&<p>Статистика запросов рассчитана по последним 5 000 запросам.</p>}
   <h3>Учёт расходов модели</h3>
   {journal.monetary?<><p>Все сохранённые квитанции новой версии Анализатора по дате отправки, включая удалённые диалоги. Не является счётом всего облачного проекта.</p>
    <dl className={shell.detailList}>
     <div><dt>Подтверждённые вызовы за период</dt><dd>{journal.monetary.calls}</dd></div>
     <div><dt>Списано за период</dt><dd>{rubles(journal.monetary.paid_atoms)}</dd></div>
     <div><dt>Резерв вызовов периода</dt><dd>{rubles(journal.monetary.held_atoms)}</dd></div>
     <div><dt>Без сохранённой заявки</dt><dd>{journal.monetary.detached_calls} выз. · списано {rubles(journal.monetary.detached_paid_atoms)} · резерв {rubles(journal.monetary.detached_held_atoms)}</dd></div>
     <div><dt>Активных отправок (все даты)</dt><dd>{journal.monetary.outstanding_active}</dd></div>
     <div><dt>Требуют сверки (все даты)</dt><dd>{journal.monetary.outstanding_unknown}</dd></div>
     <div><dt>Общий незакрытый резерв</dt><dd>{rubles(journal.monetary.outstanding_held_atoms)}</dd></div>
    </dl>
    {journal.monetary.outstanding_unknown>0&&<p role="status" className={styles.error}>Есть неподтверждённые списания. Сверьте их с провайдером; автоматически резерв не освобождается.</p>}</>:<>
    <p>Суммы относятся только к показанной выборке сохранённых запросов. Полная денежная сводка недоступна на этой версии сервера.</p>
    <dl className={shell.detailList}><div><dt>Списано в выборке</dt><dd>{rubles(journal.summary.paid_atoms)}</dd></div><div><dt>Удержано в выборке</dt><dd>{rubles(journal.summary.held_atoms)}. Неизвестная доставка: {journal.summary.unknown}</dd></div></dl>
   </>}
   <h3>Записи журнала</h3>
   {journal.omitted>0&&<p>В журнал вошли 250 записей. Ещё {journal.omitted} в выбранной выборке.</p>}
   {journal.records.length===0&&<p>{errors?'За выбранный период нет записей с ошибками и ограничениями.':'За выбранный период записей нет.'}</p>}
   <div className={shell.records}>{journal.records.map((row,index)=><article key={index}>
    <strong>{diagnosticStatuses[row.status]}</strong>
    <p>{time.format(row.bucket)} · {row.calls} выз.{row.server_ms===null?'':' · '+ms(row.server_ms)} · {rubles(row.paid_atoms)}</p>
    {(row.route||row.models.length>0)&&<p>{[row.route?diagnosticRoutes[row.route]:null,...row.models.map(m=>m==='other'?'Другая модель':m)].filter(Boolean).join(' · ')}</p>}
    {(row.unknown>0||row.dispatching||row.held_atoms!=='0')&&<p>Активных отправок: {row.dispatching??0} · требуют сверки: {row.unknown} · резерв {rubles(row.held_atoms)}</p>}
    {(row.cause||row.code)&&<p>{[row.cause?diagnosticCauses[row.cause]:null,row.code].filter(Boolean).join(' → ')}</p>}
    {row.release&&<p>Версия: <code title={row.release}>{row.release.slice(0,12)}</code></p>}
   </article>)}</div>
  </>}
 </>;
}
