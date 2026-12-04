import {isDeepStrictEqual} from 'node:util';
import {compileTask,PreparationError} from '../../../packages/analyzer/src/next/tasks.ts';
import type {CompiledTask,Environment,Prepared,State} from '../../../packages/analyzer/src/next/tasks.ts';
import {localCalculatorIntent} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {localReportIntent} from '../../../packages/analyzer/src/next/local-report.ts';
import {defaultDepositMonthlyAdditionRubles} from '../../../packages/analyzer/src/calculators.ts';

function effective(task:Prepared){
 if(task.kind!=='calculation'||task.input.kind!=='deposit')return task;
 return {...task,input:{...task.input,monthlyAdditionRubles:task.input.monthlyAdditionRubles??defaultDepositMonthlyAdditionRubles}};
}

/** Re-parse the entire actionable clause independently. An affirmative
 * comparison is proof only for an executable read or calculation. */
export function independentlyVerified(state:State,env:Environment,compiled:CompiledTask|null){
 if(!compiled||compiled.preparation.status!=='ready'||state.running||state.pending||
   !['read','calculation','loan'].includes(compiled.preparation.task.kind))return false;
 const clause=/^(?:хочу (?:узнать|посчитать|проверить)|помоги(?:те)? (?:узнать|посчитать|проверить))\s*:\s*(\S[\s\S]*)$/iu.exec(env.question.trim())?.[1];
 if(!clause)return false;
 const independent=localReportIntent({...env,question:clause},state)??localCalculatorIntent(clause,state);
 if(!independent||independent.action!=='read'&&independent.action!=='calculate')return false;
 try{
  const prepared=compileTask(state,env,independent).preparation;
  return prepared.status==='ready'&&isDeepStrictEqual(effective(prepared.task),effective(compiled.preparation.task));
 }catch(error){
  if(error instanceof PreparationError||error instanceof TypeError)return false;
  throw error;
 }
}
