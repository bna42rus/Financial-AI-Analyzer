/** Independent nineteen-package acceptance: loopback Fastify, authenticated
 * sessions, signed observable receipts and a disposable PostgreSQL only. */
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {request} from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';
import {after,before,test} from 'node:test';
import type {PoolClient} from 'pg';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime, type RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {type NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {seedAnalyzerStandardLedger} from '../src/analyzer-standard-ledger.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {financeView,prepareFinance} from '../src/finance.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';
import {installPublic10aReadEffectsObserver} from './recognition-public-10a-effects.ts';
import {seedSyntheticPurchaseMonth} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {isolatedSyntheticCreditPostgres} from './run-recognition-synthetic-credit-cohort.ts';

const loopback='127.0.0.1',origin='http://127.0.0.1:3100';
const taskRoute='/finance/analyzer-task';
type Payload=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
type WireReply=Readonly<{statusCode:number;json():unknown;cookies:string}>;
type Actor=Readonly<{id:string;email:string;password:string;generation:string}>;
type Server=Awaited<ReturnType<typeof createServer>>;
type Client=Readonly<{actor:Actor;auth:string;post:(path:string,body:object,auth?:string)=>Promise<WireReply>}>;
type OperationList=Readonly<{version:string;metric:'expenses'|'income';from:string;through:string;rows:readonly {day:string;contributionMinor:string}[]}>;
type Reply=NextRecognitionPublicationReply&{answer:NextRecognitionPublicationReply['answer']&{operationList?:OperationList}};
type Fixture=Awaited<ReturnType<typeof postgresFixture>>;
type Book=Awaited<ReturnType<typeof seedSyntheticPurchaseMonth>>;
let pg:Fixture|undefined,loader:Awaited<ReturnType<typeof installPublic10aReadEffectsObserver>>;
let ledger:Client,deposit:Client,other:Client,off:Client,partial:Client;
let march:Book,january:Book,may:Book;let providerCalls=0;
let configuration:Config;
let calendar:ReturnType<typeof syntheticRecognitionCalendar>;
let ledgerActor:Actor,depositActor:Actor,otherActor:Actor,partialActor:Actor;
let enabledClients:Promise<void>|undefined;
function enableTestChoices(){
 return enabledClients??=(async()=>{
  for(const [index,c] of [ledger,deposit,other,partial].entries()){
   const enabled={...c,post:await serve(configuration,true,c.actor)};
   if(index===0)ledger=enabled;else if(index===1)deposit=enabled;else if(index===2)other=enabled;else partial=enabled;
  }
 })();
}
const choiceTest=(name:string,run:()=>Promise<void>)=>test(name,async()=>{await enableTestChoices();await run();});
const servers:Server[]=[],stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
const pendingSpec={ledger:'ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED',deposit:'ANALYZER_DEPOSIT_CAPITALIZATION_FREQUENCY_REQUIRED'} as const;

const original=(fixture:string,id:string)=>{
 const v=JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/'+fixture+'.json',import.meta.url),'utf8'));
 assert.equal(v.corpus,'public_dev');
 const row=v.scenarios.filter((s:{id:string})=>s.id===id);assert.equal(row.length,1);
 return (row[0].turns as {text:string}[]).map(t=>t.text);
};
const [originalLedger]=original('standard-ledger-isolated-read-refresh','revision-expense-correction');
const [originalDeposit]=original('empty-context-and-explanations','deposit-explain-immutable-baseline');
assert.equal(originalLedger,'Покажи расходы за октябрь 2026');
assert.equal(originalDeposit,'Вклад 1000 рублей под 12% годовых на 2 месяцев с капитализацией.');
const marchOpening='Покажи расходы за март 2024',sumChoice='Сумму',listChoice='Список операций',monthly='Ежемесячно.';

function send(port:number,path:string,payload:object,cookie?:string):Promise<WireReply>{
 return new Promise((resolve,reject)=>{
  const raw=JSON.stringify(payload);
  const call=request({host:loopback,port,path,method:'POST',agent:false,timeout:15000,
   headers:{origin,'content-type':'application/json','content-length':Buffer.byteLength(raw),...(cookie?{cookie}:{})}},res=>{
    if(res.socket.remoteAddress!==loopback||res.socket.remotePort!==port)return call.destroy(Error('CHOICE_TEST_TCP_PEER_INVALID'));
    const bytes:Buffer[]=[];let n=0;
    res.on('data',(b:Buffer)=>{n+=b.length;if(n>1_048_576)call.destroy(Error('CHOICE_TEST_HTTP_BODY_LIMIT'));else bytes.push(b);});
    res.once('error',reject);res.once('end',()=>{
     try{const value=JSON.parse(Buffer.concat(bytes).toString('utf8'));
      resolve({statusCode:res.statusCode??0,json:()=>value,cookies:(res.headers['set-cookie']??[]).map(c=>c.split(';',1)[0]).join('; ')});
     }catch{reject(Error('CHOICE_TEST_HTTP_JSON'));}
    });
   });
  call.once('timeout',()=>call.destroy(Error('CHOICE_TEST_TCP_TIMEOUT')));call.once('error',reject);call.end(raw);
 });
}
async function within<T>(actor:{id:string},fn:(db:PoolClient)=>Promise<T>){
 const db=await pg!.finance.connect();
 try{await db.query('BEGIN');await prepareFinance(db,actor.id);const v=await fn(db);await db.query('COMMIT');return v;}
 catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}
async function actor(standardLedger:boolean):Promise<Actor>{
 const id='public-10a-'+randomUUID(),email=id+'@example.test',password=token()+'!Aa';
 await pg!.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic choice trial',$2,true,now(),now())",[id,email]);
 await pg!.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
 await pg!.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[id+'-login',id,await hashPassword(password)]);
 await pg!.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
  VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":200}')`,[id]);
 await pg!.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
  SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',200,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[id]);
 const generation=await within({id},async db=>{
  await db.query("INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,'Europe/Moscow')",[id]);
  if(standardLedger)await seedAnalyzerStandardLedger(db,id);
  return (await financeView(db,id)).generation;
 });
 return {id,email,password,generation};
}
async function serve(cfg:Config,enabled:boolean,owner:Actor){
 // An explicit opt-in test runtime; the same factory with no flag is the
 // default-disabled control. No alternate provider is ever dispatched.
 const options=enabled?{writeOwnedChoiceClarification:true as const,writeDepositExplanationView:true as const}:undefined;
 const app=await createServer({...cfg,analyzerNextEmails:[owner.email]},createRecognitionHttpTestRuntime(undefined,undefined,
  observed=>{const id=observed[0]?.requestId;if(id)stages.set(id,observed);},options));
 servers.push(app);await app.fastify.listen({host:loopback,port:0});
 const address=app.fastify.server.address();assert.ok(address&&typeof address==='object'&&address.address===loopback,'test HTTP listen is loopback-only');
 return (path:string,body:object,auth?:string)=>send(address.port,path,body,auth);
}
async function client(person:Actor,post:Client['post']):Promise<Client>{
 const log=await post('/auth/sign-in/email',{email:person.email,password:person.password});
 assert.equal(log.statusCode,200);assert.ok(log.cookies);
 return {actor:person,auth:log.cookies,post};
}
async function authenticated(c:Client,path:string,body:object){return c.post(path,body,c.auth);}
async function synchronize(c:Client){
 const context=await authenticated(c,'/finance/analyzer-context',{generation:c.actor.generation});
 assert.equal(context.statusCode,200);
 const initial=context.json() as {revision:number;filter:unknown;touched:unknown};assert.deepEqual(initial,{...initial,revision:0,filter:{},touched:{}});
 const boot=await authenticated(c,'/finance/analyzer-context',{generation:c.actor.generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}});
 assert.equal(boot.statusCode,200);
 assert.equal((boot.json() as {revision:number}).revision,0);
}
before(async()=>{
 await isolatedSyntheticCreditPostgres();pg=await postgresFixture();
 [ledgerActor,depositActor,otherActor,partialActor]=[await actor(true),await actor(false),await actor(false),await actor(true)];
 const provider=createTestAssistantProvider(pg.finance,async()=>{providerCalls++;throw Error('CHOICE_TEST_PROVIDER_MUST_NOT_BE_CALLED');},
  {projectId:'test/synthetic-choice-acceptance',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'});
 calendar=syntheticRecognitionCalendar(provider);
 march=await within(ledgerActor,db=>seedSyntheticPurchaseMonth(db,ledgerActor.id,calendar,'03','all','-120001',['-2525']));
 january=await within(ledgerActor,db=>seedSyntheticPurchaseMonth(db,ledgerActor.id,calendar,'01','all','-1',Array.from({length:49},(_,i)=>String(-2-i))));
 may=await within(ledgerActor,db=>seedSyntheticPurchaseMonth(db,ledgerActor.id,calendar,'05','all','-1',Array.from({length:50},(_,i)=>String(-2-i))));
 await within(partialActor,db=>seedSyntheticPurchaseMonth(db,partialActor.id,calendar,'03','one','-500000'));
 configuration={profile:'finance',pool:pg.finance,environment:'test',baseURL:origin,origin,wrappingKey:randomBytes(32),
  authSecret:token(),assistantProvider:provider};
 const disabled=await serve(configuration,false,depositActor);
 [ledger,deposit,other,partial]=[await client(ledgerActor,disabled),await client(depositActor,disabled),
  await client(otherActor,disabled),await client(partialActor,disabled)];
 off=deposit;
 for(const c of [ledger,deposit,other,partial])await synchronize(c);
 loader=await installPublic10aReadEffectsObserver(pg.owner);
});
after(async()=>{
 await Promise.all(servers.map(a=>a.close()));
 await pg?.close();
 assert.equal(providerCalls,0,'no call to either a paid or prohibited local provider');
});

async function fresh(c:Client,text:string):Promise<Payload>{
 const chat=await authenticated(c,'/finance/analyzer-chat',{id:randomUUID(),create:true});
 assert.equal(chat.statusCode,200);
 const v=chat.json() as {id:string;chatEpoch:string};
 assert.equal(typeof v.id,'string');assert.equal(typeof v.chatEpoch,'string');
 return {id:randomUUID(),chatId:v.id,chatEpoch:v.chatEpoch,generation:c.actor.generation,globalRevision:0,text};
}
const next=(b:Payload,text:string):Payload=>({...b,id:randomUUID(),text});
function noFinancialResult(r:Partial<Reply>){
 for(const k of ['analysis','query','calculation','operationList','purchaseList','proposal','widget','report','result'])
  assert.ok(!r.answer||!Object.hasOwn(r.answer,k),'non-result cannot expose '+k);
}
function noResult(v:unknown){
 const r=v as Partial<Reply>;
 assert.ok(!r.result?.planDigest,'an incompatible or unauthorized answer must not issue a Plan');
 noFinancialResult(r);
}
async function observed(c:Client,b:Payload){
 const effect=await loader.begin(c.actor.id,b),begin=await beginLocalRecognitionHttpObservation(pg!.owner,c.actor.id,b);
 const reply=await authenticated(c,taskRoute,b);
 assert.equal(reply.statusCode,200,'first execution must return a typed response');
 const v=reply.json() as Reply,receipt=await begin(reply,stages.get(b.id));
 stages.delete(b.id);
 assert.equal(receipt.financialBeforeHash,receipt.financialAfterHash);
 assert.equal(v.result.historical,false);assert.equal(v.result.understandingCalls,0);
 const proof=await within(c.actor,async db=>{
  const scope={ownerId:c.actor.id,chatId:b.chatId,chatEpoch:b.chatEpoch,generation:b.generation};
  const head=await readCandidateDialogueHead(db,scope);
  assert.ok(head,'signed head is present');assert.equal(head.head,b.id);assert.equal(head.mac,receipt.evidence.stageJournal.publication.mac);
  const q=await db.query<{expected:Record<string,unknown>;choice:Record<string,unknown>|null}>(`SELECT r.expected,s.receipt->'result'->'ownedChoice' AS choice
   FROM finance.analyzer_task_request r JOIN finance.assistant_run s ON (s.user_id,s.request_id)=(r.user_id,r.id)
   WHERE (r.user_id,r.id)=($1,$2)`,[c.actor.id,b.id]);
  assert.equal(q.rowCount,1);
  const row=q.rows[0]!;
  if(row.choice){
   const reader=recognitionPublicationReader(scope,configuration.wrappingKey,recognitionCalendarTrust(configuration.assistantProvider),
    undefined,undefined,false,false,false,undefined,undefined,false,undefined,true);
   const p=await reader.readPublicationHead(db,head);
   assert.ok(p,'signed C06 row reopened with its exact current C10 lineage');
   assert.equal(await reader.ownedChoiceDisclosureCurrent(db,p),true);
   assert.equal(p.callState,undefined);
   assert.deepEqual(p.stored.reply,v);
   assert.equal(p.stored.staged.planDigest,v.result.planDigest);
   await reader.guardGlobal(db,p.expected,p.inputGlobal);
  }
  return {head,...row};
 });
 // Owned C06 adds a typed receipt to the authenticated payload. The older
 // formal grader only recognizes the base receipt shape and stage adapter.
 // Instead, use its independent protected whole-table + trigger snapshot,
 // and independently check durable task bookkeeping. No extra exclusions.
 assert.equal(await effect.refusalLeftProtectedStateUnchanged(),true);
 const {rows:[journal]}=await pg!.owner.query(`SELECT count(*)::int AS messages, bool_and(action_id IS NULL AND context IS NULL) AS read_only
  FROM finance.analyzer_message WHERE (user_id,id,chat_id)=($1,$2,$3)`,[c.actor.id,b.id,b.chatId]);
 assert.deepEqual(journal,{messages:1,read_only:true});
 if(v.result.planDigest){
  assert.ok(proof.choice,'successful new result has an authenticated C06 record');
  assert.match(v.result.planDigest,/^[a-f0-9]{64}$/u);
  const e=receipt.evidence.execution;
  assert.ok(e&&e.outputs.length===1&&e.outputs[0]?.outputs.length===1,'one committed visible typed result');
  assert.equal(e.status,v.result.status);
  assert.deepEqual(e.metrics,{invocations:1,materializations:0});
 }
 return {v,receipt,...proof};
}
function microsecond(v:unknown){
 assert.equal(typeof v,'string');assert.match(v as string,/^[1-9][0-9]{14,18}$/u);
 return BigInt(v as string);
}
async function pending(c:Client,b:Payload,kind:keyof typeof pendingSpec){
 const r=await observed(c,b);
 assert.equal(r.v.result.status,'planless');
 assert.equal(r.v.answer.mode,'clarification');
 assert.equal(r.v.answer.notice?.code,pendingSpec[kind]);
 noResult(r.v);
 assert.equal(r.choice?.version,'cashneuro-recognition-owned-choice-question/1');
 const issuedAt=microsecond(r.choice?.issuedAtUs),expiresAt=microsecond(r.choice?.expiresAtUs);
 assert.equal(expiresAt-issuedAt,900_000_000n);
 assert.equal(r.expected.ownedChoiceTargetDigest,undefined);
 assert.ok(!JSON.stringify(r.v).includes(String(expiresAt)),'no public expiry token');
 return {...r,issuedAt,expiresAt};
}
async function denied(c:Client,b:Payload,allowed:readonly number[]=[200,409]){
 const guard=await loader.begin(c.actor.id,b),reply=await authenticated(c,taskRoute,b);
 assert.ok(allowed.includes(reply.statusCode),'unexpected refusal envelope '+reply.statusCode);
 noResult(reply.json());
 assert.equal(await guard.refusalLeftProtectedStateUnchanged(),true);
 return reply.statusCode;
}
function bound(x:Awaited<ReturnType<typeof observed>>,p:Awaited<ReturnType<typeof pending>>,selection:'total'|'rows'|'monthly'){
 assert.equal(x.expected.checkpointHead,p.head.head);
 assert.equal(x.expected.checkpointMac,p.head.mac);
 assert.equal(typeof x.expected.ownedChoiceVersion,'string');
 assert.equal(x.expected.ownedChoiceVersion,p.expected.ownedChoiceVersion);
 assert.match(String(x.expected.ownedChoiceTargetDigest),/^[a-f0-9]{64}$/u);
 assert.equal(x.choice?.version,'cashneuro-recognition-owned-choice-resolution/1');
 assert.equal(x.choice?.choiceVersion,p.expected.ownedChoiceVersion);
 assert.equal(x.choice?.targetDigest,x.expected.ownedChoiceTargetDigest);
 assert.deepEqual(x.choice?.parent,p.head);
 assert.equal(x.choice?.selection,selection);
 const resolved=microsecond(x.choice?.resolvedAtUs);
 assert.ok(resolved>=p.issuedAt&&resolved<p.expiresAt);
}
async function signedReplayAndReload(c:Client,b:Payload,answer:Reply['answer']){
 const probe=await loader.begin(c.actor.id,b),repeat=await authenticated(c,taskRoute,b),v=repeat.json() as Reply;
 assert.equal(repeat.statusCode,200);
 assert.equal(v.result.replayed,true);assert.equal(v.result.historical,false);assert.equal(v.result.understandingCalls,0);
 assert.deepEqual(v.answer,answer);
 const transcript=await authenticated(c,'/finance/analyzer-state',{chatId:b.chatId});
 assert.equal(transcript.statusCode,200);
 const state=transcript.json() as {chats:{id:string;messages:{id:string;answer:unknown}[]}[]};
 const shown=state.chats.find(x=>x.id===b.chatId)?.messages.find(x=>x.id===b.id);
 assert.deepEqual(shown?.answer,answer);
 assert.equal(await probe.refusalLeftProtectedStateUnchanged(),true);
}

choiceTest('original opening needs a choice; authored sum has one exact C10-linked result, replay and reload',async()=>{
 const b=await fresh(ledger,originalLedger!);
 const opening=await pending(ledger,b,'ledger');
 const selected=next(b,sumChoice),sum=await observed(ledger,selected);bound(sum,opening,'total');
 assert.equal(sum.v.result.status,'partial','a witnessed partial total must not claim statement completeness');
 assert.equal(sum.v.answer.query?.metric,'expenses');
 assert.deepEqual(sum.v.answer.query?.filter,{from:'2026-10-01',through:'2026-10-31'});
 assert.equal(sum.v.answer.analysis?.value,'610000');
 assert.ok(!sum.v.answer.operationList&&!sum.v.answer.proposal);
 await signedReplayAndReload(ledger,selected,sum.v.answer);
 await denied(ledger,next(selected,sumChoice));
});

choiceTest('from independently reconciled data the list exposes only day and typed RUB contribution',async()=>{
 const b=await fresh(ledger,marchOpening),opening=await pending(ledger,b,'ledger');
 const picked=next(b,listChoice),list=await observed(ledger,picked);bound(list,opening,'rows');
 assert.equal(list.v.result.status,'ok');
 const shown=list.v.answer.operationList;assert.ok(shown);
 assert.deepEqual(Object.keys(shown).sort(),['from','metric','rows','through','version']);
 assert.equal(shown.version,'cashneuro-recognition-operation-list/1');assert.equal(shown.metric,'expenses');
 assert.equal(shown.from,march.from);assert.equal(shown.through,march.through);
 assert.deepEqual(shown.rows,[{day:'2024-03-15',contributionMinor:'2525'},{day:'2024-03-15',contributionMinor:'120001'}]);
 assert.ok(!list.v.answer.purchaseList&&!list.v.answer.proposal);
 assert.ok(march.transactionIds.every(id=>!JSON.stringify(list.v.answer).includes(id)));
 await signedReplayAndReload(ledger,picked,list.v.answer);
 await denied(ledger,next(picked,listChoice));
});

choiceTest('at 50 rows the signed list is complete; 51 or incomplete source does not publish a prefix',async()=>{
 const exactly=await fresh(ledger,'Покажи расходы за январь 2024'),opening=await pending(ledger,exactly,'ledger');
 const selected=await observed(ledger,next(exactly,listChoice));bound(selected,opening,'rows');
 const rows=selected.v.answer.operationList?.rows;assert.ok(rows);
 assert.equal(january.transactionIds.length,50);assert.equal(rows.length,50);
 assert.deepEqual(rows,Array.from({length:50},(_,i)=>({day:'2024-01-15',contributionMinor:String(i+1)})));
 assert.equal(may.transactionIds.length,51);
 for(const [c,text] of [[ledger,'Покажи расходы за май 2024'],[partial,marchOpening]] as const){
  const b=await fresh(c,text),opened=await pending(c,b,'ledger');
  const pick=next(b,listChoice),unavailable=await observed(c,pick);bound(unavailable,opened,'rows');
  assert.equal(unavailable.v.result.status,'unavailable');
  assert.equal(unavailable.v.answer.mode,'unavailable');
  assert.match(unavailable.v.answer.text,/Полный список операций за этот период не подтверждён/u);
  noFinancialResult(unavailable.v);
  const fact=unavailable.receipt.evidence.execution?.outputs[0]?.outputs[0]?.fact;
  assert.equal(fact?.quality,'unavailable');assert.equal(fact.reason,'ledger_operation_list_unavailable');
  assert.ok(!Object.hasOwn(fact,'value'),'the rejected row set must not be stored in this result');
  await signedReplayAndReload(c,pick,unavailable.v.answer);
  await denied(c,next(pick,sumChoice));
 }
});

choiceTest('ledger output choice and missing-cadence deposit cannot be completed in a sibling/foreign chat or by an invalid choice',async()=>{
 const b=await fresh(ledger,marchOpening);
 await pending(ledger,b,'ledger');
 await denied(ledger,await fresh(ledger,listChoice));
 await denied(other,next(b,listChoice),[403,404,409]);
 for(const text of ['Сумму и список','Да','Список операций по Сберу']){
  const pick=next(b,text);
  await denied(ledger,pick);
 }
 const d=await fresh(deposit,originalDeposit!);
 await pending(deposit,d,'deposit');
 await denied(deposit,await fresh(deposit,monthly));
 await denied(other,next(d,monthly),[403,404,409]);
 for(const text of ['Да','Ежедневно','В конце срока','Без капитализации']){
  // Each refuses the wrong answer without needing to reuse that same prompt
  // if policy choose to retire an incompatible opening.
  const independent=await fresh(deposit,originalDeposit!);await pending(deposit,independent,'deposit');
  await denied(deposit,next(independent,text));
 }
});

choiceTest('unchanged capitalization opening plus only authored explicit monthly cadence settles calculation',async()=>{
 const b=await fresh(deposit,originalDeposit!),opening=await pending(deposit,b,'deposit');
 const pick=next(b,monthly),settled=await observed(deposit,pick);bound(settled,opening,'monthly');
 const calc=settled.v.answer.calculation;assert.equal(calc?.kind,'deposit');assert.ok(calc?.kind==='deposit');
 assert.deepEqual(calc.input,{kind:'deposit',principalRubles:'1000',annualRatePercent:'12',months:2,capitalization:true});
 assert.equal(calc.interestMinor,'2010');assert.equal(calc.endingMinor,'102010');
 assert.equal(settled.v.result.status,'ok');assert.equal(settled.receipt.evidence.execution?.metrics.invocations,1);
 await signedReplayAndReload(deposit,pick,settled.v.answer);
 await denied(deposit,next(pick,monthly));
});

choiceTest('an exact one-use pending cannot authorize two concurrent results',async()=>{
 const b=await fresh(ledger,marchOpening);await pending(ledger,b,'ledger');
 const q1=next(b,sumChoice),q2=next(b,listChoice);
 const monitor=await loader.begin(ledger.actor.id,q1);
 const results=await Promise.all([authenticated(ledger,taskRoute,q1),authenticated(ledger,taskRoute,q2)]);
 const successes=results.filter(r=>r.statusCode===200&&Boolean((r.json() as {result?:{planDigest?:string}}).result?.planDigest));
 assert.equal(successes.length,1);
 for(const rejected of results.filter(r=>r!==successes[0]))noResult(rejected.json());
 assert.equal(await monitor.refusalLeftProtectedStateUnchanged(),true);
 const {rows:[r]}=await pg!.owner.query(`SELECT count(*)::int AS n FROM finance.analyzer_task_request
  WHERE user_id=$1 AND id=ANY($2::uuid[]) AND state='completed' AND reply->'result'->>'planDigest' IS NOT NULL`,[ledger.actor.id,[q1.id,q2.id]]);
 assert.equal(r.n,1,'exactly one committed plan');
});

choiceTest('withdrawing signed window authority refuses old list replay without revealing its rows',async()=>{
 const b=await fresh(ledger,marchOpening),opening=await pending(ledger,b,'ledger');
 const pick=next(b,listChoice),closed=await observed(ledger,pick);bound(closed,opening,'rows');
 assert.equal(closed.v.answer.operationList?.rows.length,2);
 // Remove only evidence from the isolated certificate reader, not the bank
 // data, signed analyzer reply, physical rows or any access metadata.
 calendar.forget(march.emptyFile);
 try{
  await denied(ledger,pick,[409]);
  const transcript=await authenticated(ledger,'/finance/analyzer-state',{chatId:pick.chatId});
  assert.equal(transcript.statusCode,200);
  const state=transcript.json() as {chats:{id:string;messages:{id:string;answer?:unknown}[]}[]};
  const shown=state.chats.find(x=>x.id===pick.chatId)?.messages.find(x=>x.id===pick.id);
  if(shown)noResult({answer:shown.answer});
 }finally{await within(ledger.actor,db=>calendar.record(db,ledger.actor.id,ledger.actor.generation,march.seeds));}
});

choiceTest('explicit standalone list publishes one scoped read without manufacturing a C06 question or expiry',async()=>{
 const b=await fresh(ledger,'Покажи список операций, учтённых в расходах за март 2024 года');
 const list=await observed(ledger,b);
 assert.equal(list.v.result.status,'ok');assert.equal(list.v.answer.mode,'deterministic');assert.equal(list.v.answer.notice,undefined);
 assert.equal(list.expected.ownedChoiceVersion,'cashneuro-recognition-ledger-output-choice/1');
 assert.equal(list.expected.ownedChoiceStandalone,true);assert.equal(list.expected.ownedChoiceTargetDigest,undefined);
 assert.equal(list.expected.checkpointHead,null);assert.equal(list.expected.checkpointMac,null);
 assert.deepEqual(Object.keys(list.choice??{}).sort(),['draft','version']);
 assert.equal(list.choice?.version,'cashneuro-recognition-owned-ledger-list/1');
 const draft=list.choice?.draft as {accountsDigest:string;claimsDigest:string;selector:unknown;frame:{requestId:string}};
 assert.match(draft.accountsDigest,/^[a-f0-9]{64}$/u);assert.match(draft.claimsDigest,/^[a-f0-9]{64}$/u);
 assert.deepEqual(draft.selector,{metric:'expenses',period:{start:'2024-03-01',end:'2024-04-01'}});
 assert.equal(draft.frame.requestId,b.id);
 assert.deepEqual(list.v.answer.operationList,{version:'cashneuro-recognition-operation-list/1',metric:'expenses',
  from:march.from,through:march.through,rows:[{day:'2024-03-15',contributionMinor:'2525'},{day:'2024-03-15',contributionMinor:'120001'}]});
 for(const key of ['query','analysis','purchaseList','result','proposal'])assert.ok(!Object.hasOwn(list.v.answer,key));
 for(const hidden of [...march.transactionIds,...march.files,draft.accountsDigest,draft.claimsDigest])
  assert.ok(!JSON.stringify(list.v).includes(hidden));
 await signedReplayAndReload(ledger,b,list.v.answer);
 await denied(other,b,[403,404,409]);await denied(ledger,next(b,'Список операций'));
 const defaultDisabled={...ledger,post:await serve(configuration,false,ledger.actor)};
 await denied(defaultDisabled,await fresh(defaultDisabled,b.text));
 await denied(defaultDisabled,b,[409]);
 calendar.forget(march.emptyFile);
 try{
  await denied(ledger,b,[409]);
  const transcript=await authenticated(ledger,'/finance/analyzer-state',{chatId:b.chatId});
  assert.equal(transcript.statusCode,200);
  const state=transcript.json() as {chats:{id:string;messages:{id:string;answer?:unknown}[]}[]};
  const shown=state.chats.find(x=>x.id===b.chatId)?.messages.find(x=>x.id===b.id);
  if(shown)noResult({answer:shown.answer});
 }finally{await within(ledger.actor,db=>calendar.record(db,ledger.actor.id,ledger.actor.generation,march.seeds));}
});

choiceTest('explicit standalone list distinguishes proved empty income from unavailable rows and refuses mixed scope',async()=>{
 const income=await observed(ledger,await fresh(ledger,'Список доходных операций за март 2024'));
 assert.equal(income.v.result.status,'ok');assert.equal(income.choice?.version,'cashneuro-recognition-owned-ledger-list/1');
 assert.deepEqual(income.v.answer.operationList,{version:'cashneuro-recognition-operation-list/1',metric:'income',
  from:march.from,through:march.through,rows:[]});
 assert.ok(!income.v.answer.analysis&&!income.v.answer.query);
 for(const [client,text] of [[ledger,'Покажи список расходных операций за май 2024'],
   [partial,'Покажи список расходных операций за март 2024']] as const){
  const n=await observed(client,await fresh(client,text));
  assert.equal(n.v.result.status,'unavailable');assert.equal(n.choice?.version,'cashneuro-recognition-owned-ledger-list/1');
  noFinancialResult(n.v);assert.equal(n.v.answer.notice,undefined);
  const fact=n.receipt.evidence.execution?.outputs[0]?.outputs[0]?.fact;
  assert.equal(fact?.quality,'unavailable');assert.ok(!Object.hasOwn(fact,'value'));
 }
 for(const text of ['Список операций','Покажи список расходных операций','Список операций за март 2024',
   'Покажи список расходных операций за март 2024 по Т-Банку',
   'Покажи список расходных операций за март 2024 и сумму',
   'Список расходных операций за январь 2100'])
  await denied(ledger,await fresh(ledger,text));
});

test('ordinary test runtime does not write or consume an approved choice merely from matching text',async()=>{
 const b=await fresh(off,originalDeposit!),r=await observed(off,b);
 noResult(r.v);
 assert.notEqual(r.v.answer.notice?.code,pendingSpec.deposit);
 assert.ok(!r.expected.ownedChoiceVersion);
 await denied(off,next(b,monthly));
});

// Optional actual-wall-clock witness: ample expiry margin, harmless only to
// this disposable fixture. Never alter database clock, signed rows or product
// time. Normal suite excludes it; invoke explicitly under one test-name filter.
test('HTTP both owned choice windows actually expire at the documented boundary', {skip:process.env.CASHNEURO_TEST_CHOICE_REAL_EXPIRY!=='1',
 timeout:960_000},async()=>{
 await enableTestChoices();
 const openings=await Promise.all([fresh(ledger,marchOpening),fresh(deposit,originalDeposit!)]);
 const pendingBoth=await Promise.all([pending(ledger,openings[0]!,'ledger'),pending(deposit,openings[1]!,'deposit')]);
 console.log('CHOICE_REAL_EXPIRY: both signed openers confirmed; waiting 901 seconds without changing the clock');
 await delay(901_000);
 const now=await pg!.owner.query<{us:string}>('SELECT ((extract(epoch FROM clock_timestamp()) * 1000000)::bigint)::text AS us');
 assert.ok(pendingBoth.every(p=>microsecond(now.rows[0]!.us)>=p.expiresAt));
 await Promise.all([denied(ledger,next(openings[0]!,sumChoice)),denied(deposit,next(openings[1]!,monthly))]);
});
