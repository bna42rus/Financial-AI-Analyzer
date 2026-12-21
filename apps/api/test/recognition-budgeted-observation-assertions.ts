/** Shared independent assertions; this helper does not register tests. */
import assert from 'node:assert/strict';
import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {nativeQuestion,publicQuestion,sensitiveSentinels,wireData,type setupBudgetedUnifiedObserved,
 type D58Request,type D58Response} from './recognition-budgeted-unified-compound-observer.ts';

type H=Awaited<ReturnType<typeof setupBudgetedUnifiedObserved>>;
export const STABLE=100_000_000_000n,HOLD=36_000_000_000n,ACTUAL=11_840_000_000n,CLASSIFIER=64_000_000_000n;
export const reg=findFinancialGlossaryTerm('аннуитетный платёж')??assert.fail('expected owned-free canonical glossary');
export const sha=/^[a-f0-9]{64}$/u;

export function withheld(r:D58Response){
 assert.ok([400,401,403,404,409].includes(r.status),JSON.stringify(r.value));
 assert.equal(r.value.answer,undefined);
 assert.doesNotMatch(JSON.stringify(r.value),/128000|1[\s\u00a0\u202f]280,00|Аннуитетный платёж:/u);
}
export function native(r:D58Response,p:D58Request){
 assert.equal(r.status,200,JSON.stringify(r.value));assert.equal(r.value.id,p.id);
 const answer=wireData(r.value.answer),result=wireData(r.value.result);
 assert.equal(answer.mode,'deterministic');assert.equal(answer.generation,p.generation);
 assert.equal(wireData(answer.analysis).value,'128000');
 assert.deepEqual(wireData(answer.query).filter,{from:'2024-01-01',through:'2024-01-31'});
 assert.equal(result.understandingCalls,0);assert.equal(result.status,'ok');assert.match(String(result.planDigest),sha);
 assert.ok(!JSON.stringify(answer).includes(reg.definition));
}
export function mixed(r:D58Response,p:D58Request,replayed=false){
 assert.equal(r.status,200,JSON.stringify(r.value));assert.equal(r.value.id,p.id);
 const v=wireData(r.value.answer),result=wireData(r.value.result);
 assert.equal(v.mode,'ai');assert.equal(v.generation,p.generation);
 assert.match(String(v.text),/1[\s\u00a0\u202f]280,00/u);assert.ok(String(v.text).includes(reg.definition),String(v.text));
 assert.equal(result.status,'ok');assert.equal(result.understandingCalls,replayed?0:1);assert.equal(result.replayed,replayed);
 return r.value;
}
export function publicOnly(wire:unknown,h:H){
 const shown=typeof wire==='string'?wire:JSON.stringify(wire);
 assert.ok(typeof shown==='string'&&shown.includes(publicQuestion),'exact public source not present in the actual scripted model wire');
 for(const hidden of [nativeQuestion,'январь 2024','2024-01-01','2024-01-31','120001','7999','128000',
  ...sensitiveSentinels,h.owner.id,h.auth.sessionId,...h.seed.accounts,...h.seed.files,...h.seed.transactionIds])
  assert.ok(!shown.includes(hidden),'owned finance or provenance reached the scripted public wire');
}
export async function receipt(h:H,p:D58Request){
 return (await h.pg.owner.query(`SELECT t.expected,t.request,t.reply,r.receipt,m.answer,
  (SELECT array_agg(d.file_id::text ORDER BY d.file_id) FROM finance.analyzer_statement_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS files,
  (SELECT array_agg(d.transaction_id::text ORDER BY d.transaction_id) FROM finance.analyzer_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS operations,
  (SELECT sum(u.units)::int FROM commerce.analyzer_usage u WHERE u.user_id=$1 AND u.request_id=$2) AS units,
  NOT EXISTS(SELECT 1 FROM finance.assistant_conversation a WHERE a.user_id=$1 AND a.chat_id=t.chat_id) AS no_ordinary_context
  FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
  JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id)
  WHERE t.user_id=$1 AND t.id=$2 AND t.state='completed'`,[h.owner.id,p.id])).rows[0];
}
