import { strict as assert } from 'node:assert';
import { randomBytes,randomUUID } from 'node:crypto';
import {test} from 'node:test';
import Fastify from 'fastify';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { PaymentPlan,PaymentPlanEntry } from '../../../packages/analyzer/src/payment-plan.ts';
import {withNextPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {inspectSavedPaymentPlanScenario} from '../src/analyzer-recognition-saved-payment-scenario.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {current,makeAuth} from '../src/auth.ts';
import {envelope,hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {createServer} from '../src/server.ts';
import {HttpError,type Config} from '../src/types.ts';
import {syntheticOperations} from './operations-fixture.ts';
import {postgresFixture} from './postgres.ts';

const database=process.env.SECURITY_TEST_DATABASE_URL,available=!!database&&new URL(database).hostname==='127.0.0.1';
test('actual owned saved plan HTTP actions feed a bounded read-only native witness, with current-session and revision reread refusals',{skip:!available},async t=>{
 const pg=await postgresFixture();t.after(()=>pg.close());
 const config:Config={profile:'finance',pool:pg.finance,baseURL:'https://api.example.test',origin:'https://app.example.test',
  authSecret:token(),wrappingKey:randomBytes(32),environment:'test'};
 const app=await createServer(config);t.after(()=>app.close());
 const seal=envelope(config.wrappingKey),password='Synthetic payment scenario password 123!';
 const post=(path:string,payload:unknown,cookie='')=>app.fastify.inject({method:'POST',url:path,payload:JSON.stringify(payload),
  headers:{origin:config.origin,cookie,'content-type':'application/json'}});
 const candidate='/synthetic/saved-cash-scenario';
 const harness=Fastify();t.after(()=>harness.close());
 type Staged=Extract<Awaited<ReturnType<typeof inspectSavedPaymentPlanScenario>>,{status:'staged'}>;
 const witnesses=new Map<string,Staged['witness']>();
 // Deliberately only registered on a separate loopback test application.
 // Production Fastify provides the real sessions, profiles and mutations.
 harness.post(candidate,async(req,reply)=>{
  const body=req.body as {id?:unknown;text?:unknown;reopen?:unknown};
  if(!body||Object.keys(body).some(k=>!['id','text','reopen'].includes(k))||typeof body.id!=='string'||typeof body.text!=='string'||typeof body.reopen!=='boolean')
   return reply.code(400).send({code:'INVALID_INPUT'});
  const {id,text,reopen}=body,db=await pg.finance.connect();
  try{
   await db.query('BEGIN');
   const session=await current(makeAuth(config,db,seal),req);
   if(!session?.user.emailVerified)throw new HttpError(401,'AUTH_REQUIRED');
   const owner=session.user.id,authorize=withNextPublicationSession(async connection=>{
    const live=await current(makeAuth(config,connection,seal),req);
    if(live?.user.id!==owner||live.session.id!==session.session.id||!live.user.emailVerified)throw new HttpError(401,'AUTH_REQUIRED');
   },owner,session.session.id);
   const basisDigest=recognitionDigest({test:'saved-calendar'}),budget=recognitionWorkBudget(performance.now()+5000,()=>performance.now(),65_536);
   const proof=issueRecognitionExtractionSource({requestId:id,sourceDigest:recognitionDigest(text),basisDigest},text,
    {basisDigest,complete:true,entities:[]},budget);
   if(proof.status!=='issued')throw new HttpError(400,'INVALID_INPUT');
   try{
    const previous=witnesses.get(id);
    if((reopen&&!previous)||(!reopen&&previous))throw new HttpError(409,'AI_STATE_CHANGED');
    const result=await inspectSavedPaymentPlanScenario(db,owner,authorize,proof.source,budget,previous);
    await db.query('COMMIT');
    if(result.status==='staged'&&!reopen)witnesses.set(id,result.witness);
    return reply.header('Cache-Control','no-store').send(result.status==='staged'?{status:result.status,display:result.display}:result);
   }finally{retireRecognitionExtractionSource(proof.source);}
  }catch(error){
   await db.query('ROLLBACK');
   if(error instanceof HttpError)return reply.code(error.status).send({code:error.code});
   throw error;
  }finally{db.release();}
 });
 const loopback=await harness.listen({host:'127.0.0.1',port:0});
 async function seed(owner:string){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic user',$2,true,now(),now())",[owner,owner+'@example.test']);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[randomUUID(),owner,await hashPassword(password)]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[owner]);
  const r=await post('/auth/sign-in/email',{email:owner+'@example.test',password});assert.equal(r.statusCode,200,r.body);
  return r.cookies.map(c=>c.name+'='+c.value).join('; ');
 }
 const first='own-calendar-scenario',second='foreign-calendar-scenario',own=await seed(first),foreign=await seed(second);
 let year=new Date().getUTCFullYear()+2;while(new Date(Date.UTC(year,1,29)).getUTCMonth()!==1)year++;
 const d=(suffix:string)=>`${year}-${suffix}`,from=d('02-28'),through=d('03-03');
 const question=`Покажи прогноз по сохранённому плану платежей: остаток на начало плана: 1 000,00 рублей; начало плана: ${from}; конец плана: ${through}`;
 async function calendar(cookie=own){const r=await post('/finance/payment-plan',{from,through},cookie);assert.equal(r.statusCode,200,r.body);return r.json<PaymentPlan>();}
 const {generation}=await calendar(),otherGeneration=(await calendar(foreign)).generation;
 const make=(date:string,amountMinor:string,kind:PaymentPlanEntry['kind']='outflow',repeat:PaymentPlanEntry['repeat']='once'):PaymentPlanEntry=>
  ({kind,amountMinor,title:'Не выводить заголовок',comment:'Не выводить комментарий',date,repeat,endDate:null});
 const monthly=randomUUID(),sameDate=randomUUID(),deposit=randomUUID();
 const change=async(body:Record<string,unknown>,cookie=own,g=generation)=>{const r=await post('/finance/payment-plan-change',{generation:g,...body},cookie);assert.equal(r.statusCode,200,r.body);};
 await change({kind:'create',id:monthly,entry:make(d('01-31'),'75001','outflow','monthly')});
 await change({kind:'edit',id:monthly,revision:'0',occurrenceDate:d('02-29'),scope:'single',entry:make(d('03-01'),'75001')});
 await change({kind:'create',id:sameDate,entry:make(d('03-01'),'75001')});
 await change({kind:'create',id:randomUUID(),entry:make(d('03-01'),'50000','inflow')});
 await change({kind:'create',id:deposit,entry:make(d('03-03'),'100000','inflow')});
 await change({kind:'create',id:monthly,entry:make(d('03-01'),'900000','inflow')},foreign,otherGeneration);
 const before=(await calendar()).events;
 assert.deepEqual(before.map(x=>[x.date,x.occurrenceDate,x.amountMinor]).sort(),[
  [d('03-01'),d('02-29'),'75001'],[d('03-01'),d('03-01'),'50000'],[d('03-01'),d('03-01'),'75001'],[d('03-03'),d('03-03'),'100000'],
 ].sort());
 assert.equal((await post('/finance/profile',{timezone:'Europe/Moscow',followsDevice:false},own)).statusCode,200);
 const obligation=await post('/finance/obligations-change',{kind:'save',generation,id:randomUUID(),revision:null,enabled:true,
  entry:{label:'Не примешивать обязательство',kind:'mandatory',certainty:'confirmed',amountRubles:'1234',firstDate:d('03-01'),repeat:'once'}},own);
 assert.equal(obligation.statusCode,200,obligation.body);
 const preparation=await pg.finance.connect();
 try{
  await preparation.query('BEGIN');await prepareFinance(preparation,first);
  const account=randomUUID(),view=await financeView(preparation,first);
  await acceptAccount(preparation,first,importEpoch(view),{id:account,bankId:'tbank',systemName:'Not a scenario account',type:'bank_account'});
  await syntheticOperations(preparation,first,1,account,view.categories.find(x=>x.name==='Продукты'&&!x.parentId)!.id,
   'Not a scenario transaction',{date:d('03-01'),amountMinor:'-87654'});
  await preparation.query('COMMIT');
 }finally{preparation.release();}
 const effects=async()=>{
  const {rows:[row]}=await pg.owner.query(`SELECT
    (SELECT jsonb_agg(to_jsonb(t)) FROM finance.transaction t WHERE user_id=$1) AS operations,
    (SELECT jsonb_agg(to_jsonb(t)) FROM finance.obligation t WHERE user_id=$1) AS obligations,
    (SELECT revision::text FROM finance.workspace WHERE user_id=$1) AS revision,
    (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1) AS messages,
    (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=$1) AS usage,
    (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1) AS reserves`,[first]);
  return {row,plan:await calendar()};
 };
 const baseline=await effects(),id=randomUUID();assert.ok(baseline.row.operations.length&&baseline.row.obligations.length);
 const call=async(id:string,text=question,reopen=false,cookie=own)=>{
  const res=await fetch(loopback+candidate,{method:'POST',headers:{origin:config.origin,cookie,'content-type':'application/json'},
   body:JSON.stringify({id,text,reopen})});
  const body=await res.text();
  return {statusCode:res.status,headers:Object.fromEntries(res.headers),body,json:()=>JSON.parse(body)};
 };
 const unauth=await call(id,question,false,'');assert.equal(unauth.statusCode,401);
 const r=await call(id);assert.equal(r.statusCode,200,r.body);assert.equal(r.headers['cache-control'],'no-store');
 const answer=r.json();assert.equal(answer.status,'staged');assert.equal(answer.display.source,'saved_payment_plan');
 assert.equal(answer.display.timezone,'Europe/Moscow');assert.match(answer.display.text,/^По сохранённому Плану платежей\./u);
 assert.match(answer.display.text,/не фактический остаток, выписка или подтверждение платежа/u);
 assert.match(answer.display.text,/Внутридневной порядок поступлений и списаний не задан/u);
 assert.deepEqual(answer.display.days,[{date:d('03-01'),amountMinor:'-100002',closingMinor:'-2'},{date:d('03-03'),amountMinor:'100000',closingMinor:'99998'}]);
 assert.deepEqual(answer.display.metrics.map((x:{value:string})=>x.value),['99998','-2','2','100002']);
 for(const value of [monthly,sameDate,deposit,'Не выводить заголовок','Не выводить комментарий','snapshotDigest'])assert.equal(r.body.includes(value),false,value);
 assert.deepEqual((await call(id,question,true)).json(),answer);
 assert.deepEqual((await call(id,question,true,foreign)).json(),{status:'unavailable',reason:'source_changed'});
 assert.deepEqual((await call(id,question.replace('1 000,00','2 000,00'),true)).json(),{status:'unavailable',reason:'source_changed'});
 const empty=question.replace(from,d('04-01')).replace(through,d('04-02'));
 assert.deepEqual((await call(randomUUID(),empty)).json(),{status:'unavailable',reason:'plan_empty'});
 assert.deepEqual((await call(randomUUID(),question+'; добавь выписки')).json(),{status:'unavailable',reason:'explicit_terms_required'});
 assert.deepEqual(await effects(),baseline);
 const uninitialized='uninitialized-calendar-scenario',newCookie=await seed(uninitialized);
 assert.deepEqual((await call(randomUUID(),question,false,newCookie)).json(),{status:'unavailable',reason:'workspace_required'});
 assert.equal((await pg.owner.query('SELECT 1 FROM finance.workspace WHERE user_id=$1',[uninitialized])).rowCount,0);
 const cap=await pg.finance.connect();
 try{
  await cap.query('BEGIN');await prepareFinance(cap,first);
  await cap.query(`INSERT INTO finance.payment_plan_series(user_id,id,kind,amount_minor,title,comment,anchor_day,start_day,recurrence)
    SELECT $1,gen_random_uuid(),'outflow',100,'Изолированный предел','',$2::date,$2::date,'once' FROM generate_series(1,65)`,[first,d('04-01')]);
  await cap.query('COMMIT');
 }finally{cap.release();}
 assert.deepEqual((await call(randomUUID(),empty)).json(),{status:'unavailable',reason:'source_unavailable'});

 const appearance=before.find(e=>e.id===sameDate)!;
 await change({kind:'edit',id:sameDate,occurrenceDate:appearance.occurrenceDate,revision:appearance.revision,scope:'single',
  entry:{...make(d('03-01'),'75001'),title:'Только название изменилось'}});
 const afterTitle=await call(id,question,true);assert.deepEqual(afterTitle.json(),{status:'unavailable',reason:'source_changed'});
 const id2=randomUUID(),variant=`Рассчитай кассовый сценарий по сохраненному плану платежей: конец плана: 3 марта ${year} года; стартовый остаток: 1000 ₽; начало плана: 28 февраля ${year} года`;
 assert.deepEqual((await call(id2,variant)).json(),answer);
 const moved=(await calendar()).events.find(e=>e.id===monthly)!;
 await change({kind:'delete',id:monthly,occurrenceDate:moved.occurrenceDate,revision:moved.revision,scope:'single'});
 assert.deepEqual((await call(id2,variant,true)).json(),{status:'unavailable',reason:'source_changed'});
 const id3=randomUUID();assert.equal((await call(id3)).json().display.metrics[0].value,'174999');
 assert.equal((await post('/finance/profile',{timezone:'Asia/Yekaterinburg',followsDevice:false},own)).statusCode,200);
 assert.deepEqual((await call(id3,question,true)).json(),{status:'unavailable',reason:'source_changed'});
 const commerce=(await effects()).row;
 assert.deepEqual([commerce.messages,commerce.usage,commerce.reserves],[0,0,0]);
 assert.equal((await post('/auth/sign-out',{},own)).statusCode,200);
 assert.equal((await call(id3,question,true)).statusCode,401);
 const ordinary=await createServer(config);t.after(()=>ordinary.close());
 const absent=await ordinary.fastify.inject({method:'POST',url:candidate,payload:{id:randomUUID(),text:question,reopen:false},
  headers:{origin:config.origin,cookie:foreign,'content-type':'application/json'}});
 assert.equal(absent.statusCode,404,absent.body);
});
