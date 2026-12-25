import {localMonthlyReportPlan} from '../../../packages/analyzer/src/next/monthly-financial-report.ts';
import {localSavingsReviewPlan,freshSavingsFollowup,freshSavingsGraphClauses} from '../../../packages/analyzer/src/next/savings-followup.ts';
import {explicitDependencyIntent} from '../../../packages/analyzer/src/next/explicit-dependencies.ts';
import {runtimeExplicitGraphSignal,maxCompositionSections,runtimeReportClauses,runtimeDependencySignal,explicitNewTaskBody,freshTaskParsingState} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {isDeepStrictEqual} from 'node:util';
import {compileTask,PreparationError} from '../../../packages/analyzer/src/next/tasks.ts';
import type {CompiledTask,Environment,Prepared,State} from '../../../packages/analyzer/src/next/tasks.ts';
import {localCalculatorIntent} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {localLoanIntent} from '../../../packages/analyzer/src/next/local-loan.ts';
import {equivalentAmountBound} from '../../../packages/analyzer/src/next/amount-bound-evidence.ts';
import {namedReadEvidence} from '../../../packages/analyzer/src/next/read-filters.ts';
import {localReportIntent,proveAmountReadSource} from '../../../packages/analyzer/src/next/local-report.ts';
import {localAnalysisIntent} from '../../../packages/analyzer/src/next/local-analysis.ts';
import {defaultDepositMonthlyAdditionRubles} from '../../../packages/analyzer/src/calculators.ts';
import {actionableClause} from './analyzer-next-clause.ts';
import {intentVersion,parseIntent} from '../../../packages/analyzer/src/next/intent.ts';
import {parseUnderstanding} from '../../../packages/analyzer/src/next/workflow.ts';
import {educationCompositionClauses} from '../../../packages/analyzer/src/next/education-composition.ts';
import type {ReportStep} from '../../../packages/analyzer/src/next/intent.ts';

function effective(task:Prepared){
 if(task.kind!=='calculation'||task.input.kind!=='deposit')return task;
 return {...task,input:{...task.input,monthlyAdditionRubles:task.input.monthlyAdditionRubles??defaultDepositMonthlyAdditionRubles}};
}

function comparable(compiled:CompiledTask|null){
 const p=compiled?.preparation;
 return p?.status==='ready'&&['read','calculation','loan'].includes(p.task.kind)?effective(p.task):null;
}

export function proveLocalTask(state:State,env:Environment){
 if(state.running||state.pending||state.failure)return null;
 const clause=actionableClause(env.question);
 const intent=localReportIntent({...env,question:clause},state)??localCalculatorIntent(clause,state);
 if(!intent||intent.action!=='read'&&intent.action!=='calculate')return null;
 try{
  const compiled=compileTask(state,env,intent);
  const proof=comparable(compiled);
  return proof||compiled.preparation.status==='waiting'?{intent,compiled,proof}:null;
 }catch(error){
  if(error instanceof PreparationError||error instanceof TypeError)return null;
  throw error;
 }
}

/** Reuse the complete local grammar for every independent clause.
 * Prove either every executable section or the exact saved graph and first
 * missing-field question. A waiting proof authorizes no financial read. */
function proveEducationComposition(state:State,env:Environment){
 const plan=educationCompositionClauses(env.question,maxCompositionSections);
 if(!plan)return null;
 const steps:ReportStep[]=[];
 for(const [i,question] of plan.parts.entries()){
  const key='s'+(i+1),role=plan.roles[i],presentation={format:'auto',detail:'normal'} as const;
  if(role){
   const before=steps.at(-1);
   if(role==='section'&&!before)return null;
   steps.push({key,after:role==='section'?[before!.key]:[],bindings:[],intent:{
    version:intentVersion,action:'explain',binding:{mode:'new'},presentation,
    parameters:{subject:role==='concept'?{kind:'concept',question}:{kind:'result',handle:before!.key}}
   }});continue;
  }
  const clause=actionableClause(question),part=proveLocalTask(state,{...env,question});
  const intent=part?.intent??localLoanIntent(clause,state);
  if(!intent||intent.binding.mode!=='new'||intent.action!=='read'&&intent.action!=='calculate')return null;
  steps.push({key,after:[],bindings:[],intent});
 }
 try{
  const intent=parseIntent({version:intentVersion,action:'report',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},parameters:{steps}});
  const compiled=compileTask(state,env,intent),p=compiled.preparation;
  return p.status==='ready'&&p.task.kind==='composed_report'||p.status==='waiting'&&p.code==='TASK_COMPOSITION_INPUT_REQUIRED'?{intent:compiled.intent,compiled}:null;
 }catch(error){if(error instanceof TypeError||error instanceof PreparationError)return null;throw error;}
}
/** Exact baseline and review clauses can be proved without either model. */
function proveFreshSavingsComposition(state:State,env:Environment){
 const graph=freshSavingsGraphClauses(env.question);if(!graph)return null;
 const steps:ReportStep[]=[];
 for(const [i,question] of graph.parts.entries()){
  const fresh=freshSavingsFollowup(question),presentation={format:'auto',detail:'normal'} as const;
  const intent:ReportStep['intent']|undefined=fresh?{version:intentVersion,action:'savings_review',binding:{mode:'new'},parameters:{requestQuote:question},presentation}:
   (localAnalysisIntent(question,state,env.date)??proveLocalTask(state,{...env,question})?.intent??localLoanIntent(question,state)) as ReportStep['intent']|undefined;
  if(!intent||intent.binding.mode!=='new'||!['read','calculate','savings_review'].includes(intent.action))return null;
  steps.push({key:'s'+(i+1),intent,after:[],bindings:[],...(graph.quoted?{sourceQuote:question}:{})});
 }
 try{
  const intent=parseIntent({version:intentVersion,action:'report',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},parameters:{steps}});
  const compiled=compileTask(state,env,intent),p=compiled.preparation;
  return p.status==='ready'&&p.task.kind==='composed_report'&&p.task.sections.some(s=>s.kind==='savings_review'&&(s.sourceStep||s.sourceSteps?.length))?{intent:compiled.intent,compiled}:null;
 }catch(error){if(error instanceof TypeError||error instanceof PreparationError)return null;throw error;}
}
export function proveLocalComposition(state:State,env:Environment){
 if(state.running)return null;
 if(explicitNewTaskBody(env.question)!==null){
  const isolated=freshTaskParsingState(state),body=explicitNewTaskBody(env.question)!;
  const proof=proveLocalComposition(isolated,{...env,question:body});
  if(!proof)return null;
  try{const compiled=compileTask(state,env,proof.intent);return compiled.preparation.status==='ready'||compiled.preparation.status==='waiting'?{intent:compiled.intent,compiled}:null;}
  catch(error){if(error instanceof TypeError||error instanceof PreparationError)return null;throw error;}
 }
 if(state.pending||state.failure)return null;
 const freshSavings=proveFreshSavingsComposition(state,env);if(freshSavings)return freshSavings;
 if(runtimeExplicitGraphSignal(env.question)){
  const intent=explicitDependencyIntent(state,env);if(!intent)return null;
  try{
   const compiled=compileTask(state,env,intent),p=compiled.preparation;
   return p.status==='ready'&&p.task.kind==='composed_report'||p.status==='waiting'&&p.code==='TASK_COMPOSITION_INPUT_REQUIRED'?{intent:compiled.intent,compiled}:null;
  }catch(error){if(error instanceof TypeError||error instanceof PreparationError)return null;throw error;}
 }
 if(runtimeDependencySignal(env.question))return null;
 const education=educationCompositionClauses(env.question,maxCompositionSections);
 if(education)return proveEducationComposition(state,env);
 const clauses=runtimeReportClauses(env.question);
 if(!clauses)return null;
 const parts=clauses.map(question=>{
  const e={...env,question},special=localMonthlyReportPlan(e,state)??localSavingsReviewPlan(e,state);
  if(special){try{const compiled=compileTask(state,e,special.intent);return {intent:special.intent,compiled,proof:compiled.preparation.status==='ready'?compiled.preparation.task:null};}catch(error){if(error instanceof TypeError||error instanceof PreparationError)return null;throw error;}}
  const proved=proveLocalTask(state,e);
  if(proved)return proved;
  // Loan grammar is reused only for a complete independent clause. Do
  // not change the existing single-task independent-verification gate.
  const intent=localLoanIntent(actionableClause(question),state);
  if(intent?.action!=='calculate'||intent.parameters.calculator!=='loan'||intent.binding.mode!=='new')return null;
  try{
   const compiled=compileTask(state,e,intent),proof=comparable(compiled);
   return proof||compiled.preparation.status==='waiting'?{intent,compiled,proof}:null;
  }catch(error){
   if(error instanceof PreparationError||error instanceof TypeError)return null;
   throw error;
  }
 });
 if(parts.some(part=>!part||part.intent.binding.mode!=='new'&&part.intent.action!=='savings_review')||
  !parts.some(part=>part&&['calculate','monthly_report','savings_review'].includes(part.intent.action)))return null;
 try{
  const expected=parts.map((part,index)=>{
   const p=part!.compiled.preparation,key='s'+(index+1);
   if(p.status==='waiting'){
    const draft=p.state.pending?.draft;
    if(p.code!=='TASK_INPUT_REQUIRED'||!draft||draft.kind!=='calculation'&&draft.kind!=='loan'||draft.unresolvedFields?.length||p.state.pending?.parent!==null||
      part!.intent.action!=='calculate'||!p.missing.length)return null;
    if(draft.kind==='loan')return {key,kind:'pending_loan',calculator:'loan',input:draft.input,presentation:part!.intent.presentation};
    return {key,kind:'bound_calculation',calculator:draft.calculator,input:draft.input,bindings:[],asOf:env.date,presentation:part!.intent.presentation};
   }
   if(!part!.proof||p.status!=='ready'||p.task.parent!==null&&p.task.kind!=='savings_review')return null;
   const task=p.task,presentation=task.presentation;
   if(task.kind==='monthly_report')return {key,kind:task.kind,request:task.request,global:task.global,presentation};
   if(task.kind==='savings_review')return {key,kind:task.kind,request:task.request,prior:task.prior,date:task.date,presentation};
   if(task.kind==='read')return {key,kind:'read',query:task.node.query,presentation};
   if(task.kind==='calculation')return {key,kind:'calculation',input:task.input,presentation};
   if(task.kind==='loan')return {key,kind:'loan',inputs:task.inputs,presentation};
   return null;
  });
  if(expected.some(section=>section===null))return null;
  const intent=parseIntent({version:intentVersion,action:'report',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},
   parameters:{steps:parts.map((part,index)=>({key:'s'+(index+1),after:[],bindings:[],intent:part!.intent}))}});
  const compiled=compileTask(state,env,intent);
  const preparation=compiled.preparation;
  const first=parts.findIndex(part=>part?.compiled.preparation.status==='waiting');
  if(first<0){
   if(preparation.status!=='ready'||preparation.task.kind!=='composed_report'||
      !isDeepStrictEqual(expected,preparation.task.sections))return null;
  }else{
   const child=parts[first]!.compiled.preparation;
   if(child.status!=='waiting'||preparation.status!=='waiting'||preparation.code!=='TASK_COMPOSITION_INPUT_REQUIRED')return null;
   const draft=preparation.state.pending?.draft,section=expected[first];
   if(draft?.kind!=='composed_report'||(section?.kind!=='bound_calculation'&&section?.kind!=='pending_loan')||
     !isDeepStrictEqual(expected,draft.sections)||!isDeepStrictEqual(child.missing,preparation.missing)||
     !isDeepStrictEqual(preparation.composition,{step:first+1,count:parts.length,calculator:section.calculator}))return null;
  }
  return {intent:compiled.intent,compiled};
 }catch(error){
  if(error instanceof PreparationError||error instanceof TypeError)return null;
  throw error;
 }
}

export function independentProof(state:State,env:Environment){
 return proveLocalTask(state,env)?.proof??null;
}

// A single positive branch with disjoint bank/category predicates is the
// same intersection as these direct filters, including on split operations.
// Never flatten alternatives, exclusions, inherited conflicts or other fields.
function comparableReadQuery(query:Extract<Prepared,{kind:'read'}>['node']['query']){
 const {rowSelection,...filter}=query.filter;
 if(rowSelection?.length!==1)return query;
 for(const {negated,filter:term} of rowSelection[0]!){
  const keys=Object.keys(term);
  if(negated||!keys.length||keys.some(key=>!['bankId','categoryIds','subcategoryIds'].includes(key)||Object.hasOwn(filter,key)))return query;
  Object.assign(filter,term);
 }
 return {...query,filter};
}

export function independentlyVerified(state:State,env:Environment,compiled:CompiledTask|null,proof=independentProof(state,env),compact=false){
 const task=comparable(compiled);
 if(!task||!proof)return false;
 // The full grammar established no detail instruction only for auto/normal.
 // Short is then a harmless default; a requested format or different binding
 // still needs exact equality, as does a model's detailed presentation.
 const presentation=proof.presentation.format==='auto'&&proof.presentation.detail==='normal'&&
  task.presentation.format==='auto'&&task.presentation.detail==='short'?proof.presentation:task.presentation;
 if(isDeepStrictEqual(proof,{...task,presentation}))return true;
 if(!compact||task.kind!=='read'||proof.kind!=='read'||task.parent!==null||proof.parent!==null)return false;
 const query=comparableReadQuery(task.node.query);
 if(query===task.node.query)return false;
 const {bank,categories,...other}=task.node.origins;
 // These origins only record that the equivalent atoms were written in the
 // logical branch. All scope and other provenance must still match exactly.
 const origins={...other,bank:query.filter.bankId!==task.node.query.filter.bankId?proof.node.origins.bank:bank,
  categories:query.filter.categoryIds!==task.node.query.filter.categoryIds?proof.node.origins.categories:categories};
 return isDeepStrictEqual(proof,{...task,presentation,node:{...task.node,query,origins}});
}

/**
 * A model can encode >1000 instead of quoting the question. Do not authorize
 * that number. Recompile a complete, uniquely segmented source read with the
 * user's literal, then compare both prepared reads, including other filters,
 * polarity, bindings and scope. No graph, clarification or mutation uses this.
 */
export function certifyStandaloneAmountRead(raw:unknown,state:State,env:Environment){
 if(state.pending||state.running||state.failure||!raw||typeof raw!=='object'||Array.isArray(raw)||
    Object.keys(raw).length!==2||!('relevance'in raw)||raw.relevance!=='financial'||!('intent'in raw))return null;
 try{
  const intent=parseIntent(raw.intent);
  if(intent.action!=='read'||intent.binding.mode!=='new'||intent.parameters.groupFilter)return null;
  const edits=intent.parameters.conditions,amounts=edits.filter(e=>e.field==='amount');
  if(amounts.length!==1||amounts[0]!.op!=='set')return null;
  const proposed=amounts[0]!.expression,source=proveAmountReadSource(env);
  if(!source)return null;
  // Even a literal substring may invert an operator ("выше" in "не выше")
  // or truncate a decimal. No other review may silently approve that change.
  if(!equivalentAmountBound(proposed,source.quote))return 'conflict' as const;
  // No model-side unit conversion or ±1 substitution is executed.
  const parameters={...intent.parameters,conditions:edits.map(e=>e.op!=='set'?e:{...e,
   expression:e.field==='amount'?source.quote:(namedReadEvidence(e.field,e.expression,env)??e.expression)})};
  const normalized={...intent,parameters};
  const expected=compileTask(state,env,source.intent),proof=comparable(expected);
  const compiled=compileTask(state,env,normalized);
  if(!proof||proof.kind!=='read'||!independentlyVerified(state,env,compiled,proof,true))return null;
  return {value:{relevance:'financial' as const,intent:normalized},compiled,proof,changed:proposed!==source.quote};
 }catch(e){if(e instanceof PreparationError||e instanceof TypeError)return null;throw e;}
}

/** Versioned at the decision boundary. The guarded ledger keeps the raw JSON.
 * Only fully proven, read-only interpretations may recover this envelope. */
export function restoreBareUnderstanding(raw:unknown,state:State,env:Environment,proof:Prepared|null){
 if(!proof||!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const keys=Object.keys(raw);
 if(keys.length!==5||!['version','action','binding','parameters','presentation'].every(key=>Object.hasOwn(raw,key)))return null;
 try{
  const intent=parseIntent(raw);
  if(intent.action!=='read'&&intent.action!=='calculate')return null;
  const compiled=compileTask(state,env,intent);
  return independentlyVerified(state,env,compiled,proof)?{reply:{relevance:'financial' as const,intent},compiled}:null;
 }catch(error){
  if(error instanceof TypeError||error instanceof PreparationError)return null;
  throw error;
 }
}

export type LocalTaskProof=NonNullable<ReturnType<typeof proveLocalTask>>;
/** Only an executable interpretation that contradicts a complete server
 * reading can trigger semantic escalation. Ambiguity and invalid plans cannot. */
export function contradictsIndependentProof(raw:unknown,state:State,env:Environment,proof=independentProof(state,env),compact=false){
 if(!proof)return false;
 try{
  const {intent}=parseUnderstanding(raw,state,env.question);
  if(!intent)return false;
  const task=comparable(compileTask(state,env,intent));
  // Different task kinds or presentation/binding alone are insufficient.
  const samePresentation=task&&(isDeepStrictEqual(task.presentation,proof.presentation)||compact&&
   task.presentation.format==='auto'&&task.presentation.detail==='short'&&proof.presentation.format==='auto'&&proof.presentation.detail==='normal');
  if(!task||task.kind!==proof.kind||task.parent!==proof.parent||!samePresentation)return false;
  if(task.kind==='read'&&proof.kind==='read')return !isDeepStrictEqual(task.node.query,proof.node.query)&&(!compact||!isDeepStrictEqual(comparableReadQuery(task.node.query),proof.node.query));
  if(task.kind==='calculation'&&proof.kind==='calculation')return !isDeepStrictEqual(task.input,proof.input);
  if(task.kind==='loan'&&proof.kind==='loan')return !isDeepStrictEqual(task.inputs,proof.inputs);
  return false;
 }catch(error){
  if(error instanceof PreparationError||error instanceof TypeError)return false;
  throw error;
 }
}

/** Independently compile every read, then compare the entire guarded report.
 * A complete proof is eligible for local execution with either model state;
 * it is not a license to accept an unverified model response. */
export function proveIndependentReadComposition(state:State,env:Environment){
 if(state.running)return null;
 if(explicitNewTaskBody(env.question)!==null){
  const proof=proveIndependentReadComposition(freshTaskParsingState(state),{...env,question:explicitNewTaskBody(env.question)!});
  if(!proof)return null;
  try{const compiled=compileTask(state,env,proof.intent);return compiled.preparation.status==='ready'&&compiled.preparation.task.kind==='read_report'?{intent:compiled.intent,compiled}:null;}
  catch(error){if(error instanceof TypeError||error instanceof PreparationError)return null;throw error;}
 }
 if(state.pending||state.failure)return null;
 const clauses=runtimeReportClauses(env.question);
 if(!clauses||runtimeDependencySignal(env.question))return null;
 const parts=clauses.map(question=>proveLocalTask(state,{...env,question}));
 if(parts.some(part=>!part||part.intent.action!=='read'||part.intent.binding.mode!=='new'||part.compiled.preparation.status!=='ready'||part.compiled.preparation.task.kind!=='read'||part.compiled.preparation.task.parent!==null))return null;
 try{
  const intent=parseIntent({version:intentVersion,action:'report',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},
   parameters:{steps:parts.map((part,index)=>({key:'s'+(index+1),sourceQuote:clauses[index],after:[],bindings:[],intent:part!.intent}))}});
  const compiled=compileTask(state,env,intent),p=compiled.preparation;
  const expected=parts.map(part=>{const x=part!.compiled.preparation;return x.status==='ready'&&x.task.kind==='read'?{query:x.task.node.query,presentation:x.task.presentation}:null;});
  return p.status==='ready'&&p.task.kind==='read_report'&&isDeepStrictEqual(p.task.queries,expected)?{intent:compiled.intent,compiled}:null;
 }catch(error){if(error instanceof TypeError||error instanceof PreparationError)return null;throw error;}
}
export function independentlyVerifiedComposition(state:State,env:Environment,compiled:CompiledTask|null){
 const candidate=compiled?.preparation;
 if(candidate?.status!=='ready'||!['read_report','composed_report'].includes(candidate.task.kind))return false;
 const proof=candidate.task.kind==='read_report'?proveIndependentReadComposition(state,env):proveLocalComposition(state,env);
 return proof?.compiled.preparation.status==='ready'&&isDeepStrictEqual(candidate.task,proof.compiled.preparation.task);
}
