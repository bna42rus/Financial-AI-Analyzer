import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {postgresFixture} from './postgres.ts';
import {createServer} from '../src/server.ts';
import {hashPassword,token} from '../src/crypto.ts';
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
