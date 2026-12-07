import {reportRevisionSignal,revisionReportHandle,selectedRevisionGraph} from '../../../packages/analyzer/src/next/composition-revision.ts';
import {randomUUID} from 'node:crypto';
import {merchantDictionaryRevision} from '../../../packages/finance-core/src/merchant-dictionary.ts';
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

type ReadResult=Awaited<ReturnType<typeof calculateAnalyzerQuery>>;
type CachedRead={expires:number;bytes:number;result:ReadResult};
const cacheLimits={entries:128,bytes:16384,totalBytes:2*1024*1024,ttlMs:30000} as const;
/** Bounded LRU of calculation values, never model decisions, requests or
 * permissions. Callers must acquire the authorized workspace guard first. */
export class NextReadCache{
 private entries=new Map<string,CachedRead>();
 private sizeBytes=0;
 constructor(private readonly clock:()=>number=()=>performance.now()){}
 private remove(key:string){
  const old=this.entries.get(key);
  if(old){this.sizeBytes-=old.bytes;this.entries.delete(key);}
 }
 private expire(now:number){for(const [key,value] of this.entries)if(value.expires<=now)this.remove(key);}
 get(key:string,computedAt:string):ReadResult|undefined{
  const now=this.clock();this.expire(now);
  const old=this.entries.get(key);if(!old)return;
  this.entries.delete(key);this.entries.set(key,old);
  const copy=structuredClone(old.result);
  if(copy.answer.widget)copy.answer.widget.id=randomUUID();
  copy.answer.computedAt=computedAt;
  return copy;
 }
 put(key:string,result:ReadResult){
  const now=this.clock();this.expire(now);
  const bytes=Buffer.byteLength(key)+Buffer.byteLength(JSON.stringify(result));
  if(bytes>cacheLimits.bytes)return;
  this.remove(key);
  while(this.entries.size>=cacheLimits.entries||this.sizeBytes+bytes>cacheLimits.totalBytes){
   const oldest=this.entries.keys().next().value;if(oldest===undefined)return;this.remove(oldest);
  }
  this.entries.set(key,{expires:now+cacheLimits.ttlMs,bytes,result:structuredClone(result)});this.sizeBytes+=bytes;
 }
}
const readCaches=new WeakMap<Pool,NextReadCache>();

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
  const cache=readCaches.get(pool)??new NextReadCache();
  readCaches.set(pool,cache);
  // A report/graph keeps its own snapshot cache; never share its evidence
  // with another request, and never cache a model's semantic verdict.
  const snapshotCaches=new WeakMap<NonNullable<Awaited<ReturnType<typeof operationsDataset>>>,NextReadCache>();
  const read=async(db:PoolClient,query:Query,modelVersion:string|null,followUp:boolean,dataset?:Awaited<ReturnType<typeof operationsDataset>>,monthlyEvidence?:true)=>{
   const dictionary=merchantDictionaryRevision();
   const periodFromQuestion=query.filter.from!==env.global.filter.from||query.filter.through!==env.global.filter.through;
   // The guarded transaction already checked authorization, workspace,
   // chat epoch and global revision. Keep history-derived follow-ups and
   // model attribution distinct; no cache is a substitute for that guard.
   const shared=!modelVersion&&!dataset&&!monthlyEvidence&&!query.options?.purpose;
   const local=!!dataset&&!query.options?.purpose;
   let selected=shared?cache:undefined;
   if(local&&dataset){
    selected=snapshotCaches.get(dataset)??new NextReadCache();snapshotCaches.set(dataset,selected);
   }
   const cacheKey=selected?stableJSON({
    scope:env.scope,data:env.dataRevision,access:env.accessRevision,global:env.global.revision,
    date:env.date,timezone:calendar.timezone,query,periodFromQuestion,followUp,modelVersion,monthlyEvidence:!!monthlyEvidence,
    dictionary,registryVersion,analyzerLexiconVersion,intentVersion,
   }):null;
   const lookup=cacheKey?selected!.get(cacheKey,calendar.now.toISOString()):undefined;
   if(lookup&&lookup.answer.generation===env.scope.generation&&lookup.answer.revision===env.dataRevision){
    if(shared)timings.readCache='hit';
    return lookup;
   }
   if(shared)timings.readCache='miss';
   const result=await timed('readMs',()=>calculateAnalyzerQuery(db,userId,query,calendar.now,{
    mode:modelVersion?'ai':'deterministic',timezone:calendar.timezone,
    periodFromQuestion,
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
   if(cacheKey&&dictionary===merchantDictionaryRevision()&&
      result.answer.generation===env.scope.generation&&result.answer.revision===env.dataRevision)
    selected!.put(cacheKey,result);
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
