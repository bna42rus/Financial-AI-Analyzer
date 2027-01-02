/** Staging operator sidecar: one bounded stdin document, never a provider
 * transport. DB actions explicitly BEGIN REPEATABLE READ READ ONLY. */
import {Pool} from 'pg';
import {readFile} from 'node:fs/promises';
import {defaultNativeLimits,inspectAgentDataset,proveExistingFixture} from './analyzer-native-agent-inventory.ts';
import {reconcileAgentJob} from './analyzer-native-agent-reconcile.ts';
import {createCloudAssistantModel} from './assistant-transport.ts';
import {assistantRuntimeManifest} from './analyzer-assistant-manifest.ts';
import {nativeParentScope,nativeBudgetCohort,assertNativeParentHeadroom} from './analyzer-native-agent-budget.ts';
import {monthlyPolicy,monthlyBudgetState} from './assistant-monthly.ts';
import {costPolicy} from './analyzer-cost.ts';
import {nativeAgentQuote,parseNativeAgentPermit,nativeHash,nativeAgentVersion,targetedVersion,parseTargetedPermit} from '../../../packages/analyzer/src/agent/native-permit.ts';
import {acceptanceQuestionHash} from '../../../packages/analyzer/src/staging-acceptance-authorization.ts';
import {rubAmount,tokenPrice} from '../../../packages/analyzer/src/cost.ts';
import {loadPublicAcceptanceFixtures} from '../../../scripts/analyzer-v2-coverage.mjs';
import {verifyOfflineAcceptanceEvidence} from '../../../scripts/analyzer-offline-evidence.mjs';
const root=new URL('../../../',import.meta.url),file=await readFile(new URL('tools/financial-agent-native/suites.json',root));
type Cases=Record<string,{id:string;turns:{text:string;expect:string}[]}[]>;const definition=JSON.parse(file.toString()),manifestSha256=nativeHash(file);
const model=createCloudAssistantModel({apiKey:'synthetic-operator-quote-never-dispatch'},async()=>{throw Error('AGENT_QUOTE_NEVER_SENDS');},'assistant',undefined,true);
const bound=model.bound;
const fail=(s:string):never=>{throw Error(s);};
async function input(){const chunks:Buffer[]=[];let size=0;for await(const c of process.stdin){size+=c.length;if(size>18000000)fail('AGENT_INPUT_LIMIT');chunks.push(c);}return JSON.parse(Buffer.concat(chunks).toString());}
async function main(){
 const x=await input(),matrix23=x.package==='matrix-v1',recipe22=x.package==='recipe-v1',format21=x.package==='format-v1',choice20=x.package==='choice-v1',audit19=x.package==='audit-v1',prism18=x.package==='prism-v1',atlas17=x.package==='atlas-v1',calendar16=x.package==='calendar-v1',scope15=x.package==='scope-v1',typed14=x.package==='typed-v1',memory13=x.package==='memory-v1',context12=x.package==='context-v1',independent=x.package==='independent-v1',evidence=x.package==='evidence-v1',authority=x.package==='authority-v1',route=matrix23||recipe22||format21||choice20||audit19||prism18||atlas17||calendar16||scope15||typed14||memory13||context12||independent||evidence||authority||x.package==='route-v1',field=x.package==='field-v1',extra=route?await readFile(new URL(matrix23?'tools/financial-agent-native/matrix23.json':recipe22?'tools/financial-agent-native/recipe22.json':format21?'tools/financial-agent-native/format21.json':choice20?'tools/financial-agent-native/choice20.json':audit19?'tools/financial-agent-native/audit19.json':prism18?'tools/financial-agent-native/prism18.json':atlas17?'tools/financial-agent-native/atlas17.json':calendar16?'tools/financial-agent-native/calendar16.json':scope15?'tools/financial-agent-native/scope15.json':typed14?'tools/financial-agent-native/typed14b.json':memory13?'tools/financial-agent-native/memory13.json':context12?'tools/financial-agent-native/context12.json':independent?'tools/financial-agent-native/independent11.json':evidence?'tools/financial-agent-native/reason10.json':authority?'tools/financial-agent-native/authority09.json':'tools/financial-agent-native/route08.json',root)):field?await readFile(new URL('tools/financial-agent-native/field07.json',root)):null,mode=process.argv[2],suites:Cases=extra?JSON.parse(extra.toString()).datasets:x.package==='advice-v1'?definition.broad:x.package==='smoke-v1'?definition.datasets:fail('AGENT_REGISTERED_SUITE_REQUIRED');if(process.argv.length!==3)fail('AGENT_OPERATOR_ARGUMENT_INVALID');
 if(mode==='web-policy')return {digest:(await (await import('./analyzer-native-agent-grant.ts')).readNativeFreeWeb()).digest,networkRequests:0};
 if(mode==='unit')return {quoteAtoms:String(nativeAgentQuote(1,1,bound,tokenPrice(x.price)))};
 if(mode==='evidence'){verifyOfflineAcceptanceEvidence(await loadPublicAcceptanceFixtures(),x.evidence,x.sha);return {verified:true,planned:x.evidence.planned};}
 if(mode==='manifest'){const rows=Object.fromEntries(Object.entries(suites).map(([k,cs])=>[k,{scenarios:cs.length,turns:cs.flatMap(c=>c.turns).length}]));
  return {version:nativeAgentVersion,manifestSha256,...(extra?{questionCorpusSha256:nativeHash(extra)}:{}),rows,bound,...(x.runtime?{sourceSha256:(await assistantRuntimeManifest()).sourceSha256}:{})};}
 if(mode==='draft'||mode==='targeted-draft'){
  const diag=mode==='targeted-draft';if(route&&(!diag||x.campaignCapRub!== (matrix23?'50.00':recipe22?'32.00':format21?'32.00':choice20?'26.50':audit19?'40.00':prism18||atlas17||calendar16?'45.00':typed14||memory13?'90.00':context12?'45.00':evidence?'42.00':'60.00')||x.slots!==3||x.webPolicySha256||(scope15||calendar16||atlas17)&&x.dataset!=='credit_ledger'||recipe22&&x.dataset!=='goal_history'||(recipe22||format21||choice20||audit19||prism18)&&!['credit_ledger','goal_history'].includes(x.dataset)||(x.dataset==='empty_workspace'||(typed14||memory13||context12||independent)&&x.dataset==='goal_history')))return fail('AGENT_ROUTE_SCOPE_DENIED');if(field&&(!diag||x.campaignCapRub!=='18.35'||x.slots!==2||x.webPolicySha256||x.dataset==='empty_workspace'))return fail('AGENT_FIELD_SCOPE_DENIED');if(diag&&!(route||field||x.package==='smoke-v1'||x.package==='advice-v1'&&rubAmount(x.campaignCapRub)<=74060000000n&&!x.webPolicySha256))return fail('AGENT_TARGETED_SUITE_REQUIRED');
  const all=suites[x.dataset]??fail('AGENT_REGISTERED_SUITE_REQUIRED');const cs=all.filter(c=>x.ids?.includes(c.id));if(!cs.length||!Array.isArray(x.ids)||x.ids.length!==cs.length||!Array.isArray(x.chats)||cs.length!==x.chats.length)return fail('AGENT_REGISTERED_SUITE_REQUIRED');
  const req=cs.flatMap((c,i)=>c.turns.map((t,j)=>({id:x.chats[i].ids[j],chatId:x.chats[i].id,chatEpoch:x.chats[i].epoch,questionSha256:acceptanceQuestionHash(t.text),publicResearch:!!x.webPolicySha256&&t.expect==='source_or_explicit_limitation'})));
  const webPolicySha256=req.some(r=>r.publicResearch)?x.webPolicySha256:null,policy={...defaultNativeLimits(x.slots),maxExternalRequests:webPolicySha256?2:0},price=tokenPrice(x.price),quoteAtoms=String(nativeAgentQuote(req.length,x.slots,bound,price));
  return (diag?parseTargetedPermit:parseNativeAgentPermit)({version:diag?targetedVersion:nativeAgentVersion,runId:x.runId,parentScope:x.fixture.parentScope,budgetCohort:x.fixture.budgetCohort,webPolicySha256,campaignId:x.campaignId,campaignStartsAt:x.campaignStartsAt,campaignExpiresAt:x.campaignExpiresAt,campaignCapRub:x.campaignCapRub,userId:x.userId,dataset:x.dataset,releaseSha:x.sha,sourceSha256:x.source,manifestSha256,[diag?'targetedSha256':'offlineSha256']:x.evidenceHash,
    generation:x.fixture.generation,dataRevision:x.fixture.dataRevision,globalRevision:x.fixture.globalRevision,sealSha256:x.fixture.sealSha256,policy,bound,price,quoteAtoms,capRub:x.capRub,startsAt:x.startsAt,expiresAt:x.expiresAt,requests:req});
 }
 if(!['preflight','report','targeted-report','retained-prior-check','settled-length-check','renew'].includes(mode??''))return fail('AGENT_OPERATOR_ARGUMENT_INVALID');
 const url=new URL(x.dsn);
 if(!['postgres:','postgresql:'].includes(url.protocol)||!['127.0.0.1','localhost'].includes(url.hostname)||url.port!=='5411'||url.username!=='finance_api'||url.pathname!=='/finance_staging'||url.search||url.hash)return fail('AGENT_LOCAL_STAGING_DATABASE_REQUIRED');
 const pool=new Pool({connectionString:url.href,max:1,connectionTimeoutMillis:3000,options:'-c default_transaction_read_only=on -c statement_timeout=10000'});
 const db=await pool.connect();try{
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');await db.query("SELECT set_config('app.user_id',$1,true)",[x.userId]);
  let result;
  if(mode==='settled-length-check'){
   const {priorFlashIncident:p,settledLengthIncident:f,assertRetainedRows,assertSettledLength}=await import('./analyzer-targeted-retained-liability.ts');
   const old=parseTargetedPermit(x.previousPermit),paid=parseTargetedPermit(x.permit);
   if(x.package!=='smoke-v1'||paid.userId!==x.userId||old.userId!==x.userId||old.releaseSha!==p.previousRelease||old.runId!==p.priorRun||old.manifestSha256!==manifestSha256||paid.manifestSha256!==manifestSha256)return fail('AGENT_RETAINED_SCOPE_DENIED');
   await assertRetainedRows(db,old);await assertSettledLength(db,paid);
   if((await db.query(`SELECT 1 WHERE EXISTS(SELECT 1 FROM commerce.ai_cost_reservation WHERE user_id=$1 AND state IN ('unknown','reserved') AND NOT(request_id=$2 AND step='agent_0')) OR EXISTS(SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND state='pending' AND id NOT IN ($2,$3))`,[x.userId,p.priorRequest,f.priorRequest])).rowCount)return fail('AGENT_ADDITIONAL_OPEN_LIABILITY');
   return {held:p.retainedAtoms,settled:f.spentAtoms};
  }
  if(mode==='retained-prior-check'){
   const {priorFlashIncident:p,assertRetainedRows}=await import('./analyzer-targeted-retained-liability.ts');
   const old=parseTargetedPermit(x.permit);
   if(x.package!=='smoke-v1'||old.userId!==x.userId||old.dataset!=='empty_workspace'||old.releaseSha!==p.previousRelease||old.runId!==p.priorRun||old.manifestSha256!==manifestSha256||!old.requests.some(r=>r.id===p.priorRequest))return fail('AGENT_RETAINED_SCOPE_DENIED');
   await assertRetainedRows(db,old);
   if((await db.query(`SELECT 1 WHERE EXISTS(SELECT 1 FROM commerce.ai_cost_reservation WHERE user_id=$1 AND state IN ('unknown','reserved') AND NOT(request_id=$2 AND step='agent_0')) OR EXISTS(SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND state='pending' AND id<>$2)`,[x.userId,p.priorRequest])).rowCount)return fail('AGENT_ADDITIONAL_OPEN_LIABILITY');
   return {expiredUnknownLiability:p.retainedAtoms};
  }
  if(mode==='renew'){
   const {readAcceptanceSeal}=await import('./analyzer-acceptance-seal.ts');const old=await readAcceptanceSeal(x.dataset,x.userId);if(!old)return fail('AGENT_EXISTING_SEAL_REQUIRED');
   return {oldHash:old.snapshotSha256,fresh:await proveExistingFixture(db,x.userId,x.dataset,x.source,old)};
  }
  if(mode==='report'||mode==='targeted-report'){
   const a=(mode==='targeted-report'?parseTargetedPermit:parseNativeAgentPermit)(x.permit);if(a.userId!==x.userId||a.manifestSha256!==manifestSha256)return fail('AGENT_BATCH_CHANGED');
   result=await reconcileAgentJob(db,a);
   if(matrix23&&mode==='targeted-report'&&a.campaignCapRub==='50.00'){
    const cases=suites[a.dataset]??[],texts=new Map(cases.flatMap(c=>c.turns.map(t=>[acceptanceQuestionHash(t.text),t.text] as const)));
    if(a.requests.every(r=>texts.has(r.questionSha256))){
     const {matrixActionSummary}=await import('./analyzer-matrix-evidence.ts');
     const rows=(await db.query('SELECT request_id,receipt->\'calls\' AS calls FROM finance.assistant_run WHERE user_id=$1 AND request_id=ANY($2::uuid[])',[a.userId,a.requests.map(r=>r.id)])).rows;
     for(const rr of result.results){const grant=a.requests.find(r=>r.id===rr.id);if(rr.state==='reconciled'&&grant){const source=rows.find(v=>v.request_id===rr.id);Object.assign(rr,{observedActions:matrixActionSummary(source?.calls,texts.get(grant.questionSha256)!)});}}
    }
   }
  }else{
   const cs=suites[x.dataset];if(!cs)return fail('AGENT_REGISTERED_SUITE_REQUIRED');
   const selected=x.ids||x.remainingIds?cs.filter(c=>(x.ids??x.remainingIds).includes(c.id)):cs;
   if(!selected.length||x.ids&&x.ids.length!==selected.length)return fail('AGENT_REGISTERED_SUITE_REQUIRED');
   let existing=0;if(x.chatIds){if(!Array.isArray(x.chatIds)||x.chatIds.length!==selected.length||new Set(x.chatIds).size!==x.chatIds.length)return fail('AGENT_REGISTERED_CHAT_REQUIRED');
    existing=(await db.query('SELECT c.id FROM finance.analyzer_chat c WHERE c.user_id=$1 AND c.id=ANY($2::uuid[]) AND NOT EXISTS(SELECT 1 FROM finance.analyzer_message m WHERE (m.user_id,m.chat_id)=(c.user_id,c.id))',[x.userId,x.chatIds])).rowCount??0;
    const total=(await db.query('SELECT count(*)::int n FROM finance.analyzer_chat WHERE user_id=$1 AND id=ANY($2::uuid[])',[x.userId,x.chatIds])).rows[0].n;if(total!==existing)return fail('AGENT_FRESH_SYNTHETIC_CHAT_REQUIRED');
   }
   const n=selected.flatMap(c=>c.turns).length,price=tokenPrice(x.price),quote=nativeAgentQuote(x.ids?n:Math.max(...cs.map(c=>c.turns.length)),x.slots,bound,price);
   let terminalId:string|null=null;const dormant=new Set<string>();
   if(x.retainedCampaign){
    if(mode!=='preflight'||x.dataset!=='empty_workspace'||!['smoke-v1','advice-v1'].includes(x.package))return fail('AGENT_RETAINED_SCOPE_DENIED');
    const {releaseSha}=await (await import('./analyzer-native-agent-grant.ts')).releaseAgentIdentity();
    terminalId=await (await import('./analyzer-targeted-retained-liability.ts')).retainedSlot(db,{campaignId:x.retainedCampaign,userId:x.userId,releaseSha,campaignCapRub:x.capRub},[],dormant);
    if(!terminalId)return fail('AGENT_RETAINED_SCOPE_DENIED');
   }
   result=await inspectAgentDataset(db,x.userId,x.dataset,x.source,selected.length-existing,n,quote,undefined,terminalId,[...dormant],(matrix23||recipe22||format21||choice20||audit19||prism18)&&x.dataset==='goal_history'?'prism-december-2026':undefined);
   const monthly=monthlyPolicy(costPolicy(x.cost),x.monthly,new Date()),budget=await monthlyBudgetState(db,monthly);
   await assertNativeParentHeadroom(db,monthly,quote);
   const booked=(await db.query(`SELECT coalesce(sum(spent_atoms+reserved_atoms),0)::text AS n FROM commerce.ai_user_budget WHERE user_id=$1 AND anchor_at=$2 AND period_start=$2`,[x.userId,monthly.projectPeriodStart])).rows[0].n;
   if(result.customerCapMinor!=null&&BigInt(booked)+quote>BigInt(result.customerCapMinor)*10000000n||budget.remainingAtoms!=null&&quote>BigInt(budget.remainingAtoms))fail('AGENT_AVAILABLE_MONEY_INSUFFICIENT');
   const remaining=[BigInt(result.availableAtoms),...(budget.remainingAtoms===null?[]:[BigInt(budget.remainingAtoms)]),...(result.customerCapMinor==null?[]:[BigInt(result.customerCapMinor)*10000000n-BigInt(booked)])].reduce((a,b)=>a<b?a:b);
   const codeBound=rubAmount(x.capRub)>=quote;return {...result,availableAtoms:String(remaining),parentScope:nativeParentScope(monthly),budgetCohort:nativeBudgetCohort(monthly),quoteAtoms:String(quote),capFits:codeBound,hasFiniteProjectCap:budget.limitAtoms!==null,hasFiniteOwnerCommandCap:true,tariff:price.version};
  }
  return result;
 }finally{try{await db.query('ROLLBACK');}finally{db.release();await pool.end();}}
}
try{console.log(JSON.stringify(await main()));}catch(e){const s=e instanceof Error?e.message:'';console.error(/^[A-Z][A-Z_0-9]{2,75}$/u.test(s)?s:'AGENT_OPERATOR_READ_FAILED');process.exitCode=2;}
