// Fixed local synthetic pilot. The only task is held by the server, not
// encoded in browser data, a URL query, storage, or a request parameter.
const entry='/__test/cashneuro/exact-archive-pilot';
const runPath=entry+'/run', statePath=entry+'/state';
export const archivePilotUnavailable='Сохранённый расчёт недоступен.';
const fresh='Результат подтверждён.';
const idle='Результат ещё не проверен.';
const busy='Проверяем результат…';
const verified='current_verified';
const hasNoStore=headers=>{
 const raw=typeof headers?.get==='function'?headers.get('cache-control'):null;
 return typeof raw==='string'&&raw.split(',').some(x=>x.trim().toLowerCase()==='no-store');
};
const plain=(x)=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const textEncoder=new TextEncoder();
const jsonNoStore=(responseStatus,headers)=>responseStatus===200&&hasNoStore(headers)&&
 headers.get('content-type')?.split(';')[0]==='application/json';

export function acceptsArchivePilotCompletion(responseStatus,headers,body){
 if(!jsonNoStore(responseStatus,headers)||!plain(body)||Reflect.ownKeys(body).length!==1)return false;
 const s=Object.getOwnPropertyDescriptor(body,'status');
 return !!s?.enumerable&&s.value==='completed';
}

/** Only a current verified native response can disclose text. The fixed
 * unavailable client copy is never taken from an unverified response. */
export function readArchivePilotState(responseStatus,headers,body){
 if(!jsonNoStore(responseStatus,headers)||!plain(body)||Reflect.ownKeys(body).length!==2)return null;
 const s=Object.getOwnPropertyDescriptor(body,'status'),t=Object.getOwnPropertyDescriptor(body,'text');
 if(!s?.enumerable||!t?.enumerable||s.value!==verified||typeof t.value!=='string')return null;
 const text=t.value;
 if(!text.trim()||textEncoder.encode(text).byteLength>32_768||
  /[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|[a-f0-9]{64}/iu.test(text)||
  /[\p{Cf}\p{Cc}]/u.test(text.replaceAll('\n','')))return null;
 return text;
}

/** Presentation tickets have no server authority. They only ensure that
 * an old completed fetch cannot re-show a cleared/withdrawn browser value. */
export function createArchivePilotReadback(show){
 let ticket=null;
 const change=(state,notice,text=null)=>show(Object.freeze({state,notice,text}));
 return Object.freeze({
  begin(){ticket=Object.freeze({});change('checking',busy);return ticket;},
  clear(){ticket=null;change('idle',idle);},
  hold(expected){
   if(ticket===null||ticket!==expected)return false;
   ticket=null;change('unavailable',archivePilotUnavailable);return true;
  },
  publish(expected,responseStatus,headers,body){
   if(ticket===null||ticket!==expected)return false;
   const text=readArchivePilotState(responseStatus,headers,body);
   ticket=null;
   if(text===null){change('unavailable',archivePilotUnavailable);return false;}
   change('current_verified',fresh,text);return true;
  },
 });
}

function installArchivePilot(document,view){
 const run=document.getElementById('pilot-run'),read=document.getElementById('pilot-read');
 const status=document.getElementById('pilot-status'),result=document.getElementById('pilot-result');
 if(!run||!read||!status||!result)return;
 const readback=createArchivePilotReadback(({state,notice,text})=>{
  result.replaceChildren();
  result.hidden=true;
  status.textContent=notice;
  if(state==='current_verified'&&text!==null){
   for(const line of text.split('\n')){
    const p=document.createElement('p');p.textContent=line;result.append(p);
   }
   result.hidden=false;
  }
  run.disabled=state==='checking';read.disabled=state==='checking';
 });
 let active;
 const post=(path,signal)=>view.fetch(path,{method:'POST',mode:'same-origin',credentials:'same-origin',
  cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:'{}',signal});
 const invalidate=()=>{
  active?.abort();active=undefined;readback.clear();
 };
 async function check(shouldRun){
  active?.abort();const controller=new AbortController();active=controller;
  const submitted=readback.begin();
  try{
   if(shouldRun){
    const run=await post(runPath,controller.signal);
    // The trigger has no answer. Only a separate verified state read
    // under the same authenticated browser session can disclose text.
    if(!jsonNoStore(run.status,run.headers)||!acceptsArchivePilotCompletion(run.status,run.headers,await run.json())){
     readback.hold(submitted);return;
    }
   }
   if(controller.signal.aborted)return;
   const state=await post(statePath,controller.signal);
   if(!jsonNoStore(state.status,state.headers)){
    readback.hold(submitted);return;
   }
   const data=await state.json();
   if(!controller.signal.aborted)readback.publish(submitted,state.status,state.headers,data);
  }catch{if(!controller.signal.aborted)readback.hold(submitted);}
  finally{if(active===controller)active=undefined;}
 }
 run.addEventListener('click',()=>void check(true));
 read.addEventListener('click',()=>void check(false));
 view.addEventListener('pagehide',invalidate);
 view.addEventListener('pageshow',event=>{if(event.persisted)invalidate();});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)invalidate();});
 // Loading/reopening a page alone never posts anything; no persisted data.
 readback.clear();
}
if(typeof window!=='undefined'&&typeof document!=='undefined')installArchivePilot(document,window);
