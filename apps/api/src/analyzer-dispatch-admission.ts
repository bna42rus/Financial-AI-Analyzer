import {setTimeout as delay} from 'node:timers/promises';
import type {PoolClient} from 'pg';
import {AssistantError} from '../../../packages/analyzer/src/assistant-plan.ts';
import type {CostPolicy} from './analyzer-cost.ts';

/** Server-only explicit setting. Default is unchanged until live acceptance;
 * the 16 ceiling is NOT a shared limiter across projects/environments. */
export function projectDispatchLimit(raw:string|undefined):number{
 if(raw===undefined)return 4;
 if(!/^(?:[1-9]|1[0-6])$/u.test(raw))throw new Error('ANALYZER_DISPATCH_CONFIGURATION_DENIED');
 return Number(raw);
}
export const dispatchLimits=Object.freeze({activeProject:projectDispatchLimit(process.env.CASHNEURO_ANALYZER_PROJECT_CONCURRENCY),activeUser:2,queueSize:64,queueMs:25_000,holdSeconds:150});
export const userDispatchCapacityCode='AI_USER_DISPATCH_CAPACITY';

export async function lockDispatchProject(db:PoolClient,project:string){
 await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['assistant-monthly:'+project]);
}

export async function dispatchProjectState(db:PoolClient,policy:CostPolicy){
 return (await db.query<{active:string;reconcile:boolean;spent:string;held:string}>(
  'SELECT * FROM commerce.analyzer_project_admission($1,$2,$3)',
  [policy.projectId,policy.projectPeriodStart,policy.projectPeriodEnd])).rows[0]!;
}

type Waiter={owner:string;continuation:boolean;stopAt:number;attempt:()=>Promise<void>;resolve:()=>void;reject:(error:unknown)=>void};
type Queue={waiters:Waiter[];blocked:Map<string,number>;continuationBurst:number};
const queues=new Map<string,Queue>();
const pollMs=50, maxContinuationBurst=2;
/** Aggregate process-local backlog, without exposing user or request data. */
export function dispatchQueueDepth(project:string){return queues.get(project)?.waiters.length??0;}

function remove(queue:Queue,waiter:Waiter){queue.waiters.splice(queue.waiters.indexOf(waiter),1);}
function rotateOwner(queue:Queue,owner:string){
 const rest=queue.waiters.filter(w=>w.owner!==owner),own=queue.waiters.filter(w=>w.owner===owner);
 queue.waiters.splice(0,queue.waiters.length,...rest,...own);
}

/** One short admission transaction at a time per project in this process.
 * A saturated user is temporarily skipped; a saturated project waits.
 * Round-robin owners within eligible classes, at most two successful
 * continuation admissions before a fresh admission when one is eligible.
 * SQL locks/reservations still arbitrate between processes and accounts.
 * No database connection is retained across the poll or model request. */
async function drain(project:string,queue:Queue){
 try{
  while(queue.waiters.length){
   const now=performance.now();
   for(const w of [...queue.waiters])if(now>=w.stopAt){remove(queue,w);w.reject(new AssistantError('ASSISTANT_DISPATCH_BUSY'));}
   if(!queue.waiters.length)break;
   for(const [owner,until] of queue.blocked)if(until<=now||!queue.waiters.some(w=>w.owner===owner))queue.blocked.delete(owner);
   const eligible=queue.waiters.filter(w=>!queue.blocked.has(w.owner));
   const fresh=eligible.find(w=>!w.continuation),continuation=eligible.find(w=>w.continuation);
   const waiter=continuation&&(!fresh||queue.continuationBurst<maxContinuationBurst)?continuation:fresh;
   if(!waiter){
    await delay(Math.max(0,Math.min(pollMs,...queue.waiters.map(w=>w.stopAt-performance.now()))));
    continue;
   }
   try{
    await waiter.attempt();
    remove(queue,waiter);
    queue.continuationBurst=waiter.continuation?Math.min(maxContinuationBurst,queue.continuationBurst+1):0;
    rotateOwner(queue,waiter.owner);
    waiter.resolve();
   }catch(error){
    if(error instanceof Error&&error.message===userDispatchCapacityCode){
     queue.blocked.set(waiter.owner,performance.now()+pollMs);
     rotateOwner(queue,waiter.owner);
    }else if(error instanceof Error&&error.message==='AI_DISPATCH_CAPACITY'){
     await delay(Math.max(0,Math.min(pollMs,...queue.waiters.map(w=>w.stopAt-performance.now()))));
    }else{
     remove(queue,waiter);waiter.reject(error);
    }
   }
  }
 }catch(error){
  for(const w of queue.waiters.splice(0))w.reject(error);
 }finally{
  if(queues.get(project)===queue)queues.delete(project);
 }
}

export function awaitDispatchAdmission(project:string,attempt:()=>Promise<void>,deadline:number|undefined,scope:{owner:string;continuation:boolean}):Promise<void>{
 const existing=queues.get(project);
 if(existing&&existing.waiters.length>=dispatchLimits.queueSize)return Promise.reject(new AssistantError('ASSISTANT_DISPATCH_BUSY'));
 const stopAt=Math.min(performance.now()+dispatchLimits.queueMs,deadline??Infinity);
 if(stopAt<=performance.now())return Promise.reject(new AssistantError('ASSISTANT_DISPATCH_BUSY'));
 const queue=existing??{waiters:[],blocked:new Map<string,number>(),continuationBurst:0};
 return new Promise<void>((resolve,reject)=>{
  queue.waiters.push({owner:scope.owner,continuation:scope.continuation,attempt,stopAt,resolve,reject});
  if(!existing){queues.set(project,queue);void drain(project,queue);}
 });
}
