/** D50 diagnostic only: frozen public prompt, different disposable ledger and
 * its own observations. No original grader/expected report is modified. */
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {test,type TestContext} from 'node:test';
import {runB121BrowserDiagnostic} from './recognition-b121-coordinated-browser.ts';
import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime, type RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import type {RecognitionOperationListAnswer} from '../src/analyzer-recognition-ledger-operation-list.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {readFrozenB121ExpenseConcept} from './recognition-b121-original.ts';
import {seedSyntheticMetricStatementWindow} from './recognition-synthetic-purchase.ts';
import {syntheticCalendarLookupCount,syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const address='127.0.0.1',origin='http://127.0.0.1:43094',task='/finance/analyzer-task',state='/finance/analyzer-state';
const october={from:'2026-10-01',through:'2026-10-31',day:'2026-10-15'} as const;
const original=readFrozenB121ExpenseConcept().text;
const actor=()=>{const id='synthetic-scoped-concept-'+randomUUID();return {id,email:id+'@example.test',password:token()+'!Aa'};};
const privateFields=['calculation','operationList','purchaseList','analysis','query','report','result','widget','proposal'] as const;
type App=Awaited<ReturnType<typeof createServer>>;
type Runtime=Parameters<typeof createServer>[1];
type Fixture=Awaited<ReturnType<typeof postgresFixture>>;
type Person=ReturnType<typeof actor>;
type Wire=Readonly<{status:number;value:unknown;cookie:string}>;
type Pin=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
const choiceNext=(b:Pin,text:string):Pin=>({...b,id:randomUUID(),text});
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};
const noFinance=(x:unknown)=>{
 const r=obj(x),answer=obj(r.answer),result=obj(r.result);
 assert.ok(result.planDigest===undefined||result.planDigest===null);
 for(const key of privateFields)assert.equal(Object.hasOwn(answer,key),false,'unexpected financial field '+key);
 assert.doesNotMatch(JSON.stringify(r),/"(?:182323|180000|2323)"|1[\s\u00a0\u202f]823,23/u);
};
type Reply=NextRecognitionPublicationReply&{answer:NextRecognitionPublicationReply['answer']&RecognitionOperationListAnswer};
function asReply(response:Wire){
 assert.equal(response.status,200,JSON.stringify(response.value));
 return response.value as Reply;
}

async function setup(t:TestContext){
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),owner=actor(),foreign=actor();
 const apps=new Set<App>();
 t.after(async()=>{try{await Promise.all([...apps].map(a=>a.close()));}finally{await pg.close();}});
 for(const person of [owner,foreign])await prepareActor(pg,person);
 let outbound=0;
 const provider=()=>createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('OUTBOUND_PROVIDER_FORBIDDEN');},{
  projectId:'test/d50-coordinated-choice',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25',
 });
 const warm=provider(),calendar=syntheticRecognitionCalendar(warm);
 const snapshot=await withinSyntheticCreditActor(pg,owner.id,async db=>{
  const epoch=importEpoch(await financeView(db,owner.id));
  await acceptAccount(db,owner.id,epoch,{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName:'Синтетический счёт A'});
  await acceptAccount(db,owner.id,epoch,{id:randomUUID(),bankId:'sber',type:'bank_account',systemName:'Синтетический счёт B'});
  const data=await seedSyntheticMetricStatementWindow(db,owner.id,calendar,october,'all',[
   {amountMinor:'-180000',kind:'purchase',role:'expense',civilDay:'2026-10-15'},
   {amountMinor:'-2323',kind:'purchase',role:'expense',civilDay:'2026-10-22'},
  ]);
  const w=await financeView(db,owner.id);
  return {...data,generation:w.generation,revision:w.revision};
 });
 assert.equal(snapshot.files.length,2);
 const config:Config={profile:'finance',pool:pg.finance,environment:'test',baseURL:origin,origin,authSecret:token(),
  wrappingKey:randomBytes(32),assistantProvider:warm,analyzerNextEmails:[owner.email]};
 const stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
 const observe=(seen:readonly RecognitionHttpStageObservation[])=>{const id=seen[0]?.requestId;if(id)stages.set(id,seen);};
 async function start(runtime:Runtime,p=warm,port=0){
  const app=await createServer({...config,assistantProvider:p},runtime);apps.add(app);
  const target=await app.fastify.listen({host:address,port});
  assert.equal(new URL(target).hostname,address);
  return {target,post:(path:string,body:object,cookie='')=>post(target,path,body,cookie),
   close:async()=>{await app.close();apps.delete(app);}};
 }
 async function startDefault(p=warm){return start(createRecognitionHttpTestRuntime(undefined,undefined,observe),p);}
 const controls=async()=>{
  const counts=await pg.owner.query<{attempts:number;reservations:number;units:number}>(`SELECT
   (SELECT count(*)::int FROM commerce.analyzer_request WHERE user_id=$1) AS attempts,
   (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1) AS reservations,
   (SELECT COALESCE(sum(units),0)::int FROM commerce.analyzer_usage WHERE user_id=$1) AS units`,[owner.id]);
  return {...counts.rows[0]!,outbound};
 };
 return {pg,owner,foreign,provider,warm,calendar,snapshot,config,stages,observe,start,startDefault,controls};
}

async function prepareActor(pg:Fixture,person:Person){
 const {id,email,password}=person;
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic coordinated choice',$2,true,now(),now())",[id,email]);
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[id+'-login',id,await hashPassword(password)]);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
 await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
  VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[id]);
 await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
  SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[id]);
 await withinSyntheticCreditActor(pg,id,async db=>{await prepareFinance(db,id);await financeProfile(db,id,{timezone:'Europe/Moscow',followsDevice:false});});
}
async function post(target:string,path:string,body:object,cookie=''):Promise<Wire>{
 const request=await fetch(target+path,{method:'POST',signal:AbortSignal.timeout(10_000),redirect:'error',
  headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
 return {status:request.status,value:await request.json(),cookie:request.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')};
}
type Server=Awaited<ReturnType<Awaited<ReturnType<typeof setup>>['start']>>;
async function signIn(s:Server,p:Person){
 const r=await s.post('/auth/sign-in/email',{email:p.email,password:p.password});
 assert.equal(r.status,200,JSON.stringify(r.value));assert.ok(r.cookie);
 return r.cookie;
}
async function opening(s:Server,cookie:string,generation:string,text:string):Promise<Pin>{
 const chat=await s.post('/finance/analyzer-chat',{id:randomUUID(),create:true},cookie);
 assert.equal(chat.status,200,JSON.stringify(chat.value));const row=obj(chat.value);
 assert.equal(typeof row.id,'string');assert.equal(typeof row.chatEpoch,'string');
 return {id:randomUUID(),chatId:row.id as string,chatEpoch:row.chatEpoch as string,generation,globalRevision:0,text};
}

test('B121 frozen prompt through ordinary Finance remains held; synthetic October does not authorize either role',{timeout:45_000},async t=>{
 const h=await setup(t),base=await h.startDefault(),cookie=await signIn(base,h.owner);
 const b=await opening(base,cookie,h.snapshot.generation,original);
 assert.equal(b.text,original);
 const held=await base.post(task,b,cookie);
 assert.ok([200,409].includes(held.status),JSON.stringify(held.value));noFinance(held.value);
 assert.notEqual(obj(obj(obj(held.value).answer).notice).code,'ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED');
 const short=await base.post(task,choiceNext(b,'Сумму'),cookie);
 assert.ok([200,409].includes(short.status),JSON.stringify(short.value));noFinance(short.value);
 const reload=await base.post(state,{chatId:b.chatId},cookie);assert.equal(reload.status,200);
 for(const row of (obj(reload.value).chats??[]) as unknown[]){
  for(const entry of (obj(row).messages??[]) as unknown[])noFinance({answer:obj(entry).answer});
 }
 const counts=await h.controls();
 assert.equal(counts.reservations,0);assert.equal(counts.units,0);assert.equal(counts.outbound,0);
 console.log('B121_FROZEN_ORDINARY_HELD',held.status,short.status);
});

const choiceCode='ANALYZER_LEDGER_OUTPUT_CHOICE_WITH_DEFINITION_REQUIRED';
const questionText='Нужна общая сумма или список операций? Ответьте «сумму» или «список операций».';
const authored='Покажи расходы за октябрь 2026 и расскажи, что означает ликвидность.';
const choiceRuntime=(observe:Awaited<ReturnType<typeof setup>>['observe'])=>
 createRecognitionHttpTestRuntime(undefined,undefined,observe,{writeCoordinatedLedgerChoice:true});

function question(reply:Wire,scope:Pin,concept:string,replayed=false){
 const r=asReply(reply);assert.equal(r.id,scope.id);
 const definition=findFinancialGlossaryTerm(concept)?.definition;assert.ok(definition);
 assert.equal(r.answer.mode,'clarification');assert.equal(r.answer.notice?.code,choiceCode);
 assert.equal(r.answer.text,definition+'\n\n'+questionText);
 assert.equal(r.result.status,'planless');assert.equal(r.result.replayed,replayed);
 assert.equal(r.result.understandingCalls,0);assert.equal(r.result.historical,false);
 noFinance(r);return r;
}

test('B121 untouched opening is an owned definition and clarification, separate authored October sum/list selections stay native',{timeout:70_000},async t=>{
 const h=await setup(t),warm=await h.start(choiceRuntime(h.observe)),cookie=await signIn(warm,h.owner);
 const b=await opening(warm,cookie,h.snapshot.generation,original);
 assert.equal(b.text,original);
 const cut=syntheticCalendarLookupCount(h.warm),held=question(await warm.post(task,b,cookie),b,'инфляция');
 assert.equal(syntheticCalendarLookupCount(h.warm),cut,'opening must not read certified ledger window');
 assert.ok(!(h.stages.get(b.id)??[]).some(x=>x.stage==='compiled_plan'));
 const probe=async(id:string)=>(await h.pg.owner.query(`SELECT t.expected,t.reply,r.receipt,
   (SELECT count(*)::int FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2) AS tx_deps,
   (SELECT count(*)::int FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2) AS file_deps
   FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
   WHERE t.user_id=$1 AND t.id=$2 AND t.state='completed'`,[h.owner.id,id])).rows[0];
 const signed=await probe(b.id);assert.ok(signed);
 assert.match(String(signed.receipt.conversation.publication.mac),/^[a-f0-9]{64}$/u);
 assert.equal(signed.tx_deps,0);assert.equal(signed.file_deps,0);
 assert.ok(!signed.receipt.calls?.length);
 assert.deepEqual(signed.reply,held);
 const savedQuestion=signed.receipt.result.ownedChoice;
 assert.equal(savedQuestion.version,'cashneuro-recognition-coordinated-ledger-choice-question/1');
 assert.equal(savedQuestion.draft.version,'cashneuro-recognition-coordinated-ledger-choice/1');
 assert.equal(savedQuestion.draft.frame.requestId,b.id);assert.equal(savedQuestion.draft.frame.sourceDigest,recognitionDigest(original));
 assert.deepEqual(savedQuestion.draft.selector,{metric:'expenses',period:{start:'2026-10-01',end:'2026-11-01'}});
 assert.deepEqual(savedQuestion.draft.alternatives,['total','rows']);assert.equal(savedQuestion.draft.publicDefinition.concept,'инфляция');
 for(const d of [savedQuestion.draft.partitionDigest,savedQuestion.draft.claimsDigest,savedQuestion.draft.accountsDigest,
  savedQuestion.draft.publicDefinition.sourceDigest,savedQuestion.draft.publicDefinition.definitionDigest])
  assert.match(String(d),/^[a-f0-9]{64}$/u);
 assert.match(String(savedQuestion.issuedAtUs),/^[1-9]\d{15}$/u);assert.match(String(savedQuestion.expiresAtUs),/^[1-9]\d{15}$/u);
 assert.equal(BigInt(savedQuestion.expiresAtUs)-BigInt(savedQuestion.issuedAtUs),900_000_000n);
 const durable=JSON.stringify(signed);
 assert.ok(h.snapshot.transactionIds.every(id=>!JSON.stringify(held).includes(id)));
 assert.ok(h.snapshot.files.every(id=>!JSON.stringify(held).includes(id)));
 const foreign=await signIn(warm,h.foreign);
 const [anonymous,outsider]=await Promise.all([warm.post(task,b),warm.post(task,b,foreign)]);
 assert.equal(anonymous.status,401);assert.ok([403,404,409].includes(outsider.status));noFinance(outsider.value);

 // Discard the real listener and application before proving a fresh same-ID
 // replay. Preserve only the genuine cookie/scope, not an earlier response.
 await warm.close();
 const p=h.provider(),cold=await h.start(choiceRuntime(h.observe),p);
 assert.notEqual(cold.target,warm.target);
 const reopened=question(await cold.post(task,b,cookie),b,'инфляция',true);
 assert.deepEqual(reopened.answer,held.answer);assert.deepEqual(reopened.result,{...held.result,replayed:true});
 assert.equal(JSON.stringify(await probe(b.id)),durable);

 // The stock transcript is not this separate paired diagnostic contract,
 // even for the same authenticated actor/session and exact ID.
 const stock=await h.startDefault(p);
 const disabled=await stock.post(task,b,cookie);
 assert.ok([200,409].includes(disabled.status));noFinance(disabled.value);
 for(const disabledState of [await stock.post(state,{chatId:b.chatId},cookie),await cold.post(state,{chatId:b.chatId},cookie)]){
  assert.equal(disabledState.status,200);
  assert.doesNotMatch(JSON.stringify(disabledState.value),/Инфляция — рост общего уровня цен|Нужна общая сумма/u);
 }

 const aggregate=await opening(cold,cookie,h.snapshot.generation,authored);
 const rows=await opening(cold,cookie,h.snapshot.generation,authored);
 for(const x of [aggregate,rows])question(await cold.post(task,x,cookie),x,'ликвидность');
 const selectedTotal=choiceNext(aggregate,'Сумму'),selectedRows=choiceNext(rows,'Список операций');
 const bad=await cold.post(task,choiceNext(aggregate,'Сумму и список'),cookie);
 assert.ok([200,409].includes(bad.status));noFinance(bad.value);
 question(await cold.post(task,aggregate,cookie),aggregate,'ликвидность',true);
 const first=await cold.post(task,selectedTotal,cookie),total=asReply(first);
 assert.equal(total.result.status,'ok');assert.equal(total.result.understandingCalls,0);
 assert.match(String(total.result.planDigest),/^[a-f0-9]{64}$/u);
 assert.equal(total.answer.query?.metric,'expenses');
 assert.deepEqual(total.answer.query?.filter,{from:october.from,through:october.through});
 assert.equal(total.answer.analysis?.value,'182323');assert.ok(!total.answer.operationList);
 assert.doesNotMatch(total.answer.text,/Ликвидность —/u);
 const declared=(await h.pg.owner.query<{minor:string;day:string;id:string}>(`SELECT t.id,o.operation_date->>'date' AS day,o.amount_minor::text AS minor
  FROM finance.analyzer_dependency d JOIN finance.transaction t ON (d.user_id,d.transaction_id)=(t.user_id,t.id)
  JOIN finance.source_observation o ON (t.user_id,t.source_observation_id)=(o.user_id,o.id)
  WHERE d.user_id=$1 AND d.message_id=$2 ORDER BY day`,[h.owner.id,selectedTotal.id])).rows;
 assert.deepEqual(declared.map(x=>[x.day,x.minor]),[['2026-10-15','-180000'],['2026-10-22','-2323']]);
 assert.equal(declared.reduce((s,x)=>s-BigInt(x.minor),0n),BigInt(total.answer.analysis!.value as string));
 assert.deepEqual(declared.map(x=>x.id).sort(),[...h.snapshot.transactionIds].sort());
 const list=asReply(await cold.post(task,selectedRows,cookie));assert.equal(list.result.status,'ok');assert.equal(list.result.understandingCalls,0);
 assert.match(String(list.result.planDigest),/^[a-f0-9]{64}$/u);
 assert.deepEqual(list.answer.operationList,{version:'cashneuro-recognition-operation-list/1',metric:'expenses',from:october.from,through:october.through,
  rows:declared.toReversed().map(x=>({day:x.day,contributionMinor:(-BigInt(x.minor)).toString()}))});
 assert.ok(!list.answer.analysis&&!list.answer.query);assert.doesNotMatch(list.answer.text,/Ликвидность —/u);
 for(const [req,shown,parent,choice] of [[selectedTotal,total,aggregate,'total'],[selectedRows,list,rows,'rows']] as const){
  const again=asReply(await cold.post(task,req,cookie));assert.equal(again.result.replayed,true);assert.equal(again.result.understandingCalls,0);
  assert.deepEqual(again.answer,shown.answer);
  const recorded=await probe(req.id),base=await probe(parent.id);assert.ok(recorded&&base);
  assert.equal(recorded.tx_deps,2);assert.equal(recorded.file_deps,2);
  assert.equal(recorded.expected.checkpointHead,parent.id);
  assert.equal(recorded.expected.checkpointMac,base.receipt.conversation.publication.mac);
  const old=base.receipt.result.ownedChoice,r=recorded.receipt.result.ownedChoice;
  assert.equal(r.version,'cashneuro-recognition-coordinated-ledger-choice-resolution/1');
  assert.equal(r.parent.head,parent.id);assert.equal(r.parent.mac,base.receipt.conversation.publication.mac);
  assert.equal(r.selection,choice);assert.equal(r.targetDigest,recognitionDigest(old));
  assert.ok(BigInt(r.resolvedAtUs)>=BigInt(old.issuedAtUs)&&BigInt(r.resolvedAtUs)<BigInt(old.expiresAtUs));
  assert.ok(!recorded.receipt.calls?.length);
 }
 const rejected=await cold.post(task,aggregate,cookie);
 assert.equal(rejected.status,409);noFinance(rejected.value);
 assert.doesNotMatch(JSON.stringify(rejected.value),/Ликвидность —/u);
 const freshShort=await opening(cold,cookie,h.snapshot.generation,'Сумму');
 const another=await cold.post(task,freshShort,cookie);
 assert.ok([200,409].includes(another.status));noFinance(another.value);

 h.calendar.forget(h.snapshot.emptyFile);
 try{
  for(const old of [selectedTotal,selectedRows]){
   const blocked=await cold.post(task,old,cookie);assert.equal(blocked.status,409);noFinance(blocked.value);
  }
 }finally{await withinSyntheticCreditActor(h.pg,h.owner.id,db=>h.calendar.record(db,h.owner.id,h.snapshot.generation,h.snapshot.seeds));}
 const prior=await opening(cold,cookie,h.snapshot.generation,authored);
 question(await cold.post(task,prior,cookie),prior,'ликвидность');
 assert.equal((await cold.post('/finance/analyzer-chat',{id:prior.chatId,delete:true},cookie)).status,200);
 const newEpoch=await cold.post('/finance/analyzer-chat',{id:prior.chatId,create:true},cookie);
 assert.equal(newEpoch.status,200);assert.notEqual(obj(newEpoch.value).chatEpoch,prior.chatEpoch);
 for(const old of [prior,choiceNext(prior,'Сумму')]){
  const stale=await cold.post(task,old,cookie);assert.ok([404,409].includes(stale.status));noFinance(stale.value);
 }
 assert.equal((await cold.post('/auth/sign-out',{},cookie)).status,200);
 assert.equal((await cold.post(task,b,cookie)).status,401);
 const counts=await h.controls();
 assert.equal(counts.reservations,0);assert.equal(counts.units,0);assert.equal(counts.outbound,0);
 console.log('B121_TCP_SIGNED_QUESTION_ONLY; AUTHORED_NATIVE_TOTAL_182323_AND_TWO_ROWS; NO_MODEL_OR_UNITS');
});

test('B121 diagnostic Chromium: unchanged prompt from DOM, authorized cold hard reload, outsider and revoked session dark',
 {timeout:80_000,skip:process.env.CASHNEURO_TEST_B121_CHROMIUM!=='1'},async t=>{
 const h=await setup(t),warm=await h.start(choiceRuntime(h.observe));
 await runB121BrowserDiagnostic({
  origin,warm,owner:h.owner,foreign:h.foreign,generation:h.snapshot.generation,text:original,
  restart:async()=>{const port=Number(new URL(warm.target).port);await warm.close();return h.start(choiceRuntime(h.observe),h.provider(),port);},
  verify:(status,value,scope,replayed)=>question({status,value,cookie:''},scope,'инфляция',replayed),
 });
 const counts=await h.controls();assert.equal(counts.reservations,0);assert.equal(counts.units,0);assert.equal(counts.outbound,0);
});
