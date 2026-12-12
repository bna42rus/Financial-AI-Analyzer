/** Continuation of an authenticated, already compiled graph.
 * No generated result values, new edges or new tools are accepted here. */
import type {CompositionSection,CompositionDraftSection,State} from './tasks.ts';
import type {CompositionErrorCode} from './composition-errors.ts';
import type {SavedGraphSavingsSource} from './savings-followup.ts';
import {savingsReviewSourceSteps} from './savings-followup.ts';
import type {GlobalSnapshot} from '../task-context.ts';
import type {Intent,Presentation,ReportStep} from './intent.ts';
import {intentVersion} from './intent.ts';
import {calculatorCapabilities} from '../calculators.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
import {analyzerLexicon} from './lexicon.ts';
import {declaredDependentReport,independentReportClauses,sourceQuotedClauses,maxCompositionSections,mergeProvenClauses} from './independent-composition.ts';
import {resolveContextEdits,structuredEditSignal} from './local-calculators.ts';
import {expressionPatch,expressionRevisionSignal} from './financial-expression.ts';
import {scalarCorrectionSignal} from './clarification-scalars.ts';
import {goalProjection} from './goal-context.ts';

export type SavedCompositionGraph={sections:CompositionSection[];savingsSources?:SavedGraphSavingsSource[];presentation:Presentation;date:string;timezone:string|null;generation:string;global:GlobalSnapshot;accessRevision:string;errors:{key:string;code:CompositionErrorCode}[];groupFilterRevision?:true;alternatives?:true;scenarioCriterion?:import('./fresh-scenarios.ts').ScenarioCriterionSelection};
export type CompositionRevisionInfo={mode:'edit'|'retry'|'replace';edited:number[];affected:number[];refreshed:boolean};
export const revisionPresentation={format:'auto',detail:'normal'} as const;
const clean=(question:string)=>foldSource(question).replace(/^без ии[.!?;,:]\s*/u,'').replace(/[.!?]+$/u,'').trim();
// Resolve all explicit ordinal mentions outside quoted names. The prefix
// grammar is just the fast scalar path; the semantic path is order-free.
const mask=(q:string)=>q.replace(/"[^"]*"|'[^']*'/gu,s=>' '.repeat(s.length));
const targetPrefix=/^(?:(?:в (?:отчете|расчете) (t[1-9]\d*)[,:]?\s+))?(?:(?:измени|исправь|поменяй|пересчитай)\s+)?(?:в (?:разделе|пункте)|раздел|пункт)\s*(?:(?:№|no)\s*)?([1-9]\d?)(?=$|[^\p{L}\p{N}])\s*[:,]?\s*/u;
const ordinalForms=[['первый','первого','первом','первому','первым'],['второй','второго','втором','второму','вторым'],['третий','третьего','третьем','третьему','третьим'],['четвертый','четвертого','четвертом','четвертому','четвертым'],['пятый','пятого','пятом','пятому','пятым']];
function historicalReportHandle(question:string){
 return /^(?:вернись|возвращайся|верни меня) к (?:(?:сохраненному|прежнему|предыдущему) )?(?:составному )?(?:отчету|плану)\s+(t[1-9]\d*)$/u.exec(clean(question))?.[1]??null;
}
export function revisionReportHandle(question:string):string|null{
 const historical=historicalReportHandle(question);if(historical)return historical;
 const handles=[...new Set([...mask(clean(question)).matchAll(/(?<!\p{L})(?:отчете|отчета|расчете|расчета)\s+(t[1-9]\d*)(?![\p{L}\p{N}_])/gu)].map(m=>m[1]!))];
 return handles.length===1?handles[0]!:null;
}
function ambiguousReportHandle(question:string){
 return new Set([...mask(clean(question)).matchAll(/(?<!\p{L})(?:отчете|отчета|расчете|расчета)\s+(t[1-9]\d*)(?![\p{L}\p{N}_])/gu)].map(m=>m[1])).size>1;
}
export function revisionOrdinals(question:string):number[]{
 // Hierarchical references to a legal or contractual document are not graph addresses.
 const q=mask(clean(question)).replace(/(?<!\p{L})из раздела\s+\d+\s*\([^()]+\)/gu,s=>' '.repeat(s.length)).replace(/(?<![\p{L}\p{N}])(?:подпункт|пункт|раздел)\p{L}*\s*(?:(?:№|no)\s*)?\d+(?:[.-]\d+)*\s+(?:(?:стать|глав|раздел|закон|кодекс|договор|положени|правил)\p{L}*|нк|гк)(?!\p{L})/gu,s=>' '.repeat(s.length)),indices:number[]=[];
 for(const m of q.matchAll(/(?<![\p{L}\p{N}])(?:раздел\p{L}*|пункт\p{L}*)\s*(?:(?:№|no)\s*)?([1-9]\d?)(?![\p{L}\p{N}])/gu))indices.push(Number(m[1])-1);
 for(const m of q.matchAll(/(?<![\p{L}\p{N}])([1-9]\d?)(?:-й|-м|-го|-ый)?\s+(?:раздел|пункт)\p{L}*(?!\p{L})/gu))indices.push(Number(m[1])-1);
 for(const [i,forms]of ordinalForms.entries())if(new RegExp('(?<!\\p{L})(?:'+forms.join('|')+')\\s+(?:раздел|пункт)\\p{L}*(?!\\p{L})','u').test(q))indices.push(i);
 return [...new Set(indices)];
}
export function revisionTarget(question:string){
 const q=clean(question),match=targetPrefix.exec(q),indices=revisionOrdinals(q);
 return indices.length?{index:match?Number(match[2])-1:indices[0]!,handle:revisionReportHandle(q),body:match&&indices.length===1?q.slice(match[0].length).trim():''}:null;
}
export function revisionRetry(question:string){
 return !!historicalReportHandle(question)||/^(?:(?:повтори|пересчитай|обнови)(?: весь| этот| последний| прежний)? составной (?:расчет|отчет|план)|(?:повтори|пересчитай) (?:нерассчитанные|неудавшиеся|ошибочные) разделы)(?: заново)?$/u.test(clean(question));
}
export function reportReplacementSignal(question:string){
 const q=mask(clean(question));
 return revisionOrdinals(q).length>0&&/(?<!\p{L})(?:замени(?:те)?|заменить|вместо|подставь(?:те)?)(?!\p{L})/u.test(q);
}
export function replacementBody(quote:string){
 const match=/^(?:(?:в (?:отч[её]те|расч[её]те) t[1-9]\d*[,:]?\s+))?(?:замени(?:те)?\s+)?(?:в\s+)?(?:раздел\p{L}*|пункт\p{L}*)\s*(?:№\s*)?[1-9]\d?\s*(?::|\sна\s)\s*(?=\S)/iu.exec(quote);
 return match?quote.slice(match[0].length):quote;
}
const correction=/(?<!\p{L})(?:измени(?:те)?|исправь(?:те)?|поменяй(?:те)?|замени(?:те)?|увеличь(?:те)?|уменьши(?:те)?|сократи(?:те)?|пересчитай(?:те)?|установи(?:те)?)(?!\p{L})/u;
const namedTerms=(question:string)=>{const q=mask(clean(question));return analyzerLexicon.filter(e=>['calculator','metric'].includes(e.family)&&e.forms.some(f=>sourceOccurrences(f,q).length));};
export function namedRevisionSignal(question:string){const q=mask(clean(question));return !/^(?:новый (?:вопрос|расчет|отчет)|отдельная задача):/u.test(q)&&correction.test(q)&&namedTerms(q).length>0;}
const variantEditHeader=/^(?:(?:измени(?:те)?|исправь(?:те)?|поменяй(?:те)?|пересчитай(?:те)?)\s+)(?:варианты|сценарии)\s*:\s*/iu;
/** Preserve the exact source spans, including the first common command.
 * Subsequent labels are boundaries, not ordinary semicolons inside a patch. */
export function variantRevisionParts(question:string):string[]|null{
 const q=question.trim(),head=variantEditHeader.exec(q);
 if(!head||q.length>1000)return null;
 const body=q.slice(head[0].length),matches=[...body.matchAll(/(?:^|;\s*)(?:вариант|сценарий)\s+([1-5])\s*:\s*/giu)];
 if(matches.length<2||matches.length>5||matches[0]?.index!==0||new Set(matches.map(m=>m[1])).size!==matches.length)return null;
 const parts=matches.map((m,i)=>{
  const at=head[0].length+m.index!,start=i===0?0:at+m[0].indexOf(m[0].trimStart().replace(/^;\s*/u,''));
  return q.slice(start,i+1<matches.length?head[0].length+matches[i+1]!.index!:q.length).trim();
 });
 return parts.every(p=>!!variantRevisionTarget(p))?parts:null;
}
export function variantRevisionTarget(question:string){
 const q=clean(question),match=/^(?:(?:измени(?:те)?|исправь(?:те)?|поменяй(?:те)?|пересчитай(?:те)?)\s+(?:(?:варианты|сценарии)\s*:\s*)?)?(?:в )?(?:вариант(?:е)?|сценарий|сценарии)\s+([1-5])\s*:\s*(.+)$/u.exec(q);
 return match&&!/;\s*(?:вариант|сценарий)\s+\d+\s*:/u.test(match[2]!)?{index:Number(match[1])-1,handle:null,body:match[2]!}:null;
}
export function graphRevisionTarget(question:string,graph:SavedCompositionGraph){return revisionTarget(question)??(graph.alternatives?variantRevisionTarget(question):null);}
export function reportRevisionSignal(question:string,saved=false){
 if(revisionRetry(question))return true;
 if(!revisionReportHandle(question)&&declaredDependentReport(question))return false;
 return revisionTarget(question)!==null||saved&&(!!variantRevisionTarget(question)||!!variantRevisionParts(question)||namedRevisionSignal(question));
}
export function revisionSectionIndexes(question:string,graph:SavedCompositionGraph){
 const parts=graph.alternatives?variantRevisionParts(question):null;
 if(parts)return parts.map(p=>variantRevisionTarget(p)!.index);
 const variant=graph.alternatives?variantRevisionTarget(question):null;
 if(variant)return [variant.index];
 const numbers=revisionOrdinals(question);
 if(numbers.length)return numbers;
 if(!namedRevisionSignal(question))return [];
 const terms=namedTerms(question);
 return graph.sections.flatMap((s,i)=>terms.some(e=>s.kind==='read'?e.family==='metric'&&e.key===s.query.metric:e.family==='calculator'&&e.key===sectionCalculator(s))?[i]:[]);
}
export function resolveRevisionSection(question:string,graph:SavedCompositionGraph){
 if(ambiguousReportHandle(question))return null;
 const matches=revisionSectionIndexes(question,graph);
 return matches.length===1?{index:matches[0]!,handle:revisionReportHandle(question)}:null;
}
export function revisionQuotes(question:string,steps:readonly ReportStep[]){
 const parts=variantRevisionParts(question);
 if(parts)return parts.length===steps.length&&parts.every((p,i)=>p===steps[i]?.sourceQuote)?parts:null;
 if(steps.length===1){const q=steps[0]!.sourceQuote;return q===question.trim()?[q]:null;}
 return sourceQuotedClauses(question,steps);
}
export function sectionCalculator(section:CompositionDraftSection){
 return section.kind==='loan'||section.kind==='bound_loan'||section.kind==='pending_loan'?'loan':section.kind==='calculation'?section.input.kind:section.kind==='bound_calculation'?section.calculator:null;
}
export function sectionBindings(section:CompositionDraftSection){
 return section.kind==='bound_calculation'||section.kind==='bound_loan'||section.kind==='read'||section.kind==='goal'?section.bindings??[]:[];
}
function sectionDependencies(section:CompositionSection){
 if(section.kind==='blocked')return section.after;
 if(section.kind==='explanation'&&section.subject.kind==='section')return [section.subject.step];
 if(section.kind==='savings_review')return [...new Set(savingsReviewSourceSteps(section))];
 return [...new Set(sectionBindings(section).map(binding=>binding.step))];
}
export function commonLoanInput(section:Extract<CompositionSection,{kind:'loan'}>){
 const [first,...rest]=section.inputs;if(!first)return null;
 const {kind,payment,...other}=first;
 if(rest.some(({kind,payment,...input})=>JSON.stringify(input)!==JSON.stringify(other)))return null;
 return {...other,...(section.inputs.every(input=>input.payment===payment)?{payment}:{})};
}
export function revisionCalculatorInput(section:CompositionSection){
 if(section.kind==='goal')return goalProjection(section.draft);
 if(section.kind==='calculation'){const {kind,...input}=section.input;return section.obligationSource?.registryDraft??input;}
 if(section.kind==='bound_calculation')return section.obligationSource?.registryDraft??section.input;
 if(section.kind==='bound_loan')return section.input;
 if(section.kind==='loan')return commonLoanInput(section);
 return null;
}
export function savedGraphProjection(graph:SavedCompositionGraph,targets:readonly number[]=[]){
 return graph.sections.map((s,index)=>({key:s.key,section:index+1,kind:s.kind,calculator:sectionCalculator(s),...(s.kind==='read'?{metric:s.query.metric,grouping:s.query.grouping,period:{from:s.query.filter.from,through:s.query.filter.through},...(graph.groupFilterRevision&&targets.includes(index)&&s.query.options?.groupFilter?{groupFilter:structuredClone(s.query.options.groupFilter)}:{})}:{}),...(s.kind==='specialized_read'&&targets.includes(index)?{analysisMode:s.request.mode,period:structuredClone(s.request.period)}:{}),boundFields:sectionBindings(s).map(b=>b.field),dependsOn:sectionDependencies(s),...(targets.includes(index)&&s.kind!=='read'&&s.kind!=='explanation'?{input:(s.kind==='calculation'||s.kind==='bound_calculation')&&s.obligationSource?Object.fromEntries(Object.entries(s.obligationSource.registryDraft??{}).filter(([field])=>['asOf','through','initialRubles','reserveRubles','planCoverage','registrySelection'].includes(field))):revisionCalculatorInput(s)}:{}),...(graph.errors.find(e=>e.key===s.key)?{error:graph.errors.find(e=>e.key===s.key)!.code}:{}),...(s.kind==='loan'&&s.inputs.length>1?{variants:s.inputs.length}:{})}));
}
export function affectedCompositionSections(sections:readonly CompositionSection[],keys:readonly string[]){
 const dirty=new Set(keys);
 for(const s of sections)if(sectionDependencies(s).some(key=>dirty.has(key)))dirty.add(s.key);
 return sections.flatMap((s,i)=>dirty.has(s.key)?[i+1]:[]);
}
export function selectedRevisionGraph(state:State,handle:string|null){
 const task=state.history.find(t=>t.handle===(handle??state.active));
 return task?.kind==='composed_report'&&task.graph?{graph:task.graph,handle:task.handle,dataRevision:task.dataRevision}:!handle&&state.failedComposition?{graph:state.failedComposition.graph,handle:null,dataRevision:state.failedComposition.dataRevision}:null;
}
/** Use the same scalar role matcher as ordinary clarification. If any part
 * is not fully proven, defer the whole edit to semantic understanding. */
export function revisionProofQuestion(calculator:string,body:string){
 return structuredEditSignal(body)||calculator==='financial_expression'&&(expressionRevisionSignal(body)||scalarCorrectionSignal(body))?body:'измени '+body;
}
function formulaRevisionParts(question:string,graph:SavedCompositionGraph,limit:number){
 const parts=independentReportClauses(question,limit*3);if(!parts)return null;
 return mergeProvenClauses(question,parts,source=>{
  const target=graphRevisionTarget(source,graph),resolved=resolveRevisionSection(source,graph);
  if(!target||!resolved||target.index!==resolved.index||!target.body)return false;
  const section=graph.sections[target.index];if(!section||sectionCalculator(section)!=='financial_expression')return false;
  const known=revisionCalculatorInput(section);return !!known&&expressionPatch(revisionProofQuestion('financial_expression',target.body),known).kind==='resolved';
 });
}
export function localReportRevision(state:State,question:string):Intent|null{
 if(state.pending||state.running||ambiguousReportHandle(question))return null;
 const retry=revisionRetry(question),handle=revisionReportHandle(question);
 const selected=selectedRevisionGraph(state,handle);
 const binding=handle?{mode:'reference' as const,conditions:'pin' as const,handle}:{mode:'continue' as const,conditions:'pin' as const};
 if(retry)return {version:intentVersion,action:'report',binding,presentation:revisionPresentation,parameters:{revision:'retry',steps:[]}};
 if(!selected)return null;
 const variants=selected.graph.alternatives?variantRevisionParts(question):null;
 const limit=selected.graph.alternatives?5:maxCompositionSections;
 const parts=variants??formulaRevisionParts(question,selected.graph,limit)??independentReportClauses(question,limit)??[question.trim()];
 if(parts.length>limit||parts.length>1&&!variants&&!sourceQuotedClauses(question,parts.map(sourceQuote=>({sourceQuote}))))return null;
 const steps:ReportStep[]=[];
 for(const part of parts){
  const target=graphRevisionTarget(part,selected.graph),resolved=resolveRevisionSection(part,selected.graph);
  if(!target||!resolved||target.index!==resolved.index||resolved.handle&&resolved.handle!==selected.handle)return null;
  const section=selected.graph.sections[target.index],calculator=section&&sectionCalculator(section);
  if(!section||!calculator||!target.body||steps.some(step=>step.key===section.key))return null;
  const known=revisionCalculatorInput(section);
  if(!known)return null;
  const bound=sectionBindings(section).map(b=>b.field);
  const fields=Object.keys(calculatorCapabilities.find(c=>c.kind===calculator)?.schema.properties??{}).filter(f=>f!=='kind'&&!bound.includes(f));
  const proof=resolveContextEdits(calculator,revisionProofQuestion(calculator,target.body),fields,[],known);
  if(proof.kind!=='resolved'||!proof.edits.length)return null;
  const edits=proof.edits;
  steps.push({key:section.key,sourceQuote:part,after:[],bindings:[],intent:{
   version:intentVersion,action:'calculate',binding:{mode:'new'},presentation:revisionPresentation,parameters:{calculator,edits:edits.map(e=>({...e,quote:part}))} as Extract<Intent,{action:'calculate'}>['parameters']
  }});
 }
 return {version:intentVersion,action:'report',binding,presentation:revisionPresentation,parameters:{revision:'edit',steps}};
}
