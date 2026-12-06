import type {PoolClient} from 'pg';
import type {operationsDataset} from './operations.ts';
import {statementPeriodStorageAvailable} from './import-profiles.ts';
import {statementCoverage} from '../../../packages/finance-core/src/statement-coverage.ts';
import type {DayRange,StatementInterval} from '../../../packages/finance-core/src/statement-coverage.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
type FileRow={id:string;from:string;through:string;rows_found:number;rows_reconciled:boolean;row_count:number;imported_count:number;account_count:number;account_id:string|null};
/** Same tenant and guarded financial snapshot as the budget report.
 * A deletion, cancellation, duplicate merge or reassignment must not leave
 * a stale positive coverage claim. Only a single surviving account qualifies. */
export async function readStatementCoverage(db:PoolClient,userId:string,dataset:Awaited<ReturnType<typeof operationsDataset>>,range:DayRange){
 const accounts=dataset.state.accounts.filter(a=>!a.mergedIntoId);
 if(!await statementPeriodStorageAvailable(db))return statementCoverage(range,accounts,[]);
 const rows=(await db.query<FileRow>(
  "WITH files AS (SELECT f.id,f.statement_from::text AS \"from\",f.statement_through::text AS through,f.rows_found,f.statement_rows_reconciled AS rows_reconciled FROM finance.ingestion_file f JOIN finance.ingestion_batch b ON (b.user_id,b.id)=(f.user_id,f.batch_id) WHERE f.user_id=$1 AND f.statement_from<=$3::date AND f.statement_through>=$2::date AND NOT f.blocked AND f.cancelled_at IS NULL AND b.status IN ('completed','partial') ORDER BY f.id LIMIT 1001) SELECT f.*,count(r.id)::int AS row_count,count(r.id) FILTER(WHERE r.status='imported' AND oa.account_id IS NOT NULL)::int AS imported_count,count(DISTINCT oa.account_id)::int AS account_count,min(oa.account_id::text) AS account_id FROM files f LEFT JOIN finance.ingestion_row r ON r.user_id=$1 AND r.file_id=f.id LEFT JOIN finance.observation_account oa ON oa.user_id=r.user_id AND oa.observation_id=r.observation_id GROUP BY f.id,f.\"from\",f.through,f.rows_found,f.rows_reconciled",
  [userId,range.from,range.through])).rows;
 if(rows.length>1000)return statementCoverage(range,accounts,[],true);
 const ids=new Set(rows.map(r=>r.id)),mapped=new Map<string,typeof dataset.operations>();
 for(const operation of dataset.operations)for(const id of new Set((operation.imports??[]).map(i=>i.fileId)))if(ids.has(id)){
  const list=mapped.get(id)??[];list.push(operation);mapped.set(id,list);
 }
 const intervals:StatementInterval[]=[];
 const active=new Set(accounts.map(a=>a.id));
 for(const r of rows){
  if(r.account_count!==1||!r.account_id||!active.has(r.account_id))continue;
  const ops=mapped.get(r.id)??[];
  const reconciled=r.rows_reconciled&&r.rows_found>0&&r.rows_found===r.row_count&&r.rows_found===r.imported_count&&ops.length===r.rows_found&&ops.every(o=>o.accountId===r.account_id&&
    (o.date.precision==='day'||o.date.sourceOffsetMinutes!==undefined&&o.date.sourceOffsetMinutes!==null)&&
    operationDay(o.date)>=r.from&&operationDay(o.date)<=r.through);
  intervals.push({fileId:r.id,accountId:r.account_id,from:r.from,through:r.through,reconciled});
 }
 return statementCoverage(range,accounts,intervals);
}
