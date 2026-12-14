/** Root-only synthetic pilot; spends only through the existing Staging ledger. */
import {Pool} from 'pg';
import {isDeepStrictEqual} from 'node:util';
import {runConnectedTurn,connectedCases,connectedRetestCases,verifyConnectedRetest,connectedCompletionPlan,connectedDepositRepairs,connectedDepositRepairPlan,connectedDepositAnswerId,pilotAttemptId} from './analyzer-next-connected-pilot.ts';
import {randomUUID,createHash} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {createStagingAssistantProvider,AssistantModelAdmissionError} from './analyzer-assistant-provider.ts';
import {withAssistantJournal,readAssistantPrivateFile,checkedAssistantReceipt} from './assistant-journal.ts';
import type {AssistantAccounting} from './assistant-journal.ts';
import {assistantRequestFingerprint} from './assistant-workflow.ts';
import type {RunReceipt,AssistantRequest,AssistantModel,AssistantJournal,CallReceipt} from './assistant-workflow.ts';
import {createCloudAssistantModel} from './assistant-transport.ts';
import {pilotModelCall} from './analyzer-next-pilot-call.ts';
import {prepareReviewRefresh,reviewRefreshBudgetIds,seedRefreshedUnderstanding} from './analyzer-next-review-refresh.ts';
import {firstReviewRetry} from './analyzer-next-review-retry.ts';
import {runReviewPilotTurn,reviewPilotCandidate,reviewPilotDiagnostic} from './analyzer-next-review-pilot.ts';
import type {AdditionalCase} from '../../../packages/analyzer/src/next/additional-pilot.ts';
import {reserveAssistantCall,settleAssistantCall} from './assistant-db-accounting.ts';
import {prepareMonthlyDispatch} from './assistant-monthly.ts';
import {reserveCost,settleCost} from './analyzer-cost.ts';
import {emptyConversation} from '../../../packages/analyzer/src/assistant-conversation.ts';
import {rubAmount,tokenCost} from '../../../packages/analyzer/src/cost.ts';
import {parseUnderstanding,PrototypeSession,workflowPrototypeVersion} from '../../../packages/analyzer/src/next/workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {prepareTask,taskProjection} from '../../../packages/analyzer/src/next/tasks.ts';
import {parseIntent} from '../../../packages/analyzer/src/next/intent.ts';
import {pilotSchema,pilotPrompt} from '../../../packages/analyzer/src/next/pilot.ts';
import {createPilotSuite,pilotIntentDiagnostic,screenReadReferenceMatches,screenReadPeriodMatches} from './analyzer-next-pilot-suite.ts';
import type {PairedScreenCase} from './analyzer-next-pilot-suite.ts';
import {savingsPilotPlan} from './analyzer-next-savings-pilot.ts';
import {loansPilotPlan} from './analyzer-next-loans-pilot.ts';
import {deliveryCases,deliveryPilotPlan,runDeliveryTurn} from './analyzer-next-delivery-pilot.ts';
import {assessGap,gapDate,gapFixture,ledgerProbeCases} from './analyzer-next-gap-pilot.ts';
import {catalogueCases,cataloguePilotPlan} from './analyzer-next-catalogue-pilot.ts';
import {stressAmountWave,stressExecutionCases,stressFinalWave,stressLocalCategoryCase,stressPaidCases,stressRemainingWave,stressRepairCases} from './analyzer-next-stress-cases.ts';
import {nextUnderstandingCall} from './analyzer-next-understanding.ts';
import {admitStrongPilot,strongPilotCatalogInspector,strongPilotUnderstanding} from './analyzer-next-strong-pilot.ts';
import {nextReviewCall} from './analyzer-next-review.ts';
import {nextCallFingerprint,nextModelCall} from './analyzer-next-model-call.ts';
import {scope,catalog,rows} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {scriptedAdditionalReplies} from '../../../packages/analyzer/test/fixtures/next-additional-replies.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import {calculateWidget,parseWidget} from '../../../packages/finance-core/src/overview.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
import {stagingDatabase} from './runtime-key.ts';
const rub=(n:bigint|string)=>{const v=BigInt(n);return `${v/1000000000n}.${(v%1000000000n).toString().padStart(9,'0')}`;};
async function main(){
 const mode=process.argv.slice(2).join(' '),replayOnly=mode==='--replay-only';
 if(process.getuid?.()!==0||!['--live','--replay-only'].includes(mode))throw Error('PILOT_ROOT_LIVE_REQUIRED');
 let input='';for await(const chunk of process.stdin){input+=chunk.toString();if(input.length>262144)throw Error('PILOT_INPUT_TOO_LARGE');}
 const cfg=JSON.parse(input);
 if(cfg.gapRecheck===true&&cfg.suite!=='gaps')throw Error('PILOT_GAP_RECHECK_INVALID');
 if(cfg.gapProbe===true&&cfg.gapRecheck!==true)throw Error('PILOT_GAP_PROBE_INVALID');
 const suite=createPilotSuite(cfg.suite,catalog,cfg.gapBatch,cfg.gapRecheck===true,cfg.screenBatch);
 const strongConnect=suite.name==='strong-connect',strongScreen=suite.name==='strong-screen';
 const usesStrongModel=strongConnect||strongScreen&&suite.cases.some(scenario=>'screenRole'in scenario&&scenario.screenRole==='strong');
 if(!strongScreen&&cfg.screenBatch!=null)throw Error('STRONG_SCREEN_BATCH_INVALID');
 if((strongConnect||strongScreen)&&(cfg.resume||cfg.gapBatch!==null&&cfg.gapBatch!==undefined||cfg.gapRecheck||cfg.gapProbe||
    cfg.retryFirstRejected||cfg.refreshRejectedReview||cfg.retestConnected||cfg.completeConnected||cfg.repairConnected||
    cfg.stressRepair||cfg.stressWave||cfg.resumeUnbilledBankReview))throw Error('STRONG_CONNECT_ARGUMENTS_INVALID');
 const gaps=suite.gapCases??null;
 const ordinaryCases=suite.name==='connected'||suite.name==='savings'||suite.name==='loans'?suite.cases:null;
 const measuredCases=suite.name==='delivery'?deliveryCases:suite.name==='catalogue'?catalogueCases:suite.name==='stress'?stressExecutionCases:gaps;
 const delivery=measuredCases!==null,reviewPilot=suite.name==='review'||suite.name==='acceptance'||ordinaryCases!==null||delivery;
 const stressRepair=cfg.stressRepair===true;
 if(stressRepair&&suite.name!=='stress')throw Error('PILOT_STRESS_REPAIR_REQUIRED');
 if(cfg.stressWave!=null&&(!['amounts','remaining','final'].includes(cfg.stressWave)||!stressRepair||replayOnly&&cfg.stressWave!=='final'))throw Error('PILOT_STRESS_WAVE_INVALID');
 const stressWave=cfg.stressWave==='amounts'?stressAmountWave:null;
 const stressFinal=cfg.stressWave==='final'?stressFinalWave:null;
 const stressRemaining=cfg.stressWave==='remaining'||stressFinal?stressRemainingWave:null;
 const stressTarget=stressFinal??stressRemaining;
 const resumeUnbilledBankReview=cfg.resumeUnbilledBankReview===true;
 if(resumeUnbilledBankReview&&cfg.stressWave!=='remaining')throw Error('PILOT_BANK_REVIEW_RESUME_DENIED');
 const replayReconciledBank=resumeUnbilledBankReview||!!stressFinal;
 const retest=cfg.retestConnected===true,complete=cfg.completeConnected===true,repair=cfg.repairConnected===true;
 const resumedModeCount=Number(retest)+Number(complete)+Number(repair);
 if(resumedModeCount&&(resumedModeCount!==1||replayOnly&&!repair||suite.name!=='connected'||cfg.refreshRejectedReview||cfg.retryFirstRejected||
     cfg.directory!=='/var/lib/cashneuro/analyzer-next-pilot/b90a896b41061f2ddf0526f9588a37107874c1d6')){
  throw Error('CONNECTED_RETEST_REQUIRES_ORIGINAL_RUN');
 }
 const limitRub=complete||repair?'8':retest?'7':cfg.gapProbe===true?'4':suite.limitRub;
 if(!/^\/srv\/cashneuro\/staging\/backend-releases\/[a-f0-9]{40}\/apps\/api$/.test(cfg.activeApi)||!/^\/var\/lib\/cashneuro\/analyzer-next-pilot\/[a-f0-9]{40}$/.test(cfg.directory))throw Error('PILOT_PATH_INVALID');
 stagingDatabase('staging',cfg.databaseUrl);
 const dbUrl=new URL(cfg.databaseUrl);if(dbUrl.username!=='finance_api'||dbUrl.pathname!=='/finance_staging'||typeof cfg.userId!=='string'||!cfg.userId)throw Error('PILOT_DATABASE_DENIED');
 const active=await import(pathToFileURL(join(cfg.activeApi,'src/analyzer-assistant-manifest.ts')).href);const expected=await active.assistantRuntimeManifest();
 const pool=new Pool({connectionString:cfg.databaseUrl,max:2});
 try{
  const inspectModel=usesStrongModel?strongPilotCatalogInspector(failure=>console.log('STRONG_CATALOG_NETWORK '+JSON.stringify(failure))):undefined;
  const provider=await createStagingAssistantProvider(pool,cfg.settings,fetch,expected.sourceSha256,undefined,inspectModel);
  console.log('MODEL_ADMISSION '+JSON.stringify((provider.binding as {modelAdmission:unknown}).modelAdmission));
  if(!provider.costPeriod||!provider.allowed(cfg.email))throw Error('PILOT_MONTHLY_ACCOUNT_DENIED');
  const strong=usesStrongModel?await admitStrongPilot({apiKey:cfg.settings.apiKey},fetch,inspectModel):null;
  if(strong)console.log('STRONG_ADMISSION '+JSON.stringify({profile:strong.profile.version,model:strong.metadata.model,
   price:strong.profile.price,bound:strong.model.bound,catalogHttpCalls:strong.metadata.catalogHttpCalls}));
  const manifestPath=join(cfg.directory,'run.json'),accountBinding=createHash('sha256').update(cfg.userId+':'+provider.policy.projectId).digest('hex');let manifest:any;
  try{manifest=await readAssistantPrivateFile(manifestPath);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT'||resumedModeCount||stressRepair)throw e;
   const {writeFile}=await import('node:fs/promises');manifest={version:suite.version,accountBinding,ids:suite.cases.map(()=>randomUUID()),...(suite.caseSignature?{caseSignature:suite.caseSignature}:{})};await writeFile(manifestPath,JSON.stringify(manifest)+'\n',{flag:'wx',mode:0o600});}
  if(manifest.version!==suite.version||manifest.accountBinding!==accountBinding||manifest.caseSignature!==suite.caseSignature||!Array.isArray(manifest.ids)||manifest.ids.length!==suite.cases.length||new Set(manifest.ids).size!==suite.cases.length||manifest.ids.some((v:unknown)=>typeof v!=='string'||!/^[-a-f0-9]{36}$/.test(v)))throw Error('PILOT_MANIFEST_INVALID');
  let budgetIds=[...manifest.ids];
  const retests=suite.name==='connected'?connectedRetestCases(manifest.ids):[];
  const retestByIndex=new Map(retests.map(entry=>[entry.index,entry]));
  budgetIds.push(...retests.map(entry=>entry.id));
  const depositRepairs=suite.name==='connected'?connectedDepositRepairs(manifest.ids):[];
  budgetIds.push(...depositRepairs.map(entry=>entry.id));
  const stressAttempts=new Map<number,string>();
  let unbilledBankAttempt:string|undefined;
  if(suite.name==='stress')for(const [index,scenario] of stressPaidCases.entries()){
   if(!stressRepairCases.has(scenario.id)&&!stressAmountWave.has(scenario.id)&&
      !(stressRemaining?.has(scenario.id)&&scenario.id!=='model-dialog-D02-4'))continue;
   const first=pilotAttemptId(manifest.ids[index],'cashneuro-analyzer-stress-review-repair/1');
   if(stressRemaining&&scenario.id==='model-single-bank'){
    budgetIds.push(first);
    const second=pilotAttemptId(manifest.ids[index],'cashneuro-analyzer-stress-review-repair/2');
    if(replayReconciledBank){budgetIds.push(second);unbilledBankAttempt=second;}
    stressAttempts.set(index,replayReconciledBank?pilotAttemptId(manifest.ids[index],'cashneuro-analyzer-stress-review-repair/3'):second);
   }else if(stressFinal?.has(scenario.id)){
    budgetIds.push(first);
    const second=pilotAttemptId(manifest.ids[index],'cashneuro-analyzer-stress-review-repair/2');
    if(scenario.id===stressLocalCategoryCase){
     budgetIds.push(second);
     stressAttempts.set(index,pilotAttemptId(manifest.ids[index],'cashneuro-analyzer-stress-local-category/1'));
    }else stressAttempts.set(index,second);
   }else stressAttempts.set(index,first);
  }
  budgetIds.push(...stressAttempts.values());
  if(suite.name==='connected')budgetIds.push(connectedDepositAnswerId(manifest.ids));
  const localPlan=suite.name==='savings'?savingsPilotPlan(manifest.ids,cfg.resume===true,replayOnly):
   suite.name==='loans'?loansPilotPlan(manifest.ids):suite.name==='delivery'?deliveryPilotPlan(manifest.ids,replayOnly):
   suite.name==='catalogue'?cataloguePilotPlan(manifest.ids,replayOnly):null;
  if(localPlan)budgetIds=[...new Set([...budgetIds,...localPlan.map(entry=>entry.requestId)])];
  if(resumedModeCount&&new Set(budgetIds).size!==budgetIds.length)throw Error('PILOT_MANIFEST_INVALID');
  if(cfg.retryFirstRejected){
   if(suite.name!=='review')throw Error('PILOT_RETRY_DENIED');const c=suite.cases[0]!,requestId=manifest.ids[0],global=suite.global(c),env={scope,requestId,question:c.question,date:'2026-11-25',global,dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog};
   const request:AssistantRequest={requestId,scope,question:c.question,global,conversation:emptyConversation(scope),dataRevision:env.dataRevision,timezone:'Europe/Moscow',now:new Date('2026-11-25T12:00:00Z')};
   const retry=await firstReviewRetry(cfg.directory,manifest,request,env);budgetIds=retry.budgetIds;manifest={...manifest,ids:retry.ids};console.log('RETRY: previous rejected receipt retained; all previous spend remains within the same 5 RUB ceiling.');
  }else if(reviewPilot)try{await readAssistantPrivateFile(join(cfg.directory,'review-first-retry.json'));throw Error('PILOT_RETRY_FLAG_REQUIRED');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  if(cfg.refreshRejectedReview&&suite.name!=='review'&&suite.name!=='acceptance'&&suite.name!=='connected')throw Error('PILOT_REVIEW_REFRESH_DENIED');
  if(reviewPilot)budgetIds.push(...await reviewRefreshBudgetIds(cfg.directory,manifest,!!cfg.refreshRejectedReview));
  const journalDirectory=join(cfg.directory,'journal');await mkdir(journalDirectory,{recursive:true,mode:0o700});
  const transaction=async<T>(action:(db:import('pg').PoolClient)=>Promise<T>)=>{const db=await pool.connect();try{await db.query('BEGIN');await db.query("SELECT set_config('app.user_id',$1,true)",[cfg.userId]);const result=await action(db);await db.query('COMMIT');return result;}catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}};
  const runCost=async(db:import('pg').PoolClient)=>BigInt((await db.query(`SELECT COALESCE(sum(CASE WHEN state IN ('settled','released') THEN settled_atoms ELSE reserved_atoms END),0)::text AS n FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=ANY($2::uuid[])`,[cfg.userId,budgetIds])).rows[0].n);
  const budget=()=>transaction(async db=>({month:await provider.budgetState!(db),run:await runCost(db)}));
  const before=await budget();
  if(stressRepair)await transaction(async db=>{
   await prepareMonthlyDispatch(db,provider.policy);
   if(replayReconciledBank){
    const released=await db.query(`SELECT 1 FROM commerce.ai_cost_reservation c JOIN commerce.analyzer_request r USING(user_id,request_id,step)
     WHERE c.user_id=$1 AND c.request_id=$2 AND c.step='assistant_1' AND c.project_id=$3 AND c.state='released' AND c.settled_atoms=0
     AND c.reported_input_tokens IS NULL AND c.reported_output_tokens IS NULL AND r.state='failed' AND r.usage_state='unknown'`,
    [cfg.userId,unbilledBankAttempt,provider.policy.projectId]);
    if(released.rowCount!==1)throw Error('PILOT_BANK_REVIEW_RESUME_DENIED');
   }
  });
  const selected=localPlan??(repair?connectedDepositRepairPlan(manifest.ids).map(entry=>replayOnly?{...entry,dispatch:'replay_only' as const}:entry):complete?connectedCompletionPlan(manifest.ids):suite.cases
   .map((scenario,index)=>({scenario,index,requestId:retest?retestByIndex.get(index)?.id:(stressRepair?stressAttempts.get(index):undefined)??manifest.ids[index],dispatch:replayOnly||
    stressTarget&&!stressTarget.has(scenario.id)||suite.name==='stress'&&scenario.id===stressLocalCategoryCase||
    !gaps&&'requiresModel' in scenario&&scenario.requiresModel===false?'replay_only' as const:'allow' as const}))
   .filter(({scenario,index})=>(!retest||retestByIndex.has(index))&&(!stressWave||stressWave.has(scenario.id))&&
    (cfg.gapProbe!==true||ledgerProbeCases.has(scenario.id))));
  if(stressWave&&selected.length!==stressWave.size)throw Error('PILOT_STRESS_WAVE_INVALID');
  if(stressTarget&&selected.filter(entry=>stressTarget.has(entry.scenario.id)).length!==stressTarget.size)throw Error('PILOT_STRESS_WAVE_INVALID');
  if((complete||repair||delivery||(strongConnect||strongScreen)&&!replayOnly)&&BigInt(before.month!.heldAtoms)>0n)throw Error('AI_COST_RECONCILIATION_REQUIRED');
  const authorize=async()=>{if(!provider.allowed(cfg.email))throw Error('PILOT_ACCOUNT_DENIED');};
  const runInputs=(c:typeof suite.cases[number],requestId:string)=>{
   const date=gaps?gapDate:suite.name==='connected'?'2026-11-29':'2026-11-25';
   const environment={scope,requestId,question:c.question,date,global:suite.global(c),dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog:gaps?gapFixture.catalog:catalog};
   const request:AssistantRequest={requestId,scope,question:c.question,global:environment.global,conversation:emptyConversation(scope),dataRevision:environment.dataRevision,timezone:'Europe/Moscow',now:new Date(date+'T12:00:00Z')};
   return {environment,request};
  };
  const syntheticTools=(now:Date)=>({async guard(){},async read(query:Query){
   return calculateWidget(parseWidget({id:scope.chatId,name:'Синтетическая выборка',metrics:[query.metric],grouping:query.grouping,filter:query.filter,comparison:query.comparison==='custom'?{kind:'custom',...query.options?.comparisonPeriod}:{kind:query.comparison},chart:'table',topN:50}),rows,catalog,{},now,'Europe/Moscow',true);
  }});
  if(retest){
   if(BigInt(before.month!.heldAtoms)>0n)throw Error('AI_COST_RECONCILIATION_REQUIRED');
   for(const {scenario,index} of selected){
    const attempt=retestByIndex.get(index)!;
    const {environment,request}=runInputs(scenario,attempt.originalId);
    const raw=await readAssistantPrivateFile(join(journalDirectory,attempt.originalId+'.json'));
    const original=checkedAssistantReceipt(raw,assistantRequestFingerprint(request));
    await verifyConnectedRetest(connectedCases[index]!,attempt.expectedFailure,new PrototypeSession(scope),environment,()=>provider.forNextRequest(),original,authorize);
   }
  }
  console.log(`PILOT ${repair?'connected-deposit-repair':complete?'connected-completion':retest?'connected-retest':suite.name}: ${selected.length} synthetic turns; ${selected.every(entry=>entry.dispatch==='replay_only')?'replay only, dispatch disabled':'cumulative run ceiling '+limitRub+' RUB'}; run already spent or held ${rub(before.run)} RUB; MONTH_AVAILABLE ${(before.month!.remainingAtoms===null?'UNBOUNDED':rub(before.month!.remainingAtoms))} RUB`);
  const sessions=new Map(suite.cases.map(c=>[c.chain,new PrototypeSession(scope)])),failedChains=new Set<string>();let tested=0,passed=0,skipped=0,newReservations=0;
  const failedScreenChains=new Map<string,string>();
  const screenOutcomes:{role:PairedScreenCase['screenRole'];passed:boolean;fresh:boolean;elapsedMs:number;cost:bigint|null;inputTokens:number;outputTokens:number}[]=[];
  const catalogueOutcomes=new Map<string,{ok:boolean;ms:number;newCostAtoms:bigint}|null>();
  const remainingPasses=new Set<string>();
  const newModelTimes:number[]=[],localAndReplayTimes:number[]=[];
  let newInputTokens=0,newOutputTokens=0,gapReviewCount=0,gapBlocked=0;
  const gapReplayTimes:number[]=[];
  const seeds=new Map<number,CallReceipt>();
  let repairPreflightDone=false;
  for(const {scenario:c,index,requestId,dispatch} of selected){
   const screenCase=strongScreen?c as PairedScreenCase:null;
   const strongTurn=screenCase?.screenRole==='baseline'?null:strong;
   const screenFailure=screenCase?failedScreenChains.get(screenCase.screenChain):undefined;
   if(screenCase&&screenFailure&&screenFailure!==screenCase.id){
    skipped++;
    console.log('SCREEN_ITEM '+JSON.stringify({caseId:c.id,role:screenCase.screenRole,skipped:true,code:'PAIRED_CONTEXT_UNAVAILABLE'}));
    continue;
   }
   if(repair&&dispatch==='allow'&&!repairPreflightDone){
    for(const attempt of depositRepairs){
     const scenario=connectedCases[attempt.index]!;
     const {environment,request}=runInputs(scenario,attempt.originalId);
     const raw=await readAssistantPrivateFile(join(journalDirectory,attempt.originalId+'.json'));
     const original=checkedAssistantReceipt(raw,assistantRequestFingerprint(request));
     const session=PrototypeSession.fromTrustedCheckpoint(scope,sessions.get(scenario.chain)!.snapshot());
     await verifyConnectedRetest(scenario,attempt.expectedFailure,session,environment,()=>provider.forNextRequest(),original,authorize);
     if(attempt.reviewOnly)seeds.set(attempt.index,original.calls[0]!);
    }
    repairPreflightDone=true;
   }
   if(failedChains.has(c.chain)){
    skipped++;
    if(gaps){
     if(gaps[index]!.approved)gapBlocked++;
     console.log('GAP_RESULT '+JSON.stringify({id:c.id,status:'BLOCKED',reason:'DEPENDENCY_FAILED',setup:!gaps[index]!.approved}));
    }
    if(suite.name==='catalogue')catalogueOutcomes.set(c.id,null);
    if(suite.name==='stress'){
     const row=stressPaidCases[index]!;
     console.log('DELIVERY_RESULT '+JSON.stringify({id:c.id,block:row.block,approved:row.approved,status:'SKIPPED',modelRequired:row.requiresModel}));
    }
    continue;
   }
   const session=sessions.get(c.chain)!;
   const {environment,request}=runInputs(c,requestId);
   const prerequisites=screenCase?.prerequisites??(screenCase?.setup?[screenCase.setup]:[]);
   for(const setup of prerequisites){
    const setupVersion=screenCase?.prerequisites?'cashneuro-baseline-screen-setup/1:'+setup.id:'cashneuro-strong-screen-setup/1';
    const seed=runInputs(setup,pilotAttemptId(requestId,setupVersion));
    const result=await session.run(seed.environment,{async understand(){return {relevance:'financial',intent:scriptedAdditionalReplies[setup.id]};}},
     {current:()=>seed.environment,authorize,tools:syntheticTools(seed.request.now),async review(_input,reply,compiled){
      return suite.preparationMatches(setup,compiled?.preparation??null,reply);
     }});
    if(!suite.outcomeMatches(setup,result))throw Error('STRONG_SCREEN_SETUP_FAILED');
   }
   if(prerequisites.length)console.log('SCREEN_SETUP '+JSON.stringify({caseId:c.id,turns:prerequisites.map(entry=>entry.id),source:'scripted-synthetic',paidCalls:0}));
   let stressSeed:CallReceipt|undefined;
   if(stressRepair&&!(stressFinal&&c.id===stressLocalCategoryCase)){
    const original=runInputs(c,manifest.ids[index]).request;
    let receipt:RunReceipt|undefined;
    try{receipt=checkedAssistantReceipt(await readAssistantPrivateFile(join(journalDirectory,original.requestId+'.json')),assistantRequestFingerprint(original));}
    catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT'||stressAttempts.has(index))throw error;}
    if(receipt?.calls.some(call=>call.state==='unknown'||call.state==='sent')){
     // Keep the original receipt immutable. Only an accounted review can get
     // a new attempt ID, with its already received understanding reused.
     if(c.id!=='irrelevant-9'||receipt.calls.length!==2||receipt.calls[0]?.state!=='received'||
        receipt.calls[1]?.state!=='unknown'||receipt.calls[1].phase!=='check_changes')
      throw Error('AI_COST_RECONCILIATION_REQUIRED');
     const accounted=await transaction(async db=>(await db.query(
      `SELECT 1 FROM commerce.ai_cost_reservation c JOIN commerce.analyzer_request r USING(user_id,request_id,step)
       WHERE c.user_id=$1 AND c.request_id=$2 AND c.step='assistant_1' AND c.project_id=$3 AND (
        (c.state='settled' AND c.settled_atoms IS NOT NULL AND r.state IN ('completed','failed') AND r.usage_state='reported') OR
        (c.state='released' AND c.settled_atoms=0 AND c.reported_input_tokens IS NULL AND c.reported_output_tokens IS NULL AND r.state='failed'))`,
      [cfg.userId,original.requestId,provider.policy.projectId])).rowCount===1);
     if(!accounted)throw Error('AI_COST_RECONCILIATION_REQUIRED');
    }
    if(stressAttempts.has(index)){
     const state=session.snapshot(),first=receipt?.calls[0],input:ProviderInput={version:workflowPrototypeVersion,question:environment.question,date:environment.date,context:taskProjection(state)};
     if(stressWave&&receipt?.calls.length!==1)throw Error('PILOT_STRESS_WAVE_ORIGINAL_REVIEW_EXISTS');
     if(first?.state!=='received'||!first.usage||first.fingerprint!==nextCallFingerprint(nextUnderstandingCall(input,first))){
      tested++;failedChains.add(c.chain);
      console.log('FAIL '+c.id+': PILOT_STRESS_REPAIR_CONTEXT_CHANGED');
      console.log('DELIVERY_RESULT '+JSON.stringify({id:c.id,block:stressPaidCases[index]!.block,status:'FAIL',reason:'PILOT_STRESS_REPAIR_CONTEXT_CHANGED',modelRequired:true}));
      continue;
     }
     stressSeed=first;
     if(stressFinal?.has(c.id)){
      const previousId=pilotAttemptId(original.requestId,'cashneuro-analyzer-stress-review-repair/1');
      const previous=runInputs(c,previousId).request;
      const prior=checkedAssistantReceipt(await readAssistantPrivateFile(join(journalDirectory,previousId+'.json')),assistantRequestFingerprint(previous));
      const review=prior.calls[1];
      if(prior.calls.length!==2||!isDeepStrictEqual(prior.calls[0],first)||review?.phase!=='check_changes'||review.state!=='received'||!review.usage||
         reviewPilotDiagnostic(review.value,c.question).decision!=='reject')throw Error('PILOT_STRESS_FINAL_REJECTION_REQUIRED');
      const understood=parseUnderstanding(first.value,state,environment.question);
      if(review.fingerprint===nextCallFingerprint(nextReviewCall(input,understood,state,environment)))throw Error('PILOT_STRESS_FINAL_REVIEW_UNCHANGED');
     }
    }
   }
   let turnAtoms=0n,budgetBlocked=false;
   let reserveMs=0,settleMs=0,journalMs=0;
   const time=async<T>(action:()=>Promise<T>,record:(ms:number)=>void)=>{
    const from=performance.now();
    try{return await action();}finally{record(performance.now()-from);}
   };
   let reviewDispatched=false;
   const modelMs=new Map<string,number>();
   const connectedModel=():AssistantModel=>{
    const model=provider.forNextRequest();
    return {bound:model.bound,async complete(input,beforeDispatch){
     let sentAt:number|undefined;
     try{
      return await model.complete(input,async()=>{await beforeDispatch();sentAt=performance.now();});
     }finally{
      if(sentAt!==undefined)modelMs.set(input.phase,Math.round(performance.now()-sentAt));
     }
    }};
   };
   const rawAccounting:AssistantAccounting={async reserve(id,call,bound){if(dispatch==='replay_only')throw Error('PILOT_REPLAY_MISSING');if(reviewPilot?![0,1].includes(call):call!==0)throw Error('PILOT_ONE_CALL_ONLY');await transaction(async db=>{
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['cloud-task-dispatch:'+cfg.userId]);
    if(strongTurn||screenCase){
     const policy=strongTurn?{...provider.policy,price:strongTurn.profile.price}:provider.policy;
     const expectedBound=strongTurn?.model.bound??provider.forNextRequest().bound;
     if(!isDeepStrictEqual(bound,expectedBound)||call!==0)throw Error('STRONG_RESERVATION_DENIED');
     if((!screenCase||prerequisites.length>0)&&await runCost(db)+tokenCost(policy.price,bound.inputTokens,bound.outputTokens)>rubAmount(limitRub))
      throw Error('PILOT_RUN_COST_LIMIT');
     const billing={...provider,policy};
     await reserveAssistantCall(db,cfg.userId,id,call,createHash('sha256').update(suite.version+':'+id).digest('hex'),bound,
      {anchorExact:policy.projectPeriodStart,periodExact:policy.projectPeriodStart},billing,'cashneuro-analyzer-next/1');
     return;
    }
    if(reviewPilot){
     const policy=provider.policy,remaining=rubAmount(limitRub)-await runCost(db);
     const required=tokenCost(policy.price,bound.inputTokens,bound.outputTokens);
     if(required>remaining){
      budgetBlocked=true;
      console.log(`PILOT_RUN_COST_LIMIT ${c.id} phase=${call===0?'understand':'review'} remaining=${rub(remaining)} RUB required=${rub(required)} RUB`);
      throw Error('PILOT_RUN_COST_LIMIT');
     }
     try{await reserveAssistantCall(db,cfg.userId,id,call,createHash('sha256').update(suite.version+':'+id).digest('hex'),bound,{anchorExact:policy.projectPeriodStart,periodExact:policy.projectPeriodStart},provider,'cashneuro-analyzer-next/1');}
     catch(error){
      if((suite.name==='stress'||gaps)&&/^(?:AI_.*EXHAUSTED|ASSISTANT_BUDGET_EXHAUSTED|ASSISTANT_DELIVERY_UNKNOWN|AI_COST_RECONCILIATION_REQUIRED)$/.test(String((error as {code?:unknown})?.code??(error as Error)?.message)))budgetBlocked=true;
      throw error;
     }return;
    }
    if((await db.query('SELECT 1 FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2 AND step=$3',[cfg.userId,id,'assistant_0'])).rowCount)throw Error('ASSISTANT_DELIVERY_UNKNOWN');
    const policy=provider.policy;await provider.prepareDispatch!(db,policy);
    if(await runCost(db)+tokenCost(policy.price,bound.inputTokens,bound.outputTokens)>rubAmount(limitRub))throw Error('PILOT_RUN_COST_LIMIT');
    const fingerprint=createHash('sha256').update('analyzer-next-pilot/1:'+id).digest('hex');
    await db.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,period_start,anchor_at,usage_state) VALUES($1,$2,'assistant_0',$3,'sent','cashneuro-next-pilot/1',$4,$5,$5,'not_sent')`,[cfg.userId,id,fingerprint,bound.modelVersion,policy.projectPeriodStart]);
    await reserveCost(db,{userId:cfg.userId,requestId:id,step:'assistant_0',anchorAt:policy.projectPeriodStart,periodStart:policy.projectPeriodStart},policy,bound);await provider.authorizeDispatch(db,policy);
   });newReservations++;if(call===1)reviewDispatched=true;},async settle(id,call,usage){if(reviewPilot?![0,1].includes(call):call!==0)throw Error('PILOT_ONE_CALL_ONLY');const violation=await transaction(async db=>{
    if(strongTurn||screenCase)return settleAssistantCall(db,cfg.userId,id,call,usage);
    if(reviewPilot){
     const violation=await settleAssistantCall(db,cfg.userId,id,call,usage);
     if(delivery&&usage)turnAtoms+=tokenCost(provider.policy.price,usage.inputTokens,usage.outputTokens);
     return violation;
    }
    const changed=await settleCost(db,cfg.userId,id,'assistant_0',usage);
    await db.query(`UPDATE commerce.analyzer_request SET state=$3,usage_state=$4,input_tokens=$5,output_tokens=$6,model_version=$7,updated_at=clock_timestamp() WHERE user_id=$1 AND request_id=$2 AND step='assistant_0'`,[cfg.userId,id,usage?'completed':'unknown',usage?'reported':'unknown',usage?.inputTokens??null,usage?.outputTokens??null,usage?.modelVersion??null]);return changed;
   });if(violation)throw Error('ASSISTANT_PROVIDER_CHANGED');}};
   const accounting:AssistantAccounting={
    reserve:(...args)=>time(()=>rawAccounting.reserve(...args),ms=>{reserveMs+=ms;}),
    settle:(...args)=>time(()=>rawAccounting.settle(...args),ms=>{settleMs+=ms;}),
   };
   let receipt:RunReceipt|undefined,replayed=false,semantic=false,reviewCode='',providerCode='',resolved='',reviewAccepted:boolean|undefined;const started=performance.now();
   let gapAssessment:ReturnType<typeof assessGap>|undefined;
   let gapAnswer:Awaited<ReturnType<typeof runDeliveryTurn>>['answer']|undefined;
   const refresh=reviewPilot&&cfg.refreshRejectedReview?await prepareReviewRefresh(cfg.directory,manifest,request,session.snapshot(),environment,raw=>reviewPilotCandidate(c.id,raw)):null;
   if(refresh&&!budgetIds.includes(refresh.request.requestId))budgetIds.push(refresh.request.requestId);
   const journalOpenedAt=performance.now();
   let actionEndedAt=journalOpenedAt;
   const result=await withAssistantJournal(journalDirectory,refresh?.request??request,accounting,async storedJournal=>{
    journalMs+=performance.now()-journalOpenedAt;
    const journal:AssistantJournal={...storedJournal,persist:()=>time(()=>storedJournal.persist(),ms=>{journalMs+=ms;})};
    try{
     const seed=seeds.get(index);
     if(seed)await seedRefreshedUnderstanding(journal,seed);
     if(stressSeed)await seedRefreshedUnderstanding(journal,stressSeed);
     if(refresh){await seedRefreshedUnderstanding(journal,refresh.seed);console.log('REVIEW_REFRESH: original verdict retained; understanding reused; only changed review may dispatch within the same run ceiling.');}
     receipt=journal.receipt;
     if(measuredCases){
      const checked=await runDeliveryTurn(measuredCases[index]!,session,environment,connectedModel,journal,authorize,dispatch,gaps?gapFixture:undefined);
      if(gaps){
       const scenario=gaps[index]!,calls=journal.receipt.calls;
       const received=calls.length===2&&checked.accepted===true&&calls.every(call=>call.state==='received'&&!!call.usage);
       const local=calls.length===0&&checked.result.understandingCalls===0;
       gapAssessment=assessGap(scenario,checked,received||!scenario.requiresModel&&local);
       if(gapAssessment.status==='FAIL'&&'code'in checked.result&&checked.result.code)
        gapAssessment={...gapAssessment,reason:checked.result.code};
       gapAnswer=checked.answer;
      }
      semantic=gapAssessment?gapAssessment.status!=='FAIL':checked.matches;replayed=checked.replayed;resolved=checked.resolved;reviewAccepted=checked.accepted;return checked.result;
     }
     if(ordinaryCases){
      const checked=await runConnectedTurn(ordinaryCases[index]!,session,environment,connectedModel,journal,authorize,dispatch);
      semantic=checked.matches;replayed=checked.replayed;resolved=checked.resolved;reviewAccepted=checked.accepted;return checked.result;
     }
     if(reviewPilot){
      const checked=await runReviewPilotTurn(c as AdditionalCase,session,environment,provider.forNextRequest(),journal,async()=>{if(!provider.allowed(cfg.email))throw Error('PILOT_ACCOUNT_DENIED');},replayOnly?'replay_only':'allow');
      semantic=checked.matches;replayed=checked.replayed;resolved=checked.resolved;reviewAccepted=checked.accepted;providerCode=checked.diagnostic;return checked.result;
     }
     return await session.run(environment,{async understand(modelInput){try{const r=strongTurn
      ?await nextModelCall(strongTurn.model,journal,strongPilotUnderstanding(modelInput,journal.receipt.calls[0]),0,dispatch)
      :screenCase?await nextModelCall(provider.forNextRequest(),journal,nextUnderstandingCall(modelInput,journal.receipt.calls[0]),0,dispatch)
      :await pilotModelCall(createCloudAssistantModel({apiKey:cfg.settings.apiKey},fetch,'assistant','cashneuro-intent-prototype/1'),journal,{phase:'understand',prompt:pilotPrompt,input:modelInput,schema:pilotSchema},replayOnly?'replay_only':'allow');replayed=r.replayed;return r.value;}catch(error){const code=(error as {code?:string})?.code;providerCode=typeof code==='string'&&/^[A-Z][A-Z0-9_]{1,80}$/.test(code)?code:'PILOT_PROVIDER_FAILED';throw error;}}},{
      current:()=>({scope,dataRevision:environment.dataRevision,accessRevision:environment.accessRevision}),
      async authorize(){if(!provider.allowed(cfg.email))throw Error('PILOT_ACCOUNT_DENIED');},
      async review(_input,reply,compiled){try{const prepared=strongTurn||screenCase?compiled?.preparation??null:reply.intent?prepareTask(session.snapshot(),environment,reply.intent):null;resolved=prepared?(prepared.status==='ready'?(prepared.task.kind==='read'?'read:'+(prepared.task.node.parent?'continue':'new'):prepared.task.kind):prepared.status):reply.relevance;semantic=suite.preparationMatches(c,prepared,reply);if(!semantic)reviewCode='PILOT_EXPECTATION_MISMATCH';return semantic;}catch(error){reviewCode=error instanceof Error&&/^(?:TASK|INVALID)_[A-Z_]{1,70}$/.test(error.message)?error.message:'PILOT_PREPARATION_FAILED';return false;}},
      tools:syntheticTools(request.now),
     });
    }finally{actionEndedAt=performance.now();}
   });
   journalMs+=performance.now()-actionEndedAt;
   const serverPassed=semantic&&suite.outcomeMatches(c,result);
   const modelBindingPassed=screenCase?screenReadReferenceMatches(screenCase,receipt?.calls[0]?.value):undefined;
   const modelPeriodPassed=screenCase?screenReadPeriodMatches(screenCase,receipt?.calls[0]?.value):undefined;
   const ok=serverPassed&&modelBindingPassed!==false&&modelPeriodPassed!==false,isGapTarget=!gaps||!!gaps[index]!.approved;
   if(isGapTarget){
    tested++;
    if(gapAssessment?.status==='REVIEW')gapReviewCount++;
    else if(ok)passed++;
   }
   if(!ok||gapAssessment?.status==='REVIEW'&&result.status!=='completed'&&gaps?.some((candidate,position)=>position>index&&candidate.chain===c.chain))failedChains.add(c.chain);
   if(ok&&stressTarget?.has(c.id))remainingPasses.add(c.id);
   if(screenCase){
    if(!ok)failedScreenChains.set(screenCase.screenChain,c.id);
    const call=receipt?.calls[0],usage=call?.usage;
    const elapsedMs=Math.round(performance.now()-started);
    const cost=usage?tokenCost(strongTurn?.profile.price??provider.policy.price,usage.inputTokens,usage.outputTokens):null;
    screenOutcomes.push({role:screenCase.screenRole,passed:ok,fresh:!replayed&&call?.state==='received',elapsedMs,cost,
     inputTokens:usage?.inputTokens??0,outputTokens:usage?.outputTokens??0});
    console.log('SCREEN_ITEM '+JSON.stringify({caseId:c.id,role:screenCase.screenRole,model:usage?.modelVersion??null,
     receipt:call?.state??null,passed:ok,replayed,elapsedMs,inputTokens:usage?.inputTokens??null,outputTokens:usage?.outputTokens??null,
     ...(modelBindingPassed===undefined?{}:{modelBindingPassed,serverPassed}),
     ...(modelPeriodPassed===undefined?{}:{modelPeriodPassed}),
     costRub:cost===null?null:rub(cost),code:ok?null:providerCode||reviewCode||('code'in result?result.code:
      modelBindingPassed===false?'PILOT_MODEL_BINDING_MISMATCH':modelPeriodPassed===false?'PILOT_MODEL_PERIOD_MISMATCH':'PILOT_OUTCOME_MISMATCH')}));
    if(call?.state!=='received'){
     if(call?.transport)console.log('TRANSPORT_DIAGNOSTIC '+c.id+' '+JSON.stringify({phase:call.phase,...call.transport}));
     console.log('STOP: paired screening has no received model response.');
     break;
    }
   }
   if(strongTurn&&!screenCase){
    const strongCall=receipt?.calls[0];
    console.log('STRONG_RESULT '+JSON.stringify({profile:strongTurn.profile.version,expectedModel:strongTurn.profile.model,
     actualModel:strongCall?.usage?.modelVersion??null,receipt:strongCall?.state??null,passed:ok,replayed,
     inputTokens:strongCall?.usage?.inputTokens??null,outputTokens:strongCall?.usage?.outputTokens??null,
     result:result.status,elapsedMs:Math.round(performance.now()-started)}));
   }
   const call=receipt?.calls[0],usage=reviewPilot?{inputTokens:receipt!.calls.reduce((n,c)=>n+(c.usage?.inputTokens??0),0),outputTokens:receipt!.calls.reduce((n,c)=>n+(c.usage?.outputTokens??0),0)}:call?.usage;let shape=resolved==='local_clarification'?'local:clarification':resolved==='local_information'?'local:information':'invalid';try{const p=parseIntent((call?.value as any)?.intent);shape=p.action+':'+p.binding.mode+(p.action==='calculate'?':'+p.parameters.edits.map(e=>e.field).join(','):'');}catch{if(call&&ok&&(resolved==='loan'||resolved==='loan_comparison'))shape='raw:recovered';}
   const local=(ordinaryCases!==null||delivery)&&!call&&result.understandingCalls===0&&result.status!=='failed';
   if(local&&shape==='invalid')shape=resolved==='deposit_comparison'||resolved==='loan_comparison'?'local:comparison':'local:calculation';
   console.log(`${gapAssessment?.status??(ok?'PASS':'FAIL')} ${c.id}: ${ok&&c.id==='review-rejects-lost-filter'?'expected rejection':result.status}${'code'in result?':'+result.code:''}; ${Math.round(performance.now()-started)} ms; ${reviewPilot?'understand='+(!call?(local?'not_required':'not_completed'):replayed?'reused':'new'):replayed?'replayed':'new'}; ${usage?.inputTokens??0}/${usage?.outputTokens??0} tokens; ${shape}; resolved=${resolved}${reviewPilot?'; reviewer='+(local?'not_required':reviewAccepted===undefined?'not completed':reviewAccepted?'accepted':'rejected')+'; review='+(local?'none':reviewDispatched?'new':reviewAccepted===undefined?'not_completed':'reused')+'; recorded calls='+receipt!.calls.length:''}`);
   if(modelMs.size)console.log('TIMING '+c.id+': understand_ms='+(modelMs.get('understand')??'reused_or_absent')+' review_ms='+(modelMs.get('check_changes')??'reused_or_absent')+
     ' reserve_ms='+Math.round(reserveMs)+' settle_ms='+Math.round(settleMs)+' journal_ms='+Math.round(journalMs));
   if(measuredCases){
    const {block,approved}=measuredCases[index]!,ms=Math.round(performance.now()-started);
    const newUsage=receipt!.calls.filter(call=>modelMs.has(call.phase)).map(call=>call.usage);
    const turnInput=newUsage.reduce((n,value)=>n+(value?.inputTokens??0),0),turnOutput=newUsage.reduce((n,value)=>n+(value?.outputTokens??0),0);
    if(suite.name==='catalogue')catalogueOutcomes.set(c.id,{ok,ms,newCostAtoms:turnAtoms});
    if(gaps){
     (modelMs.size?newModelTimes:replayed?gapReplayTimes:localAndReplayTimes).push(ms);
     newInputTokens+=turnInput;newOutputTokens+=turnOutput;
     console.log('GAP_RESULT '+JSON.stringify({id:c.id,setup:!isGapTarget,...gapAssessment,ms,
      route:modelMs.size?'model':replayed?'replay':'local',newCalls:modelMs.size,newInputTokens:turnInput,newOutputTokens:turnOutput,
      spentRub:rub(turnAtoms),runtimeStatus:result.status,code:'code'in result?result.code:null,
      understandMs:modelMs.get('understand')??null,reviewMs:modelMs.get('check_changes')??null}));
     if(gapAssessment?.status==='REVIEW'&&gapAnswer){
      console.log('GAP_REVIEW '+JSON.stringify({id:c.id,criterion:gaps[index]!.criterion,answer:sanitizeText(gapAnswer.text).slice(0,2000),
       query:gapAnswer.query,analysis:gapAnswer.analysis,calculation:gapAnswer.calculation?.kind,
       metrics:gapAnswer.calculation&&'metrics'in gapAnswer.calculation?gapAnswer.calculation.metrics:undefined,
       sections:gapAnswer.report?.sections.map(section=>({label:section.label,facts:section.derived,
        metric:section.answer?.query?.metric,value:section.answer?.analysis?.value,calculation:section.calculation?.kind})),
       proposal:gapAnswer.proposal?.intent}));
     }
    }
    if(stressTarget){
     (modelMs.size?newModelTimes:localAndReplayTimes).push(ms);
     newInputTokens+=turnInput;newOutputTokens+=turnOutput;
    }
    if(!gaps)console.log('DELIVERY_RESULT '+JSON.stringify({id:c.id,block,approved,status:suite.name==='stress'&&budgetBlocked?'BUDGET_BLOCKED':ok?'PASS':'FAIL',ms,
     calls:receipt!.calls.length,inputTokens:usage?.inputTokens??0,outputTokens:usage?.outputTokens??0,newCostAtoms:String(turnAtoms),
     ...(suite.name==='catalogue'||suite.name==='stress'?{understandMs:modelMs.get('understand')??null,reviewMs:modelMs.get('check_changes')??null}:{}),
     ...(suite.name==='stress'?{modelRequired:measuredCases[index]!.requiresModel,newCalls:modelMs.size,replayed,reserveMs:Math.round(reserveMs),settleMs:Math.round(settleMs),
      newInputTokens:turnInput,newOutputTokens:turnOutput}: {})}));
   }
   if((suite.name==='stress'||gaps)&&budgetBlocked){console.log('STOP: budget or unresolved reservation prevented dispatch; keep the same campaign journal.');break;}
   if((complete||repair||localPlan&&cfg.resume===true)&&!ok&&dispatch==='replay_only'){
    console.log('STOP: previously confirmed scenario could not replay; no further dispatch.');
    break;
   }
   if(!ok){const details=pilotIntentDiagnostic(((reviewPilot?reviewPilotCandidate(c.id,call?.value):call?.value) as any)?.intent);console.log('DIAGNOSTIC '+c.id+' '+(providerCode||reviewCode||('code'in result?result.code:'PILOT_OUTCOME_MISMATCH'))+' '+sanitizeText(JSON.stringify(details)));}
   if(!ok)for(const call of receipt?.calls??[])if(call.transport)
    console.log('TRANSPORT_DIAGNOSTIC '+c.id+' '+JSON.stringify({phase:call.phase,...call.transport}));
   if(reviewPilot&&!ok){console.log('REVIEW_DIAGNOSTIC '+c.id+' '+JSON.stringify(reviewPilotDiagnostic(receipt?.calls[1]?.value,c.question)));if(suite.name==='review'||/^(?:PILOT_RUN_COST_LIMIT$|ASSISTANT_BUDGET_EXHAUSTED$|AI_(?:USER|PROJECT)_COST_EXHAUSTED$|ASSISTANT_(?:DELIVERY_UNKNOWN|PROVIDER_CHANGED|RECONCILIATION)|AI_COST_RECONCILIATION|AI_DELIVERY_UNKNOWN)/.test(providerCode||('code'in result?result.code:''))){console.log('STOP: review pilot failed; no automatic retry or further dispatch.');break;}console.log('CHAIN_STOP: dependent turns skipped; independent chains continue without retry.');}
   if(/^(?:PILOT_RUN_COST_LIMIT|AI_.*EXHAUSTED|ASSISTANT_RECONCILIATION_REQUIRED|ASSISTANT_DELIVERY_UNKNOWN|ASSISTANT_.*CHANGED)$/.test(providerCode)||result.status==='failed'&&/^(?:PILOT_RUN_COST_LIMIT|AI_.*EXHAUSTED|ASSISTANT_RECONCILIATION_REQUIRED)$/.test(result.code))break;
   const current=await budget();if(BigInt(current.month!.heldAtoms)>0n){console.log('STOP: unresolved cost hold; no retry');break;}
  }
  if(suite.name==='catalogue')for(const block of new Set(catalogueCases.map(c=>c.block))){
   const cases=catalogueCases.filter(c=>c.block===block),values=cases.map(c=>catalogueOutcomes.get(c.id));
   const completed=values.filter(v=>v!==undefined&&v!==null),times=completed.map(v=>v.ms).sort((a,b)=>a-b);
   const passed=completed.filter(v=>v.ok).length,p95=times[Math.ceil(times.length*.95)-1];
   console.log(`BLOCK ${block} ${passed}/${cases.length}; fail=${completed.length-passed}; skipped=${values.filter(v=>v===null).length}; not_run=${values.filter(v=>v===undefined).length}; p95=${p95===undefined?'n/a':p95+'ms'}; new_cost=${rub(completed.reduce((n,v)=>n+v.newCostAtoms,0n))} RUB`);
  }
  if(stressTarget||gaps){
   const latency=(values:number[])=>{
    values.sort((a,b)=>a-b);
    return {n:values.length,p50Ms:values[Math.ceil(values.length*.5)-1]??null,p95Ms:values[Math.ceil(values.length*.95)-1]??null};
   };
   if(stressTarget){
    console.log(`TARGET_RESULT ${remainingPasses.size}/${stressTarget.size}; passed ${[...remainingPasses].join(',')}`);
    console.log('TARGET_METRICS '+JSON.stringify({newCalls:newReservations,newInputTokens,newOutputTokens,
     live:latency(newModelTimes),localOrReplay:latency(localAndReplayTimes)}));
   }
   if(gaps)console.log('GAP_METRICS '+JSON.stringify({newCalls:newReservations,newInputTokens,newOutputTokens,
    model:latency(newModelTimes),local:latency(localAndReplayTimes),replay:latency(gapReplayTimes)}));
  }
  const after=await budget();
  if(strongScreen){
   const modelSummary=(role:PairedScreenCase['screenRole'])=>{
    const outcomes=screenOutcomes.filter(row=>row.role===role),fresh=outcomes.filter(row=>row.fresh);
    const latency=fresh.map(row=>row.elapsedMs).sort((a,b)=>a-b);
    const settled=outcomes.filter(row=>row.cost!==null);
    return {tested:outcomes.length,passed:outcomes.filter(row=>row.passed).length,
     liveSamples:latency.length,p50Ms:latency[Math.ceil(latency.length*.5)-1]??null,
     p95Ms:latency[Math.ceil(latency.length*.95)-1]??null,
     inputTokens:settled.reduce((n,row)=>n+row.inputTokens,0),outputTokens:settled.reduce((n,row)=>n+row.outputTokens,0),
     reportedCostRub:rub(settled.reduce((n,row)=>n+row.cost!,0n))};
   };
   console.log('SCREEN_SUMMARY '+JSON.stringify({batch:cfg.screenBatch,baseline:modelSummary('baseline'),strong:modelSummary('strong'),
    total:selected.length,tested,passed,skipped,notRun:selected.length-tested-skipped,newReservations,
    newSpentOrHeldRub:rub(after.run-before.run),monthlyAvailableRub:(after.month!.remainingAtoms===null?'UNBOUNDED':rub(after.month!.remainingAtoms)),monthlyHeldRub:rub(after.month!.heldAtoms)}));
   if(passed!==selected.length)process.exitCode=1;
   return;
  }
  if(gaps){
   const total=selected.filter(({index})=>gaps[index]?.approved).length;
   console.log('GAP_SUMMARY '+JSON.stringify({batch:cfg.gapBatch,total,tested,passed,review:gapReviewCount,failed:tested-passed-gapReviewCount,
    blocked:gapBlocked,notRun:total-tested-gapBlocked,spentOrHeldThisInvocationRub:rub(after.run-before.run),
    batchSpentOrHeldRub:rub(after.run),monthlyAvailableRub:(after.month!.remainingAtoms===null?'UNBOUNDED':rub(after.month!.remainingAtoms)),monthlyHeldRub:rub(after.month!.heldAtoms)}));
   if(passed+gapReviewCount!==total)process.exitCode=1;
   return;
  }
  console.log(`RESULT ${passed}/${tested}; total ${selected.length}; skipped ${skipped}; not run ${selected.length-tested-(suite.name==='acceptance'||ordinaryCases||delivery?skipped:0)}; new reservations ${newReservations}; NEW_COST ${rub(after.run-before.run)} RUB; RUN_TOTAL ${rub(after.run)} RUB; MONTH_AVAILABLE ${(after.month!.remainingAtoms===null?'UNBOUNDED':rub(after.month!.remainingAtoms))} RUB; MONTH_HELD ${rub(after.month!.heldAtoms)} RUB; no financial data changed`);
  if(passed!==selected.length)process.exitCode=1;
 }finally{await pool.end();}
}
main().catch(e=>{if(e instanceof AssistantModelAdmissionError)console.error('MODEL_DIAGNOSTIC '+JSON.stringify(e.diagnostic));console.error(e instanceof Error&&/^[A-Z][A-Z0-9_]{1,80}$/.test(e.message)?e.message:'PILOT_STOPPED');process.exitCode=1;});
