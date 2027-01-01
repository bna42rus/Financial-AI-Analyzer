import type {AgentFact} from './facts.ts';
import {describeParts,type AgentAdvice} from './answer.ts';
export type ReportView={id:string;kind:'sum'|'groups'|'components';label:string;refs:string[]};
/** A view references a real, scoped result. Never group facts by their amount. */
export function reportViews(facts:readonly AgentFact[]){
 const rows=new Map<string,AgentFact[]>(),out:ReportView[]=[];
 for(const f of facts)if(f.sourceKind==='ledger'&&f.queryKey&&f.unit==='money'&&f.period){const a=rows.get(f.queryKey)??[];a.push(f);rows.set(f.queryKey,a);}
 for(const a of rows.values()){
  const partition=a.find(x=>x.parts?.length);if(partition)out.push({id:'v'+(out.length+1),kind:'components',label:partition.label,refs:[partition.ref]});
  const sum=a.find(x=>x.outputKey==='sum'&&x.method==='sum')??a.find(x=>x.outputKey==='total'&&x.direction);
  if(!sum?.scopeLabel||!sum.direction&&!a.some(x=>x.method==='group_sum'&&x.wholeRef===sum.ref)||!['exact','partial'].includes(sum.coverage))continue;
  const push=(kind:ReportView['kind'],refs:string[])=>out.push({id:'v'+(out.length+1),kind,label:sum.scopeLabel!,refs});
  push('sum',[sum.ref]);const groups=a.filter(x=>x.method==='group_sum'&&x.wholeRef===sum.ref);
  if(groups.length)push('groups',[sum.ref,...groups.map(g=>g.ref)]);
 }return out;
}
const money=(s:string)=>s.replace(/,00(?=\s*₽)/gu,'');
export function presentView(view:ReportView,get:(r:string)=>AgentFact):Pick<AgentAdvice,'blocks'|'basisNotes'>{
 const [sum,...groups]=view.refs.map(get);if(!sum?.period)throw Error('AGENT_REPORT_VIEW_INVALID');
 const amount=money(sum.display),prefix=sum.coverage==='exact'?'':'По учтённым операциям: ';
 const label=view.label.replace(/^По явно установленным условиям запроса$/u,sum.direction==='income'?'Доходы':'Расходы').split(' · ').filter(Boolean).join(', ');
 const [metric,window,...who]=view.label.split(' · ');
 const ordinary=metric==='Расходы'||metric==='Доходы',scope=who.length?' по «'+who.join(' · ')+'»':'';
 const note=sum.coverage!=='exact'?'по учтённым операциям ':'';const lead=ordinary&&window?metric+scope+' '+window+' '+note+'составили '+amount+'.':prefix+label+': '+amount+'.';
 const blocks:AgentAdvice['blocks']=[{kind:'conclusion',text:lead,prominent:true}];
 if(view.kind==='components'){const text=describeParts(sum);if(!text)throw Error('AGENT_COMPONENTS_NOT_ESTABLISHED');blocks.push({kind:'explanation',text,prominent:true});}
 if(view.kind==='groups'&&groups.length)blocks.push({kind:'explanation',prominent:true,text:'В том числе: '+groups.map(g=>g.label+': '+money(g.display)).join('; ')+'.'});
 const basisNotes=['Выборка: '+view.label+' ('+sum.period.from+' — '+sum.period.through+').'];
 if(sum.coverage!=='exact')basisNotes.push('Полнота учёта за период не подтверждена.');
 return {blocks,basisNotes};
}
