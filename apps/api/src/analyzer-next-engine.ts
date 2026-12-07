import {reportRevisionSignal,revisionReportHandle,selectedRevisionGraph} from '../../../packages/analyzer/src/next/composition-revision.ts';
import {randomUUID} from 'node:crypto';
import {nextModelDeadlineMs} from './analyzer-next-routing.ts';
import type {Pool,PoolClient} from 'pg';
import type {AssistantProvider} from './analyzer-assistant-provider.ts';
import {stableJSON} from './finance-history.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {analyzerLexiconVersion} from '../../../packages/analyzer/src/next/lexicon.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {runNextRequest} from './analyzer-next-store.ts';
import type {NextTimings} from './analyzer-next-store.ts';
import {executeNextTurn} from './analyzer-next-turn.ts';
import {obligationDialog,obligationDialogRequest,registryDialogRead} from './analyzer-obligation-dialog.ts';
import {obligationRegistrySnapshot} from './obligations.ts';
import {registryReferenceSignal} from '../../../packages/analyzer/src/obligations.ts';
import type {AssistantModel} from './assistant-workflow.ts';
import {prepareAssistantChange} from './assistant-changes.ts';
import {ledgerEvidence} from './analyzer-next-ledger-evidence.ts';
import {inspectAnalyzerChange} from './analyzer-next-inspection.ts';
import {readAnalyzerBudgets} from './analyzer-budget-read.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import {operationsDataset} from './operations.ts';
import {readStatementCoverage} from './import-statement-coverage.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import {FinancialSourceError,readFinancialSources} from './financial-sources.ts';
import {PreparationError} from '../../../packages/analyzer/src/next/tasks.ts';
import {asksToReviewSubscriptions} from '../../../packages/analyzer/src/next/source-intent.ts';

type CachedRead={expires:number;result:Awaited<ReturnType<typeof calculateAnalyzerQuery>>};
const readCaches=new WeakMap<Pool,Map<string,CachedRead>>();
const cacheLimits={entries:128,bytes:16384,ttlMs:30000} as const;

/** The only HTTP engine assembly: mandatory semantic review before private read,
 * existing deterministic tools, no pilot oracle or permissive test callbacks. */
export function executeNextRequest(pool:Pool,userId:string,value:unknown,provider:AssistantProvider,key:Uint8Array,authorize:(db:PoolClient)=>Promise<void>,email?:string){
 const received=performance.now();
 return runNextRequest(pool,userId,value,provider,key,authorize,async({session,environment:env,calendar,journal,strong,within})=>{
  const timings:NextTimings={version:'cashneuro-next-timings/2',understandMs:0,reviewMs:0,readMs:0,
   routeMs:0,prepareMs:0,verifyMs:0,executeMs:0,serverWallBeforeCommitMs:0,route:'server',reviewDecision:'not_reached',calls:[]};
  const timed=async<T>(stage:'understandMs'|'reviewMs'|'readMs',action:()=>Promise<T>)=>{
   const start=performance.now();
   try{return await action();}finally{timings[stage]+=Math.round(performance.now()-start);}
  };
  const observed=(model:AssistantModel):AssistantModel=>({bound:model.bound,complete:(input,beforeDispatch,_measure,deadline)=>
   timed(input.phase==='understand'?'understandMs':'reviewMs',async()=>{
    const started=performance.now();
    let bytes:number|null=null,reserved=false;
    try{return await model.complete(input,async()=>{await beforeDispatch();reserved=true;},value=>{bytes=value;},deadline);}
    finally{timings.calls.push({phase:input.phase,model:model.bound.modelVersion,bytes,reserved,ms:Math.round(performance.now()-started)});}
   })});
  const cache=readCaches.get(pool)??new Map<string,CachedRead>();
  readCaches.set(pool,cache);
  const read=async(db:PoolClient,query:Query,modelVersion:string|null,followUp:boolean,dataset?:Awaited<ReturnType<typeof operationsDataset>>,monthlyEvidence?:true)=>{
   // Only a new deterministic plain read can reuse a result. The guarded DB
   // transaction already checked user, authorization and current revisions.
   const cacheKey=!modelVersion&&!followUp&&!dataset&&!monthlyEvidence&&!query.options?.purpose?stableJSON({
    scope:env.scope,data:env.dataRevision,access:env.accessRevision,global:env.global.revision,
    date:env.date,timezone:calendar.timezone,query,registryVersion,analyzerLexiconVersion,intentVersion,
   }):null;
   const lookup=cacheKey?cache.get(cacheKey):undefined;
   if(cacheKey&&lookup){
    cache.delete(cacheKey);
    if(lookup.expires>performance.now()){
     cache.set(cacheKey,lookup);timings.readCache='hit';
     const copy=structuredClone(lookup.result);
     if(copy.answer.widget)copy.answer.widget.id=randomUUID();
     copy.answer.computedAt=calendar.now.toISOString();
     return copy;
    }
   }
   if(cacheKey)timings.readCache='miss';
   const result=await timed('readMs',()=>calculateAnalyzerQuery(db,userId,query,calendar.now,{
    mode:modelVersion?'ai':'deterministic',timezone:calendar.timezone,
    periodFromQuestion:query.filter.from!==env.global.filter.from||query.filter.through!==env.global.filter.through,
    followUp,...(monthlyEvidence?{monthlyEvidence}:{}),
    ...(modelVersion?{provider:{id:'cashneuro-analyzer-next/1',model:modelVersion,version:'cashneuro-next-store/1'}}:{}),
   },dataset));
   const entries=result.answer.analysis?.recurring;
   if(!modelVersion&&entries){
    if(query.options?.purpose==='recurring'&&asksToReviewSubscriptions(env.question)){
     const candidates=entries.filter(entry=>entry.category==='subscriptions'&&entry.regular).slice(0,8);
     result.answer.text=candidates.length?'Проверьте, какими из этих сервисов вы пользуетесь — '+candidates.map(entry=>entry.merchant).join(', ')+'.':
      'Среди показанных операций я не нашёл устойчивых списаний в категории подписок. Остальные повторные платежи можно проверить в таблице.';
    }
   }
   if(cacheKey&&Buffer.byteLength(cacheKey)+Buffer.byteLength(JSON.stringify(result))<=cacheLimits.bytes){
    if(cache.size>=cacheLimits.entries)cache.delete(cache.keys().next().value!);
    cache.set(cacheKey,{expires:performance.now()+cacheLimits.ttlMs,result:structuredClone(result)});
   }
   return result;
  };
  const attachMonthlyCoverage=async(db:PoolClient,dataset:Awaited<ReturnType<typeof operationsDataset>>,query:Query,result:Awaited<ReturnType<typeof read>>)=>{
   const {from,through}=query.filter;
   if(!from||!through||!result.answer.result)return;
   const days=(Date.parse(through)-Date.parse(from))/86400000+1;
   if(days>=1&&days<=366)result.answer.result.statementCoverage=await timed('readMs',()=>readStatementCoverage(db,userId,dataset,{from,through}));
  };
  const snapshot=session.snapshot(),pending=snapshot.pending?.draft;
  const candidateGraph=selectedRevisionGraph(snapshot,revisionReportHandle(env.question))?.graph;
  const revisionGraph=reportRevisionSignal(env.question,!!candidateGraph)?candidateGraph:undefined;
  const revisionRegistry=revisionGraph?.sections.some(s=>(s.kind==='calculation'||s.kind==='bound_calculation')&&s.obligationSource?.registryDraft);
  const pendingRegistry=pending?.kind==='calculation'&&pending.input.registrySelection!==undefined||pending?.kind==='composed_report'&&pending.sections.some(s=>s.kind==='bound_calculation'&&s.input.registrySelection!==undefined);
  const localRegistryRequest=obligationDialogRequest(env.question);
  if(pendingRegistry||revisionRegistry||localRegistryRequest?.kind==='plan'||registryReferenceSignal(env.question)&&!localRegistryRequest)env.registrySnapshot=await within(db=>timed('readMs',()=>obligationRegistrySnapshot(db,userId,env.dataRevision)));
  const execution=await executeNextTurn(session,env,()=>observed(provider.forNextRequest()),journal,()=>within(async()=>{}),
   (query,task,modelVersion)=>within(db=>read(db,query,modelVersion,task.parent!==null)), 'allow',{
    obligations:request=>within(db=>obligationDialog(db,userId,env,request)),
    registryRead:request=>within(db=>registryDialogRead(db,userId,env,request)),
    deadline:performance.now()+Math.max(0,nextModelDeadlineMs-Math.max(0,Date.now()-calendar.now.getTime())),
    diagnose:code=>{if(code==='bare_intent_v1')timings.normalization=code;else timings.firstFailure??=code;},
    strong:strong?()=>observed(strong.model()):undefined,
    weakReady:provider.readiness?.weak===undefined||provider.readiness.weak==='ready',
    observe:(stage,ms)=>{timings[stage+'Ms' as 'routeMs'|'prepareMs'|'verifyMs'|'executeMs']+=Math.round(ms);},
    reviewDecision:decision=>{timings.reviewDecision=decision;},
    readReport:(queries,modelVersion,goalBudget)=>within(async db=>{
     const dataset=await timed('readMs',()=>operationsDataset(db,userId));
     const results=[];
     for(const {query,presentation,monthlyEvidence} of queries){
      const result=await read(db,query,modelVersion,false,dataset,monthlyEvidence);
      if(monthlyEvidence)await attachMonthlyCoverage(db,dataset,query,result);
      results.push({...result,answer:{...result.answer,presentation}});
     }
     if(goalBudget){const first=results[0]?.answer.result,{from,through}=queries[0]!.query.filter;
      if(first&&from&&through)first.statementCoverage=await timed('readMs',()=>readStatementCoverage(db,userId,dataset,{from,through}));
     }
     return results;
    }),
    readGraph:(run,modelVersion,onRead)=>within(async db=>{
     const dataset=await timed('readMs',()=>operationsDataset(db,userId));
     return run(async ({query,presentation,monthlyEvidence})=>{
      const result=await read(db,query,modelVersion,false,dataset,monthlyEvidence);
      if(monthlyEvidence)await attachMonthlyCoverage(db,dataset,query,result);
      onRead({...result,answer:{...result.answer,presentation}});
      return result.answer.result!;
     });
    }),
    ledgerEvidence:request=>within(async db=>{
     const dataset=await timed('readMs',()=>operationsDataset(db,userId));
     return ledgerEvidence(request,env,{catalog:dataset.state,rows:dataset.operations});
    }),
    budgets:({view,...request})=>within(db=>readAnalyzerBudgets(db,userId,request,calendar.now,view)),
    inspect:(inspection,sourceAnswerId)=>within(db=>inspectAnalyzerChange(db,userId,inspection,sourceAnswerId,{...calendar,currentDate:env.date})),
    source:async request=>{
     try{return await readFinancialSources(request,env.date);}
     catch(error){if(error instanceof FinancialSourceError)throw new PreparationError(error.code);throw error;}
    },
    propose:(change,sourceAnswerId)=>within(async db=>{
     const proposal=await prepareAssistantChange(db,userId,env.requestId,change,sourceAnswerId,env.scope.chatId);
     const dependencies=sourceAnswerId?await db.query<{transaction_id:string}>(
      'SELECT transaction_id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',[userId,sourceAnswerId]):null;
     return {proposal,dependencyIds:dependencies?.rows.map(row=>row.transaction_id)??[]};
    }),
   });
  timings.serverWallBeforeCommitMs=Math.round(performance.now()-received);
  if(journal.receipt.route)timings.routeReason=journal.receipt.route.reason;
  timings.route=journal.receipt.route?.reason==='complex_scope'?'strong_direct':journal.receipt.route?
   'strong_escalated':timings.calls.length||journal.receipt.calls.length?'primary':'server';
  if(execution.result.status==='failed')timings.failureCode=execution.result.code;
  return {...execution,timings};
 },email);
}
