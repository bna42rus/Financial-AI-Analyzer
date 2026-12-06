import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {postgresFixture} from './postgres.ts';
import {createServer} from '../src/server.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {prepareFinance,financeView,importEpoch,acceptAccount} from '../src/finance.ts';
import {syntheticOperations} from './operations-fixture.ts';
import type {Config} from '../src/types.ts';

let pg:Awaited<ReturnType<typeof postgresFixture>>,server:Awaited<ReturnType<typeof createServer>>,config:Config;
const password='Synthetic obligations password 123!';
const first='obligation-first',second='obligation-second';
let cookie1:string,cookie2:string;
async function seed(id:string){
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic user',$2,true,now(),now())",[id,id+'@example.test']);
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[randomUUID(),id,await hashPassword(password)]);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
 const login=await server.fastify.inject({method:'POST',url:'/auth/sign-in/email',payload:{email:id+'@example.test',password},headers:{origin:config.origin,'content-type':'application/json'}});
 assert.equal(login.statusCode,200,login.body);return login.cookies.map(c=>c.name+'='+c.value).join('; ');
}
before(async()=>{pg=await postgresFixture();config={profile:'finance',pool:pg.finance,baseURL:'https://api.example.test',origin:'https://app.example.test',authSecret:token(),wrappingKey:randomBytes(32),environment:'test'};server=await createServer(config);cookie1=await seed(first);cookie2=await seed(second);});
after(async()=>{await server?.close();await pg?.close();});
const post=(path:string,payload:Record<string,unknown>,cookie=cookie1)=>server.fastify.inject({method:'POST',url:path,payload,headers:{origin:config.origin,cookie,'content-type':'application/json'}});
const read=(payload:Record<string,unknown>={kind:'list'},cookie=cookie1)=>post('/finance/obligations',payload,cookie);
const change=(payload:Record<string,unknown>,cookie=cookie1)=>post('/finance/obligations-change',payload,cookie);
const rent={label:'Аренда',kind:'mandatory',certainty:'confirmed',amountRubles:'100',firstDate:'2024-01-31',repeat:'months',interval:1,endDate:'2030-01-31',dayRule:'anchor'};
test('authenticated registry lifecycle, isolation, stale selection and reset are enforced through HTTP',async()=>{
 assert.equal((await read({kind:'list'},'')).statusCode,401);
 let response=await read();assert.equal(response.statusCode,200,response.body);
 const generation=response.json().generation,id=randomUUID();
 const save={kind:'save',generation,id,revision:null,enabled:true,entry:rent};
 response=await change(save);assert.equal(response.statusCode,200,response.body);
 let row=response.json().entries[0];assert.equal(row.revision,'0');assert.equal(row.entry.endDate,'2030-01-31');
 assert.equal((await change(save)).statusCode,200);
 assert.equal((await change({...save,id:randomUUID()})).statusCode,409);
 const foreign=(await read({kind:'list'},cookie2)).json();assert.deepEqual(foreign.entries,[]);
 assert.equal((await change({...save,generation:foreign.generation,revision:'0'},cookie2)).statusCode,409);
 const db=await pg.finance.connect();try{await db.query('BEGIN');await db.query("SELECT set_config('app.user_id',$1,true)",[second]);assert.equal((await db.query('SELECT id FROM finance.obligation WHERE id=$1',[id])).rowCount,0);await db.query('ROLLBACK');}finally{db.release();}
 const plan={kind:'plan',generation,selection:[{id,revision:'0'}],initialRubles:'1000',reserveRubles:'100',asOf:'2024-02-01',through:'2024-03-31',planCoverage:'partial'};
 response=await read(plan);assert.equal(response.statusCode,200,response.body);
 assert.deepEqual(response.json().result.calendar.rows.filter((r:any)=>r.mandatoryMinor!=='0').map((r:any)=>r.date),['2024-02-29','2024-03-31']);
 assert.equal((await read({...plan,selection:[{id,revision:'0'},{id,revision:'0'}]})).statusCode,400);
 assert.equal((await read({...plan,generation:foreign.generation})).statusCode,409);
 response=await change({...save,revision:'0',enabled:false});assert.equal(response.statusCode,200,response.body);row=response.json().entries[0];assert.equal(row.enabled,false);assert.equal(row.revision,'1');
 assert.equal((await read(plan)).statusCode,409);
 assert.equal((await change({...save,revision:'0',entry:{...rent,amountRubles:'999'}})).statusCode,409);
 response=await change({...save,revision:'1',entry:{...rent,amountRubles:'150'}});assert.equal(response.statusCode,200,response.body);row=response.json().entries[0];assert.equal(row.revision,'2');
 const otherId=randomUUID();response=await change({...save,id:otherId,entry:{...rent,label:'Связь'}});assert.equal(response.statusCode,200,response.body);
 assert.equal((await read({...plan,selection:[{id,revision:'2'}],planCoverage:'declared_complete'})).statusCode,400);
 response=await change({kind:'delete',generation,id:otherId,revision:'0'});assert.equal(response.statusCode,200,response.body);assert.equal(response.json().entries.length,1);
 const epoch=await server.fastify.inject({method:'GET',url:'/finance/epoch',headers:{origin:config.origin,cookie:cookie1}});assert.equal(epoch.statusCode,200,epoch.body);
 const actionId=randomUUID(),w=epoch.json(),preview=await post('/finance/preview',{actionId,generation:w.generation,revision:w.revision,intent:{kind:'reset_financial',keepCategories:true,keepRules:true,keepInterface:true}});
 assert.equal(preview.statusCode,200,preview.body);assert.equal(preview.json().impact.details.counts.obligations,1);
 const reset=await post('/finance/commit',{actionId,confirmReset:true});assert.equal(reset.statusCode,200,reset.body);
 assert.equal((await read()).json().entries.length,0);assert.equal((await change(save)).statusCode,409);
});

test('settlement requires current owned operation, supports partial amounts and invalidates after schedule edit',async()=>{
 const b=(await read()).json(),generation=b.generation,id=randomUUID(),account=randomUUID();
 const entry={label:'Сверка',kind:'mandatory',certainty:'confirmed',amountRubles:'100',firstDate:'2024-02-29',repeat:'once'};
 const saved=await change({kind:'save',generation,id,revision:null,enabled:true,entry});assert.equal(saved.statusCode,200,saved.body);
 const db=await pg.finance.connect();let ids:string[]=[];try{
  await db.query('BEGIN');await prepareFinance(db,first);await acceptAccount(db,first,importEpoch(await financeView(db,first)),{id:account,bankId:'tbank',systemName:'Synthetic reconciliation account',type:'bank_account'});
  const view=await financeView(db,first),category=view.categories.find(c=>c.name==='Продукты'&&!c.parentId)!.id;
  ids=await syntheticOperations(db,first,2,account,category,'Synthetic service',{date:'2024-02-28',amountMinor:'-6000'});await db.query('COMMIT');
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 const query={kind:'reconcile',generation,selection:[{id,revision:'0'}],asOf:'2024-02-01',through:'2024-02-29',dueDate:'2024-02-29'};
 let response=await read(query);assert.equal(response.statusCode,200,response.body);let report=response.json();assert.equal(report.rows[0].status,'unmatched');assert.equal(report.candidates.length,2);
 const candidate=report.candidates[0],match={kind:'match',generation,id,revision:'0',dueDate:'2024-02-29',operationId:candidate.id,fingerprint:candidate.fingerprint};
 assert.equal((await change({...match,fingerprint:'0'.repeat(64)})).statusCode,409);
 assert.equal((await change({...match,operationId:randomUUID()})).statusCode,409);
 response=await change(match);assert.equal(response.statusCode,200,response.body);assert.equal((await change(match)).statusCode,200);
 report=(await read(query)).json();assert.equal(report.rows[0].status,'partial');assert.equal(report.rows[0].remainingMinor,'4000');assert.equal(report.candidates.length,1);
 const next=report.candidates[0];assert.equal((await change({...match,operationId:next.id,fingerprint:next.fingerprint})).statusCode,200);
 report=(await read(query)).json();assert.equal(report.rows[0].status,'overpaid');assert.equal(report.rows[0].deltaMinor,'2000');
 const plan={kind:'plan',generation,selection:[{id,revision:'0'}],asOf:'2024-02-29',through:'2024-02-29',initialRubles:'500',reserveRubles:'0',planCoverage:'partial',useSettlements:true};
 response=await read(plan);assert.equal(response.statusCode,200,response.body);assert.equal(response.json().result.calendar.expandedEntries,0);assert.equal(response.json().settlementSummary.reflectedBeforeOpening,2);
 response=await change({kind:'save',generation,id,revision:'0',enabled:true,entry:{...entry,amountRubles:'150'}});assert.equal(response.statusCode,200,response.body);
 report=(await read({...query,selection:[{id,revision:'1'}]})).json();assert.equal(report.rows[0].status,'unmatched');assert.equal(report.rows[0].staleCount,2);
 assert.equal((await read({...plan,selection:[{id,revision:'1'}],planCoverage:'declared_complete'})).statusCode,409);
 assert.equal((await change({kind:'unlink',generation,id,revision:'1',dueDate:match.dueDate,operationId:candidate.id})).statusCode,200);
 assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.transaction WHERE user_id=$1 AND id=ANY($2::uuid[])',[first,ids])).rows[0].n,2);
 assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.obligation_settlement WHERE user_id=$1',[first])).rows[0].n,1);
 assert.equal((await change({kind:'delete',generation,id,revision:'1'})).statusCode,200);
 assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.obligation_settlement WHERE user_id=$1',[first])).rows[0].n,0);
});
