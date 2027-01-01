import {factDisplay} from '../fact-display.ts';
import type {AmountPart} from './facts.ts';
import type {AgentAction} from './contracts.ts';
import {agentVersion} from './contracts.ts';
import type {AgentBasis,AgentFact,AgentFacts} from './facts.ts';
import type {SourceBook} from './reference.ts';
export type AdviceBlock={kind:'conclusion'|'explanation'|'recommendation'|'limitation';text:string;prominent?:true};
export type AgentAdvice={version:typeof agentVersion;status:'complete'|'partial'|'clarify'|'unavailable';blocks:AdviceBlock[];
 furtherReading?:{title:string;url:string;retrievedAt:string}[];basisNotes?:string[];sources:{title:string;url:string;retrievedAt:string;publishedDate?:string}[];nextSteps:string[];unresolved:string[]};
export type AgentMemo={scopeNotReusable?:true;version:typeof agentVersion;requestId:string;question:string;answer:string;date:string;dataRevision:string;accessRevision:string;globalRevision:number;
 status:AgentAdvice['status'];publishedParts?:readonly string[];publishedRefs?:readonly string[];topicParent?:string;privateReadsDeclined?:true;privateReadTurnOnly?:true;privateFactsDeclined?:boolean;privateWordsDeclined?:boolean;rootQuestion?:string;scopeHash?:string;periods?:{source:string;period:{from?:string;through?:string}}[];selection?:{label:string;filter:import('../registry.ts').Query['filter']};facts?:AgentFact[];citations?:ReturnType<SourceBook['get']>[];field?:string;known:import('./input-evidence.ts').Known[]};
export type AgentTurnResult={advice:true;replayed:boolean;historical:boolean;understandingCalls:number;asOfRevision:string}&(
 {status:'completed';outcome:{kind:'agent_answer';requestId:string}}|{status:'ambiguous'|'partial'|'unavailable';code:string});
export function describeParts(f:AgentFact){
 const row=(p:AmountPart):string=>p.label+' — '+factDisplay(p.value,'money')+(p.parts?.length?' (в том числе '+p.parts.map(row).join('; ')+')':'');
 return f.parts?.length?'Разбивка '+f.display+': '+f.parts.map(row).join('; ')+'.':undefined;
}
export function renderAdvice(a:Extract<AgentAction,{kind:'finish'}>,basis:AgentBasis,facts:AgentFacts,book:SourceBook,typedCards=false,boundaries:readonly string[]=[],compact=false,renderedParts?:Set<string>):AgentAdvice{
 if(!a.blocks.some(b=>b.kind==='conclusion'))throw new TypeError('AGENT_CONCLUSION_MISSING');
 const used=new Map<string,AgentFact>();
 // Legacy linked references receive a labelled value without replacing their sentence.
 if(typedCards)a={...a,blocks:a.blocks.map(b=>({...b,segments:b.segments.flatMap((s):typeof b.segments=>
  'text'in s?[s]:[{text:facts.get(basis,s.factRef).label+': '},s])}))};
 const described=new Set<string>();
 const routine='Вывод относится к учтённым операциям. Полнота личных данных не подтверждена.';
 const variants=new Set(a.blocks.flatMap(b=>b.segments.flatMap(s=>'factRef'in s?[facts.get(basis,s.factRef).variant]:[])).filter(n=>n!==undefined));
 const blocks=a.blocks.map(b=>({kind:b.kind,text:b.segments.map((seg,i,segments)=>{
  if('text'in seg){
   const prev=segments[i-1];if(!prev||!('factRef'in prev))return seg.text;
   const f=facts.get(basis,prev.factRef),unit=f.unit==='money'?'₽':f.unit==='percent'?'%':null;
   // Deterministic display-only normalization, never replace/reinterpret a number.
   if(seg.text==='.'&&f.display.endsWith('.'))return '';return unit&&f.display.endsWith(unit)?seg.text.replace(new RegExp('^\\s*'+unit+'(?=\\s|[.,;:!?)]|$)','u'),''):seg.text;
  }const f=facts.get(basis,seg.factRef);used.set(f.ref,f);const months=f.extremumMonths?.map(m=>new Intl.DateTimeFormat('ru-RU',{year:'numeric',month:'long',timeZone:'UTC'}).format(new Date(m+'-01T12:00:00Z')).replace(/\s*г\.$/u,''));
  const d=f.display+(months?.length?' ('+months.join(', ')+')':'');return b.kind==='explanation'&&b.segments.length===1?f.label+': '+d:d;
 }).join('').trim()})).map((block,i)=>{
  const rows=a.blocks[i]!.segments.flatMap(v=>'factRef'in v?[facts.get(basis,v.factRef)]:[]);
  const scope=rows.filter(f=>f.sourceKind==='ledger'&&f.scopeLabel&&f.period&&f.unit==='money').map(f=>'Выборка: '+f.scopeLabel+' ('+f.period!.from+' — '+f.period!.through+').');
  for(const name of new Set(scope))described.add(name);
  const variant=rows[0]?.variant;
  return rows.length?{...block,...(variants.size>1&&variant&&rows.every(f=>f.variant===variant)&&block.kind==='explanation'?{text:'Вариант '+variant+' · '+block.text}:{}),prominent:true as const}:block;
 });
 for(const f of used.values()){const line=describeParts(f);if(line){renderedParts?.add(f.ref);blocks.push({kind:'explanation',text:line,...(compact?{prominent:true as const}:{})});}}
 if(blocks.some(b=>!b.text))throw new TypeError('AGENT_EMPTY_ANSWER');
 // Carry the actual hypothetical inputs and source dates through derived
 // results. Do not hide a chosen rate behind a generic “not guaranteed”.
 for(const f of used.values())for(const ref of f.dependencies)if(!used.has(ref))used.set(ref,facts.get(basis,ref));
 const usedAsInputs=new Set([...used.values()].filter(f=>f.sourceKind==='calculation').flatMap(f=>f.dependencies));
 const assumptions=[...used.values()].filter(f=>f.sourceKind==='assumption'||usedAsInputs.has(f.ref)&&f.sourceKind==='public'&&f.coverage==='conditional');
 if(assumptions.length)blocks.push({kind:'limitation',text:'Условия сценария: '+assumptions.slice(0,6).map(f=>f.label+' — '+f.display).join('; ')+'.'});
 const ids=new Set(a.sourceRefs);for(const f of used.values())for(const s of f.sourceRefs)ids.add(s);
 const sources=[...ids].map(ref=>{const {ref:_ref,...s}=book.get(basis,ref);return s;});
 const conditional=[...used.values()].some(f=>f.coverage==='conditional'&&(f.sourceKind!=='public'||usedAsInputs.has(f.ref))),partial=[...used.values()].some(f=>f.coverage==='partial'||f.coverage==='unknown');
 if(compact&&blocks.some(b=>b.text===routine)){if([...used.values()].some(f=>f.sourceKind==='ledger'))described.add(routine);for(let n=blocks.length-1;n>=0;n--)if(blocks[n]!.text===routine&&blocks.length>1)blocks.splice(n,1);}
 const generic='Расчёт по заданным условиям.';
 let scenarioNotice=false;for(let i=0;i<blocks.length;i++)if(blocks[i]!.text===generic){if(assumptions.length||scenarioNotice){blocks.splice(i--,1);}else{scenarioNotice=true;blocks[i]!.kind='limitation';}}
 if(conditional&&!assumptions.length&&!scenarioNotice)blocks.push({kind:'limitation',text:generic});
 if(partial&&!boundaries.includes('partial_not_complete')){
  if(compact&&[...used.values()].every(f=>f.sourceKind==='ledger'&&f.coverage!=='unknown'))described.add(routine);
  else blocks.push({kind:'limitation',text:'Расчёт опирается на доступные записи. Полнота данных не подтверждена.'});
 }
 // Collapse exact repeats emitted by independent typed parts; no semantic censor.
 const seen=new Set<string>();for(let i=0;i<blocks.length;){const key=blocks[i]!.text.trim().replace(/\s+/gu,' ');if(seen.has(key)){blocks.splice(i,1);continue;}seen.add(key);i++;}
 return {version:agentVersion,...(described.size?{basisNotes:[...described]}:{}),status:partial||a.unresolved.length?'partial':'complete',blocks,sources,nextSteps:a.nextSteps,unresolved:a.unresolved};
}
export function adviceText(v:AgentAdvice){return [...new Set([...v.blocks.map(b=>b.text),...v.unresolved,...v.nextSteps].map(s=>s.trim()).filter(Boolean))].join('\n\n');}
