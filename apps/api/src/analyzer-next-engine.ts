import {nextModelDeadlineMs} from './analyzer-next-routing.ts';
import type {Pool,PoolClient} from 'pg';
import type {AssistantProvider} from './analyzer-assistant-provider.ts';
import {runNextRequest} from './analyzer-next-store.ts';
import type {NextTimings} from './analyzer-next-store.ts';
import {executeNextTurn} from './analyzer-next-turn.ts';
import type {AssistantModel} from './assistant-workflow.ts';
import {prepareAssistantChange} from './assistant-changes.ts';
import {ledgerEvidence} from './analyzer-next-ledger-evidence.ts';
import {inspectAnalyzerChange} from './analyzer-next-inspection.ts';
import {readAnalyzerBudgets} from './analyzer-budget-read.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import {operationsDataset} from './operations.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import {FinancialSourceError,readFinancialSources} from './financial-sources.ts';
import {PreparationError} from '../../../packages/analyzer/src/next/tasks.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';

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
  const read=async(db:PoolClient,query:Query,modelVersion:string|null,followUp:boolean,dataset?:Awaited<ReturnType<typeof operationsDataset>>)=>{
   const result=await timed('readMs',()=>calculateAnalyzerQuery(db,userId,query,calendar.now,{
    mode:modelVersion?'ai':'deterministic',timezone:calendar.timezone,
    periodFromQuestion:query.filter.from!==env.global.filter.from||query.filter.through!==env.global.filter.through,
    followUp,
    ...(modelVersion?{provider:{id:'cashneuro-analyzer-next/1',model:modelVersion,version:'cashneuro-next-store/1'}}:{}),
   },dataset));
   const entries=result.answer.analysis?.recurring;
   if(!modelVersion&&entries){
    const question=foldSource(env.question).replace(/[.!?]+$/u,'');
    if(question==='какие подписки стоит проверить на необходимость'){
     const candidates=entries.filter(entry=>entry.category==='subscriptions'&&entry.regular).slice(0,8);
     result.answer.text=candidates.length?'Проверьте, какими из этих сервисов вы пользуетесь — '+candidates.map(entry=>entry.merchant).join(', ')+'.':
      'Среди показанных операций я не нашёл устойчивых списаний в категории подписок. Остальные повторные платежи можно проверить в таблице.';
    }
   }
   return result;
  };
  const execution=await executeNextTurn(session,env,()=>observed(provider.forNextRequest()),journal,()=>within(async()=>{}),
   (query,task,modelVersion)=>within(db=>read(db,query,modelVersion,task.parent!==null)), 'allow',{
    deadline:performance.now()+Math.max(0,nextModelDeadlineMs-Math.max(0,Date.now()-calendar.now.getTime())),
    diagnose:code=>{if(code==='bare_intent_v1')timings.normalization=code;else timings.firstFailure??=code;},
    strong:strong?()=>observed(strong.model()):undefined,
    observe:(stage,ms)=>{timings[stage+'Ms' as 'routeMs'|'prepareMs'|'verifyMs'|'executeMs']+=Math.round(ms);},
    reviewDecision:decision=>{timings.reviewDecision=decision;},
    readReport:(queries,modelVersion)=>within(async db=>{
     const dataset=await timed('readMs',()=>operationsDataset(db,userId));
     const results=[];
     for(const {query,presentation} of queries){
      const result=await read(db,query,modelVersion,false,dataset);
      results.push({...result,answer:{...result.answer,presentation}});
     }
     return results;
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
