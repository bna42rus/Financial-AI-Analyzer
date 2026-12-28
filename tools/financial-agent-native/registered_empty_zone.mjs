/** Operator maintenance only, executing as the finance service identity.
 * No writable DSN, user ID, SQL fragment, timezone or route comes from chat.
 * The pinned root operator resolves the registered empty account and launches
 * this fixed code, loaded from its root-owned content-addressed bundle. */
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
const src=(p)=>import(pathToFileURL(resolve(process.cwd(),'src',p)).href);
const fail=(code)=>{throw new Error(code);};
const required=(v,code)=>v||fail(code);
export async function fixRegisteredEmptyZone(db,registration,readSeals){
 const {userId:u,email,dataset}=registration;
 required(dataset==='empty_workspace'&&typeof email==='string'&&email===email.toLowerCase()&&/^[a-zA-Z0-9_-]{1,256}$/u.test(u),'AGENT_REGISTERED_EMPTY_OWNER_REQUIRED');
 const principal=(await db.query("SELECT current_database() AS database, current_user AS role,session_user AS login")).rows[0];
 required(principal.database==='finance_staging'&&principal.role==='finance_api'&&principal.login==='finance_api','AGENT_LOCAL_STAGING_DATABASE_REQUIRED');
 const {lockExistingFinanceWorkspace}=await src('finance.ts'),{nativeEmptyFixture}=await src('analyzer-native-agent-inventory.ts'),{hasCustomerAnalyzerEntitlement}=await src('analyzer-access.ts'),{financeProfile,financialTimezonePreference}=await src('finance-profile.ts');
 const reader=readSeals??(await src('analyzer-acceptance-seal.ts')).readAcceptanceSeal;
 const w=await lockExistingFinanceWorkspace(db,u);required(w,'AGENT_EXISTING_WORKSPACE_REQUIRED');
 const account=(await db.query("SELECT 1 FROM identity.auth_user WHERE id=$1 AND lower(email)=$2 AND email_verified",[u,email])).rowCount;
 required(account===1&&await hasCustomerAnalyzerEntitlement(db,u),'AGENT_ACTIVE_ENTITLED_FIXTURE_REQUIRED');
 for(const ds of ['standard_ledger','goal_history','credit_ledger'])required(!await reader(ds,u),'AGENT_EMPTY_FIXTURE_MISMATCH');
 required(await nativeEmptyFixture(db,u),'AGENT_EMPTY_FIXTURE_MISMATCH');
 const witness=async()=>{const r=(await db.query('SELECT to_jsonb(w) AS w FROM finance.workspace w WHERE user_id=$1',[u])).rows[0];return r?.w;};
 const initial=await witness();
 required(initial?.marketplace_catalog_initialized&&initial.bank_events_repaired&&initial.classifier_dictionary_initialized,'AGENT_UNRELATED_WORKSPACE_MAINTENANCE_REQUIRED');
 const clear=(await db.query("SELECT NOT EXISTS(SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND state='pending') AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation WHERE user_id=$1 AND state IN ('reserved','unknown')) AS ok",[u])).rows[0].ok;
 required(clear,'AGENT_ACCOUNT_RECONCILIATION_REQUIRED');
 const zone='Europe/Moscow',old=await financialTimezonePreference(db,u);
 if(old.timezone===zone&&old.followsDevice===false)return {timezone:zone,followsDevice:false,outcome:'already_correct',profileWrites:0,financialWrites:0,paidCalls:0};
 // Same production service used by /finance/profile; lockExisting… already
 // holds the stock access/workspace locks. Never use initialize:true here: it
 // would intentionally leave this test account following the device.
 const tally=async()=>{return (await db.query("SELECT schemaname,relname,n_tup_ins::text ins,n_tup_upd::text upd,n_tup_del::text del FROM pg_stat_xact_user_tables WHERE (n_tup_ins+n_tup_upd+n_tup_del)>0 ORDER BY schemaname,relname")).rows;};
 const before=await tally();const out=await financeProfile(db,u,{timezone:zone,followsDevice:false});const after=await tally();
 const other=xs=>xs.filter(o=>o.schemaname!=='finance'||o.relname!=='assistant_profile');
 required(out.timezone===zone&&!out.followsDevice&&isDeepStrictEqual(initial,await witness())&&isDeepStrictEqual(other(before),other(after))&&await nativeEmptyFixture(db,u),'AGENT_UNEXPECTED_PROFILE_SIDE_EFFECT');
 const row=after.find(o=>o.schemaname==='finance'&&o.relname==='assistant_profile'),oldRow=before.find(o=>o.schemaname==='finance'&&o.relname==='assistant_profile');
 required(row&&BigInt(row.ins)+BigInt(row.upd)-BigInt(oldRow?.ins??0)-BigInt(oldRow?.upd??0)===1n&&row.del===(oldRow?.del??'0'),'AGENT_ONLY_PROFILE_ROW_REQUIRED');
 return {timezone:zone,followsDevice:false,outcome:old.timezone===null?'initialized':old.timezone===zone?'fixed_device_following':'corrected_synthetic_timezone',profileWrites:1,financialWrites:0,paidCalls:0};
}
async function main(){
 const parts=[];let n=0;for await(const p of process.stdin){n+=p.length;if(n>32768)fail('AGENT_OPERATOR_INPUT_LIMIT');parts.push(p);}
 const x=JSON.parse(Buffer.concat(parts).toString('utf8')),url=new URL(x.dsn);
 required(['postgres:','postgresql:'].includes(url.protocol)&&['127.0.0.1','localhost'].includes(url.hostname)&&url.username==='finance_api'&&url.port==='5411'&&url.pathname==='/finance_staging'&&!url.search&&!url.hash,'AGENT_LOCAL_STAGING_DATABASE_REQUIRED');
 const {Pool}=createRequire(resolve(process.cwd(),'package.json'))('pg');const pool=new Pool({connectionString:url.href,max:1,connectionTimeoutMillis:3000,options:'-c statement_timeout=12000 -c lock_timeout=5000'});
 const db=await pool.connect();try{await db.query('BEGIN ISOLATION LEVEL SERIALIZABLE');const result=await fixRegisteredEmptyZone(db,x);await db.query('COMMIT');console.log(JSON.stringify(result));}
 catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();await pool.end();}
}
if(process.argv[1]==='CASHNEURO_REGISTERED_EMPTY_TIMEZONE'){
 try{await main();}catch(e){const code=e instanceof Error?e.message:'';console.error(/^[A-Z][A-Z_0-9]{2,79}$/u.test(code)?code:'AGENT_FIXTURE_TIMEZONE_NOT_CONFIRMED');process.exitCode=2;}
}
