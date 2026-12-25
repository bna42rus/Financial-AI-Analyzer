import {useEffect,useRef,useState} from 'react';
import {api} from '../../web/src/server-client';
import {moneyLabel} from '../../../packages/access/src/model';
import {SelectField} from '../../web/src/SelectField';
import {useAdminTime,useAdminData} from './admin-view';
import shell from './ServerAdmin.module.css';
import {SearchField} from '../../web/src/SearchFilter';
import styles from '../../web/src/ServerAccess.module.css';
type Change={label:string;before:unknown;after:unknown};
type Entry={changes:Change[]|null;id:string;kind:string;decision:string|null;target:string|null;actor:string|null;at:string;note:string|null;before:string|null;after:string|null;beforeIndefinite:boolean;afterIndefinite:boolean};
const names:Record<string,string>={maintenance:'Технические работы',maintenance_schedule:'Запланированы технические работы',maintenance_update:'Изменены технические работы',maintenance_start:'Начаты технические работы',maintenance_finish:'Технические работы завершены',maintenance_cancel:'Технические работы отменены',checkout_paid:'Оплачен первый доступ',checkout_renewed:'Оплаченное продление применено',billing_refund:'Подтверждён возврат',tariff_created:'Добавлен тариф',pack_created:'Добавлен пакет Анализатора',account_deletion_withdrawn:'Заявка на удаление отозвана',user_access_status:'Изменено ограничение доступа',suspended:'Доступ приостановлен',active:'Блокировка снята',quota:'Изменён лимит Анализатора',checkout_reconciliation:'Сверка онлайн-платежа',checkout_reconciliation_verified:'Результат платежа проверен в ЮKassa',checkout_reconciliation_resolved:'Результат сверки применён',checkout_reconciliation_unknown:'Результат платежа не подтверждён',check:'Запрошена сверка платежа',apply:'Запрошено применение результата сверки',account_deletion_completed:'Аккаунт удалён',commerce_catalog_updated:'Изменены тарифы или пакеты',extend:'Доступ продлён',set_end:'Изменена дата окончания',indefinite:'Выдан бессрочный доступ',end_now:'Доступ завершён',invite:'Выдано приглашение',cancel:'Приглашение отменено',reissue:'Приглашение заменено',review:'Сверка первого платежа',renewal:'Решение по продлению',manual_access:'Ручное изменение доступа',invitation_cancel:'Приглашение отменено',invitation_reissue:'Ссылка приглашения заменена',tariff_archived:'Тариф удалён из каталога',pack_archived:'Пакет удалён из каталога',invitation:'Изменено приглашение',invitation_resend:'Приглашение поставлено в очередь повторно',mail_retry:'Письмо поставлено в очередь повторно',account_deletion:'Решение по удалению аккаунта',tariff:'Тариф изменён',pack:'Пакет изменён'};
export function ServerAdminHistory({refresh,initialSearch}:{refresh:number;initialSearch?:string}){
 const time=useAdminTime(),[kind,setKind]=useState('');
 const [search,setSearch]=useState(initialSearch??'');
 const {data,error:readError,validating}=useAdminData<{entries:Entry[]}>('/control/history',refresh,{search,kind},250);
 const [tail,setTail]=useState<{base:typeof data;rows:Entry[];more:boolean;error?:string}|null>(null),[paging,setPaging]=useState(false);
 const head=useRef(data);head.current=data;
 const rows=[...(data?.entries??[]),...(tail?.base===data?tail.rows:[])],more=tail?.base===data?tail.more:data?.entries.length===50;
 const pending=validating||paging,error=readError||(tail?.base===data?tail.error:'');
 useEffect(()=>{if(initialSearch!==undefined)setSearch(initialSearch);},[initialSearch]);
 async function next(){if(pending||!rows.length||!data)return;const base=data;setPaging(true);
  try{const last=rows.at(-1)!;const r=await api<{entries:Entry[]}>('/control/history',{search,kind,before:{at:last.at,id:last.id}});
   if(head.current===base)setTail(prev=>({base,rows:[...(prev?.base===base?prev.rows:[]),...r.entries],more:r.entries.length===50}));}
  catch(e){if(head.current===base)setTail(prev=>({base,rows:prev?.base===base?prev.rows:[],more:true,error:e instanceof Error?e.message:'Не удалось открыть историю.'}));}finally{setPaging(false);}}
 return <section className={styles.card}><div className={shell.filters}><SearchField value={search} onValueChange={setSearch} placeholder="Адрес, решение или заметка" aria-label="Поиск по истории"/><SelectField aria-label="Событие" value={kind} onChange={e=>setKind(e.target.value)}><option value="">Все события</option><option value="account_deletion_completed">Аккаунт удалён</option><option value="account_deletion_withdrawn">Заявка отозвана</option></SelectField></div>
 {error&&<p role="alert" className={styles.error}>{error}</p>}{pending&&!rows.length&&<p role="status">Загружаем историю…</p>}{!pending&&!rows.length&&!error&&<p>Подходящих решений нет.</p>}
 <div className={shell.records}>{rows.map(r=><article key={r.id}><strong>{names[r.decision??'']??names[r.kind]??'Административное действие'}</strong>
 <p>{time.format(r.at)}{r.target?' · '+r.target:''}{r.actor?' · '+r.actor:''}</p>
 <details><summary>Подробнее</summary><div>
  <dl className={shell.detailList}>
   {r.changes?.map((change,i)=><div key={change.label+i}><dt>{change.label}</dt><dd>{historyValue(change.before,time.format)} → {historyValue(change.after,time.format)}</dd></div>)}
   {(r.before!==r.after||r.beforeIndefinite!==r.afterIndefinite)&&<div><dt>Срок доступа</dt><dd>{r.beforeIndefinite?'Бессрочно':time.format(r.before)} → {r.afterIndefinite?'Бессрочно':time.format(r.after)}</dd></div>}
   {r.note&&<div><dt>Заметка</dt><dd>{r.note}</dd></div>}
  </dl>
  {!r.changes?.length&&r.before===r.after&&r.beforeIndefinite===r.afterIndefinite&&<p>Подробности изменения не сохранены.</p>}
 </div></details></article>)}</div>
 {more&&rows.length>0&&<button className={styles.secondary} disabled={pending} onClick={()=>void next()}>Показать ещё</button>}</section>;
}

function historyValue(value:unknown,format:(value:string)=>string):string{
 if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:/.test(value)&&Number.isFinite(Date.parse(value)))return format(value);
 if(value==null)return '—';
 if(typeof value==='boolean')return value?'Да':'Нет';
 if(typeof value==='object'&&'limit'in value){
  const q=value as {limit:number;periodDays?:number;budgetMinor?:string};
  return q.budgetMinor!==undefined?moneyLabel(q.budgetMinor)+' в месяц':q.limit.toLocaleString('ru-RU')+' единиц'+(q.periodDays?' за период ('+q.periodDays+' дней)':' в месяц');
 }
 return typeof value==='number'?value.toLocaleString('ru-RU'):String(value);
}
