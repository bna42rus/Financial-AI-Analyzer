import {isDeepStrictEqual} from 'node:util';
import {compileTask,PreparationError} from '../../../packages/analyzer/src/next/tasks.ts';
import type {CompiledTask,Environment,Prepared,State} from '../../../packages/analyzer/src/next/tasks.ts';
import {localCalculatorIntent} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {localReportIntent} from '../../../packages/analyzer/src/next/local-report.ts';
import {defaultDepositMonthlyAdditionRubles} from '../../../packages/analyzer/src/calculators.ts';
import {actionableClause} from './analyzer-next-clause.ts';
import {parseUnderstanding} from '../../../packages/analyzer/src/next/workflow.ts';

function effective(task:Prepared){
 if(task.kind!=='calculation'||task.input.kind!=='deposit')return task;
 return {...task,input:{...task.input,monthlyAdditionRubles:task.input.monthlyAdditionRubles??defaultDepositMonthlyAdditionRubles}};
}

function comparable(compiled:CompiledTask|null){
 const p=compiled?.preparation;
 return p?.status==='ready'&&['read','calculation','loan'].includes(p.task.kind)?effective(p.task):null;
}

export function independentProof(state:State,env:Environment){
 if(state.running||state.pending||state.failure)return null;
 const clause=actionableClause(env.question);
 const independent=localReportIntent({...env,question:clause},state)??localCalculatorIntent(clause,state);
 if(!independent||independent.action!=='read'&&independent.action!=='calculate')return null;
 try{return comparable(compileTask(state,env,independent));}
 catch(error){
  if(error instanceof PreparationError||error instanceof TypeError)return null;
  throw error;
 }
}

export function independentlyVerified(state:State,env:Environment,compiled:CompiledTask|null){
 const task=comparable(compiled);
 return !!task&&isDeepStrictEqual(independentProof(state,env),task);
}

/** Only an executable interpretation that contradicts a complete server
 * reading can trigger semantic escalation. Ambiguity and invalid plans cannot. */
export function contradictsIndependentProof(raw:unknown,state:State,env:Environment){
 const proof=independentProof(state,env);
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
