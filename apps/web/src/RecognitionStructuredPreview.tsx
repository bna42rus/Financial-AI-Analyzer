import {useEffect,useRef,useState} from 'react';
import {recognitionStructuredCatalogueAnswerVersion,type Message} from '../../../packages/analyzer/src/types';
import {api} from './server-client';
import type {FinancePreview} from './finance-client';
import base from './App.module.css';
import own from './ServerAnalyzer.module.css';

type Workspace={generation:string;revision:string};
export function isCurrentStructuredPreview(message:Message,workspace:Workspace,verifiedReload:boolean){
 const m=message as Message&{recognitionDisplay?:{kind?:string;generation?:string;observedRevision?:string}};
 const a=m.answer,marker=a.recognitionStructuredPreview,p=a.proposal,display=m.recognitionDisplay;
 return verifiedReload&&marker?.version===recognitionStructuredCatalogueAnswerVersion&&marker.mode==='preview_only'&&
  Object.keys(marker).length===2&&a.mode==='deterministic'&&a.generation===workspace.generation&&a.revision===workspace.revision&&
  display?.kind==='current_verified'&&display.generation===workspace.generation&&display.observedRevision===workspace.revision&&
  m.actionId===null&&m.outcome==null&&p?.version==='cashneuro-change-proposal/1'&&p.sourceAnswerId===null&&
  typeof p.title==='string'&&Array.isArray(p.description)&&p.description.every(x=>typeof x==='string');
}
/** A structured C10 proposal is not the legacy WorkspaceCommand action UI.
 * This component can request a genuine preview, never adopt or apply it. */
export function RecognitionStructuredPreview({message,workspace,verifiedReload,disabled}:{message:Message;workspace:Workspace;verifiedReload:boolean;disabled:boolean}){
 const actionId=useRef<string|null>(null),turn=useRef(0),[busy,setBusy]=useState(false),[count,setCount]=useState<number|null>(null),[error,setError]=useState('');
 const current=isCurrentStructuredPreview(message,workspace,verifiedReload);
 useEffect(()=>{turn.current++;actionId.current=null;setCount(null);setBusy(false);setError('');return()=>{turn.current++;};},[message.id,workspace.generation,workspace.revision,current]);
 async function inspect(){
  if(!current||disabled||busy||!message.answer.proposal)return;
  const id=actionId.current??crypto.randomUUID();actionId.current=id;const generation=++turn.current;setBusy(true);setError('');
  try{
   const r=await api<FinancePreview&{generation:string;requiresConfirmation?:boolean;recognitionPreviewOnly?:boolean}>('/finance/analyzer-propose',
    {actionId:id,tool:{name:'finance_action',answerId:message.id,intent:message.answer.proposal.intent}});
   if(generation!==turn.current)return;
   if(r.status!=='previewed'||!(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu.test(r.actionId))||r.generation!==workspace.generation||r.requiresConfirmation!==true||r.recognitionPreviewOnly!==true||
    !Array.isArray(r.impact?.affectedOperationIds))throw new Error('STRUCTURED_PREVIEW_UNAVAILABLE');
   actionId.current=r.actionId;setCount(new Set(r.impact.affectedOperationIds).size);
  }catch{if(generation===turn.current)setError('Не удалось проверить актуальные последствия. Обновите диалог.');}
  finally{if(generation===turn.current)setBusy(false);}
 }
 if(!current)return <p role="status">Для предпросмотра нужна повторная проверка текущих данных.</p>;
 const p=message.answer.proposal!;
 return <section className={own.editor} aria-label="Предварительное предложение">
  <h3>{p.title}</h3><ul>{p.description.map((s,i)=><li key={i}>{s}</li>)}</ul>
  <p role="status">Предпросмотр. Ничего не изменено; применение недоступно.</p>
  <button className={base.button} disabled={disabled||busy} onClick={()=>void inspect()}>{busy?'Проверяем последствия…':'Проверить последствия'}</button>
  {count!==null&&<p role="status">Затрагиваемых финансовых операций: {count}. Данные не изменены.</p>}
  {error&&<p role="status">{error}</p>}
 </section>;
}
