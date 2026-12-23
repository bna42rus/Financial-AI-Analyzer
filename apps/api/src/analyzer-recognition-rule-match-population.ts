/** Count newly matching *saved* terminal operations, not a complete bank archive.
 * Call only after authenticating the structured request, actor, workspace and
 * explicit signed population scope. No finance/action writes or source IDs in display. */
import type {PoolClient} from 'pg';
import {effective,operationDay,type Account,type BankFact,type Operation} from '../../../packages/finance-core/src/model.ts';
import {ruleMatches,type Rule} from '../../../packages/finance-core/src/rules.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {plannedObligationLockedOwnerSql as ownerWorkLocks} from './analyzer-recognition-obligation-list-edges.ts';
import {sourceEvidence,projectStoredFinanceOperation} from './import-source.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import {recognitionRuleMatchPopulation} from './analyzer-recognition-read-contract.ts';
const bound=1000,sourceBound=2000;
type Selected=Pick<Operation,'id'|'corrections'|'semantics'|'comment'|'analyticsOverride'|'decomposition'|'reviewReasons'>&{revision:string;selected:string;assignment:string;fact:BankFact};
export async function savedRuleMatchPopulation(db:PoolClient,owner:string,before:Rule,after:Rule,budget:RecognitionWorkBudget){
 if((await db.query(`SELECT 1 WHERE ${ownerWorkLocks}`,[owner])).rowCount!==1)return null;
 // Check population separately from joins: a missing observation or assignment
 // cannot turn into a smaller successful count. Caller holds the workspace lock.
 const members=(await db.query<{id:string;revision:string}>(`SELECT id,revision::text FROM finance.transaction WHERE user_id=$1 AND merged_into_id IS NULL ORDER BY id LIMIT ${bound+1} FOR SHARE`,[owner])).rows;
 if(members.length>bound)return null;
 const sourceIds=(await db.query<{id:string}>(`SELECT id FROM finance.source_observation WHERE user_id=$1 ORDER BY id LIMIT ${sourceBound+1}`,[owner])).rows.map(r=>r.id);
 if(sourceIds.length>sourceBound)return null;
 budget.tick(members.length+sourceIds.length+1);
 const evidence=sourceIds.length?await sourceEvidence(db,owner,sourceIds):[];
 if(evidence.length!==sourceIds.length)return null;
 const byOperation=new Map<string,typeof evidence>();for(const e of evidence){const rows=byOperation.get(e.transaction_id)??[];rows.push(e);byOperation.set(e.transaction_id,rows);}
 const ids=members.map(r=>r.id),rows=(await db.query<Selected>(`SELECT t.id,t.revision::text,t.source_observation_id AS selected,a.account_id AS assignment,
  t.corrections,t.semantics,t.comment,t.analytics_override AS "analyticsOverride",t.decomposition,t.review_reasons AS "reviewReasons",
  jsonb_build_object('accountId',o.account_id,'operationDate',o.operation_date,'postedDate',o.posted_date,'amountMinor',o.amount_minor::text,
   'currency',o.currency,'sourceKind',o.source_kind,'operationAmountMinor',o.operation_amount_minor::text,'operationCurrency',o.operation_currency,
   'merchantText',o.merchant_text,'description',o.description,'bankCategory',o.bank_category,'bankRefHmac',o.bank_ref_hmac,'versions',o.versions) AS fact
  FROM finance.transaction t JOIN finance.source_observation o ON (o.user_id,o.id)=(t.user_id,t.source_observation_id)
  JOIN finance.observation_account a ON (a.user_id,a.observation_id)=(o.user_id,o.id)
  WHERE t.user_id=$1 AND t.id=ANY($2::uuid[]) AND t.merged_into_id IS NULL ORDER BY t.id`,[owner,ids])).rows;
 if(rows.length!==members.length||rows.some((r,i)=>r.id!==members[i]!.id||r.revision!==members[i]!.revision||!byOperation.get(r.id)?.some(e=>e.id===r.selected)))return null;
 const needBankParty=!!(before.conditions.bankCounterpartyId||before.conditions.counterpartyBankIdentity||after.conditions.bankCounterpartyId||after.conditions.counterpartyBankIdentity);
 const bankParty=new Map<string,Set<string>>();if(needBankParty){
  const rr=(await db.query<{tx:string;party:string}>(`SELECT DISTINCT finance.canonical_operation(o.user_id,o.transaction_id) AS tx,b.counterparty_id AS party
   FROM finance.observation_counterparty b JOIN finance.source_observation o ON (o.user_id,o.id)=(b.user_id,b.observation_id)
   WHERE b.user_id=$1 AND b.alias_id IS NOT NULL AND o.id=ANY($2::uuid[]) AND o.versions->>'counterpartyEvidence'='counterparty-identity/1' LIMIT ${sourceBound+1}`,[owner,sourceIds])).rows;
  if(rr.length>sourceBound)return null;for(const r of rr){const set=bankParty.get(r.tx)??new Set<string>();set.add(r.party);bankParty.set(r.tx,set);}
 }
 const operations=rows.map(({revision:_,selected,assignment,fact,...r})=>projectStoredFinanceOperation(r,selected,fact,assignment,byOperation.get(r.id)!,undefined,bankParty.get(r.id)?.size===1?[...bankParty.get(r.id)!][0]:undefined));
 const accountIds=[...new Set(operations.map(r=>effective(r).accountId))];
 const accounts=(await db.query<Account>(`SELECT id,bank_id AS "bankId",display_name AS name,account_type AS type,analytics_enabled AS "analyticsEnabled",default_visible AS "defaultVisible",loan_mode AS "loanMode",merged_into_id AS "mergedIntoId" FROM finance.account WHERE user_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR SHARE`,[owner,accountIds])).rows;
 if(accounts.length!==accountIds.length)return null;
 const byAccount=new Map(accounts.map(a=>[a.id,a])),observed=[];let count=0;
 const dates:string[]=[];for(const [i,op] of operations.entries()){
  const f=effective(op),a=byAccount.get(f.accountId);if(!a)return null;
  const was=ruleMatches(op,a,before),will=ruleMatches(op,a,after),day=operationDay(f.operationDate);
  if(!was&&will){count++;if(dates.length<5)dates.push(day);}
  observed.push([op.id,members[i]!.revision,rows[i]!.selected,a.id,a.bankId,was,will,day]);
 }
 return {count,dates,dependencies:ids,populationDigest:recognitionDigest({version:recognitionRuleMatchPopulation,observed})};
}
