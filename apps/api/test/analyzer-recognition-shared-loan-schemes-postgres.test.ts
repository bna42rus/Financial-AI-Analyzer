import {strict as assert} from 'node:assert';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages} from '../src/analyzer-recognition-engine.ts';
import type {RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {isRecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {financeView,prepareFinance} from '../src/finance.ts';
import {createServer} from '../src/server.ts';
import {postgresFixture} from './postgres.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json',import.meta.url));
const original=(id:string)=>{
 const scenario=parseAcceptanceFixture(raw.toString('utf8')).scenarios.find(x=>x.id===id);
 if(!scenario||scenario.turns.length!==2)throw Error('LOAN_ORIGINAL_SCOPE');
 return scenario.turns;
};

test('actual TCP/PG signs both explicit common-term schemes and preserves the two original withheld loan openings',async t=>{
 assert.equal(createHash('sha256').update(raw).digest('hex'),'716013dffac2ad177760fcf2ae29319a4dbc2b47800bbbe7b4c772107bae6db9');
 const pg=await postgresFixture(),db=pg.owner,actor='shared-loan-synthetic',outsider='shared-loan-outsider';
 const servers:Awaited<ReturnType<typeof createServer>>[]=[];
 t.after(async()=>{for(const srv of servers)await srv.close();await pg.close();});
 const password='Shared synthetic loan password 62!',origin='https://app.example.test';
 let providerCalls=0;const stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
 const generation=new Map<string,string>();
 for(const id of [actor,outsider]){
  await db.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic actor',$2,true,now(),now())",[id,id+'@example.test']);
  await db.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
  await db.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[id+'-login',id,await hashPassword(password)]);
  await db.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
    VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":1000}')`,[id]);
  await db.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',1000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[id]);
  const connection=await pg.finance.connect();
  try{await connection.query('BEGIN');await prepareFinance(connection,id);generation.set(id,(await financeView(connection,id)).generation);await connection.query('COMMIT');}
  catch(e){await connection.query('ROLLBACK');throw e;}finally{connection.release();}
 }
 const boot={profile:'finance' as const,pool:pg.finance,baseURL:'https://api.example.test',origin,authSecret:token(),wrappingKey:randomBytes(32),
  environment:'test' as const,assistantProvider:createTestAssistantProvider(pg.finance,async()=>{providerCalls++;throw Error('UNEXPECTED_PAID_ROUTE');},
   {projectId:'test/shared-loan-schemes',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'})};
 const make=async (id:string,options?:Parameters<typeof createRecognitionHttpTestRuntime>[3])=>{
  const srv=await createServer({...boot,analyzerNextEmails:[id+'@example.test']},createRecognitionHttpTestRuntime(undefined,undefined,s=>{
   if(s[0])stages.set(s[0].requestId,s);
  },options)); servers.push(srv);
  return srv.fastify.listen({host:'127.0.0.1',port:0});
 };
 assert.throws(()=>createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeSharedLoanSchemes:true,writeLoanTermsClarification:true}),/CONFIGURATION_DENIED/u);
 const address=await make(actor,{writeSharedLoanSchemes:true}),defaultAddress=await make(actor),
  chartAddress=await make(actor,{writeLoanScheduleView:true,writeLoanRateCadenceClarification:true}),
  termsAddress=await make(actor,{writeLoanTermsClarification:true}),otherAddress=await make(outsider,{writeSharedLoanSchemes:true});
 const cookies=new Map<string,string>();
 async function call(path:string,body:unknown,base=address,id=actor){
  const cookie=cookies.get(id);
  return fetch(base+path,{method:'POST',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
 }
 for(const [id,base] of [[actor,address],[outsider,otherAddress]] as const){
  const auth=await call('/auth/sign-in/email',{email:id+'@example.test',password},base,id);
  assert.equal(auth.status,200,await auth.text());
  cookies.set(id,auth.headers.getSetCookie().map(s=>s.split(';')[0]).join('; '));
  assert.ok(cookies.get(id));
  assert.equal((await call('/finance/assistant-profile',{timezone:'Europe/Moscow'},base,id)).status,200);
 }
 async function open(text:string,base=address){
  const response=await call('/finance/analyzer-chat',{id:randomUUID(),create:true},base);
  const body=await response.json();assert.equal(response.status,200,JSON.stringify(body));
  return {id:randomUUID(),chatId:body.id as string,chatEpoch:body.chatEpoch as string,generation:generation.get(actor)!,globalRevision:0,text};
 }
 const submit=(b:Awaited<ReturnType<typeof open>>,base=address,id=actor)=>call('/finance/analyzer-task',b,base,id);
 const read=async(r:Response)=>{const reply=await r.json();assert.equal(r.status,200,JSON.stringify(reply));return reply as NextRecognitionPublicationReply;};
 const denied=async(r:Response)=>{
  if(r.status===409){assert.equal((await r.json()).answer,undefined);return;}
  const reply=await read(r);assert.equal(reply.result.planDigest,null);assert.equal(reply.answer.calculation,undefined);
  assert.equal(reply.answer.report,undefined);assert.equal(reply.answer.proposal,undefined);
 };
 for(const [text,payment,total,interest] of [
  ['Сравни аннуитетные и дифференцированные платежи: Кредит: сумма 12000 рублей; ставка 12% годовых; срок 3 месяца',
   ['annuity','differentiated'],['1224080','1224000'],['24080','24000']],
  ['Сопоставьте дифференцированный и аннуитетный платёж: Кредит 9600 рублей под 15% годовых на 2 месяца.',
   ['differentiated','annuity'],['978000','978037'],['18000','18037']],
 ] as const){
  const body=await open(text),measure=await beginLocalRecognitionHttpObservation(db,actor,body);
  const result=await read(await submit(body));
  assert.equal(result.result.status,'ok');assert.equal(result.answer.mode,'deterministic');
  assert.equal(result.result.understandingCalls,0);assert.ok(result.result.planDigest);assert.match(result.answer.text,/без банковских комиссий и страховок/u);
  assert.ok(!result.answer.calculation&&!result.answer.widget&&!result.answer.proposal&&!result.answer.query);
  const sections=result.answer.report?.sections;assert.equal(sections?.length,2);
  const loans=sections!.map(s=>{const c=s.calculation;assert.ok(c?.kind==='loan');return c;});
  assert.deepEqual(loans.map(c=>c.input.payment),payment);
  assert.deepEqual(loans.map(c=>c.totalPaidMinor),total);assert.deepEqual(loans.map(c=>c.interestMinor),interest);
  for(const c of loans){
   assert.equal(c.rows.length,c.input.months);assert.equal(c.rows.at(-1)?.closingMinor,'0');
   assert.deepEqual(c.rows.map(row=>BigInt(row.paymentMinor)-BigInt(row.interestMinor)),c.rows.map(row=>BigInt(row.principalMinor)));
  }
  const delivered=stages.get(body.id);assert.ok(delivered&&isDeliveredRecognitionHttpStages(delivered));
  const proof=await measure({statusCode:200,json:()=>result},delivered);
  assert.equal(proof.financialAfterHash,proof.financialBeforeHash);
  assert.deepEqual(proof.evidence.execution?.metrics,{invocations:2,materializations:0});
  assert.deepEqual(proof.evidence.plan?.bindings,[]);
  for(const row of proof.evidence.execution!.outputs){
   assert.equal(row.outputs.length,1);const o=row.outputs[0];assert.equal(o?.key,recognitionResultKey);
   assert.ok(o?.fact.quality==='exact'&&!o.fact.referenceEligible);assert.deepEqual(o.fact.provenance.sourceReceipts,[]);
  }
  const replay=await read(await submit(body));assert.equal(replay.result.replayed,true);assert.deepEqual(replay.answer,result.answer);
  const stateResponse=await call('/finance/analyzer-state',{chatId:body.chatId});const state=await stateResponse.json();
  assert.equal(stateResponse.status,200,JSON.stringify(state));
  const message=state.chats.find((c:{id:string})=>c.id===body.chatId)?.messages.find((m:{id:string})=>m.id===body.id);
  assert.equal(message?.recognitionDisplay.kind,'current_verified');assert.deepEqual(message.answer,result.answer);
  const foreign=await submit(body,otherAddress,outsider);assert.ok([401,403,404,409].includes(foreign.status));
  assert.equal((await foreign.json()).answer,undefined);
  await denied(await submit(await open(text,defaultAddress),defaultAddress));
  await denied(await submit({...body,id:randomUUID(),text}));
 }
 const schemes=original('loan-two-schemes-baseline');
 for(const base of [address,chartAddress,termsAddress]){
  const body=await open(schemes[0]!.text,base),response=await submit(body,base);
  const visible=await response.clone().json();
  assert.notEqual(visible.answer?.notice?.code,'ANALYZER_LOAN_RATE_CADENCE_REQUIRED');
  assert.notEqual(visible.answer?.notice?.code,'ANALYZER_LOAN_TERMS_REQUIRED');
  await denied(response);
 }
 const negative='Сравни аннуитетные и дифференцированные платежи: Кредит 9600 рублей под 15% на 2 месяца.';
 for(const text of [negative,negative.replace('рублей','евро').replace('15%','15% годовых'),negative.replace('15%','15% годовых')+'; оформи кредит'])
  await denied(await submit(await open(text)));
 // The existing authorized cadence gate can sign a question for the actual
 // original graph opening. The authored explicit reply is NOT in the frozen dialogue.
 const graph=original('loan-monthly-graph-baseline'),opening=await open(graph[0]!.text,chartAddress);
 const asked=await read(await submit(opening,chartAddress));
 assert.equal(asked.answer.notice?.code,'ANALYZER_LOAN_RATE_CADENCE_REQUIRED');
 assert.equal(asked.result.planDigest,null);assert.equal(asked.answer.calculation,undefined);
 assert.equal(asked.result.understandingCalls,0);
 const a=await pg.finance.connect();
 try{
  await a.query('BEGIN');await prepareFinance(a,actor);
  const pin=(await a.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[actor,opening.chatId])).rows[0]?.conversation;
  assert.ok(isRecognitionCheckpoint(pin));assert.equal(pin.head,opening.id);
  const reader=recognitionPublicationReader({ownerId:actor,chatId:opening.chatId,chatEpoch:opening.chatEpoch,generation:opening.generation},boot.wrappingKey);
  const signed=await reader.readPublicationHead(a,pin);assert.ok(signed);
  assert.equal(signed.recordedSourceDigest,recognitionDigest(graph[0]!.text));
  assert.deepEqual(signed.stored.reply.answer,asked.answer);
  assert.equal(signed.stored.staged.execution,null);assert.equal(signed.stored.staged.planDigest,null);
 }finally{try{await a.query('ROLLBACK');}finally{a.release();}}
 const premature=await submit({...opening,id:randomUUID(),text:graph[1]!.text},chartAddress);
 assert.equal(premature.status,409);assert.match(await premature.text(),/ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE/u);
 const annual=await read(await submit({...opening,id:randomUUID(),text:'Ставка кредита: 20% годовых'},chartAddress));
 const amount=annual.answer.calculation;assert.ok(amount?.kind==='loan'&&amount.rows.length===60);
 assert.deepEqual([amount.principalMinor,amount.interestMinor,amount.totalPaidMinor],['100000000','58963323','158963323']);
 const chart=await read(await submit({...opening,id:randomUUID(),text:graph[1]!.text},chartAddress));
 assert.equal(chart.result.planDigest,null);assert.equal(chart.result.understandingCalls,0);
 assert.deepEqual(chart.answer.calculation,amount);assert.deepEqual(chart.answer.presentation,{format:'chart',detail:'normal'});
 assert.equal(providerCalls,0);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE user_id=$1',[actor])).rows[0].n,0);
 t.diagnostic('Two authored signed pairs; unchanged original loan-two-schemes held; unchanged original loan-monthly-graph asks cadence, with authored annual reply followed by current saved-only chart. No frozen assertion changed or accepted.');
});
