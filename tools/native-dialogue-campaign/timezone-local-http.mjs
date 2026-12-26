// Local disposable PostgreSQL 18 only. The test process cannot authorize a paid run.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {postgresFixture} from '../../apps/api/test/postgres.ts';
import {createServer} from '../../apps/api/src/server.ts';
import {hashPassword,token} from '../../apps/api/src/crypto.ts';
import {createTestAssistantProvider} from '../../apps/api/src/analyzer-assistant-provider.ts';
const exec=promisify(execFile), root=fileURLToPath(new URL('../..',import.meta.url));
const origin='https://test.cashneuro.ru',url='http://127.0.0.1:3000',password=token()+'Aa9!',email='first@example.test';
const pg=await postgresFixture({name:'finance_staging'});let server;let dispatched=0;
try{
 const provider=createTestAssistantProvider(pg.finance,async()=>{dispatched++;throw Error('NO_LIVE_PROVIDER');},{projectId:'test/timezone-loopback',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'});
 server=await createServer({profile:'finance',pool:pg.finance,baseURL:origin,origin,authSecret:token(),wrappingKey:randomBytes(32),environment:'test',assistantProvider:provider,analyzerNextAll:true});
 await server.fastify.listen({host:'127.0.0.1',port:3000});
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES('first','Synthetic',$1,true,now(),now())",[email]);
 await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES('first',true)");
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES('one','first','first','credential',$1,now(),now())",[await hashPassword(password)]);
 await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES('first',date_trunc('milliseconds',clock_timestamp()-interval '1 day'),'Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')");
 await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id='first'");
 let cookie='';const post=async(path,body)=>{const r=await fetch(url+path,{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body),redirect:'error'});if(path.startsWith('/auth/'))cookie=r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ');return {status:r.status,...await r.json()};};
 await post('/auth/sign-in/email',{email,password});
 const sum=await post('/finance/summary',{compact:true});const cx=await post('/finance/analyzer-context',{generation:sum.generation});const chat=await post('/finance/analyzer-chat',{id:randomUUID(),create:true});
 const body={id:randomUUID(),chatId:chat.id,chatEpoch:chat.chatEpoch,generation:sum.generation,globalRevision:cx.revision,text:'Вклад 1000 рублей под 12% годовых на 2 месяца без капитализации'};
 const rejected=await post('/finance/analyzer-task',body);assert.equal(rejected.code,'ASSISTANT_TIMEZONE_REQUIRED');assert.equal(rejected.status,409);
 const {stdout}=await exec('python3',['-IB',root+'/tools/native-dialogue-campaign/timezone-local-http.py'],{cwd:root,timeout:180000,env:{...process.env,CN_ISOLATED_ZONE_PASSWORD:password}});
 console.log(stdout.trim());assert.equal((await pg.owner.query("SELECT timezone FROM finance.assistant_profile WHERE user_id='first'")).rows[0].timezone,'Europe/Moscow');
 const out=await post('/finance/analyzer-task',{...body,id:randomUUID()});assert.equal(out.status,200,JSON.stringify(out));assert.equal(out.result.status,'completed',JSON.stringify(out));
 assert.equal(dispatched,0);assert.equal((await pg.owner.query("SELECT count(*) n FROM commerce.ai_cost_reservation")).rows[0].n,'0');
 assert.equal((await pg.owner.query("SELECT count(*) n FROM finance.analyzer_task_request WHERE id=$1",[body.id])).rows[0].n,'0');
 assert.equal(out.answer.calculation.endingMinor,'102000',JSON.stringify(out.answer.calculation));
 console.log('LOCAL_PG18_HTTP original=409 ASSISTANT_TIMEZONE_REQUIRED; initialized through /finance/profile; completed=1020.00 RUB; realModelCalls=0; reservations=0');
}finally{await server?.close();await pg.close();}
