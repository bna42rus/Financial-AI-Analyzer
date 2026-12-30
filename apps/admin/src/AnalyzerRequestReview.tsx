import {useState} from 'react';
import {useAdminData,useAdminTime} from './admin-view';
import styles from '../../web/src/ServerAccess.module.css';
type Row={owner:string;request:string;at:string;state:string;notes:number;issues:number};
type Cursor=Pick<Row,'at'|'request'|'owner'>;
type Note={step:number;code:string;path:string};
type Call={step:number;phase:string;state:string;code:string|null;value:unknown};
type Detail={question:string|null;answer:string|null;published:boolean;receipt:boolean;origin:string|null;state:string;request:string;notes:Note[];errors:Note[];calls:Call[]};
const plain={whiteSpace:'pre-wrap',overflowWrap:'anywhere'} as const;
const state:Record<string,string>={pending:'В обработке',completed:'Завершён',cancelled:'Отменён',received:'Ответ получен',failed:'Ошибка',unknown:'Доставка неизвестна',started:'Отправка начата'};
const meaning:Record<string,string>={REVIEW_AUTHORED_NUMBER:'Число написано в тексте модели, не подставлено расчётным инструментом.',AGENT_EXTERNAL_CLAIM_UNPROVEN:'Возможное утверждение об условиях продукта или гарантии.',AGENT_PARTITION_ALREADY_KNOWN:'В ответе могли быть пропущены известные составляющие.',AGENT_RESERVE_POSITION_UNPROVEN:'Проверьте, не перепутан ли денежный поток с накопленным резервом.',REVIEW_TOPIC_CONTINUITY:'Возможно, сменилась цель из предыдущего сообщения.',REVIEW_ACTIONABILITY:'Нужно оценить полезность следующего шага.'};
export function AnalyzerRequestReview({days,refresh}:{days:number;refresh:number}){
 const [open,setOpen]=useState(false);
 return <section aria-label="Разбор ответов"><h3>Разбор ответов</h3>
 <button type="button" className={styles.secondary} aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Скрыть запросы':'Открыть запросы пользователей'}</button>
 {open&&<ReviewPage days={days} refresh={refresh}/>}</section>;
}
function ReviewPage({days,refresh}:{days:number;refresh:number}){
 const [cursor,setCursor]=useState<Cursor|null>(null),[selection,select]=useState<Row|null>(null);
 const {data,error,loading,reload}=useAdminData<{rows:Row[];hasMore:boolean;nextCursor:Cursor|null}>('/control/analyzer-review-page',refresh,{days,cursor});
 const time=useAdminTime(),rows=data?.rows??[];
 return <div><p>Личные данные открываются только в выбранной карточке и не входят в скачиваемый журнал.</p>
 {loading?<p role="status">Загружаем список…</p>:error?<p role="alert">{error} <button type="button" onClick={reload}>Повторить чтение</button></p>:!rows.length?<p>{data?.hasMore?'На этой странице нет отдельных записей.':'Нет сохранённых запросов.'}</p>:<ul>{rows.map(row=><li key={JSON.stringify([row.owner,row.request])}><button type="button" onClick={()=>select(row)} aria-pressed={selection?.owner===row.owner&&selection.request===row.request}>{time.format(row.at)} · {state[row.state]??row.state} · {row.request}{row.notes>0?' · замечаний: '+row.notes:''}{row.issues>0?' · ошибок действий: '+row.issues:''}</button></li>)}</ul>}
 {!!cursor&&<button type="button" onClick={()=>{select(null);setCursor(null);}}>К началу</button>}
 {data?.hasMore&&data.nextCursor&&<button type="button" onClick={()=>{select(null);setCursor(data.nextCursor);}}>Дальше по журналу</button>}
 {selection&&<PrivateCard key={selection.owner+':'+selection.request} row={selection} refresh={refresh} close={()=>select(null)}/>}</div>;
}
function PrivateCard({row,refresh,close}:{row:Row;refresh:number;close:()=>void}){
 const {data:d,error,loading,reload}=useAdminData<Detail>('/control/analyzer-review-detail',refresh,{owner:row.owner,request:row.request});
 return <article aria-label="Карточка запроса"><h4>Карточка запроса</h4><button type="button" onClick={close}>Закрыть карточку</button>
 {loading?<p role="status">Загружаем карточку…</p>:error||!d?<p role="alert">{error||'Запись недоступна.'} <button type="button" onClick={reload}>Обновить</button></p>:<>
 <h5>Вопрос пользователя</h5><p style={plain}>{d.question??'Исходный вопрос не сохранён.'}</p>
 <h5>Исходные ответы модели</h5><p>Показаны сохранённые публичные поля действий, без внутренних инструкций и рассуждений.</p>
 {d.calls.map(c=><section key={c.step}><strong>Вызов {c.step+1}: {state[c.state]??c.state}</strong>{c.code&&<p>{c.code}</p>}
 {c.value===null||c.value===undefined?<p>Тело ответа не сохранено.</p>:<pre style={plain}>{JSON.stringify(c.value,null,2)}</pre>}</section>)}
 {!d.calls.length&&<p>{d.receipt&&d.state==='completed'?'В квитанции нет вызовов модели.':'Нет сохранённых данных о вызовах.'}</p>}
 <h5>Итоговый ответ</h5><p style={plain}>{d.answer??'Текст ответа не сохранён.'}</p><small>{d.published?'Сохранён в диалоге.':'Публикация в диалоге не подтверждена.'}</small>
 <h5>Замечания для администратора</h5><p>Это сигналы для разбора, не ошибки исполнения и не оценка правильности ответа.</p>
 {d.notes.length?<ul>{d.notes.map((n,i)=><li key={i}>Шаг {n.step+1} · {n.path}: {meaning[n.code]??'Проверьте этот фрагмент.'} <code>{n.code}</code></li>)}</ul>:<p>Замечаний в записи нет.</p>}
 {d.errors.length>0&&<><h5>Ошибки при обработке действий</h5><ul>{d.errors.map((n,i)=><li key={i}>Шаг {n.step+1} · {n.path}: {n.code}</li>)}</ul></>}</>}
 </article>;
}
