/** Continuation of an authenticated, already compiled graph.
 * No generated result values, new edges or new tools are accepted here. */
import type {CompositionSection,CompositionDraftSection,State} from './tasks.ts';
import type {CompositionErrorCode} from './composition-errors.ts';
import type {GlobalSnapshot} from '../task-context.ts';
import type {Intent,Presentation,ReportStep} from './intent.ts';
import {intentVersion} from './intent.ts';
import {calculatorCapabilities} from '../calculators.ts';
import {foldSource} from './source-literals.ts';
import {sourceQuotedClauses} from './independent-composition.ts';
import {scalarClarificationEdits} from './clarification-scalars.ts';

export type SavedCompositionGraph={sections:CompositionSection[];presentation:Presentation;date:string;timezone:string|null;generation:string;global:GlobalSnapshot;accessRevision:string;errors:{key:string;code:CompositionErrorCode}[]};
export type CompositionRevisionInfo={mode:'edit'|'retry';edited:number[];affected:number[];refreshed:boolean};
export const revisionPresentation={format:'auto',detail:'normal'} as const;
const clean=(question:string)=>foldSource(question).replace(/^без ии[.!?;,:]\s*/u,'').replace(/[.!?]+$/u,'').trim();
const target=/^(?:(?:в (?:отчете|расчете) (t[1-9]\d*)[,:]?\s+))?(?:(?:измени|исправь|поменяй|пересчитай)\s+)?(?:в (?:разделе|пункте)|раздел|пункт)\s*(?:№\s*)?([1-9]\d?)(?=$|[^\p{L}\p{N}])\s*[:,]?\s*/u;
export function revisionTarget(question:string){
 const q=clean(question),match=target.exec(q);
 return match?{index:Number(match[2])-1,handle:match[1]??null,body:q.slice(match[0].length).trim()}:null;
}
export function revisionRetry(question:string){
 return /^(?:(?:повтори|пересчитай|обнови)(?: весь)? составной (?:расчет|отчет|план)|(?:повтори|пересчитай) (?:нерассчитанные|неудавшиеся|ошибочные) разделы)(?: заново)?$/u.test(clean(question));
}
export function reportRevisionSignal(question:string){return revisionRetry(question)||revisionTarget(question)!==null;}
export function revisionQuotes(question:string,steps:readonly ReportStep[]){
 if(steps.length===1){const q=steps[0]!.sourceQuote;return q===question.trim()?[q]:null;}
 return sourceQuotedClauses(question,steps);
}
export function sectionCalculator(section:CompositionDraftSection){
 return section.kind==='loan'||section.kind==='bound_loan'||section.kind==='pending_loan'?'loan':section.kind==='calculation'?section.input.kind:section.kind==='bound_calculation'?section.calculator:null;
}
export function sectionBindings(section:CompositionDraftSection){
 return section.kind==='bound_calculation'||section.kind==='bound_loan'||section.kind==='read'?section.bindings??[]:[];
}
export function commonLoanInput(section:Extract<CompositionSection,{kind:'loan'}>){
 const [first,...rest]=section.inputs;if(!first)return null;
 const {kind,payment,...other}=first;
 if(rest.some(({kind,payment,...input})=>JSON.stringify(input)!==JSON.stringify(other)))return null;
 return {...other,...(section.inputs.every(input=>input.payment===payment)?{payment}:{})};
}
export function revisionCalculatorInput(section:CompositionSection){
 if(section.kind==='calculation'){const {kind,...input}=section.input;return section.obligationSource?.registryDraft??input;}
 if(section.kind==='bound_calculation')return section.obligationSource?.registryDraft??section.input;
 if(section.kind==='bound_loan')return section.input;
 if(section.kind==='loan')return commonLoanInput(section);
 return null;
}
export function savedGraphProjection(graph:SavedCompositionGraph,target?:number){
 return graph.sections.map((s,index)=>({key:s.key,section:index+1,kind:s.kind,calculator:sectionCalculator(s),...(s.kind==='read'?{metric:s.query.metric,grouping:s.query.grouping,period:{from:s.query.filter.from,through:s.query.filter.through}}:{}),boundFields:sectionBindings(s).map(b=>b.field),dependsOn:[...new Set([...sectionBindings(s).map(b=>b.step),...(s.kind==='explanation'&&s.subject.kind==='section'?[s.subject.step]:[])])],...(target===index&&s.kind!=='read'&&s.kind!=='explanation'&&!((s.kind==='calculation'||s.kind==='bound_calculation')&&s.obligationSource)?{input:revisionCalculatorInput(s)}:{}),...(graph.errors.find(e=>e.key===s.key)?{error:graph.errors.find(e=>e.key===s.key)!.code}:{}),...(s.kind==='loan'&&s.inputs.length>1?{variants:s.inputs.length}:{})}));
}
export function affectedCompositionSections(sections:readonly CompositionSection[],keys:readonly string[]){
 const dirty=new Set(keys);
 for(const s of sections)if(sectionBindings(s).some(b=>dirty.has(b.step))||s.kind==='explanation'&&s.subject.kind==='section'&&dirty.has(s.subject.step))dirty.add(s.key);
 return sections.flatMap((s,i)=>dirty.has(s.key)?[i+1]:[]);
}
export function selectedRevisionGraph(state:State,handle:string|null){
 const task=state.history.find(t=>t.handle===(handle??state.active));
 return task?.kind==='composed_report'&&task.graph?{graph:task.graph,handle:task.handle,dataRevision:task.dataRevision}:!handle&&state.failedComposition?{graph:state.failedComposition.graph,handle:null,dataRevision:state.failedComposition.dataRevision}:null;
}
/** Use the same scalar role matcher as ordinary clarification. If any part
 * is not fully proven, defer the whole edit to semantic understanding. */
export function localReportRevision(state:State,question:string):Intent|null{
 if(state.pending||state.running)return null;
 const retry=revisionRetry(question),target=revisionTarget(question);
 if(!retry&&!target)return null;
 const selected=selectedRevisionGraph(state,target?.handle??null);
 const binding=target?.handle?{mode:'reference' as const,conditions:'pin' as const,handle:target.handle}:{mode:'continue' as const,conditions:'pin' as const};
 if(retry)return {version:intentVersion,action:'report',binding,presentation:revisionPresentation,parameters:{revision:'retry',steps:[]}};
 if(!selected)return null;
 const section=selected.graph.sections[target!.index],calculator=section&&sectionCalculator(section);
 if(!section||!calculator||!target!.body)return null;
 const known=revisionCalculatorInput(section);
 if(!known)return null;
 const bound=sectionBindings(section).map(b=>b.field);
 const fields=Object.keys(calculatorCapabilities.find(c=>c.kind===calculator)?.schema.properties??{}).filter(f=>f!=='kind'&&!bound.includes(f));
 const edits=scalarClarificationEdits('измени '+target!.body,fields,[],known);
 if(!edits?.length)return null;
 return {version:intentVersion,action:'report',binding,presentation:revisionPresentation,parameters:{revision:'edit',steps:[{key:section.key,sourceQuote:question.trim(),after:[],bindings:[],intent:{
  version:intentVersion,action:'calculate',binding:{mode:'new'},presentation:revisionPresentation,parameters:{calculator,edits:edits.map(e=>({...e,quote:question.trim()}))} as Extract<Intent,{action:'calculate'}>['parameters']
 }}]}};
}
