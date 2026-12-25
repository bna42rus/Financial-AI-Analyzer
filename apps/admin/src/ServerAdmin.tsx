import {ServerMaintenance} from './ServerMaintenance';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Users,ClipboardList,CreditCard,Tag,MailPlus,Mail,History,RefreshCw,UserRound,Wrench,Activity} from 'lucide-react';
import {OperationDialog} from '../../web/src/OperationDialog';
import {Notifications} from '../../web/src/Notifications';
import {LegalFooter} from '../../web/src/LegalPages';
import {Brand} from '../../web/src/Brand';
import {ServerAuth} from '../../web/src/ServerAuth';
import {useNewPasswordFields} from '../../web/src/NewPasswordFields';
import {SignOutConfirmation} from '../../web/src/SignOutConfirmation';
import {api,ApiError,readLink} from '../../web/src/server-client';
import type {Session} from '../../web/src/server-client';
import {ServerAnalyzerDiagnostics} from './ServerAnalyzerDiagnostics';
import {ServerAdminHistory} from './ServerAdminHistory';
import {ServerCheckoutQueue} from './ServerCheckoutQueue';
import {ServerCommerceCatalog} from './ServerCommerceCatalog';
import {ServerManualAccess} from './ServerManualAccess';
import {ServerDeliveries} from './ServerDeliveries';
import {ServerRequests,initialRequestFilters} from './ServerRequests';
import {ServerInvitations} from './ServerInvitations';
import {ServerAdminAccount} from './ServerAdminAccount';
import {AdminCacheProvider,AdminReadCache,AdminTimezoneProvider,adminLink,readAdminLocation} from './admin-view';
import styles from '../../web/src/ServerAccess.module.css';
import common from '../../web/src/App.module.css';
import shell from './ServerAdmin.module.css';

const initialLink=readLink();
const sections=[
 {id:'users',name:'Пользователи и доступ',Icon:Users},{id:'requests',name:'Заявки',Icon:ClipboardList},
 {id:'payments',name:'Платежи',Icon:CreditCard},{id:'invitations',name:'Приглашения',Icon:MailPlus},
 {id:'tariffs',name:'Тарифы',Icon:Tag},{id:'deliveries',name:'Письма',Icon:Mail},{id:'history',name:'История',Icon:History},{id:'analyzer',name:'Анализатор',Icon:Activity},{id:'maintenance',name:'Техработы',Icon:Wrench}
];
export function ServerAdmin(){return <Notifications><AdminWorkspace/></Notifications>;}
function AdminWorkspace(){
 const newPassword=useNewPasswordFields();
 const [session,setSession]=useState<Session|null>(null),[loaded,setLoaded]=useState(false),[route,setRoute]=useState(readAdminLocation);
 const [sessionFailure,setSessionFailure]=useState(''),[sessionAttempt,setSessionAttempt]=useState(0);
 const [refresh,setRefresh]=useState(0),[timezone,setTimezone]=useState('device'),[codes,setCodes]=useState<string[]>([]);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[resetDone,setResetDone]=useState(false),[exit,setExit]=useState(false),[accountOpen,setAccountOpen]=useState(location.hash==='#account');
 const main=useRef<HTMLElement>(null);
 const [requestFilters,setRequestFilters]=useState(initialRequestFilters);
 const signedIn=session?.scope==='admin';
 const cache=useMemo(()=>new AdminReadCache(),[session]);
 const invalidate=()=>{cache.clear();setSession(null);setAccountOpen(false);setExit(false);setCodes([]);setRequestFilters(initialRequestFilters);setLoaded(false);setSessionAttempt(n=>n+1);};
 useEffect(()=>{
  const write=()=>cache.clear(),storage=(e:StorageEvent)=>{if(e.key==='cashneuro-admin-auth')invalidate();},revoked=()=>{if(signedIn)invalidate();};
  const restored=(e:PageTransitionEvent)=>{if(e.persisted)invalidate();};window.addEventListener('pageshow',restored);
  window.addEventListener('cashneuro-admin-write',write);window.addEventListener('storage',storage);window.addEventListener('cashneuro-admin-access-lost',revoked);
  return()=>{cache.clear();window.removeEventListener('pageshow',restored);window.removeEventListener('storage',storage);window.removeEventListener('cashneuro-admin-write',write);window.removeEventListener('cashneuro-admin-access-lost',revoked);};
 },[cache,signedIn]);
 function authChanged(){try{localStorage.setItem('cashneuro-admin-auth',crypto.randomUUID());}catch{/* no storage available */}}
 const tab=route.tab==='account'?'users':route.tab;
 useEffect(()=>{
  const container=main.current;if(!container||!route.id)return;
  const reveal=()=>{const row=container.querySelector('[data-highlight=true]');if(!row)return;observer.disconnect();row.scrollIntoView({block:'nearest'});};
  const observer=new MutationObserver(reveal);observer.observe(container,{childList:true,subtree:true,attributes:true,attributeFilter:['data-highlight']});
  reveal();return()=>observer.disconnect();
 },[route.id,tab,signedIn]);
 useEffect(()=>{
  const controller=new AbortController();
  void api<Session>('/session',undefined,controller.signal).then(s=>{if(!controller.signal.aborted){setSession(s);setSessionFailure('');}})
   .catch(e=>{if(!controller.signal.aborted&&(!(e instanceof ApiError)||!['AUTH_REQUIRED','TOTP_REQUIRED'].includes(e.code)))setSessionFailure(e instanceof Error?e.message:'Не удалось проверить вход.');})
   .finally(()=>{if(!controller.signal.aborted)setLoaded(true);});
  return()=>controller.abort();
 },[sessionAttempt]);
 useEffect(()=>{const update=()=>setRoute(readAdminLocation());window.addEventListener('hashchange',update);return()=>window.removeEventListener('hashchange',update);},[]);
 useEffect(()=>{if(!signedIn)return;const controller=new AbortController();
  void api<{timezone:string}>('/control/admin-preferences',undefined,controller.signal).then(r=>{if(!controller.signal.aborted)setTimezone(r.timezone);}).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
  return()=>controller.abort();
 },[signedIn]);
 async function authenticated(next?:string[]){setSession(await api<Session>('/session'));authChanged();if(next)setCodes(next);}
 async function run(work:()=>Promise<void>){
  if(busy)return;setBusy(true);setError('');try{await work();}catch(e){setError(e instanceof Error?e.message:'Не удалось выполнить действие.');}finally{setBusy(false);}
 }
 return <AdminTimezoneProvider value={timezone}><div className={styles.page+' '+styles.entryPage+' '+shell.page} data-admin-shell={signedIn?"workspace":"entry"}>
 <header className={shell.header+(!signedIn?' '+styles.header:'')}>
  <div className={shell.headerBar}><Brand/>
   {signedIn&&<div className={shell.headerActions}>
    <button className={common.iconButton} aria-label="Обновить данные" title="Обновить данные" onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={18}/></button>
    <button className={common.button} type="button" aria-label="Аккаунт" title="Аккаунт" onClick={()=>setAccountOpen(true)}><UserRound size={17}/><span className={shell.accountLabel}>Аккаунт</span></button>
   </div>}
  </div>
  {signedIn&&<nav className={shell.nav} aria-label="Разделы админки">{sections.map(({id,name,Icon})=><a key={id} href={adminLink(id)} aria-current={tab===id?'page':undefined}><Icon size={17}/>{name}</a>)}</nav>}
 </header>
 {error&&<p role="alert" className={styles.error}>{error}</p>}
 {!signedIn&&<div className={styles.entryContent}>{!loaded?<p role="status">Проверяем сессию…</p>:sessionFailure?<section className={styles.card}><h1>Не удалось проверить вход</h1><p role="alert">{sessionFailure}</p><button className={styles.primary} onClick={()=>{setLoaded(false);setSessionFailure('');setSessionAttempt(n=>n+1);}}>Повторить проверку</button></section>:initialLink.kind==='reset'&&!resetDone?<section className={styles.card}><h1>Новый пароль администратора</h1>
 <form onSubmit={e=>{e.preventDefault();const password=newPassword.read(new FormData(e.currentTarget));if(password===null)return;void run(async()=>{await api('/security/reset',{token:initialLink.token,newPassword:password});setResetDone(true);setSession(null);});}}>
 {newPassword.fields}<button className={styles.primary} disabled={busy||!initialLink.token}>Сохранить пароль</button></form></section>:!session?
 <main className={styles.landing+' '+shell.entry}><div><p className={styles.eyebrow}>Для администраторов</p><h1>Панель управления CashNeuro</h1><p>Управляйте доступом пользователей, заявками и платежами.</p></div><ServerAuth control onAuthenticated={authenticated}/></main>:
 <ServerAuth key={session.scope} control enrollment onAuthenticated={authenticated}/>}</div>}
 {signedIn&&<AdminCacheProvider value={cache}>
 {codes.length>0&&<section className={styles.card}><h2>Сохраните резервные коды</h2><p>Коды показываются один раз. Для восстановления потребуется текущий пароль и один неиспользованный код.</p><pre className={styles.codes}>{codes.join('\n')}</pre><button className={styles.secondary} onClick={()=>setCodes([])}>Коды сохранены</button></section>}
 <main className={shell.main} ref={main}><h1>{sections.find(s=>s.id===tab)?.name}</h1>
  {tab==='users'&&<ServerManualAccess refresh={refresh} target={route.id}/>}
  {tab==='requests'&&<ServerRequests refresh={refresh} target={route.id} initialSearch={route.search} filters={requestFilters} onFilters={setRequestFilters}/>}
  {tab==='payments'&&<ServerCheckoutQueue refresh={refresh} target={route.id} initialSearch={route.search}/>}
  {tab==='tariffs'&&<ServerCommerceCatalog refresh={refresh}/>}
  {tab==='invitations'&&<ServerInvitations refresh={refresh} target={route.id}/>}
  {tab==='deliveries'&&<ServerDeliveries refresh={refresh} target={route.id}/>}
  {tab==='analyzer'&&<ServerAnalyzerDiagnostics refresh={refresh}/>}
  {tab==='maintenance'&&<ServerMaintenance refresh={refresh}/>}
  {tab==='history'&&<ServerAdminHistory refresh={refresh} initialSearch={route.search}/>}
 </main>
 {accountOpen&&<OperationDialog title="Аккаунт" onClose={()=>setAccountOpen(false)} footer={<><button className={common.button} disabled={busy} onClick={()=>{setAccountOpen(false);setExit(true);}}>Выйти</button><button className={common.button} onClick={()=>setAccountOpen(false)}>Готово</button></>}><ServerAdminAccount email={session.email??''} timezone={timezone} onTimezone={setTimezone}/></OperationDialog>}
 </AdminCacheProvider>}
 {exit&&<SignOutConfirmation busy={busy} onClose={()=>setExit(false)} onConfirm={()=>{setExit(false);void run(async()=>{await api('/auth/sign-out',{});cache.clear();authChanged();setSession(null);setAccountOpen(false);setCodes([]);setRequestFilters(initialRequestFilters);});}}/>}
 <LegalFooter origin={import.meta.env.VITE_FINANCE_ORIGIN}/></div></AdminTimezoneProvider>;
}
