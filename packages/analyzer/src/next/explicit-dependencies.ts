import {localMonthlyReportPlan} from './monthly-financial-report.ts';
import {localSavingsReviewPlan} from './savings-followup.ts';
import {explicitNewTaskBody} from './independent-composition.ts';
/** Fully consumed explicit source references create a deterministic graph.
 * No generated number, extra prerequisite or source action is accepted.
 * Natural requests outside this narrow proof keep the reviewed graph path. */
import {intentVersion} from './intent.ts';
import type {Intent,ReportStep} from './intent.ts';
import type {Environment,State} from './tasks.ts';
import {runtimeExplicitGraphSignal,explicitDependencyReference,runtimeReportClauses,sourceQuotedClauses} from './independent-composition.ts';
import {localBoundCalculation,localCalculatorIntent} from './local-calculators.ts';
import {localLoanIntent} from './local-loan.ts';
import {localReportIntent} from './local-report.ts';
import {explicitFactKey} from './composition-fact-registry.ts';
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
    if(!source||!['calculate','read','monthly_report','savings_review'].includes(source.intent.action))return null;
    const fact=explicitFactKey(source.intent.action==='calculate'?source.intent.parameters.calculator:source.intent.action,reference.factPhrase,source.intent.action==='read'?source.intent.parameters.metric:null);
    if(!fact)return null;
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
