import {useNotices} from '../../web/src/Notifications';
import {createContext,useContext,useEffect,useState,useCallback,useRef} from 'react';
import {api,ApiError} from '../../web/src/server-client';
import {deviceZone,timezoneLabel} from '../../web/src/InterfaceSettings';

export type AdminLocation={tab:string;id?:string;search?:string};
export const adminTabs=['users','requests','payments','tariffs','invitations','deliveries','history','analyzer','maintenance','account'];
export function readAdminLocation():AdminLocation{
 const [raw,query]=location.hash.slice(1).split('?'),params=new URLSearchParams(query);
 const tab=raw==='manual'?'users':raw==='renewals'?'requests':adminTabs.includes(raw??'')?raw!:'users';
 return {tab,id:params.get('id')??undefined,search:params.get('search')??undefined};
}
export function adminLink(tab:string,query?:{id?:string;search?:string}){
 const params=new URLSearchParams();
 if(query?.id)params.set('id',query.id);
 if(query?.search)params.set('search',query.search);
 return '#'+tab+(params.size?'?'+params:'');
}
const Timezone=createContext('device');
export const AdminTimezoneProvider=Timezone.Provider;
export function useAdminTime(){
 const preference=useContext(Timezone),zone=preference==='device'?deviceZone():preference;
 return {zone,label:timezoneLabel(zone),format:(value:string|null|undefined)=>value?new Intl.DateTimeFormat('ru-RU',{
  timeZone:zone,day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'
 }).format(new Date(value)):'—'};
}
function dateParts(timestamp:number,zone:string){
 const entries=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(timestamp));
 return Object.fromEntries(entries.map(part=>[part.type,part.value]));
}
export function localAdminDate(timestamp:number,zone:string){
 const p=dateParts(timestamp,zone);
 return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
}
export function parseAdminDate(value:string,zone:string){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))throw Error('Укажите дату и время до минуты.');
 const target=Date.parse(value+':00Z');
 if(!Number.isFinite(target)||new Date(target).toISOString().slice(0,16)!==value)throw Error('Проверьте дату и время.');
 const offsets=new Set([-2,0,2].map(days=>{
  const sample=target+days*86400000;
  return Date.parse(localAdminDate(sample,zone)+':00Z')-sample;
 }));
 const possible=[...offsets].map(offset=>target-offset).filter(timestamp=>localAdminDate(timestamp,zone)===value);
 if(possible.length!==1)throw Error(possible.length?'В выбранной зоне это время повторяется при переводе часов. Выберите другое время.':'Такого времени в выбранной зоне нет. Проверьте перевод часов.');
 return new Date(possible[0]!).toISOString();
}
// Memory only, owned by a single authenticated admin workspace. Never cache
// credentials, capability tokens, account-security screens or mutation replies.
export class AdminReadCache {
 private rows=new Map<string,{value:unknown;at:number}>();
 epoch=0;
 clear(){this.epoch++;this.rows.clear();}
 get<T>(key:string){const row=this.rows.get(key);if(!row||Date.now()-row.at>60_000)return null;return row.value as T;}
 put(key:string,value:unknown){this.rows.delete(key);if(this.rows.size>=24)this.rows.delete(this.rows.keys().next().value!);this.rows.set(key,{value,at:Date.now()});}
}
const AdminCache=createContext<AdminReadCache|null>(null);
export const AdminCacheProvider=AdminCache.Provider;
const firstPages=new Set(['/control/accesses','/control/workspace-requests','/control/access-checkouts','/control/commerce-catalog','/control/workspace-invitations','/control/deliveries','/control/history','/control/maintenance','/control/analyzer-diagnostics','/control/analyzer-sources']);
export function useAdminData<T>(endpoint:string,refresh:number,body?:Record<string,unknown>,delay=0){
 const scope=useContext(AdminCache),cache=firstPages.has(endpoint.split('?')[0]!)?scope:null;
 const serialized=JSON.stringify(body),key=endpoint+':'+(serialized??'');
 type State={key:string;value:T|null;error:string;pending:boolean};
 const initial=():State=>({key,value:cache?.get<T>(key)??null,error:'',pending:true});
 const [state,setState]=useState<State>(initial),[retry,setRetry]=useState(0);
 const current=state.key===key?state:initial();
 const serial=useRef(0);
 const reload=useCallback(()=>setRetry(n=>n+1),[]);
 useEffect(()=>{
  const controller=new AbortController(),n=++serial.current,epoch=cache?.epoch;
  setState(prev=>prev.key===key?{...prev,pending:true,error:''}:initial());
  const read=()=>void api<T>(endpoint,serialized===undefined?undefined:JSON.parse(serialized),controller.signal).then(result=>{
   if(controller.signal.aborted||n!==serial.current)return;
   if(cache&&cache.epoch!==epoch){reload();return;}
   cache?.put(key,result);setState({key,value:result,error:'',pending:false});
  }).catch(e=>{if(controller.signal.aborted||n!==serial.current)return;
   const denied=e instanceof ApiError&&['AUTH_REQUIRED','TOTP_REQUIRED','ADMIN_REQUIRED','FORBIDDEN'].includes(e.code);
   if(denied){cache?.clear();window.dispatchEvent(new Event('cashneuro-admin-access-lost'));}
   setState({key,value:null,error:e instanceof Error?e.message:'Не удалось загрузить данные.',pending:false});
  });
  const timer=delay?setTimeout(read,delay):null;if(timer===null)read();
  return()=>{controller.abort();if(timer!==null)clearTimeout(timer);};
 },[key,endpoint,serialized,refresh,retry,cache,delay,reload]);
 function setData(value:T|null|((previous:T|null)=>T|null)){
  ++serial.current;
  setState(prev=>({key,value:typeof value==='function'?(value as (s:T|null)=>T|null)(prev.key===key?prev.value:null):value,error:'',pending:false}));
 }
 return {data:current.value,setData,error:current.error,loading:current.pending&&current.value===null,validating:current.pending,reload};
}

export function useAdminNotice(){
 const notices=useNotices();
 return (title:string)=>notices?.push({id:crypto.randomUUID(),title,duration:15000});
}
