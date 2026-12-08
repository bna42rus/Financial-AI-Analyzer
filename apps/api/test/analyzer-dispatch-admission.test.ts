import {test} from 'node:test';
import assert from 'node:assert/strict';
import {awaitDispatchAdmission,dispatchQueueDepth,projectDispatchLimit,dispatchLimits,userDispatchCapacityCode} from '../src/analyzer-dispatch-admission.ts';
const enqueue=(project:string,owner:string,attempt:()=>Promise<void>,deadline?:number)=>
 awaitDispatchAdmission(project,attempt,deadline,{owner});
test('project concurrency is explicit, bounded and defaults to the old value',()=>{
 assert.equal(projectDispatchLimit(undefined),4);
 for(const n of [1,4,8,12,16])assert.equal(projectDispatchLimit(String(n)),n);
 for(const raw of ['', '0','17','20','4.5',' 4','4 ','04','NaN','*','Infinity'])assert.throws(()=>projectDispatchLimit(raw),/ANALYZER_DISPATCH_CONFIGURATION_DENIED/);
 assert.equal(dispatchLimits.activeUser,2);assert.equal(dispatchLimits.queueSize,64);
});
test('saturated owner cannot block others, including fresh classification, and all waiters clean up',async()=>{
 const project='unit/user-fairness',order:string[]=[];
 let blocked=true;
 const a=enqueue(project,'a',async()=>{if(blocked)throw Error(userDispatchCapacityCode);order.push('a');});
 const b=enqueue(project,'a',async()=>{if(blocked)throw Error(userDispatchCapacityCode);order.push('a2');});
 await enqueue(project,'b',async()=>{order.push('b');});
 await enqueue(project,'classifier',async()=>{order.push('classifier');});
 assert.deepEqual(order,['b','classifier']);blocked=false;
 await Promise.all([a,b]);assert.deepEqual(order,['b','classifier','a','a2']);assert.equal(dispatchQueueDepth(project),0);
});
test('owners rotate while preserving admission order within each owner',async()=>{
 const project='unit/priority',order:string[]=[];
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 const head=enqueue(project,'head',async()=>{await gate;});
 const queued=[enqueue(project,'a',async()=>{order.push('fresh-a');}),
  enqueue(project,'b',async()=>{order.push('fresh-b');}),
  enqueue(project,'a',async()=>{order.push('cont-a');}),
  enqueue(project,'a',async()=>{order.push('cont-a2');}),
  enqueue(project,'b',async()=>{order.push('cont-b');}),
  enqueue(project,'b',async()=>{order.push('cont-b2');})];
 release();await Promise.all([head,...queued]);
 assert.deepEqual(order,['fresh-a','fresh-b','cont-a','cont-b','cont-a2','cont-b2']);
 assert.equal(dispatchQueueDepth(project),0);
});
test('project saturation does not admit work; expiry and non-capacity errors do not retry',async()=>{
 const project='unit/project-full';
 let attempts=0;const until=performance.now()+130;
 const blocked=enqueue(project,'a',async()=>{attempts++;throw Error('AI_DISPATCH_CAPACITY');},until);
 const next=enqueue(project,'b',async()=>{attempts++;throw Error('AI_DISPATCH_CAPACITY');},until);
 const all=await Promise.allSettled([blocked,next]);
 for(const r of all){assert.equal(r.status,'rejected');if(r.status==='rejected')assert.match(String(r.reason),/ASSISTANT_DISPATCH_BUSY/);}
 assert.ok(attempts>=1&&attempts<=8);
 let terminal=0;
 await assert.rejects(enqueue(project,'a',async()=>{terminal++;throw Error('AI_COST_RECONCILIATION_REQUIRED');}),/AI_COST_RECONCILIATION_REQUIRED/);
 assert.equal(terminal,1);assert.equal(dispatchQueueDepth(project),0);
 await enqueue(project,'b',async()=>{});assert.equal(dispatchQueueDepth(project),0);
});
test('queue remains bounded and short admission attempts are serialized',async()=>{
 const project='unit/queue-bound';
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 let active=0,peak=0,calls=0;
 const attempt=async()=>{calls++;active++;peak=Math.max(peak,active);await gate;active--;};
 const waiting=Array.from({length:64},(_,i)=>enqueue(project,'owner-'+i,attempt));
 assert.equal(dispatchQueueDepth(project),64);
 await assert.rejects(enqueue(project,'overflow',attempt),/ASSISTANT_DISPATCH_BUSY/);
 release();await Promise.all(waiting);assert.equal(calls,64);assert.equal(peak,1);assert.equal(dispatchQueueDepth(project),0);
});

test('waiters expire even behind a slow active transaction, without starting expired work',async()=>{
 const project='unit/active-deadline';let release!:()=>void;
 const gate=new Promise<void>(r=>{release=r;});
 const head=enqueue(project,'head',async()=>{await gate;});
 let entered=0;
 try{
  const until=performance.now()+30;
  await assert.rejects(enqueue(project,'expired',async()=>{entered++;},until),/ASSISTANT_DISPATCH_BUSY/);
  assert.equal(entered,0);assert.equal(dispatchQueueDepth(project),1);
 }finally{release();await head;}
 assert.equal(dispatchQueueDepth(project),0);
});
test('admission provides the original absolute fence to each retry',async()=>{
 const project='unit/deadline-fence',deadline=performance.now()+300,seen:number[]=[];
 await awaitDispatchAdmission(project,async stopAt=>{
  seen.push(stopAt);
  if(seen.length===1)throw Error('AI_DISPATCH_CAPACITY');
 },deadline,{owner:'a'});
 assert.deepEqual(seen,[deadline,deadline]);
});


test('unknown COMMIT acknowledgement requires reconciliation and never reuses or retries that client',async()=>{
 const {dispatchTransaction}=await import('../src/analyzer-dispatch-admission.ts');
 const {EventEmitter}=await import('node:events');
 const queries:string[]=[],released:boolean[]=[];
 const db=Object.assign(new EventEmitter(),{async query(sql:string){queries.push(sql);if(sql==='COMMIT')throw Error('lost acknowledgement');return {rows:[]};},release(destroy:boolean){released.push(destroy);}});
 const pool={connect:async()=>db} as unknown as import('pg').Pool;
 let writes=0;
 await assert.rejects(awaitDispatchAdmission('unit/commit-unknown',stopAt=>dispatchTransaction(pool,'owner',stopAt,async()=>{writes++;}),performance.now()+2000,{owner:'owner'}),/AI_COST_RECONCILIATION_REQUIRED/);
 assert.equal(writes,1);assert.deepEqual(released,[true]);assert.equal(queries.at(-1),'COMMIT');assert.ok(!queries.includes('ROLLBACK'));assert.equal(dispatchQueueDepth('unit/commit-unknown'),0);
});
test('non-finite queue deadline never enters an admission attempt',async()=>{
 let calls=0;await assert.rejects(enqueue('unit/invalid-deadline','a',async()=>{calls++;},NaN),/ASSISTANT_DISPATCH_BUSY/);
 assert.equal(calls,0);assert.equal(dispatchQueueDepth('unit/invalid-deadline'),0);
});
