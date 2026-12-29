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
 status:AgentAdvice['status'];rootQuestion?:string;scopeHash?:string;periods?:{source:string;period:{from?:string;through?:string}}[];selection?:{label:string;filter:import('../registry.ts').Query['filter']};facts?:AgentFact[];citations?:ReturnType<SourceBook['get']>[];field?:string;known:import('./input-evidence.ts').Known[]};
export type AgentTurnResult={advice:true;replayed:boolean;historical:boolean;understandingCalls:number;asOfRevision:string}&(
 {status:'completed';outcome:{kind:'agent_answer';requestId:string}}|{status:'ambiguous'|'partial'|'unavailable';code:string});
export function describeParts(f:AgentFact){
 const row=(p:AmountPart):string=>p.label+' — '+factDisplay(p.value,'money')+(p.parts?.length?' (в том числе '+p.parts.map(row).join('; ')+')':'');
 return f.parts?.length?'Разбивка '+f.display+': '+f.parts.map(row).join('; ')+'.':undefined;
}
export function renderAdvice(a:Extract<AgentAction,{kind:'finish'}>,basis:AgentBasis,facts:AgentFacts,book:SourceBook,typedCards=false,boundaries:readonly string[]=[]):AgentAdvice{
 if(!a.blocks.some(b=>b.kind==='conclusion'))throw new TypeError('AGENT_CONCLUSION_MISSING');
 const used=new Map<string,AgentFact>();
 // The writer cannot redefine what a numeral means by putting an issued
 // handle next to the wrong noun. For a quantity-bearing sentence publish
 // its server labels instead. Independent qualitative sentences survive.
 if(typedCards)a={...a,blocks:a.blocks.map(b=>{
   const issued=b.segments.filter(s=>'factRef'in s).map(s=>s.factRef);
   if(!issued.length)return b;
   const body=b.segments.map(s=>'text'in s?s.text:'{'+s.factRef+'}').join('');
   const segments:typeof b.segments=[];
   for(const sentence of body.split(/(?<=[.!?])\s+|\n+/u)){
    const refs=[...new Set([...sentence.matchAll(/\{(f[1-9]\d{0,3})\}/gu)].map(m=>m[1]!))];
    if(!refs.length){if(sentence.trim())segments.push({text:sentence+' '});continue;}
    for(const ref of refs){
     const f=facts.get(basis,ref);segments.push({text:f.label+': '},{factRef:ref},{text:'; '});
    }
   }
   if(segments.at(-1)&&'text'in segments[segments.length-1]!&&(segments.at(-1) as {text:string}).text==='; ')segments[segments.length-1]={text:'.'};
   return {...b,segments};
 })};
 const described=new Set<string>();
 const blocks=a.blocks.map(b=>({kind:b.kind,text:b.segments.map((seg,i,segments)=>{
  if('text'in seg){
   const prev=segments[i-1];if(!prev||!('factRef'in prev))return seg.text;
   const f=facts.get(basis,prev.factRef),unit=f.unit==='money'?'₽':f.unit==='percent'?'%':null;
   // Deterministic display-only normalization, never replace/reinterpret a number.
   if(seg.text==='.'&&f.display.endsWith('.'))return '';return unit&&f.display.endsWith(unit)?seg.text.replace(new RegExp('^\\s*'+unit+'(?=\\s|[.,;:!?)]|$)','u'),''):seg.text;
  }const f=facts.get(basis,seg.factRef);used.set(f.ref,f);return b.kind==='explanation'&&b.segments.length===1?f.label+': '+f.display:f.display;
 }).join('').trim()})).map((block,i)=>{
  const rows=a.blocks[i]!.segments.flatMap(v=>'factRef'in v?[facts.get(basis,v.factRef)]:[]);
  const scope=rows.filter(f=>f.sourceKind==='ledger'&&f.scopeLabel&&f.period&&f.unit==='money').map(f=>'Выборка: '+f.scopeLabel+' ('+f.period!.from+' — '+f.period!.through+').');
  for(const name of new Set(scope))if(!described.has(name)){described.add(name);block.text+=' '+name;}
  return block;
 });
 for(const f of used.values()){const line=describeParts(f);if(line)blocks.push({kind:'explanation',text:line});}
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
 if(conditional&&!boundaries.includes('scenario_not_actual'))blocks.push({kind:'limitation',text:'Это сценарий при указанных условиях, а не гарантированный результат.'});
 if(partial&&!boundaries.includes('partial_not_complete'))blocks.push({kind:'limitation',text:'Расчёт опирается на доступные записи. Полнота данных не подтверждена.'});
 return {version:agentVersion,status:partial||a.unresolved.length?'partial':'complete',blocks,sources,nextSteps:a.nextSteps,unresolved:a.unresolved};
}
export function adviceText(v:AgentAdvice){return [...new Set([...v.blocks.map(b=>b.text),...v.unresolved,...v.nextSteps].map(s=>s.trim()).filter(Boolean))].join('\n\n');}
