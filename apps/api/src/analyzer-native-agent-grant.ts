import {constants} from 'node:fs';
import {lstat,open,readFile,realpath} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import type {PoolClient} from 'pg';
import type {AssistantProvider} from './analyzer-assistant-provider.ts';
import {acceptanceSealDirectory} from './analyzer-acceptance-seal.ts';
import {parseWebConfig,type WebConfig} from './analyzer-agent-web.ts';
import {nativeParentScope,nativeBudgetCohort,nativeProjectPrefix,assertNativeParentHeadroom} from './analyzer-native-agent-budget.ts';
import {costPolicy} from './analyzer-cost.ts';
import {parseNativeAgentPermit,assertNativeAgentRequest,nativeRequestPolicy,nativeHash,denyNative,targetedVersion,parseTargetedPermit,type AgentSpendScope} from '../../../packages/analyzer/src/agent/native-permit.ts';
import type {AgentLimits} from '../../../packages/analyzer/src/agent/limits.ts';
export type NativeGrant={permit:AgentSpendScope;binding:string;archive?:'prism-december-2026'};
export type NativeAgentAuthority={releaseSha:string;sourceSha256:string;manifestSha256:string;now:()=>Date;read:(id:string)=>Promise<NativeGrant|undefined>;
 freeWeb?:()=>Promise<{digest:string;config:WebConfig}>;synthetic:(db:PoolClient,user:string,a:AgentSpendScope,archive?:NativeGrant['archive'])=>Promise<boolean>};
const granted=new WeakMap<AssistantProvider,Readonly<AgentLimits>>();
const retainedCandidates=new WeakMap<AssistantProvider,import('../../../packages/analyzer/src/agent/native-permit.ts').TargetedPermit>();
// Minted server-side only by the internal staging provider below, never a request field.
export async function targetedRetainedForDispatch(db:PoolClient,p:AssistantProvider,user:string,id:string){
 const a=retainedCandidates.get(p);if(!a)return null;
 if(a.userId!==user||!a.requests.some(r=>r.id===id))return denyNative();
 return (await import('./analyzer-targeted-retained-liability.ts')).retainedSlot(db,a,a.requests);
}
export const nativeAgentGrant=(p:AssistantProvider|undefined)=>p&&granted.get(p);
const research=new WeakMap<AssistantProvider,WebConfig>(),checked=new WeakMap<AssistantProvider,(db:PoolClient)=>Promise<void>>();
export const nativeWebFor=(p:AssistantProvider|undefined)=>p&&research.get(p);
export const nativeToolCheck=(p:AssistantProvider|undefined,db:PoolClient)=>p&&checked.get(p)?.(db);
export async function readNativeFreeWeb(){
 const dir=acceptanceSealDirectory;for(const p of ['/etc',dir]){const s=await lstat(p);if(!s.isDirectory()||s.uid!==0||(s.mode&0o022))return denyNative();}
 const fd=await open(dir+'/agent-public-web.json',constants.O_RDONLY|constants.O_NONBLOCK|constants.O_NOFOLLOW);
 try{const s=await fd.stat();if(!s.isFile()||s.uid!==0||(s.mode&0o022)||s.nlink!==1||s.size<1||s.size>16384)return denyNative();
  const raw=await fd.readFile();if(raw.length!==s.size)return denyNative();const v=JSON.parse(raw.toString('utf8')),n=Date.now(),end=Date.parse(v.expiresAt);
  if(!v||Object.keys(v).sort().join(' ')!=='config expiresAt fee version'||v.version!=='cashneuro-native-free-web/1'||v.fee!=='operator_verified_zero_external_charge'||!Number.isFinite(end)||end<=n||end-n>31*86400000)return denyNative();
  return {digest:nativeHash(raw),config:parseWebConfig(v.config)};
 }finally{await fd.close();}
}
async function readScopedFile(run:string,diagnostic:boolean):Promise<NativeGrant|undefined>{
 if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(run))return denyNative();
 const dir=acceptanceSealDirectory;let fd;
 try{fd=await open(dir+(diagnostic?'/agent-targeted-authorization-':'/agent-authorization-')+run+'.json',constants.O_RDONLY|constants.O_NONBLOCK|constants.O_NOFOLLOW);}
 catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return undefined;throw e;}
 try{
  for(const name of ['/etc',dir]){const s=await lstat(name);if(!s.isDirectory()||s.uid!==0||(s.mode&0o022))return denyNative();}
  try{await lstat(dir+'/paused-'+run);return denyNative();}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  const s=await fd.stat();if(!s.isFile()||s.uid!==0||(s.mode&0o022)||s.nlink!==1||s.size<1||s.size>32768)return denyNative();
  const raw=await fd.readFile();if(raw.length!==s.size)return denyNative();
  const permit=(diagnostic?parseTargetedPermit:parseNativeAgentPermit)(JSON.parse(raw.toString('utf8')));if(permit.runId!==run)return denyNative();const archive=permit.version===targetedVersion?await (await import('./analyzer-targeted-proof.ts')).verifyTargetedFile(permit):undefined;return {permit,binding:nativeHash(raw),...(archive?{archive}:{})};
 }finally{await fd.close();}
}
export const readNativeAgentPermit=(run:string)=>readScopedFile(run,false);
export const readTargetedPermit=(run:string)=>readScopedFile(run,true);
export async function releaseAgentIdentity(){
 const root=await realpath(fileURLToPath(new URL('../../../',import.meta.url)));const m=/^\/srv\/cashneuro\/staging\/backend-releases\/([a-f0-9]{40})$/u.exec(root);if(!m)return denyNative();
 return {releaseSha:m[1]!,manifestSha256:nativeHash(await readFile(root+'/tools/financial-agent-native/suites.json'))};
}
/** Called only by server-installed authority from authenticated staging Next.
 * Produces a separate, exact, bounded project in the existing user ledger. */
export async function bindNativeAgent(parent:AssistantProvider,db:PoolClient,userId:string,run:string,body:unknown,authority:NativeAgentAuthority,targeted=false){
 const initial=await authority.read(run);if(!initial)return denyNative();const a=(targeted?parseTargetedPermit:parseNativeAgentPermit)(initial.permit);if(a.runId!==run)return denyNative();
 const parentPolicy=parent.policy,baseAnchor=parent.diagnosticCustomerAnchor??parentPolicy.projectPeriodStart;
 if(a.parentScope!==nativeParentScope(parentPolicy)||a.budgetCohort!==nativeBudgetCohort(parentPolicy))return denyNative();
 const id=(body as {id:string}).id,requestPolicy=Object.freeze(nativeRequestPolicy(a,id));let web:WebConfig|undefined;
 const authorities=async()=>{
  const current=await authority.read(run);if(!current||current.binding!==initial.binding||current.archive!==initial.archive||!isDeepStrictEqual(a,current.permit))return denyNative();
  assertNativeAgentRequest(a,{...authority,now:authority.now(),userId,body,bound:parent.forNextRequest().bound,price:parent.policy.price});
  if(requestPolicy.maxExternalRequests){const w=await authority.freeWeb?.();if(!w||w.digest!==a.webPolicySha256)return denyNative();web=parseWebConfig(w.config);}
  if(!isDeepStrictEqual(parent.policy,parentPolicy))return denyNative();
 };
 const verify=async(conn:PoolClient)=>{await authorities();if(!await authority.synthetic(conn,userId,a,targeted?initial.archive:undefined))return denyNative();
  const w=(await conn.query('SELECT w.generation,w.revision::text rev,c.epoch,coalesce(g.revision,0)::text AS gr FROM finance.workspace w JOIN finance.active_analyzer_chat c ON c.user_id=w.user_id LEFT JOIN finance.analyzer_globals g ON g.user_id=w.user_id AND g.generation=w.generation WHERE w.user_id=$1 AND c.id=$2',[userId,(body as {chatId:string}).chatId])).rows[0];
  if(!w||w.generation!==a.generation||w.rev!==a.dataRevision||w.epoch!==(body as {chatEpoch:string}).chatEpoch||String(a.globalRevision)!==w.gr)return denyNative();
 };
 await verify(db);
 // All child runs (and all datasets) reserve against ONE bounded campaign row.
 const policy=costPolicy({projectId:nativeProjectPrefix(a.budgetCohort)+(targeted?'d/':'')+a.campaignId,projectPeriodStart:a.campaignStartsAt,projectPeriodEnd:a.campaignExpiresAt,projectLimitRub:a.campaignCapRub,price:a.price,...(parentPolicy.sharedCustomerMonthlyCost?{sharedCustomerMonthlyCost:parentPolicy.sharedCustomerMonthlyCost}:{})});
 const child:AssistantProvider=Object.freeze({...parent,policy,weakRecovery:true,diagnosticCustomerAnchor:baseAnchor,readiness:Object.freeze({weak:parent.readiness?.weak??'ready',strong:'disabled' as const}),
  binding:{provider:parent.binding,nativeAgent:a.version,approval:initial.binding,run:a.runId,campaign:a.campaignId,project:policy.projectId},forAcceptanceRequest:undefined,forDiagnosticRequest:undefined,forTargetedRequest:undefined,strongForNextRequest:()=>undefined,
  async prepareDispatch(conn:PoolClient,p=policy,parallel=false){if(!parallel||!isDeepStrictEqual(p,policy))return denyNative();await verify(conn);await parent.prepareDispatch?.(conn,parentPolicy,true);await parent.prepareDispatch?.(conn,policy,true);},
  async authorizeDispatch(conn:PoolClient,p=policy,parallel=false){
   if(!parallel||!isDeepStrictEqual(p,policy))return denyNative();await verify(conn);
   const id=(body as {id:string}).id;
   const rows=(await conn.query(`SELECT c.step,c.state,c.user_id,r.provider FROM commerce.ai_cost_reservation c JOIN commerce.analyzer_request r USING(user_id,request_id,step)
     WHERE c.project_id=$1 AND c.request_id=$2 ORDER BY c.step`,[policy.projectId,id])).rows;
   if(!rows.length||rows.length>a.policy.maxModelCalls||rows.some((r,i)=>r.step!=='agent_'+i||r.user_id!==userId||r.provider!=='cashneuro-agent/1'||r.state!==(i===rows.length-1?'reserved':'settled')))return denyNative();
   await parent.authorizeDispatch(conn,policy,true);await assertNativeParentHeadroom(conn,parentPolicy);
  }});
 if(targeted&&a.version===targetedVersion&&a.dataset==='empty_workspace'&&parent.environment==='staging'&&authority.read===readTargetedPermit)retainedCandidates.set(child,a);
 granted.set(child,requestPolicy);checked.set(child,authorities);if(web)research.set(child,web);return child;
}
