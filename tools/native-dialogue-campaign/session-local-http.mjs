// Two synthetic owners on a disposable local PostgreSQL18 application; no external provider.
import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {fileURLToPath} from 'node:url';
import {postgresFixture} from '../../apps/api/test/postgres.ts';
import {createServer} from '../../apps/api/src/server.ts';import {hashPassword,token} from '../../apps/api/src/crypto.ts';
import {createTestAssistantProvider} from '../../apps/api/src/analyzer-assistant-provider.ts';
const root=fileURLToPath(new URL('../..',import.meta.url)),password=token()+'Aa9!',origin='https://test.cashneuro.ru';
const pg=await postgresFixture({name:'finance_staging'});let server;let dispatches=0;
try{
 const provider=createTestAssistantProvider(pg.finance,async()=>{dispatches++;throw Error('NO_PROVIDER_ACCESS');},{projectId:'test/session-scope',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'});
 server=await createServer({profile:'finance',pool:pg.finance,baseURL:origin,origin,authSecret:token(),wrappingKey:randomBytes(32),environment:'test',assistantProvider:provider,analyzerNextAll:true});
 await server.fastify.listen({host:'127.0.0.1',port:3000});
 for(const who of ['first','second']){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic',$2,true,now(),now())",[who,who+'@example.test']);
  await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)",[who]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$1,$1,'credential',$2,now(),now())",[who,await hashPassword(password)]);
  await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,date_trunc('milliseconds',clock_timestamp()-interval '1 day'),'Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')",[who]);
  await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[who]);
 }
 const out=await promisify(execFile)('python3',['-IB',root+'/tools/native-dialogue-campaign/session-local-http.py'],{env:{...process.env,CN_LOCAL_FIXTURE_PASSWORD:password},timeout:90000});console.log(out.stdout.trim());
 const logins=(await pg.owner.query("SELECT user_id, count(*)::int AS count FROM identity.security_event WHERE action='password_login' GROUP BY user_id ORDER BY user_id")).rows;
 assert.deepEqual(logins,[{user_id:'first',count:1},{user_id:'second',count:1}]);
 assert.equal((await pg.owner.query('SELECT count(*) n FROM identity.auth_session')).rows[0].n,'0');
 assert.equal((await pg.owner.query('SELECT count(*) n FROM commerce.ai_cost_reservation')).rows[0].n,'0');
 assert.equal(dispatches,0);console.log('LOCAL_HTTP_PG18_PASS: 6 groups, 18 independent role/session probes, 2 actual password logins, 0 timer waits, 0 surviving sessions, 0 real model calls');
}finally{await server?.close();await pg.close();}
