import type {PoolClient} from 'pg';
import {uuid} from '../../../packages/finance-core/src/model.ts';
import type {AgentBasis} from '../../../packages/analyzer/src/agent/facts.ts';
const tables={transaction:'finance.transaction',statement:'finance.ingestion_file',obligation:'finance.obligation',budget:'finance.budget',message:'finance.analyzer_message'} as const;
export type AgentLineage={transactionIds:readonly string[];fileIds:readonly string[];obligationIds?:readonly string[];budgetIds?:readonly string[];messageIds?:readonly string[]};
export async function persistAgentLineage(db:PoolClient,b:AgentBasis,links:AgentLineage){
 const groups={transaction:links.transactionIds,statement:links.fileIds,obligation:links.obligationIds??[],budget:links.budgetIds??[],message:links.messageIds??[]};
 for(const k of Object.keys(tables) as (keyof typeof tables)[]){
  const ids=[...new Set(groups[k].map(uuid))].sort();if(!ids.length)continue;
  if(ids.length>20000||k==='message'&&ids.includes(b.requestId))throw new TypeError('AGENT_DEPENDENCY_LIMIT');
  // Neither the table nor the owner comes from the model. Lock individual
  // source rows until lineage insertion commits; a concurrent erasure waits.
  const link=k==='message'?' AND chat_id=$3':'';
  const owned=(await db.query('SELECT id FROM '+tables[k]+' WHERE user_id=$1 AND id=ANY($2::uuid[])'+link+' ORDER BY id FOR KEY SHARE',k==='message'?[b.ownerId,ids,b.chatId]:[b.ownerId,ids])).rows;
  if(owned.length!==ids.length)throw new TypeError('DEPENDENCY_UNAVAILABLE');
  await db.query('INSERT INTO finance.agent_source_ref(user_id,request_id,kind,source_id) SELECT $1,$2,$3,unnest($4::uuid[]) ON CONFLICT DO NOTHING',[b.ownerId,b.requestId,k,ids]);
 }
}
