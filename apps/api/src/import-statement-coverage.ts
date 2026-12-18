import type {PoolClient} from 'pg';
import type {operationsDataset} from './operations.ts';
import {statementCoverageCapabilities} from './import-profiles.ts';
import {statementCoverage} from '../../../packages/finance-core/src/statement-coverage.ts';
import type {DayRange,StatementInterval} from '../../../packages/finance-core/src/statement-coverage.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {conflictingStatementBalances,applyBalanceConflicts} from '../../../packages/finance-core/src/statement-balance-continuity.ts';
import type {BalanceInterval} from '../../../packages/finance-core/src/statement-balance-continuity.ts';
import {reconcilesStatementTotals,statementTotalsVersion} from '../../../packages/imports/src/statement-totals.ts';
type FileRow={id:string;from:string;through:string;rows_found:number;rows_reconciled:boolean;row_count:number;imported_count:number;account_count:number;account_id:string|null;source_account_count:number;source_account_id:string|null;statement_account_id:string|null;totals_status:string|null;opening_minor:string|null;closing_minor:string|null;credit_minor:string|null;debit_minor:string|null};
/** Same tenant and guarded financial snapshot as the budget report.
 * A deletion, cancellation, duplicate merge or reassignment must not leave
 * a stale positive coverage claim. Only a single surviving account qualifies. */
export async function readStatementCoverage(db:PoolClient,userId:string,dataset:Awaited<ReturnType<typeof operationsDataset>>,range:DayRange,basis:'operation'|'posted'='operation'){
 return (await readStatementCoverageWithLineage(db,userId,dataset,range,basis)).coverage;
}

/** Bounded, private dependency superset. Keep file IDs out of presentation
 * and use them only in the same guarded transaction as answer publication. */
export async function readStatementCoverageWithLineage(db:PoolClient,userId:string,dataset:Awaited<ReturnType<typeof operationsDataset>>,range:DayRange,basis:'operation'|'posted'='operation'){
 const accounts=dataset.state.accounts.filter(a=>!a.mergedIntoId);
 const {period,extended,totals}=await statementCoverageCapabilities(db);
 if(!period)return {coverage:statementCoverage(range,accounts,[],false,basis),fileIds:[] as readonly string[],intervals:[] as readonly StatementInterval[]};
 const rows=(await db.query<FileRow>(
  "WITH files AS (SELECT f.id,f.statement_from::text AS \"from\",f.statement_through::text AS through,f.rows_found,f.statement_rows_reconciled AS rows_reconciled,"+(extended?"f.statement_account_id":"NULL::uuid")+" AS statement_account_id,"+(totals?"f.statement_totals_status AS totals_status,f.statement_opening_minor::text AS opening_minor,f.statement_closing_minor::text AS closing_minor,f.statement_credit_minor::text AS credit_minor,f.statement_debit_minor::text AS debit_minor":"NULL::text AS totals_status,NULL::text AS opening_minor,NULL::text AS closing_minor,NULL::text AS credit_minor,NULL::text AS debit_minor")+" FROM finance.ingestion_file f JOIN finance.ingestion_batch b ON (b.user_id,b.id)=(f.user_id,f.batch_id) WHERE f.user_id=$1 AND f.statement_from<=$3::date AND f.statement_through>=$2::date AND f.statement_basis=$4 AND NOT f.blocked AND f.cancelled_at IS NULL AND b.status IN ('completed','partial') ORDER BY f.id LIMIT 1001) SELECT f.*,count(r.id)::int AS row_count,count(r.id) FILTER(WHERE r.status='imported' AND oa.account_id IS NOT NULL)::int AS imported_count,count(DISTINCT oa.account_id)::int AS account_count,min(oa.account_id::text) AS account_id,count(DISTINCT src.account_id)::int AS source_account_count,min(src.account_id::text) AS source_account_id FROM files f LEFT JOIN finance.ingestion_row r ON r.user_id=$1 AND r.file_id=f.id LEFT JOIN finance.observation_account oa ON oa.user_id=r.user_id AND oa.observation_id=r.observation_id LEFT JOIN finance.source_observation src ON src.user_id=r.user_id AND src.id=r.observation_id GROUP BY f.id,f.\"from\",f.through,f.rows_found,f.rows_reconciled,f.statement_account_id,f.totals_status,f.opening_minor,f.closing_minor,f.credit_minor,f.debit_minor",
  [userId,range.from,range.through,basis])).rows;
 if(rows.length>1000)return {coverage:statementCoverage(range,accounts,[],true,basis),fileIds:[] as readonly string[],intervals:[] as readonly StatementInterval[]};
 const ids=new Set(rows.map(r=>r.id)),mapped=new Map<string,typeof dataset.operations>();
 for(const operation of dataset.operations)for(const id of new Set((operation.imports??[]).map(i=>i.fileId)))if(ids.has(id)){
  const list=mapped.get(id)??[];list.push(operation);mapped.set(id,list);
 }
 const intervals:StatementInterval[]=[],balances:BalanceInterval[]=[];
 const dateFor=(o:typeof dataset.operations[number])=>basis==='posted'?o.postedDate:o.date;
 const knownDay=(o:typeof dataset.operations[number])=>{const d=dateFor(o);return d&&(d.precision==='day'||typeof d.sourceOffsetMinutes==='number')?operationDay(d):null;};
 // Preindex account calendars once instead of rescanning all operations
 // for every statement. The count excludes neither analytics categories
 // nor neutral/hidden movements: bank reconciliation is about all rows.
 const calendars=new Map<string,{days:string[];unknown:number}>();
 for(const o of dataset.operations){
  const c=calendars.get(o.accountId)??{days:[],unknown:0},day=knownDay(o);
  if(day===null)c.unknown++;else c.days.push(day);
  calendars.set(o.accountId,c);
 }
 for(const c of calendars.values())c.days.sort();
 function bound(days:readonly string[],value:string,inclusive:boolean){let lo=0,hi=days.length;while(lo<hi){const mid=(lo+hi)>>1;if(days[mid]!<value||inclusive&&days[mid]===value)lo=mid+1;else hi=mid;}return lo;}
 function countInRange(accountId:string,from:string,through:string){const c=calendars.get(accountId);return c?{known:bound(c.days,through,true)-bound(c.days,from,false),unknown:c.unknown}:{known:0,unknown:0};}
 const active=new Set(accounts.map(a=>a.id));
 for(const r of rows){
  const accountId=r.rows_found===0?r.statement_account_id:r.account_id;
  if(!accountId||!active.has(accountId)||r.rows_found>0&&r.account_count!==1)continue;
  const ops=mapped.get(r.id)??[];
  // Empty statements carry an explicit stored account. For nonempty files
  // the immutable source accounts, not the mutable observation assignments,
  // identify the original account of the declared bank interval.
  const originalAccount=r.rows_found===0||r.source_account_count===1&&r.source_account_id===accountId;
  const consistent=originalAccount&&(r.statement_account_id===null||r.statement_account_id===accountId)&&ops.every(o=>{const day=knownDay(o);return o.accountId===accountId&&day!==null&&day>=r.from&&day<=r.through;});
  // Extra known activity or an unknown date contradicts full coverage even
  // when the file only declares a row count rather than monetary totals.
  // Other accounts and non-overlapping dates do not invalidate this interval.
  const accountCounts=countInRange(accountId,r.from,r.through);
  const additionalActivity=accountCounts.unknown>0||accountCounts.known!==ops.length;
  const balanced=r.totals_status===null||r.totals_status==='reconciled'&&r.opening_minor!==null&&r.closing_minor!==null&&r.credit_minor!==null&&r.debit_minor!==null&&reconcilesStatementTotals({version:statementTotalsVersion,status:'declared',openingMinor:r.opening_minor,closingMinor:r.closing_minor,creditMinor:r.credit_minor,debitMinor:r.debit_minor},ops);
  const reconciled=r.rows_reconciled&&r.rows_found===r.row_count&&r.rows_found===r.imported_count&&ops.length===r.rows_found&&consistent&&!additionalActivity&&balanced;
  intervals.push({fileId:r.id,accountId,from:r.from,through:r.through,reconciled});
  if(reconciled&&r.totals_status==='reconciled'&&r.opening_minor!==null&&r.closing_minor!==null)balances.push({fileId:r.id,accountId,from:r.from,through:r.through,openingMinor:r.opening_minor,closingMinor:r.closing_minor,flows:ops.map(o=>({date:knownDay(o)!,amountMinor:o.amountMinor}))});
 }
 const conflicts=conflictingStatementBalances(range,balances);
 const classified=applyBalanceConflicts(intervals,conflicts);
 return {coverage:statementCoverage(range,accounts,classified,false,basis),
  fileIds:Object.freeze(intervals.map(interval=>interval.fileId).sort()),intervals:Object.freeze(classified)};
}
