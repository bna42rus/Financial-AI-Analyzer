/**
 * Compiled test-only presentation. The stock Finance app does not import it.
 * The private endpoint authorizes and reads the real signed result; this
 * page does not create a mock reply, cache the result, or rehydrate a plan.
 */
import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import styles from '../src/Analyzer.module.css';
import type {TaskReply} from '../src/analyzer-task-reply';

const testWrite='/__test/cashneuro/scoped-compound/write',testRead='/__test/cashneuro/scoped-compound/read';
const requestFromLocation=()=>{
 const url=new URL(location.href),p=url.searchParams;
 const stock=location.origin,raw=p.get('fixture');
 if(!raw||url.hostname!=='127.0.0.1'||url.protocol!=='http:')throw Error('TEST_VIEW_ADDRESS_DENIED');
 const fixture=new URL(raw);
 if(fixture.protocol!=='http:'||fixture.hostname!=='127.0.0.1'||fixture.origin!==raw||
    fixture.origin===stock||Number(fixture.port)<1024||Number(fixture.port)>65535)throw Error('TEST_VIEW_ADDRESS_DENIED');
 const id=p.get('id'),chatId=p.get('chatId'),chatEpoch=p.get('chatEpoch'),generation=p.get('generation'),mode=p.get('mode');
 if(!id||!chatId||!chatEpoch||!generation||![id,chatId,chatEpoch,generation].every(x=>x.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(x))||
    mode!=='write'&&mode!=='read')throw Error('TEST_VIEW_SCOPE_DENIED');
 return {origin:fixture.origin,mode,request:{id,chatId,chatEpoch,generation}};
};
const scope=requestFromLocation();
type Result=Readonly<{text:string;replayed:boolean}>;
class Denied extends Error{
 constructor(readonly code:'AUTH_REQUIRED'|'NOT_FOUND'|null){super('TEST_VIEW_WITHHELD');}
}
function accepted(reply:TaskReply,before:boolean):Result{
 if(reply?.id!==scope.request.id||reply.answer?.mode!=='ai'||reply.answer.generation!==scope.request.generation||
    typeof reply.answer.text!=='string'||!reply.answer.text.trim())throw Error('TEST_VIEW_RESULT_DENIED');
 const r=reply.result as {version?:unknown;status?:unknown;planDigest?:unknown;replayed?:unknown;historical?:unknown;understandingCalls?:unknown;asOfRevision?:unknown};
 if(!r||r.version!=='cashneuro-recognition-checkpoint/1'||r.status!=='ok'||r.historical!==false||
    typeof r.planDigest!=='string'||!/^[a-f0-9]{64}$/u.test(r.planDigest)||r.asOfRevision!==reply.answer.revision||
    r.replayed!==!before||r.understandingCalls!==(before?1:0))throw Error('TEST_VIEW_RESULT_DENIED');
 return {text:reply.answer.text,replayed:!before};
}
async function request<T>(path:string,body:object,signal?:AbortSignal):Promise<T>{
 const reply=await fetch(scope.origin+path,{method:'POST',credentials:'include',cache:'no-store',
  headers:{'content-type':'application/json'},body:JSON.stringify(body),signal});
 if(!/(?:^|[, ])no-store(?:$|[, ])/u.test(reply.headers.get('cache-control')??''))throw new Denied(null);
 const json:unknown=await reply.json();
 if(!reply.ok){
  const closed=!!json&&typeof json==='object'&&Object.getPrototypeOf(json)===Object.prototype&&Object.keys(json).length===1&&Object.hasOwn(json,'code');
  const code=closed?(json as {code:unknown}).code:null;
  throw new Denied(reply.status===401&&code==='AUTH_REQUIRED'?'AUTH_REQUIRED':reply.status===404&&code==='NOT_FOUND'?'NOT_FOUND':null);
 }
 return json as T;
}
function View(){
 const [question,setQuestion]=useState(''),[result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(scope.mode==='read'),[blocked,setBlocked]=useState(false);
 const [mode,setMode]=useState(scope.mode);
 const [denial,setDenial]=useState<Denied['code']>(null);
 useEffect(()=>{
  if(scope.mode!=='read')return;
  const controller=new AbortController();
  void (async()=>{
   try{
    const received=await request<{reply:TaskReply;presentation:{version:string;text:string;answer:{sections:{kind:string}[]}}}>(testRead,scope.request,controller.signal);
    const visible=accepted(received.reply,false),p=received.presentation;
    if(p?.version!=='cashneuro-recognition-scoped-compound-staged-presentation/1'||p.text!==visible.text||
       p.answer?.sections.length!==2||p.answer.sections[0]?.kind!=='certified_ledger_total'||
       p.answer.sections[1]?.kind!=='public_catalog_definition')throw Error('TEST_VIEW_RESULT_DENIED');
    if(!controller.signal.aborted)setResult(visible);
   }catch(error){if(!controller.signal.aborted){setResult(null);setBlocked(true);setDenial(error instanceof Denied?error.code:null);}}
   finally{if(!controller.signal.aborted)setBusy(false);}
  })();
  return ()=>controller.abort();
 },[]);
 async function submit(){
  if(mode!=='write'||busy||!question.trim())return;
  setBusy(true);setBlocked(false);setDenial(null);setResult(null);
  try{
   const committed=await request<TaskReply>(testWrite,{...scope.request,globalRevision:0,text:question});
   const visible=accepted(committed,true);
   const target=new URL(location.href);target.searchParams.set('mode','read');history.replaceState(null,'',target);
   setMode('read');setResult(visible);
  }catch(error){setBlocked(true);setDenial(error instanceof Denied?error.code:null);setMode('read');}
  finally{setBusy(false);}
 }
 return <main aria-label="Изолированная проверка CashNeuro" style={{maxWidth:'44rem',margin:'1rem auto',padding:'0 1rem'}}>
  <h1>Проверочный контур</h1>
  {mode==='write'&&<form onSubmit={event=>{event.preventDefault();void submit();}}>
   <label htmlFor="question">Проверочный вопрос</label>
   <textarea id="question" value={question} onChange={event=>setQuestion(event.target.value)} />
   <button type="submit" disabled={busy||!question.trim()}>Выполнить проверку</button>
  </form>}
  {busy&&<p role="status">Получаем проверенный ответ…</p>}
  {blocked&&<p role="alert" data-denial={denial??undefined}>Ответ недоступен для этой сессии или области.</p>}
  {result&&<article className={styles.answer} aria-label="Подписанный ответ">
   <h2>{result.replayed?'Сохранённый ответ':'Новый ответ'}</h2>
   <p style={{whiteSpace:'pre-line'}}>{result.text}</p>
  </article>}
 </main>;
}
createRoot(document.getElementById('root')!).render(<View/>);
