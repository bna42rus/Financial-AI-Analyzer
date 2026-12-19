/** Actual isolated PostgreSQL. Model replies are scripted, never language-quality evidence. */
import {test,before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {postgresFixture} from './postgres.ts';
import {prepareFinance} from '../src/finance.ts';
import {analyzerChat} from '../src/analyzer.ts';
import {cancelAnalyzerTask,analyzerTaskContext} from '../src/analyzer-task-store.ts';
import {settleAssistantCall} from '../src/assistant-db-accounting.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {runNextRequest,nextStoreVersion} from '../src/analyzer-next-store.ts';
import type {NextStoreContext,NextExecution} from '../src/analyzer-next-store.ts';
import {nextModelCall} from '../src/analyzer-next-model-call.ts';
import {reviewNextUnderstanding,nextReviewVersion} from '../src/analyzer-next-review.ts';
import {restoreNextSession} from '../src/analyzer-next-checkpoint.ts';
import {pilotPrompt,pilotSchema} from '../../../packages/analyzer/src/next/pilot.ts';
import {intentVersion,parseIntent} from '../../../packages/analyzer/src/next/intent.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {AssistantModel} from '../src/assistant-workflow.ts';
import type {Understanding} from '../../../packages/analyzer/src/next/workflow.ts';

let pg:Awaited<ReturnType<typeof postgresFixture>>,provider:ReturnType<typeof createTestAssistantProvider>;
const key=randomBytes(32);let posts=0,engines=0,reads=0,accept=true,unknown=false,afterDispatch:(()=>Promise<void>)|undefined;
before(async()=>{pg=await postgresFixture();provider=createTestAssistantProvider(pg.finance,async()=>{throw Error('No external HTTP');},{projectId:'test/next-store',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'});});
after(async()=>{await pg?.close();});
async function within<T>(action:(db:PoolClient)=>Promise<T>,user='first'){
 const db=await pg.finance.connect();try{await db.query('BEGIN');await prepareFinance(db,user);const result=await action(db);await db.query('COMMIT');return result;}catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}
beforeEach(async()=>{
 posts=0;engines=0;reads=0;accept=true;unknown=false;afterDispatch=undefined;
 await pg.owner.query('TRUNCATE identity.auth_user,finance.workspace,commerce.access_cycle,commerce.ai_project_budget CASCADE');
 for(const user of ['first','second'])await seedUser(user);
});
async function seedUser(user:string){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic',$2,true,now(),now())",[user,user+'@example.test']);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[user]);
  await within(async db=>{await db.query("INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,'Europe/Moscow')",[user]);},user);
  await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')",[user]);
  await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[user]);
}
async function body(user='first'){return within(async db=>{
 const chat=await analyzerChat(db,user,{id:randomUUID(),create:true}),workspace=(await db.query('SELECT generation FROM finance.workspace WHERE user_id=$1',[user])).rows[0];
 return {id:randomUUID(),chatId:chat.id,chatEpoch:chat.chatEpoch!,generation:workspace.generation as string,globalRevision:0,text:'Кредит 100000 рублей под 10% на 24 месяца'};
},user);}
const loan=(edits:unknown[],binding:unknown={mode:'new'})=>({version:intentVersion,action:'calculate',binding,parameters:{calculator:'loan',edits},presentation:{format:'auto',detail:'normal'}});
const initial=()=>loan([{field:'principalRubles',op:'set',value:'100000',quote:'100000 рублей'},{field:'annualRatePercent',op:'set',value:'10',quote:'10%'},{field:'months',op:'set',value:24,quote:'24 месяца'}]);
function engine(raw:unknown=initial(),concurrent=false){
 return async(context:NextStoreContext):Promise<NextExecution>=>{
  engines++;const {session,environment,journal}=context;
  const model:AssistantModel={bound:provider.model.bound,async complete(input,before){
   await before();posts++;
   if(!concurrent)assert.equal(Number((await pg.owner.query("SELECT count(*) AS n FROM commerce.ai_cost_reservation WHERE state='reserved'")).rows[0].n),1,'reserve must commit before transport');
   await afterDispatch?.();if(unknown)throw Error('private transport detail');
   const value=input.phase==='understand'?{relevance:'financial',intent:raw}:{version:nextReviewVersion,decision:accept?'accept':'reject',conditions:[{quote:environment.question,covered:accept}]};
   return {value,usage:{modelVersion:provider.model.bound.modelVersion,inputTokens:100,outputTokens:50}};
  }};
  const result=await session.run(environment,{async understand(input){return (await nextModelCall(model,journal,{phase:'understand',prompt:pilotPrompt,input,schema:pilotSchema})).value;}},{current:()=>environment,
   async authorize(){await context.within(async()=>{});},
   review:(input,reply)=>reviewNextUnderstanding(input,reply,session.snapshot(),environment,model,journal),
   tools:{async guard(){await context.within(async()=>{});},async read(){reads++;throw Error('No private financial read in these loan cases');}}});
  return {result,answer:{registryVersion,mode:result.status==='completed'?'ai':'unavailable',text:'Синтетический результат'}};
 };
}
const run=(b:Awaited<ReturnType<typeof body>>,execute=engine(),user='first')=>runNextRequest(pg.finance,user,b,provider,key,async()=>{},execute);
const count=async(table:string)=>Number((await pg.owner.query('SELECT count(*) AS n FROM '+table)).rows[0].n);
const snapshot=async(b:Awaited<ReturnType<typeof body>>)=>(await pg.owner.query("SELECT conversation FROM finance.assistant_conversation WHERE user_id='first' AND chat_id=$1",[b.chatId])).rows[0]?.conversation;

test('PostgreSQL persists context, response and one usage unit; new sessions replay without another provider call',async()=>{
 const b=await body(),first=await run(b);assert.equal(first.result.status,'completed');assert.equal(posts,2);assert.equal(reads,0);
 assert.equal(await count('finance.analyzer_message'),1);assert.equal(await count('commerce.analyzer_usage'),1);
 const saved=await snapshot(b),state=restoreNextSession({ownerId:'first',chatId:b.chatId,chatEpoch:b.chatEpoch,generation:b.generation},saved,key).snapshot();assert.equal(state.history.length,1);
 const again=await run(b,async()=>{throw Error('Completed request must not execute');});assert.equal(again.result.replayed,true);assert.equal(posts,2);assert.equal(await count('commerce.analyzer_usage'),1);assert.deepEqual(await snapshot(b),saved);
 const next={...b,id:randomUUID(),text:'Теперь на 12 месяцев'};
 const reply=await run(next,engine(loan([{field:'months',op:'set',value:12,quote:'12 месяцев'}],{mode:'continue',conditions:'pin'})));assert.equal(reply.result.status,'completed');assert.equal(posts,4);
 if(reply.result.status!=='completed'||reply.result.outcome.kind!=='loan')throw Error('loan');assert.ok(reply.result.outcome.results.every(r=>r.input.principalRubles==='100000'&&r.input.annualRatePercent==='10'&&r.input.months===12));
 assert.equal((await pg.owner.query('SELECT workflow FROM finance.assistant_run LIMIT 1')).rows[0].workflow,nextStoreVersion);
});
test('a failure at final request update rolls back answer, checkpoint and usage; retry reuses both received calls',async()=>{
 const b=await body();
 await pg.owner.query("CREATE FUNCTION finance.test_fail_next_commit() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.state='completed' THEN RAISE EXCEPTION 'SYNTHETIC_COMMIT_FAILURE'; END IF; RETURN NEW; END$$; CREATE TRIGGER test_fail_next_commit BEFORE UPDATE ON finance.analyzer_task_request FOR EACH ROW EXECUTE FUNCTION finance.test_fail_next_commit();");
 try{await assert.rejects(run(b),/SYNTHETIC_COMMIT_FAILURE/);}finally{await pg.owner.query('DROP TRIGGER test_fail_next_commit ON finance.analyzer_task_request; DROP FUNCTION finance.test_fail_next_commit();');}
 assert.equal(await count('finance.analyzer_message'),0);assert.equal(await count('finance.assistant_conversation'),0);assert.equal(await count('commerce.analyzer_usage'),0);
 assert.equal((await pg.owner.query('SELECT receipt ? \'result\' AS complete FROM finance.assistant_run')).rows[0].complete,false);assert.equal(posts,2);
 const spent=(await pg.owner.query('SELECT sum(settled_atoms)::text AS n FROM commerce.ai_cost_reservation')).rows[0].n;
 assert.equal((await run(b)).result.status,'completed');assert.equal(posts,2);assert.equal(await count('commerce.analyzer_usage'),1);
 assert.equal((await pg.owner.query('SELECT sum(settled_atoms)::text AS n FROM commerce.ai_cost_reservation')).rows[0].n,spent);
});
test('a concurrent duplicate fails before a second execution and the request connection works with a pool of one',async()=>{
 const b=await body();let release!:()=>void,entered!:()=>void;const stopped=new Promise<void>(r=>release=r),inside=new Promise<void>(r=>entered=r);
 afterDispatch=async()=>{entered();await stopped;};const first=run(b);await inside;
 try{await assert.rejects(run(b),e=>(e as any).code==='AI_REQUEST_IN_PROGRESS');assert.equal(engines,1);}finally{afterDispatch=undefined;release();}
 await first;assert.equal(posts,2);
 const other=await body(),old=pg.finance.options.max;pg.finance.options.max=1;
 try{assert.equal((await run(other)).result.status,'completed');}finally{pg.finance.options.max=old;}
});
test('changed request, suspended access, foreign scope and control role cannot replay private answers',async()=>{
 const b=await body();await run(b);
 await assert.rejects(run({...b,text:'Другой вопрос'}),e=>(e as any).code==='AI_REQUEST_CHANGED');
 await assert.rejects(run(b,engine(),'second'),e=>(e as any).code==='AI_STATE_CHANGED');
 await assert.rejects(pg.control.query('SELECT * FROM finance.assistant_conversation'),/permission denied/);
 await within(async db=>{assert.equal((await db.query('SELECT * FROM finance.assistant_conversation')).rowCount,0);},'second');
 await pg.owner.query("UPDATE identity.security_state SET status='suspended',epoch=epoch+1 WHERE user_id='first'");
 await assert.rejects(run(b),e=>(e as any).code==='FINANCE_ACCESS_REQUIRED');assert.equal(posts,2);
});
test('a data revision or cancellation during understanding blocks publication while actual usage is settled',async()=>{
 const b=await body();let changed=false;afterDispatch=async()=>{if(!changed){changed=true;await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");}};
 await assert.rejects(run(b),e=>(e as any).code==='AI_STATE_CHANGED');assert.equal(await count('finance.analyzer_message'),0);assert.equal(await count('finance.assistant_conversation'),0);
 assert.equal((await pg.owner.query('SELECT state FROM commerce.ai_cost_reservation')).rows[0].state,'settled');
 await within(db=>cancelAnalyzerTask(db,'first',{id:b.id,chatId:b.chatId,chatEpoch:b.chatEpoch}));
 const another=await body();afterDispatch=async()=>{await within(db=>cancelAnalyzerTask(db,'first',{id:another.id,chatId:another.chatId,chatEpoch:another.chatEpoch}));};
 await assert.rejects(run(another),e=>(e as any).code==='AI_REQUEST_CANCELLED');assert.equal(await count('finance.analyzer_message'),0);assert.equal(await count('finance.assistant_conversation'),0);
 assert.equal((await pg.owner.query("SELECT count(*) AS n FROM commerce.ai_cost_reservation WHERE state='reserved'")).rows[0].n,'0');
});
test('rejection of semantics executes no financial tool and never registers a successful task',async()=>{
 const b=await body();accept=false;const reply=await run(b);assert.equal(reply.result.status,'failed');assert.equal('code'in reply.result&&reply.result.code,'SEMANTIC_REVIEW_REJECTED');assert.equal(reads,0);
 const state=restoreNextSession({ownerId:'first',chatId:b.chatId,chatEpoch:b.chatEpoch,generation:b.generation},await snapshot(b),key).snapshot();assert.equal(state.history.length,0);assert.equal(await count('commerce.analyzer_usage'),0);assert.equal(posts,2);
});
test('deleting a chat cascades new checkpoints and journals without deleting monetary receipts',async()=>{
 const b=await body();await run(b);await within(db=>analyzerChat(db,'first',{id:b.chatId,delete:true}));
 for(const table of ['analyzer_task_request','assistant_conversation','assistant_run','analyzer_message'])assert.equal(await count('finance.'+table),0);
 assert.equal(await count('commerce.analyzer_request'),2);assert.equal(await count('commerce.ai_cost_reservation'),2);
 await assert.rejects(run(b),e=>(e as any).code==='AI_STATE_CHANGED');
 const recreated=await within(db=>analyzerChat(db,'first',{id:b.chatId,create:true}));
 await assert.rejects(run({...b,chatEpoch:recreated.chatEpoch!}),e=>(e as any).code==='ACTION_REUSED');
});
test('generation reset rebinds a surviving checked context while old request IDs cannot be reused',async()=>{
 const b=await body();await run(b);
 const nextGeneration=randomUUID();await pg.owner.query("UPDATE finance.workspace SET generation=$1,revision=revision+1 WHERE user_id='first'",[nextGeneration]);
 assert.equal(await count('finance.analyzer_message'),1);assert.equal(await count('finance.analyzer_task_request'),0);
 await assert.rejects(run({...b,generation:nextGeneration}),e=>(e as any).code==='ACTION_REUSED');
 const next={...b,id:randomUUID(),generation:nextGeneration,text:'Теперь на 12 месяцев'};
 assert.equal((await run(next,engine(loan([{field:'months',op:'set',value:12,quote:'12 месяцев'}],{mode:'continue',conditions:'pin'})))).result.status,'completed');
 const state=restoreNextSession({ownerId:'first',chatId:b.chatId,chatEpoch:b.chatEpoch,generation:nextGeneration},await snapshot(b),key).snapshot();assert.equal(state.history.length,2);assert.equal(state.scope.generation,nextGeneration);
});
test('legacy chat history is left readable and never overwritten as a next checkpoint',async()=>{
 const b=await body(),legacy={version:'legacy-test',book:{scope:{ownerId:'first',chatId:b.chatId,chatEpoch:b.chatEpoch,generation:b.generation}}};
 await within(async db=>{await db.query('INSERT INTO finance.assistant_conversation(user_id,chat_id,chat_epoch,generation,conversation) VALUES($1,$2,$3,$4,$5)',['first',b.chatId,b.chatEpoch,b.generation,JSON.stringify(legacy)]);});
 await assert.rejects(run(b),e=>(e as any).code==='AI_CHAT_PROTOCOL_CHANGED');assert.deepEqual(await snapshot(b),legacy);assert.equal(posts,0);assert.equal(await count('commerce.ai_cost_reservation'),0);
});
test('unknown delivery survives a completed error response and blocks any new monetary reservation',async()=>{
 const b=await body();unknown=true;const failed=await run(b);assert.equal(failed.result.status,'failed');assert.equal('code'in failed.result&&failed.result.code,'ASSISTANT_DELIVERY_UNKNOWN');assert.equal(posts,1);
 const hold=(await pg.owner.query('SELECT state,reserved_atoms,settled_atoms FROM commerce.ai_cost_reservation')).rows[0];
 assert.equal(hold.state,'unknown');assert.ok(BigInt(hold.reserved_atoms)>0n);assert.equal(hold.settled_atoms,null);
 await run(b,async()=>{throw Error('No duplicate execution');});assert.equal(posts,1);
 const another=await body();unknown=false;const blocked=await run(another);assert.equal('code'in blocked.result&&blocked.result.code,'AI_COST_RECONCILIATION_REQUIRED');assert.equal(posts,1);assert.equal(await count('commerce.ai_cost_reservation'),1);
 const otherAccount=await run(await body('second'),engine(),'second');
 assert.equal('code' in otherAccount.result&&otherAccount.result.code,'AI_COST_RECONCILIATION_REQUIRED');
 assert.equal(posts,1);
});

test('R11-01 distinct users share a bounded project queue without holding the finance pool during transport',async t=>{
 const users=['first','second',...Array.from({length:18},(_,i)=>'load-'+i)];
 for(const user of users.slice(2))await seedUser(user);
 const delay=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
 for(const size of [1,5,10,20]){
  const requests=await Promise.all(users.slice(0,size).map(user=>body(user)));
  let active=0,peak=0,peakPool=0,held=0;
  afterDispatch=async()=>{
   active++;peak=Math.max(peak,active);
   peakPool=Math.max(peakPool,pg.finance.waitingCount);
   held=Math.max(held,pg.finance.totalCount-pg.finance.idleCount);
   try{await delay(80);}finally{active--;}
  };
  const measure=performance.now(),before=posts;
  const replies=await Promise.all(requests.map((request,i)=>run(request,engine(initial(),true),users[i])));
  assert.ok(replies.every(reply=>reply.result.status==='completed'),JSON.stringify(replies.map(r=>r.result)));
  assert.equal(posts-before,2*size);
  assert.ok(peak<=4);if(size>1)assert.ok(peak>1);
  assert.equal(await pg.owner.query("SELECT 1 FROM commerce.ai_cost_reservation WHERE state IN ('unknown','reserved')").then(r=>r.rowCount),0);
  t.diagnostic('R11_MULTI_USER '+JSON.stringify({users:size,posts:posts-before,peak,peakPool,financeBusyAtSend:held,totalMs:Math.round(performance.now()-measure)}));
 }
});

test('R11-01 pending model transport frees the only client and fences two request IDs for one chat',async()=>{
 const b=await body(),old=pg.finance.options.max;pg.finance.options.max=1;
 let release!:()=>void,entered!:()=>void;
 const paused=new Promise<void>(r=>release=r),ready=new Promise<void>(r=>entered=r);
 afterDispatch=async()=>{entered();await paused;};const request=run(b,engine(initial(),true));
 try{
  await ready;
  await within(async db=>{assert.equal((await db.query('SELECT 1')).rowCount,1);},'second');
  await assert.rejects(run({...b,id:randomUUID()}),(e:any)=>e.code==='AI_REQUEST_IN_PROGRESS');
 }finally{afterDispatch=undefined;release();await request;pg.finance.options.max=old;}
 assert.equal(posts,2);
});

test('R11-02 lease takeover never repeats a sent slot and the former owner can settle real usage',async()=>{
 const b=await body();
 let release!:()=>void,entered!:()=>void;
 const paused=new Promise<void>(r=>release=r),ready=new Promise<void>(r=>entered=r);
 afterDispatch=async()=>{entered();await paused;};
 const first=run(b,engine(initial(),true));
 const result=first.then(value=>({value}),error=>({error}));
 try{
  await ready;
  const {projection}=(await pg.control.query('SELECT control.analyzer_diagnostics(1,false) AS projection')).rows[0];
  assert.equal(projection.summary.pending,1);assert.equal(projection.summary.dispatching,1);
  assert.equal(projection.records[0].route,'primary');
  assert.equal(JSON.stringify(projection).includes(b.id),false);
  assert.equal(JSON.stringify(projection).includes(b.text),false);
  await pg.owner.query("UPDATE finance.analyzer_task_request SET execution_until=clock_timestamp()-interval '1 second' WHERE id=$1",[b.id]);
  const resumed=await run(b,engine(initial(),true));
  assert.equal('code' in resumed.result&&resumed.result.code,'ASSISTANT_DELIVERY_UNKNOWN');
  assert.equal(posts,1);
 }finally{afterDispatch=undefined;release();}
 await result;
 assert.equal(posts,1);
 assert.deepEqual((await pg.owner.query("SELECT state,reported_input_tokens FROM commerce.ai_cost_reservation WHERE request_id=$1",[b.id])).rows,
  [{state:'settled',reported_input_tokens:100}]);
 const replayed=await run(b,async()=>assert.fail('the retransmission would double charge'));
 assert.equal(replayed.result.replayed,true);
 assert.equal(await count('commerce.analyzer_usage'),0);
});

test('R11-10 diagnostic schema rolls back and reapplies on PostgreSQL without touching paid rows',async()=>{
 const b=await body();await run(b);
 const {readFile}=await import('node:fs/promises');
 const migration=async(name:string)=>readFile(new URL('../../../packages/database/migrations/'+name+'.sql',import.meta.url),'utf8');
 const legacy=await migration('0060_analyzer_diagnostics'),latest=await migration('0062_analyzer_diagnostic_dispatch_state');
 const db=await pg.owner.connect();
 try{
  await db.query('BEGIN');
  const monetary=async()=>(await db.query('SELECT step,state,settled_atoms FROM commerce.ai_cost_reservation ORDER BY step')).rows;
  const before=await monetary();
  await db.query('DROP FUNCTION control.analyzer_cash_view_recorded(uuid,uuid,jsonb,jsonb,jsonb,jsonb); DROP POLICY analyzer_diagnostics_usage_owner ON commerce.analyzer_usage; DROP FUNCTION control.analyzer_recognition_diagnostics_version(); DROP FUNCTION control.analyzer_diagnostic_summary_version(); DROP INDEX commerce.analyzer_diagnostics_cost_created; DROP POLICY analyzer_diagnostics_commerce_owner ON commerce.analyzer_request; DROP FUNCTION control.analyzer_diagnostic_dispatch_version()');
  await db.query(legacy.slice(legacy.indexOf('CREATE FUNCTION'),legacy.indexOf('REVOKE ALL ON FUNCTION')).replace('CREATE FUNCTION','CREATE OR REPLACE FUNCTION'));
  assert.equal((await db.query("SELECT control.analyzer_diagnostics(1,false)->'summary' ? 'dispatching' AS has")).rows[0].has,false);
  await db.query(`DROP FUNCTION control.analyzer_diagnostics(integer,boolean);
   DROP INDEX finance.analyzer_task_diagnostics_created;
   DROP POLICY diagnostics_owner_read ON finance.assistant_run;
   DROP POLICY diagnostics_owner_read ON finance.analyzer_task_request;
   DROP FUNCTION commerce.analyzer_project_admission(text,timestamptz,timestamptz);
   DROP INDEX commerce.ai_cost_project_dispatch;
   DROP INDEX commerce.ai_cost_unsettled_dispatch;
   DROP POLICY dispatch_projection_owner ON commerce.ai_cost_reservation;
   DROP POLICY dispatch_projection_owner ON commerce.ai_project_budget;
   DROP TRIGGER fixed_dispatch_until ON commerce.ai_cost_reservation;
   DROP FUNCTION commerce.fixed_dispatch_until();
   ALTER TABLE commerce.ai_cost_reservation DROP COLUMN dispatch_until;
   ALTER TABLE finance.classification_dispatch DROP COLUMN execution_token, DROP COLUMN execution_until;
   ALTER TABLE finance.analyzer_task_request DROP COLUMN execution_token, DROP COLUMN execution_until;`);
  assert.deepEqual(await monetary(),before);
  await db.query(legacy);
  await db.query(await migration('0061_analyzer_dispatch_ownership'));
  await db.query(latest);
  assert.equal((await db.query("SELECT control.analyzer_diagnostics(1,false)->'summary' ? 'dispatching' AS has")).rows[0].has,true);
  await db.query(await migration('0068_analyzer_diagnostic_summary'));
  assert.equal((await db.query("SELECT control.analyzer_diagnostics(1,false) ? 'monetary' AS has")).rows[0].has,true);
  const comparable = async()=>{
   const {generatedAt,from,through,...projection}=(await db.query('SELECT control.analyzer_diagnostics(1,false) AS p')).rows[0].p;
   return projection;
  };
  const legacyProjection = await comparable();
  await db.query(await migration('0071_analyzer_recognition_diagnostics'));
  assert.deepEqual(await comparable(),legacyProjection);
  await db.query(await migration('0072_analyzer_recorded_cash_views'));
  assert.deepEqual(await comparable(),legacyProjection);
  assert.deepEqual(await monetary(),before);
 }finally{await db.query('ROLLBACK');db.release();}
});

test('durable replay requires original timezone and access epoch even with currently authorized user',async()=>{
 const b=await body(),first=await run(b);assert.equal(first.result.status,'completed');
 const saved=await snapshot(b),before={posts,engines,usage:await count('commerce.analyzer_usage'),messages:await count('finance.analyzer_message')};
 const noExecute=async():Promise<NextExecution>=>assert.fail('stale replay must not execute');
 await within(db=>db.query("UPDATE finance.assistant_profile SET timezone='Europe/Riga' WHERE user_id='first'"));
 await assert.rejects(run(b,noExecute),e=>(e as any).code==='AI_CONTEXT_CHANGED');
 await within(db=>db.query("UPDATE finance.assistant_profile SET timezone='Europe/Moscow' WHERE user_id='first'"));
 const same=await run(b,noExecute);assert.equal(same.result.replayed,true);
 await pg.owner.query("UPDATE identity.security_state SET epoch=epoch+1 WHERE user_id='first'");
 await assert.rejects(run(b,noExecute),e=>(e as any).code==='AI_STATE_CHANGED');
 assert.deepEqual({posts,engines,usage:await count('commerce.analyzer_usage'),messages:await count('finance.analyzer_message')},before);
 assert.deepEqual(await snapshot(b),saved);
});


const legacyReadQuestion='Покажи расходы за сентябрь 2026 по категориям';
const noLegacyReplayExecution=async():Promise<NextExecution>=>assert.fail('an exact-ID replay never executes a new turn');
async function legacyRead(b:Awaited<ReturnType<typeof body>>){
 const {executeNextRequest}=await import('../src/analyzer-next-engine.ts');
 const reply=await executeNextRequest(pg.finance,'first',b,provider,key,async()=>{});
 assert.equal(reply.result.understandingCalls,0);assert.equal(reply.result.status,'completed');
 assert.equal(reply.answer.result?.totals.expenses,'0');
 return reply;
}
test('legacy Next historical replay requires the exact locked global snapshot and original revision',async()=>{
 const b={...await body(),text:legacyReadQuestion},first=await legacyRead(b),saved=await snapshot(b);
 const current=await run(b,noLegacyReplayExecution);
 assert.equal(current.result.replayed,true);assert.equal(current.result.historical,false);assert.deepEqual(current.answer,first.answer);
 const original=(await pg.owner.query("SELECT snapshot FROM finance.analyzer_globals WHERE user_id='first'")).rows[0].snapshot;
 // Controlled same-revision torn snapshot is not the scope the receipt saw.
 await pg.owner.query("UPDATE finance.analyzer_globals SET snapshot=jsonb_set(snapshot,'{filter}',$1::jsonb) WHERE user_id='first'",[JSON.stringify({from:'2026-10-01'})]);
 await assert.rejects(run(b,noLegacyReplayExecution),e=>(e as any).code==='AI_CONTEXT_CHANGED');
 await pg.owner.query("UPDATE finance.analyzer_globals SET snapshot=$1,invalidated=true WHERE user_id='first'",[JSON.stringify(original)]);
 await assert.rejects(run(b,noLegacyReplayExecution),e=>(e as any).code==='AI_CONTEXT_CHANGED');
 await pg.owner.query("UPDATE finance.analyzer_globals SET invalidated=false WHERE user_id='first'");
 await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
 const historical=await run(b,noLegacyReplayExecution);
 assert.equal(historical.result.replayed,true);assert.equal(historical.result.historical,true);
 assert.equal(historical.result.asOfRevision,first.result.asOfRevision);assert.deepEqual(historical.answer,first.answer);
 // A real user touch is a new revision even when the effective filter stays empty.
 const global=await within(db=>analyzerTaskContext(db,'first',{generation:b.generation,
  change:{id:randomUUID(),revision:0,filter:{},touched:['period']}}));
 assert.equal(global.revision,1);
 await assert.rejects(run(b,noLegacyReplayExecution),e=>(e as any).code==='AI_CONTEXT_CHANGED');
 assert.deepEqual(await snapshot(b),saved);assert.equal(await count('finance.analyzer_message'),1);
 assert.equal(await count('commerce.analyzer_usage'),0);assert.equal(await count('commerce.ai_cost_reservation'),0);
});

test('acknowledging untouched globals preserves the signed revision and idempotent CAS semantics',async()=>{
 const b=await body(),read=()=>within(db=>analyzerTaskContext(db,'first',{generation:b.generation}));
 const write=(id:string,revision:number,filter:Record<string,unknown>,touched:string[])=>
  within(db=>analyzerTaskContext(db,'first',{generation:b.generation,change:{id,revision,filter,touched}}));
 const first=await read(),id=randomUUID(),conditions=['period','bank','accounts','categories','search'];
 assert.deepEqual(first,{revision:0,filter:{},touched:{}});
 const stamped=await write(randomUUID(),first.revision,{},conditions);
 assert.deepEqual(stamped,{revision:1,filter:{},touched:{period:1,bank:1,accounts:1,categories:1,search:1}});
 assert.deepEqual(await write(id,stamped.revision,{},[]),stamped);
 assert.deepEqual(await write(id,stamped.revision,{},[]),stamped);
 assert.deepEqual(await read(),stamped);
 await assert.rejects(write(id,1,{},['period']),e=>(e as {code?:string}).code==='ACTION_REUSED');
 await assert.rejects(write(randomUUID(),0,{},[]),e=>(e as {code?:string}).code==='AI_CONTEXT_CHANGED');
 await pg.owner.query("UPDATE finance.analyzer_globals SET invalidated=true WHERE user_id='first'");
 await assert.rejects(write(id,1,{},[]),e=>(e as {code?:string}).code==='AI_CONTEXT_CHANGED');
 const fresh=await write(randomUUID(),1,{},[]);
 assert.deepEqual(fresh,{...stamped,revision:2});
 assert.equal((await pg.owner.query("SELECT invalidated FROM finance.analyzer_globals WHERE user_id='first'")).rows[0].invalidated,false);
 const manual=await write(randomUUID(),2,{},['period']);
 assert.deepEqual(manual,{...stamped,revision:3,touched:{...stamped.touched,period:3}});
 await assert.rejects(write(id,1,{},[]),e=>(e as {code?:string}).code==='AI_CONTEXT_CHANGED');
 const crossTab=await write(randomUUID(),3,{from:'2026-10-01'},[]);
 assert.deepEqual(crossTab,{revision:4,filter:{from:'2026-10-01'},touched:{...stamped.touched,period:4}});
});

test('legacy Next replay does not restore an erased turn through a surviving receipt',async()=>{
 const b={...await body(),text:legacyReadQuestion},other={...await body(),text:legacyReadQuestion};
 const first=await legacyRead(b);await legacyRead(other);
 const erased=async(chatId:string)=>{
  const id=randomUUID();
  await pg.owner.query("INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,request) VALUES('first',$1,$2,'synthetic previous turn','{}','{}')",[id,chatId]);
  return id;
 };
 const erase=(db:PoolClient,id:string)=>db.query("DELETE FROM finance.analyzer_message WHERE user_id='first' AND id=$1",[id]);
 const unrelated=await erased(other.chatId);await within(db=>erase(db,unrelated));
 assert.deepEqual((await run(b,noLegacyReplayExecution)).answer,first.answer);
 await assert.rejects(run(other,noLegacyReplayExecution),e=>(e as any).code==='AI_STATE_CHANGED');
 const earlier=await erased(b.chatId),saved=await snapshot(b);
 await assert.rejects(within(async db=>{await erase(db,earlier);throw Error('ROLLBACK_LEGACY_ERASURE');}),/ROLLBACK_LEGACY_ERASURE/);
 assert.equal((await run(b,noLegacyReplayExecution)).result.replayed,true);
 await within(db=>erase(db,earlier));
 assert.equal((await pg.owner.query('SELECT id FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',['first',b.id])).rowCount,1);
 assert.equal((await pg.owner.query("SELECT revision::text FROM finance.workspace WHERE user_id='first'")).rows[0].revision,first.result.asOfRevision);
 await assert.rejects(run(b,noLegacyReplayExecution),e=>(e as any).code==='AI_STATE_CHANGED');
 assert.deepEqual(await snapshot(b),saved);assert.equal(await count('commerce.analyzer_usage'),0);
 assert.equal(await count('commerce.ai_cost_reservation'),0);
});

test('legacy Next pre-erasure unstamped receipt is not upgraded to historical authority',async()=>{
 const b={...await body(),text:legacyReadQuestion};
 await pg.owner.query(`CREATE FUNCTION finance.test_next_unstamped_receipt() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN
   NEW.expected=NEW.expected-'erasureRevision';RETURN NEW;END$$;
   CREATE TRIGGER test_next_unstamped BEFORE INSERT ON finance.analyzer_task_request
   FOR EACH ROW EXECUTE FUNCTION finance.test_next_unstamped_receipt()`);
 try{await legacyRead(b);}
 finally{await pg.owner.query('DROP TRIGGER test_next_unstamped ON finance.analyzer_task_request; DROP FUNCTION finance.test_next_unstamped_receipt()');}
 const claim=(await pg.owner.query('SELECT expected FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',['first',b.id])).rows[0];
 assert.equal(claim.expected.erasureRevision,undefined);
 assert.equal((await run(b,noLegacyReplayExecution)).result.historical,false);
 await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
 await assert.rejects(run(b,noLegacyReplayExecution),e=>(e as any).code==='AI_STATE_CHANGED');
 assert.equal(await count('commerce.ai_cost_reservation'),0);
});

test('cancellation is bound to the exact chat lifetime and cannot conceal an already committed answer',async()=>{
 const b=await body(),other=await body();
 await run(b);
 const before=await snapshot(b);
 await assert.rejects(within(db=>cancelAnalyzerTask(db,'first',{id:b.id,chatId:other.chatId,chatEpoch:other.chatEpoch})),e=>(e as any).code==='AI_REQUEST_CHANGED');
 await within(db=>cancelAnalyzerTask(db,'first',{id:b.id,chatId:b.chatId,chatEpoch:b.chatEpoch}));
 assert.equal(await count('finance.analyzer_task_cancel'),0);
 assert.equal((await run(b,async()=>assert.fail('completed replay must not execute'))).result.replayed,true);
 // Historical versions could leave a late cancellation row on a committed request.
 await pg.owner.query('INSERT INTO finance.analyzer_task_cancel(user_id,request_id,chat_id,chat_epoch) VALUES($1,$2,$3,$4)',['first',b.id,b.chatId,b.chatEpoch]);
 assert.equal((await run(b,async()=>assert.fail('historical tombstone must not hide a commit'))).result.replayed,true);
 assert.deepEqual(await snapshot(b),before);assert.equal(posts,2);
 const pending=await body();
 await within(db=>cancelAnalyzerTask(db,'first',{id:pending.id,chatId:pending.chatId,chatEpoch:pending.chatEpoch}));
 await assert.rejects(run(pending),e=>(e as any).code==='AI_REQUEST_CANCELLED');
 await assert.rejects(run({...pending,chatId:other.chatId,chatEpoch:other.chatEpoch}),e=>(e as any).code==='AI_REQUEST_CHANGED');
 assert.equal(posts,2);
});

test('expired incompatible pending claims do not permanently block their chat or erase paid usage',async()=>{
 const b=await body();let changed=false;
 afterDispatch=async()=>{if(!changed){changed=true;await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");}};
 await assert.rejects(run(b),e=>(e as any).code==='AI_STATE_CHANGED');
 afterDispatch=undefined;assert.equal(posts,1);
 const firstCost=(await pg.owner.query('SELECT state,settled_atoms FROM commerce.ai_cost_reservation WHERE request_id=$1',[b.id])).rows[0];
 assert.equal(firstCost.state,'settled');
 const next={...b,id:randomUUID()};
 assert.equal((await run(next)).result.status,'completed');
 assert.equal(posts,3);
 assert.deepEqual((await pg.owner.query('SELECT state,execution_token,execution_until FROM finance.analyzer_task_request WHERE id=$1',[b.id])).rows[0],{state:'cancelled',execution_token:null,execution_until:null});
 assert.deepEqual((await pg.owner.query('SELECT state,settled_atoms FROM commerce.ai_cost_reservation WHERE request_id=$1',[b.id])).rows[0],firstCost);
 await assert.rejects(run(b),e=>(e as any).code==='AI_REQUEST_CANCELLED');
 assert.equal(await count('finance.analyzer_message'),1);
});

test('an active or still-compatible expired claim is not silently displaced by a new request',async()=>{
 const b=await body(),next={...b,id:randomUUID()};
 await assert.rejects(run(b,async()=>{throw Error('SYNTHETIC_INTERRUPTION');}),/SYNTHETIC_INTERRUPTION/);
 await assert.rejects(run(next),e=>(e as any).code==='AI_REQUEST_IN_PROGRESS');
 await pg.owner.query("UPDATE finance.analyzer_task_request SET execution_token=$2,execution_until=clock_timestamp()+interval '30 seconds' WHERE id=$1",[b.id,randomUUID()]);
 await pg.owner.query("UPDATE identity.security_state SET epoch=epoch+1 WHERE user_id='first'");
 await assert.rejects(run(next),e=>(e as any).code==='AI_REQUEST_IN_PROGRESS');
 await pg.owner.query("UPDATE finance.analyzer_task_request SET execution_until=clock_timestamp()-interval '1 second' WHERE id=$1",[b.id]);
 assert.equal((await run(next)).result.status,'completed');
 assert.equal(posts,2);
 assert.equal((await pg.owner.query('SELECT state FROM finance.analyzer_task_request WHERE id=$1',[b.id])).rows[0].state,'cancelled');
});

test('changed global filters or timezone permit a new claim only after the previous lease is inactive',async()=>{
 const b=await body(),other=await body();
 for(const x of [b,other])await assert.rejects(run(x,async()=>{throw Error('SYNTHETIC_INTERRUPTION');}),/SYNTHETIC_INTERRUPTION/);
 const global=await within(db=>analyzerTaskContext(db,'first',{generation:b.generation,change:{id:randomUUID(),revision:0,filter:{from:'2026-10-01',through:'2026-10-31'},touched:[]}}));
 assert.equal(global.revision,1);
 assert.equal((await run({...b,id:randomUUID(),globalRevision:1})).result.status,'completed');
 assert.equal((await pg.owner.query('SELECT state FROM finance.analyzer_task_request WHERE id=$1',[other.id])).rows[0].state,'pending');
 await within(db=>db.query("UPDATE finance.assistant_profile SET timezone='Europe/Riga' WHERE user_id='first'"));
 assert.equal((await run({...other,id:randomUUID(),globalRevision:1})).result.status,'completed');
 assert.equal((await pg.owner.query('SELECT state FROM finance.analyzer_task_request WHERE id=$1',[other.id])).rows[0].state,'cancelled');
 assert.equal(posts,4);
});

test('late unknown settlement cannot downgrade known tokens and repeated contract violations remain rejected',async()=>{
 const b=await body();const usage={inputTokens:100,outputTokens:50,modelVersion:provider.model.bound.modelVersion};
 let checked=false;
 afterDispatch=async()=>{if(checked)return;checked=true;
  assert.equal(await within(db=>settleAssistantCall(db,'first',b.id,0,usage)),false);
  assert.equal(await within(db=>settleAssistantCall(db,'first',b.id,0)),false);
  const known=(await pg.owner.query("SELECT state,usage_state,input_tokens,output_tokens,model_version FROM commerce.analyzer_request WHERE request_id=$1 AND step='assistant_0'",[b.id])).rows[0];
  assert.deepEqual(known,{state:'received',usage_state:'reported',input_tokens:100,output_tokens:50,model_version:usage.modelVersion});
 };
 assert.equal((await run(b)).result.status,'completed');afterDispatch=undefined;
 await assert.rejects(within(db=>settleAssistantCall(db,'first',randomUUID(),0,usage)),/AI_COST_RECONCILIATION_REQUIRED/);
 await assert.rejects(within(db=>settleAssistantCall(db,'first',randomUUID(),0)),/AI_COST_RECONCILIATION_REQUIRED/);
 const over=await body(),bound=provider.model.bound,overshoot={...usage,inputTokens:bound.inputTokens+1};
 await assert.rejects(run(over,async({journal})=>{
  await journal.recordDispatch!(0,bound,{phase:'understand',state:'sent',fingerprint:'a'.repeat(64)});
  await journal.recordSettlement!(0,{phase:'understand',state:'received',fingerprint:'a'.repeat(64),value:{},usage:overshoot});
  throw Error('unexpected acceptance');
 }),/ASSISTANT_PROVIDER_CHANGED/);
 const money=async()=>(await pg.owner.query('SELECT state,settled_atoms,reported_input_tokens FROM commerce.ai_cost_reservation WHERE request_id=$1',[over.id])).rows[0];
 const before=await money();assert.equal(before.state,'settled');assert.equal(before.reported_input_tokens,overshoot.inputTokens);
 assert.equal(await within(db=>settleAssistantCall(db,'first',over.id,0,overshoot)),true);
 assert.deepEqual(await money(),before);
 await assert.rejects(within(db=>settleAssistantCall(db,'first',over.id,0,usage)),/AI_RECEIPT_CHANGED/);
 assert.equal((await pg.owner.query('SELECT blocked FROM commerce.ai_project_budget')).rows[0].blocked,true);
});


// Fault injection only in the disposable local PostgreSQL fixture. Restore
// the exact immutability trigger atomically before any runtime request runs.
async function corruptFixture(table:'analyzer_task_request'|'assistant_run',sql:string,params:unknown[]){
 const trigger=table==='analyzer_task_request'?'fixed_claim':'fixed_run';
 const db=await pg.owner.connect();
 try{
  await db.query('BEGIN');
  await db.query('ALTER TABLE finance.'+table+' DISABLE TRIGGER '+trigger);
  await db.query(sql,params);
  await db.query('ALTER TABLE finance.'+table+' ENABLE TRIGGER '+trigger);
  await db.query('COMMIT');
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}

test('completed replay refuses a divergent message, reply or committed journal without another model dispatch',async()=>{
 const b=await body(),first=await run(b);
 const original=(await pg.owner.query('SELECT reply FROM finance.analyzer_task_request WHERE id=$1',[b.id])).rows[0].reply;
 const journal=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE request_id=$1',[b.id])).rows[0].receipt;
 const reject=()=>assert.rejects(run(b,async()=>assert.fail('inconsistent replay must not execute')),e=>(e as any).code==='AI_STATE_CHANGED');
 const badReply="UPDATE finance.analyzer_task_request SET reply=jsonb_set(reply,'{answer,text}',to_jsonb('changed'::text)) WHERE id=$1";
 await assert.rejects(pg.owner.query(badReply,[b.id]),/IMMUTABLE_TASK_REQUEST/);
 await corruptFixture('analyzer_task_request',badReply,[b.id]);
 await reject();
 await corruptFixture('analyzer_task_request','UPDATE finance.analyzer_task_request SET reply=$2 WHERE id=$1',[b.id,JSON.stringify(original)]);
 await pg.owner.query("UPDATE finance.analyzer_message SET answer=jsonb_set(answer,'{text}',to_jsonb('changed'::text)) WHERE id=$1",[b.id]);
 await reject();
 await pg.owner.query('UPDATE finance.analyzer_message SET answer=$2 WHERE id=$1',[b.id,JSON.stringify(first.answer)]);
 await corruptFixture('assistant_run',"UPDATE finance.assistant_run SET receipt=jsonb_set(receipt,'{result,answer,text}',to_jsonb('changed'::text)) WHERE request_id=$1",[b.id]);
 await reject();
 await corruptFixture('assistant_run','UPDATE finance.assistant_run SET receipt=$2 WHERE request_id=$1',[b.id,JSON.stringify(journal)]);
 assert.equal((await run(b)).result.replayed,true);assert.equal(posts,2);
 await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',['first',b.id]);
 await assert.rejects(run(b,async()=>assert.fail('deleted message must not be resurrected')),e=>['AI_STATE_CHANGED','ACTION_REUSED','AI_CHAT_PROTOCOL_CHANGED'].includes((e as any).code));
 assert.equal(posts,2);assert.equal(await count('commerce.analyzer_usage'),1);
});

test('pending recovery rejects mismatched paid response and incomplete journal before running its engine',async()=>{
 const b=await body();
 await assert.rejects(run(b,async ctx=>{await engine()(ctx);throw Error('SYNTHETIC_BEFORE_COMMIT');}),/SYNTHETIC_BEFORE_COMMIT/);
 const saved=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE request_id=$1',[b.id])).rows[0].receipt;
 assert.equal(saved.calls.length,2);assert.equal(posts,2);
 const before=(await pg.owner.query('SELECT step,state,settled_atoms FROM commerce.ai_cost_reservation ORDER BY step')).rows;
 for(const mutate of [(r:any)=>r.calls[0].usage.inputTokens++, (r:any)=>r.calls.pop()]){
  const altered=structuredClone(saved);mutate(altered);
  const sql='UPDATE finance.assistant_run SET receipt=$2 WHERE request_id=$1';
  // The pending-run trigger rejects shrinking the array, but individual
  // slots can still be altered. The recovery gate must detect both cases.
  if(altered.calls.length<saved.calls.length){
   await assert.rejects(pg.owner.query(sql,[b.id,JSON.stringify(altered)]),/IMMUTABLE_ASSISTANT_RECEIPT/);
   await corruptFixture('assistant_run',sql,[b.id,JSON.stringify(altered)]);
  }else await pg.owner.query(sql,[b.id,JSON.stringify(altered)]);
  await assert.rejects(run(b,async()=>assert.fail('mismatched monetary evidence must not reach engine')),e=>(e as any).code==='AI_COST_RECONCILIATION_REQUIRED');
  assert.equal(posts,2);assert.equal(await count('finance.analyzer_message'),0);
 }
 await corruptFixture('assistant_run','UPDATE finance.assistant_run SET receipt=$2 WHERE request_id=$1',[b.id,JSON.stringify(saved)]);
 assert.equal((await run(b)).result.status,'completed');assert.equal(posts,2);
 assert.deepEqual((await pg.owner.query('SELECT step,state,settled_atoms FROM commerce.ai_cost_reservation ORDER BY step')).rows,before);
});

test('retiring a stale unknown delivery leaves the hold intact and permits only proven local work',async()=>{
 const b=await body();unknown=true;
 afterDispatch=async()=>{await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");};
 await assert.rejects(run(b),e=>(e as any).code==='AI_STATE_CHANGED');
 unknown=false;afterDispatch=undefined;assert.equal(posts,1);
 const money=async()=>(await pg.owner.query('SELECT state,reserved_atoms,settled_atoms FROM commerce.ai_cost_reservation WHERE request_id=$1',[b.id])).rows[0];
 const before=await money();assert.equal(before.state,'unknown');assert.ok(BigInt(before.reserved_atoms)>0n);
 const local=await run({...b,id:randomUUID()},async({session,environment,within})=>{
  const result=await session.runLocal(environment,parseIntent(initial()),{current:()=>environment,
   authorize:()=>within(async()=>{}),reviewLocal:async()=>true,tools:{guard:()=>within(async()=>{}),read:async()=>assert.fail('loan calculation must not read')}});
  return {result,answer:{registryVersion,mode:'deterministic',text:'Локальный расчёт'}};
 });
 assert.equal(local.result.status,'completed');assert.equal(local.result.understandingCalls,0);
 assert.equal((await pg.owner.query('SELECT state FROM finance.analyzer_task_request WHERE id=$1',[b.id])).rows[0].state,'cancelled');
 assert.deepEqual(await money(),before);
 const blocked=await run(await body());assert.equal('code' in blocked.result&&blocked.result.code,'AI_COST_RECONCILIATION_REQUIRED');
 assert.equal(posts,1);assert.deepEqual(await money(),before);
});


test('a concurrent inconsistent pending journal cannot overwrite a sent slot or lose known payment',async()=>{
 const b=await body();let modified=false;
 afterDispatch=async()=>{if(modified)return;modified=true;
  await pg.owner.query("UPDATE finance.assistant_run SET receipt=jsonb_set(receipt,'{calls,0,fingerprint}',to_jsonb(repeat('e',64))) WHERE request_id=$1",[b.id]);
 };
 await assert.rejects(run(b),e=>(e as any).code==='AI_STATE_CHANGED');
 assert.equal(posts,1);assert.equal(await count('finance.analyzer_message'),0);
 const saved=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE request_id=$1',[b.id])).rows[0].receipt;
 assert.equal(saved.calls[0].fingerprint,'e'.repeat(64));assert.equal(saved.calls[0].state,'sent');
 const money=(await pg.owner.query('SELECT state,reported_input_tokens FROM commerce.ai_cost_reservation WHERE request_id=$1',[b.id])).rows[0];
 assert.deepEqual(money,{state:'settled',reported_input_tokens:100});
 afterDispatch=undefined;
 // The mismatched original call cannot be dispatched a second time.
 const next=await run(b);assert.equal(next.result.status,'failed');assert.equal(posts,1);
});


test('safe diagnostics separate sampled requests from all monetary receipts, including deleted chats and older unknown holds',async()=>{
 const b=await body();await run(b);
 const project=async(errors=false)=>(await pg.control.query('SELECT control.analyzer_diagnostics(1,$1) AS projection',[errors])).rows[0].projection;
 const first=await project();
 assert.equal(first.summary.requests,1);assert.equal(first.summary.completed,1);assert.equal(first.summary.calls,2);
 assert.equal(first.routeCounts.primary,1);assert.equal(first.monetary.calls,2);assert.equal(first.monetary.detached_calls,0);
 assert.equal(first.monetary.paid_atoms,first.summary.paid_atoms);
 const paid=first.monetary.paid_atoms;
 await within(db=>analyzerChat(db,'first',{id:b.chatId,delete:true}));
 const deleted=await project();assert.equal(deleted.summary.requests,0);assert.equal(deleted.monetary.calls,2);
 assert.equal(deleted.monetary.detached_calls,2);assert.equal(deleted.monetary.detached_paid_atoms,paid);
 const another=await body();unknown=true;const result=await run(another);assert.equal(result.result.status,'failed');
 const failed=await project(true);assert.equal(failed.summary.requests,1);assert.equal(failed.summary.errors,1);assert.equal(failed.monetary.outstanding_unknown,1);
 assert.ok(BigInt(failed.monetary.outstanding_held_atoms)>0n);
 assert.equal(failed.monetary.paid_atoms,paid);
 await within(db=>analyzerChat(db,'first',{id:another.chatId,delete:true}));
 const held=await project(true);assert.equal(held.summary.requests,0);assert.equal(held.records.length,0);
 assert.equal(held.monetary.outstanding_unknown,1);assert.equal(held.monetary.detached_held_atoms,failed.monetary.outstanding_held_atoms);
 // Age a synthetic reservation outside the display period without changing
 // its amount/state. The operator must still see the blocking hold.
 const db=await pg.owner.connect();try{
  await db.query('BEGIN');
  await db.query('ALTER TABLE commerce.ai_cost_reservation DISABLE TRIGGER fixed_cost');
  await db.query("UPDATE commerce.ai_cost_reservation SET created_at=clock_timestamp()-interval '31 days' WHERE request_id=$1",[another.id]);
  await db.query('ALTER TABLE commerce.ai_cost_reservation ENABLE TRIGGER fixed_cost');
  await db.query('COMMIT');
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 const old=await project();assert.equal(old.monetary.held_atoms,'0');assert.equal(old.monetary.outstanding_unknown,1);
 assert.equal(old.monetary.outstanding_held_atoms,held.monetary.outstanding_held_atoms);
 const serialized=JSON.stringify(old);
 for(const privateValue of [b.id,b.chatId,b.text,another.id,'first@example.test'])assert.equal(serialized.includes(privateValue),false);
 await assert.rejects(pg.control.query('SELECT * FROM commerce.analyzer_request'),/permission denied/);
 await assert.rejects(pg.control.query('SELECT * FROM commerce.ai_cost_reservation'),/permission denied/);
 await assert.rejects(within(db=>db.query('SELECT control.analyzer_diagnostics(1,false)')),/permission denied/);
});

test('dispatch transaction rolls back every precommit write on cumulative expiry and frees the connection',async()=>{
 const {dispatchTransaction}=await import('../src/analyzer-dispatch-admission.ts');
 await assert.rejects(dispatchTransaction(pg.finance,'first',performance.now()+150,async db=>{
  await db.query("UPDATE finance.assistant_profile SET timezone='Europe/Riga' WHERE user_id='first'");
  // Two individually short statements exceed the same cumulative transaction budget.
  await db.query('SELECT pg_sleep(0.09)');
  await db.query('SELECT pg_sleep(0.09)');
 }),/ASSISTANT_DISPATCH_BUSY/);
 assert.equal((await pg.owner.query("SELECT timezone FROM finance.assistant_profile WHERE user_id='first'")).rows[0].timezone,'Europe/Moscow');
 assert.equal((await pg.finance.query('SELECT 1 AS n')).rows[0].n,1);
});

test('fatal cumulative timeout while checked out is handled without publishing a reservation or leaking a client',async()=>{
 const {dispatchTransaction}=await import('../src/analyzer-dispatch-admission.ts');
 await assert.rejects(dispatchTransaction(pg.finance,'first',performance.now()+150,async db=>{
  await db.query("UPDATE finance.assistant_profile SET timezone='Europe/Riga' WHERE user_id='first'");
  // Simulate CPU or driver idle between statements, so server transaction
  // timeout can terminate the client even without an outstanding query.
  await new Promise(resolve=>setTimeout(resolve,450));
 }),/ASSISTANT_DISPATCH_BUSY/);
 assert.equal((await pg.owner.query("SELECT timezone FROM finance.assistant_profile WHERE user_id='first'")).rows[0].timezone,'Europe/Moscow');
 assert.equal((await pg.finance.query('SELECT 1 AS n')).rows[0].n,1);
});

test('expired pool acquisition is drained once, never leaves an unbounded hidden admission queue',async()=>{
 const {dispatchTransaction}=await import('../src/analyzer-dispatch-admission.ts');
 const clients=await Promise.all(Array.from({length:pg.finance.options.max??10},()=>pg.finance.connect()));
 let entered=0;
 try{
  await assert.rejects(dispatchTransaction(pg.finance,'first',performance.now()+50,async()=>{entered++;}),/ASSISTANT_DISPATCH_BUSY/);
  assert.equal(pg.finance.waitingCount,1);
  for(let i=0;i<5;i++)await assert.rejects(dispatchTransaction(pg.finance,'first',performance.now()+200,async()=>{entered++;}),/ASSISTANT_DISPATCH_BUSY/);
  assert.equal(pg.finance.waitingCount,1);assert.equal(entered,0);
 }finally{for(const db of clients)db.release();}
 const until=performance.now()+1000;
 while((pg.finance.waitingCount>0||pg.finance.idleCount!==pg.finance.totalCount)&&performance.now()<until)await new Promise(r=>setTimeout(r,10));
 assert.equal(pg.finance.waitingCount,0);
 assert.equal(pg.finance.idleCount,pg.finance.totalCount);
 // A late checkout is released, without BEGIN or any side effect.
 await dispatchTransaction(pg.finance,'first',performance.now()+1000,async db=>{assert.equal((await db.query('SELECT 1 AS n')).rows[0].n,1);entered++;});
 assert.equal(entered,1);
});

test('a timed-out database admission cannot commit a paid slot, journal marker or model transport',async()=>{
 const b=await body(),lock=await pg.owner.connect();
 try{
  await lock.query('BEGIN');
  await lock.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['assistant-monthly:'+provider.policy.projectId]);
  const reply=await run(b,async({journal,environment})=>{
   const fingerprint='b'.repeat(64);
   await assert.rejects(journal.recordDispatch!(0,provider.model.bound,{phase:'understand',state:'sent',fingerprint},performance.now()+180),/ASSISTANT_DISPATCH_BUSY/);
   assert.equal(journal.receipt.calls.length,0);
   return {result:{status:'failed',code:'ASSISTANT_DISPATCH_BUSY',replayed:false,understandingCalls:0,asOfRevision:environment.dataRevision,historical:false},
    answer:{registryVersion,mode:'unavailable',text:'Отказ допуска'}};
  });
  assert.equal(reply.result.status,'failed');
 }finally{await lock.query('ROLLBACK');lock.release();}
 assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE request_id=$1',[b.id])).rows[0].n,0);
 assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM commerce.analyzer_request WHERE request_id=$1',[b.id])).rows[0].n,0);
 assert.equal((await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE request_id=$1',[b.id])).rows[0].receipt.calls.length,0);
 assert.equal(posts,0);
});

test('recognition name port binds only the claimed user and input; stale data cannot replay the cached witness',async()=>{
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const budget=()=>recognitionWorkBudget(performance.now()+5000);
 const ours=randomUUID(),theirs=randomUUID(),altered=randomUUID();
 await pg.owner.query("INSERT INTO finance.counterparty(user_id,id,name,state) VALUES('first',$1,'Учебный адресат','registered'),('second',$2,'Учебный адресат','registered'),('first',$3,' Учебное название ','registered')",[ours,theirs,altered]);
 const b={...await body(),text:'контрагент «Учебный адресат», контрагент «Учебное название»'};
 const end=new Error('end of synthetic observation');
 await assert.rejects(run(b,async ctx=>{
  // The consumer gets a mutable working copy but cannot choose the trusted
  // request, catalog or revisions the source port uses.
  assert.equal(ctx.environment.catalog.counterparties.find(row=>row.id===altered)?.name,'Учебное название');
  ctx.environment.question='другая строка';
  ctx.environment.catalog.counterparties=[{id:theirs,name:'Учебный адресат'}];
  const r=await ctx.readCanonicalNames(budget());
  assert.equal(r.scanComplete,true);
  assert.deepEqual(r.mentions.map(m=>m.status==='bound_name'?m.entityId:m.status),[ours,'unresolved_name']);
  assert.strictEqual(await ctx.readCanonicalNames(budget()),r);
  await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
  await assert.rejects(ctx.readCanonicalNames(budget()),/AI_STATE_CHANGED/);
  throw end;
 }),e=>e===end);
 assert.equal(posts,0);
 const changed={...await body(),text:'  контрагент «Учебный адресат»'};
 await assert.rejects(run(changed,async ctx=>{await ctx.readCanonicalNames(budget());throw end;}),/ANALYZER_SOURCE_CHANGED/);
});

test('recognition primary reserves its certified bounds in PostgreSQL before mock HTTP and reuses a stored reply after transaction failure',async()=>{
 const {isIssuedRecognitionExtractionSource}=await import('../src/analyzer-recognition-extraction-source.ts');
 let latest:import('../src/analyzer-recognition-extraction-source.ts').RecognitionExtractionSource|undefined;
 const b=await body();
 let fetches=0,quotedBytes='',quotedAtoms=0n;
 const settled=JSON.stringify({tasks:[],issues:[{kind:'ambiguous',quote:'Кредит'}]});
 const transport=await recognitionFixtureTransport(async(_url,init)=>{
  fetches++;
  assert.equal(init?.body,quotedBytes);
  const reservation=(await pg.owner.query("SELECT state,step,quoted_input_tokens,quoted_output_tokens,reserved_atoms FROM commerce.ai_cost_reservation")).rows[0];
  assert.deepEqual(reservation,{state:'reserved',step:'assistant_0',quoted_input_tokens:1800,quoted_output_tokens:200,reserved_atoms:String(quotedAtoms)});
  assert.equal((await pg.owner.query("SELECT receipt->'calls'->0->>'state' AS status FROM finance.assistant_run")).rows[0].status,'sent');
  return Response.json({model:provider.model.bound.modelVersion,choices:[{finish_reason:'stop',message:{role:'assistant',content:settled}}],
   usage:{prompt_tokens:1200,completion_tokens:20,total_tokens:1220}});
 });
 const { runNextRecognitionRequest }=await import('../src/analyzer-next-store.ts');
 let failAfterDispatch=true;
 const execute=()=>runNextRecognitionRequest(pg.finance,'first',b,provider,key,async()=>{},transport,async context=>{
  const quote=await recognitionFixtureQuote(context,transport.certificate);
  quotedBytes=quote.body;quotedAtoms=quote.reserveAtoms;
  const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
  assert.equal((await context.readCanonicalNames(recognitionWorkBudget(performance.now()+1000))).scanComplete,true);
  const issued=await context.readRecognitionExtraction(recognitionWorkBudget(performance.now()+1000,undefined,1));
  assert.equal(issued.status,'issued');
  latest=issued.source;
  assert.equal((await context.dispatchPrimary(quote)).value,settled);
  assert.equal(isIssuedRecognitionExtractionSource(issued.source),true); // Needed for verification after normal settlement.
  if(failAfterDispatch)throw Error('SYNTHETIC_PUBLICATION_FAILURE');
  return recognitionFixtureOutcome(context,1);
 });
 await assert.rejects(execute(),/SYNTHETIC_PUBLICATION_FAILURE/);
 assert.ok(latest&&!isIssuedRecognitionExtractionSource(latest));
 assert.equal(await count('finance.analyzer_message'),0);
 assert.equal((await pg.owner.query('SELECT state FROM commerce.ai_cost_reservation')).rows[0].state,'settled');
 failAfterDispatch=false;
 await execute();
 assert.ok(latest&&!isIssuedRecognitionExtractionSource(latest));
 assert.equal(fetches,1);
 assert.equal(await count('finance.analyzer_message'),1);
 assert.equal(await count('commerce.ai_cost_reservation'),1);
 const replay=await runNextRecognitionRequest(pg.finance,'first',b,provider,key,async()=>{},transport,async()=>assert.fail('no work on replay'));
 assert.equal(replay.result.replayed,true);
 assert.equal(replay.result.understandingCalls,0);
 await assert.rejects(run(b),e=>(e as any).code==='AI_REQUEST_CHANGED');
 await assert.rejects(runNextRecognitionRequest(pg.finance,'first',{...b,text:' '+b.text},provider,key,async()=>{},transport,async()=>assert.fail('no work on payload change')),
  e=>(e as any).code==='AI_REQUEST_CHANGED');
});

test('recognition primary preserves source proof on an ordinary unknown delivery and never posts again',async()=>{
 const b={...await body(),text:'размер займа: две тысячи 500 рублей'};
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const {proposeRecognitionLiteral}=await import('../src/analyzer-recognition-literal.ts');
 const makeBudget=(limit=65536)=>recognitionWorkBudget(performance.now()+1000,undefined,limit);
 let fetches=0;
 const transport=await recognitionFixtureTransport(async()=>{fetches++;throw Error('Mock transport lost response');});
 const {runNextRecognitionRequest}=await import('../src/analyzer-next-store.ts');
 const execute=()=>runNextRecognitionRequest(pg.finance,'first',b,provider,key,async()=>{},transport,async context=>{
  const issued=await context.readRecognitionExtraction(makeBudget());
  assert.equal(issued.status,'issued');
  const quote=await recognitionFixtureQuote(context,transport.certificate);
  await assert.rejects(context.dispatchPrimary(quote),/ASSISTANT_DELIVERY_UNKNOWN/);
  assert.strictEqual(await context.readRecognitionExtraction(makeBudget(1)),issued);
  // Only the narrow local literal witness survives; no task/publication is granted.
  assert.equal(proposeRecognitionLiteral(issued.source,{frame:issued.source.frame,executionKey:'exec:compute:loan:loan',
    variant:'registered',path:['loan.principal'],mode:'hypothesis'},makeBudget()).status,'literal_proposal');
  throw Error('SYNTHETIC_RETURN_LOST');
 });
 for(let i=0;i<2;i++)await assert.rejects(execute(),/SYNTHETIC_RETURN_LOST/);
 assert.equal(fetches,1);assert.equal(await count('commerce.ai_cost_reservation'),1);
 assert.equal((await pg.owner.query('SELECT state FROM commerce.ai_cost_reservation')).rows[0].state,'unknown');
 assert.equal(await count('finance.analyzer_message'),0);
});

test('recognition dispatch is fenced by actual PostgreSQL data revision and rejects an unbound quote without reserving',async()=>{
 const b=await body();
 const transport=await recognitionFixtureTransport(async()=>assert.fail('no HTTP on stale scope'));
 const {runNextRecognitionRequest}=await import('../src/analyzer-next-store.ts');
 let quoteWasPrepared=false;
 await assert.rejects(runNextRecognitionRequest(pg.finance,'first',b,provider,key,async()=>{},transport,async context=>{
  await assert.rejects(context.dispatchPrimary(await recognitionFixtureQuote(context,transport.certificate,'wrong basis')),e=>(e as any).code==='ASSISTANT_MODEL_CHANGED');
  const quote=await recognitionFixtureQuote(context,transport.certificate);
  quoteWasPrepared=true;
  await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
  await context.dispatchPrimary(quote);
  return recognitionFixtureOutcome(context,0);
 }),e=>(e as any).code==='AI_STATE_CHANGED');
 assert.equal(quoteWasPrepared,true);
 assert.equal(await count('commerce.ai_cost_reservation'),0);
 assert.equal(await count('finance.analyzer_message'),0);
});

async function recognitionFixtureTransport(fetcher:typeof fetch){
 const {recognitionContract}=await import('../src/analyzer-recognition-dispatch.ts');
 const {completionEndpoints}=await import('../src/benchmark-transport.ts');
 const certificate:import('../src/analyzer-recognition-dispatch.ts').RecognitionCertificate={
  contract:recognitionContract,primaryProfileId:'fixture-primary',revision:'fixed-test-certificate',
  provider:'cloud',endpoint:completionEndpoints.cloud,model:provider.model.bound.modelVersion,
  counterId:'fixture-token-counter',templateHash:'fixture-tokenizer',deploymentScope:'test',
  pathMaxRequestBytes:262144,maxRequestBytes:262144,contextLimit:32768,outputLimit:2400,
  p95Ms:500,timeoutMs:10000,features:[],price:provider.policy.price,
 };
 return {certificate,fetcher,credentials:{apiKey:'synthetic-recognition-no-network'}};
}
async function recognitionFixtureQuote(context:Pick<import('../src/analyzer-next-store.ts').NextRecognitionStoreContext,'basis'|'environment'>,
 certificate:import('../src/analyzer-recognition-dispatch.ts').RecognitionCertificate,change?:string){
 const {recognitionDigest}=await import('../src/analyzer-recognition-wire.ts');
 const {prepareRecognitionDispatch}=await import('../src/analyzer-recognition-dispatch.ts');
 const {projectRecognition}=await import('../src/analyzer-recognition-catalogue.ts');
 const {createHash}=await import('node:crypto');
 const original=context.environment.question;
 const basis={requestId:context.environment.requestId,sourceDigest:createHash('sha256').update(JSON.stringify(original)).digest('hex'),
  basisDigest:recognitionDigest(change??context.basis),contextDigest:recognitionDigest([])};
 const projection=projectRecognition({candidates:['calc:fee_assessment'],complete:true},basis,[],262144);
 assert.equal(projection.status,'projection_ready');
 const result=await prepareRecognitionDispatch({original,context:[],projection:projection.projection,basis,
  deploymentScope:'test',primaryProfileId:'fixture-primary',requiredFeatures:[],maxOutputTokens:200,
  tailMs:1000,deadline:performance.now()+20000},certificate,{
  now:()=>performance.now(),current:async()=>true,
  countTokens:async(_body,wireDigest)=>({wireDigest,model:certificate.model,counterId:certificate.counterId,
   templateHash:certificate.templateHash,method:'certified_upper',inputBound:1800}),
 });
 assert.equal(result.status,'ready');
 return result.quote;
}
function recognitionFixtureOutcome(context:import('../src/analyzer-next-store.ts').NextRecognitionStoreContext,understandingCalls:number):NextExecution{
 return {answer:{registryVersion,mode:'unavailable',text:'Синтетическое уточнение для проверки хранения'},
  result:{status:'ambiguous',code:'TEST_BLOCKED',replayed:false,understandingCalls,asOfRevision:context.environment.dataRevision,historical:false}};
}

test('recognition does not admit text altered by question sanitization',async()=>{
 const b=await body();
 const transport=await recognitionFixtureTransport(async()=>assert.fail('no HTTP on changed source text'));
 const {runNextRecognitionRequest}=await import('../src/analyzer-next-store.ts');
 for(const text of ['Расход 12\t345 рублей','Сумма 10\u200b000 рублей','Сумма 2² тысячи']){
  await assert.rejects(runNextRecognitionRequest(pg.finance,'first',{...b,text},provider,key,async()=>{},transport,
   async()=>assert.fail('no interpretation on changed source text')),e=>(e as any).code==='ANALYZER_SOURCE_TEXT_UNAVAILABLE');
 }
 assert.equal(await count('finance.analyzer_task_request'),0);
 assert.equal(await count('finance.analyzer_message'),0);
 assert.equal(await count('commerce.ai_cost_reservation'),0);
});

test('recognition leaves an unpriced model response held without debiting the pinned tariff or sending twice',async()=>{
 const b=await body();
 let fetches=0;
 const transport=await recognitionFixtureTransport(async()=>{
  fetches++;
  return Response.json({model:'other-unpriced-model',choices:[{finish_reason:'stop',message:{role:'assistant',content:'{"tasks":[]}'}}],
   usage:{prompt_tokens:1200,completion_tokens:20,total_tokens:1220}});
 });
 const {runNextRecognitionRequest}=await import('../src/analyzer-next-store.ts');
 const execute=()=>runNextRecognitionRequest(pg.finance,'first',b,provider,key,async()=>{},transport,async context=>{
  await assert.rejects(context.dispatchPrimary(await recognitionFixtureQuote(context,transport.certificate)),/ASSISTANT_DELIVERY_UNKNOWN/);
  throw Error('SYNTHETIC_RETURN_LOST');
 });
 for(let i=0;i<2;i++)await assert.rejects(execute(),/SYNTHETIC_RETURN_LOST/);
 assert.equal(fetches,1);
 const pending=(await pg.owner.query('SELECT state,reserved_atoms,settled_atoms,reported_model_version FROM commerce.ai_cost_reservation')).rows[0];
 assert.equal(pending.state,'unknown');assert.ok(BigInt(pending.reserved_atoms)>0n);
 assert.equal(pending.settled_atoms,null);assert.equal(pending.reported_model_version,null);
 assert.equal((await pg.owner.query('SELECT spent_atoms FROM commerce.ai_project_budget')).rows[0].spent_atoms,'0');
 assert.equal(await count('finance.analyzer_message'),0);
});

test('recognition records paid same-model tokens even if completion has no usable answer',async()=>{
 const b=await body();
 const transport=await recognitionFixtureTransport(async()=>Response.json({model:provider.model.bound.modelVersion,
  choices:[{finish_reason:'length',message:{role:'assistant',content:'{"tasks":'}}],
  usage:{prompt_tokens:1200,completion_tokens:20,total_tokens:1220}}));
 const {runNextRecognitionRequest}=await import('../src/analyzer-next-store.ts');
 await runNextRecognitionRequest(pg.finance,'first',b,provider,key,async()=>{},transport,async context=>{
  await assert.rejects(context.dispatchPrimary(await recognitionFixtureQuote(context,transport.certificate)),/ASSISTANT_MODEL_ERROR/);
  return recognitionFixtureOutcome(context,1);
 });
 const receipt=(await pg.owner.query('SELECT state,settled_atoms,reported_input_tokens,reported_output_tokens FROM commerce.ai_cost_reservation')).rows[0];
 assert.equal(receipt.state,'settled');assert.ok(BigInt(receipt.settled_atoms)>0n);
 assert.equal(receipt.reported_input_tokens,1200);assert.equal(receipt.reported_output_tokens,20);
});

test('recognition releases a reservation only when a committed slot expires locally before fetch',async()=>{
 const b=await body();
 let fetches=0,deadline=0,sawReservationCommit=false;
 const transport=await recognitionFixtureTransport(async()=>{fetches++;throw Error('late HTTP must not start');});
 const {runNextRecognitionRequest}=await import('../src/analyzer-next-store.ts');
 const pool=pg.finance,connect=pool.connect;
 const previous=Object.getOwnPropertyDescriptor(performance,'now');
 const restoreClock=()=>{if(previous)Object.defineProperty(performance,'now',previous);else Reflect.deleteProperty(performance,'now');};
 pool.connect=(async ()=>{
  const db=await (connect as ()=>Promise<PoolClient>).call(pool),query=db.query,release=db.release;
  let reserving=false;
  db.query=(async(...args:unknown[])=>{
   const sql=typeof args[0]==='string'?args[0]:'';
   const result=await Reflect.apply(query,db,args);
   if(/INSERT INTO commerce\.ai_cost_reservation/iu.test(sql))reserving=true;
   if(sql==='COMMIT'&&reserving){
    sawReservationCommit=true;
    Object.defineProperty(performance,'now',{configurable:true,value:()=>deadline+1});
   }
   return result;
  }) as PoolClient['query'];
  db.release=((...args:unknown[])=>{
   db.query=query;db.release=release;return Reflect.apply(release,db,args);
  }) as PoolClient['release'];
  return db;
 }) as typeof pool.connect;
 try{
  await runNextRecognitionRequest(pool,'first',b,provider,key,async()=>{},transport,async context=>{
   const quote=await recognitionFixtureQuote(context,transport.certificate);deadline=quote.deadline;
   try{await assert.rejects(context.dispatchPrimary(quote),/ASSISTANT_TURN_DEADLINE/);}finally{restoreClock();}
   await assert.rejects(context.dispatchPrimary(quote),/ASSISTANT_TURN_DEADLINE/);
   return recognitionFixtureOutcome(context,0);
  });
 }finally{pool.connect=connect;restoreClock();}
 assert.equal(sawReservationCommit,true);assert.equal(fetches,0);
 const paid=(await pg.owner.query('SELECT state,settled_atoms,reported_input_tokens FROM commerce.ai_cost_reservation')).rows[0];
 assert.deepEqual(paid,{state:'released',settled_atoms:'0',reported_input_tokens:null});
 const accounting=(await pg.owner.query('SELECT state,usage_state,error_code FROM commerce.analyzer_request')).rows[0];
 assert.deepEqual(accounting,{state:'failed',usage_state:'not_sent',error_code:'ASSISTANT_TURN_DEADLINE'});
 const journal=(await pg.owner.query("SELECT receipt->'calls'->0 AS call FROM finance.assistant_run")).rows[0].call;
 assert.equal(journal.state,'failed');assert.equal(journal.code,'ASSISTANT_TURN_DEADLINE');assert.equal(journal.usage,undefined);
 assert.deepEqual((await pg.owner.query('SELECT spent_atoms,reserved_atoms FROM commerce.ai_project_budget')).rows[0],
  {spent_atoms:'0',reserved_atoms:'0'});
});


test('real recognition store shares the exact issued source across canonical names and literal binding, then retires on stale data',async()=>{
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const {proposeRecognitionLiteral}=await import('../src/analyzer-recognition-literal.ts');
 const {recognitionDigest}=await import('../src/analyzer-recognition-wire.ts');
 const {isIssuedRecognitionExtractionSource}=await import('../src/analyzer-recognition-extraction-source.ts');
 const {runNextRecognitionRequest}=await import('../src/analyzer-next-store.ts');
 const budget=(limit=65536)=>recognitionWorkBudget(performance.now()+5000,undefined,limit);
 const exact=await body(), text='размер займа: две тысячи 500 рублей';
 const transport=await recognitionFixtureTransport(async()=>assert.fail('no provider during local evidence'));
 const end=new Error('end of synthetic observation');
 await assert.rejects(runNextRecognitionRequest(pg.finance,'first',{...exact,text},provider,key,async()=>{},transport,
  async context=>{
   // Mutating the consumer's copies cannot change what was stored and claimed.
   context.environment.question='размер займа: 7 рублей';
   context.environment.dataRevision='fake';
   const names=await context.readCanonicalNames(budget());
   assert.equal(names.scanComplete,true);
   const issued=await context.readRecognitionExtraction(budget(1));
   assert.equal(issued.status,'issued'); // enough only for a guarded cache hit, not a rescan
   assert.equal(await context.readRecognitionExtraction(budget(1)),issued);
   assert.equal(issued.source.frame.basisDigest,recognitionDigest(context.basis));
   assert.equal(issued.source.frame.basisDigest,names.basisDigest);
   assert.equal(issued.source.frame.sourceDigest,names.sourceDigest);
   assert.equal(issued.source.frame.requestId,exact.id);
   assert.equal(issued.source.evidence.text,text);
   assert.ok(Object.isFrozen(issued) && Object.isFrozen(issued.source));
   const dst={frame:issued.source.frame,executionKey:'exec:compute:loan:loan',
    variant:'registered',path:['loan.principal'],mode:'hypothesis'} as const;
   const candidate=proposeRecognitionLiteral(issued.source,dst,budget());
   assert.ok(candidate.status==='literal_proposal'&&candidate.normalizedValue==='250000');
   assert.equal(proposeRecognitionLiteral(structuredClone(issued.source),dst,budget()).status,'unresolved');
   await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
   await assert.rejects(context.readRecognitionExtraction(budget(1)),/AI_STATE_CHANGED/);
   assert.equal(isIssuedRecognitionExtractionSource(issued.source),false);
   assert.equal(proposeRecognitionLiteral(issued.source,dst,budget()).status,'unresolved');
   await assert.rejects(context.readCanonicalNames(budget(1)),/AI_STATE_CHANGED/);
   throw end;
  }), e=>e===end);
 assert.equal(await count('commerce.ai_cost_reservation'),0);
 assert.equal(await count('finance.analyzer_message'),0);
});


test('a stale snapshot during mock transport still settles known usage but immediately retires extraction',async()=>{
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const {isIssuedRecognitionExtractionSource}=await import('../src/analyzer-recognition-extraction-source.ts');
 const {runNextRecognitionRequest}=await import('../src/analyzer-next-store.ts');
 const b=await body();
 const transport=await recognitionFixtureTransport(async()=>{
  await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
  return Response.json({model:provider.model.bound.modelVersion,choices:[{finish_reason:'stop',message:{role:'assistant',
   content:JSON.stringify({tasks:[],issues:[{kind:'ambiguous',quote:'Кредит'}]})}}],
   usage:{prompt_tokens:1200,completion_tokens:20,total_tokens:1220}});
 });
 const end=new Error('end of synthetic observation');
 await assert.rejects(runNextRecognitionRequest(pg.finance,'first',b,provider,key,async()=>{},transport,
  async context=>{
   const issued=await context.readRecognitionExtraction(recognitionWorkBudget(performance.now()+1000));
   assert.equal(issued.status,'issued');
   await assert.rejects(context.dispatchPrimary(await recognitionFixtureQuote(context,transport.certificate)),/AI_STATE_CHANGED/);
   assert.equal(isIssuedRecognitionExtractionSource(issued.source),false);
   throw end;
  }), e=>e===end);
 assert.equal((await pg.owner.query('SELECT state FROM commerce.ai_cost_reservation')).rows[0].state,'settled');
 assert.equal(await count('finance.analyzer_message'),0);
});


test('a caught failed recognition authority check cannot later reserve or publish within the same request',async()=>{
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const {isIssuedRecognitionExtractionSource}=await import('../src/analyzer-recognition-extraction-source.ts');
 const {runNextRecognitionRequest}=await import('../src/analyzer-next-store.ts');
 const b=await body();
 const transport=await recognitionFixtureTransport(async()=>assert.fail('no provider on retired scope'));
 const period=()=>recognitionWorkBudget(performance.now()+1000);
 let allowed=true;
 await assert.rejects(runNextRecognitionRequest(pg.finance,'first',b,provider,key,async()=>{
  if(!allowed)throw Error('SYNTHETIC_GUARD_DENIED');
 },transport,async context=>{
  const issued=await context.readRecognitionExtraction(period());
  assert.equal(issued.status,'issued');
  const quote=await recognitionFixtureQuote(context,transport.certificate);
  allowed=false;
  await assert.rejects(context.readRecognitionExtraction(period()),/SYNTHETIC_GUARD_DENIED/);
  assert.equal(isIssuedRecognitionExtractionSource(issued.source),false);
  allowed=true;
  await assert.rejects(context.dispatchPrimary(quote),/AI_STATE_CHANGED/);
  return recognitionFixtureOutcome(context,0); // Store's final guard also refuses.
 }), /AI_STATE_CHANGED/);
 assert.equal(await count('commerce.ai_cost_reservation'),0);
 assert.equal(await count('finance.analyzer_message'),0);
});


test('a concurrent ownership refusal cannot expose a later successful model payload',async()=>{
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const {isIssuedRecognitionExtractionSource}=await import('../src/analyzer-recognition-extraction-source.ts');
 const {runNextRecognitionRequest}=await import('../src/analyzer-next-store.ts');
 const b=await body();
 let arrived!:()=>void,resume!:()=>void;
 const started=new Promise<void>(r=>arrived=r),finish=new Promise<void>(r=>resume=r);
 const transport=await recognitionFixtureTransport(async()=>{
  arrived();await finish;
  return Response.json({model:provider.model.bound.modelVersion,choices:[{finish_reason:'stop',message:{role:'assistant',
   content:JSON.stringify({tasks:[],issues:[{kind:'ambiguous',quote:'Кредит'}]})}}],
   usage:{prompt_tokens:1200,completion_tokens:20,total_tokens:1220}});
 });
 const period=()=>recognitionWorkBudget(performance.now()+1000);
 let allowed=true;
 const reply=runNextRecognitionRequest(pg.finance,'first',b,provider,key,async()=>{
  if(!allowed)throw Error('SYNTHETIC_GUARD_DENIED');
 },transport,async context=>{
  const issued=await context.readRecognitionExtraction(period());
  assert.equal(issued.status,'issued');
  const pending=context.dispatchPrimary(await recognitionFixtureQuote(context,transport.certificate));
  const checked=assert.rejects(pending,/AI_STATE_CHANGED/);
  try{
   await started;
   allowed=false;
   await assert.rejects(context.readRecognitionExtraction(period()),/SYNTHETIC_GUARD_DENIED/);
   assert.equal(isIssuedRecognitionExtractionSource(issued.source),false);
  }finally{allowed=true;resume();}
  await checked;
  return recognitionFixtureOutcome(context,1);
 });
 await assert.rejects(reply,/AI_STATE_CHANGED/);
 assert.equal((await pg.owner.query('SELECT state FROM commerce.ai_cost_reservation')).rows[0].state,'settled');
 assert.equal(await count('finance.analyzer_message'),0);
});

test('early lock timeout inside dispatch admission rolls back and reports busy without sending',async()=>{
 const b=await body(),lock=await pg.owner.connect();
 try{
  await lock.query('BEGIN');
  await lock.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['assistant-monthly:'+provider.policy.projectId]);
  const {dispatchTransaction}=await import('../src/analyzer-dispatch-admission.ts');
  let databaseCode:unknown,directCode:unknown;
  try{await dispatchTransaction(pg.finance,'first',performance.now()+2000,async db=>{
   await db.query("UPDATE finance.assistant_profile SET timezone='Europe/Riga' WHERE user_id='first'");
   await db.query("SET LOCAL lock_timeout='25ms'");
   try{await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['assistant-monthly:'+provider.policy.projectId]);}
   catch(error){databaseCode=(error as {code?:string})?.code;throw error;}
  });}catch(error){directCode=(error as {code?:string})?.code;}
  const reply=await run(b);
  assert.deepEqual({databaseCode,directCode,status:reply.result.status,replyCode:reply.result.status==='failed'&&reply.result.code},
   {databaseCode:'55P03',directCode:'ASSISTANT_DISPATCH_BUSY',status:'failed',replyCode:'ASSISTANT_DISPATCH_BUSY'});
 }finally{await lock.query('ROLLBACK');lock.release();}
 assert.equal((await pg.owner.query("SELECT timezone FROM finance.assistant_profile WHERE user_id='first'")).rows[0].timezone,'Europe/Moscow');
 assert.equal(await count('commerce.ai_cost_reservation'),0);
 assert.equal(await count('commerce.analyzer_request'),0);
 assert.equal((await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE request_id=$1',[b.id])).rows[0].receipt.calls.length,0);
 assert.equal(posts,0);
});

test('same SQLSTATE at COMMIT acknowledgment is not classified as confirmed rollback',async()=>{
 const {dispatchTransaction}=await import('../src/analyzer-dispatch-admission.ts');
 const pool=pg.finance,connect=pool.connect;
 let committed=false;
 pool.connect=(async ()=>{
  const db=await (connect as ()=>Promise<PoolClient>).call(pool),query=db.query,release=db.release;
  db.query=(async (...args:unknown[])=>{
   const result=await Reflect.apply(query,db,args);
   if(args[0]==='COMMIT'){
    committed=true;
    throw Object.assign(new Error('synthetic acknowledgment lost'),{code:'55P03'});
   }
   return result;
  }) as PoolClient['query'];
  db.release=((...args:unknown[])=>{db.query=query;db.release=release;return Reflect.apply(release,db,args);}) as PoolClient['release'];
  return db;
 }) as typeof pool.connect;
 try{
  await assert.rejects(dispatchTransaction(pool,'first',performance.now()+2000,async db=>{await db.query('SELECT 1');}),/AI_COST_RECONCILIATION_REQUIRED/);
 }finally{pool.connect=connect;}
 assert.equal(committed,true);
 assert.equal(await count('commerce.ai_cost_reservation'),0);
 assert.equal(posts,0);
 assert.equal((await pool.query('SELECT 1 AS n')).rows[0].n,1);
});

test('recognition publication persists a verified calculator result and replays without a PrototypeSession',async()=>{
 const b=await body();
 const reply=await publishRecognition(b);
 assert.equal(reply.result.status,'ok');assert.equal(reply.result.understandingCalls,0);assert.ok(reply.result.planDigest);
 assert.equal(reply.answer.calculation?.kind,'deposit');
 const checkpoint=await snapshot(b);
 assert.deepEqual(Object.keys(checkpoint).sort(),['head','mac','version']);
 assert.equal(checkpoint.head,b.id);
 assert.equal(checkpoint.version,'cashneuro-recognition-checkpoint/1');
 const sealed=(await pg.owner.query('SELECT receipt FROM finance.assistant_run')).rows[0].receipt;
 assert.equal(sealed.conversation.checkpoint.mac,checkpoint.mac);
 assert.equal(sealed.conversation.publication.version,'cashneuro-recognition-publication/1');
 assert.equal(sealed.result.staged.planDigest,reply.result.planDigest);
 assert.deepEqual(sealed.calls,[]);
 assert.equal(await count('commerce.ai_cost_reservation'),0);
 assert.equal(await count('finance.analyzer_message'),1);
 const replay=await publishRecognition(b,async()=>assert.fail('Durable replay must not execute'));
 assert.equal(replay.result.replayed,true);assert.deepEqual(replay.answer,reply.answer);
 await assert.rejects(run(b),e=>(e as any).code==='AI_REQUEST_CHANGED');
 const following={...b,id:randomUUID(),text:'Вклад 12000 рублей на 12 месяцев'};
 await publishRecognition(following);
 assert.equal((await snapshot(b)).head,following.id);
 const old=await publishRecognition(b,async()=>assert.fail('Old committed result must not promote the head'));
 assert.equal(old.result.replayed,true);assert.equal((await snapshot(b)).head,following.id);
 await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
 await assert.rejects(publishRecognition(b,async()=>assert.fail('Stale result must not execute')),e=>(e as any).code==='AI_STATE_CHANGED');
});

test('recognition publication atomically rolls back its result, sealed receipt and head on a database failure',async()=>{
 const b=await body();
 await pg.owner.query("CREATE FUNCTION finance.test_fail_publication() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.state='completed' THEN RAISE EXCEPTION 'SYNTHETIC_PUBLICATION_ROLLBACK'; END IF; RETURN NEW; END$$; CREATE TRIGGER test_fail_publication BEFORE UPDATE ON finance.analyzer_task_request FOR EACH ROW EXECUTE FUNCTION finance.test_fail_publication();");
 try{await assert.rejects(publishRecognition(b),/SYNTHETIC_PUBLICATION_ROLLBACK/);}
 finally{await pg.owner.query('DROP TRIGGER test_fail_publication ON finance.analyzer_task_request; DROP FUNCTION finance.test_fail_publication();');}
 assert.equal(await count('finance.analyzer_message'),0);
 assert.equal(await count('finance.assistant_conversation'),0);
 assert.equal(await count('finance.analyzer_dependency'),0);
 assert.equal((await pg.owner.query("SELECT receipt ? 'result' AS done FROM finance.assistant_run")).rows[0].done,false);
 assert.equal((await publishRecognition(b)).result.status,'ok');
 assert.equal(await count('finance.analyzer_message'),1);
});

test('recognition publication cannot commit a cancelled request or return an erased dependent result',async()=>{
 const b=await body();
 await assert.rejects(publishRecognition(b,c=>localRecognitionPublication(c,[],[],async()=>{
  await within(db=>cancelAnalyzerTask(db,'first',{id:b.id,chatId:b.chatId,chatEpoch:b.chatEpoch}));
 })),e=>(e as any).code==='AI_REQUEST_CANCELLED');
 assert.equal(await count('finance.analyzer_message'),0);
 assert.equal(await count('finance.assistant_conversation'),0);
 const old=await body(),missing=randomUUID();
 await assert.rejects(publishRecognition(old,c=>localRecognitionPublication(c,[missing])),e=>(e as any).code==='DEPENDENCY_UNAVAILABLE');
 assert.equal(await count('finance.analyzer_message'),0);
 const other=await body();
 await publishRecognition(other);
 await within(db=>db.query("DELETE FROM finance.analyzer_message WHERE user_id='first' AND id=$1",[other.id]));
 await assert.rejects(publishRecognition(other,async()=>assert.fail('Do not restore an erased reply')),
  e=>(e as any).code==='AI_STATE_CHANGED');
});

async function publishRecognition(
 b:Awaited<ReturnType<typeof body>>,
 callback: (context:import('../src/analyzer-next-store.ts').NextRecognitionPublicationContext)=>Promise<void>=localRecognitionPublication,
){
 const {runNextRecognitionPublicationRequest}=await import('../src/analyzer-next-store.ts');
 return runNextRecognitionPublicationRequest(pg.finance,'first',b,provider,key,async()=>{},{
  certificate:null,credentials:{},fetcher:async()=>assert.fail('No traffic in a local publication'),
 },callback);
}
async function localRecognitionPublication(
 context:import('../src/analyzer-next-store.ts').NextRecognitionPublicationContext,dependencyIds:readonly string[]=[],
 statementFileIds:readonly string[]=[], beforeCommit?:()=>Promise<void>, cloneStaged=false,
 options:Readonly<{partial?:true;unknown?:true}>={},
){
 const {coordinateRecognitionTurn}=await import('../src/analyzer-recognition-turn.ts');
 const {recognitionCalculatorExecutionPorts}=await import('../src/analyzer-recognition-calculator-execution.ts');
 const deadline=performance.now()+20000,current=()=>context.within(async()=>true);
 const node={id:'one',action:'compute',subject:'deposit',operation:'deposit',variant:'registered',visible:true,proof:'true' as const,
  parameters:{'deposit.principal':'1000000','deposit.annualRate':'0','deposit.months':'12','deposit.capitalization':false}};
 const facts:import('../src/analyzer-recognition-routing.ts').RecognitionFacts={
  origin:'local',access:'allowed',proof:'true',schemaOK:true,catalogComplete:true,representable:'true',
  modelPermitted:false,sourceIntact:true,budgetAvailable:true,proofPossible:true,action:'compute',
 };
 const branches=[
  ...(!options.unknown?[{id:'one',nodes:[node],facts}]:[]),
  ...(options.partial||options.unknown?[{id:'unresolved',nodes:[],facts:{...facts,proof:'unknown' as const}}]:[]),
 ];
 let commitError:unknown;
 const result=await coordinateRecognitionTurn({requestId:context.environment.requestId,original:context.environment.question,
  basis:context.basis,deadline,tailMs:1000,certificate:null,deploymentScope:'test',primaryProfileId:'offline',maxOutputTokens:200,
 },{
  now:()=>performance.now(),authorize:current,claim:async()=>({state:'claimed',ticket:'store-lease'}),
  extract:async(_original,frame)=>({sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest,evidence:{}}),
  bind:async source=>({...source,partition:'exact_partition',branches}),
  resolve:async()=>assert.fail('Unexpected scope resolution'),project:async()=>assert.fail('No model projection'),
  countTokens:async()=>assert.fail('No model accounting'),dispatch:async()=>assert.fail('No model dispatch'),sourceCase:()=>null,
  verifyCandidate:async()=>assert.fail('No model result'),resolveData:async()=>assert.fail('No data port'),
  resolveViewsAndCommands:async()=>assert.fail('No view or command'),
  graph:async outcomes=>({nodes:outcomes.flatMap(outcome=>outcome.nodes??[]),bindings:[]}),
  planProof:{current,verifyNode:async(_node,descriptor)=>descriptor.adapter==='calculator',verifyBinding:async()=>false},
  execution:()=>({...recognitionCalculatorExecutionPorts(),claimExecution:current,current,
   verifyResultBinding:async()=>false,materialize:async()=>assert.fail('No materialization'),validateMaterialized:async()=>true,
   classifyError:async()=> 'global',
  }),
  async commit(_ticket,staged){
   if(options.unknown)assert.equal(staged.execution,null);
   else assert.equal(staged.execution?.status,'ok');
   const shown=staged.execution?.outputs[0]?.outputs.find(o=>o.fact.quality==='exact'&&o.fact.type==='display_result')?.fact;
   if(!options.unknown)assert.ok(shown&&shown.quality==='exact');
   const calculation=(shown?.quality==='exact'?shown.value:undefined) as unknown as import('../../../packages/analyzer/src/types.ts').Answer['calculation'];
   await beforeCommit?.();
   try{
    return await context.commit(cloneStaged?structuredClone(staged):staged,{registryVersion,
     mode:options.unknown?'clarification':'deterministic',
     text:options.unknown?'Что нужно вычислить?':options.partial?'Вклад рассчитан. Уточните вторую часть.':'Расчёт вклада выполнен.',
     ...(calculation?{calculation}:{})},dependencyIds,deadline,statementFileIds);
   }catch(error){commitError=error;return false;}
  },
  release:async()=>{},
 });
 if(commitError)throw commitError;
 assert.equal(result.status,'committed');
}

test('recognition publication requires the coordinator-issued staged object for the admitted request',async()=>{
 const b=await body();
 await assert.rejects(publishRecognition(b,c=>localRecognitionPublication(c,[],[],undefined,true)),
  e=>(e as any).code==='ANALYZER_PUBLICATION_EVIDENCE_INVALID');
 assert.equal(await count('finance.assistant_conversation'),0);
 assert.equal(await count('finance.analyzer_message'),0);
});

test('recognition publication binds real owned statement file lineage without exposing it in the answer',async()=>{
 const {financeView,acceptAccount,importEpoch}=await import('../src/finance.ts');
 const {syntheticOperations}=await import('./operations-fixture.ts');
 const account=randomUUID(),batch=randomUUID(),statement=randomUUID();
 const [dependent]=await within(async db=>{
  const state=await financeView(db,'first');
  await acceptAccount(db,'first',importEpoch(state),{id:account,bankId:'tbank',systemName:'Synthetic statement account',type:'bank_account'});
  await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES('first',$1,$2,$3,repeat('a',64),'{}','completed')",
   [batch,state.generation,randomUUID()]);
  await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
   statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id)
   VALUES('first',$1,$2,1,'tbank',repeat('1',64),0,false,'2026-09-01','2026-09-30','operation',0,true,$3)`,[statement,batch,account]);
  return syntheticOperations(db,'first',1,account,state.categories[0]!.id);
 });
 assert.ok(dependent);
 const b=await body();
 const reply=await publishRecognition(b,c=>localRecognitionPublication(c,[dependent],[statement]));
 // This is a storage fixture, not a calculator claim about statement data.
 assert.equal(await count('finance.analyzer_statement_dependency'),1);
 assert.equal(await count('finance.analyzer_dependency'),1);
 assert.ok(!JSON.stringify(reply).includes(statement));
 assert.ok(!JSON.stringify(reply).includes(dependent));
 assert.equal((await publishRecognition(b)).result.replayed,true);
 // The protected bookkeeping independently proves the exact dependency set.
 await pg.owner.query('DELETE FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',['first',b.id]);
 await assert.rejects(publishRecognition(b,async()=>assert.fail('Missing proof must not execute')),e=>(e as any).code==='AI_STATE_CHANGED');
});

test('recognition publication expires after final SQL but before the known COMMIT boundary',async()=>{
 const b=await body();
 const pool=pg.finance,connect=pool.connect;
 const previous=Object.getOwnPropertyDescriptor(performance,'now');
 const restore=()=>{if(previous)Object.defineProperty(performance,'now',previous);else Reflect.deleteProperty(performance,'now');};
 let finishedSql=false;
 pool.connect=(async()=>{
  const db=await (connect as ()=>Promise<PoolClient>).call(pool),query=db.query,release=db.release;
  db.query=(async(...args:unknown[])=>{
   const answer=await Reflect.apply(query,db,args);
   if(typeof args[0]==='string'&&args[0].startsWith('UPDATE finance.analyzer_chat SET modified_at')){
    finishedSql=true;
    Object.defineProperty(performance,'now',{configurable:true,value:()=>Number.MAX_SAFE_INTEGER});
   }
   return answer;
  }) as PoolClient['query'];
  db.release=((...args:unknown[])=>{db.query=query;db.release=release;return Reflect.apply(release,db,args);}) as PoolClient['release'];
  return db;
 }) as typeof pool.connect;
 try{
  await assert.rejects(publishRecognition(b),/ASSISTANT_DISPATCH_BUSY/);
 }finally{pool.connect=connect;restore();}
 assert.equal(finishedSql,true);
 assert.equal(await count('finance.analyzer_message'),0);
 assert.equal(await count('finance.assistant_conversation'),0);
 assert.equal((await pg.owner.query("SELECT receipt ? 'result' AS done FROM finance.assistant_run")).rows[0].done,false);
});

test('recognition publication reports partial when only independent siblings were resolved',async()=>{
 const b=await body();
 const reply=await publishRecognition(b,c=>localRecognitionPublication(c,[],[],undefined,false,{partial:true}));
 assert.equal(reply.result.status,'partial');
 assert.equal(reply.answer.calculation?.kind,'deposit');
 assert.equal((await publishRecognition(b)).result.status,'partial');
});

test('recognition publication blocks an unknown primary delivery and never posts again for the same request',async()=>{
 const b=await body();
 let fetches=0;
 const transport=await recognitionFixtureTransport(async()=>{fetches++;throw Error('Synthetic transport disconnected');});
 const {runNextRecognitionPublicationRequest}=await import('../src/analyzer-next-store.ts');
 const turn=()=>runNextRecognitionPublicationRequest(pg.finance,'first',b,provider,key,async()=>{},transport,async c=>{
  // Exercise the defense at publication independently of the earlier
  // production coordinator's own unknown-delivery stop.
  const quote=await recognitionFixtureQuote(c,transport.certificate);
  await assert.rejects(c.dispatchPrimary(quote),/ASSISTANT_DELIVERY_UNKNOWN/);
  await localRecognitionPublication(c,[],[],undefined,false,{unknown:true});
 });
 for(let i=0;i<2;i++)await assert.rejects(turn(),e=>(e as any).code==='ASSISTANT_DELIVERY_UNKNOWN');
 assert.equal(fetches,1);
 assert.equal(await count('finance.analyzer_message'),0);
 assert.equal(await count('finance.assistant_conversation'),0);
 assert.equal(await count('commerce.analyzer_usage'),0);
 const marker=(await pg.owner.query("SELECT receipt ? 'result' AS done,receipt->'calls'->0->>'state' AS state FROM finance.assistant_run")).rows[0];
 assert.deepEqual(marker,{done:false,state:'unknown'});
 assert.equal((await pg.owner.query('SELECT state FROM commerce.ai_cost_reservation')).rows[0].state,'unknown');
});

async function priorLedgerPublication(exact:boolean,neutralRevision=false){
 const {seedAnalyzerStandardLedger}=await import('../src/analyzer-standard-ledger.ts');
 const {financeView}=await import('../src/finance.ts');
 const files:string[]=[];
 await within(async db=>{
  await seedAnalyzerStandardLedger(db,'first');
  if(!exact)return;
  const state=await financeView(db,'first'),batch=randomUUID();
  const {syntheticRecognitionCalendar}=await import('./recognition-synthetic-window-evidence.ts');
  const synthetic:Parameters<ReturnType<typeof syntheticRecognitionCalendar>['record']>[3][number][]=[];
  await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES('first',$1,$2,$3,repeat('b',64),'{}','completed')",
   [batch,state.generation,randomUUID()]);
  assert.equal(state.accounts.length,2);
  for(const [i,account] of state.accounts.entries()){
   const file=randomUUID();files.push(file);
   await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
    statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id)
    VALUES('first',$1,$2,$3,'tbank',$4,0,false,'2026-09-01','2026-09-30','operation',0,true,$5)`,
    [file,batch,i+1,String(i+1).repeat(64),account.id]);
   synthetic.push({fileId:file,accountId:account.id,from:'2026-09-01',through:'2026-09-30',rows:[]});
  }
  await syntheticRecognitionCalendar(provider).record(db,'first',state.generation,synthetic);
 });
 const head={...await body(),text:exact?'Доходы за сентябрь 2026 года':'Доходы за октябрь 2026 года'};
 if(neutralRevision){
  const next=await within(db=>analyzerTaskContext(db,'first',{generation:head.generation,
   change:{id:randomUUID(),revision:0,filter:{},touched:['period']}}));
  assert.equal(next.revision,1);head.globalRevision=next.revision;
 }
 const {executeRecognitionHttpRequest,createRecognitionHttpTestRuntime}=await import('../src/analyzer-recognition-engine.ts');
 const published=await executeRecognitionHttpRequest(pg.finance,'first',head,provider,key,async()=>{},createRecognitionHttpTestRuntime());
 assert.equal(published.result.status,exact?'ok':'partial');
 return {head,files,followUp:{...head,id:randomUUID(),text:'А за август 2026 года'}};
}

test('recognition ledger head issues only immutable exact recipe metadata to the same current source frame',async()=>{
 const {head,followUp,files}=await priorLedgerPublication(true);
 const {isIssuedRecognitionLedgerHead}=await import('../src/analyzer-next-store.ts');
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 let revoked:()=>boolean=()=>assert.fail('never issued');
 await assert.rejects(publishRecognition(followUp,async context=>{
  const source=await context.readRecognitionExtraction(recognitionWorkBudget(performance.now()+5000));
  assert.equal(source.status,'issued');
  const witness=await context.readRecognitionLedgerHead();
  assert.deepEqual(witness,{metric:'income',period:{start:'2026-09-01',end:'2026-10-01'}});
  assert.ok(witness&&Object.isFrozen(witness)&&Object.isFrozen(witness.period));
  assert.ok(!JSON.stringify(witness).includes(head.id));
  assert.ok(files.every(file=>!JSON.stringify(witness).includes(file)));
  assert.equal(isIssuedRecognitionLedgerHead(witness,source.source.frame),true);
  assert.equal(isIssuedRecognitionLedgerHead(witness,{...source.source.frame,requestId:head.id}),false);
  assert.equal(isIssuedRecognitionLedgerHead(structuredClone(witness),source.source.frame),false);
  assert.equal(await context.readRecognitionLedgerHead(),witness);
  revoked=()=>!isIssuedRecognitionLedgerHead(witness,source.source.frame);
  throw Error('SYNTHETIC_PROBE_ONLY');
 }),/SYNTHETIC_PROBE_ONLY/);
 assert.equal(revoked(),true);
 assert.equal(await count('finance.analyzer_message'),1);
 assert.equal(await count('commerce.ai_cost_reservation'),0);
});

test('recognition ledger head can reuse only a complete recipe from a coverage-limited amount after new data',async()=>{
 const {head,followUp}=await priorLedgerPublication(false);
 // The old answer must remain historical; the metadata belongs to the new
 // guarded turn and contains no usable numeric input or old coverage claim.
 await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
 await assert.rejects(publishRecognition(followUp,async context=>{
  const witness=await context.readRecognitionLedgerHead();
  assert.deepEqual(witness,{metric:'income',period:{start:'2026-10-01',end:'2026-11-01'}});
  const old=(await pg.owner.query('SELECT reply FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',['first',head.id])).rows[0].reply;
  assert.notEqual(context.environment.dataRevision,old.result.asOfRevision);
  assert.ok(!JSON.stringify(witness).includes(old.answer.text));
  throw Error('SYNTHETIC_PROBE_ONLY');
 }),/SYNTHETIC_PROBE_ONLY/);
});

test('recognition ledger head never skips over a newer unrelated non-ledger result',async()=>{
 const {head}=await priorLedgerPublication(true);
 const newer={...head,id:randomUUID(),text:'Вклад 12000 рублей на 12 месяцев'};
 await publishRecognition(newer);
 await assert.rejects(publishRecognition({...head,id:randomUUID(),text:'А за август 2026 года'},async context=>{
  assert.equal(await context.readRecognitionLedgerHead(),null);
  throw Error('SYNTHETIC_PROBE_ONLY');
 }),/SYNTHETIC_PROBE_ONLY/);
});

test('recognition ledger head rereads the actual surviving statement lineage in final commit',async()=>{
 const {head,followUp,files}=await priorLedgerPublication(true);
 await assert.rejects(publishRecognition(followUp,async context=>{
  assert.ok(await context.readRecognitionLedgerHead());
  // Fixture only: simulate a retention/dependency change that deliberately
  // leaves the lifecycle pointer and workspace revision untouched.
  await pg.owner.query('DELETE FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2 AND file_id=$3',
   ['first',head.id,files[0]]);
  await localRecognitionPublication(context);
 }),e=>(e as any).code==='AI_STATE_CHANGED');
 assert.equal((await snapshot(head)).head,head.id);
 assert.equal(await count('finance.analyzer_message'),1);
});

test('recognition ledger head cannot cross owners or survive access epoch changes',async()=>{
 const {followUp}=await priorLedgerPublication(true);
 const {runNextRecognitionPublicationRequest,isIssuedRecognitionLedgerHead}=await import('../src/analyzer-next-store.ts');
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 await assert.rejects(runNextRecognitionPublicationRequest(pg.finance,'second',followUp,provider,key,async()=>{},{
  certificate:null,credentials:{},fetcher:async()=>assert.fail('No provider call'),
 },async()=>assert.fail('No cross-owner witness callback')),e=>(e as any).code==='AI_STATE_CHANGED');
 await assert.rejects(publishRecognition(followUp,async context=>{
  const source=await context.readRecognitionExtraction(recognitionWorkBudget(performance.now()+5000));
  assert.equal(source.status,'issued');
  const witness=await context.readRecognitionLedgerHead();
  assert.ok(isIssuedRecognitionLedgerHead(witness,source.source.frame));
  await pg.owner.query("UPDATE identity.security_state SET epoch=epoch+1 WHERE user_id='first'");
  await assert.rejects(context.readRecognitionLedgerHead(),e=>(e as any).code==='AI_STATE_CHANGED');
  assert.equal(isIssuedRecognitionLedgerHead(witness,source.source.frame),false);
  throw Error('SYNTHETIC_PROBE_ONLY');
 }),/SYNTHETIC_PROBE_ONLY/);
});

test('recognition ledger head cannot publish a plan after a previously issued continuation authority retires',async()=>{
 const {head,followUp,files}=await priorLedgerPublication(true);
 await assert.rejects(publishRecognition(followUp,async context=>{
  assert.ok(await context.readRecognitionLedgerHead());
  await pg.owner.query('DELETE FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2 AND file_id=$3',
   ['first',head.id,files[0]]);
  await assert.rejects(context.readRecognitionLedgerHead(),e=>(e as any).code==='AI_STATE_CHANGED');
  await localRecognitionPublication(context);
 }),e=>(e as any).code==='AI_STATE_CHANGED');
 assert.equal((await snapshot(head)).head,head.id);
 assert.equal(await count('finance.analyzer_message'),1);
});


test('recognition neutral scope signs exact filter and touch state; a nonzero unchanged neutral head recalculates',async()=>{
 const {head}=await priorLedgerPublication(true,true);
 const followUp={...head,id:randomUUID(),text:'А за октябрь 2026 года?'};
 const {executeRecognitionHttpRequest,createRecognitionHttpTestRuntime}=await import('../src/analyzer-recognition-engine.ts');
 const run=(b:typeof head)=>executeRecognitionHttpRequest(pg.finance,'first',b,provider,key,async()=>{},createRecognitionHttpTestRuntime());
 const answer=await run(followUp);
 assert.ok(answer.result.planDigest);assert.notEqual(answer.result.planDigest,(await run(head)).result.planDigest);
 assert.equal(answer.result.understandingCalls,0);assert.equal(answer.result.status,'partial');assert.match(answer.answer.text,/2026-10-01/);
 assert.equal((await run(followUp)).result.replayed,true);
 assert.equal(await count('commerce.ai_cost_reservation'),0);
 // Even a later neutral snapshot is a different scope contract. Do not
 // carry the recipe across explicitly touched state by comparing filters alone.
 const change=await within(db=>analyzerTaskContext(db,'first',{generation:head.generation,
  change:{id:randomUUID(),revision:1,filter:{},touched:['period']}}));
 const refused=await run({...followUp,id:randomUUID(),globalRevision:change.revision});
 assert.equal(refused.result.planDigest,null);assert.equal(refused.result.understandingCalls,0);
});

test('same-revision changed filters or touches cannot replay or publish a recognition answer',async()=>{
 const initial=await body();
 await publishRecognition(initial);const next={...initial,id:randomUUID()};
 await assert.rejects(publishRecognition(next,c=>localRecognitionPublication(c,[],[],async()=>{
  // Controlled fixture: exercise a torn update to the denormalized snapshot
  // without incrementing its revision. The old revision-only check missed it.
  await pg.owner.query("UPDATE finance.analyzer_globals SET snapshot=jsonb_set(snapshot,'{filter}','{\"from\":\"2026-10-01\"}') WHERE user_id='first'");
 })),e=>(e as any).code==='AI_CONTEXT_CHANGED');
 assert.equal(await count('finance.analyzer_message'),1);
 await assert.rejects(publishRecognition(initial,async()=>assert.fail('stale replay')),e=>(e as any).code==='AI_CONTEXT_CHANGED');
 await pg.owner.query("UPDATE finance.analyzer_globals SET snapshot=jsonb_set(jsonb_set(snapshot,'{filter}','{}'),'{touched}','{\"period\":0}') WHERE user_id='first'");
 await assert.rejects(publishRecognition(initial,async()=>assert.fail('stale touches')),e=>(e as any).code==='AI_CONTEXT_CHANGED');
 assert.equal(await count('commerce.ai_cost_reservation'),0);
});

test('a legacy signed unfiltered publication replays but its old basis cannot authorize a new continuation',async()=>{
 // Emit the earlier canonical envelope shape; never re-sign its contents
 // after the fact. The prior version did not bind the full filter snapshot.
 await pg.owner.query(`CREATE FUNCTION finance.test_pre_scope_receipt() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN
   NEW.expected=NEW.expected-'recognitionScopeVersion'-'erasureRevision';RETURN NEW;END$$;
   CREATE TRIGGER test_pre_scope BEFORE INSERT ON finance.analyzer_task_request
   FOR EACH ROW EXECUTE FUNCTION finance.test_pre_scope_receipt()`);
 let result:Awaited<ReturnType<typeof priorLedgerPublication>>;
 try{result=await priorLedgerPublication(true);}
 finally{await pg.owner.query('DROP TRIGGER test_pre_scope ON finance.analyzer_task_request; DROP FUNCTION finance.test_pre_scope_receipt()');}
 const {head,followUp}=result;
 const {executeRecognitionHttpRequest,createRecognitionHttpTestRuntime}=await import('../src/analyzer-recognition-engine.ts');
 const run=(b:typeof head)=>executeRecognitionHttpRequest(pg.finance,'first',b,provider,key,async()=>{},createRecognitionHttpTestRuntime());
 assert.equal((await run(head)).result.replayed,true);
 await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
 await assert.rejects(run(head),e=>(e as any).code==='AI_STATE_CHANGED');
 assert.equal((await run(followUp)).result.planDigest,null);
 assert.equal(await count('commerce.ai_cost_reservation'),0);
});

test('an active global account filter never becomes all accounts in standalone or follow-up ledger reads',async()=>{
 const {head}=await priorLedgerPublication(false);
 const account=(await pg.owner.query("SELECT id FROM finance.account WHERE user_id='first' ORDER BY id LIMIT 1")).rows[0].id;
 const update=await within(db=>analyzerTaskContext(db,'first',{generation:head.generation,
  change:{id:randomUUID(),revision:0,filter:{accountIds:[account]},touched:[]}}));
 assert.deepEqual(update.filter.accountIds,[account]);
 const {executeRecognitionHttpRequest,createRecognitionHttpTestRuntime}=await import('../src/analyzer-recognition-engine.ts');
 for(const text of ['Доходы за октябрь 2026 года','А за сентябрь 2026 года?']){
  const b={...head,id:randomUUID(),globalRevision:update.revision,text};
  const r=await executeRecognitionHttpRequest(pg.finance,'first',b,provider,key,async()=>{},createRecognitionHttpTestRuntime());
  assert.equal(r.result.planDigest,null);assert.equal(r.result.understandingCalls,0);
  assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.analyzer_dependency WHERE message_id=$1',[b.id])).rows[0].n,0);
 }
 assert.equal(await count('commerce.ai_cost_reservation'),0);
});

async function chatErasure(chat:string){
 return (await pg.owner.query("SELECT erasure_revision::text AS rev FROM finance.analyzer_chat WHERE user_id='first' AND id=$1",[chat])).rows[0]?.rev;
}
async function replayHistoricalOnly(b:Awaited<ReturnType<typeof body>>){
 return publishRecognition(b,async()=>assert.fail('stale historical display must not execute a financial step or model'));
}
test('signed stale same-ID active exact text replays with its original basis and without storage effects',async()=>{
 const {head,files}=await priorLedgerPublication(true);
 const sealed=await pg.owner.query('SELECT reply,expected FROM finance.analyzer_task_request WHERE id=$1',[head.id]);
 const {reply:original,expected}=sealed.rows[0];assert.equal(expected.erasureRevision,'0');
 const first=await snapshot(head);const initialErasure=await chatErasure(head.chatId);
 await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
 for(let i=0;i<2;i++){
  const historical=await replayHistoricalOnly(head);
  assert.equal(historical.result.replayed,true);assert.equal(historical.result.historical,true);
  assert.equal(historical.result.asOfRevision,original.result.asOfRevision);assert.equal(historical.result.understandingCalls,0);
  assert.equal(historical.answer.revision,original.answer.revision);assert.equal(historical.answer.computedAt,original.answer.computedAt);
  assert.equal(historical.answer.timezone,'Europe/Moscow');assert.ok(historical.answer.text.includes(original.answer.text));
  assert.match(historical.answer.text,/Сохранённый расчёт/);assert.match(historical.answer.text,/расчёт не выполнялся заново/);
  assert.deepEqual(Object.keys(historical.answer).sort(),['text','registryVersion','generation','revision','computedAt','mode','timezone'].sort());
  assert.deepEqual(await snapshot(head),first);
  assert.equal(await chatErasure(head.chatId),initialErasure);
 }
 assert.deepEqual((await pg.owner.query('SELECT reply FROM finance.analyzer_task_request WHERE id=$1',[head.id])).rows[0].reply,original);
 assert.equal(await count('finance.analyzer_message'),1);
 assert.equal(await count('commerce.ai_cost_reservation'),0);
 // A backwards revision in a surviving generation is not a newer data set.
 assert.ok(BigInt(expected.dataRevision)>0n);
 await pg.owner.query("UPDATE finance.workspace SET revision=$1::bigint-1 WHERE user_id='first'",[expected.dataRevision]);
 await assert.rejects(replayHistoricalOnly(head),e=>(e as any).code==='AI_STATE_CHANGED');
 await pg.owner.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id='first' AND id=$1",[files[0]]);
 assert.equal(await chatErasure(head.chatId),undefined);
 await assert.rejects(replayHistoricalOnly(head),e=>(e as any).code==='AI_STATE_CHANGED');
});
test('historical display does not promote partial ledger amounts',async()=>{
 const {head}=await priorLedgerPublication(false);
 await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
 await assert.rejects(replayHistoricalOnly(head),e=>(e as any).code==='AI_STATE_CHANGED');
 const another={...head,id:randomUUID()};await publishRecognition(another);
 await assert.rejects(replayHistoricalOnly(head),e=>(e as any).code==='AI_STATE_CHANGED');
 assert.equal(await count('commerce.ai_cost_reservation'),0);
});
test('a stale but exact superseded ledger result is not returned as the active historical display',async()=>{
 const {head}=await priorLedgerPublication(true);
 const second={...head,id:randomUUID()};await publishRecognition(second);
 await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
 await assert.rejects(replayHistoricalOnly(head),e=>(e as any).code==='AI_STATE_CHANGED');
 assert.equal((await snapshot(head)).head,second.id);
 assert.equal(await count('finance.analyzer_message'),2);
});
test('message erasure advances only the affected surviving chat, rolls back atomically, and cannot be rewound',async()=>{
 const {head}=await priorLedgerPublication(true);
 const other=await body();await publishRecognition(other);
 const oldId=randomUUID();
 // Only the active head is used for replay. Simulate an earlier retained
 // message; deleting it advances the barrier even though the head survives.
 await pg.owner.query("INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,request) VALUES('first',$1,$2,'x','{}','{}')",[oldId,head.chatId]);
 await assert.rejects(within(async db=>{await db.query("DELETE FROM finance.analyzer_message WHERE user_id='first' AND id=$1",[oldId]);throw Error('ROLLBACK_ERASURE');}),/ROLLBACK_ERASURE/);
 assert.equal(await chatErasure(head.chatId),'0');assert.equal(await chatErasure(other.chatId),'0');
 await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
 assert.equal((await replayHistoricalOnly(head)).result.historical,true);
 await within(db=>db.query("DELETE FROM finance.analyzer_message WHERE user_id='first' AND id=$1",[oldId]));
 assert.equal(await chatErasure(head.chatId),'1');assert.equal(await chatErasure(other.chatId),'0');
 const privilege=(await within(db=>db.query(`SELECT has_column_privilege(current_user,'finance.analyzer_chat','erasure_revision','UPDATE') AS counter,
  has_column_privilege(current_user,'finance.analyzer_chat','erasure_revision','INSERT') AS ins,
  has_table_privilege(current_user,'finance.analyzer_message','TRIGGER') AS attach,
  has_function_privilege(current_user,'finance.advance_analyzer_chat_erasure_revision()','EXECUTE') AS call,
  pg_has_role(current_user,'analyzer_erasure_writer','MEMBER') AS assume_role`))).rows[0];
 assert.deepEqual(privilege,{counter:false,ins:false,attach:false,call:false,assume_role:false});
 await assert.rejects(within(db=>db.query('SET LOCAL ROLE analyzer_erasure_writer')),e=>(e as any).code==='42501');
 const capability=(await pg.owner.query(`SELECT rolcanlogin,rolbypassrls,rolsuper,
  has_table_privilege('analyzer_erasure_writer','finance.analyzer_message','SELECT') AS read_message,
  has_column_privilege('analyzer_erasure_writer','finance.analyzer_chat','title','SELECT') AS read_title,
  has_column_privilege('analyzer_erasure_writer','finance.analyzer_chat','pinned','UPDATE') AS write_pin
  FROM pg_roles WHERE rolname='analyzer_erasure_writer'`)).rows[0];
 assert.deepEqual(capability,{rolcanlogin:false,rolbypassrls:false,rolsuper:false,read_message:false,read_title:false,write_pin:false});
 assert.equal((await within(db=>analyzerChat(db,'first',{id:head.chatId,title:'После удаления',pinned:true}))).id,head.chatId);

 await assert.rejects(within(db=>db.query("UPDATE finance.analyzer_chat SET erasure_revision=0 WHERE user_id='first' AND id=$1",[head.chatId])),e=>(e as any).code==='42501');
 await assert.rejects(within(db=>db.query("UPDATE finance.analyzer_chat SET erasure_revision=2 WHERE user_id='first' AND id=$1",[head.chatId])),e=>(e as any).code==='42501');
 assert.equal(await chatErasure(head.chatId),'1');
 await assert.rejects(replayHistoricalOnly(head),e=>(e as any).code==='AI_STATE_CHANGED');
 assert.equal(await count('commerce.ai_cost_reservation'),0);
});
test('current request retires when an earlier message in the same chat is erased before commit',async()=>{
 const {head,followUp}=await priorLedgerPublication(true);
 const oldId=randomUUID();
 await pg.owner.query("INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,request) VALUES('first',$1,$2,'x','{}','{}')",[oldId,head.chatId]);
 await assert.rejects(publishRecognition(followUp,async context=>{
  assert.ok(await context.readRecognitionLedgerHead());
  await localRecognitionPublication(context,[],[],async()=>{
   await within(db=>db.query("DELETE FROM finance.analyzer_message WHERE user_id='first' AND id=$1",[oldId]));
  });
 }),e=>(e as any).code==='AI_STATE_CHANGED');
 assert.equal(await chatErasure(head.chatId),'1');assert.equal((await snapshot(head)).head,head.id);
 assert.equal(await count('finance.analyzer_message'),1);assert.equal(await count('commerce.ai_cost_reservation'),0);
});

test('expired publication claim fenced by erasure cannot block fresh work or be revived',async()=>{
 const {head,followUp}=await priorLedgerPublication(true);
 const oldId=randomUUID();
 await pg.owner.query("INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,request) VALUES('first',$1,$2,'x','{}','{}')",[oldId,head.chatId]);
 await assert.rejects(publishRecognition(followUp,async()=>{throw Error('INTERRUPTED_UNPAID_PROBE');}),/INTERRUPTED_UNPAID_PROBE/);
 assert.equal((await pg.owner.query('SELECT state FROM finance.analyzer_task_request WHERE id=$1',[followUp.id])).rows[0].state,'pending');
 await assert.rejects(publishRecognition({...followUp,id:randomUUID()}),e=>(e as any).code==='AI_REQUEST_IN_PROGRESS');
 await within(db=>db.query("DELETE FROM finance.analyzer_message WHERE user_id='first' AND id=$1",[oldId]));
 await assert.rejects(publishRecognition(followUp),e=>(e as any).code==='AI_STATE_CHANGED');
 const fresh={...followUp,id:randomUUID()}; await publishRecognition(fresh);
 assert.equal((await snapshot(head)).head,fresh.id);
 assert.equal((await pg.owner.query('SELECT state FROM finance.analyzer_task_request WHERE id=$1',[followUp.id])).rows[0].state,'cancelled');
 assert.equal(await count('commerce.ai_cost_reservation'),0);
});

test('same-revision legacy publication is not replayed after any message erasure',async()=>{
 const b=await body();
 await pg.owner.query(`CREATE FUNCTION finance.test_pre_erasure_receipt() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN
   NEW.expected=NEW.expected-'recognitionScopeVersion'-'erasureRevision';RETURN NEW;END$$;
   CREATE TRIGGER test_pre_erasure BEFORE INSERT ON finance.analyzer_task_request
   FOR EACH ROW EXECUTE FUNCTION finance.test_pre_erasure_receipt()`);
 try{await publishRecognition(b);}
 finally{await pg.owner.query('DROP TRIGGER test_pre_erasure ON finance.analyzer_task_request; DROP FUNCTION finance.test_pre_erasure_receipt()');}
 assert.equal((await replayHistoricalOnly(b)).result.replayed,true);
 const oldId=randomUUID();
 await pg.owner.query("INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,request) VALUES('first',$1,$2,'x','{}','{}')",[oldId,b.chatId]);
 await within(db=>db.query("DELETE FROM finance.analyzer_message WHERE user_id='first' AND id=$1",[oldId]));
 assert.equal(await chatErasure(b.chatId),'1');
 await assert.rejects(replayHistoricalOnly(b),e=>(e as any).code==='AI_STATE_CHANGED');
 assert.equal(await count('commerce.ai_cost_reservation'),0);
});
