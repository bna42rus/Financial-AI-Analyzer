import type {Pool,PoolClient} from 'pg';
import type {AssistantProvider} from './analyzer-assistant-provider.ts';
import {runNextRequest} from './analyzer-next-store.ts';
import {executeNextTurn} from './analyzer-next-turn.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';

/** The only HTTP engine assembly: mandatory semantic review before private read,
 * existing deterministic tools, no pilot oracle or permissive test callbacks. */
export function executeNextRequest(pool:Pool,userId:string,value:unknown,provider:AssistantProvider,key:Uint8Array,authorize:(db:PoolClient)=>Promise<void>){
 return runNextRequest(pool,userId,value,provider,key,authorize,async({session,environment:env,calendar,journal,within})=>executeNextTurn(session,env,()=>provider.forNextRequest(),journal,()=>within(async()=>{}),(query,task,modelVersion)=>within(db=>calculateAnalyzerQuery(db,userId,query,calendar.now,{mode:'ai',timezone:calendar.timezone,periodFromQuestion:query.filter.from!==env.global.filter.from||query.filter.through!==env.global.filter.through,followUp:task.parent!==null,provider:{id:'cashneuro-analyzer-next/1',model:modelVersion,version:'cashneuro-next-store/1'}}))));
}
