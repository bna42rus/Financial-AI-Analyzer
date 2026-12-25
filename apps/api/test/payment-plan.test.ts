import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import type {PaymentPlan,PaymentPlanEntry} from '../../../packages/analyzer/src/payment-plan.ts';
import {postgresFixture} from './postgres.ts';
import {syntheticOperations} from './operations-fixture.ts';
import {acceptAccount,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {createServer} from '../src/server.ts';
import {hashPassword,token} from '../src/crypto.ts';

let pg:Awaited<ReturnType<typeof postgresFixture>>,server:Awaited<ReturnType<typeof createServer>>;
const origin='https://app.example.test',password='Synthetic payment plan password 123!',first='plan-first',second='plan-second';
let cookie1:string,cookie2:string;
async function seed(id:string){
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic user',$2,true,now(),now())",[id,id+'@example.test']);
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[randomUUID(),id,await hashPassword(password)]);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
 const login=await post('/auth/sign-in/email',{email:id+'@example.test',password},'');
 assert.equal(login.statusCode,200,login.body);
 return login.cookies.map(c=>c.name+'='+c.value).join('; ');
}
before(async()=>{
 pg=await postgresFixture({beforePaymentPlanMigration:true});
 server=await createServer({profile:'finance',pool:pg.finance,baseURL:'https://api.example.test',origin,authSecret:token(),wrappingKey:randomBytes(32),environment:'test'});
 cookie1=await seed(first);cookie2=await seed(second);
});
after(async()=>{await server?.close();await pg?.close();});

function post(url:string,payload:Record<string,unknown>,cookie=cookie1){
 return server.fastify.inject({method:'POST',url,payload,headers:{origin,cookie,'content-type':'application/json'}});
}
const read=(from:string,through:string,cookie=cookie1)=>post('/finance/payment-plan',{from,through},cookie);
const change=(payload:Record<string,unknown>,cookie=cookie1)=>post('/finance/payment-plan-change',payload,cookie);
async function plan(from:string,through:string,cookie=cookie1){
 const response=await read(from,through,cookie);assert.equal(response.statusCode,200,response.body);
 return response.json<PaymentPlan>();
}
async function ok(payload:Record<string,unknown>){
 const response=await change(payload);assert.equal(response.statusCode,200,response.body);
}
const item:PaymentPlanEntry={kind:'outflow',amountMinor:'125001',title:'Аренда',comment:'Синтетическая запись',date:'2024-01-31',repeat:'once',endDate:null};
const newYear=()=>new Date().getUTCFullYear()+2;

test('authenticated exact independent storage, isolation, migration and reset',async()=>{
 const year=newYear(),day=year+'-01-31';
 assert.equal((await read(day,day,'')).statusCode,401);
 const book=await post('/finance/obligations',{kind:'list'});
 assert.equal(book.statusCode,200,book.body);
 const {generation}=book.json();
 const legacy={label:'Старое обязательство',kind:'mandatory',certainty:'confirmed',amountRubles:'10',firstDate:day,repeat:'once'};
 const old=await post('/finance/obligations-change',{kind:'save',generation,id:randomUUID(),revision:null,enabled:true,entry:legacy});
 assert.equal(old.statusCode,200,old.body);
 const db=await pg.finance.connect();
 try{
  await db.query('BEGIN');await prepareFinance(db,first);
  const account=randomUUID();
  await acceptAccount(db,first,importEpoch(await financeView(db,first)),{id:account,bankId:'tbank',systemName:'Synthetic plan account',type:'bank_account'});
  const view=await financeView(db,first);
  await syntheticOperations(db,first,1,account,view.categories.find(c=>c.name==='Продукты'&&!c.parentId)!.id);
  await db.query('COMMIT');
 }finally{db.release();}
 await pg.owner.query('UPDATE finance.workspace SET bank_events_repaired=false WHERE user_id=$1',[first]);
 const unchanged=()=>pg.owner.query(`SELECT
  (SELECT jsonb_agg(to_jsonb(t)) FROM finance.transaction t WHERE user_id=$1) AS operations,
  (SELECT jsonb_agg(to_jsonb(t)) FROM finance.obligation t WHERE user_id=$1) AS obligations,
  (SELECT bank_events_repaired FROM finance.workspace WHERE user_id=$1) AS ledger_prepared,
  (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=$1) AS usage,
  (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1) AS reservations`,[first]).then(result=>result.rows[0]);
 const snapshot=await unchanged();
 await pg.owner.query(await readFile(new URL('../../../packages/database/migrations/0075_payment_plan.sql',import.meta.url),'utf8'));
 // 0075 had no evidence linking look-alike segments. Verify a real populated
 // upgrade does not merge them or extend a replacement beyond the old stop.
 const v75='plan-before-lineage',cookie75=await seed(v75);
 const b75=await post('/finance/obligations',{kind:'list'},cookie75);
 assert.equal(b75.statusCode,200,b75.body);
 const generation75=b75.json().generation, a75=randomUUID(), b75id=randomUUID(), new75=randomUUID();
 const jan=year+'-01-05',may=year+'-05-05',jul=year+'-07-05';
 for(const [id75,day75,stop75] of [[a75,jan,jul],[b75id,jul,null]])await pg.owner.query(
  `INSERT INTO finance.payment_plan_series(user_id,id,kind,amount_minor,title,comment,anchor_day,start_day,recurrence,cutoff_day)
    VALUES($1,$2,'outflow',1000,'Аренда','',$3,$3,'monthly',$4)`,[v75,id75,day75,stop75]);
 await pg.owner.query(await readFile(new URL('../../../packages/database/migrations/0076_payment_plan_lineage.sql',import.meta.url),'utf8'));
 const ambiguous=randomUUID(), movedOnce=year+'-08-05';
 await pg.owner.query(`INSERT INTO finance.payment_plan_series
  (user_id,id,kind,amount_minor,title,comment,anchor_day,start_day,recurrence,family_id,segment_depth)
  VALUES($1,$2,'outflow',3200,'Старое разовое продолжение','',$3,$3,'once',$4,1)`,[v75,ambiguous,movedOnce,randomUUID()]);
 await pg.owner.query(await readFile(new URL('../../../packages/database/migrations/0077_payment_plan_split_floor.sql',import.meta.url),'utf8'));
 const ambiguousEvent=(await plan(movedOnce,movedOnce,cookie75)).events.find(e=>e.id===ambiguous)!;
 assert.equal(ambiguousEvent.repeatFrom,null);assert.equal(ambiguousEvent.repeatLocked,true);
 const oldEdit={kind:'edit',id:ambiguous,occurrenceDate:movedOnce,scope:'single',revision:'0',generation:generation75};
 const unknown=await change({...oldEdit,entry:{...item,date:movedOnce,repeat:'monthly'}},cookie75);
 assert.equal(unknown.statusCode,409,unknown.body);assert.match(unknown.body,/PAYMENT_PLAN_REPEAT_HISTORY_UNKNOWN/u);
 const canEditOnce=await change({...oldEdit,entry:{...item,date:movedOnce,repeat:'once',title:'Обновление старой записи'}},cookie75);
 assert.equal(canEditOnce.statusCode,200,canEditOnce.body);
 const legacyPlan=await plan(may,may,cookie75);
 assert.equal(legacyPlan.events[0]?.endDate,year+'-07-04');assert.equal(legacyPlan.events[0]?.revision,'0');
 const edit75={kind:'edit',id:a75,occurrenceDate:may,scope:'following',revision:'0',generation:generation75,newId:new75};
 const outOfBounds=await change({...edit75,entry:{...item,date:jul,repeat:'monthly'}},cookie75);
 assert.equal(outOfBounds.statusCode,409);
 const inside=await change({...edit75,entry:{...item,date:may,repeat:'monthly',amountMinor:'2000'}},cookie75);
 assert.equal(inside.statusCode,200,inside.body);
 assert.deepEqual((await plan(may,may,cookie75)).events.map(e=>[e.id,e.amountMinor]),[[new75,'2000']]);
 assert.deepEqual((await plan(jul,jul,cookie75)).events.map(e=>[e.id,e.amountMinor]),[[b75id,'1000']]);
 assert.deepEqual(await unchanged(),snapshot);
 const {events,upcoming}=await plan(day,day);
 assert.deepEqual(events,[]);assert.deepEqual(upcoming,[]);
 const id=randomUUID(),income=randomUUID(), entry={...item,date:day,amountMinor:'9007199254740993'};
 const save={kind:'create',generation,id,entry};
 assert.equal((await change(save,'')).statusCode,401);
 await ok(save);await ok(save);
 await ok({...save,id:income,entry:{...item,date:day,kind:'inflow',title:'Зарплата'}});
 assert.equal((await change({...save,id:randomUUID(),entry:{...entry,amountMinor:'9223372036854775808'}})).statusCode,400);
 assert.equal((await change({...save,id:randomUUID(),entry:{...entry,amountMinor:'1\n'}})).statusCode,400);
 assert.equal((await change({...save,id:randomUUID(),entry:{...entry,amountMinor:'0'}})).statusCode,400);
 assert.equal((await change({...save,id:randomUUID(),entry:{...entry,date:year+'-02-30'}})).statusCode,400);
 const saved=await plan(day,day);
 assert.equal(saved.events.length,2);
 assert.equal(saved.events.find(event=>event.id===id)?.amountMinor,'9007199254740993');
 assert.deepEqual(saved.upcoming.map(event=>event.id).sort(),[id,income].sort());
 const other=await plan(day,day,cookie2);
 assert.deepEqual(other.events,[]);assert.deepEqual(other.upcoming,[]);
 const remove={kind:'delete',generation:other.generation,id,revision:'0',occurrenceDate:day,scope:'single'};
 assert.equal((await change(remove,cookie2)).statusCode,409);
 const foreign=await pg.finance.connect();
 try{
  await foreign.query('BEGIN');
  await foreign.query("SELECT set_config('app.user_id',$1,true)",[second]);
  assert.equal((await foreign.query('SELECT id FROM finance.payment_plan_series WHERE id=$1',[id])).rowCount,0);
  assert.equal((await foreign.query('DELETE FROM finance.payment_plan_series WHERE id=$1',[id])).rowCount,0);
  await foreign.query('ROLLBACK');
 }finally{foreign.release();}
 assert.deepEqual(await unchanged(),snapshot);
 const epoch=await server.fastify.inject({method:'GET',url:'/finance/epoch',headers:{origin,cookie:cookie1}});
 const actionId=randomUUID(),preview=await post('/finance/preview',{actionId,generation,revision:epoch.json().revision,
  intent:{kind:'reset_financial',keepCategories:true,keepRules:true,keepInterface:true}});
 assert.equal(preview.statusCode,200,preview.body);
 assert.equal(preview.json().impact.details.counts.paymentPlan,2);
 await ok({kind:'edit',generation,id,revision:'0',occurrenceDate:day,scope:'single',entry:{...entry,title:'Уточнение'}});
 const stale=await post('/finance/commit',{actionId,confirmReset:true});
 assert.equal(stale.statusCode,409,stale.body);
 const nextAction=randomUUID();
 const fresh=await post('/finance/preview',{actionId:nextAction,generation,revision:epoch.json().revision,
  intent:{kind:'reset_financial',keepCategories:true,keepRules:true,keepInterface:true}});
 assert.equal(fresh.statusCode,200,fresh.body);
 const reset=await post('/finance/commit',{actionId:nextAction,confirmReset:true});
 assert.equal(reset.statusCode,200,reset.body);
 assert.deepEqual((await plan(day,day)).events,[]);
});

test('one occurrence can move or disappear, a split retains history and calendar anchors',async()=>{
 const year=newYear(),jan=year+'-01-31',feb=year+'-02-'+(new Date(Date.UTC(year,2,0)).getUTCDate()),mar=year+'-03-31';
 const id=randomUUID(),newId=randomUUID(),{generation}=await plan(jan,jan);
 await ok({kind:'create',generation,id,entry:{...item,date:'2024-01-31',repeat:'monthly'}});
 const original=(await plan('2024-02-01','2024-03-01')).events;
 assert.deepEqual(original.map(event=>event.date),['2024-02-29']);
 assert.deepEqual((await plan(feb,mar)).events.map(event=>event.date),[feb,mar]);
 assert.equal((await change({kind:'delete',generation,id,revision:'0',occurrenceDate:'2024-02-29',scope:'following'})).statusCode,409);
 await ok({kind:'edit',generation,id,revision:'0',occurrenceDate:jan,scope:'single',entry:{...item,date:year+'-02-01',title:'Другая дата'}});
 assert.deepEqual((await plan(jan,jan)).events,[]);
 const moved=(await plan(year+'-02-01',feb)).events;
 assert.deepEqual(moved.map(event=>event.date),[year+'-02-01',feb]);assert.equal(moved[0]?.occurrenceDate,jan);
 await ok({kind:'delete',generation,id,revision:'1',occurrenceDate:jan,scope:'single'});
 assert.deepEqual((await plan(year+'-02-01',feb)).events.map(event=>event.date),[feb]);
 await ok({kind:'edit',generation,id,newId,revision:'2',occurrenceDate:feb,scope:'following',entry:{...item,date:feb,repeat:'monthly',amountMinor:'2500'}});
 assert.deepEqual((await plan(feb,mar)).events.map(event=>[event.id,event.date,event.amountMinor]),[[newId,feb,'2500'],[newId,mar,'2500']]);
 const apr=year+'-04-30';
 await ok({kind:'delete',generation,id:newId,revision:'0',occurrenceDate:apr,scope:'following'});
 assert.deepEqual((await plan(mar,apr)).events.map(event=>event.date),[mar]);
 assert.deepEqual((await plan('2024-02-01','2024-03-01')).events.map(({date,amountMinor})=>({date,amountMinor})),original.map(({date,amountMinor})=>({date,amountMinor})));
 assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.payment_plan_series WHERE user_id=$1',[first])).rows[0].n,2);
});

test('earlier edits and deletion replace all later segments of only the selected schedule',async()=>{
 const y=newYear()+4, at=(m:string)=>y+'-'+m+'-05';
 const a=randomUUID(), later=randomUUID(), replacement=randomUUID(), unrelated=randomUUID();
 const {generation}=await plan(at('01'),at('01'));
 const create=(id:string)=>ok({kind:'create',generation,id,entry:{...item,date:at('01'),repeat:'monthly',amountMinor:'1000'}});
 await create(a);await create(unrelated);
 const tracked=new Set<string>([a,later,replacement,unrelated]);
 const rows=async(date:string)=>(await plan(date,date)).events.filter(e=>tracked.has(e.id));
 const picked=async(id:string,date:string)=>(await rows(date)).find(e=>e.id===id)!;
 const split=async(id:string,date:string,newId:string,amountMinor:string)=>{
  const e=await picked(id,date);
  await ok({kind:'edit',generation,id,revision:e.revision,occurrenceDate:e.occurrenceDate,scope:'following',newId,
   entry:{...item,date,repeat:'monthly',amountMinor}});
 };
 await split(a,at('07'),later,'2000');
 const earlier=await picked(a,at('05')), aug=await picked(later,at('08'));
 // Already displayed in the past: a later change to the future must not erase it.
 const past='2020-06-05';
 await ok({kind:'edit',generation,id:later,revision:aug.revision,occurrenceDate:at('08'),scope:'single',
  entry:{...item,date:past,amountMinor:'2500'}});
 const stale=await change({kind:'delete',generation,id:a,revision:earlier.revision,occurrenceDate:at('05'),scope:'following'});
 assert.equal(stale.statusCode,409,'earlier editor must refresh after a later linked edit');
 await split(a,at('05'),replacement,'3000');
 assert.deepEqual((await rows(at('07'))).map(e=>e.amountMinor).sort(),['1000','3000']);
 assert.equal((await picked(a,at('04'))).amountMinor,'1000');
 const mar=await picked(a,at('03'));
 await ok({kind:'delete',generation,id:a,revision:mar.revision,occurrenceDate:at('03'),scope:'following'});
 for(const m of ['03','05','07','08','12'])assert.deepEqual((await rows(at(m))).map(e=>e.id),[unrelated]);
 assert.deepEqual((await rows(at('01'))).map(e=>e.id).sort(),[a,unrelated].sort());
 assert.equal((await picked(later,past)).amountMinor,'2500');
 const feb=await picked(a,at('02')), final=randomUUID();
 assert.equal(feb.endDate,y+'-03-04','show the effective end of a cancelled series');
 await ok({kind:'edit',generation,id:a,revision:feb.revision,occurrenceDate:at('02'),scope:'following',newId:final,
  entry:{...item,date:at('02'),repeat:'monthly',amountMinor:'5000'}});
 assert.ok((await plan(at('02'),at('02'))).events.some(e=>e.id===final));
 assert.ok(!(await plan(at('03'),at('03'))).events.some(e=>e.id===final),'an earlier amount change cannot resurrect cancelled dates');
});


test('an entire future segment cannot start before its original occurrence, but one entry can move',async()=>{
 const y=newYear()+6, at=(m:string)=>y+'-'+m+'-05';
 const id=randomUUID(), later=randomUUID(), {generation}=await plan(at('04'),at('04'));
 const entry={...item,date:at('04'),repeat:'monthly',amountMinor:'500'};
 await ok({kind:'create',generation,id,entry});
 const readDate=async(date:string)=>(await plan(date,date)).events.filter(e=>e.id===id||e.id===later);
 const july={generation,id,occurrenceDate:at('07')};
 const moveTail={...july,kind:'edit',scope:'following',newId:later,entry:{...entry,date:at('05')}};
 async function assertEarlierRejected(revision:string, date:string){
  const before=await readDate(date);
  const out=await change({...moveTail,revision});
  assert.equal(out.statusCode,409,out.body);
  assert.match(out.body,/PAYMENT_PLAN_BEFORE_OCCURRENCE/u);
  assert.deepEqual(await readDate(date),before);
  assert.deepEqual((await readDate(at('05'))).map(e=>[e.id,e.occurrenceDate]),[[id,at('05')]]);
 }
 await assertEarlierRejected('0',at('07'));
 const single={...july,kind:'edit',scope:'single'};
 const moved=y+'-06-30';
 await ok({...single,revision:'0',entry:{...entry,date:moved,repeat:'once'}});
 assert.deepEqual((await readDate(moved)).map(e=>[e.date,e.occurrenceDate]),[[moved,at('07')]]);
 await assertEarlierRejected('1',moved);
 const tooEarly=await change({...moveTail,revision:'1',entry:{...entry,date:moved}});
 assert.equal(tooEarly.statusCode,409,tooEarly.body);
 assert.match(tooEarly.body,/PAYMENT_PLAN_BEFORE_OCCURRENCE/u);
 // Deleting that moved occurrence only is still allowed and does not
 // affect a subsequent scheduled entry.
 await ok({...july,kind:'delete',scope:'single',revision:'1'});
 assert.deepEqual(await readDate(moved),[]);
 assert.deepEqual((await readDate(at('08'))).map(e=>e.id),[id]);
 const september={...july,occurrenceDate:at('09')};
 const movedLater=y+'-10-01';
 await ok({...september,kind:'edit',scope:'single',revision:'2',entry:{...entry,date:movedLater,repeat:'once'}});
 // Returning the new series to September is valid: October is only the
 // display date of the one-off override, not the actual split boundary.
 await ok({...september,kind:'edit',scope:'following',revision:'3',newId:later,entry:{...entry,date:at('09')}});
 assert.deepEqual((await readDate(at('08'))).map(e=>e.id),[id]);
 assert.deepEqual((await readDate(at('09'))).map(e=>e.id),[later]);
 assert.deepEqual(await readDate(movedLater),[]);
 assert.deepEqual((await readDate(at('10'))).map(e=>e.id),[later]);
 await ok({kind:'delete',generation,id:later,occurrenceDate:at('10'),scope:'following',revision:'0'});
 assert.deepEqual((await readDate(at('09'))).map(e=>e.id),[later]);
 assert.deepEqual(await readDate(at('10')),[]);
});


test('a one-time replacement reports its inherited end and cannot extend the recurring series past it',async()=>{
 const y=newYear()+8, at=(m:string)=>y+'-'+m+'-05';
 const id=randomUUID(), once=randomUUID(), {generation}=await plan(at('06'),at('06'));
 const entry={...item,date:at('06'),repeat:'monthly',amountMinor:'500'};
 await ok({kind:'create',generation,id,entry});
 await ok({kind:'delete',generation,id,revision:'0',occurrenceDate:at('10'),scope:'following'});
 await ok({kind:'edit',generation,id,revision:'1',occurrenceDate:at('07'),scope:'following',newId:once,
  entry:{...entry,date:at('07'),repeat:'once'}});
 const seriesEnd=y+'-10-04';
 const row=(await plan(at('07'),at('07'))).events.find(e=>e.id===once)!;
 assert.equal(row.seriesThrough,seriesEnd);assert.equal(row.endDate,null);assert.equal(row.repeatFrom,at('07'));
 const edit={kind:'edit',generation,id:once,revision:row.revision,occurrenceDate:at('07'),scope:'single'};
 const attempt=await change({...edit,entry:{...entry,date:at('07'),endDate:at('12')}});
 assert.equal(attempt.statusCode,409,attempt.body);
 assert.match(attempt.body,/PAYMENT_PLAN_SERIES_BOUNDARY/u);
 assert.deepEqual((await plan(at('07'),at('07'))).events.find(e=>e.id===once),row);
 const moved=y+'-06-30';
 await ok({...edit,entry:{...entry,date:moved,repeat:'once'}});
 const movedRow=(await plan(moved,moved)).events.find(e=>e.id===once)!;
 assert.equal(movedRow.date,moved);assert.equal(movedRow.repeatFrom,at('07'));
 const afterMove={...edit,revision:movedRow.revision,occurrenceDate:moved};
 const beforeSplit=await change({...afterMove,entry:{...entry,date:moved,endDate:seriesEnd}});
 assert.equal(beforeSplit.statusCode,409,beforeSplit.body);
 assert.match(beforeSplit.body,/PAYMENT_PLAN_BEFORE_OCCURRENCE/u);
 assert.equal((await plan(at('06'),at('06'))).events.find(e=>e.id===id)?.amountMinor,'500');
 await ok({...afterMove,entry:{...entry,date:at('07'),endDate:seriesEnd}});
 assert.equal((await plan(at('09'),at('09'))).events.find(e=>e.id===once)?.endDate,seriesEnd);
 assert.ok(!(await plan(at('10'),at('10'))).events.some(e=>e.id===once));
});


test('a once occurrence retained as history respects the effective cutoff of its segment',async()=>{
 const id=randomUUID(), firstDay='2025-01-05', cutoff='2025-02-05';
 const {generation}=await plan(firstDay,firstDay);
 await pg.owner.query(`INSERT INTO finance.payment_plan_series
  (user_id,id,kind,amount_minor,title,comment,anchor_day,start_day,recurrence,
   family_id,segment_depth,chain_stop,cutoff_day,split_day)
  VALUES($1,$2,'outflow',500,'Историческая запись','',$3,$3,'once',$4,1,'2025-06-05',$5,$3)`,
  [first,id,firstDay,randomUUID(),cutoff]);
 const row=(await plan(firstDay,firstDay)).events.find(e=>e.id===id)!;
 assert.equal(row.seriesThrough,'2025-02-04');
 const edit={kind:'edit',generation,id,revision:row.revision,occurrenceDate:firstDay,scope:'single'};
 const tooLate=await change({...edit,entry:{...item,date:cutoff}});
 assert.equal(tooLate.statusCode,409,tooLate.body);
 assert.match(tooLate.body,/PAYMENT_PLAN_SERIES_BOUNDARY/u);
 const tooLong=await change({...edit,entry:{...item,date:firstDay,repeat:'monthly',endDate:cutoff}});
 assert.equal(tooLong.statusCode,409,tooLong.body);
 assert.match(tooLong.body,/PAYMENT_PLAN_SERIES_BOUNDARY/u);
 assert.deepEqual((await plan(firstDay,firstDay)).events.find(e=>e.id===id),row);
});

test('undo restores the exact deleted recurring tail and overrides; ownership, monotonic revisions and concurrent writes fence replay',async()=>{
 const year=newYear(),start=year+'-02-01',next=year+'-03-01',end=year+'-04-01';
 const {generation}=await plan(start,start),id=randomUUID(),child=randomUUID();
 const op=async(o:Record<string,unknown>)=>{const r=await change({...o,generation,withUndo:true});assert.equal(r.statusCode,200,r.body);return r.json().undoId as string;};
 const latest=async(d:string)=>(await plan(d,d)).events.find(e=>e.id===id||e.id===child)!;
 await op({kind:'create',id,entry:{...item,date:start,repeat:'monthly',amountMinor:'9007199254740993'}});
 await op({kind:'edit',id,newId:child,revision:(await latest(end)).revision,scope:'following',occurrenceDate:end,entry:{...item,date:end,repeat:'monthly',amountMinor:'104'}});
 await op({kind:'edit',id:child,revision:(await latest(end)).revision,scope:'single',occurrenceDate:end,entry:{...item,date:end,amountMinor:'123'}});
 const before=(await latest(next)).revision;
 const token=await op({kind:'delete',id,revision:before,scope:'following',occurrenceDate:next});
 assert.equal(await latest(end),undefined);assert.equal(await latest(next),undefined);
 const undo={kind:'undo',generation,undoId:token};
 const g2=(await plan(start,start,cookie2)).generation;
 assert.equal((await change({...undo,generation:g2},cookie2)).statusCode,409);
 const done=await change(undo);assert.equal(done.statusCode,200,done.body);
 assert.equal((await latest(end)).amountMinor,'123');assert.equal((await latest(next)).amountMinor,'9007199254740993');
 assert.ok(BigInt((await latest(next)).revision)>BigInt(before));
 assert.equal((await change(undo)).statusCode,409);
 const now=await latest(end);
 const token2=await op({kind:'delete',id:child,revision:now.revision,scope:'single',occurrenceDate:end});
 await ok({kind:'create',generation,id:randomUUID(),entry:{...item,date:end}});
 assert.equal((await change({kind:'undo',generation,undoId:token2})).statusCode,409);assert.equal(await latest(end),undefined);
});
