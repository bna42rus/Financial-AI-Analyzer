import {canonicalFinancial,canonicalFilter,canonicalQuery} from './financial-equality.ts';
import {localOnlyQuestion} from './local-only.ts';
import {explicitNewTaskBody,runtimeReportClauses,sourceQuotedClauses,maxCompositionSections} from './independent-composition.ts';
import {intentVersion} from './intent.ts';
import type {SimpleIntent} from './intent.ts';
import type {State,Environment,ReadTask,StoredTask,CompositionDraftSection,CompositionResult} from './tasks.ts';
import type {WidgetResult} from '../../../finance-core/src/overview.ts';
import type {AnalysisResult} from '../analysis.ts';
import type {Query} from '../registry.ts';
import {foldSource} from './source-literals.ts';
import {fullCalendarMonths} from '../../../finance-core/src/monthly-flow-evidence.ts';
export type SavingsFollowup={kind:'explain'|'compare';category?:string};
export function savingsFollowup(question:string):SavingsFollowup|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 const explain=/^(?:почему (?:ты )?выбрал (?:эту статью|эту категорию) для сокращения|почему (?:ты )?выбрал категорию "([^"\r\n]{1,160})" для сокращения|объясни основание экономии по категории "([^"\r\n]{1,160})")$/u.exec(q);
 if(explain)return {kind:'explain',...((explain[1]??explain[2])?{category:explain[1]??explain[2]}:{})};
 const compare=/^(?:проверь,? сработал ли (?:прошлый|предыдущий) план экономии через месяц|сравни фактическую экономию с прошлым планом через месяц|проверь экономию по категории "([^"\r\n]{1,160})" через месяц)(?: по категории "([^"\r\n]{1,160})")?$/u.exec(q);
 if(compare&&!(compare[1]&&compare[2]))return {kind:'compare',...((compare[1]??compare[2])?{category:compare[1]??compare[2]}:{})};
 return null;
}
export function nextComparableSavingsMonth(from:string|undefined,through:string|undefined,asOf:string){
 if(!from||!through||fullCalendarMonths({from,through})!==1)return null;
 const start=new Date(from+'T00:00:00Z');start.setUTCMonth(start.getUTCMonth()+1,1);
 const end=new Date(start);end.setUTCMonth(end.getUTCMonth()+1,0);
 const range={from:start.toISOString().slice(0,10),through:end.toISOString().slice(0,10)};
 return {...range,complete:range.through<asOf};
}


/** Monetary facts are kept distinct from the user-visible explanation.
 * No observations is null, never a zero expense or a achieved saving. */
export type SavingsReviewBaseline={label:string;filter:Query['filter'];baseMinor:string;plannedMinor:string;reductionPercent:number;operationCount:number|null};
export type SavingsReviewEvidence=
 |{kind:'rationale';baseline:SavingsReviewBaseline}
 |{kind:'comparison';baseline:SavingsReviewBaseline;from:string;through:string;currentBaseMinor:string;actualCount:number;actualMinor:string|null;achievedMinor:string|null;varianceMinor:string|null};
export type SavingsReviewResult={text:string;dependencyIds:string[];clarification:boolean;evidence?:SavingsReviewEvidence;legacyPlan?:SavingsReviewBaseline[]};
export type StoredSavingsReview={planHandle:string;request:SavingsFollowup;evidence:SavingsReviewEvidence};

export function localSavingsReviewPlan(env:Environment,state:State){
 if(state.running||state.failure||state.pending&&!explicitNewTaskBody(env.question))return null;
 const text=localOnlyQuestion(env.question)??env.question,fresh=explicitNewTaskBody(text),request=savingsFollowup(fresh??text)??freshSavingsFollowup(fresh??text);
 if(!request)return null;
 const active=fresh===null?state.history.find(t=>t.handle===state.active):undefined;
 const graphHandles=active?.kind==='composed_report'?[...new Set(active.graph?.sections.flatMap(s=>s.kind==='savings_review'&&s.prior?[s.prior.handle]:[])??[])]:[];
 const referenced=graphHandles.length===1?state.history.find(t=>t.handle===graphHandles[0]):undefined;
 const candidate=active?.kind==='read'||active?.kind==='composed_report'&&active.graph?.savingsSources?.length?active:referenced;
 const prior:SavingsReviewPrior|null=candidate?.kind==='read'&&candidate.node.query.options?.purpose==='savings'?candidate:candidate?.kind==='composed_report'?savedGraphSavingsPrior(candidate,env,request):null;
 const intent:SimpleIntent={version:intentVersion,action:'savings_review',binding:prior?{mode:'continue',conditions:'pin'}:{mode:'new'},parameters:{requestQuote:env.question},presentation:{format:'auto',detail:'normal'}};
 return {intent,request,prior,parent:prior?.handle??null};
}
const minor=(v:unknown):v is string=>typeof v==='string'&&/^-?(?:0|[1-9]\d{0,30})$/u.test(v);
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
export function savingsPlanSnapshot(savings:AnalysisResult['savings']):SavingsReviewBaseline[]{
 return (savings??[]).map(s=>({label:s.label,filter:structuredClone(s.filter),baseMinor:s.baseMinor,plannedMinor:s.savingMinor,reductionPercent:s.reductionPercent,operationCount:s.operationCount??null}));
}
function validBaseline(b:SavingsReviewBaseline,query:Query,result:WidgetResult){
 if(!b||typeof b.label!=='string'||!b.label||!minor(b.baseMinor)||!minor(b.plannedMinor)||BigInt(b.baseMinor)<=0n||!count(b.reductionPercent)||b.reductionPercent>100||b.reductionPercent!==(query.options?.reductionPercent??10)||BigInt(b.plannedMinor)!==(BigInt(b.baseMinor)*BigInt(b.reductionPercent)+50n)/100n||b.operationCount!==null&&(!count(b.operationCount)||b.operationCount>result.operationCount))return false;
 const {categoryIds:ids,uncategorized:unc,metric:baseMetric,...scope}=result.filter,{categoryIds:selected,uncategorized:un,metric:pointMetric,...selectedScope}=b.filter;
 // Overview point filters carry the drill-down metric; the encompassing
 // widget filter intentionally does not. This is not a scope difference.
 if(baseMetric!==undefined&&baseMetric!=='expenses'||pointMetric!==undefined&&pointMetric!=='expenses')return false;
 if(canonicalFilter(scope)!==canonicalFilter(selectedScope)||ids&&(!selected||!selected.length||selected.some(id=>!ids.includes(id)))||unc===true&&un!==true||!selected?.length&&un!==true)return false;
 const points=result.tablePoints??result.points,matching=points.filter(p=>canonicalFilter(p.filter)===canonicalFilter(b.filter));
 if(matching.length)return matching.length===1&&matching[0]!.label===b.label&&matching[0]!.values.expenses===b.baseMinor;
 // The server calculation may have more groups than the visible table.
 // The exact full-table-derived plan is sealed on the original read, not
 // reconstructed by a later model from the truncated UI response.
 return !result.tablePoints&&result.groupCount>result.points.length;
}
export function validateSavingsPlanSnapshot(plan:SavingsReviewBaseline[],query:Query,result:WidgetResult){
 return query.options?.purpose==='savings'&&query.metric==='expenses'&&query.grouping==='category'&&Array.isArray(plan)&&plan.length<=5&&new Set(plan.map(b=>canonicalFilter(b.filter))).size===plan.length&&plan.every(b=>validBaseline(b,query,result));
}
export type SavingsPlanSource=Pick<ReadTask,'result'|'savingsPlan'>&{node:{query:Query}};
export type SavedGraphSavingsSource={step:string;displayIndex:number;query:Query;result:WidgetResult;savingsPlan:SavingsReviewBaseline[]};
export type GraphSavingsPrior=SavingsPlanSource&{kind:'graph_savings_plan';handle:string;requestId:string;dataRevision:string;displayIndex:number;step:string;savingsPlan:SavingsReviewBaseline[]};
export type SavingsReviewPrior=ReadTask|GraphSavingsPrior;
/** The checkpoint is authenticated, but the selected graph source is also
 * checked against its exact query and validated snapshot before any lookup. */
export function savedGraphSavingsPrior(task:Extract<StoredTask,{kind:'composed_report'}>,env:Environment,request:SavingsFollowup):GraphSavingsPrior|null{
 const graph=task.graph;if(!graph||graph.generation!==env.scope.generation||graph.accessRevision!==env.accessRevision)return null;
 const sources=(graph.savingsSources??[]).filter(s=>!request.category||s.savingsPlan.some(b=>foldSource(b.label)===foldSource(request.category!)));
 if(sources.length!==1)return null;
 const source=sources[0]!,section=freshSavingsPlanSection(graph.sections,source.step);
 if(!section||canonicalQuery(section.query)!==canonicalQuery(source.query)||!Number.isInteger(source.displayIndex)||source.displayIndex<1||source.displayIndex>maxCompositionSections||!validateSavingsPlanSnapshot(source.savingsPlan,source.query,source.result))return null;
 return {kind:'graph_savings_plan',handle:task.handle,requestId:task.requestId,dataRevision:task.dataRevision,displayIndex:source.displayIndex,step:source.step,node:{query:structuredClone(source.query)},result:structuredClone(source.result),savingsPlan:structuredClone(source.savingsPlan)};
}
export function validateSavingsReviewResult(result:SavingsReviewResult,request:SavingsFollowup,prior:SavingsPlanSource|null,date:string){
 if(typeof result.text!=='string'||!result.text||result.text.length>30000||typeof result.clarification!=='boolean'||!Array.isArray(result.dependencyIds)||result.dependencyIds.some(id=>typeof id!=='string'))return false;
 if(result.clarification)return result.evidence===undefined&&result.legacyPlan===undefined&&!result.dependencyIds.length;
 const evidence=result.evidence;
 if(!prior||prior.node.query.options?.purpose!=='savings'||!evidence||evidence.kind!==(request.kind==='explain'?'rationale':'comparison'))return false;
 const b=evidence.baseline;
 if(!b||request.category&&foldSource(b.label)!==foldSource(request.category)||!validBaseline(b,prior.node.query,prior.result))return false;
 if(prior.savingsPlan&&result.legacyPlan!==undefined)return false;
 const plan=prior.savingsPlan??result.legacyPlan;
 if(plan){
  if(!validateSavingsPlanSnapshot(plan,prior.node.query,prior.result)||plan.filter(p=>canonicalFinancial(p)===canonicalFinancial(b)).length!==1)return false;
 }else{
  const points=prior.result.tablePoints??prior.result.points;
  if(points.filter(p=>p.label===b.label&&p.values.expenses===b.baseMinor&&canonicalFilter(p.filter)===canonicalFilter(b.filter)).length!==1)return false;
 }
 if(evidence.kind==='rationale')return result.dependencyIds.length===0;
 const next=nextComparableSavingsMonth(b.filter.from,b.filter.through,date);
 if(!next?.complete||next.from!==evidence.from||next.through!==evidence.through||!minor(evidence.currentBaseMinor)||!count(evidence.actualCount))return false;
 if(evidence.actualCount===0)return evidence.actualMinor===null&&evidence.achievedMinor===null&&evidence.varianceMinor===null;
 if(!minor(evidence.actualMinor)||!minor(evidence.achievedMinor)||!minor(evidence.varianceMinor))return false;
 return BigInt(evidence.achievedMinor)===BigInt(b.baseMinor)-BigInt(evidence.actualMinor)&&BigInt(evidence.varianceMinor)===BigInt(evidence.achievedMinor)-BigInt(b.plannedMinor);
}

/** A reference to the newly requested plan is not a request to review the
 * active historical task. Keep the old follow-up grammar and receipts intact. */
export function freshSavingsFollowup(question:string):SavingsFollowup|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'').trim();
 const compare=/^(?:(?:проверь|оцени),? (?:сработал ли )?(?:этот|новый|только что рассчитанный) план экономии через месяц|сравни фактическую экономию с (?:этим|новым|только что рассчитанным) планом(?: экономии)? через месяц|проверь выполнение (?:этого|нового) плана экономии через месяц)(?: по категории "([^"\r\n]{1,160})")?$/u.exec(q);
 if(compare)return {kind:'compare',...(compare[1]?{category:compare[1]}:{})};
 const explain=/^(?:объясни|поясни) (?:основание|логику|расчет) (?:этого|нового|только что рассчитанного) плана экономии(?: по категории "([^"\r\n]{1,160})")?$/u.exec(q);
 return explain?{kind:'explain',...(explain[1]?{category:explain[1]}:{})}:null;
}
/** Split only complete review phrases at source-verified boundaries. */
export function freshSavingsGraphClauses(question:string):{parts:string[];quoted:boolean}|null{
 const body=explicitNewTaskBody(question)??question.trim();
 const parts=runtimeReportClauses(body)??[body],out:string[]=[];
 let quoted=false;
 for(const part of parts){
  if(freshSavingsFollowup(part)){out.push(part);continue;}
  const boundaries=[...part.matchAll(/(?:,\s*|\s+)(?:и\s+затем|а\s+затем|затем|потом|и)\s+(?=(?:проверь|оцени|сравни|объясни|поясни)(?!\p{L}))/giu)];
  let start=0;
  for(let i=0;i<boundaries.length;i++){
   const m=boundaries[i]!,end=m.index!+m[0].length,next=boundaries[i+1]?.index??part.length;
   if(!freshSavingsFollowup(part.slice(end,next).trim()))continue;
   const left=part.slice(start,m.index).trim();if(left)out.push(left);
   start=end;quoted=true;
  }
  const tail=part.slice(start).trim();if(tail)out.push(tail);
 }
 if(out.length<2||out.length>maxCompositionSections||freshSavingsFollowup(out[0]!)||!out.slice(1).some(freshSavingsFollowup))return null;
 if(quoted&&!sourceQuotedClauses(question,out.map(sourceQuote=>({sourceQuote}))))return null;
 return {parts:out,quoted};
}
export function freshSavingsPlanSection(sections:readonly CompositionDraftSection[],step?:string){
 const plans=sections.filter((s):s is Extract<CompositionDraftSection,{kind:'read'}>=>s.kind==='read'&&s.query.options?.purpose==='savings'&&s.query.metric==='expenses'&&s.query.grouping==='category'&&s.query.comparison==='none'&&!s.bindings?.length);
 return step?plans.find(s=>s.key===step)??null:plans.length===1?plans[0]!:null;
}
/** Reconstruct the baseline from the actual earlier read, not a model value. */
export function freshSavingsSource(step:string,sections:readonly CompositionDraftSection[],results:readonly CompositionResult[]):SavingsPlanSource|null{
 const section=freshSavingsPlanSection(sections,step),result=results.find(r=>r.key===step);
 if(!section||result?.kind!=='read'||!result.savingsPlan||!validateSavingsPlanSnapshot(result.savingsPlan,section.query,result.result))return null;
 return {node:{query:section.query},result:result.result,savingsPlan:result.savingsPlan};
}
