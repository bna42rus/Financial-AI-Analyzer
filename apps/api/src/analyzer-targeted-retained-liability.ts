// One staging owner decision: irrevocably retire a failed diagnostic send,
// keep its maximum exposure in the monetary ledger, and allow only an exact
// newly authorised campaign. No secret, financial UPDATE or generic unblock.
import {constants} from 'node:fs';
import {lstat,open} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
import type {PoolClient} from 'pg';
import {acceptanceSealDirectory as dir} from './analyzer-acceptance-seal.ts';
import {nativeProjectPrefix} from './analyzer-native-agent-budget.ts';
import {flashModel,flashPrice} from '../../../packages/analyzer/src/cloud-model-prices.ts';
import {parseTargetedPermit,targetedVersion,nativeHash,type TargetedPermit} from '../../../packages/analyzer/src/agent/native-permit.ts';
import {rubAmount} from '../../../packages/analyzer/src/cost.ts';
export const priorFlashIncident=Object.freeze({
 previousRelease:'b8cddaea8ffaf7d3bf5c946cecfd4e413333b129',
 priorRun:'83778d8e-795a-4421-9e15-65308f61404d',priorRequest:'01440667-8c7d-4d2f-80b4-72bf130405c1',
 retainedAtoms:'3492555879',previousSpentAtoms:'11387666660',probeCeilingAtoms:'40000000',
 version:'cashneuro-targeted-retained-exposure/1',
 disposition:'revoked_no_resend_cost_unknown',trial:'diag-smoke-08'
});
const deny=():never=>{throw Error('AGENT_RETAINED_LIABILITY_NOT_PROVEN');};
async function rootFile(path:string,optional=false){
 for(const d of ['/etc',dir]){const s=await lstat(d);if(s.uid!==0||!s.isDirectory()||s.mode&0o022)return deny();}
 let f;try{f=await open(dir+'/'+path,constants.O_RDONLY|constants.O_NONBLOCK|constants.O_NOFOLLOW);}
 catch(e){if(optional&&(e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e;}
 try{const s=await f.stat();if(s.uid!==0||!s.isFile()||s.nlink!==1||s.mode&0o022||s.size<1||s.size>32768)return deny();
  const raw=await f.readFile();if(raw.length!==s.size)return deny();return raw;}finally{await f.close();}
}
const cohortFields=['parentScope','budgetCohort','generation','dataRevision','globalRevision','manifestSha256'] as const;
type Scope=Pick<TargetedPermit,'userId'|'campaignId'|'campaignCapRub'|'releaseSha'>&Partial<Pick<TargetedPermit,typeof cohortFields[number]>>;
export function checkRetainedAuthority(raw:unknown,scope:Scope,old:TargetedPermit,oldHash:string){
 const p=priorFlashIncident;
 if(old.releaseSha!==p.previousRelease||old.runId!==p.priorRun||old.dataset!=='empty_workspace'||old.userId!==scope.userId||
  old.version!==targetedVersion||old.campaignId===scope.campaignId||old.campaignCapRub!=='88.61'||old.requests.length!==4||
  ('budgetCohort' in scope && !cohortFields.every(k=>old[k]===scope[k]))||
  !old.requests.some(r=>r.id===p.priorRequest)||old.bound.modelVersion!==flashModel||!isDeepStrictEqual(old.price,flashPrice)||
  !/^[0-9a-f]{40}$/u.test(scope.releaseSha)||scope.releaseSha===p.previousRelease||!validUUID(scope.campaignId)||scope.campaignId===old.runId||
  !/^(?:0|[1-9]\d?)(?:\.\d{1,2})?$/u.test(scope.campaignCapRub)||rubAmount(scope.campaignCapRub)<=0n||rubAmount(scope.campaignCapRub)>85070000000n||
  BigInt(p.retainedAtoms)+BigInt(p.probeCeilingAtoms)+BigInt(p.previousSpentAtoms)+rubAmount(scope.campaignCapRub)>100000000000n||
  !isDeepStrictEqual(raw,{...p,oldPermitSha256:oldHash,successor:scope.campaignId,nextSha:scope.releaseSha,capRub:scope.campaignCapRub}))return deny();
}
const validUUID=(s:string)=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(s);
// Parameterised, read-only exact row proof. Does not reduce occupied money.
export async function assertRetainedRows(db:PoolClient,old:TargetedPermit){
 const p=priorFlashIncident,project=nativeProjectPrefix(old.budgetCohort)+'d/'+old.campaignId;
 const r=await db.query(`SELECT 1 FROM commerce.ai_cost_reservation c
 JOIN commerce.analyzer_request a USING(user_id,request_id,step)
 JOIN finance.assistant_run s USING(user_id,request_id)
 JOIN finance.analyzer_task_request t ON t.user_id=c.user_id AND t.id=c.request_id
 JOIN commerce.ai_project_budget b ON b.project_id=c.project_id AND b.period_start=c.project_period_start
 JOIN commerce.ai_user_budget u ON u.user_id=c.user_id AND u.period_start=c.period_start AND u.anchor_at=c.anchor_at
 WHERE current_setting('app.user_id',true)=$1 AND c.user_id=$1 AND c.request_id=$2 AND c.step='agent_0'
 AND c.project_id=$3 AND c.state='unknown' AND c.reserved_atoms=$4 AND c.settled_atoms IS NULL
 AND c.quoted_model_version=$5 AND c.price=$6::jsonb AND c.quoted_input_tokens=131072 AND c.quoted_output_tokens=2400
 AND c.reported_model_version IS NULL AND c.reported_input_tokens IS NULL AND c.reported_output_tokens IS NULL
 AND c.dispatch_until<=clock_timestamp() AND a.dispatched_at IS NOT NULL AND a.model=$5 AND a.state='unknown' AND a.usage_state='unknown'
 AND a.model_version IS NULL AND a.input_tokens IS NULL AND a.output_tokens IS NULL AND a.provider='cashneuro-agent/1'
 AND s.workflow=a.provider AND s.receipt->>'fingerprint'=a.fingerprint AND jsonb_array_length(s.receipt->'calls')=1
 AND s.receipt#>>'{calls,0,state}'='unknown' AND s.receipt#>>'{calls,0,phase}'='agent_action'
 AND s.receipt#>>'{calls,0,code}'='ASSISTANT_DELIVERY_UNKNOWN' AND s.receipt#>>'{calls,0,transport,code}'='BENCH_RESPONSE_INVALID'
 AND s.receipt#>>'{calls,0,transport,responsePhase}'='MODEL' AND NOT ((s.receipt#>'{calls,0}') ?| array['usage','value'])
 AND t.request#>>'{binding,run}'=$7 AND t.request#>>'{binding,campaign}'=$8
 AND t.generation=$9 AND t.chat_id=$10 AND t.chat_epoch=$11 AND (t.execution_until IS NULL OR t.execution_until<=clock_timestamp())
 AND b.reserved_atoms=c.reserved_atoms AND b.spent_atoms=0 AND NOT b.blocked AND u.reserved_atoms>=c.reserved_atoms`,
 [old.userId,p.priorRequest,project,p.retainedAtoms,flashModel,JSON.stringify(flashPrice),old.runId,old.campaignId,old.generation,
  old.requests.find(r=>r.id===p.priorRequest)!.chatId,old.requests.find(r=>r.id===p.priorRequest)!.chatEpoch]);
 if(r.rowCount!==1)return deny();
}
export async function retainedSlot(db:PoolClient,scope:Scope,requests:TargetedPermit['requests']=[]){
 if(!validUUID(scope.campaignId))return deny();
 const raw=await rootFile('agent-retained-liability-'+scope.campaignId+'.json',true);if(!raw)return null;
 const p=priorFlashIncident,oldRaw=await rootFile('agent-targeted-authorization-'+p.priorRun+'.json');
 if(!oldRaw||JSON.parse((await rootFile('paused-'+p.priorRun))!.toString())!==1)return deny();
 const old=parseTargetedPermit(JSON.parse(oldRaw.toString()));
 checkRetainedAuthority(JSON.parse(raw.toString()),scope,old,nativeHash(oldRaw));
 if(requests.some(n=>old.requests.some(o=>o.id===n.id||o.chatId===n.chatId)))return deny();
 const role=(await db.query("SELECT current_database()='finance_staging' AND current_user='finance_api' AS ok")).rows[0];if(!role?.ok)return deny();
 await assertRetainedRows(db,old);return p.priorRequest;
}
