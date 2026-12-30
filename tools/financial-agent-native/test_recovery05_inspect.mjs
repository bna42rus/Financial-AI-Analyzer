import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {randomUUID} from 'node:crypto';
import {inspect} from './recovery05-inspect.mjs';
const role='finance_api',base='e3d19f7fd0522607adf72b2bf5c226577b367374';
test('Read-only recovery: PostgreSQL role, existing conversation and zero added writes',async()=>{
 const url=new URL(process.env.SECURITY_TEST_DATABASE_URL);
 assert.equal(url.hostname,'127.0.0.1');assert.match(url.port,/^56\d{3}$/);assert.equal(url.pathname,'/postgres');
 const {Client}=createRequire(new URL('../../apps/api/package.json',import.meta.url))('pg');
 const conn=async(dsn)=>{const c=new Client({connectionString:dsn});await c.connect();return c;};
 const root=await conn(url.href);try{await root.query("CREATE ROLE finance_api LOGIN");await root.query('CREATE DATABASE finance_staging');}finally{await root.end();}
 url.pathname='/finance_staging';const db=await conn(url.href);const user='registered-goal-history',chat=randomUUID(),epoch=randomUUID(),id=randomUUID(),second=randomUUID(),q='Условная первая реплика';
 try{
  await db.query("CREATE SCHEMA finance; CREATE TABLE finance.analyzer_chat(user_id text,id uuid,epoch uuid);CREATE TABLE finance.analyzer_message(user_id text,chat_id uuid,id uuid,question text);CREATE TABLE finance.analyzer_task_request(user_id text,chat_id uuid,id uuid,state text);GRANT USAGE ON SCHEMA finance TO finance_api;GRANT SELECT ON ALL TABLES IN SCHEMA finance TO finance_api");
  await db.query('INSERT INTO finance.analyzer_chat VALUES($1,$2,$3)',[user,chat,epoch]);await db.query('INSERT INTO finance.analyzer_message VALUES($1,$2,$3,$4)',[user,chat,id,q]);await db.query("INSERT INTO finance.analyzer_task_request VALUES($1,$2,$3,'completed')",[user,chat,id]);
  const p={releaseSha:base,campaignCapRub:'33.05',version:'cashneuro-agent-targeted-diagnostic/1',userId:user,runId:'669adb6d-971f-4156-9899-3503d17b0685',dataset:'goal_history',requests:[{id,chatId:chat,chatEpoch:epoch},{id:second}]};
  const x={mode:'chat',prefixId:id,question:q,permit:p};
  url.username=role;const c=await conn(url.href);try{
   await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");await c.query("SELECT set_config('app.user_id',$1,true)",[user]);
   await inspect(c,x);for(const wrong of [{...x,question:'другая'}, {...x,prefixId:second},{...x,permit:{...p,userId:'other'}},{...x,permit:{...p,releaseSha:'b'.repeat(40)}}])await assert.rejects(inspect(c,wrong));
   await c.query('ROLLBACK');await c.query('BEGIN');await c.query("SELECT set_config('app.user_id',$1,true)",[user]);await assert.rejects(inspect(c,x));await c.query('ROLLBACK');
   await db.query("INSERT INTO finance.analyzer_message VALUES($1,$2,$3,'лишняя реплика')",[user,chat,second]);
   await c.query('BEGIN READ ONLY');await c.query("SELECT set_config('app.user_id',$1,true)",[user]);await assert.rejects(inspect(c,x));await c.query('ROLLBACK');
  }finally{await c.end();}
 }finally{await db.end();}
});
