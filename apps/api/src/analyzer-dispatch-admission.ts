import {setTimeout as delay} from 'node:timers/promises';
import type {PoolClient} from 'pg';
import {AssistantError} from '../../../packages/analyzer/src/assistant-plan.ts';
import type {CostPolicy} from './analyzer-cost.ts';

export const dispatchLimits={activeProject:4,activeUser:2,queueSize:64,queueMs:25_000,holdSeconds:150} as const;

export async function lockDispatchProject(db:PoolClient,project:string){
 await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['assistant-monthly:'+project]);
}

export async function dispatchProjectState(db:PoolClient,policy:CostPolicy){
 return (await db.query<{active:string;reconcile:boolean;spent:string;held:string}>(
  'SELECT * FROM commerce.analyzer_project_admission($1,$2,$3)',
  [policy.projectId,policy.projectPeriodStart,policy.projectPeriodEnd])).rows[0]!;
}

type Waiter={ready:()=>void};
const queues=new Map<string,Waiter[]>();
/** Aggregate process-local backlog, without user or financial data. */
export function dispatchQueueDepth(project:string){return queues.get(project)?.length??0;}

/** One FIFO per process for short admission attempts, outside all DB locks.
 * Atomic project/user limits in the ledger arbitrate between processes. */
export async function awaitDispatchAdmission(project:string,attempt:()=>Promise<void>,deadline?:number){
 const queue=queues.get(project)??[];
 if(queue.length>=dispatchLimits.queueSize)throw new AssistantError('ASSISTANT_DISPATCH_BUSY');
 const stopAt=Math.min(performance.now()+dispatchLimits.queueMs,deadline??Infinity);
 let wake!:()=>void;
 const turn=new Promise<void>(resolve=>{wake=resolve;});
 const waiter={ready:wake};
 queues.set(project,queue);
 queue.push(waiter);
 if(queue.length===1)wake();
 const timer=new AbortController();
 try{
  await Promise.race([turn,delay(Math.max(0,stopAt-performance.now()),undefined,{signal:timer.signal})]);
  while(performance.now()<stopAt){
   try{await attempt();return;}
   catch(error){
    if(!(error instanceof Error)||error.message!=='AI_DISPATCH_CAPACITY')throw error;
    await delay(Math.min(50,Math.max(0,stopAt-performance.now())));
   }
  }
  throw new AssistantError('ASSISTANT_DISPATCH_BUSY');
 }finally{
  timer.abort();
  const head=queue[0]===waiter;
  queue.splice(queue.indexOf(waiter),1);
  if(!queue.length)queues.delete(project);
  else if(head)queue[0]!.ready();
 }
}
