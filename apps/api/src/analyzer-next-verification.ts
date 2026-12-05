import {isDeepStrictEqual} from 'node:util';
import {compileTask,PreparationError} from '../../../packages/analyzer/src/next/tasks.ts';
import type {CompiledTask,Environment,Prepared,State} from '../../../packages/analyzer/src/next/tasks.ts';
import {localCalculatorIntent} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {localReportIntent} from '../../../packages/analyzer/src/next/local-report.ts';
import {defaultDepositMonthlyAdditionRubles} from '../../../packages/analyzer/src/calculators.ts';
import {actionableClause} from './analyzer-next-clause.ts';
import {intentVersion,parseIntent} from '../../../packages/analyzer/src/next/intent.ts';
import {independentReportClauses} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {parseUnderstanding} from '../../../packages/analyzer/src/next/workflow.ts';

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

/** Reuse the complete local grammar for each whole independent clause.
 * Do not turn a partial local match or a missing input into a proof. */
export function proveLocalComposition(state:State,env:Environment){
 if(state.running||state.pending||state.failure)return null;
 const clauses=independentReportClauses(env.question);
 if(!clauses)return null;
 const parts=clauses.map(question=>proveLocalTask(state,{...env,question}));
 if(parts.some(part=>!part?.proof||part.intent.binding.mode!=='new')||
  !parts.some(part=>part?.intent.action==='calculate'))return null;
 try{
  const intent=parseIntent({version:intentVersion,action:'report',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},
   parameters:{steps:parts.map((part,index)=>({key:'s'+(index+1),after:[],bindings:[],intent:part!.intent}))}});
  const compiled=compileTask(state,env,intent);
  const preparation=compiled.preparation;
  if(preparation.status!=='ready'||preparation.task.kind!=='composed_report')return null;
  // A local proof must survive the outer report's normalisation unchanged.
  const expected=parts.map((part,index)=>{
   const p=part!.compiled.preparation;
   if(p.status!=='ready')return null;
   const task=p.task,key='s'+(index+1),presentation=task.presentation;
   if(task.kind==='read')return {key,kind:'read',query:task.node.query,presentation};
   if(task.kind==='calculation')return {key,kind:'calculation',input:task.input,presentation};
   if(task.kind==='loan')return {key,kind:'loan',inputs:task.inputs,presentation};
   return null;
  });
  if(expected.some(section=>section===null)||!isDeepStrictEqual(expected,preparation.task.sections))return null;
  return {intent:compiled.intent,compiled};
 }catch(error){
  if(error instanceof PreparationError||error instanceof TypeError)return null;
  throw error;
 }
}

export function independentProof(state:State,env:Environment){
 return proveLocalTask(state,env)?.proof??null;
}

export function independentlyVerified(state:State,env:Environment,compiled:CompiledTask|null,proof=independentProof(state,env)){
 const task=comparable(compiled);
 if(!task||!proof)return false;
 // The full grammar established no detail instruction only for auto/normal.
 // Short is then a harmless default; a requested format or different binding
 // still needs exact equality, as does a model's detailed presentation.
 const presentation=proof.presentation.format==='auto'&&proof.presentation.detail==='normal'&&
  task.presentation.format==='auto'&&task.presentation.detail==='short'?proof.presentation:task.presentation;
 return isDeepStrictEqual(proof,{...task,presentation});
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
export function contradictsIndependentProof(raw:unknown,state:State,env:Environment,proof=independentProof(state,env)){
 if(!proof)return false;
 try{
  const {intent}=parseUnderstanding(raw,state,env.question);
  if(!intent)return false;
  const task=comparable(compileTask(state,env,intent));
  // Different task kinds or presentation/binding alone are insufficient.
  if(!task||task.kind!==proof.kind||task.parent!==proof.parent||!isDeepStrictEqual(task.presentation,proof.presentation))return false;
  if(task.kind==='read'&&proof.kind==='read')return !isDeepStrictEqual(task.node.query,proof.node.query);
  if(task.kind==='calculation'&&proof.kind==='calculation')return !isDeepStrictEqual(task.input,proof.input);
  if(task.kind==='loan'&&proof.kind==='loan')return !isDeepStrictEqual(task.inputs,proof.inputs);
  return false;
 }catch(error){
  if(error instanceof PreparationError||error instanceof TypeError)return false;
  throw error;
 }
}
