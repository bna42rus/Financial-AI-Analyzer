import type { PoolClient } from 'pg';
import type { RegistrySelection } from '../../../packages/analyzer/src/cashflow-calendar.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { calendarDay } from '../../../packages/finance-core/src/budgets.ts';
import { dateFact,uuid } from '../../../packages/finance-core/src/model.ts';
import { plannedObligationLockedOwnerSql } from './analyzer-recognition-obligation-list-edges.ts';
import { exactRecognitionReconcileRequest,selectRecognitionReconcileTerms } from './analyzer-recognition-obligation-reconcile-candidate.ts';
import type { RecognitionObligationReconcilePin as Pin,RecognitionObligationReconcileWindow as Window }
 from './analyzer-recognition-obligation-reconcile-candidate.ts';
import { obligationBook,storedSettlements } from './obligations.ts';
import { freezeRecognitionValue,recognitionDigest } from './analyzer-recognition-wire.ts';
import { snapshotProof } from './analyzer-recognition-publication-reader.ts';
import { pgRevision } from './analyzer-recognition-read-contract.ts';
import { HttpError } from './types.ts';

const maxPhysical=512,maxPaths=16000,dayMs=86400000;
const id=(v:unknown):v is string=>typeof v==='string'&&v.length===36&&uuid(v)===v;
const day=(v:string)=>typeof v==='string'&&v.length===10&&!v.startsWith('0000-')&&
 (dateFact({precision:'day',date:v}) as {date:string}).date===v;
const between=(v:string,w:Window)=>v>=w.from&&v<=w.through;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
type ScopeRow={revision:string;timezone:string;globalRevision:string;invalidated:boolean;snapshot:unknown;now:Date};
type Physical={id:string;revision:string;selectedObservation:string};
type Path={physicalId:string;observationId:string;forwardRowId:string|null;rowId:string|null;reverseObservationId:string|null;
 rowStatus:string|null;fileId:string|null;blocked:boolean|null;fileCancelled:boolean|null;batchId:string|null;
 batchStatus:string|null;batchCancelled:boolean|null;batchGeneration:string|null};
export type RecognitionReconcileImportEdge=Readonly<{observationId:string;rowId:string;fileId:string;batchId:string}>;
type ObservedPath=Readonly<{id:string;source:'no_import_edges'}|{id:string;source:'live_import';edge:RecognitionReconcileImportEdge}>;

const currentScope=`SELECT w.revision::text,p.timezone,g.revision::text AS "globalRevision",g.invalidated,g.snapshot,clock_timestamp() AS now
 FROM finance.workspace w JOIN finance.analyzer_chat c ON c.user_id=w.user_id
 JOIN finance.assistant_profile p ON p.user_id=w.user_id
 JOIN finance.analyzer_globals g ON (g.user_id,g.generation)=(w.user_id,w.generation)
 JOIN identity.auth_user u ON u.id=w.user_id JOIN identity.security_state s ON s.user_id=w.user_id
 LEFT JOIN commerce.access_cycle a ON a.user_id=w.user_id
 WHERE (${plannedObligationLockedOwnerSql}) AND w.user_id=$1 AND c.id=$2::uuid AND c.epoch=$3::uuid AND w.generation=$4::uuid
   AND w.revision::text=$5 AND s.epoch::text=$6 AND c.erasure_revision::text=$7
   AND w.marketplace_catalog_initialized AND w.bank_events_repaired AND w.classifier_dictionary_initialized
   AND u.email_verified AND s.status='active' AND CASE WHEN a.user_id IS NOT NULL THEN a.indefinite OR a.access_end>clock_timestamp()
       ELSE s.indefinite OR s.access_end>clock_timestamp() END`;
// Derive, don't guess, the degenerate connected component containing one
// canonical physical transaction. If an alias or *any* linked edge exists,
// take no shortcut: a later graph-aware issuer must establish the closure.
const directPhysical=`SELECT t.id,t.revision::text,t.source_observation_id AS "selectedObservation" FROM finance.transaction t
 WHERE t.user_id=$1 AND t.id=ANY($2::uuid[]) AND t.merged_into_id IS NULL AND t.source_observation_id IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM finance.transaction p WHERE p.user_id=t.user_id AND p.merged_into_id=t.id)
 AND NOT EXISTS(SELECT 1 FROM finance.link l WHERE l.user_id=t.user_id AND l.source_id=t.id)
 AND NOT EXISTS(SELECT 1 FROM finance.link l WHERE l.user_id=t.user_id AND l.target_id=t.id)
 ORDER BY t.id FOR SHARE OF t`;
// Outgoing and incoming source pointers are deliberately read together. A
// filtered INNER JOIN would erase a broken, cancelled or unexpected edge and
// turn incomplete evidence into a false "manual" operation.
const directPaths=`WITH observations AS MATERIALIZED(
 SELECT o.transaction_id,o.id,o.import_row_id FROM finance.source_observation o
 WHERE o.user_id=$1 AND o.transaction_id=ANY($2::uuid[]) ORDER BY o.transaction_id,o.id LIMIT ${maxPaths+1}
), possible AS MATERIALIZED(
 SELECT r.id,r.observation_id,r.file_id,r.status FROM finance.ingestion_row r
 WHERE r.user_id=$1 AND (r.id IN (SELECT import_row_id FROM observations WHERE import_row_id IS NOT NULL)
   OR r.observation_id IN (SELECT id FROM observations))
 ORDER BY r.id LIMIT ${maxPaths+1}
)
SELECT o.transaction_id AS "physicalId",o.id AS "observationId",o.import_row_id AS "forwardRowId",
 r.id AS "rowId",r.observation_id AS "reverseObservationId",r.status AS "rowStatus",f.id AS "fileId",f.blocked,
 CASE WHEN f.id IS NOT NULL THEN f.cancelled_at IS NOT NULL END AS "fileCancelled",b.id AS "batchId",
 b.status AS "batchStatus",CASE WHEN b.id IS NOT NULL THEN b.cancelled_at IS NOT NULL END AS "batchCancelled",b.generation AS "batchGeneration"
 FROM observations o LEFT JOIN possible r ON r.id=o.import_row_id OR r.observation_id=o.id
 LEFT JOIN finance.ingestion_file f ON (f.user_id,f.id)=($1,r.file_id)
 LEFT JOIN finance.ingestion_batch b ON (b.user_id,b.id)=($1,f.batch_id)
 ORDER BY o.transaction_id,o.id,r.id LIMIT ${maxPaths+1}`;

function bindDirectPaths(physical:readonly Physical[],paths:readonly Path[],generation:string,budget:RecognitionWorkBudget){
 if(paths.length>maxPaths)return null;
 const byId=new Map<string,Map<string,ObservedPath>>();
 for(const {id:physicalId,revision,selectedObservation} of physical){
  budget.tick();
  if(!id(physicalId)||byId.has(physicalId)||!pgRevision(revision)||!id(selectedObservation))return null;
  byId.set(physicalId,new Map());
 }
 const seen=new Set<string>(),seenRows=new Set<string>();
 for(const p of paths){
  budget.tick();
  const observations=byId.get(p.physicalId);
  if(!observations||!id(p.observationId)||seen.has(p.observationId))return null;
  seen.add(p.observationId);
  if(p.forwardRowId===null&&p.rowId===null&&p.reverseObservationId===null&&p.rowStatus===null&&p.fileId===null&&p.blocked===null&&
   p.fileCancelled===null&&p.batchId===null&&p.batchStatus===null&&p.batchCancelled===null&&p.batchGeneration===null)
    observations.set(p.observationId,{id:p.observationId,source:'no_import_edges'});
  else{
   if(!id(p.rowId)||p.forwardRowId!==p.rowId||p.reverseObservationId!==p.observationId||seenRows.has(p.rowId)||
    p.rowStatus!=='imported'||!id(p.fileId)||!id(p.batchId)||p.blocked!==false||p.fileCancelled!==false||
    p.batchCancelled!==false||p.batchGeneration!==generation||(p.batchStatus!=='completed'&&p.batchStatus!=='partial'))return null;
   seenRows.add(p.rowId);
   observations.set(p.observationId,{id:p.observationId,source:'live_import',
    edge:{observationId:p.observationId,rowId:p.rowId,fileId:p.fileId,batchId:p.batchId}});
  }
 }
 if(physical.some(t=>!byId.get(t.id)?.has(t.selectedObservation)))return null;
 return physical.map(t=>({id:t.id,canonicalId:t.id,revision:t.revision,selectedObservation:t.selectedObservation,
  observations:[...byId.get(t.id)!.values()].sort((a,b)=>cmp(a.id,b.id))}));
}

/** Internal dormant input boundary. The caller must already hold the live
 * authorized transaction; no role/GUC changes, initialization, view reload,
 * writes, OperationRow synthesis, empty fallback or publishing here. The
 * scope covers recorded sources for the direct physical case only. The
 * resulting DTO is not a C04 proof, C09 certificate, or paid-status answer. */
export async function readRecognitionReconcileLiveInputsLocked(db:PoolClient,pin:Pin,window:Window,selection:RegistrySelection,
 budget:RecognitionWorkBudget){
 try{
  budget.tick();
  if(!exactRecognitionReconcileRequest(pin,window,selection))return null;
  const current=(await db.query<ScopeRow>(currentScope,[pin.ownerId,pin.chatId,pin.chatEpoch,pin.generation,pin.dataRevision,
   pin.accessRevision,pin.erasureRevision])).rows[0];
  if(!current||current.revision!==pin.dataRevision||current.invalidated!==false||current.timezone!==pin.timezone||
   current.globalRevision!==String(pin.globalRevision)||!(current.now instanceof Date)||!Number.isFinite(current.now.getTime())||
   Date.parse(pin.asOf)>current.now.getTime())return null;
  const global=snapshotProof(current.snapshot,pin.globalRevision);
  if(global.globalScope!=='unfiltered'||global.globalSnapshotDigest!==pin.globalSnapshotDigest)return null;
  const today=calendarDay(new Date(pin.asOf),pin.timezone);
  const book=await obligationBook(db,pin.ownerId,pin.generation,true),terms=selectRecognitionReconcileTerms(book,pin,selection,budget);
  if(!terms)return null;
  const stored=terms.selected.length?await storedSettlements(db,pin.ownerId,terms.selected,window.from,window.through):[];
  if(stored.length>maxPhysical)return null;
  const settlements=stored.map(s=>{
   budget.tick();
   if(!id(s.id)||!terms.own.has(s.obligation_id)||!day(s.due_date)||!day(s.actual_date)||
     !between(s.due_date,window)&&!between(s.actual_date,window))throw new TypeError('RECONCILE_SCOPE_CHANGED');
   const distance=Math.abs(Date.parse(s.due_date)-Date.parse(s.actual_date))/dayMs;
   return {id:s.id,obligationId:s.obligation_id,dueDate:s.due_date,recordDigest:recognitionDigest(s),
    dueInWindow:between(s.due_date,window),actualInWindow:between(s.actual_date,window),
    eligibleDateBounds:s.actual_date<=today&&distance<=31};
  }).sort((a,b)=>cmp(a.id,b.id));
  const ids=settlements.map(s=>s.id);
  if(ids.length!==new Set(ids).size)return null;
  const physical=ids.length?(await db.query<Physical>(directPhysical,[pin.ownerId,ids])).rows:[];
  if(physical.length!==ids.length||physical.some((t,i)=>t.id!==ids[i]))return null;
  const paths=ids.length?(await db.query<Path>(directPaths,[pin.ownerId,ids])).rows:[];
  const operations=bindDirectPaths(physical,paths,pin.generation,budget);if(!operations)return null;
  // Do not cache raw settlements, terms, classifications, labels or amounts.
  return freezeRecognitionValue({status:'locked_direct_source_inputs_only' as const,pinDigest:recognitionDigest({...pin}),
   window:{...window},obligations:terms.termEdges,settlements,operations});
 }catch(error){if(error instanceof TypeError||error instanceof RangeError||error instanceof RecognitionWorkLimit||
   error instanceof HttpError&&[400,409].includes(error.status))return null;throw error;}
}
