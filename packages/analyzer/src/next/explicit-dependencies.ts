import {localMonthlyReportPlan} from './monthly-financial-report.ts';
import {localSavingsReviewPlan} from './savings-followup.ts';
import {explicitNewTaskBody} from './independent-composition.ts';
/** Fully consumed explicit source references create a deterministic graph.
 * No generated number, extra prerequisite or source action is accepted.
 * Natural requests outside this narrow proof keep the reviewed graph path. */
import {intentVersion} from './intent.ts';
import type {CalculationParameters,Intent,ReportStep} from './intent.ts';
import type {CompositionDraftSection,Environment,State} from './tasks.ts';
import {runtimeExplicitGraphSignal,explicitDependencyReference,explicitDependencyReferences,compositionReference,runtimeReportClauses,sourceQuotedClauses} from './independent-composition.ts';
import {localBoundCalculation,localCalculatorIntent} from './local-calculators.ts';
import {localLoanIntent} from './local-loan.ts';
import {localReportIntent} from './local-report.ts';
import {explicitFactKey} from './composition-fact-registry.ts';
import {canonicalFinancial} from './financial-equality.ts';
import {sectionCalculator} from './composition-revision.ts';
import {publicBankCalculator} from './public-bank-scenario.ts';

function referencedFact(source:ReportStep|undefined,factPhrase:string){
 const intent=source?.intent;
 if(intent?.action==='goal'||intent?.action==='contract')return explicitFactKey(intent.action==='goal'?'goal':'contract_terms',factPhrase);
 if(intent?.action==='source'&&intent.parameters.kind==='bank_offer_scenario')return explicitFactKey(publicBankCalculator(intent.parameters.product),factPhrase);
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
    if(step.after.some(key=>!earlier.has(key))||!compositionReference(clause))return null;
    const references=explicitDependencyReferences(clause);
    if(references.length){
     if(step.bindings.length)return null;
     const named=new Set(references.map(ref=>ref.index>=0&&ref.index<index?steps[ref.index]?.key:undefined));
     if(named.has(undefined)||named.size!==step.after.length||step.after.some(key=>!named.has(key)))return null;
    }else if(step.bindings.length&&step.after.some(key=>!step.bindings.some(binding=>binding.step===key)))return null;
    blocked.set(step.key,[...step.after]);
    unavailable.add(step.key);
   }
  }
  earlier.add(step.key);
 }
 return unavailable.size<steps.length?blocked:null;
}

function restoredFact(section:CompositionDraftSection|undefined,phrase:string){
 if(!section)return null;
 if(section.kind==='read')return explicitFactKey('read',phrase,section.query.metric,!!section.query.options?.groupFilter);
 if(section.kind==='specialized_read')return explicitFactKey(section.request.mode,phrase);
 if(section.kind==='public_bank_scenario')return explicitFactKey(publicBankCalculator(section.scenario.request.product),phrase);
 return explicitFactKey(sectionCalculator(section)??section.kind,phrase);
}
function comparableEdits(parameters:CalculationParameters){
 return parameters.edits.map(edit=>edit.op==='set'?{field:edit.field,op:edit.op,value:edit.value}:edit)
  .sort((a,b)=>a.field.localeCompare(b.field));
}

/** Re-prove numbered edges against the actual replacement output. Missing
 * bindings can be reconstructed only when the destination has a complete
 * deterministic parse. Other expressions need reviewed, typed edges. */
export function restoreReportStep(step:ReportStep,quote:string,sections:readonly CompositionDraftSection[]):{step:ReportStep;capitalProof?:ReadonlySet<string>}|null{
 const references=explicitDependencyReferences(quote);
 if(!references.length)return step.after.length&&step.intent.action!=='explain'&&!step.bindings.length?null:{step};
 const expected=references.map(ref=>{
  const source=sections[ref.index],fact=restoredFact(source,ref.factPhrase);
  return source&&fact?{step:source.key,fact}:null;
 });
 if(expected.some(value=>!value))return null;
 const local=localBoundCalculation(quote);
 if(local){
  if(step.intent.action!=='calculate'||local.intent.parameters.calculator!==step.intent.parameters.calculator)return null;
  const bindings=local.references.map(ref=>({field:ref.field,step:sections[ref.index]?.key??'',fact:restoredFact(sections[ref.index],ref.factPhrase)??''}));
  if(bindings.some(binding=>!binding.step||!binding.fact))return null;
  const edges=new Set(bindings.map(binding=>binding.step));
  if(edges.size!==step.after.length||step.after.some(key=>!edges.has(key)))return null;
  const ordered=(edges:ReportStep['bindings'])=>[...edges].sort((a,b)=>a.field.localeCompare(b.field));
  if(step.bindings.length&&(canonicalFinancial(ordered(step.bindings))!==canonicalFinancial(ordered(bindings))||
   canonicalFinancial(comparableEdits(step.intent.parameters))!==canonicalFinancial(comparableEdits(local.intent.parameters))))return null;
  return {step:{...step,bindings,intent:local.intent},capitalProof:new Set([step.key])};
 }
 const fields=step.bindings.map(({step,fact})=>({step,fact}));
 const sorted=(items:unknown[])=>items.map(canonicalFinancial).sort();
 return canonicalFinancial(sorted(fields))===canonicalFinancial(sorted(expected))?{step}:null;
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
  if(child.action!=='calculate'||child.parameters.calculator!==local.intent.parameters.calculator||
    canonicalFinancial(comparableEdits(child.parameters))!==canonicalFinancial(comparableEdits(local.intent.parameters))||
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
