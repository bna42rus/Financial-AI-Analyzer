import type {Pool,PoolClient} from 'pg';
import type {AssistantProvider} from './analyzer-assistant-provider.ts';
import {runNextRequest} from './analyzer-next-store.ts';
import {executeNextTurn} from './analyzer-next-turn.ts';
import {prepareAssistantChange} from './assistant-changes.ts';
import {readAnalyzerBudgets} from './analyzer-budget-read.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';

/** The only HTTP engine assembly: mandatory semantic review before private read,
 * existing deterministic tools, no pilot oracle or permissive test callbacks. */
export function executeNextRequest(pool:Pool,userId:string,value:unknown,provider:AssistantProvider,key:Uint8Array,authorize:(db:PoolClient)=>Promise<void>){
 return runNextRequest(pool,userId,value,provider,key,authorize,async({session,environment:env,calendar,journal,within})=>
  executeNextTurn(session,env,()=>provider.forNextRequest(),journal,()=>within(async()=>{}),
   (query,task,modelVersion)=>within(db=>calculateAnalyzerQuery(db,userId,query,calendar.now,{
    mode:modelVersion?'ai':'deterministic',timezone:calendar.timezone,
    periodFromQuestion:query.filter.from!==env.global.filter.from||query.filter.through!==env.global.filter.through,
    followUp:task.parent!==null,
    ...(modelVersion?{provider:{id:'cashneuro-analyzer-next/1',model:modelVersion,version:'cashneuro-next-store/1'}}:{}),
   })), 'allow',{
    budgets:({view,...request})=>within(db=>readAnalyzerBudgets(db,userId,request,calendar.now,view)),
    propose:(change,sourceAnswerId)=>within(async db=>{
     const proposal=await prepareAssistantChange(db,userId,env.requestId,change,sourceAnswerId);
     const dependencies=sourceAnswerId?await db.query<{transaction_id:string}>(
      'SELECT transaction_id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',[userId,sourceAnswerId]):null;
     return {proposal,dependencyIds:dependencies?.rows.map(row=>row.transaction_id)??[]};
    }),
   }));
}
