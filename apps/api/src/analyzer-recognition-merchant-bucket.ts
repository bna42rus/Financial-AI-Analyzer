import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {ledgerOperationListCap} from '../../../packages/analyzer/src/analysis.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {readCapability} from '../../../packages/analyzer/src/registry.ts';
import {calendarDay} from '../../../packages/finance-core/src/budgets.ts';
import {metricAmount,metricMatches} from '../../../packages/finance-core/src/metrics.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {recognitionLedgerCategoryMetadata,recognitionMerchantCaptionCoverage,verifiedCategoryLedgerDisplay} from './analyzer-recognition-ledger-category.ts';
import {hasLedgerMerchantRegroup,verifiedStandaloneLedgerGroupParent} from './analyzer-recognition-ledger-regroup.ts';
import {isAuthenticatedRecognitionPublication,isAuthorizedOwnedMerchantGroupPublication} from './analyzer-recognition-publication-reader.ts';
import type {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import {readRecognitionLedgerRows,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import {operationsDataset} from './operations.ts';

const cap=ledgerOperationListCap,day=/^\d{4}-\d{2}-\d{2}$(?![\s\S])/u,minor=/^(?:0|-?[1-9][0-9]{0,22})$(?![\s\S])/u;
const hspace=String.raw`[ \t\u00a0\u202f]+`;
const whole=new RegExp(String.raw`^(?:покажи(?:те)?|выведи(?:те)?)`+hspace+'операции'+hspace+'по'+hspace+'(?:магазину|продавцу)'+hspace+String.raw`«([^«»\p{Cc}\p{Cf}]{1,120})»[.!?]?$(?![\s\S])`,'iu');
/** Closed lab grammar: one exact authored label, no amount, date, index,
 * fuzzy matching, backend selector, or implication from a group total. */
export function explicitMerchantDetailLabel(source:string){
 if(source.length>192||/[\p{Cf}\r\n]/u.test(source))return null;
 const label=whole.exec(source)?.[1];return label&&label===label.trim()?label:null;
}
type Parent=NonNullable<Awaited<ReturnType<ReturnType<typeof recognitionPublicationReader>['readPublicationHead']>>>;
type Portion=Readonly<{day:string;contributionMinor:string}>;
const ordered=(a:Portion,b:Portion)=>a.day===b.day?BigInt(a.contributionMinor)<BigInt(b.contributionMinor)?-1:BigInt(a.contributionMinor)>BigInt(b.contributionMinor)?1:0:a.day>b.day?-1:1;

/** A verified merchant display may be standalone or the known current regroup.
 * Do not interpret standalone legacy shapes, a historical overlay, a partial
 * partition, a period edit or an arbitrary older head as detail authority. */
export function merchantBucketParent(prior:Parent,allowOwnedWholeReport=false){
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
 if(allowOwnedWholeReport&&isAuthorizedOwnedMerchantGroupPublication(prior)){
  if(expected.ownedChoiceMerchantGroups!==true||!expected.ownedChoiceTargetDigest)return null;
 }else if(hasLedgerMerchantRegroup(staged)){
  // The actual publication reader, not this structural check, reopened the
  // precise prior source and checked the sealed equality of its population.
  if(typeof expected.checkpointHead!=='string'||typeof expected.checkpointMac!=='string')return null;
 }else if(b.checkpointHead!==null||b.checkpointMac!==null||!verifiedStandaloneLedgerGroupParent(staged,reply.answer,'ok',{
  basisDigest:prior.recordedBasisDigest,generation:b.generation as string,dataRevision:expected.dataRevision,
  accessRevision:expected.accessRevision,computedAt:prior.recordedAt,registryHash:recognitionWire.registryHash,
  transactionsDigest:prior.transactionDependencyDigest,statementFilesDigest:prior.statementDependencyDigest,
 },'merchant'))return null;
 return {proof,window,period:rows.period};
}
function storedOnlyWindow(p:Parent){return p.stored.ledgerWindows?.length===1?p.stored.ledgerWindows[0]!:null;}

type MerchantView=NonNullable<ReturnType<typeof merchantBucketParent>>;
type MerchantGroup=MerchantView['proof']['display']['groups'][number];
export const merchantBucketOrigin=(prior:Parent,{proof,window}:MerchantView,wanted:MerchantGroup)=>recognitionDigest({
 checkpoint:prior.checkpoint,scope:{ownerId:prior.recordedBasis.ownerId,chatId:prior.recordedBasis.chatId,
  chatEpoch:prior.recordedBasis.chatEpoch,generation:prior.recordedBasis.generation},
 basis:prior.recordedBasisDigest,source:prior.recordedSourceDigest,plan:prior.stored.staged.planDigest,
 transactions:prior.transactionDependencyDigest,files:prior.statementDependencyDigest,window:window.digest,
 filter:proof.query.filter,metric:proof.display.metric,wanted});

/** Reuse the native ledger twice under one authorized snapshot. Operation IDs
 * and the restricted merchant predicate stay inside the server. */
export async function readRecognitionMerchantBucket(db:PoolClient,prior:Parent,label:string,budget:RecognitionWorkBudget){
 const view=merchantBucketParent(prior);
 const ownerId=prior.recordedBasis.ownerId,generation=prior.recordedBasis.generation,timezone=prior.expected.timezone;
 if(!view||typeof ownerId!=='string'||typeof generation!=='string')return null;
 const {proof,window}=view,range={from:window.from,through:window.through},metric=proof.display.metric;
 const groups=proof.display.groups.filter(g=>g.label===label),wanted=groups[0];
 if(groups.length!==1||!wanted||wanted.amountMinor==='0')return null;
 const dataset=await operationsDataset(db,ownerId);
 budget.tick(dataset.operations.length+1);
 if(dataset.state.generation!==generation||dataset.state.revision!==prior.expected.dataRevision)return null;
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
 const originDigest=merchantBucketOrigin(prior,view,wanted);
 const readDigest=recognitionDigest({originDigest,query,contributors:privateRows.sort((a,b)=>a.operationId.localeCompare(b.operationId))});
 return {originDigest,readDigest,display,transactions:[...allIds].sort(),statementFiles:[...files].sort()};
}
