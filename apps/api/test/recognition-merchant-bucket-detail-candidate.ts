/** Read-only, test-only eligibility witness. No Recognition writer, Plan/Ref,
 * public history projection or /analyzer-answer-rows integration lives here. */
import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {ledgerOperationListCap} from '../../../packages/analyzer/src/analysis.ts';
import {recognitionWorkBudget,RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {readCapability} from '../../../packages/analyzer/src/registry.ts';
import {calendarDay} from '../../../packages/finance-core/src/budgets.ts';
import {metricAmount,metricMatches} from '../../../packages/finance-core/src/metrics.ts';
import {analyzerCycle,calculateAnalyzerQuery} from '../src/analyzer.ts';
import {analyzerAccess} from '../src/analyzer-access.ts';
import type {AssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {requireCurrentOwnedPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {recognitionLedgerCategoryMetadata,recognitionMerchantCaptionCoverage,verifiedCategoryLedgerDisplay} from '../src/analyzer-recognition-ledger-category.ts';
import {recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {hasLedgerMerchantRegroup,verifiedStandaloneLedgerGroupParent} from '../src/analyzer-recognition-ledger-regroup.ts';
import {isAuthenticatedRecognitionPublication,recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {readRecognitionLedgerRows,recognitionHasUnfilteredLedgerScope,type RecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {operationsDataset} from '../src/operations.ts';
import {HttpError} from '../src/types.ts';
import {readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';

const cap=ledgerOperationListCap,day=/^\d{4}-\d{2}-\d{2}$(?![\s\S])/u,minor=/^(?:0|-?[1-9][0-9]{0,22})$(?![\s\S])/u;
const hspace=String.raw`[ \t\u00a0\u202f]+`;
const whole=new RegExp(String.raw`^(?:покажи(?:те)?|выведи(?:те)?)`+hspace+'операции'+hspace+'по'+hspace+'(?:магазину|продавцу)'+hspace+String.raw`«([^«»\p{Cc}\p{Cf}]{1,120})»[.!?]?$(?![\s\S])`,'iu');
/** Closed lab grammar: one exact authored label, no amount, date, index,
 * fuzzy matching, backend selector, or implication from a group total. */
export function explicitMerchantDetailLabel(source:string){
 if(source.length>192||/[\p{Cf}\r\n]/u.test(source))return null;
 const label=whole.exec(source)?.[1];return label&&label===label.trim()?label:null;
}
type Scope=Readonly<{ownerId:string;chatId:string;chatEpoch:string;generation:string}>;
export type MerchantDetailFixture=Readonly<{scope:Scope;key:Uint8Array;provider:AssistantProvider;session:Readonly<{ownerId:string;sessionId:string}>;
 within<T>(action:(db:PoolClient)=>Promise<T>):Promise<T>}>;
type Parent=NonNullable<Awaited<ReturnType<ReturnType<typeof recognitionPublicationReader>['readPublicationHead']>>>;
type Portion=Readonly<{day:string;contributionMinor:string}>;
const unavailable=(error:unknown)=>error instanceof RecognitionWorkLimit||error instanceof HttpError&&[401,403,404,409].includes(error.status);
const ordered=(a:Portion,b:Portion)=>a.day===b.day?BigInt(a.contributionMinor)<BigInt(b.contributionMinor)?-1:BigInt(a.contributionMinor)>BigInt(b.contributionMinor)?1:0:a.day>b.day?-1:1;

/** A verified merchant display may be standalone or the known current regroup.
 * Do not interpret standalone legacy shapes, a historical overlay, a partial
 * partition, a period edit or an arbitrary older head as detail authority. */
function merchantProof(prior:Parent){
 const {stored:{staged,reply},expected,recordedBasis:b}=prior;
 const e=staged.execution,root=e?.outputs[0],entry=root?.outputs[0],node=staged.outcomes[0]?.nodes?.[0];
 const rows=node&&readRecognitionLedgerRows(node.conditions?.rows);
 if(!isAuthenticatedRecognitionPublication(prior)||!prior.currentLedgerWindowPolicy||prior.callState||!prior.hasDependencies||
  !staged.planDigest||e?.status!=='ok'||reply.result.status!=='ok'||reply.result.understandingCalls!==0||
  b.certificate!==recognitionDigest(null)||!recognitionHasUnfilteredLedgerScope(b)||b.globalScope!=='unfiltered'||
  reply.answer.mode!=='deterministic'||reply.result.historical||reply.result.replayed||!entry||!rows||rows.bank||
  !same(e.metrics,{invocations:1,materializations:0})||!same(e.nodeStates,[[root?.id,'ok']])||
  e.outputs.length!==1||root?.status!=='ok'||root.outputs.length!==1||root.id!==node?.id||node.action!=='compute'||node.subject!=='report'||
  node.operation!=='sum'||node.visible!==true||node.proof!=='true'||node.internal||node.variant||node.blocked||staged.outcomes.length!==1||
  staged.outcomes[0]?.nodes?.length!==1||staged.outcomes[0]?.status!=='semantic_ready'||!same(node.requestedOutputs,[recognitionResultKey])||
  !node.conditions||Object.keys(node.conditions).length!==1||entry.fact.quality!=='exact'||entry.fact.referenceEligible||
  entry.fact.provenance.dependencyDigest!==prior.transactionDependencyDigest||entry.fact.provenance.planDigest!==staged.planDigest||
  entry.fact.provenance.basisDigest!==prior.recordedBasisDigest||entry.fact.provenance.dataRevision!==expected.dataRevision||
  entry.fact.provenance.accessRevision!==expected.accessRevision||!same(rows.period,entry.fact.provenance.period))return null;
 const proof=recognitionLedgerCategoryMetadata(entry,'merchant'),window=storedOnlyWindow(prior);
 if(!proof||!window||window.bankId!==undefined||proof.display.sourceCoverage!=='reconciled'||proof.display.unit!=='RUB'||
  !same(node.parameters,{'analysis.metric':proof.display.metric,'analysis.grouping':'merchant'})||
  !same(proof.display,reply.answer.merchantGroups)||!same(proof.query,reply.answer.query)||!same(proof.analysis,reply.answer.analysis)||
  !same(proof.query.filter,{from:window.from,through:window.through})||
  entry.fact.provenance.queryDigest!==recognitionDigest(proof.query)||
  ['result','widget','proposal','report','operationList','calculation','merchantBucketDetail'].some(k=>Object.hasOwn(reply.answer,k)))return null;
 if(hasLedgerMerchantRegroup(staged)){
  // The actual publication reader, not this structural check, reopened the
  // precise prior source and checked the sealed equality of its population.
  if(typeof expected.checkpointHead!=='string'||typeof expected.checkpointMac!=='string')return null;
 }else if(b.checkpointHead!==null||b.checkpointMac!==null||!verifiedStandaloneLedgerGroupParent(staged,reply.answer,'ok',{
  basisDigest:prior.recordedBasisDigest,generation:b.generation as string,dataRevision:expected.dataRevision,
  accessRevision:expected.accessRevision,computedAt:prior.recordedAt,registryHash:recognitionWire.registryHash,
  transactionsDigest:prior.transactionDependencyDigest,statementFilesDigest:prior.statementDependencyDigest,
 },'merchant'))return null;
 return {proof,window};
}
function storedOnlyWindow(p:Parent){return p.stored.ledgerWindows?.length===1?p.stored.ledgerWindows[0]!:null;}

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
  const prior=await reader.readPublicationHead(db,pin),matched=prior&&merchantProof(prior);
  if(!prior||!matched||prior.expected.dataRevision!==live.revision||prior.expected.accessRevision!==live.access||
   prior.expected.erasureRevision!==live.erasure||prior.expected.timezone!==live.timezone)return null;
  await reader.guardGlobal(db,prior.expected,prior.inputGlobal);
  const cycle=await analyzerCycle(db,ownerId);
  if(!cycle||cycle.startExact!==prior.recordedBasis.periodStart||cycle.anchorExact!==prior.recordedBasis.anchorAt)return null;
  const wanted=matched.proof.display.groups.filter(g=>g.label===label);
  if(wanted.length!==1||wanted[0]!.amountMinor==='0')return null;
  return {...matched,prior,timezone:live.timezone,wanted:wanted[0]!};
 }
 const fingerprint=(v:NonNullable<Awaited<ReturnType<typeof current>>>)=>recognitionDigest({
  checkpoint:v.prior.checkpoint,scope,basis:v.prior.recordedBasisDigest,source:v.prior.recordedSourceDigest,plan:v.prior.stored.staged.planDigest,
  transactions:v.prior.transactionDependencyDigest,files:v.prior.statementDependencyDigest,window:v.window.digest,
  filter:v.proof.query.filter,metric:v.proof.display.metric,wanted:v.wanted});
 try{
  const candidate=await within(async db=>{
   const v=await current(db);if(!v)return null;
   const {prior,proof,window,timezone,wanted}=v,range={from:window.from,through:window.through},metric=proof.display.metric;
   const dataset=await operationsDataset(db,ownerId);
   budget.tick(dataset.operations.length+1);
   if(dataset.state.generation!==scope.generation||dataset.state.revision!==prior.expected.dataRevision)return null;
   const at=new Date(prior.recordedAt),saved={mode:'deterministic' as const,periodFromQuestion:true,followUp:false,timezone};
   const all=await calculateAnalyzerQuery(db,ownerId,proof.query,at,saved,dataset);
   const grouped=verifiedCategoryLedgerDisplay(all.answer,range,'reconciled','merchant');
   const captions=recognitionMerchantCaptionCoverage(all.answer.result,metric),allIds=new Set(all.dependencyIds);
   if(!grouped||!same(grouped,proof)||!captions||allIds.size!==all.dependencyIds.length||allIds.size>1000||
    recognitionDigest([...allIds].sort())!==prior.transactionDependencyDigest)return null;
   const files=new Set(window.fileIds),found=new Map<string,(typeof dataset.operations)[number]>();
   for(const op of dataset.operations){
    budget.tick();if(!allIds.has(op.id))continue;
    if(found.has(op.id))return null;
    found.set(op.id,op);for(const imp of op.imports??[]){budget.tick();files.add(imp.fileId);}
    if(files.size>1000)return null;
    const d=op.date.precision==='instant'?calendarDay(new Date(op.date.instant),timezone):op.date.precision==='day'?op.date.date:null;
    if(d&&d>=range.from&&d<=range.through&&!captions.accept(op))return null;
   }
   if(found.size!==allIds.size||!captions.complete()||recognitionDigest([...files].sort())!==prior.statementDependencyDigest)return null;
   // Recover the native scoped key only from the re-proved exact partition,
   // never by casting the displayed label into a query or accepting a filter.
   const buckets=all.answer.result!.points.filter(p=>p.label===label);
   if(buckets.length!==1||buckets[0]!.values[metric]!==wanted.amountMinor)return null;
   const key=buckets[0]!.key,filter={...range,merchant:key,merchantExact:true};
   const query=readCapability.parse({name:'query_finances',grouping:'operation',comparison:'none',metric,filter,options:{topN:cap}});
   if(!same(query.filter,filter)||!same(buckets[0]!.filter,{...filter,metric}))return null;
   const detail=await calculateAnalyzerQuery(db,ownerId,query,at,saved,dataset),result=detail.answer.result,analysis=detail.answer.analysis;
   if(!result||!analysis||!same(detail.answer.query,query)||!same(result.filter,filter)||result.comparisonFilter!==null||
    result.groupCount!==result.points.length||result.points.length<1||result.points.length>cap||analysis.count!==result.points.length||
    analysis.statistic!=='sum'||analysis.unit!=='money'||analysis.sum!==analysis.value||analysis.sum!==wanted.amountMinor||
    !same(result.totals,{[metric]:wanted.amountMinor})||detail.dependencyIds.some(id=>!allIds.has(id)))return null;
   const rows:Portion[]=[],privateRows:(Portion&{operationId:string})[]=[],seen=new Set<string>();let sum=0n;
   for(const p of result.points){
    budget.tick();const op=found.get(p.key),amount=p.values[metric];
    if(!op||op.date.precision!=='day'||!day.test(op.date.date)||op.date.date<range.from||op.date.date>range.through||
     seen.has(p.key)||p.operationId!==p.key||p.previousFilter!==null||!same(p.filter,{...filter,metric,operationIds:[p.key]})||
     op.classification.merchant.value!==key||!same(p.values,{[metric]:amount})||typeof amount!=='string'||!minor.test(amount))return null;
    // Independently check the terminal signed contribution, not the physical
    // transaction total. The candidate intentionally refuses instant rows.
    let contribution=0n;
    for(const part of op.parts){budget.tick();if(part.included&&metricMatches(metric,part,op))contribution+=metricAmount(metric,part,op);}
    if(contribution.toString()!==amount)return null;
    const row={day:op.date.date,contributionMinor:amount};
    sum+=contribution;seen.add(p.key);rows.push(row);privateRows.push({...row,operationId:p.key});
   }
   if(sum.toString()!==wanted.amountMinor)return null;
   const display=freezeRecognitionValue({version:'cashneuro-merchant-bucket-detail-preflight/1',metric,unit:'RUB',...range,
    label:wanted.label,totalMinor:wanted.amountMinor,rows:rows.sort(ordered)});
   const originDigest=fingerprint(v);
   const readDigest=recognitionDigest({originDigest,query,contributors:privateRows.sort((a,b)=>a.operationId.localeCompare(b.operationId))});
   return {originDigest,readDigest,display};
  });
  if(!candidate)return null;
  await betweenCurrentChecks?.();
  budget.tick();
  return await within(async db=>{
   const fresh=await current(db);budget.tick();
   if(!fresh||fingerprint(fresh)!==candidate.originDigest)return null;
   const row=(await db.query<{us:string}>("SELECT floor(extract(epoch FROM clock_timestamp())*1000000)::text AS us")).rows[0];
   if(!row||!/^\d{16}$/u.test(row.us))return null;
   return Object.freeze({...candidate,checkedAtUs:row.us});
  });
 }catch(error){if(unavailable(error))return null;throw error;}
}

/** D37 report-only view. D38 seals separate private proof digests, not these rows. */
export async function inspectMerchantBucketDetail(fixture:MerchantDetailFixture,pin:RecognitionCheckpoint,source:string,
 betweenCurrentChecks?:()=>Promise<void>){
 return (await observeMerchantBucketDetail(fixture,pin,source,betweenCurrentChecks))?.display??null;
}
