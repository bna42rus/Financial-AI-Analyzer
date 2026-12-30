/** Fixed read-only verifier, launched as the staging finance service user. It
 * cannot send, mint, renew, or modify any authority. No logged credentials. */
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const src=p=>import(pathToFileURL(resolve(process.cwd(),'src',p)).href);
const check=b=>{if(!b)throw Error('AGENT_RECOVERY_READ_ONLY_PROOF_REQUIRED');};
export async function inspect(db,x,retained){
 const p=x.permit;
 check(p?.releaseSha==='e3d19f7fd0522607adf72b2bf5c226577b367374'&&p.campaignCapRub==='33.05'&&p.version==='cashneuro-agent-targeted-diagnostic/1');
 const dbid=(await db.query("SELECT current_database()='finance_staging' AND current_user='finance_api' AND current_setting('transaction_read_only')='on' AND current_setting('app.user_id')=$1 AS ok",[p.userId])).rows[0];check(dbid.ok===true);
 if(x.mode==='chain'){
  check(p.dataset==='empty_workspace'&&p.runId==='694aeba5-8cf9-4da5-b92e-5374d15c42d6'&&await retained(db,p,[])==='01440667-8c7d-4d2f-80b4-72bf130405c1');return;
 }
 check(x.mode==='chat'&&p.dataset==='goal_history'&&p.runId==='669adb6d-971f-4156-9899-3503d17b0685'&&p.requests.length===2&&x.prefixId===p.requests[0].id);
 const r=p.requests[0],args=[p.userId,r.chatId];
 const c=await db.query('SELECT epoch FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2',args);
 const m=await db.query('SELECT id,question FROM finance.analyzer_message WHERE user_id=$1 AND chat_id=$2',args);
 const t=await db.query("SELECT id,state FROM finance.analyzer_task_request WHERE user_id=$1 AND chat_id=$2",args);
 check(c.rowCount===1&&c.rows[0].epoch===r.chatEpoch&&m.rowCount===1&&m.rows[0].id===x.prefixId&&m.rows[0].question===x.question&&t.rowCount===1&&t.rows[0].id===x.prefixId&&t.rows[0].state==='completed');
}
async function main(){
 const parts=[];let n=0;for await(const p of process.stdin){n+=p.length;check(n<=65536);parts.push(p);}
 const x=JSON.parse(Buffer.concat(parts)),u=new URL(x.dsn);
 check(['postgres:','postgresql:'].includes(u.protocol)&&['127.0.0.1','localhost'].includes(u.hostname)&&u.username==='finance_api'&&u.port==='5411'&&u.pathname==='/finance_staging'&&!u.search&&!u.hash);
 const {Pool}=createRequire(resolve(process.cwd(),'package.json'))('pg');const pool=new Pool({connectionString:u.href,max:1,connectionTimeoutMillis:3000,options:'-c default_transaction_read_only=on -c statement_timeout=10000'});
 const db=await pool.connect();try{await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');await db.query("SELECT set_config('app.user_id',$1,true)",[x.permit.userId]);await inspect(db,x,(await src('analyzer-targeted-retained-liability.ts')).retainedSlot);console.log('RECOVERY_READ_ONLY_OK');}finally{try{await db.query('ROLLBACK');}finally{db.release();await pool.end();}}
}
if(process.argv[1]==='REGISTERED_RECOVERY_CHECK')main().catch(()=>{console.error('AGENT_RECOVERY_READ_ONLY_PROOF_REQUIRED');process.exitCode=2;});
