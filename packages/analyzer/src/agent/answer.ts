import {factDisplay} from '../fact-display.ts';
import type {AmountPart} from './facts.ts';
import type {AgentAction} from './contracts.ts';
import {agentVersion} from './contracts.ts';
import type {AgentBasis,AgentFact,AgentFacts} from './facts.ts';
import type {SourceBook} from './reference.ts';
export type AdviceBlock={kind:'conclusion'|'explanation'|'recommendation'|'limitation';text:string};
export type AgentAdvice={version:typeof agentVersion;status:'complete'|'partial'|'clarify'|'unavailable';blocks:AdviceBlock[];
 sources:{title:string;url:string;retrievedAt:string;publishedDate?:string}[];nextSteps:string[];unresolved:string[]};
export type AgentMemo={version:typeof agentVersion;requestId:string;question:string;answer:string;date:string;dataRevision:string;accessRevision:string;globalRevision:number;
 status:AgentAdvice['status'];rootQuestion?:string;scopeHash?:string;facts?:AgentFact[];citations?:ReturnType<SourceBook['get']>[];field?:string;known:{field:string;value:string;unit:string;quote:string}[]};
export type AgentTurnResult={advice:true;replayed:boolean;historical:boolean;understandingCalls:number;asOfRevision:string}&(
 {status:'completed';outcome:{kind:'agent_answer';requestId:string}}|{status:'ambiguous'|'partial'|'unavailable';code:string});
export function describeParts(f:AgentFact){
 const row=(p:AmountPart):string=>p.label+' — '+factDisplay(p.value,'money')+(p.parts?.length?' (в том числе '+p.parts.map(row).join('; ')+')':'');
 return f.parts?.length?'Разбивка '+f.display+': '+f.parts.map(row).join('; ')+'.':undefined;
}
export function renderAdvice(a:Extract<AgentAction,{kind:'finish'}>,basis:AgentBasis,facts:AgentFacts,book:SourceBook):AgentAdvice{
 if(!a.blocks.some(b=>b.kind==='conclusion'))throw new TypeError('AGENT_CONCLUSION_MISSING');
 const used=new Map<string,AgentFact>();
 const blocks=a.blocks.map(b=>({kind:b.kind,text:b.segments.map((seg,i,segments)=>{
  if('text'in seg){
   const prev=segments[i-1];if(!prev||!('factRef'in prev))return seg.text;
   const f=facts.get(basis,prev.factRef),unit=f.unit==='money'?'₽':f.unit==='percent'?'%':null;
   // Deterministic display-only normalization, never replace/reinterpret a number.
   return unit&&f.display.endsWith(unit)?seg.text.replace(new RegExp('^\\s*'+unit+'(?=\\s|[.,;:!?)]|$)','u'),''):seg.text;
  }const f=facts.get(basis,seg.factRef);used.set(f.ref,f);return f.display;
 }).join('').trim()}));
 for(const f of used.values()){const line=describeParts(f);if(line)blocks.push({kind:'explanation',text:line});}
 if(blocks.some(b=>!b.text))throw new TypeError('AGENT_EMPTY_ANSWER');
 // Carry the actual hypothetical inputs and source dates through derived
 // results. Do not hide a chosen rate behind a generic “not guaranteed”.
 for(const f of used.values())for(const ref of f.dependencies)if(!used.has(ref))used.set(ref,facts.get(basis,ref));
 const assumptions=[...used.values()].filter(f=>f.sourceKind==='assumption'||f.sourceKind==='public'&&f.coverage==='conditional');
 if(assumptions.length)blocks.push({kind:'limitation',text:'Условия сценария: '+assumptions.slice(0,6).map(f=>f.label+' — '+f.display).join('; ')+'.'});
 const ids=new Set(a.sourceRefs);for(const f of used.values())for(const s of f.sourceRefs)ids.add(s);
 const sources=[...ids].map(ref=>{const {ref:_ref,...s}=book.get(basis,ref);return s;});
 const conditional=[...used.values()].some(f=>f.coverage==='conditional'),partial=[...used.values()].some(f=>f.coverage==='partial'||f.coverage==='unknown');
 if(conditional)blocks.push({kind:'limitation',text:'Это сценарий при указанных условиях, а не гарантированный результат.'});
 if(partial)blocks.push({kind:'limitation',text:'Расчёт опирается на доступные записи. Полнота данных не подтверждена.'});
 return {version:agentVersion,status:partial||a.unresolved.length?'partial':'complete',blocks,sources,nextSteps:a.nextSteps,unresolved:a.unresolved};
}
export function adviceText(v:AgentAdvice){return [...v.blocks.map(b=>b.text),...v.unresolved,...v.nextSteps].filter(Boolean).join('\n\n');}
