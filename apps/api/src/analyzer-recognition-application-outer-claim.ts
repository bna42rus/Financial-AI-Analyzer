import {Client,type Pool,type PoolClient} from 'pg';
import {applicationSemanticPurpose,applicationSemanticResource} from './analyzer-recognition-application-semantic-runtime.ts';
import {requireDeterministicRecognitionAccess,type RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {nextPublicationSessionGuard} from './analyzer-next-session-latch.ts';
import {nextStoreVersion} from './analyzer-recognition-read-contract.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import schema from '../../../packages/database/src/analyzer-semantic-outer-schema.json' with {type:'json'};
import {HttpError} from './types.ts';

// Storage-only, independent of the C09/C10 wire. A settled assistant_0 result
// is not authority to execute it again. The owner-scoped task dies on erasure.
export type ApplicationOuterClaimPins=Readonly<{runtime:RecognitionDeterministicRuntime;pool:Pool;user:string;request:string;
 chat:string;epoch:string;generation:string;lease:string;fingerprint:string;call:string;commerce:string;settlement:string;profile:string}>;
const hex=(s:string)=>/^[a-f0-9]{64}$/u.test(s);
function marker(p:ApplicationOuterClaimPins,plan:string){
 if(![plan,p.fingerprint,p.call,p.commerce,p.settlement,p.profile].every(hex))return null;
 return recognitionDigest({version:'cashneuro-application-native-outer-execution/1',purpose:applicationSemanticPurpose,owner:p.user,request:p.request,
  chat:p.chat,epoch:p.epoch,generation:p.generation,lease:p.lease,profile:p.profile,plan,settlement:p.settlement,call:p.call,commercial:p.commerce,fingerprint:p.fingerprint});
}
export async function supportsApplicationOuterClaim(db:PoolClient){
 return (await db.query(schema.ready.join('\n'))).rows[0]?.ready===true;
}
const ownership=`t.user_id=$1 AND t.id=$2 AND t.chat_id=$3 AND t.chat_epoch=$4 AND t.generation=$5
 AND t.execution_token=$6 AND t.state='pending' AND t.execution_until>clock_timestamp() AND t.request#>>'{recognition,applicationSemantic}'=$7
 AND t.request#>>'{recognition,scopedCompoundWriter}'=$8 AND current_user='finance_api' AND current_setting('app.user_id',true)=$1
 AND current_database()=$9 AND host(inet_server_addr())='127.0.0.1' AND host(inet_client_addr())='127.0.0.1'`;
const args=(p:ApplicationOuterClaimPins)=>[p.user,p.request,p.chat,p.epoch,p.generation,p.lease,p.profile,applicationSemanticPurpose,p.runtime.database];
/** Called only with registry-owned witness pins. Do not accept a caller's
 * SQL callback as proof of a committed claim. Open a separate real connection
 * and obtain a positive COMMIT before allowing work to begin. Lost COMMIT ACK
 * is terminal for this invocation; never synthesize success or retry the CAS. */
export async function commitApplicationOuterClaim(p:ApplicationOuterClaimPins,plan:string,authorize:(db:PoolClient)=>Promise<void>){
 const digest=marker(p,plan),session=nextPublicationSessionGuard(authorize,p.user);
 const live=()=>applicationSemanticResource(p.runtime,p.pool,p.user)?.profileDigest===p.profile;
 if(!digest||!session||!live())return false;
 const db=await p.pool.connect();let destroy=false,committing=false;
 try{
  if(!(db instanceof Client))return false;
  await db.query('BEGIN');await db.query("SELECT set_config('app.user_id',$1,true),set_config('lock_timeout','4s',true),set_config('statement_timeout','8s',true)",[p.user]);
  await authorize(db);await requireDeterministicRecognitionAccess(db,p.runtime,p.pool,p.user);
  const claimed=await db.query(`UPDATE finance.analyzer_task_request t SET semantic_outer_claim=$10
   WHERE ${ownership} AND t.semantic_outer_claim IS NULL AND EXISTS (SELECT 1 FROM finance.assistant_run a
    JOIN commerce.analyzer_request s ON (s.user_id,s.request_id)=(a.user_id,a.request_id)
    JOIN commerce.ai_cost_reservation c ON (c.user_id,c.request_id,c.step)=(s.user_id,s.request_id,s.step)
    WHERE (a.user_id,a.request_id)=(t.user_id,t.id) AND a.workflow=$11 AND a.receipt->>'fingerprint'=$12 AND a.receipt#>>'{calls,0,fingerprint}'=$13
     AND jsonb_array_length(a.receipt->'calls')=1 AND a.receipt#>>'{calls,0,state}'='received' AND NOT (a.receipt ?| array['result','conversation'])
     AND s.step='assistant_0' AND s.fingerprint=$14 AND s.state='received' AND s.usage_state='reported' AND c.state='settled')`,
    [...args(p),digest,nextStoreVersion,p.fingerprint,p.call,p.commerce]);
  if(claimed.rowCount!==1){await db.query('ROLLBACK');return false;}
  await session(db);if(!live()){await db.query('ROLLBACK');return false;}
  committing=true;await db.query('COMMIT');return true;
 }catch(error){if(committing){destroy=true;throw new HttpError(409,'AI_COST_RECONCILIATION_REQUIRED');}try{await db.query('ROLLBACK');}catch{destroy=true;}throw error;}finally{db.release(destroy);}
}
/** Already inside the guarded C10 transaction. No claim may be created here. */
export async function hasApplicationOuterClaim(db:PoolClient,p:ApplicationOuterClaimPins,plan:string){
 const digest=marker(p,plan);
 return !!digest&&db instanceof Client&&applicationSemanticResource(p.runtime,p.pool,p.user)?.profileDigest===p.profile&&
 (await db.query(`SELECT 1 FROM finance.analyzer_task_request t WHERE ${ownership} AND t.semantic_outer_claim=$10 FOR UPDATE OF t`,[...args(p),digest])).rowCount===1;
}
