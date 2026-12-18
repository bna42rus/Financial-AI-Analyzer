import {setTimeout as delay} from 'node:timers/promises';
import type {Pool,PoolClient} from 'pg';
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

type Waiter={owner:string;stopAt:number;attempt:(stopAt:number)=>Promise<void>;resolve:()=>void;reject:(error:unknown)=>void;timer?:ReturnType<typeof setTimeout>};
type Queue={waiters:Waiter[];blocked:Map<string,number>;active:Waiter|null};
const queues=new Map<string,Queue>();
const pollMs=50;
/** Aggregate process-local backlog, without exposing user or request data. */
export function dispatchQueueDepth(project:string){return queues.get(project)?.waiters.length??0;}

function remove(queue:Queue,waiter:Waiter){
 const index=queue.waiters.indexOf(waiter);if(index>=0)queue.waiters.splice(index,1);
 if(waiter.timer!==undefined)clearTimeout(waiter.timer);
}
function expireWaiter(queue:Queue,waiter:Waiter){
 if(queue.active===waiter||!queue.waiters.includes(waiter))return;
 const remaining=waiter.stopAt-performance.now();
 if(remaining>0){waiter.timer=setTimeout(()=>expireWaiter(queue,waiter),Math.ceil(remaining));return;}
 remove(queue,waiter);waiter.reject(new AssistantError('ASSISTANT_DISPATCH_BUSY'));
}
function rotateOwner(queue:Queue,owner:string){
 const rest=queue.waiters.filter(w=>w.owner!==owner),own=queue.waiters.filter(w=>w.owner===owner);
 queue.waiters.splice(0,queue.waiters.length,...rest,...own);
}

/** One short admission transaction at a time per project in this process.
 * A saturated user is temporarily skipped; a saturated project waits.
 * Rotate owners after successful admission, preserve FIFO within each
 * owner. Unconditional continuation priority was measured and rejected:
 * it prematurely expired fresh slots, reducing completed tasks.
 * SQL locks/reservations still arbitrate between processes and accounts.
 * No database connection is retained across the poll or model request. */
async function drain(project:string,queue:Queue){
 try{
  while(queue.waiters.length){
   const now=performance.now();
   for(const w of [...queue.waiters])if(now>=w.stopAt){remove(queue,w);w.reject(new AssistantError('ASSISTANT_DISPATCH_BUSY'));}
   if(!queue.waiters.length)break;
   for(const [owner,until] of queue.blocked)if(until<=now||!queue.waiters.some(w=>w.owner===owner))queue.blocked.delete(owner);
   const waiter=queue.waiters.find(w=>!queue.blocked.has(w.owner));
   if(!waiter){
    await delay(Math.max(0,Math.min(pollMs,...queue.waiters.map(w=>w.stopAt-performance.now()))));
    continue;
   }
   try{
    queue.active=waiter;
    assertDispatchTime(waiter.stopAt);
    await waiter.attempt(waiter.stopAt);
    remove(queue,waiter);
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
   }finally{queue.active=null;}
  }
 }catch(error){
  for(const w of [...queue.waiters]){remove(queue,w);w.reject(error);}
 }finally{
  if(queues.get(project)===queue)queues.delete(project);
 }
}

export function awaitDispatchAdmission(project:string,attempt:(stopAt:number)=>Promise<void>,deadline:number|undefined,scope:{owner:string}):Promise<void>{
 const existing=queues.get(project);
 if(existing&&existing.waiters.length>=dispatchLimits.queueSize)return Promise.reject(new AssistantError('ASSISTANT_DISPATCH_BUSY'));
 const stopAt=Math.min(performance.now()+dispatchLimits.queueMs,deadline??Infinity);
 if(!Number.isFinite(stopAt)||stopAt<=performance.now())return Promise.reject(new AssistantError('ASSISTANT_DISPATCH_BUSY'));
 const queue:Queue=existing??{waiters:[],blocked:new Map<string,number>(),active:null};
 return new Promise<void>((resolve,reject)=>{
  const waiter:Waiter={owner:scope.owner,attempt,stopAt,resolve,reject};
  queue.waiters.push(waiter);
  waiter.timer=setTimeout(()=>expireWaiter(queue,waiter),Math.max(1,Math.ceil(stopAt-performance.now())));
  if(!existing){queues.set(project,queue);void drain(project,queue);}
 });
}

/** Never race a mutating DB transaction against a detached timeout. A queued
 * connection can be abandoned safely, but a started transaction must finish
 * its rollback (or leave its ambiguous receipt for reconciliation). */
export function assertDispatchTime(stopAt:number){
 if(!Number.isFinite(stopAt)||performance.now()>=stopAt)throw new AssistantError('ASSISTANT_DISPATCH_BUSY');
}
// pg does not expose a cancellation API for a queued connect(). Keep
// a timed-out acquisition as a fence until the pool actually releases it;
// do not create an unbounded hidden queue behind a saturated pool.
const abandonedConnections=new WeakMap<Pool,number>();
function dispatchConnection(pool:Pool,stopAt:number):Promise<PoolClient>{
 assertDispatchTime(stopAt);
 if(abandonedConnections.has(pool))throw new AssistantError('ASSISTANT_DISPATCH_BUSY');
 return new Promise((resolve,reject)=>{
  let expired=false;
  const done=()=>{const left=(abandonedConnections.get(pool)??1)-1;if(left>0)abandonedConnections.set(pool,left);else abandonedConnections.delete(pool);};
  const timer=setTimeout(()=>{expired=true;abandonedConnections.set(pool,(abandonedConnections.get(pool)??0)+1);reject(new AssistantError('ASSISTANT_DISPATCH_BUSY'));},Math.max(1,Math.ceil(stopAt-performance.now())));
  void pool.connect().then(db=>{
   clearTimeout(timer);
   if(expired||performance.now()>=stopAt){
    db.release();
    if(expired)done();else reject(new AssistantError('ASSISTANT_DISPATCH_BUSY'));
   }else resolve(db);
  },error=>{clearTimeout(timer);if(expired)done();else reject(error);});
 });
}
/** PostgreSQL 18: transaction timeout is cumulative, unlike statement and
 * lock timeout. The final fence is BEFORE COMMIT, never after a successful
 * commit: a durable sent marker must not be discarded or retried. */
export async function dispatchTransaction<T>(pool:Pool,userId:string,stopAt:number,action:(db:PoolClient)=>Promise<T>):Promise<T>{
 const db=await dispatchConnection(pool,stopAt);
 let destroy=false,committing=false,connectionError:Error|undefined;
 // A transaction timeout is FATAL. pg may also emit an asynchronous error
 // while the client is checked out, including between two statements.
 const onError=(error:Error)=>{destroy=true;connectionError=error;};
 db.on('error',onError);
 const commitMarginMs=25,cleanupMarginMs=200;
 try{
  assertDispatchTime(stopAt-commitMarginMs);
  await db.query('BEGIN');
  const remaining=Math.max(1,Math.floor(stopAt-performance.now()));
  assertDispatchTime(stopAt-commitMarginMs);
  await db.query("SELECT set_config('app.user_id',$1,true),set_config('jit','off',true),set_config('transaction_timeout',$2,true),set_config('lock_timeout',$3,true),set_config('statement_timeout',$4,true)",
   [userId,(remaining+cleanupMarginMs)+'ms',Math.min(5000,remaining)+'ms',Math.min(12000,remaining)+'ms']);
  assertDispatchTime(stopAt);
  const result=await action(db);
  if(connectionError)throw connectionError;
  assertDispatchTime(stopAt-commitMarginMs);
  committing=true;
  await db.query('COMMIT');
  return result;
 }catch(error){
  // Any failed COMMIT acknowledgement is ambiguous at this boundary. A
  // subsequent successful ROLLBACK cannot prove COMMIT did not happen.
  // Discard the connection and reconcile the durable marker before retry.
  if(committing){destroy=true;throw new AssistantError('AI_COST_RECONCILIATION_REQUIRED');}
  let rolledBack=false;
  if(!destroy)try{rolledBack=(await db.query('ROLLBACK')).command==='ROLLBACK';}catch{destroy=true;}
  const code=(connectionError as {code?:string}|undefined)?.code??(error as {code?:string})?.code;
  // A lock timeout can occur before the outer deadline. A confirmed rollback
  // makes it safe to report transient contention without claiming a send.
  if(code==='55P03'&&rolledBack&&!destroy)throw new AssistantError('ASSISTANT_DISPATCH_BUSY');
  if(code==='25P04'||performance.now()>=stopAt-commitMarginMs)throw new AssistantError('ASSISTANT_DISPATCH_BUSY');
  throw error;
 }finally{db.release(destroy);db.removeListener('error',onError);}
}
