import {starterCategories} from '../../../packages/finance-core/src/starter.ts';
import type {PoolClient} from 'pg';
import {inspectPrismArchive,makeAcceptanceSeal,makeCreditAcceptanceSeal,makeGoalHistoryAcceptanceSeal,readAcceptanceSeal,inspectAcceptanceSeal,type SealedDataSet, type AcceptanceSeal} from './analyzer-acceptance-seal.ts';
import {syntheticStrongWorkspace} from './analyzer-assistant-provider.ts';
import {hasCustomerAnalyzerEntitlement} from './analyzer-access.ts';
import {financialTimezonePreference} from './finance-profile.ts';
import {analyzerQuota} from './analyzer.ts';
import {customerAiBudget} from './customer-ai-budget.ts';
import {parseAgentLimits} from '../../../packages/analyzer/src/agent/limits.ts';
import {nativeAgentQuote,type NativeAgentPermit} from '../../../packages/analyzer/src/agent/native-permit.ts';
export const defaultNativeLimits=(slots:number)=>parseAgentLimits({version:'cashneuro-agent/1',maxModelCalls:slots,maxToolActions:12,maxConcurrentTools:2,maxExternalRequests:0,turnDeadlineMs:110000,maxContextBytes:98304,maxReceiptBytes:2097152});
export async function nativeEmptyFixture(db:PoolClient,user:string){
 if(!await syntheticStrongWorkspace(db,user)||(await db.query(`SELECT 1 WHERE EXISTS(SELECT 1 FROM finance.ingestion_batch WHERE user_id=$1) OR EXISTS(SELECT 1 FROM finance.obligation WHERE user_id=$1) OR EXISTS(SELECT 1 FROM finance.payment_plan_series WHERE user_id=$1)`,[user])).rowCount)return false;
 const allowed=new Set<string>();for(const g of ['expense','income'] as const)for(const [root,...children] of starterCategories[g]){allowed.add(JSON.stringify([g,null,root]));for(const c of children)allowed.add(JSON.stringify([g,root,c]));}
 allowed.add(JSON.stringify(['expense',null,'Маркетплейсы']));
 const rows=(await db.query(`SELECT c.role,c.name,p.name parent,c.hidden FROM finance.category c LEFT JOIN finance.category p ON (p.user_id,p.id)=(c.user_id,c.parent_id) WHERE c.user_id=$1 LIMIT 1001`,[user])).rows;
 return rows.length<1001&&rows.every(r=>!r.hidden&&allowed.has(JSON.stringify([r.role,r.parent,r.name])));
}
export async function inspectAgentDataset(db:PoolClient,user:string,ds:NativeAgentPermit['dataset'],source:string,requiredChats:number,requiredTurns:number,quoteAtoms:bigint,read=readAcceptanceSeal,terminalId:string|null=null,retiredSettled:readonly string[]=[],archive?:'prism-december-2026'){
 const fail=(c:string):never=>{throw new Error(c);};
 if(!['standard_ledger','goal_history','credit_ledger','empty_workspace'].includes(ds)||![requiredChats,requiredTurns].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=25))return fail('AGENT_DATASET_INVALID');
 const readOnly=(await db.query("SELECT current_setting('transaction_read_only') ro, current_database() n,current_user AS role")).rows[0];if(readOnly.ro!=='on'||readOnly.n!=='finance_staging'||readOnly.role!=='finance_api')return fail('AGENT_READ_ONLY_STAGING_REQUIRED');
 await db.query("SELECT set_config('app.user_id',$1,true)",[user]);
 const w=(await db.query('SELECT w.generation,w.revision::text rev,coalesce(g.revision,0)::text gr,coalesce(g.snapshot->\'filter\',\'{}\'::jsonb) AS scope_filter FROM finance.workspace w LEFT JOIN finance.analyzer_globals g ON (w.user_id,w.generation)=(g.user_id,g.generation) WHERE w.user_id=$1',[user])).rows[0];
 if(!w||Object.keys(w.scope_filter??{}).length)return fail('AGENT_CLEAN_TEST_SCOPE_REQUIRED');
 const active=await db.query("SELECT 1 FROM identity.auth_user u JOIN identity.security_state s ON s.user_id=u.id JOIN commerce.access_cycle c ON c.user_id=u.id WHERE u.id=$1 AND u.email_verified AND s.status='active' AND (c.indefinite OR c.access_end>now())",[user]);
 if(!active.rowCount||!await hasCustomerAnalyzerEntitlement(db,user))return fail('AGENT_ACTIVE_ENTITLED_FIXTURE_REQUIRED');
 const tz=await financialTimezonePreference(db,user);if(tz.timezone!=='Europe/Moscow'||tz.followsDevice)return fail('AGENT_FIXTURE_TIMEZONE_REQUIRED');
 const count=(await db.query(`SELECT (SELECT count(*)::int FROM finance.active_analyzer_chat WHERE user_id=$1) chats,(SELECT count(*)::int FROM finance.analyzer_task_request WHERE user_id=$1 AND state='pending' AND id IS DISTINCT FROM $2::uuid AND NOT(id=ANY($3::uuid[]))) pending,(SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1 AND state IN ('reserved','unknown') AND NOT ($2::uuid IS NOT NULL AND request_id=$2 AND step='agent_0' AND state='unknown')) holds`,[user,terminalId,retiredSettled])).rows[0];
 if(count.holds||count.pending)return fail('AGENT_ACCOUNT_RECONCILIATION_REQUIRED');if(100-count.chats<requiredChats)return fail('AGENT_CHAT_CAPACITY_REQUIRED');
 let sealSha256:string|null=null;const seals:AcceptanceSeal[]=[];
 for(const id of ['standard_ledger','goal_history','credit_ledger'] as SealedDataSet[]){const seal=await read(id,user);if(seal)seals.push(seal);}
 if(ds==='empty_workspace'){
  if(seals.length||!await nativeEmptyFixture(db,user))return fail('AGENT_EMPTY_FIXTURE_MISMATCH');
 }else if(archive){
  const snapshot=ds==='goal_history'&&await inspectPrismArchive(db,user,source,read);
  if(!snapshot)return fail('AGENT_HISTORICAL_SNAPSHOT_CHANGED');sealSha256=snapshot.sealSha256;
 }else{
  const verified=seals.length===1&&await inspectAcceptanceSeal(db,user,source,seals[0]!);
  if(!verified||verified.dataSet!==ds)return fail('AGENT_SYNTHETIC_SEAL_NOT_READY');sealSha256=verified.sealSha256;
 }
 // Only existing rows, no lease, account creation, reservation, model or auth session.
 const quota=await analyzerQuota(db,user,true);
 const remaining=quota.remaining;
 const money=await customerAiBudget(db,user),availableAtoms=BigInt(money.remaining+money.extra)*10000000n;
 if(availableAtoms<quoteAtoms||!quota.available&&requiredTurns>0)return fail('AGENT_USER_QUOTA_REQUIRED');
 const customer=(await db.query("SELECT quota_policy->>'budgetMinor' AS cap FROM commerce.access_cycle WHERE user_id=$1",[user])).rows[0];
 if(customer?.cap!=null&&BigInt(customer.cap)*10000000n<quoteAtoms)return fail('AGENT_CUSTOMER_MONEY_LIMIT');

 if(remaining!==null&&(!Number.isFinite(remaining)||remaining<requiredTurns))return fail('AGENT_USER_QUOTA_REQUIRED');
 return {generation:w.generation,dataRevision:w.rev,globalRevision:Number(w.gr),sealSha256,freeChats:100-count.chats,availableAtoms:availableAtoms.toString(),customerCapMinor:customer.cap,remaining,timezone:'Europe/Moscow',fixtureVerified:true};
}

// A changed SHA may invalidate an otherwise identical synthetic fixture.
// This function performs no writes; root can explicitly publish only the
// returned scoped metadata, never seed data or replace a missing certificate.
export async function proveExistingFixture(db:PoolClient,user:string,ds:SealedDataSet,source:string,old:AcceptanceSeal,now=new Date()){
 const ro=(await db.query("SELECT current_setting('transaction_read_only') ro,current_database() n,current_user AS role")).rows[0];
 if(ro.ro!=='on'||ro.n!=='finance_staging'||ro.role!=='finance_api'||old.userId!==user)throw Error('AGENT_READ_ONLY_STAGING_REQUIRED');
 const build=ds==='standard_ledger'?makeAcceptanceSeal:ds==='credit_ledger'?makeCreditAcceptanceSeal:ds==='goal_history'?makeGoalHistoryAcceptanceSeal:null;
 if(!build)throw Error('AGENT_REGISTERED_SEAL_REQUIRED');
 await db.query("SELECT set_config('app.user_id',$1,true)",[user]);
 const fresh=await build(db,user,source,old.labels,now);
 if(fresh.version!==old.version||fresh.userId!==old.userId||fresh.generation!==old.generation||fresh.revision!==old.revision||fresh.snapshotSha256!==old.snapshotSha256||JSON.stringify(fresh.labels)!==JSON.stringify(old.labels)||
    ('anchorMonth'in old&&(!('anchorMonth'in fresh)||old.anchorMonth!==fresh.anchorMonth)))throw Error('AGENT_FROZEN_DATASET_CHANGED');
 if(!await inspectAcceptanceSeal(db,user,source,fresh,now))throw Error('AGENT_SYNTHETIC_SEAL_NOT_READY');return fresh;
}
