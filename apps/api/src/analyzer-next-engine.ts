import {understandingFamily} from './analyzer-next-contract.ts';
import {readRefreshRequest} from '../../../packages/analyzer/src/next/read-refresh.ts';
import {assertReferences} from './operations.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {localOnlyQuestion} from '../../../packages/analyzer/src/next/local-only.ts';
import type {AggregateResult,RefundCohortRead} from '../../../packages/analyzer/src/next/aggregate-read.ts';
import type {SpecializedRead,SpecializedResult} from '../../../packages/analyzer/src/next/specialized-read.ts';
import type {LedgerEvidence} from '../../../packages/analyzer/src/next/ledger-evidence.ts';
import {connectedDependencies} from '../../../packages/analyzer/src/dependencies.ts';
import {HttpError} from './types.ts';
import {reportRevisionSignal,revisionReportHandle,selectedRevisionGraph} from '../../../packages/analyzer/src/next/composition-revision.ts';
import {merchantDictionaryRevision} from '../../../packages/finance-core/src/merchant-dictionary.ts';
import {NextReadCache,nextReadCacheKey,nextReadCacheShared} from './analyzer-next-read-cache.ts';
import {nextModelDeadlineMs} from './analyzer-next-routing.ts';
import type {Pool,PoolClient} from 'pg';
import type {AssistantProvider} from './analyzer-assistant-provider.ts';
import {extraEntityNames} from './analyzer-ledger-entities.ts';
import {nextStoreVersion,runNextRequest} from './analyzer-next-store.ts';
import type {NextTimings} from './analyzer-next-store.ts';
import {executeNextTurn,FinancialAgentHandoff} from './analyzer-next-turn.ts';
import {privateReadVeto} from '../../../packages/analyzer/src/agent/conversation-policy.ts';
import {executeAgentTurn,handOffToAgent,freshReadAfterTurnVeto} from './analyzer-agent-engine.ts';
import type {AgentLimits} from '../../../packages/analyzer/src/agent/limits.ts';
import {presentNextResult} from './analyzer-next-presenter.ts';
import {obligationDialog,obligationDialogRequest,registryDialogRead} from './analyzer-obligation-dialog.ts';
import {obligationRegistrySnapshot} from './obligations.ts';
import {registryReferenceSignal} from '../../../packages/analyzer/src/obligations.ts';
import type {AssistantModel} from './assistant-workflow.ts';
import {prepareAssistantChange} from './assistant-changes.ts';
import {ledgerEvidence} from './analyzer-next-ledger-evidence.ts';
import {inspectAnalyzerChange} from './analyzer-next-inspection.ts';
import {readAnalyzerClassification} from './classification-store.ts';
import {readAnalyzerBudgets} from './analyzer-budget-read.ts';
import {budgetRows} from './budgets.ts';
import {compareCategoryBudget} from './analyzer-next-budget-decisions.ts';
import {catalogAnalysis} from './analyzer-next-catalog-analysis.ts';
import {inspectSavingsFollowup,inspectFreshSavingsFollowup} from './analyzer-next-savings-followup.ts';
import type {SavingsFollowup,SavingsPlanSource} from '../../../packages/analyzer/src/next/savings-followup.ts';
import type {ReportRead} from '../../../packages/analyzer/src/next/tasks.ts';
import {buildMonthlyFinancialReport} from './analyzer-next-monthly-report.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import {operationsDataset} from './operations.ts';
import {readStatementCoverage} from './import-statement-coverage.ts';
import {maxStatementCoverageDays} from '../../../packages/finance-core/src/statement-coverage.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import {FinancialSourceError} from './financial-sources.ts';
import {readReference} from './reference-directory.ts';
import {PreparationError} from '../../../packages/analyzer/src/next/tasks.ts';
import {asksToReviewSubscriptions} from '../../../packages/analyzer/src/next/source-intent.ts';

const readCaches=new WeakMap<Pool,NextReadCache>();

function checksFirstRequestStatus(question:string):boolean{
 const text=foldSource(localOnlyQuestion(question)??question).replace(/[.!?]+$/u,'');
 return /^(?:(?:покажи|скажи)(?:,)? )?(?:(?:на каком этапе|в каком состоянии|готов ли) первый (?:запрос|отчет)|статус первого (?:запроса|отчета))(?:,? если он (?:еще )?не готов)?$/u.test(text);
}

/** The only HTTP engine assembly: mandatory semantic review before private read,
 * existing deterministic tools, no pilot oracle or permissive test callbacks. */
export function executeNextRequest(pool:Pool,userId:string,value:unknown,provider:AssistantProvider,key:Uint8Array,authorize:(db:PoolClient)=>Promise<void>,agent?:AgentLimits,web?:import('./analyzer-agent-web.ts').WebConfig){
 const received=performance.now();
 return runNextRequest(pool,userId,value,provider,key,authorize,async(ctx)=>{
  const {session,environment:env,calendar,journal,strong,within,readCacheBasis}=ctx;
  const timings:NextTimings={version:'cashneuro-next-timings/2',understandMs:0,reviewMs:0,readMs:0,
   routeMs:0,prepareMs:0,verifyMs:0,executeMs:0,serverWallBeforeCommitMs:0,route:'server',family:understandingFamily(env.question),reviewDecision:'not_reached',calls:[]};
  if(!journal.receipt.route&&journal.receipt.calls.length===0&&checksFirstRequestStatus(env.question)){
   const unresolved=await within(async db=>(await db.query<{unresolved:boolean}>(`
    SELECT EXISTS (
     SELECT 1 FROM finance.assistant_run r
     JOIN commerce.ai_cost_reservation c USING (user_id,request_id)
     WHERE r.user_id=$1 AND r.request_id=first_request.id AND r.workflow=$6
      AND r.receipt->'calls' @> '[{"state":"unknown"}]'::jsonb AND c.state='unknown'
    ) AS unresolved
    FROM (
     SELECT id FROM finance.analyzer_task_request
     WHERE user_id=$1 AND chat_id=$2 AND chat_epoch=$3 AND generation=$4 AND id<>$5
     ORDER BY created_at,id LIMIT 1
    ) first_request`,[userId,env.scope.chatId,env.scope.chatEpoch,env.scope.generation,env.requestId,nextStoreVersion])).rows[0]?.unresolved);
   if(unresolved){
    const code='ASSISTANT_DELIVERY_UNKNOWN';
    const result={status:'failed',code,replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false} as const;
    timings.routeMs=Math.round(performance.now()-received);
    timings.serverWallBeforeCommitMs=timings.routeMs;
    timings.reviewDecision='local_grammar';
    timings.failureCode=code;
    return {result,answer:presentNextResult(result,undefined),timings};
   }
  }
  const timed=async<T>(stage:'understandMs'|'reviewMs'|'readMs',action:()=>Promise<T>)=>{
   const start=performance.now();
   try{return await action();}finally{timings[stage]+=Math.round(performance.now()-start);}
  };
  const observed=(model:AssistantModel):AssistantModel=>({bound:model.bound,complete:(input,beforeDispatch,_measure,deadline)=>
   timed(input.phase==='understand'||input.phase==='agent_action'?'understandMs':'reviewMs',async()=>{
    const started=performance.now();
    let bytes:number|null=null,reserved=false;
    try{return await model.complete(input,async()=>{await beforeDispatch();reserved=true;},value=>{bytes=value;},deadline);}
    finally{timings.calls.push({phase:input.phase,model:model.bound.modelVersion,bytes,reserved,contract:input.protocol??'cashneuro-intent-prototype/1',ms:Math.round(performance.now()-started)});}
   })});
  const cache=readCaches.get(pool)??new NextReadCache();
  readCaches.set(pool,cache);
  // Load a report's ledger at most once, and only if a section needs it.
  // Local evidence (including monthly proof and model attribution) stays
  // within that guarded report/graph transaction.
  type Dataset=Awaited<ReturnType<typeof operationsDataset>>;
  const reportSnapshot=(db:PoolClient,localOnly=false)=>{
   let promise:Promise<Dataset>|undefined;
   return {localOnly,cache:new NextReadCache(()=>performance.now(),null),dataset:()=>promise??=timed('readMs',()=>operationsDataset(db,userId))};
  };
  const read=async(db:PoolClient,query:Query,modelVersion:string|null,followUp:boolean,snapshot?:ReturnType<typeof reportSnapshot>,monthlyEvidence?:true)=>{
   if(readRefreshRequest(env.question)&&followUp){
    try{await assertReferences(db,userId,query.filter);}
    catch(error){if(error instanceof HttpError&&error.code==='VIEW_DEPENDENCY_CHANGED')throw new PreparationError('TASK_READ_REFRESH_REFERENCE_CHANGED');throw error;}
   }
   const dictionary=merchantDictionaryRevision();
   const periodFromQuestion=query.filter.from!==env.global.filter.from||query.filter.through!==env.global.filter.through;
   // The guarded transaction already checked authorization, workspace,
   // chat epoch and global revision. Keep history-derived follow-ups and
   // model attribution distinct; no cache is a substitute for that guard.
   const options={periodFromQuestion,followUp,modelVersion,monthlyEvidence:!!monthlyEvidence};
   const shared=nextReadCacheShared(query,options,readCacheBasis,snapshot?.localOnly??false);
   const selected=shared?cache:!query.options?.purpose?snapshot?.cache:undefined;
   const cacheKey=selected?nextReadCacheKey(env,query,calendar.timezone,dictionary,options,readCacheBasis):null;
   const lookup=cacheKey?selected!.get(cacheKey,calendar.now.toISOString()):undefined;
   if(lookup&&lookup.answer.generation===env.scope.generation&&lookup.answer.revision===env.dataRevision){
    // A report is an all-hit result only when no section had a miss.
    if(shared&&timings.readCache!=='miss')timings.readCache='hit';
    return lookup;
   }
   if(shared)timings.readCache='miss';
   const dataset=await snapshot?.dataset();
   if(dataset&&(dataset.state.generation!==env.scope.generation||dataset.state.revision!==env.dataRevision))
    throw new PreparationError('TASK_RESULT_STALE');
   const result=await timed('readMs',()=>calculateAnalyzerQuery(db,userId,query,calendar.now,{
    mode:modelVersion?'ai':'deterministic',timezone:calendar.timezone,
    periodFromQuestion,
    followUp,...(monthlyEvidence?{monthlyEvidence}:{}),
    ...(modelVersion?{provider:{id:'cashneuro-analyzer-next/1',model:modelVersion,version:'cashneuro-next-store/1'}}:{}),
   },dataset));
   if(result.answer.generation!==env.scope.generation||result.answer.revision!==env.dataRevision)
    throw new PreparationError('TASK_RESULT_STALE');
   const entries=result.answer.analysis?.recurring;
   if(!modelVersion&&entries){
    if(query.options?.purpose==='recurring'&&asksToReviewSubscriptions(env.question)){
     const candidates=entries.filter(entry=>entry.category==='subscriptions'&&entry.regular).slice(0,8);
     result.answer.text=candidates.length?'Проверьте, какими из этих сервисов вы пользуетесь — '+candidates.map(entry=>entry.merchant).join(', ')+'.':
      'Среди показанных операций я не нашёл устойчивых списаний в категории подписок. Остальные повторные платежи можно проверить в таблице.';
    }
   }
   if(cacheKey&&dictionary===merchantDictionaryRevision())selected!.put(cacheKey,result);
   return result;
  };
  const attachMonthlyCoverage=async(db:PoolClient,dataset:Awaited<ReturnType<typeof operationsDataset>>,query:Query,result:Awaited<ReturnType<typeof read>>)=>{
   const {from,through}=query.filter;
   if(!from||!through||!result.answer.result)return;
   const days=(Date.parse(through)-Date.parse(from))/86400000+1;
   if(days>=1&&days<=maxStatementCoverageDays)result.answer.result.statementCoverage=await timed('readMs',()=>readStatementCoverage(db,userId,dataset,{from,through}));
  };
  const readLedger=async(db:PoolClient,request:LedgerEvidence,dataset:Dataset):Promise<AggregateResult&SpecializedResult&{dependencyIds:string[];scopedContextAccepted?:true}>=>{
   const data={catalog:dataset.state,rows:dataset.operations};
   if(request.kind==='scoped_selection'){
    if(dataset.state.generation!==env.scope.generation||dataset.state.revision!==env.dataRevision)throw new TypeError('TASK_SCOPED_UNION_STALE');
    const filter=request.mode==='report_exclude_purchase'?request.scopeFilter:env.global.filter;
    const categoryIds=request.mode==='expense_union'?[...request.groups.map(group=>group.categoryId),...request.excludedIds]:
     request.mode==='budget_compare'||request.mode==='latest_communication'?[request.categoryId]:
     request.mode==='spending_partition'||request.mode==='spending_alternatives'?[...request.groups.first,...request.groups.second,...(request.mode==='spending_partition'?request.overrides?.map(item=>item.categoryId)??[]:[])]:
     request.mode==='spending_target'?request.groups:request.mode==='spending_comparison'?request.categories:[];
    const accountId=request.mode==='disabled_account'?request.accountId:null;
    const partyId=request.mode==='counterparty_transfer'?request.counterpartyId:request.mode==='party_rename_history'?request.partyId:null;
    await assertReferences(db,userId,{...filter,
     ...(categoryIds.length?{categoryIds:[...filter.categoryIds??[],...categoryIds]}:{}),
     ...(accountId?{accountIds:[...filter.accountIds??[],accountId]}:{}),
     ...(partyId?{counterpartyIds:[...filter.counterpartyIds??[],partyId]}:{}),
    });
   }
   if(request.kind==='scoped_selection'){
    if(request.mode==='party_rename_history'||request.mode==='category_structure')return catalogAnalysis(db,userId,request,env,data,calendar.timezone);
    if(request.mode==='budget_compare')return compareCategoryBudget(request,env,data,await budgetRows(db,userId),calendar.now);
   }
   return ledgerEvidence(request,env,{...data,links:dataset.links,activeLinkIds:new Set(dataset.state.links.filter(link=>link.active).map(link=>link.id))});
  };
  const snapshot=session.snapshot(),pending=snapshot.pending?.draft;
  const priorPrivacy=snapshot.agentLast??snapshot.localUserTopic;
  if(journal.receipt.agent&&privateReadVeto(env.question,priorPrivacy)&&!freshReadAfterTurnVeto(ctx)){
   const deadline=performance.now()+Math.max(0,journal.receipt.agent.turnDeadlineMs-Math.max(0,Date.now()-calendar.now.getTime()));
   return executeAgentTurn(ctx,undefined,undefined,observed(provider.forNextRequest()),deadline,web);
  }
  const candidateGraph=selectedRevisionGraph(snapshot,revisionReportHandle(env.question))?.graph;
  const revisionGraph=reportRevisionSignal(env.question,!!candidateGraph)?candidateGraph:undefined;
  const revisionRegistry=revisionGraph?.sections.some(s=>(s.kind==='calculation'||s.kind==='bound_calculation')&&s.obligationSource?.registryDraft);
  const pendingRegistry=pending?.kind==='calculation'&&pending.input.registrySelection!==undefined||pending?.kind==='composed_report'&&pending.sections.some(s=>s.kind==='bound_calculation'&&s.input.registrySelection!==undefined);
  const localRegistryRequest=obligationDialogRequest(env.question);
  if(pendingRegistry||revisionRegistry||localRegistryRequest?.kind==='plan'||registryReferenceSignal(env.question)&&!localRegistryRequest)env.registrySnapshot=await within(db=>timed('readMs',()=>obligationRegistrySnapshot(db,userId,env.dataRevision)));
  const execution=await executeNextTurn(session,env,()=>observed(provider.forNextRequest()),journal,()=>within(async()=>{}),
   (query,task,modelVersion)=>within(db=>read(db,query,modelVersion,task.parent!==null)), 'allow',{
    ...(journal.receipt.agent?{wantsAgent:(i:import('../../../packages/analyzer/src/next/intent.ts').Intent|undefined,whole:boolean)=>handOffToAgent(i,ctx,whole)}:{}),
    refreshEvidence:(previous,currentIds)=>within(async db=>{
     // The old answer and dependencies belong to the authenticated chat.
     // Return only aggregate journal evidence; no private fields, IDs or
     // model-supplied causal attribution. Imports/classifier may have no
     // finance.action record, so this is deliberately not a monetary bridge.
     const rows=await db.query<{actions:string;settings:string}>(`WITH relevant AS (
       SELECT d.transaction_id AS id FROM finance.analyzer_dependency d JOIN finance.analyzer_message m
        ON (m.user_id,m.id)=(d.user_id,d.message_id)
       WHERE d.user_id=$1 AND d.message_id=$2 AND m.chat_id=$3
       UNION SELECT unnest($4::uuid[])
      )
      SELECT count(*) FILTER(WHERE affected_operation_ids && ARRAY(SELECT id FROM relevant))::text AS actions,
       count(*) FILTER(WHERE intent->'canonical'->>'kind' IN ('analytics','account','account_settings','set_exclusion','merge_accounts','split_account','merge_categories','delete_category','migrate_category'))::text AS settings
      FROM finance.action WHERE user_id=$1 AND generation=$5 AND status='committed'
       AND committed_revision>$6::bigint AND committed_revision<=$7::bigint`,
      [userId,previous.requestId,env.scope.chatId,currentIds,env.scope.generation,previous.dataRevision,env.dataRevision]);
     const evidence=rows.rows[0]!;
     return 'В журнале за интервал между расчётами: подтверждённых действий, затронувших операции исходной или новой выборки, — '+evidence.actions+'; изменений настроек или структуры — '+evidence.settings+'. Это не денежный вклад этих действий. Причина изменения по одному сравнению итогов не доказана: импорт, классификация и другие изменения могут пересекаться. Старый ответ сохранён отдельно.';
    }),
    entityNames:question=>within(db=>extraEntityNames(db,userId,question)),
    classification:request=>within(db=>readAnalyzerClassification(db,userId,provider,request)),
    obligations:request=>within(db=>obligationDialog(db,userId,env,request)),
    registryRead:request=>within(db=>registryDialogRead(db,userId,env,request)),
    deadline:performance.now()+Math.max(0,nextModelDeadlineMs-Math.max(0,Date.now()-calendar.now.getTime())),
    diagnose:(code,stage)=>{
     if(code==='bare_intent_v1')timings.normalization=code;
     else if(code==='compact_wire_v1'||code==='wire_layout_v1'||code==='source_wordform_v1'||code==='source_amount_bound_v1')
      timings.normalizations=[...new Set([...(timings.normalizations??[]),code])];
     else if(stage==='retry')timings.retryFailure??=code;
     else timings.firstFailure??=code;
    },
    strong:strong?()=>observed(strong.model()):undefined,
    weakReady:provider.readiness?.weak===undefined||provider.readiness.weak==='ready',
    weakRecovery:provider.weakRecovery===true,ordinaryAbstention:true,
    observe:(stage,ms)=>{timings[stage+'Ms' as 'routeMs'|'prepareMs'|'verifyMs'|'executeMs']+=Math.round(ms);},
    conditionProof:rule=>{timings.conditionProof=rule;},
    reviewRisk:reason=>{timings.reviewRisk=reason;},
    reviewDecision:decision=>{timings.reviewDecision=decision;},
    readReport:(queries,modelVersion,goalBudget,parentBound)=>within(async db=>{
     const snapshot=reportSnapshot(db,parentBound||!!goalBudget||queries.some(q=>q.monthlyEvidence));
     const results=[];
     for(const {query,presentation,monthlyEvidence} of queries){
      const result=await read(db,query,modelVersion,false,snapshot,monthlyEvidence);
      if(monthlyEvidence)await attachMonthlyCoverage(db,await snapshot.dataset(),query,result);
      results.push({...result,answer:{...result.answer,presentation}});
     }
     if(goalBudget){const first=results[0]?.answer.result,{from,through}=queries[0]!.query.filter;
      if(first&&from&&through){const dataset=await snapshot.dataset();first.statementCoverage=await timed('readMs',()=>readStatementCoverage(db,userId,dataset,{from,through}));}
     }
     return results;
    }),
    readGraph:(run,modelVersion,onRead,onEvidence)=>within(async db=>{
     // Graph edges may consume historical facts: keep all of them in one
     // request-local snapshot, even when individual reads look ordinary.
     const snapshot=reportSnapshot(db,true);
     const readEvidence=(request:LedgerEvidence)=>timed('readMs',async()=>{
      const dataset=await snapshot.dataset();
      if(dataset.state.generation!==env.scope.generation||dataset.state.revision!==env.dataRevision)throw new PreparationError('TASK_RESULT_STALE');
      const result=await readLedger(db,request,dataset);
      onEvidence(connectedDependencies(result.dependencyIds,dataset.links));
      return result;
     });
     return run(Object.assign(async ({query,presentation,monthlyEvidence}:ReportRead)=>{
      const result=await read(db,query,modelVersion,false,snapshot,monthlyEvidence);
      if(monthlyEvidence)await attachMonthlyCoverage(db,await snapshot.dataset(),query,result);
      onRead({...result,answer:{...result.answer,presentation}});
      return result.answer.result!;
     },{
      reviewSavings:(request:SavingsFollowup,source:SavingsPlanSource)=>timed('readMs',()=>inspectFreshSavingsFollowup(db,userId,env,request,source,snapshot.dataset)),
      readCohort:async (request:RefundCohortRead)=>{
       const {text,cohort}=await readEvidence({kind:'scoped_selection',...request});
       return {text,...(cohort?{cohort}:{})};
      },
      readSpecialized:async (request:SpecializedRead)=>{
       const {text,values,unavailable}=await readEvidence(request);
       return {text,...(values?{values}:{}),...(unavailable?{unavailable}:{})};
      },
     }));
    }),
    monthlyReport:(request,global)=>within(async db=>{
     const snapshot=reportSnapshot(db,true),dataset=await snapshot.dataset();
     if(dataset.state.generation!==env.scope.generation||dataset.state.revision!==env.dataRevision)throw new PreparationError('TASK_RESULT_STALE');
     await assertReferences(db,userId,global.filter);
     return buildMonthlyFinancialReport(request,{...env,global},dataset,await budgetRows(db,userId),calendar.now,query=>read(db,query,null,false,snapshot));
    }),
    savingsFollowup:(request,prior)=>within(db=>inspectSavingsFollowup(db,userId,env,request,prior)),
    ledgerEvidence:request=>within(async db=>readLedger(db,request,await timed('readMs',()=>operationsDataset(db,userId)))),
    budgets:({view,...request})=>within(db=>readAnalyzerBudgets(db,userId,request,calendar.now,view)),
    inspect:(inspection,sourceAnswerId)=>within(db=>inspectAnalyzerChange(db,userId,inspection,sourceAnswerId,{...calendar,currentDate:env.date},env.global.filter)),
    source:async (request)=>{
     try{return await readReference(pool,request,env.date);}
     catch(error){if(error instanceof FinancialSourceError)throw new PreparationError(error.code);throw error;}
    },
    propose:(change,sourceAnswerId)=>within(async db=>{
     const proposal=await prepareAssistantChange(db,userId,env.requestId,change,sourceAnswerId,env.scope.chatId);
     const dependencies=sourceAnswerId?await db.query<{transaction_id:string}>(
      'SELECT transaction_id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',[userId,sourceAnswerId]):null;
     return {proposal,dependencyIds:dependencies?.rows.map(row=>row.transaction_id)??[]};
    }),
   }).catch(async error=>{
    const policy=journal.receipt.agent;if(!policy||!(error instanceof FinancialAgentHandoff))throw error;
    const deadline=performance.now()+Math.max(0,policy.turnDeadlineMs-Math.max(0,Date.now()-calendar.now.getTime()));
    return executeAgentTurn(ctx,error.local,error.scopedIntent,observed(provider.forNextRequest()),deadline,web,error.unresolvedScope,error.lookupReason);
   });
  timings.serverWallBeforeCommitMs=Math.round(performance.now()-received);
  if(journal.receipt.route)timings.routeReason=journal.receipt.route.reason;
  timings.route=journal.receipt.route?.version==='cashneuro-next-model-route/5'?'primary':journal.receipt.route?.reason==='complex_scope'?'strong_direct':journal.receipt.route?
   'strong_escalated':timings.calls.length||journal.receipt.calls.length?'primary':'server';
  if(execution.result.status==='failed')timings.failureCode=execution.result.code;
  return {...execution,timings};
 },agent);
}
