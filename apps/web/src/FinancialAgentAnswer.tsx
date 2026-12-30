import type {AgentAdvice} from '../../../packages/analyzer/src/agent/answer';
import s from './FinancialAgentAnswer.module.css';
const safeUrl=(value:unknown)=>{if(typeof value!=='string'||value.length>1500)return null;try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}};
export function FinancialAgentAnswer({advice,disabled,onStep,options=[]}:{advice:AgentAdvice;disabled:boolean;onStep:(s:string)=>void;options?:{label:string;reply:string}[]}){
 const withoutHeading=(text:string)=>text.replace(/^следующий шаг\s*[:：]\s*/iu,'').trim();const next=[...new Set(advice.nextSteps.map(withoutHeading).filter(Boolean))].filter(s=>!advice.blocks.some(b=>withoutHeading(b.text)===s));const lead=advice.blocks.filter(b=>b.kind==='conclusion'),details=advice.basisNotes??[];
 const outcomes=advice.blocks.filter(b=>b.kind==='explanation');
 const recommendations=advice.blocks.filter(b=>b.kind==='recommendation'),limits=advice.blocks.filter(b=>b.kind==='limitation');
 return <section className={s.root} aria-label="Ответ финансового помощника">
  {lead.map((b,i)=><p key={'c'+i} className={i===0?s.lead:undefined}>{b.text}</p>)}
  {outcomes.map((b,i)=><p key={'f'+i}>{b.text}</p>)}
  {recommendations.map((b,i)=><p key={'r'+i}>{withoutHeading(b.text)}</p>)}
  {limits.map((b,i)=><p className={s.note} key={'l'+i}>{b.text}</p>)}
  {advice.unresolved.map((u,i)=><p className={s.note} key={'u'+i}>{u}</p>)}
  {details.length>0&&<details><summary>На чём основан вывод</summary>{[...new Set(details)].map((s,i)=><p key={i}>{s}</p>)}</details>}
  {advice.sources.length>0&&<details><summary>Источники ({advice.sources.length})</summary><ul>{advice.sources.map((v,i)=>{const href=safeUrl(v.url);return <li key={i}>{href?<a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{v.title}</a>:v.title}<small>Проверено: {v.retrievedAt.slice(0,10)}{v.publishedDate?' · опубликовано: '+v.publishedDate:''}</small></li>;})}</ul></details>}
  {options.length>0&&<div className={s.actions} role="group" aria-label="Варианты ответа">
   {options.slice(0,6).map((v,i)=><button type="button" disabled={disabled} onClick={()=>onStep(v.reply)} key={'o'+i}>{v.label}</button>)}
  </div>}
  {next.map((v,i)=><p key={'n'+i}>{v}</p>)}
 </section>;
}
