import {useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {ArrowDownRight,ArrowLeft,ArrowUpRight,ChevronLeft,ChevronRight,Plus} from 'lucide-react';
import type {PaymentKind,PaymentPlan,PaymentPlanEvent,PaymentRecurrence} from '../../../packages/analyzer/src/payment-plan';
import {calendarDay} from '../../../packages/finance-core/src/budgets';
import {parsePersistedMinor} from '../../../packages/finance-core/src/money';
import {formatMoney} from './demo/overview';
import {api,ApiError} from './server-client';
import {useNotices} from './Notifications';
import {OperationDialog} from './OperationDialog';
import common from './App.module.css';
import styles from './PaymentPlanScreen.module.css';

const labels:Record<PaymentKind,string>={outflow:'Списание',inflow:'Поступление'};
const repeats:Record<PaymentRecurrence,string>={once:'Один раз',weekly:'Каждую неделю',monthly:'Каждый месяц',yearly:'Каждый год'};
const monthNames=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'});
const dayNames=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const weekdays=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
type Scope='single'|'following';
type Fields={kind:PaymentKind;amount:string;title:string;comment:string;date:string;repeat:PaymentRecurrence;endDate:string};
type Draft={kind:'create'|'edit';newId:string;entry?:PaymentPlanEvent;values:Fields;scope:Scope}
 | {kind:'delete';entry:PaymentPlanEvent;scope:Scope};

const iso=(date:Date)=>date.toISOString().slice(0,10);
function shiftMonth(month:string,step:number){
 const at=new Date(month+'-01T00:00:00Z');
 at.setUTCMonth(at.getUTCMonth()+step);
 return iso(at).slice(0,7);
}
function monthDays(month:string){
 const first=new Date(month+'-01T00:00:00Z');
 const last=new Date(first);
 last.setUTCMonth(last.getUTCMonth()+1,0);
 return {leading:(first.getUTCDay()+6)%7,days:Array.from({length:last.getUTCDate()},(_,i)=>month+'-'+String(i+1).padStart(2,'0'))};
}
function amountToMinor(input:string){
 const match=/^(\d{1,17})(?:[,.](\d{1,2}))?$/.exec(input.trim());
 if(!match)throw new Error('Введите положительную сумму в рублях, до двух знаков после запятой.');
 const amount=String(BigInt(match[1]!)*100n+BigInt((match[2]??'').padEnd(2,'0')));
 try{if(parsePersistedMinor(amount)>0n)return amount;}catch{/* The same range as storage. */}
 throw new Error('Введите положительную сумму в пределах допустимого диапазона.');
}
function displayAmount(amountMinor:string){
 const amount=BigInt(amountMinor);
 return String(amount/100n)+','+String(amount%100n).padStart(2,'0');
}
function Mark({kind}:{kind:PaymentKind}){
 const Icon=kind==='outflow'?ArrowDownRight:ArrowUpRight;
 return <span className={kind==='outflow'?styles.outflow:styles.inflow} data-payment-type={kind}><Icon size={15} aria-hidden="true"/></span>;
}

export function PaymentPlanScreen({timezone,disabled,onBack,onAccessError}:{
 timezone:string;disabled:boolean;onBack:()=>void;onAccessError:(error:unknown)=>boolean;
}){
 const [month,setMonth]=useState(()=>calendarDay(new Date(),timezone).slice(0,7));
 const [selected,setSelected]=useState<string|null>(null);
 const [loaded,setLoaded]=useState<{month:string;data:PaymentPlan}|null>(null);
 const [loading,setLoading]=useState(true),[readError,setReadError]=useState('');
 const [draft,setDraft]=useState<Draft|null>(null),[formError,setFormError]=useState('');
 const [saving,setSaving]=useState(false),[reload,reloadPlan]=useState(0);
 const notices=useNotices();
 const mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;notices?.dismissGroup('payment-plan');};},[notices]);
 const requesting=useRef(false),accessError=useRef(onAccessError);
 const list=useRef<HTMLElement>(null),[reservedHeight,reserveHeight]=useState(0);
 accessError.current=onAccessError;
 const {leading,days}=monthDays(month),from=days[0]!,through=days.at(-1)!;
 const data=loaded?.month===month?loaded.data:null;
 const byDay=new Map<string,PaymentPlanEvent[]>();
 for(const event of data?.events??[]){
  const entries=byDay.get(event.date);
  if(entries)entries.push(event);else byDay.set(event.date,[event]);
 }
 const entries=selected?byDay.get(selected)??[]:data?.upcoming??[];

 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);setReadError('');
  api<PaymentPlan>('/finance/payment-plan',{from,through},controller.signal).then(result=>{
   if(!controller.signal.aborted)setLoaded({month,data:result});
  }).catch(error=>{
   if(!controller.signal.aborted&&!accessError.current(error))setReadError(error instanceof Error?error.message:'Не удалось загрузить план.');
  }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[from,through,month,reload]);

 function open(next:Draft,_trigger:HTMLElement){
  setDraft(next);setFormError('');
 }
 function close(){
  setDraft(null);setFormError('');
 }
 function add(trigger:HTMLElement){
  if(!data)return;
  open({kind:'create',newId:crypto.randomUUID(),scope:'single',values:{
   kind:'outflow',amount:'',title:'',comment:'',date:selected??data.today,repeat:'once',endDate:'',
  }},trigger);
 }
 function edit(entry:PaymentPlanEvent,trigger:HTMLElement){
  open({kind:'edit',entry,newId:crypto.randomUUID(),scope:'single',values:{
   kind:entry.kind,amount:displayAmount(entry.amountMinor),title:entry.title,comment:entry.comment,
   date:entry.date,repeat:entry.repeat,endDate:entry.endDate??'',
  }},trigger);
 }
 function field<K extends keyof Fields>(key:K,value:Fields[K]){
  setDraft(current=>current&&current.kind!=='delete'?{...current,values:{...current.values,[key]:value}}:current);
 }
 function browse(step:number){reserveHeight(list.current?.offsetHeight??0);setMonth(m=>shiftMonth(m,step));setSelected(null);}

 const occurrence=draft&&draft.kind!=='create'?draft.entry:null;
 const recurring=!!occurrence&&occurrence.repeat!=='once';
 const seriesScope=!!occurrence&&!!data&&occurrence.date>=data.today&&occurrence.occurrenceDate>=data.today;
 const showRepeat=!recurring||draft?.scope==='following';
 const minimumEditedTail=draft?.scope==='following'?occurrence?.occurrenceDate:null;
 const minimumExpandedSeries=draft?.kind==='edit'&&draft.values.repeat!=='once'?occurrence?.repeatFrom:null;
 const earliestSeriesDate=minimumEditedTail??minimumExpandedSeries;
 const latestSeriesDate=showRepeat?occurrence?.seriesThrough:null;
 const seriesDateHint=!!(earliestSeriesDate||latestSeriesDate);
 const repeatLocked=draft?.kind==='edit'&&occurrence?.repeatLocked;

 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(!draft||!data||disabled||requesting.current)return;
  setFormError('');
  requesting.current=true;setSaving(true);
  try{
   const selectedEvent=draft.entry;
   const mutation:Record<string,unknown>={kind:draft.kind,generation:data.generation,id:selectedEvent?.id??(draft.kind!=='delete'?draft.newId:undefined)};
   if(selectedEvent)Object.assign(mutation,{revision:selectedEvent.revision,occurrenceDate:selectedEvent.occurrenceDate,scope:draft.scope});
   if(draft.kind!=='delete'){
    const values=draft.values,repeat=showRepeat?values.repeat:'once';
    mutation.entry={kind:values.kind,amountMinor:amountToMinor(values.amount),date:values.date,title:values.title,
     comment:values.comment,repeat,endDate:repeat==='once'?null:values.endDate||null};
    if(recurring&&draft.scope==='following')mutation.newId=draft.newId;
   }
   const receipt=await api<{undoId?:string}>('/finance/payment-plan-change',{...mutation,withUndo:true});
   if(!mounted.current)return;
   if(draft.kind!=='delete'){setMonth(draft.values.date.slice(0,7));setSelected(draft.values.date);}
   const id=crypto.randomUUID(),undoId=receipt.undoId,generation=data.generation;
   notices?.push({id,group:'payment-plan',title:draft.kind==='delete'?'Запись удалена.':'Запись сохранена.',duration:undoId?10000:5000,...(!undoId?{detail:'Быстрая отмена для этого изменения недоступна.'}:{}),
    ...(undoId?{action:{label:'Отменить',run:()=>void undo(id,undoId,generation)}}:{})});
   close();reloadPlan(n=>n+1);
  }catch(error){
   if(accessError.current(error))return;
   if(error instanceof ApiError&&error.code==='PAYMENT_PLAN_CHANGED'){
    close();notices?.push({id:crypto.randomUUID(),group:'payment-plan',title:'Запись уже изменилась. Выберите её ещё раз.',duration:5000});reloadPlan(n=>n+1);
   }else if(error instanceof ApiError&&error.code==='PAYMENT_PLAN_PAST_SERIES'){
    setFormError('Выберите будущую дату для изменения серии или измените только эту запись.');
   }else if(error instanceof ApiError&&error.code==='PAYMENT_PLAN_BEFORE_OCCURRENCE'){
    setFormError('Серия не может начаться раньше указанной в форме даты.');
   }else if(error instanceof ApiError&&error.code==='PAYMENT_PLAN_REPEAT_HISTORY_UNKNOWN'){
    setFormError('Для этой старой разовой записи создайте отдельную серию: исходная дата разделения не сохранилась.');
   }else if(error instanceof ApiError&&error.code==='PAYMENT_PLAN_SERIES_BOUNDARY'){
    setFormError('Эта серия заканчивается раньше. Выберите дату в пределах серии или создайте отдельную запись.');
   }else setFormError(error instanceof Error&&!(error instanceof ApiError)?error.message:'Не удалось сохранить изменение. Проверьте сумму, даты и название или повторите попытку.');
  }finally{requesting.current=false;setSaving(false);}
 }

 async function undo(id:string,undoId:string,generation:string){
  if(!mounted.current||requesting.current||disabled)return;
  requesting.current=true;setSaving(true);notices?.dismiss(id);
  try{
   await api('/finance/payment-plan-change',{kind:'undo',generation,undoId});
   if(mounted.current)notices?.push({id:crypto.randomUUID(),group:'payment-plan',title:'Изменение отменено.',duration:5000});
  }catch(e){if(mounted.current&&!accessError.current(e))notices?.push({id:crypto.randomUUID(),group:'payment-plan',
   title:e instanceof ApiError&&['PAYMENT_PLAN_UNDO_CHANGED','GENERATION_CHANGED'].includes(e.code)?'Отмена больше недоступна. Проверьте текущий план.':'Не удалось подтвердить отмену. Проверьте текущий план.',duration:7000});
  }finally{requesting.current=false;if(mounted.current){setSaving(false);reloadPlan(n=>n+1);}}
 }
 return <div className={styles.screen}>
  <div className={styles.toolbar}>
   <button type="button" className={common.button} onClick={onBack} disabled={disabled}><ArrowLeft size={17} aria-hidden="true"/>К анализатору</button>
   <button type="button" className={common.primaryButton} onClick={e=>add(e.currentTarget)} disabled={disabled||!data||loading||!!readError||saving}><Plus size={17} aria-hidden="true"/>Добавить</button>
  </div>
  {draft&&<OperationDialog compact title={draft.kind==='create'?'Новая запись':draft.kind==='edit'?'Редактирование записи':'Удаление записи'} onClose={()=>{if(!requesting.current)close();}} footer={null}>
   <form aria-label="Запись плана платежей" className={styles.editor} onSubmit={e=>void save(e)}>
   {draft.kind==='delete'&&<p>Удалить «{draft.entry.title}» на {dayNames.format(new Date(draft.entry.date))}?</p>}
   <fieldset disabled={disabled||saving||loading}>
    {recurring&&<fieldset className={styles.scope}>
     <legend>Какие повторения {draft.kind==='delete'?'удалить':'изменить'}?</legend>
     <label><input type="radio" name="plan-scope" checked={draft.scope==='single'} onChange={()=>setDraft({...draft,scope:'single'})}/>Только этот</label>
     <label><input type="radio" name="plan-scope" checked={draft.scope==='following'} disabled={!seriesScope} onChange={()=>setDraft({...draft,scope:'following'})}/>Этот и следующие</label>
     {!seriesScope&&<small>Для прошедшей даты можно изменить только одну запись.</small>}
    </fieldset>}
    {draft.kind!=='delete'&&<div className={styles.fields}>
     <label>Тип<select aria-label="Тип" value={draft.values.kind} onChange={e=>field('kind',e.target.value as PaymentKind)}>
      <option value="outflow">Списание</option><option value="inflow">Поступление</option>
     </select></label>
     <label>Сумма, ₽<input inputMode="decimal" required maxLength={20} value={draft.values.amount} onChange={e=>field('amount',e.target.value)}/></label>
     <label>Дата<input type="date" required min={earliestSeriesDate??'0001-01-01'} max={latestSeriesDate??'9999-12-31'} value={draft.values.date}
      aria-describedby={seriesDateHint?'plan-series-date-limit':undefined} onChange={e=>field('date',e.target.value)}/></label>
     {seriesDateHint&&<small id="plan-series-date-limit">
      {minimumEditedTail&&<>Не раньше {dayNames.format(new Date(minimumEditedTail))}, исходной даты выбранного повтора. </>}
      {minimumExpandedSeries&&<>Начало новой серии не раньше {dayNames.format(new Date(minimumExpandedSeries))}. </>}
      {latestSeriesDate&&<>Последний день этой серии: {dayNames.format(new Date(latestSeriesDate))}.</>}
     </small>}
     <label>Название<input required maxLength={80} value={draft.values.title} onChange={e=>field('title',e.target.value)}/></label>
     {showRepeat&&<label>Повторение<select aria-label="Повторение" disabled={repeatLocked} value={draft.values.repeat} onChange={e=>field('repeat',e.target.value as PaymentRecurrence)}>
      {Object.entries(repeats).map(([key,title])=><option key={key} value={key}>{title}</option>)}
     </select></label>}
     {repeatLocked&&<small>Для повторений создайте отдельную серию: исходная дата разделения этой старой записи не сохранилась.</small>}
     {showRepeat&&draft.values.repeat!=='once'&&<label>Повторять до (необязательно)<input type="date" min={draft.values.date} max={latestSeriesDate??'9999-12-31'} aria-describedby={latestSeriesDate?'plan-series-date-limit':undefined} value={draft.values.endDate} onChange={e=>field('endDate',e.target.value)}/></label>}
     {showRepeat&&['monthly','yearly'].includes(draft.values.repeat)&&<small>Если такого числа в месяце нет, запись появится в последний день месяца. Когда число снова есть, запись вернётся на исходное число. 29 февраля в невисокосный год переносится на 28 февраля.</small>}
     <label className={styles.full}>Комментарий (необязательно)<input maxLength={240} value={draft.values.comment} onChange={e=>field('comment',e.target.value)}/></label>
    </div>}
    {formError&&<p role="alert" className={common.error}>{formError}</p>}
    <div className={styles.actions}>
     <button type="submit" className={draft.kind==='delete'?common.button:common.primaryButton}>{draft.kind==='delete'?'Удалить запись':'Сохранить'}</button>
     <button type="button" className={common.button} onClick={close}>Отмена</button>
    </div>
   </fieldset>
  </form></OperationDialog>}
  {loading&&<p className={styles.readStatus} role="status">Загружаем план платежей…</p>}
  <div className={styles.content} aria-busy={loading}>
   <section aria-labelledby="plan-month" className={`${common.panel} ${styles.calendar}`}>
    <div className={styles.month}>
     <button type="button" className={common.iconButton} aria-label="Предыдущий месяц" disabled={month<='0001-01'} onClick={()=>browse(-1)}><ChevronLeft size={19} aria-hidden="true"/></button>
     <h2 id="plan-month" aria-live="polite">{monthNames.format(new Date(from))}</h2>
     <button type="button" className={common.iconButton} aria-label="Следующий месяц" disabled={month>='9999-12'} onClick={()=>browse(1)}><ChevronRight size={19} aria-hidden="true"/></button>
    </div>
    <div className={styles.grid}>
     {weekdays.map(name=><span key={name} className={styles.weekday} aria-hidden="true">{name}</span>)}
     {Array.from({length:leading},(_,i)=><span key={i} aria-hidden="true"/>)}
     {days.map(date=>{
      const kinds=[...new Set((byDay.get(date)??[]).map(event=>event.kind))].sort().reverse();
      const label=[dayNames.format(new Date(date)),...kinds.map(kind=>labels[kind])].join(', ');
      return <button type="button" className={styles.day} key={date} aria-label={label} aria-pressed={selected===date} aria-current={date===data?.today?'date':undefined} onClick={()=>{setSelected(date);}}>
       <span>{Number(date.slice(8))}</span><span className={styles.marks}>{kinds.map(kind=><Mark key={kind} kind={kind}/>)}</span>
      </button>;
     })}
     {Array.from({length:42-leading-days.length},(_,i)=><span key={"tail"+i} aria-hidden="true"/>)}
    </div>
    <p className={styles.legend}><Mark kind="outflow"/>Списание <Mark kind="inflow"/>Поступление</p>
   </section>
   <section ref={list} style={{minHeight:(!data&&!readError)?reservedHeight:undefined}} aria-labelledby="plan-entries" className={common.panel}>
    <div className={styles.listHead}>
     <h2 id="plan-entries">{selected?dayNames.format(new Date(selected)):'Ближайшие записи'}</h2>
     {selected&&<button type="button" className={common.button} onClick={()=>setSelected(null)}>Ближайшие записи</button>}
    </div>
  {readError&&<div className={styles.toolbar}><p role="alert" className={common.error}>{readError}</p>
   <button type="button" className={common.button} onClick={()=>reloadPlan(n=>n+1)}>Повторить</button>
  </div>}
    {data&&!readError&&(!entries.length?<p className={styles.empty}>{selected?'На этот день ничего не запланировано.':'Пока нет ближайших запланированных записей.'}</p>:
     <ul className={styles.entries}>{entries.map(entry=><li key={entry.id+':'+entry.occurrenceDate}>
      <div>
       <strong>{entry.title}</strong>
       <div className={styles.meta}><Mark kind={entry.kind}/>{labels[entry.kind]}<span aria-hidden="true">·</span><time dateTime={entry.date}>{dayNames.format(new Date(entry.date))}</time></div>
       {entry.comment&&<p className={styles.comment}>{entry.comment}</p>}
      </div>
      <strong className={entry.kind==='outflow'?styles.outflow:styles.inflow}>{entry.kind==='outflow'?'−':'+'}{formatMoney(entry.amountMinor)}</strong>
      <div className={styles.actions}>
       <button type="button" className={common.button} disabled={disabled||saving||loading} onClick={e=>edit(entry,e.currentTarget)} aria-label={'Изменить '+entry.title}>Изменить</button>
       <button type="button" className={common.button} disabled={disabled||saving||loading} onClick={e=>open({kind:'delete',entry,scope:'single'},e.currentTarget)} aria-label={'Удалить '+entry.title}>Удалить</button>
      </div>
     </li>)}</ul>)}
   </section>
  </div>
 </div>;
}
