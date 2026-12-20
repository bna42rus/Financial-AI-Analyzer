import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {dateFact,facet,operationDay} from '../../../packages/finance-core/src/model.ts';
import {cleanBankText} from '../../../packages/imports/src/bank-description.ts';
import type {CategoryOriginScope} from './analyzer-recognition-category-origin-scope.ts';
import {pgRevision} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const minor=/^(?:0|-?[1-9][0-9]{0,62})$(?![\s\S])/u;
const civil=/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$(?![\s\S])/u;
const dayMillis=86_400_000, matchKey=(v:string)=>v.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
type Period=Readonly<{start:string;end:string}>;
type CandidateRow={id:string;revision:string;observationId:string;observationOperationId:string;decomposition:boolean;
 occurred:unknown;minor:string;merchant:string;kind:string;role:string;category:unknown;subcategory:unknown};
type JournalRow={id:string;revision:string;undone:boolean;actionKind:string;actionTarget:string;assigned:unknown;
 beforeFacet:unknown;afterFacet:unknown;afterParent:unknown;eventObservationId:string;eventRevision:string};

/** No category prefilter: two rows with the same merchant in the window
 * stay ambiguous even when only one matches the proposed category. This
 * read exports no amount and consumes only fields needed for identity. */
async function uniqueOriginOperation(db:PoolClient,ownerId:string,scope:CategoryOriginScope,period:Period,timezone:string,budget:RecognitionWorkBudget){
 const floor=new Date(Date.parse(period.start)-dayMillis).toISOString().slice(0,10),
  ceiling=new Date(Date.parse(period.end)+dayMillis).toISOString().slice(0,10);
 const {rows}=await db.query<CandidateRow>(`WITH owned AS (
  SELECT t.id,t.revision::text,t.source_observation_id AS "observationId",o.transaction_id AS "observationOperationId",t.decomposition,
    COALESCE(t.corrections->'operationDate',o.operation_date) AS occurred,
    COALESCE(t.corrections->>'amountMinor',o.amount_minor::text) AS minor,t.semantics #>> '{merchant,value}' AS merchant,
    t.semantics #>> '{kind,value}' AS kind,t.semantics #>> '{role,value}' AS role,t.semantics->'category' AS category,t.semantics->'subcategory' AS subcategory
  FROM finance.transaction t JOIN finance.source_observation o ON (o.user_id,o.id)=(t.user_id,t.source_observation_id)
  WHERE t.user_id=$1 AND t.merged_into_id IS NULL)
 SELECT * FROM owned WHERE
   (occurred->>'precision'='day' AND occurred->>'date'>=$2 AND occurred->>'date'<$3) OR
   (occurred->>'precision'='instant' AND left(occurred->>'instant',10)>=$4 AND left(occurred->>'instant',10)<$5) OR
   COALESCE(occurred->>'precision','') NOT IN ('day','instant') OR
   (occurred->>'precision'='day' AND occurred->>'date' IS NULL) OR
   (occurred->>'precision'='instant' AND occurred->>'instant' IS NULL)
 ORDER BY id LIMIT 1001`,[ownerId,period.start,period.end,floor,ceiling]);
 budget.tick(rows.length+1);
 if(rows.length>1000)return null;
 const wanted=matchKey(scope.merchant),inPeriod=(day:string)=>day>=period.start&&day<period.end;
 let chosen:{row:CandidateRow;day:string}|undefined;
 for(const row of rows){
  if(typeof row.merchant!=='string')return null;
  const merchant=cleanBankText(row.merchant,160);
  if(matchKey(merchant)!==wanted)continue;
  if(!minor.test(row.minor)||typeof row.kind!=='string')return null;
  if(BigInt(row.minor)>=0n||scope.metric==='purchase'&&row.kind!=='purchase')continue;
  let day:string;
  try{
   const source=dateFact(row.occurred);day=operationDay(source);
   if(source.precision==='instant'){
    const local=profileCalendar(new Date(source.instant),timezone).currentDate;
    if(!inPeriod(local)&&!inPeriod(day)&&source.sourceOffsetMinutes!=null)continue;
    if(source.sourceOffsetMinutes==null||local!==day||!civil.test(day))return null;
   }
  }catch{return null;}
  if(!inPeriod(day))continue;
  if(chosen||merchant!==scope.merchant||row.decomposition||!uuid.test(row.id)||!uuid.test(row.observationId)||
    row.observationOperationId!==row.id||!pgRevision(row.revision))return null;
  chosen={row,day};
 }
 return chosen??null;
}

/** The latest actual change to the requested facet must be a committed,
 * retained direct patch of this operation, with a matching real before and
 * after image. A material undo, bulk reclassification, imported current
 * label or a rule-only current facet cannot stand in for that event. */
async function latestDirectAssignment(db:PoolClient,ownerId:string,basis:JsonObject,row:CandidateRow,target:CategoryOriginScope['category']){
 const field=target.parentId?'subcategory':'category',patch=target.parentId?'subcategoryId':'categoryId',after=facet(target.id,'user',true);
 if(row.role!=='expense'||!same(row[field],after))return null;
 const p=row.category as {value?:unknown}|null;
 if(target.parentId&&(!p||p.value!==target.parentId))return null;
 const {rows:[event,other]}=await db.query<JournalRow>(`SELECT a.id,a.committed_revision::text AS revision,a.undone,
  a.intent #>> '{canonical,kind}' AS "actionKind",a.intent #>> '{canonical,id}' AS "actionTarget",
  a.intent #> ARRAY['canonical','patch',$5::text] AS assigned,
  c.entry #> ARRAY['before','values','semantics',$4::text] AS "beforeFacet",
  c.entry #> ARRAY['after','values','semantics',$4::text] AS "afterFacet",
  c.entry #>> '{after,values,semantics,category,value}' AS "afterParent",
  c.entry #>> '{after,values,source_observation_id}' AS "eventObservationId",
  c.entry #>> '{after,revision}' AS "eventRevision"
  FROM finance.action a CROSS JOIN LATERAL jsonb_array_elements(a.change_set) c(entry)
  WHERE a.user_id=$1 AND a.generation=$2 AND a.status='committed' AND a.committed_revision<=$6::bigint
   AND a.affected_operation_ids @> ARRAY[$3::uuid] AND a.committed_at>clock_timestamp()-interval '30 days'
   AND c.entry->>'kind'='operation' AND c.entry->>'id'=$3::text
   AND c.entry #> ARRAY['before','values','semantics',$4::text] IS DISTINCT FROM c.entry #> ARRAY['after','values','semantics',$4::text]
  ORDER BY a.committed_revision DESC,a.id LIMIT 2 FOR SHARE OF a`,[ownerId,basis.generation,row.id,field,patch,basis.dataRevision]);
 if(!event||other?.revision===event.revision||!uuid.test(event.id)||!pgRevision(event.revision)||!pgRevision(event.eventRevision)||
  BigInt(event.eventRevision)>BigInt(row.revision)||event.undone!==false||event.actionKind!=='operation'||event.actionTarget!==row.id||
  event.assigned!==target.id||!event.beforeFacet||same(event.beforeFacet,event.afterFacet)||!same(event.afterFacet,after)||
  event.eventObservationId!==row.observationId||event.afterParent!==(target.parentId??target.id))return null;
 return {field,actionId:event.id,actionRevision:event.revision,eventRevision:event.eventRevision,
  beforeFacet:event.beforeFacet,afterFacet:event.afterFacet,categoryId:target.id,parentId:target.parentId};
}

export async function readCategoryOriginObservation(db:PoolClient,ownerId:string,scope:CategoryOriginScope,period:Period,basis:JsonObject,budget:RecognitionWorkBudget){
 const timezone=basis.timezone;
 if(basis.ownerId!==ownerId||typeof timezone!=='string'||typeof basis.generation!=='string'||!pgRevision(basis.dataRevision))return null;
 const target=scope.category;
 const {rows:[current]}=await db.query('SELECT id,name,parent_id AS "parentId",hidden FROM finance.category WHERE user_id=$1 AND id=$2 FOR SHARE',[ownerId,target.id]);
 if(!same(current,{...target,hidden:false}))return null;
 const selected=await uniqueOriginOperation(db,ownerId,scope,period,timezone,budget);
 if(!selected)return null;
 const {row,day}=selected,event=await latestDirectAssignment(db,ownerId,basis,row,target);
 if(!event)return null;
 const {rows}=await db.query<{id:string}>(`SELECT DISTINCT f.id FROM finance.source_observation o
  JOIN finance.ingestion_row r ON (r.user_id,r.observation_id)=(o.user_id,o.id)
  JOIN finance.ingestion_file f ON (f.user_id,f.id)=(r.user_id,r.file_id)
  WHERE o.user_id=$1 AND finance.canonical_operation(o.user_id,o.transaction_id)=$2 AND r.status='imported' AND f.cancelled_at IS NULL
  ORDER BY f.id LIMIT 101`,[ownerId,row.id]);
 if(rows.length>100||rows.some(r=>!uuid.test(r.id)))return null;
 budget.tick(rows.length+1);
 return freezeRecognitionValue({value:{category:target.name,day,source:'user',userVerified:true} as const,
  assignmentDigest:recognitionDigest({event,operationId:row.id,operationRevision:row.revision,observationId:row.observationId,day}),
  transactions:[row.id],statements:rows.map(r=>r.id)});
}
