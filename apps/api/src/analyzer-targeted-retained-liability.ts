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
export const settledLengthIncident=Object.freeze({
 previousRelease:'5537abb326db14b49d5f09da329d007cd14be494',priorRun:'6055f0ed-4a4b-4ad0-8088-e9df56e34311',priorRequest:'936608cd-4aaa-4e8f-a27c-103346baaf54',
 spentAtoms:'607245326',version:'cashneuro-targeted-length-successor/1',trial:'diag-smoke-09'
});
/** Prove this one old call has settled both network slots, has no live lease,
 * and never published an answer. Do not write a false answer or adjust any money. */
export async function assertSettledLength(db:PoolClient,old:TargetedPermit){
 const f=settledLengthIncident;
 if(old.releaseSha!==f.previousRelease||old.runId!==f.priorRun||old.dataset!=='empty_workspace'||old.campaignCapRub!=='85.07'||old.bound.modelVersion!==flashModel||old.bound.outputTokens!==2400||!isDeepStrictEqual(old.price,flashPrice)||old.requests.length!==4||!old.requests.some(r=>r.id===f.priorRequest))return deny();
 const {reconcileAgentJob}=await import('./analyzer-native-agent-reconcile.ts'),report=await reconcileAgentJob(db,old);
 const row=report.results.find(r=>r.id===f.priorRequest);
 if(report.modelCalls!==2||report.spentAtoms!==f.spentAtoms||report.projectSpentAtoms!==f.spentAtoms||report.heldAtoms!=='0'||report.projectHeldAtoms!=='0'||row?.state!=='uncertain'||row.calls!==2||!('spentAtoms' in row)||row.spentAtoms!==f.spentAtoms||row.heldAtoms!=='0'||report.results.filter(x=>x.state==='unseen').length!==2||report.results.filter(x=>x.state==='reconciled'&&x.calls===0).length!==1)return deny();
 const data=await db.query(`SELECT t.id FROM finance.analyzer_task_request t JOIN finance.assistant_run s ON (t.user_id,t.id)=(s.user_id,s.request_id)
 WHERE current_setting('app.user_id',true)=$1 AND t.user_id=$1 AND t.id=$2 AND t.state='pending' AND t.reply IS NULL AND (t.execution_until IS NULL OR t.execution_until<=clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM finance.analyzer_message m WHERE m.user_id=t.user_id AND m.id=t.id)
 AND (s.receipt->>'result') IS NULL AND jsonb_array_length(s.receipt->'calls')=2
 AND s.receipt#>>'{calls,0,state}'='received' AND s.receipt#>>'{calls,0,usage,inputTokens}'='4950' AND s.receipt#>>'{calls,0,usage,outputTokens}'='535'
 AND s.receipt#>>'{calls,1,state}'='failed' AND s.receipt#>>'{calls,1,usage,inputTokens}'='5257' AND s.receipt#>>'{calls,1,usage,outputTokens}'='2400'
 AND s.receipt#>>'{calls,1,code}'='ASSISTANT_RESPONSE_INVALID' AND s.receipt#>>'{calls,1,transport,code}'='BENCH_RESPONSE_INVALID'
 AND s.receipt#>>'{calls,1,transport,responsePhase}'='FINISH' AND s.receipt#>>'{calls,1,transport,finishReason}'='length'`,[old.userId,f.priorRequest]);if(data.rowCount!==1)return deny();
}
export function checkLengthSuccessor(raw:unknown,scope:Scope,old:TargetedPermit,oldHash:string,previousHash:string){
 const f=settledLengthIncident,p=priorFlashIncident;if(old.releaseSha!==f.previousRelease||old.runId!==f.priorRun||old.dataset!=='empty_workspace'||old.userId!==scope.userId||('budgetCohort' in scope&&!cohortFields.every(k=>old[k]===scope[k]))||old.campaignCapRub!=='85.07'||!validUUID(scope.campaignId)||[old.runId,old.campaignId,p.priorRun].includes(scope.campaignId)||!/^[a-f0-9]{40}$/u.test(scope.releaseSha)||(scope.releaseSha===p.previousRelease||scope.releaseSha===f.previousRelease)||!/^(?:0|[1-9]\d?)(?:\.\d{1,2})?$/u.test(scope.campaignCapRub)||rubAmount(scope.campaignCapRub)<=0n||rubAmount(scope.campaignCapRub)>84470000000n||BigInt(p.retainedAtoms)+BigInt(p.previousSpentAtoms)+BigInt(p.probeCeilingAtoms)+BigInt(f.spentAtoms)+rubAmount(scope.campaignCapRub)>100000000000n||!isDeepStrictEqual(raw,{...f,oldPermitSha256:oldHash,priorCertificateHash:previousHash,successor:scope.campaignId,nextSha:scope.releaseSha,capRub:scope.campaignCapRub}))return deny();
}
const completedRelease='9e6b70e32c58b154fd6e673fd62c81b681cd135a';
export function checkCompletedSuccessor(raw:unknown,scope:Scope,parent:TargetedPermit,hash:string,certHash:string){
 const diag10='00f11e74e926e08a2e28a57400e741f8b9461572',again=parent.releaseSha==='664ec89440368aefd6c69d5a6bd90b7b86393687',broad=parent.releaseSha===diag10;
 const third=parent.releaseSha==='172d14d4be84d32994ee8ea7e094db6a9ddfbf5d';
 const fifth=parent.releaseSha==='bddb4bc192f4ebc962803fcb7aee5886d4478530';
 const fourth=parent.releaseSha==='d9cc3ffa957e1065ceaa86bcffd26d14e9591247';
 const sixth=parent.releaseSha==='e3d19f7fd0522607adf72b2bf5c226577b367374';
 if(sixth&&(parent.runId!=='694aeba5-8cf9-4da5-b92e-5374d15c42d6'||scope.campaignCapRub!=='23.30'))return deny();
 const priorCap=sixth?'33.05':fifth?'44.86':fourth?'54.14':third?'64.60':again?'74.06':broad?'79.33':'84.47',cap=sixth?23300000000n:fifth?33050000000n:fourth?44860000000n:third?54140000000n:again?64600000000n:broad?74060000000n:79330000000n,cost=sixth?'9775159648':fifth?'11803758176':fourth?'9279564049':third?'10452655539':again?'9457697714':broad?'5263185927':'5139613274';
 if(![completedRelease,diag10,'664ec89440368aefd6c69d5a6bd90b7b86393687','172d14d4be84d32994ee8ea7e094db6a9ddfbf5d','d9cc3ffa957e1065ceaa86bcffd26d14e9591247','bddb4bc192f4ebc962803fcb7aee5886d4478530','e3d19f7fd0522607adf72b2bf5c226577b367374'].includes(parent.releaseSha)||parent.version!==targetedVersion||parent.dataset!=='empty_workspace'||parent.campaignCapRub!==priorCap||parent.userId!==scope.userId||('budgetCohort' in scope&&!cohortFields.every(k=>parent[k]===scope[k]))||parent.bound.modelVersion!==flashModel||!isDeepStrictEqual(parent.price,flashPrice)||!validUUID(scope.campaignId)||[parent.runId,parent.campaignId,priorFlashIncident.priorRun,settledLengthIncident.priorRun].includes(scope.campaignId)||!/^[a-f0-9]{40}$/u.test(scope.releaseSha)||[parent.releaseSha,completedRelease,priorFlashIncident.previousRelease,settledLengthIncident.previousRelease].includes(scope.releaseSha)||!/^(?:0|[1-9]\d?)(?:\.\d{1,2})?$/u.test(scope.campaignCapRub)||rubAmount(scope.campaignCapRub)<=0n||rubAmount(scope.campaignCapRub)>cap||!isDeepStrictEqual(raw,{version:'cashneuro-completed-successor/1',predecessor:parent.releaseSha,priorRun:parent.runId,spentAtoms:cost,oldPermitSha256:hash,priorCertificateHash:certHash,successor:scope.campaignId,nextSha:scope.releaseSha,capRub:scope.campaignCapRub}))return deny();
}
export async function retainedSlot(db:PoolClient,scope:Scope,requests:TargetedPermit['requests']=[],verifiedDormant?:Set<string>){
 if(!validUUID(scope.campaignId))return deny();
 const raw=await rootFile('agent-retained-liability-'+scope.campaignId+'.json',true);if(!raw)return null;
 const p=priorFlashIncident,oldRaw=await rootFile('agent-targeted-authorization-'+p.priorRun+'.json');
 if(!oldRaw||JSON.parse((await rootFile('paused-'+p.priorRun))!.toString())!==1)return deny();
 const old=parseTargetedPermit(JSON.parse(oldRaw.toString()));
 let cert=JSON.parse(raw.toString()),lengthScope=scope;
 // Only the enumerated deployed, fully reconciled diagnostic predecessors may be
 // traversed, in reverse order. No open-ended or circular grant chain.
 let visited=0;const ids=new Set([scope.campaignId,old.campaignId]);
 while(cert?.version==='cashneuro-completed-successor/1'){
  if(++visited>7||!validUUID(String(cert.priorRun)))return deny();
  const rawParent=await rootFile('agent-targeted-authorization-'+cert.priorRun+'.json');if(!rawParent||JSON.parse((await rootFile('paused-'+cert.priorRun))!.toString())!==1)return deny();
  const parent=parseTargetedPermit(JSON.parse(rawParent.toString())),prior=await rootFile('agent-retained-liability-'+parent.campaignId+'.json');
  if(!prior||parent.runId!==cert.priorRun||ids.has(parent.campaignId)||requests.some(n=>parent.requests.some(o=>o.id===n.id||o.chatId===n.chatId)))return deny();
  ids.add(parent.campaignId);
  checkCompletedSuccessor(cert,lengthScope,parent,nativeHash(rawParent),nativeHash(prior));
  cert=JSON.parse(prior.toString());
  if(parent.releaseSha===completedRelease?cert.version!==settledLengthIncident.version:cert.version!=='cashneuro-completed-successor/1'||cert.predecessor!==(parent.releaseSha==='e3d19f7fd0522607adf72b2bf5c226577b367374'?'bddb4bc192f4ebc962803fcb7aee5886d4478530':parent.releaseSha==='bddb4bc192f4ebc962803fcb7aee5886d4478530'?'d9cc3ffa957e1065ceaa86bcffd26d14e9591247':parent.releaseSha==='d9cc3ffa957e1065ceaa86bcffd26d14e9591247'?'172d14d4be84d32994ee8ea7e094db6a9ddfbf5d':parent.releaseSha==='172d14d4be84d32994ee8ea7e094db6a9ddfbf5d'?'664ec89440368aefd6c69d5a6bd90b7b86393687':parent.releaseSha==='664ec89440368aefd6c69d5a6bd90b7b86393687'?'00f11e74e926e08a2e28a57400e741f8b9461572':completedRelease))return deny();
  lengthScope=parent;
 }
 if(cert?.version===settledLengthIncident.version){
  const f=settledLengthIncident,raw08=await rootFile('agent-targeted-authorization-'+f.priorRun+'.json');
  if(!raw08||JSON.parse((await rootFile('paused-'+f.priorRun))!.toString())!==1)return deny();
  const paid=parseTargetedPermit(JSON.parse(raw08.toString())),priorCert=await rootFile('agent-retained-liability-'+paid.campaignId+'.json');
  if(!priorCert||scope.campaignId===paid.campaignId||old.userId!==scope.userId||scope.campaignId===old.campaignId||requests.some(n=>paid.requests.some(o=>o.id===n.id||o.chatId===n.chatId)))return deny();
  checkRetainedAuthority(JSON.parse(priorCert.toString()),paid,old,nativeHash(oldRaw));
  checkLengthSuccessor(cert,lengthScope,paid,nativeHash(raw08),nativeHash(priorCert));
  await assertSettledLength(db,paid);verifiedDormant?.add(f.priorRequest);
 }else checkRetainedAuthority(cert,scope,old,nativeHash(oldRaw));
 if(requests.some(n=>old.requests.some(o=>o.id===n.id||o.chatId===n.chatId)))return deny();
 const role=(await db.query("SELECT current_database()='finance_staging' AND current_user='finance_api' AS ok")).rows[0];if(!role?.ok)return deny();
 await assertRetainedRows(db,old);return p.priorRequest;
}
