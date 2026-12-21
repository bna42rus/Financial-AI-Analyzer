import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import type {Pool,PoolClient} from 'pg';

/** Delay delivery of a genuine ACK only for the already committed native
 * sent journal in one disposable scoped request. The transport's own
 * monotonic deadline and private not-sent proof are never replaced. */
export async function delayAcknowledgedScopedSend<T>(pool:Pool,requestId:string,inspect:()=>Promise<void>,attempt:()=>Promise<T>){
 const patched=new Map<PoolClient,PoolClient['query']>();
 let acknowledged=0;
 const inject=(db:PoolClient)=>{
  if(patched.has(db))return;
  const query=db.query;patched.set(db,query);let entered=false;
  db.query=((sql:unknown,...args:unknown[])=>{
   const returned=Reflect.apply(query,db,[sql,...args]);
   if(typeof sql!=='string')return returned;
   const parameters=args[0];
   if(sql.includes('INSERT INTO finance.assistant_run(')&&Array.isArray(parameters)&&parameters[1]===requestId&&typeof parameters[3]==='string'){
    const receipt=JSON.parse(parameters[3]);
    if(receipt.calls?.length===1&&receipt.calls[0]?.state==='sent')return Promise.resolve(returned).then(result=>{
     entered=result.rowCount===1;return result;
    });
   }
   if(sql==='ROLLBACK'){entered=false;return returned;}
   if(sql==='COMMIT'&&entered){
    entered=false;
    return Promise.resolve(returned).then(async result=>{
     assert.equal(result.command,'COMMIT');assert.equal(++acknowledged,1);
     await inspect();
     // The existing private scoped turn budgets 8 seconds, not a fake clock.
     // No transport attempt runs while the reservation/real journal is visible.
     await delay(8100);
     return result;
    });
   }
   return returned;
  }) as typeof query;
 };
 pool.on('acquire',inject);
 try{return await attempt();}
 finally{
  pool.removeListener('acquire',inject);
  for(const [db,query] of patched)db.query=query;
  assert.equal(acknowledged,1,'real already-committed reservation acknowledgement was observed');
 }
}
