/** Read-only, test-only eligibility witness. No Recognition writer, Plan/Ref,
 * public history projection or /analyzer-answer-rows integration lives here. */
import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {recognitionWorkBudget,RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {analyzerCycle} from '../src/analyzer.ts';
import {analyzerAccess} from '../src/analyzer-access.ts';
import type {AssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {requireCurrentOwnedPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import type {RecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';
import {explicitMerchantDetailLabel,merchantBucketOrigin,merchantBucketParent,readRecognitionMerchantBucket} from '../src/analyzer-recognition-merchant-bucket.ts';
import {HttpError} from '../src/types.ts';
import {readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';

export {explicitMerchantDetailLabel};
type Scope=Readonly<{ownerId:string;chatId:string;chatEpoch:string;generation:string}>;
export type MerchantDetailFixture=Readonly<{scope:Scope;key:Uint8Array;provider:AssistantProvider;session:Readonly<{ownerId:string;sessionId:string}>;
 within<T>(action:(db:PoolClient)=>Promise<T>):Promise<T>}>;
const unavailable=(error:unknown)=>error instanceof RecognitionWorkLimit||error instanceof HttpError&&[401,403,404,409].includes(error.status);

/** Two distinct current authorization reads. No preview values leave the
 * first transaction; an intervening natural state/source change denies the
 * entire private result rather than returning cached or truncated rows. */
export async function observeMerchantBucketDetail(fixture:MerchantDetailFixture,pin:RecognitionCheckpoint,source:string,
 betweenCurrentChecks?:()=>Promise<void>){
 const {scope,provider,key,session,within}=fixture,label=explicitMerchantDetailLabel(source);
 if(!label||session.ownerId!==scope.ownerId||provider.environment!=='test'||!provider.policy.projectId.startsWith('test/'))return null;
 const {ownerId}=scope,budget=recognitionWorkBudget(performance.now()+12_000),trust=recognitionCalendarTrust(provider);
 if(!trust)return null;
 const reader=recognitionPublicationReader(scope,key,trust);
 async function current(db:PoolClient){
  const local=(await db.query<{owner:string;role:string;host:string|null;database:string}>(`SELECT current_setting('app.user_id',true) AS owner,
    current_user AS role,host(inet_server_addr()) AS host,current_database() AS database`)).rows[0];
  if(local?.owner!==ownerId||local.role!=='finance_api'||local.host!=='127.0.0.1'||!/^finance_security_test_[a-f0-9]{16}$/u.test(local.database))return null;
  if(!same(await readCandidateDialogueHead(db,scope),pin))return null;
  const live=(await db.query<{email:string;revision:string;timezone:string;access:string;erasure:string}>(`SELECT u.email,w.revision::text,p.timezone,s.epoch::text AS access,c.erasure_revision::text AS erasure
   FROM identity.auth_user u JOIN identity.security_state s ON s.user_id=u.id
   JOIN finance.workspace w ON w.user_id=u.id JOIN finance.assistant_profile p ON p.user_id=u.id
   JOIN finance.analyzer_chat c ON c.user_id=u.id AND c.id=$2 AND c.epoch=$3
   WHERE u.id=$1 AND w.generation=$4 AND u.email_verified AND s.status='active'`,[ownerId,scope.chatId,scope.chatEpoch,scope.generation])).rows[0];
  if(!live||!await analyzerAccess(db,ownerId,live.email,provider))return null;
  await requireCurrentOwnedPublicationSession(db,session);
  const prior=await reader.readPublicationHead(db,pin),matched=prior&&merchantBucketParent(prior);
  if(!prior||!matched||prior.expected.dataRevision!==live.revision||prior.expected.accessRevision!==live.access||
   prior.expected.erasureRevision!==live.erasure||prior.expected.timezone!==live.timezone)return null;
  await reader.guardGlobal(db,prior.expected,prior.inputGlobal);
  const cycle=await analyzerCycle(db,ownerId);
  if(!cycle||cycle.startExact!==prior.recordedBasis.periodStart||cycle.anchorExact!==prior.recordedBasis.anchorAt)return null;
  const wanted=matched.proof.display.groups.filter(g=>g.label===label);
  if(wanted.length!==1||wanted[0]!.amountMinor==='0')return null;
  return {...matched,prior,wanted:wanted[0]!};
 }
 try{
  const candidate=await within(async db=>{
   const v=await current(db);
   return v&&await readRecognitionMerchantBucket(db,v.prior,label,budget);
  });
  if(!candidate)return null;
  await betweenCurrentChecks?.();
  budget.tick();
  return await within(async db=>{
   const fresh=await current(db);budget.tick();
   if(!fresh||merchantBucketOrigin(fresh.prior,fresh,fresh.wanted)!==candidate.originDigest)return null;
   const row=(await db.query<{us:string}>("SELECT floor(extract(epoch FROM clock_timestamp())*1000000)::text AS us")).rows[0];
   if(!row||!/^\d{16}$/u.test(row.us))return null;
   return Object.freeze({originDigest:candidate.originDigest,readDigest:candidate.readDigest,display:candidate.display,checkedAtUs:row.us});
  });
 }catch(error){if(unavailable(error))return null;throw error;}
}

/** D37 report-only view. D38 seals separate private proof digests, not these rows. */
export async function inspectMerchantBucketDetail(fixture:MerchantDetailFixture,pin:RecognitionCheckpoint,source:string,
 betweenCurrentChecks?:()=>Promise<void>){
 return (await observeMerchantBucketDetail(fixture,pin,source,betweenCurrentChecks))?.display??null;
}
