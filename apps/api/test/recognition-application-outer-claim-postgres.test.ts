/** Offline HTTP + isolated PG: the only injected failure discards an already
 * real database COMMIT acknowledgement. It cannot grant an execution token. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {test} from 'node:test';
import {Pool,type PoolClient} from 'pg';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';
import {createSyntheticSharedBudgetTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionApplicationSemanticRuntime} from '../src/analyzer-recognition-application-semantic-runtime.ts';
import {retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {createServer} from '../src/server.ts';
import {supportsApplicationOuterClaim} from '../src/analyzer-recognition-application-outer-claim.ts';
const port=39768,mixed='Покажи сумму расходов за январь 2024 года; отдельно: Термин: аннуитетный платёж. О чём тут вообще речь?';
const migration=new URL('../../../packages/database/migrations/0078_analyzer_semantic_outer_claim.sql',import.meta.url);
const command=promisify(execFile);
async function discardOneAck<T>(pool:Pool,id:string,attempt:()=>Promise<T>){
 const originals=new Map<PoolClient,PoolClient['query']>();let lost=0,rivalChecked=0;
 function capture(db:PoolClient){if(originals.has(db))return;const query=db.query;originals.set(db,query);let entered=false,repeat:{sql:string;args:string[]}|undefined;
  db.query=((sql:unknown,...args:unknown[])=>{const run=Reflect.apply(query,db,[sql,...args]);
   if(typeof sql==='string'&&sql.includes('UPDATE finance.analyzer_task_request t SET semantic_outer_claim=')&&Array.isArray(args[0])&&args[0][1]===id)
    {const copied=[...args[0]];return Promise.resolve(run).then(x=>{entered=x.rowCount===1;if(entered)repeat={sql,args:copied};return x;});}
   if(sql==='ROLLBACK')entered=false;
   if(sql==='COMMIT'&&entered){entered=false;return Promise.resolve(run).then(async x=>{assert.equal(x.command,'COMMIT');assert.equal(++lost,1);assert.ok(repeat);
    // While the winning lease is still live, independently reconstructed SQL
    // admission on a second real connection cannot obtain the same slot.
    const rival=await pool.connect();try{await rival.query('BEGIN');await rival.query("SELECT set_config('app.user_id',$1,true)",[repeat.args[0]]);
     assert.equal((await rival.query('SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2 AND execution_token=$3 AND execution_until>clock_timestamp() AND semantic_outer_claim=$4',
      [repeat.args[0],id,repeat.args[5],repeat.args[9]])).rowCount,1);
     assert.equal((await rival.query(repeat.sql,[...repeat.args])).rowCount,0);await rival.query('ROLLBACK');rivalChecked++;
    }finally{rival.release();}
    throw Error('LOCAL_TEST_NATIVE_CLAIM_ACK_LOST');});}
   return run;}) as typeof query;
 }
 pool.on('acquire',capture);
 try{return await attempt();}finally{pool.removeListener('acquire',capture);for(const [db,q] of originals)db.query=q;assert.equal(lost,1);assert.equal(rivalChecked,1,'independent losing CAS observed while the winning lease was current');}
}
test('stock native outer claim: 0077→0078, rollback, restore, atomic creation, lost COMMIT, cold and partial-source isolation',{timeout:140000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget',true),{pg,config,generation,owner}=h;
 let calls=0,outbound=0;
 async function start(){const p=createSyntheticSharedBudgetTestAssistantProvider(pg.finance,owner.id,'scoped_36','test/scoped-concept/shared-ai-budget/outer-claim',async()=>{outbound++;throw Error('FORBIDDEN');});
  const rt=await createRecognitionApplicationSemanticRuntime(config,h.open(),p,owner.id,async wire=>{calls++;const q=JSON.parse(JSON.parse(wire).messages[1].content).original;
   return JSON.stringify({tasks:[{action:'explain',subject:'financial_concept',parameters:{financial_question:q}}]});});
  const s=await createServer(config,undefined,rt);try{await s.fastify.listen({host:'127.0.0.1',port});}catch(e){await s.close();retireRecognitionDeterministicRuntime(rt);throw e;}
  return async()=>{try{await s.close();}finally{retireRecognitionDeterministicRuntime(rt);}};
 }
 let stop=await start();
 const post=async(path:string,body:object,cookie='')=>{const r=await fetch(config.baseURL+path,{method:'POST',headers:{origin:config.origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
  return {s:r.status,v:await r.json(),cookie:r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')};};
 try{
  const auth=await post('/auth/sign-in/email',{email:owner.email,password:owner.password});assert.equal(auth.s,200);const cookie=auth.cookie;
  const g=await post('/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}},cookie);assert.equal(g.s,200);
  async function fresh(text:string){const chatId=randomUUID(),c=await post('/finance/analyzer-chat',{id:chatId,create:true},cookie);assert.equal(c.s,200);return {id:randomUUID(),chatId,chatEpoch:c.v.chatEpoch,generation,globalRevision:g.v.revision,text};}
  const send=(b:Awaited<ReturnType<typeof fresh>>)=>post('/finance/analyzer-task',b,cookie);
  const inspect=async(id:string)=>(await pg.owner.query(`SELECT t.state,t.semantic_outer_claim AS claim,c.state AS cost,c.settled_atoms::text AS spent,
   s.state AS slot,(SELECT COALESCE(sum(units),0)::int FROM commerce.analyzer_usage u WHERE u.user_id=t.user_id AND u.request_id=t.id) AS units,(SELECT count(*)::int FROM finance.analyzer_message m WHERE m.user_id=t.user_id AND m.id=t.id) AS messages
   FROM finance.analyzer_task_request t JOIN commerce.analyzer_request s ON (s.user_id,s.request_id)=(t.user_id,t.id)
   JOIN commerce.ai_cost_reservation c ON (c.user_id,c.request_id,c.step)=(s.user_id,s.request_id,s.step)
   WHERE t.user_id=$1 AND t.id=$2`,[owner.id,id])).rows[0];
  const old=await fresh('Покажи сумму расходов за январь 2024 года');assert.equal((await send(old)).s,200);
  const unready=await fresh(mixed),stopped=await send(unready);assert.equal(stopped.s,409,JSON.stringify(stopped.v));assert.equal(calls,0);
  assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2',[owner.id,unready.id])).rows[0].n,0);
  const sql=await readFile(migration,'utf8'),admin=await pg.owner.connect();try{
   assert.equal(await supportsApplicationOuterClaim(admin),false);
   const perms=async()=>(await admin.query(`SELECT relacl::text,relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='finance.analyzer_task_request'::regclass`)).rows[0];const before=await perms();
   await admin.query('BEGIN');await admin.query(sql);assert.equal(await supportsApplicationOuterClaim(admin),true);
   // An identical column and function name but a drifted body is not the
   // reviewed schema. This transaction is disposable and restores 0077.
   const redefinition=sql.slice(sql.indexOf('CREATE FUNCTION'),sql.indexOf('REVOKE ALL')).replace('CREATE FUNCTION','CREATE OR REPLACE FUNCTION').replace('RETURN NEW;','-- Equivalent action, unreviewed body.\nRETURN NEW;');
   await admin.query(redefinition);assert.equal(await supportsApplicationOuterClaim(admin),false);await admin.query('ROLLBACK');assert.equal(await supportsApplicationOuterClaim(admin),false);
   await admin.query('BEGIN');await admin.query(sql);await admin.query('COMMIT');assert.equal(await supportsApplicationOuterClaim(admin),true);assert.deepEqual(await perms(),before);
   assert.equal((await admin.query("SELECT count(*)::int AS n FROM unnest(ARRAY['finance_api','control_api','mail_finance','mail_control']) a WHERE has_function_privilege(a,'finance.fixed_semantic_outer_claim()','EXECUTE')")).rows[0].n,0);
  }finally{admin.release();}
  assert.equal((await send(old)).s,200);assert.equal(calls,0);
  const won=await fresh(mixed),pair=await Promise.all([send(won),send({...won})]);assert.ok(pair.some(x=>x.s===200),JSON.stringify(pair));assert.ok(pair.every(x=>x.s===200||x.s===409));
  const signed=pair.find(x=>x.s===200)!.v;assert.match(signed.answer.text,/410,00/u);assert.equal(calls,1);const row=await inspect(won.id);assert.match(row.claim,/^[a-f0-9]{64}$/u);
  assert.deepEqual([row.state,row.slot,row.cost,row.spent,row.units,row.messages],['completed','completed','settled','11840000000',1,1]);
  const lost=await fresh(mixed),failure=await discardOneAck(pg.finance,lost.id,()=>send(lost));assert.equal(failure.s,409,JSON.stringify(failure.v));assert.equal(failure.v.code,'AI_COST_RECONCILIATION_REQUIRED');assert.equal(calls,2);
  const stranded=await inspect(lost.id);assert.match(stranded.claim,/^[a-f0-9]{64}$/u);assert.notEqual(stranded.claim,row.claim);
  assert.deepEqual([stranded.state,stranded.slot,stranded.cost,stranded.spent,stranded.units,stranded.messages],['pending','received','settled','11840000000',0,0]);
  await assert.rejects(pg.owner.query('UPDATE finance.analyzer_task_request SET semantic_outer_claim=NULL WHERE user_id=$1 AND id=$2',[owner.id,lost.id]),/IMMUTABLE_SEMANTIC_OUTER_CLAIM/);
  await stop();stop=await start();const replay=await send({...won});assert.equal(replay.s,200,JSON.stringify(replay.v));assert.equal(replay.v.result.replayed,true);assert.deepEqual(replay.v.answer,signed.answer);
  const refuse=await send({...lost});assert.equal(refuse.s,409);assert.equal(refuse.v.code,'AI_COST_RECONCILIATION_REQUIRED');assert.equal(calls,2);assert.deepEqual(await inspect(lost.id),stranded);
  if(process.env.CASHNEURO_TEST_PG_DUMP_RESTORE==='1'){
   const url=new URL(process.env.SECURITY_TEST_DATABASE_URL!),name=pg.finance.options.database!,clone='finance_security_restore_'+randomUUID().replace(/-/gu,'');
   assert.equal(url.hostname,'127.0.0.1');assert.match(name,/^finance_security_test_[a-f0-9]{16}$/u);assert.match(clone,/^finance_security_restore_[a-f0-9]{32}$/u);
   const dir=await mkdtemp(join(tmpdir(),'cashneuro-fence-backup-')),file=join(dir,'synthetic.dump');const ctl=new Pool({connectionString:url.href});url.pathname='/'+name;
   const cloned=new URL(url.href);cloned.pathname='/'+clone;const read=new Pool({connectionString:cloned.href});let created=false;
   try{await command('pg_dump',['--format=custom','--file',file,'--dbname',url.href]);await ctl.query(`CREATE DATABASE ${clone}`);created=true;
    await command('pg_restore',['--exit-on-error','--dbname',cloned.href,file]);
    const restored=(await read.query('SELECT id,state,semantic_outer_claim AS claim FROM finance.analyzer_task_request WHERE user_id=$1 AND id=ANY($2::uuid[])',[owner.id,[won.id,lost.id]])).rows;
    assert.deepEqual(restored.find(r=>r.id===won.id),{id:won.id,state:'completed',claim:row.claim});assert.deepEqual(restored.find(r=>r.id===lost.id),{id:lost.id,state:'pending',claim:stranded.claim});
    await assert.rejects(read.query('UPDATE finance.analyzer_task_request SET semantic_outer_claim=NULL WHERE user_id=$1 AND id=$2',[owner.id,lost.id]),/IMMUTABLE_SEMANTIC_OUTER_CLAIM/);
   }finally{await read.end();try{if(created)await ctl.query(`DROP DATABASE ${clone}`);}finally{await ctl.end();await rm(dir,{recursive:true,force:true});}}
  }
  await h.withdraw(1,'01');const stale=await send(won);assert.ok(stale.s!==200||stale.v.answer.mode==='unavailable');assert.equal(calls,2);
 }finally{await stop();assert.equal(outbound,0);}
});
