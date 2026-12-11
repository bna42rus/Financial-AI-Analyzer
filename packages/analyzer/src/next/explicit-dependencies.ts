import {localMonthlyReportPlan} from './monthly-financial-report.ts';
import {localSavingsReviewPlan} from './savings-followup.ts';
import {explicitNewTaskBody} from './independent-composition.ts';
/** Fully consumed explicit source references create a deterministic graph.
 * No generated number, extra prerequisite or source action is accepted.
 * Natural requests outside this narrow proof keep the reviewed graph path. */
import {intentVersion} from './intent.ts';
import type {Intent,ReportStep} from './intent.ts';
import type {Environment,State} from './tasks.ts';
import {runtimeExplicitGraphSignal,explicitDependencyReference,explicitDependencyReferences,compositionReference,runtimeReportClauses,sourceQuotedClauses} from './independent-composition.ts';
import {localBoundCalculation,localCalculatorIntent} from './local-calculators.ts';
import {localLoanIntent} from './local-loan.ts';
import {localReportIntent} from './local-report.ts';
import {explicitFactKey} from './composition-fact-registry.ts';
import {canonicalFinancial} from './financial-equality.ts';

function referencedFact(source:ReportStep|undefined,factPhrase:string){
 const intent=source?.intent;
 if(intent?.action==='explain'){
  const {subject}=intent.parameters;
  if(subject.kind==='specialized_read'||subject.kind==='aggregate_read')return explicitFactKey(subject.analysis.mode==='cohort_refund_share'?'refund_cohort':subject.analysis.mode,factPhrase);
 }
 if(!intent||!['calculate','read','monthly_report','savings_review'].includes(intent.action))return null;
 const read=intent.action==='read'?intent.parameters:null;
 return explicitFactKey(intent.action==='calculate'?intent.parameters.calculator:intent.action,factPhrase,read?.metric,read?.groupFilter?.operation==='set');
}

/** Reviewable syntax still requires backward, whole-section references. */
export function reviewableExplicitGraph(question:string){
 const clauses=runtimeReportClauses(question);
 if(!clauses)return false;
 const references=clauses.map(explicitDependencyReferences);
 return references.some(list=>list.length>0)&&references.every((list,i)=>list.every(ref=>ref.index>=0&&ref.index<i&&ref.factPhrase));
}

/** An unavailable ancestor can block a requested action without publishing
 * a placeholder fact or attempting to compile the blocked action's inputs. */
export function blockedReportSteps(question:string,steps:readonly ReportStep[]):Map<string,string[]>|null{
 const blocked=new Map<string,string[]>();
 if(!steps.some(step=>step.intent.action==='unavailable'))return blocked;
 const clauses=sourceQuotedClauses(question,steps);
 if(!clauses)return null;
 const unavailable=new Set<string>(),earlier=new Set<string>();
 for(const [index,step] of steps.entries()){
  const clause=clauses[index]!;
  if(step.intent.action==='unavailable'){
   if(step.after.length||step.bindings.length||compositionReference(clause))return null;
   unavailable.add(step.key);
  }else{
   const causes=step.after.filter(key=>unavailable.has(key));
   if(causes.length){
    if(step.bindings.length||step.after.some(key=>!earlier.has(key))||!compositionReference(clause))return null;
    const references=explicitDependencyReferences(clause);
    if(references.length){
     const named=new Set(references.map(ref=>ref.index>=0&&ref.index<index?steps[ref.index]?.key:undefined));
     if(named.has(undefined)||named.size!==step.after.length||step.after.some(key=>!named.has(key)))return null;
    }
    blocked.set(step.key,[...step.after]);
    unavailable.add(step.key);
   }
  }
  earlier.add(step.key);
 }
 return unavailable.size<steps.length?blocked:null;
}

/** Prove source ordinal and fact independently from the model's target field.
 * If the local calculator recognizes the destination, also pin its fields
 * and literals. Only this stronger proof permits capital-specific bindings. */
export function reviewedExplicitBindings(question:string,steps:readonly ReportStep[]):Set<string>|null{
 const clauses=sourceQuotedClauses(question,steps);
 const blocked=blockedReportSteps(question,steps);
 if(!clauses||!blocked)return null;
 const capitalProof=new Set<string>();
 let found=false;
 for(const [index,step] of steps.entries()){
  const clause=clauses[index]!,references=explicitDependencyReferences(clause);
  if(!references.length)continue;
  found=true;
  if(blocked.has(step.key))continue;
  const expected=references.map(ref=>{
   const source=ref.index>=0&&ref.index<index?steps[ref.index]:undefined;
   const fact=referencedFact(source,ref.factPhrase);
   return source&&fact?canonicalFinancial([source.key,fact]):null;
  });
  const actual=step.bindings.map(binding=>canonicalFinancial([binding.step,binding.fact]));
  if(expected.includes(null)||canonicalFinancial(expected.sort())!==canonicalFinancial(actual.sort()))return null;
  const local=localBoundCalculation(clause);
  if(!local)continue;
  const child=step.intent;
  const edits=(value:typeof local.intent.parameters)=>value.edits.map(edit=>edit.op==='set'?{field:edit.field,op:edit.op,value:edit.value}:edit)
   .sort((a,b)=>a.field.localeCompare(b.field));
  if(child.action!=='calculate'||child.parameters.calculator!==local.intent.parameters.calculator||
    canonicalFinancial(edits(child.parameters))!==canonicalFinancial(edits(local.intent.parameters))||
    local.references.some(ref=>!step.bindings.some(binding=>binding.field===ref.field&&binding.step===steps[ref.index]?.key&&binding.fact===referencedFact(steps[ref.index],ref.factPhrase))))return null;
  capitalProof.add(step.key);
 }
 return found?capitalProof:null;
}

export function explicitDependencyIntent(state:State,env:Environment):Extract<Intent,{action:'report'}>|null{
 if(state.running||state.pending||state.failure||!runtimeExplicitGraphSignal(env.question))return null;
 const clauses=runtimeReportClauses(env.question);
 if(!clauses)return null;
 // Each source is new. No hidden reuse of the active financial result.
 const isolated:State={...state,active:null,history:[],pending:null,running:null,failure:null};
 const steps:ReportStep[]=[];
 const presentation={format:'auto',detail:'normal'} as const;
 for(const [i,question] of clauses.entries()){
  const key='s'+(i+1);
  if(explicitDependencyReference(question)){
   const part=localBoundCalculation(question);
   if(!part)return null;
   const bindings:ReportStep['bindings']=[];
   for(const reference of part.references){
    const source=steps[reference.index];
    const fact=referencedFact(source,reference.factPhrase);
    if(!source||!fact)return null;
    bindings.push({field:reference.field,step:source.key,fact});
   }
   steps.push({key,sourceQuote:question,after:[...new Set(bindings.map(b=>b.step))],bindings,intent:part.intent});
  }else{
   const special=localMonthlyReportPlan({...env,question},isolated)??localSavingsReviewPlan({...env,question},explicitNewTaskBody(env.question)!==null?isolated:state);
   const intent=special?.intent??localReportIntent({...env,question},isolated)??localLoanIntent(question,isolated)??localCalculatorIntent(question,isolated);
   if(!intent||intent.binding.mode!=='new'&&intent.action!=='savings_review'||intent.action!=='read'&&intent.action!=='calculate'&&intent.action!=='monthly_report'&&intent.action!=='savings_review'||intent.presentation.format!=='auto'||intent.presentation.detail!=='normal')return null;
   steps.push({key,sourceQuote:question,after:[],bindings:[],intent});
  }
 }
 if(!sourceQuotedClauses(env.question,steps)||!steps.some(s=>s.bindings.length))return null;
 return {version:intentVersion,action:'report',binding:{mode:'new'},presentation,parameters:{steps}};
}
