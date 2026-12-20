import type { PoolClient } from 'pg';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { reconcile } from '../../../packages/finance-core/src/graph.ts';
import { effective } from '../../../packages/finance-core/src/model.ts';
import type { Account,BankFact,Category,Graph,Operation } from '../../../packages/finance-core/src/model.ts';
import type { OperationRow } from '../../../packages/finance-core/src/operations.ts';
import { plannedObligationLockedOwnerSql } from './analyzer-recognition-obligation-list-edges.ts';
import { maxDirectSettlementSources } from './analyzer-recognition-obligation-reconcile-live-inputs.ts';
import type { readRecognitionDirectSettlementSourcesLocked } from './analyzer-recognition-obligation-reconcile-live-inputs.ts';
import { maxUpcomingDueLinks } from './obligations.ts';
import { projectStoredFinanceOperation,sourceEvidence } from './import-source.ts';

type DirectSources=NonNullable<Awaited<ReturnType<typeof readRecognitionDirectSettlementSourcesLocked>>>;
type Stored=Pick<Operation,'id'|'corrections'|'semantics'|'comment'|'analyticsOverride'|'decomposition'|'reviewReasons'>;
type Selected=Stored & {revision:string;selectedObservation:string;assignment:string;fact:BankFact};
type ImportEdge={transactionId:string;fileId:string;batchId:string};
const distinct=(ids:readonly string[])=>[...new Set(ids)].sort();

const selected=`SELECT t.id,t.revision::text,t.source_observation_id AS "selectedObservation",a.account_id AS assignment,
 t.corrections,t.semantics,t.comment,t.analytics_override AS "analyticsOverride",t.decomposition,t.review_reasons AS "reviewReasons",
 jsonb_build_object('accountId',o.account_id,'operationDate',o.operation_date,'postedDate',o.posted_date,
  'amountMinor',o.amount_minor::text,'currency',o.currency,'sourceKind',o.source_kind,'operationAmountMinor',o.operation_amount_minor::text,
  'operationCurrency',o.operation_currency,'merchantText',o.merchant_text,'description',o.description,
  'bankCategory',o.bank_category,'bankRefHmac',o.bank_ref_hmac,'versions',o.versions) AS fact
 FROM finance.transaction t JOIN finance.source_observation o ON (o.user_id,o.id,o.transaction_id)=(t.user_id,t.source_observation_id,t.id)
 JOIN finance.observation_account a ON (a.user_id,a.observation_id)=(o.user_id,o.id)
 WHERE (${plannedObligationLockedOwnerSql}) AND t.user_id=$1 AND t.id=ANY($2::uuid[]) AND t.merged_into_id IS NULL ORDER BY t.id`;

/** Non-authorizing projection *after* current direct source proof and locks.
 * Each selected physical transaction is already its complete isolated graph
 * component: no inbound/outbound links, merge aliases or open duplicates.
 * Accounts/categories and all source observations used by reconciliation are
 * read by exactly those IDs. This never returns a synthetic payment result.
 *
 * Credit-card repayment is the exception: reconcile derives one review bit
 * from the owner's credit-purchase graph, not the selected row. The caller
 * may use its existing bounded full-graph fallback only for that case. */
export async function projectRecognitionDirectSettlementRowsLocked(db:PoolClient,ownerId:string,generation:string,revision:string,
 sources:DirectSources,budget:RecognitionWorkBudget):Promise<
  {kind:'exact';rows:OperationRow[]}|{kind:'needs_credit_graph'}|null>{
 if(!sources.length||sources.length>maxUpcomingDueLinks)return null;
 const ids=sources.map(s=>s.id);
 if(new Set(ids).size!==ids.length)return null;
 const state=(await db.query<{generation:string;revision:string;mode:Graph['loanMode']}>(`SELECT generation,revision::text,loan_mode AS mode
  FROM finance.workspace WHERE (${plannedObligationLockedOwnerSql}) AND user_id=$1`,[ownerId])).rows[0];
 if(!state||state.generation!==generation||state.revision!==revision)return null;
 const current=(await db.query<Selected>(selected,[ownerId,ids])).rows;
 if(current.length!==sources.length||current.some((row,i)=>row.id!==sources[i]!.id||row.revision!==sources[i]!.revision||
  row.selectedObservation!==sources[i]!.selectedObservation||row.decomposition))return null;
 budget.tick(current.length);
 if(current.some(r=>r.semantics.kind.value==='credit_card_repayment'))return {kind:'needs_credit_graph'};

 const expected=new Map(sources.flatMap(s=>s.observations.map(o=>[o.id,s.id] as const)));
 if(expected.size>maxDirectSettlementSources||expected.size!==sources.reduce((n,s)=>n+s.observations.length,0))return null;
 const observationIds=[...expected.keys()];
 const evidence=await sourceEvidence(db,ownerId,observationIds);
 if(evidence.length!==expected.size||evidence.some(o=>expected.get(o.id)!==o.transaction_id))return null;
 budget.tick(evidence.length);
 const byOperation=new Map<string,typeof evidence>();
 for(const o of evidence){const rows=byOperation.get(o.transaction_id)??[];rows.push(o);byOperation.set(o.transaction_id,rows);}
 const operations=current.map(({revision:_,selectedObservation,assignment,fact,...r})=>
  projectStoredFinanceOperation(r,selectedObservation,fact,assignment,byOperation.get(r.id)??[]));
 const accountIds=distinct(operations.map(r=>effective(r).accountId));
 const categoryIds=distinct(operations.flatMap(r=>[r.semantics.category.value,r.semantics.subcategory.value].filter((c):c is string=>c!==null)));
 const accounts=(await db.query<Account>(`SELECT id,bank_id AS "bankId",display_name AS name,account_type AS type,
  analytics_enabled AS "analyticsEnabled",default_visible AS "defaultVisible",loan_mode AS "loanMode",merged_into_id AS "mergedIntoId"
  FROM finance.account WHERE user_id=$1 AND id=ANY($2::uuid[]) ORDER BY id`,[ownerId,accountIds])).rows;
 if(accounts.length!==accountIds.length)return null;
 const categories=categoryIds.length?(await db.query<Category>(`SELECT id,name,parent_id AS "parentId",role,hidden
  FROM finance.category WHERE user_id=$1 AND id=ANY($2::uuid[]) ORDER BY id`,[ownerId,categoryIds])).rows:[];
 budget.tick(accounts.length+categories.length);
 // Read the same import metadata as operationsDataset separately from the
 // issuer's two-direction path; compare exact file pairs in the caller.
 const imports=(await db.query<ImportEdge>(`SELECT DISTINCT o.transaction_id AS "transactionId",f.id AS "fileId",f.batch_id AS "batchId"
  FROM finance.ingestion_row r JOIN finance.ingestion_file f ON (f.user_id,f.id)=(r.user_id,r.file_id)
  JOIN finance.source_observation o ON (o.user_id,o.id)=(r.user_id,r.observation_id)
  WHERE r.user_id=$1 AND r.observation_id=ANY($2::uuid[]) AND r.status='imported' AND f.cancelled_at IS NULL
  ORDER BY 1,2,3 LIMIT ${maxDirectSettlementSources+1}`,[ownerId,observationIds])).rows;
 if(imports.length>maxDirectSettlementSources||imports.some(r=>!ids.includes(r.transactionId)))return null;
 budget.tick(imports.length);
 const metadata=new Map<string,{fileId:string;batchId:string}[]>();
 for(const {transactionId,fileId,batchId} of imports){const own=metadata.get(transactionId)??[];own.push({fileId,batchId});metadata.set(transactionId,own);}
 const projection=reconcile({accounts,categories,operations,components:[],links:[],loanMode:state.mode}).operations;
 return {kind:'exact',rows:projection.map((r,i)=>({...r,classification:operations[i]!.semantics,comment:operations[i]!.comment,
  linked:false,imports:metadata.get(r.id)??[]}))};
}
