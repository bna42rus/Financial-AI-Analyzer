import type {PoolClient} from 'pg';
import type {operationsDataset} from './operations.ts';
import {statementPeriodStorageAvailable,statementPeriodV2StorageAvailable} from './import-profiles.ts';
import {statementCoverage} from '../../../packages/finance-core/src/statement-coverage.ts';
import type {DayRange,StatementInterval} from '../../../packages/finance-core/src/statement-coverage.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
type FileRow={id:string;from:string;through:string;rows_found:number;rows_reconciled:boolean;row_count:number;imported_count:number;account_count:number;account_id:string|null;statement_account_id:string|null};
/** Same tenant and guarded financial snapshot as the budget report.
 * A deletion, cancellation, duplicate merge or reassignment must not leave
 * a stale positive coverage claim. Only a single surviving account qualifies. */
export async function readStatementCoverage(db:PoolClient,userId:string,dataset:Awaited<ReturnType<typeof operationsDataset>>,range:DayRange,basis:'operation'|'posted'='operation'){
 const accounts=dataset.state.accounts.filter(a=>!a.mergedIntoId);
 if(!await statementPeriodStorageAvailable(db))return statementCoverage(range,accounts,[],false,basis);
 const extended=await statementPeriodV2StorageAvailable(db);
 const rows=(await db.query<FileRow>(
  "WITH files AS (SELECT f.id,f.statement_from::text AS \"from\",f.statement_through::text AS through,f.rows_found,f.statement_rows_reconciled AS rows_reconciled,"+(extended?"f.statement_account_id":"NULL::uuid")+" AS statement_account_id FROM finance.ingestion_file f JOIN finance.ingestion_batch b ON (b.user_id,b.id)=(f.user_id,f.batch_id) WHERE f.user_id=$1 AND f.statement_from<=$3::date AND f.statement_through>=$2::date AND f.statement_basis=$4 AND NOT f.blocked AND f.cancelled_at IS NULL AND b.status IN ('completed','partial') ORDER BY f.id LIMIT 1001) SELECT f.*,count(r.id)::int AS row_count,count(r.id) FILTER(WHERE r.status='imported' AND oa.account_id IS NOT NULL)::int AS imported_count,count(DISTINCT oa.account_id)::int AS account_count,min(oa.account_id::text) AS account_id FROM files f LEFT JOIN finance.ingestion_row r ON r.user_id=$1 AND r.file_id=f.id LEFT JOIN finance.observation_account oa ON oa.user_id=r.user_id AND oa.observation_id=r.observation_id GROUP BY f.id,f.\"from\",f.through,f.rows_found,f.rows_reconciled,f.statement_account_id",
  [userId,range.from,range.through,basis])).rows;
 if(rows.length>1000)return statementCoverage(range,accounts,[],true,basis);
 const ids=new Set(rows.map(r=>r.id)),mapped=new Map<string,typeof dataset.operations>();
 for(const operation of dataset.operations)for(const id of new Set((operation.imports??[]).map(i=>i.fileId)))if(ids.has(id)){
  const list=mapped.get(id)??[];list.push(operation);mapped.set(id,list);
 }
 const intervals:StatementInterval[]=[];
 const active=new Set(accounts.map(a=>a.id));
 for(const r of rows){
  const accountId=r.rows_found===0?r.statement_account_id:r.account_id;
  if(!accountId||!active.has(accountId)||r.rows_found>0&&r.account_count!==1)continue;
  const ops=mapped.get(r.id)??[];
  const dateFor=(o:typeof dataset.operations[number])=>basis==='posted'?o.postedDate:o.date;
  const knownDay=(o:typeof dataset.operations[number])=>{const d=dateFor(o);return d&&(d.precision==='day'||typeof d.sourceOffsetMinutes==='number')?operationDay(d):null;};
  const consistent=ops.every(o=>{const day=knownDay(o);return o.accountId===accountId&&day!==null&&day>=r.from&&day<=r.through;});
  // A contradictory known operation, or an unknown date on this account,
  // cannot support a zero-row claim. Recheck on every guarded snapshot.
  const contradictsEmpty=r.rows_found===0&&dataset.operations.some(o=>{
   if(o.accountId!==accountId)return false;
   const day=knownDay(o);return day===null||day>=r.from&&day<=r.through;
  });
  const reconciled=r.rows_reconciled&&r.rows_found===r.row_count&&r.rows_found===r.imported_count&&ops.length===r.rows_found&&consistent&&!contradictsEmpty;
  intervals.push({fileId:r.id,accountId,from:r.from,through:r.through,reconciled});
 }
 return statementCoverage(range,accounts,intervals,false,basis);
}
