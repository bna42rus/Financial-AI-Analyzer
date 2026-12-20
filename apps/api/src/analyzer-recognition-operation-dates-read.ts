import type {PoolClient} from 'pg';
import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {mergeBankCalendar} from '../../../packages/finance-core/src/bank-calendar.ts';
import {dateFact,operationDay} from '../../../packages/finance-core/src/model.ts';
import type {BankDate} from '../../../packages/finance-core/src/model.ts';
import {pgRevision} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

export const operationDatesId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const minor=/^(?:0|-?[1-9][0-9]{0,62})$(?![\s\S])/u;
const shift=(day:string,n:number)=>new Date(Date.parse(day)+n*86_400_000).toISOString().slice(0,10);
export type OperationDatesScope=Readonly<{day:string;minor:string;today:string}>;
type Row={id:string;revision:string;observationId:string;observationOperationId:string;decomposition:boolean;
 occurred:unknown;posted:unknown;correctedOperation:boolean;correctedPosted:boolean;
 amountMinor:string;kind:string;sourceKind:string;possibleDuplicate:boolean};
type SourceRow={id:string;operationId:string;operationDate:unknown;postedDate:unknown;fileId:string|null;eligible:boolean};
type Source=Readonly<{id:string;operationDate:BankDate;postedDate:BankDate|null;fileId:string|null}>;

/** Only current canonical-operation observations, never a match by amount or
 * chosen bank. Resolve conflicting offsets with the same authority as Finance. */
export async function readOperationDateSources(db:PoolClient,ownerId:string,ids:readonly string[],budget:RecognitionWorkBudget){
 const {rows}=await db.query<SourceRow>(`SELECT o.id,c.operation_id AS "operationId",o.operation_date AS "operationDate",o.posted_date AS "postedDate",f.id AS "fileId",
  CASE WHEN o.import_row_id IS NULL THEN NOT EXISTS (SELECT 1 FROM finance.ingestion_row i WHERE i.user_id=o.user_id AND i.observation_id=o.id)
    ELSE r.observation_id=o.id AND r.status='imported' AND NOT f.blocked AND f.cancelled_at IS NULL AND b.status IN ('completed','partial') END AS eligible
 FROM finance.source_observation o CROSS JOIN LATERAL (SELECT finance.canonical_operation(o.user_id,o.transaction_id) AS operation_id) c
 LEFT JOIN finance.ingestion_row r ON (r.user_id,r.id)=(o.user_id,o.import_row_id)
 LEFT JOIN finance.ingestion_file f ON (f.user_id,f.id)=(r.user_id,r.file_id)
 LEFT JOIN finance.ingestion_batch b ON (b.user_id,b.id)=(f.user_id,f.batch_id)
 WHERE o.user_id=$1 AND c.operation_id=ANY($2::uuid[]) ORDER BY c.operation_id,o.id LIMIT 4001`,[ownerId,ids]);
 budget.tick(rows.length+1);
 if(rows.length>4000)return null;
 const byOperation=new Map<string,Source[]>();
 for(const row of rows){
  if(row.eligible!==true||!operationDatesId.test(row.id)||row.fileId!==null&&!operationDatesId.test(row.fileId))return null;
  const series=byOperation.get(row.operationId)??[];
  if(series.length===100)return null;
  try{series.push({id:row.id,operationDate:dateFact(row.operationDate),postedDate:row.postedDate===null?null:dateFact(row.postedDate),fileId:row.fileId});}
  catch{return null;}
  byOperation.set(row.operationId,series);
 }
 return byOperation;
}

export function verifiedOperationDatesDay(value:unknown):value is string{
 if(typeof value!=='string'||!/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$(?![\s\S])/u.test(value))return false;
 try{return dateFact({precision:'day',date:value}).precision==='day';}catch{return false;}
}

/** An exact individual source observation, not proof of statement completeness.
 * The booked RUB amount and effective operation day select the purchase. Posting
 * date is a separate observed property, never a disambiguator or fallback. */
export async function readOperationDatesObservation(db:PoolClient,ownerId:string,scope:OperationDatesScope,basis:JsonObject,budget:RecognitionWorkBudget){
 const {timezone,dataRevision}=basis;
 if(basis.ownerId!==ownerId||typeof timezone!=='string'||!pgRevision(dataRevision)||!verifiedOperationDatesDay(scope.day))return null;
 const {rows}=await db.query<Row>(`SELECT t.id,t.revision::text,t.source_observation_id AS "observationId",o.transaction_id AS "observationOperationId",t.decomposition,
  selected.occurred,selected.posted,selected.minor AS "amountMinor",
  t.corrections ? 'operationDate' AS "correctedOperation",t.corrections ? 'postedDate' AS "correctedPosted",
  t.semantics #>> '{kind,value}' AS kind,o.source_kind AS "sourceKind",
  t.review_reasons ? 'possible_duplicate' AS "possibleDuplicate"
 FROM finance.transaction t JOIN finance.source_observation o ON (o.user_id,o.id)=(t.user_id,t.source_observation_id)
 CROSS JOIN LATERAL (SELECT COALESCE(t.corrections->'operationDate',o.operation_date) AS occurred,
  COALESCE(t.corrections->'postedDate',o.posted_date) AS posted,COALESCE(t.corrections->>'amountMinor',o.amount_minor::text) AS minor) selected
 WHERE t.user_id=$1 AND t.merged_into_id IS NULL AND (t.semantics #>> '{kind,value}'='purchase' OR o.source_kind='purchase')
   AND ((selected.occurred->>'precision'='day' AND selected.occurred->>'date'=$2)
    OR (selected.occurred->>'precision'='instant' AND left(selected.occurred->>'instant',10) BETWEEN $3 AND $4)
    OR COALESCE(selected.occurred->>'precision','') NOT IN ('day','instant')
    OR (selected.occurred->>'precision'='day' AND selected.occurred->>'date' IS NULL)
    OR (selected.occurred->>'precision'='instant' AND selected.occurred->>'instant' IS NULL))
 ORDER BY t.id LIMIT 1001 FOR SHARE OF t`,[ownerId,scope.day,shift(scope.day,-1),shift(scope.day,1)]);
 budget.tick(rows.length+1);
 if(rows.length>1000||rows.some(row=>!minor.test(row.amountMinor)))return null;
 const candidates=rows.filter(row=>row.amountMinor===scope.minor||row.amountMinor===`-${scope.minor}`);
 if(!candidates.length||candidates.some(row=>!operationDatesId.test(row.id)))return null;
 const evidence=await readOperationDateSources(db,ownerId,candidates.map(row=>row.id),budget);
 if(!evidence)return null;
 let chosen:{row:Row;primary:Source;sources:Source[];occurred:BankDate}|undefined;
 for(const row of candidates){
  const sources=evidence.get(row.id),primary=sources?.find(s=>s.id===row.observationId);
  if(!sources||!primary)return null;
  let occurred:BankDate;
  try{
   const resolution=row.correctedOperation?{date:dateFact(row.occurred),conflict:false}:
    mergeBankCalendar(primary.operationDate,sources.map(s=>s.operationDate));
   if(resolution.conflict)return null;
   occurred=resolution.date;
   const day=operationDay(occurred);
   if(occurred.precision==='instant'){
    const profile=profileCalendar(new Date(occurred.instant),timezone).currentDate;
    if(day!==scope.day&&profile!==scope.day&&occurred.sourceOffsetMinutes!=null)continue;
    if(occurred.sourceOffsetMinutes==null||day!==profile)return null;
   }
   if(day!==scope.day)continue;
  }catch{return null;}
  if(chosen||row.kind!=='purchase'||row.sourceKind!=='purchase'||row.amountMinor!==`-${scope.minor}`||row.decomposition||row.possibleDuplicate||
    row.observationOperationId!==row.id||!pgRevision(row.revision)||BigInt(row.revision)>BigInt(dataRevision))return null;
  chosen={row,primary,sources,occurred};
 }
 if(!chosen)return null;
 const {row,primary,sources,occurred}=chosen;
 let postedDay:string|null=null,posted:BankDate|null=null;
 try{
  // The domain never fills a missing primary posting date from another
  // observation; it merges existing clock evidence for a known instant/day.
  const resolution=row.correctedPosted?{date:row.posted===null?null:dateFact(row.posted),conflict:false}:
   primary.postedDate===null?{date:null,conflict:false}:mergeBankCalendar(primary.postedDate,sources.flatMap(s=>s.postedDate?[s.postedDate]:[]));
  if(resolution.conflict)return null;
  posted=resolution.date;
  if(posted){
   if(posted.precision==='instant'&&posted.sourceOffsetMinutes==null)return null;
   postedDay=operationDay(posted);
   if(!verifiedOperationDatesDay(postedDay)||postedDay>scope.today)return null;
  }
 }catch{return null;}
 const files=[...new Set(sources.flatMap(s=>s.fileId?[s.fileId]:[]))].sort();
 const value=freezeRecognitionValue({operationDay:scope.day,postedDay,correctedOperation:row.correctedOperation,correctedPosted:row.correctedPosted});
 return freezeRecognitionValue({value,sourceFactDigest:recognitionDigest({id:row.id,revision:row.revision,observation:row.observationId,
  sources,effectiveDates:[occurred,posted],bookedMinor:row.amountMinor,value,files}),transactions:[row.id],statements:files});
}
