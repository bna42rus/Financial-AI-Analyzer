/** Actual SQL erasure boundaries on disposable synthetic source journals only.
 * No analyzer commit route is used. Legacy actions predate the tested preview. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {prepareFinance,financeView,previewFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';
import {publicDiagnosticNativePreview,publicDiagnosticPost,type PublicDiagnosticHttpPath} from './recognition-public-10a-loopback.ts';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {createServer} from '../src/server.ts';
import {recognitionStructuredPreviewSchemaReady} from '../src/analyzer-recognition-structured-preview-schema.ts';
import type {AssistantProposal} from '../../../packages/analyzer/src/assistant-changes.ts';
const port=39764,origin='http://127.0.0.1:'+port,question='Переименуй категорию «Транспорт» в «Учебные поездки».';
const sql23514=(e:unknown)=>typeof e==='object'&&e!==null&&'code' in e&&e.code==='23514';
test('current structured journal retires on exact owner task/message/chat/generation and administrative erase; legacy and unrelated owners survive', {timeout:140_000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'semantic_budget'),{pg,config,owner,other,generation}=h;
 const otherGeneration=await withinSyntheticCreditActor(pg,other.id,async db=>{await prepareFinance(db,other.id);await financeProfile(db,other.id,{timezone:'Europe/Moscow',followsDevice:false});return (await financeView(db,other.id)).generation;});
 for(const a of [owner,other])await withinSyntheticCreditActor(pg,a.id,async db=>{
  assert.equal(await recognitionStructuredPreviewSchemaReady(db),true);
  const w=await financeView(db,a.id),c=w.categories.find(x=>x.name==='Транспорт'&&!x.parentId);assert.ok(c);
  await previewFinance(db,a.id,{actionId:randomUUID(),generation:w.generation,revision:w.revision,intent:{kind:'category',id:c.id,patch:{name:'Прежний обычный предпросмотр'}}});
 });
 const legacy=async()=>(await pg.owner.query('SELECT to_jsonb(a)::text AS row FROM finance.action a WHERE recognition_preview_request_id IS NULL ORDER BY user_id,id')).rows;
 const old=await legacy();assert.ok(old.length>=2&&old.some(x=>JSON.parse(x.row).status==='committed')&&old.some(x=>JSON.parse(x.row).status==='previewed'));
 const schemaTx=await pg.owner.connect();try{await schemaTx.query('BEGIN');await schemaTx.query('ALTER TABLE finance.analyzer_message DISABLE TRIGGER retire_recognition_preview_before_message_delete');assert.equal(await recognitionStructuredPreviewSchemaReady(schemaTx),false);await schemaTx.query('ROLLBACK');assert.equal(await recognitionStructuredPreviewSchemaReady(schemaTx),true);}finally{schemaTx.release();}
 const markers=async()=>(await pg.owner.query('SELECT user_id,id,recognition_preview_request_id FROM finance.action WHERE recognition_preview_request_id IS NOT NULL ORDER BY user_id,id')).rows;
 const fields=async(owner:string)=>(await pg.owner.query('SELECT id,name FROM finance.category WHERE user_id=$1 ORDER BY id',[owner])).rows;
 const ownCategory=await fields(owner.id),foreignCategory=await fields(other.id);
 const rt=await issueRecognitionApplicationRuntime(config,h.open()),app=await createServer(config,undefined,rt);
 try{
  assert.equal(await app.fastify.listen({host:'127.0.0.1',port}),origin);
  const post=(path:PublicDiagnosticHttpPath,value:Record<string,unknown>,cookie?:string)=>publicDiagnosticPost(port,path,value,origin,cookie);
  async function session(a:typeof owner,generation:string){
   const login=await post('/auth/sign-in/email',{email:a.email,password:a.password});assert.equal(login.statusCode,200);const cookie=login.cookies.join('; ');
   const global=await post('/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}},cookie);
   assert.equal(global.statusCode,200);return {actor:a.id,cookie,generation,globalRevision:(global.json() as {revision:number}).revision};
  }
  const self=await session(owner,generation),foreign=await session(other,otherGeneration);
  async function issue(s:typeof self){
   const chatId=randomUUID(),c=await post('/finance/analyzer-chat',{id:chatId,create:true},s.cookie);assert.equal(c.statusCode,200);
   const id=randomUUID(),body={id,chatId,chatEpoch:String((c.json() as {chatEpoch:string}).chatEpoch),generation:s.generation,globalRevision:s.globalRevision,text:question};
   const r=await post('/finance/analyzer-task',body,s.cookie);assert.equal(r.statusCode,200,JSON.stringify(r.json()));const q=r.json() as {answer:{proposal:AssistantProposal;recognitionStructuredPreview:{mode:string}};result:{understandingCalls:number}};
   assert.equal(q.answer.recognitionStructuredPreview.mode,'preview_only');assert.equal(q.result.understandingCalls,0);
   const actionId=randomUUID(),tool={name:'finance_action',answerId:id,intent:q.answer.proposal.intent};
   const p=await publicDiagnosticNativePreview(port,{actionId,tool},origin,s.cookie);assert.equal(p.statusCode,200,JSON.stringify(p.json()));
   const a=p.json() as {actionId:string;recognitionPreviewOnly:boolean};assert.equal(a.actionId,actionId);assert.equal(a.recognitionPreviewOnly,true);
   return {id,chatId,actionId,tool,actor:s.actor,cookie:s.cookie};
  }
  const own=[await issue(self),await issue(self),await issue(self),await issue(self)],otherRows=[await issue(foreign),await issue(foreign)];
  const expected=new Map([...own,...otherRows].map(x=>[x.actionId,x]));
  async function expectLive(){
   const live=await markers();assert.equal(live.length,expected.size);
   for(const x of live){const e=expected.get(x.id);assert.ok(e);assert.equal(x.user_id,e.actor);assert.equal(x.recognition_preview_request_id,e.id);}
   assert.deepEqual(await legacy(),old);assert.deepEqual(await fields(owner.id),ownCategory);assert.deepEqual(await fields(other.id),foreignCategory);
  }
  const deny=async(x:typeof own[number],cookie=x.cookie)=>{const r=await publicDiagnosticNativePreview(port,{actionId:x.actionId,tool:x.tool},origin,cookie);assert.equal(r.statusCode,409);};
  await expectLive();await deny(otherRows[0]!,self.cookie);
  // No cross-owner deletion under the authenticated RLS actor. The same
  // synthetic foreign request remains present and can genuinely reopen.
  await withinSyntheticCreditActor(pg,owner.id,async db=>{
   assert.equal((await db.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[other.id,otherRows[0]!.id])).rowCount,0);
   assert.equal((await db.query('DELETE FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[other.id,otherRows[0]!.id])).rowCount,0);
   assert.equal((await db.query('DELETE FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2',[other.id,otherRows[0]!.chatId])).rowCount,0);
   assert.equal((await db.query("SELECT has_table_privilege(current_user,'finance.analyzer_message','TRUNCATE') AS ok")).rows[0].ok,false);
  });
  await assert.rejects(withinSyntheticCreditActor(pg,owner.id,db=>db.query('UPDATE finance.action SET recognition_preview_request_id=NULL WHERE user_id=$1 AND id=$2',[owner.id,own[0]!.actionId])),sql23514);
  await assert.rejects(withinSyntheticCreditActor(pg,owner.id,db=>db.query('UPDATE finance.analyzer_message SET action_id=$3 WHERE user_id=$1 AND id=$2',[owner.id,own[1]!.id,own[0]!.actionId])),sql23514);
  // Rollback erasure preserves source and journal atomically, not just a key.
  await assert.rejects(withinSyntheticCreditActor(pg,owner.id,async db=>{
   await db.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[owner.id,own[0]!.id]);
   assert.equal((await db.query('SELECT 1 FROM finance.action WHERE user_id=$1 AND id=$2',[owner.id,own[0]!.actionId])).rowCount,0);throw Error('SYNTHETIC_ROLLBACK');
  }),/SYNTHETIC_ROLLBACK/);await expectLive();
  for(const [x,table] of [[own[0]!,'analyzer_message'],[own[1]!,'analyzer_task_request']] as const){
   await withinSyntheticCreditActor(pg,owner.id,async db=>{assert.equal((await db.query('DELETE FROM finance.'+table+' WHERE user_id=$1 AND id=$2',[owner.id,x.id])).rowCount,1);});
   expected.delete(x.actionId);await expectLive();await deny(x);
  }
  const chat=await post('/finance/analyzer-chat',{id:own[2]!.chatId,delete:true},self.cookie);assert.equal(chat.statusCode,200);expected.delete(own[2]!.actionId);await expectLive();await deny(own[2]!);
  // Existing workspace generation retirement removes every exact task from
  // this synthetic owner without touching real ledger values or foreign rows.
  await withinSyntheticCreditActor(pg,owner.id,async db=>{assert.equal((await db.query('UPDATE finance.workspace SET generation=$2 WHERE user_id=$1',[owner.id,randomUUID()])).rowCount,1);});
  expected.delete(own[3]!.actionId);await expectLive();await deny(own[3]!);
  const r=await publicDiagnosticNativePreview(port,{actionId:otherRows[0]!.actionId,tool:otherRows[0]!.tool},origin,foreign.cookie);assert.equal(r.statusCode,200);
  // Existing administrative message-only TRUNCATE CASCADE must not reach
  // all finance.action rows, even committed legacy history. Rollback first.
  const db=await pg.owner.connect();try{
   await db.query('BEGIN');await db.query('TRUNCATE finance.analyzer_message CASCADE');
   assert.equal((await db.query('SELECT count(*)::int AS n FROM finance.action WHERE recognition_preview_request_id IS NOT NULL')).rows[0].n,0);
   assert.deepEqual((await db.query('SELECT to_jsonb(a)::text AS row FROM finance.action a WHERE recognition_preview_request_id IS NULL ORDER BY user_id,id')).rows,old);await db.query('ROLLBACK');
  }finally{db.release();}await expectLive();
  await pg.owner.query('TRUNCATE finance.analyzer_message CASCADE');expected.clear();await expectLive();
  await deny(otherRows[0]!);await deny(otherRows[1]!);
  assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE user_id=ANY($1::text[])',[[owner.id,other.id]])).rows[0].n,0);
  console.log('STRUCTURED_PREVIEW_RETIREMENT_ROLLBACK_SELECTIVE_CHAT_GENERATION_TRUNCATE');
 }finally{await app.close();retireRecognitionDeterministicRuntime(rt);}
});
