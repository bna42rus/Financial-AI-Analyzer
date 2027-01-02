import type {PoolClient} from 'pg';
import {object,uuid} from '../../../packages/finance-core/src/model.ts';
export async function readAgentProgress(db:PoolClient,user:string,raw:unknown){
 const r=object(raw,['id','chatId','chatEpoch']),args=[user,uuid(r.id),uuid(r.chatId),uuid(r.chatEpoch)];
 const v=(await db.query(`SELECT t.state,q.workflow,
  CASE WHEN q.workflow='cashneuro-agent/1' THEN jsonb_array_length(coalesce(q.receipt->'calls','[]')) ELSE 0 END AS calls,
  CASE WHEN q.workflow='cashneuro-agent/1' THEN q.receipt->'calls'-> -1->>'state' END AS slot,
  CASE WHEN q.workflow='cashneuro-agent/1' THEN (SELECT count(*)::int FROM jsonb_array_elements(coalesce(q.receipt->'toolSteps','[]')) s WHERE s->>'state'='done') ELSE 0 END AS tools,
  CASE WHEN q.workflow='cashneuro-agent/1' THEN (SELECT s->>'effect' FROM jsonb_array_elements(coalesce(q.receipt->'toolSteps','[]')) s WHERE s->>'state'='started' LIMIT 1) END AS effect
  FROM finance.analyzer_task_request t JOIN finance.active_analyzer_chat c ON (c.user_id,c.id,c.epoch)=(t.user_id,t.chat_id,t.chat_epoch)
  LEFT JOIN finance.assistant_run q ON (q.user_id,q.request_id)=(t.user_id,t.id)
  WHERE (t.user_id,t.id,t.chat_id,t.chat_epoch)=($1,$2,$3,$4)`,args)).rows[0];
 if(!v||v.workflow!=='cashneuro-agent/1')return {phase:'pending',calls:0,tools:0};
 return {phase:v.state==='completed'?'complete':v.state==='cancelled'?'cancelled':v.slot==='unknown'?'reconcile':v.effect==='public_read'?'source':v.effect?'tools':v.slot==='sent'?'thinking':'preparing',calls:Number(v.calls),tools:Number(v.tools)};
}
