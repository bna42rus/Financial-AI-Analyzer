import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {readRecognitionDurableScopedConcept,recheckRecognitionDurableScopedConcept} from '../src/analyzer-recognition-scoped-concept-durable.ts';
import type {RecognitionDurableScopedConceptWitness} from '../src/analyzer-recognition-scoped-concept-durable.ts';
import type {RecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import type {RecognitionScopedPublicConceptGrant} from '../src/analyzer-recognition-scoped-public-concept.ts';
import {matchesRecognitionDurableScopedCompoundPresentation} from '../src/analyzer-recognition-scoped-compound-durable-presentation.ts';
import {recheckRecognitionDurablyScopedCompoundResult} from '../src/analyzer-recognition-scoped-compound-plan.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

type Settled=Readonly<{witness:RecognitionDurableScopedConceptWitness;grant:RecognitionScopedPublicConceptGrant;
 source:RecognitionExtractionSource;basis:JsonObject;within:<T>(fn:(db:PoolClient)=>Promise<T>)=>Promise<T>}>;
type Recheck=Parameters<typeof recheckRecognitionDurablyScopedCompoundResult>;
const pendingMarker='cashneuro-recognition-scoped-interpretation-test/1';

/** Demonstrates where a future scoped C10 writer could perform its *first*
 * joined predicate. Both inputs must be actual issued brands. Always stops
 * before writing, signing, returning a financial view, or counting a unit.
 * A proposed format or settled cost row alone is not callable authority. */
export async function inspectDurableScopedCompoundC10Preflight(issued:Settled,result:Recheck[0],plan:Recheck[1],budget:RecognitionWorkBudget){
 const {witness,grant,source,basis}=issued;
 const original=readRecognitionDurableScopedConcept(witness,grant,source,basis);
 if(!original||original.bindingVersion!==pendingMarker||
    original.scopeDigest!==recognitionDigest([basis.ownerId,basis.chatId,basis.chatEpoch,basis.generation]))return null;
 const projection=await recheckRecognitionDurablyScopedCompoundResult(result,plan,source,basis,budget);
 if(!projection||!await recheckRecognitionDurableScopedConcept(witness,grant,source,basis))return null;
 const {manifest,answer,native,glossary}=projection;
 const {bindingDigest,settlementDigest,requestFingerprint,quoteWireDigest,callFingerprint}=original;
 if(!matchesRecognitionDurableScopedCompoundPresentation(manifest,answer,basis)||
    !same(manifest.frame,original.parentFrame)||manifest.partitionDigest!==grant.partitionDigest||
    !same(manifest.settlement,{bindingVersion:original.bindingVersion,bindingDigest,settlementDigest,requestFingerprint,
     quoteWireDigest,callFingerprint,bindingScopeDigest:original.scopeDigest,acceptedSemanticDigest:original.acceptedSemanticDigest})||
    manifest.native.transactionsDigest!==recognitionDigest([...native.transactions])||
    manifest.native.statementFilesDigest!==recognitionDigest([...native.statementFiles])||
    manifest.native.windowDigest!==native.windowDigest||manifest.native.contributorDigest!==native.contributorDigest||
    manifest.glossary.sourceDigest!==glossary.sourceDigest||manifest.glossary.definitionDigest!==glossary.definitionDigest)return null;
 // The supplied guarded callback is the same lease/session fence that
 // issued this case. Do not nest the C09/C08 rechecks inside its lock.
 const actual=await issued.within(async db=>(await db.query<{pending:boolean}>(`SELECT
  current_user='finance_api' AND current_setting('app.user_id',true)=$1 AND
  current_database() ~ '^finance_security_test_[a-f0-9]{16}$' AND
  t.state='pending' AND t.execution_token IS NOT NULL AND t.execution_until>clock_timestamp() AND t.reply IS NULL AND
  t.request->'recognition'->>'scopedRehearsal'=$6 AND
  r.receipt->>'fingerprint'=$7 AND NOT (r.receipt ? 'result') AND NOT (r.receipt ? 'conversation') AND
  NOT EXISTS(SELECT 1 FROM finance.analyzer_message m WHERE m.user_id=t.user_id AND m.id=t.id) AND
  NOT EXISTS(SELECT 1 FROM commerce.analyzer_usage u WHERE u.user_id=t.user_id AND u.request_id=t.id) AS pending
  FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
  WHERE t.user_id=$1 AND t.id=$2 AND t.chat_id=$3 AND t.chat_epoch=$4 AND t.generation=$5`,
 [basis.ownerId,source.frame.requestId,basis.chatId,basis.chatEpoch,basis.generation,pendingMarker,requestFingerprint])).rows[0]);
 if(actual?.pending!==true||!same(readRecognitionDurableScopedConcept(witness,grant,source,basis),original))return null;
 return Object.freeze({status:'lease_current_preflight_only' as const,manifestDigest:recognitionDigest(manifest),
  answerDigest:manifest.canonicalAnswerDigest,acceptedScopedSemanticDigest:original.acceptedSemanticDigest,
  bindingDigest,settlementDigest,hasPublishedReply:false as const,coveredCustomerUnits:0 as const});
}
