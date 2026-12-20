import type { PoolClient } from 'pg';
import { uuid } from '../../../packages/finance-core/src/model.ts';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { plannedObligationLockedOwnerSql } from './analyzer-recognition-obligation-list-edges.ts';
import { verifyRecognitionPlannedObligationSource } from './analyzer-recognition-obligation-list-source.ts';
import type { RecognitionPlannedObligationSource } from './analyzer-recognition-obligation-list-source.ts';
import type { PlannedObligationBookRead } from './analyzer-recognition-obligation-list-lineage.ts';
import { materializeRecognitionPlannedObligationList } from './analyzer-recognition-obligation-list-lineage.ts';
import { snapshotProof as recognitionGlobalSnapshotProof } from './analyzer-recognition-publication-reader.ts';
import { pgRevision } from './analyzer-recognition-read-contract.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';
import { obligationBook } from './obligations.ts';
import { HttpError } from './types.ts';

// Read all current stamps together. The normal authenticated finance path
// already owns the access and workspace advisory xact locks. Verify their
// actual presence on this backend, not a caller boolean. Never set RLS,
// acquire an unlocked snapshot, begin/commit, initialize, or repair here.
// This is an internal seam, not an authorizer: the caller must have checked
// the server session, workspace entitlement and analyzer capability first.
const scopeStamps=`SELECT w.generation,w.revision::text AS "dataRevision",s.epoch::text AS "accessRevision",
   chat.epoch AS "chatEpoch",chat.erasure_revision::text AS "erasureRevision",p.timezone,
   g.generation AS "globalGeneration",g.revision::text AS "globalRevision",g.snapshot,g.invalidated`;
const scopeRelations=`FROM finance.workspace w
 JOIN identity.auth_user u ON u.id=w.user_id
 JOIN identity.security_state s ON s.user_id=w.user_id
 LEFT JOIN commerce.access_cycle a ON a.user_id=w.user_id
 JOIN finance.analyzer_chat chat ON chat.user_id=w.user_id AND chat.id=$2::uuid
 JOIN finance.assistant_profile p ON p.user_id=w.user_id
 JOIN finance.analyzer_globals g ON g.user_id=w.user_id
 WHERE w.user_id=$1 AND (${plannedObligationLockedOwnerSql})
   AND w.marketplace_catalog_initialized AND w.bank_events_repaired AND w.classifier_dictionary_initialized`;
const pinnedScope=`${scopeStamps},clock_timestamp() AS "observedAt" ${scopeRelations}
   AND u.email_verified AND s.status='active'
   AND CASE WHEN a.user_id IS NOT NULL THEN a.indefinite OR a.access_end>clock_timestamp()
       ELSE s.indefinite OR s.access_end>clock_timestamp() END`;
// A repeatable snapshot opened before acquiring the caller's advisory locks
// must not expose rows withdrawn in that gap. Lock current stamps before
// sampling time, then compare entitlement against that one sample.
const pinnedCurrentScope=`WITH owned AS MATERIALIZED(${scopeStamps},w.config_revision::text AS "configRevision",u.email_verified,s.status,
 CASE WHEN a.user_id IS NOT NULL THEN a.indefinite ELSE s.indefinite END AS indefinite,
 CASE WHEN a.user_id IS NOT NULL THEN a.access_end ELSE s.access_end END AS access_end
 ${scopeRelations} FOR SHARE OF w,u,s,chat,p,g), fixed AS MATERIALIZED(SELECT *,clock_timestamp() AS "observedAt" FROM owned)
 SELECT * FROM fixed WHERE email_verified AND status='active' AND (indefinite OR access_end>"observedAt")`;
type Stamps={generation:string;dataRevision:string;accessRevision:string;chatEpoch:string;erasureRevision:string;timezone:string;
  globalGeneration:string;globalRevision:string;snapshot:unknown;invalidated:boolean;observedAt:unknown;configRevision?:string};

/** Common bounded input. Same-transaction tenant and existing lock checks
 * precede the single schedule-table read. Nothing here issues display rights. */
export async function readRecognitionPlannedObligationBookLocked(db:PoolClient,scope:Readonly<TaskScope>,
  basis:JsonObject,budget:RecognitionWorkBudget,lockCurrentRows?:true):Promise<Readonly<{read:PlannedObligationBookRead;observedAt:unknown;configRevision?:string}>|null>{
  if(basis.globalScope!=='unfiltered'||scope.ownerId!==basis.ownerId||scope.chatId!==basis.chatId||
    scope.chatEpoch!==basis.chatEpoch||scope.generation!==basis.generation||!pgRevision(basis.dataRevision)||
    !pgRevision(basis.accessRevision)||!pgRevision(basis.erasureRevision))return null;
  try{
    budget.tick();
    if(typeof scope.ownerId!=='string'||!scope.ownerId||scope.ownerId.length>256||/[\x00-\x1f\x7f]/u.test(scope.ownerId)||
      uuid(scope.chatId)!==scope.chatId||uuid(scope.chatEpoch)!==scope.chatEpoch||uuid(scope.generation)!==scope.generation)return null;
    const {rows}=await db.query<Stamps>(lockCurrentRows?pinnedCurrentScope:pinnedScope,[scope.ownerId,scope.chatId]);
    const current=rows.length===1?rows[0]:undefined;
    if(!current||lockCurrentRows&&!pgRevision(current.configRevision)||current.invalidated!==false||current.generation!==scope.generation||current.globalGeneration!==scope.generation||
      current.chatEpoch!==scope.chatEpoch||current.dataRevision!==basis.dataRevision||current.accessRevision!==basis.accessRevision||
      current.erasureRevision!==basis.erasureRevision||current.timezone!==basis.timezone||!pgRevision(current.globalRevision))return null;
    const globalRevision=Number(current.globalRevision);
    if(!Number.isSafeInteger(globalRevision)||globalRevision!==basis.globalRevision)return null;
    const global=recognitionGlobalSnapshotProof(current.snapshot,globalRevision);
    if(global.globalScope!=='unfiltered'||global.globalSnapshotDigest!==basis.globalSnapshotDigest)return null;
    const book=await obligationBook(db,scope.ownerId,current.generation,true);
    if(book.entries.length>120)return null;
    return {read:{complete:true,book,pin:{...scope,globalRevision,globalSnapshotDigest:global.globalSnapshotDigest,
      dataRevision:current.dataRevision,accessRevision:current.accessRevision,erasureRevision:current.erasureRevision,timezone:current.timezone}},
      observedAt:current.observedAt,...(lockCurrentRows?{configRevision:current.configRevision!}:{})};
  }catch(error){
    if(error instanceof RecognitionWorkLimit||error instanceof TypeError||error instanceof HttpError&&error.code==='AI_CONTEXT_CHANGED')return null;
    throw error;
  }
}

/** Ephemeral selected terms and private lineage ONLY, not a C09 receipt,
 * financial reference, HTTP result, storage/replay permission or alternate
 * authorization entry point. The trusted caller keeps the same transaction
 * open and performs the usual final current check. Until C10 has verified
 * obligation dependencies and their deletion/restore rules, do not persist
 * or return these terms from the user-facing interface. */
export async function readRecognitionPlannedObligationListLocked(db:PoolClient,scope:Readonly<TaskScope>,
  proof:RecognitionPlannedObligationSource,source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  if(!verifyRecognitionPlannedObligationSource(proof,source,basis))return null;
  const snapshot=await readRecognitionPlannedObligationBookLocked(db,scope,basis,budget);
  return snapshot?materializeRecognitionPlannedObligationList(proof,source,basis,snapshot.read,budget):null;
}
