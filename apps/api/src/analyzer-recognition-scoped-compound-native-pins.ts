import {Client,type PoolClient} from 'pg';
import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isAssistantProvider,type AssistantProvider} from './analyzer-assistant-provider.ts';
import {recognitionExpenseLoanContributorDigest} from './analyzer-recognition-expense-loan-lineage.ts';
import {readExactRecognitionCalendarWindow,recognitionCalendarTrust} from './analyzer-recognition-ledger-window.ts';
import {matchesRecognitionScopedCompoundDependencyPins,matchesRecognitionScopedCompoundStagedProjection,
 recognitionScopedCompoundNativeWindow} from './analyzer-recognition-scoped-compound-staged-projection.ts';
import type {RecognitionScopedCompoundStagedMarker,RecognitionScopedCompoundStagedPresentation} from './analyzer-recognition-scoped-compound-staged-projection.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {readStatementCoverageWithLineage} from './import-statement-coverage.ts';
import {operationsDataset} from './operations.ts';

import type {RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import {applicationSemanticResource} from './analyzer-recognition-application-semantic-runtime.ts';

const isolatedOwner=/^synthetic-scoped-concept-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const isolatedDatabase=/^finance_security_test_[a-f0-9]{16}$/u;

/** Read-only cold *dependency check*, not publication authentication. The
 * caller must first independently authenticate the encrypted/signed result,
 * authorized owner/session/task, journal/cost and dependency rows, and hold
 * the existing fence. Never returns values or newly computed totals, invokes
 * interpretation, reconstructs the plan, or admits a client-supplied result. */
export async function recheckRecognitionScopedCompoundNativePins(db:PoolClient,provider:AssistantProvider,basis:JsonObject,
 marker:RecognitionScopedCompoundStagedMarker,presentation:RecognitionScopedCompoundStagedPresentation,
 dependencies:unknown,budget:RecognitionWorkBudget,application?:RecognitionDeterministicRuntime):Promise<boolean>{
 const {ownerId,generation,timezone,asOf,dataRevision}=basis;
 if(!(db instanceof Client)||!isAssistantProvider(provider)||provider.environment!=='test'||!provider.policy.projectId.startsWith('test/scoped-concept/')||
    typeof ownerId!=='string'||!isolatedOwner.test(ownerId)||typeof generation!=='string'||typeof timezone!=='string'||
    typeof asOf!=='string'||typeof dataRevision!=='string'||!matchesRecognitionScopedCompoundStagedProjection(marker,presentation,basis)||
    !matchesRecognitionScopedCompoundDependencyPins(marker.manifest,dependencies))return false;
 const active=application&&applicationSemanticResource(application,provider.pool,ownerId);
 if(application&&(!active||active.provider!==provider))return false;
 const trust=active?.archive??recognitionCalendarTrust(provider),range=recognitionScopedCompoundNativeWindow(presentation.answer);
 const pool=provider.pool as typeof provider.pool&{options?:{host?:string;database?:string;connectionString?:unknown;stream?:unknown;Client?:unknown}};
 const options=pool.options;
 if(!trust||!range||options?.host!=='127.0.0.1'||typeof options.database!=='string'||!isolatedDatabase.test(options.database)||
    options.connectionString!==undefined||options.stream!==undefined||options.Client!==undefined)return false;
 try{
  budget.tick();
  const scope=await db.query<{authorized:boolean}>(`SELECT current_user='finance_api' AND current_database()=$2
   AND host(inet_server_addr())='127.0.0.1' AND host(inet_client_addr())='127.0.0.1'
   AND nullif(current_setting('app.user_id',true),'')=$1 AS authorized`,[ownerId,options.database]);
  if(scope.rows[0]?.authorized!==true)return false;
  // Use the effective owned operation graph from the same locked workspace.
  // This checks the entire dependency closure and full statement certificate
  // set (including empty accounts), not just that saved transaction IDs exist.
  const dataset=await operationsDataset(db,ownerId);
  if(dataset.state.generation!==generation||dataset.state.revision!==dataRevision)return false;
  const contributor=recognitionExpenseLoanContributorDigest(dataset,range,dependencies.transactions,budget);
  if(!contributor||contributor!==marker.manifest.native.contributorDigest)return false;
  const declared=await readStatementCoverageWithLineage(db,ownerId,dataset,range);
  const exact=await readExactRecognitionCalendarWindow(db,{ownerId,generation,timezone,asOf},range,trust,dataset,declared);
  budget.tick();
  return (!application||applicationSemanticResource(application,provider.pool,ownerId)===active)&&exact?.assessment.status==='reconciled'&&exact.manifest.digest===marker.manifest.native.windowDigest&&
   same(exact.manifest.fileIds,dependencies.statementFiles);
 }catch(error){if(error instanceof RecognitionWorkLimit)return false;throw error;}
}
