/** A correction of a positively identified *input horizon*, not the output of a
 * goal_term calculation, an instruction to borrow a loan term, or permission to
 * assume net income. The caller authenticates the origin(s) before preparing
 * the delta and checks the same material again under its C10 lock. */
import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCalculatorQuery,proveGoalRateGap,proposeGoalRateCompletion,proposeRecognitionSavingsHorizonCompletion,proveRecognitionSavingsHorizonSource} from './analyzer-recognition-calculator-binding.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {proposeRecognitionScalarAt} from './analyzer-recognition-literal.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {isRecognitionCheckpoint,recognitionCheckpointVersion,recognitionContributionHorizonEditVersion,savingsHorizonClarificationVersion,goalRateClarificationVersion} from './analyzer-recognition-read-contract.ts';
import type {RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import type {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';

const cap=recognitionNativeCalculator('savings_goal')!,role='savings.months';
const pattern=/^\s*(?:(?:исправь(?:те)?|замени(?:те)?|поменяй(?:те)?|измени(?:те)?)\s+(?<role>срок\s+накопления|горизонт\s+накопления)\s+на|(?:теперь|отныне)\s+(?<next>срок\s+накопления|горизонт\s+накопления)\s*(?::|=|будет)?)(?:\s+)(?<rhs>.+?)\s*[.!]?\s*$/idu;
export const potentialContributionHorizon=(text:string)=>text.length<=240&&pattern.test(text);
type Prior=NonNullable<Awaited<ReturnType<ReturnType<typeof recognitionPublicationReader>['readPublicationHead']>>>;
const sameScope=['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision','globalRevision',
 'globalScope','globalSnapshotDigest','timezone','certificate','anchorAt','periodStart','registryVersion','registryHash','semanticHash','planHash','promptHash','policyVersion'];
const scopesAgree=(a:JsonObject,b:JsonObject)=>sameScope.every(k=>typeof a[k]!=='undefined'&&a[k]===b[k])&&
 a.certificate===recognitionDigest(null)&&typeof a.asOf==='string'&&typeof b.asOf==='string'&&a.asOf<=b.asOf;
const issuedProofs=new WeakMap<object,RecognitionExtractionSource>();
export function proveContributionHorizon(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||basis.savingsTargetEdit!==recognitionContributionHorizonEditVersion||
   !isRecognitionCheckpoint({version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac})||
   source.frame.basisDigest!==recognitionDigest(basis)||source.evidence.text.length>240)return null;
 try{
  const {text,lexical,syntax,incomplete}=source.evidence;
  if(syntax.length||incomplete.length||/[\p{Cf}\p{Cs}\x00-\x1f\x7f\u2028\u2029]/u.test(text))return null;
  budget.tick(text.length+lexical.length);
  if(lexical.some(x=>x.quoted||x.kind==='entity'||x.entityRef!==undefined))return null;
  const g=pattern.exec(text)?.indices?.groups,label=g?.role??g?.next,rhs=g?.rhs;
  if(!label||!rhs||!lexical.some(x=>x.kind==='parameter'&&x.key===role&&x.start===label[0]&&x.end===label[1]))return null;
  const lit=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:cap.key,variant:cap.variant,path:[role],mode:'hypothesis'},budget,
   {start:rhs[0],end:rhs[1]});
  if(lit.status!=='scalar_proposal'||lit.sourceUnit!=='month'||lit.slotUnit!=='month'||typeof lit.normalizedValue!=='string'||
   !/^[1-9][0-9]{0,2}$/u.test(lit.normalizedValue)||Number(lit.normalizedValue)>600)return null;
  const proof=freezeRecognitionValue({frame:source.frame,operation:'replace_horizon' as const,path:[role] as const,months:lit.normalizedValue,
   spans:{role:{start:label[0],end:label[1]},value:lit.spans.value,unit:lit.spans.unit}});
  issuedProofs.set(proof,source);return proof;
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError)return null;throw e;}
}
export type ContributionHorizonProof=NonNullable<ReturnType<typeof proveContributionHorizon>>;
export const isIssuedContributionHorizon=(proof:ContributionHorizonProof,source:RecognitionExtractionSource)=>
 issuedProofs.get(proof)===source&&isIssuedRecognitionExtractionSource(source);
const origins=new WeakMap<object,Prior>();
/** Both rows, if present, must have been reopened by the caller through signed
 * readPublicationHead at their exact parent pin, not through historical search. */
export function proveContributionOrigin(prior:Prior,source:RecognitionExtractionSource,budget:RecognitionWorkBudget,
 original?:Readonly<{prior:Prior;source:RecognitionExtractionSource}>){
 const b=prior.recordedBasis,expected=prior.expected,owner=prior.stored.reply.answer.calculation?.kind;
 if(owner!=='savings_goal'&&owner!=='goal_term')return null;
 const frame=(row:Prior,s:RecognitionExtractionSource)=>isIssuedRecognitionExtractionSource(s)&&s.frame.requestId===row.checkpoint.head&&
  s.frame.basisDigest===row.recordedBasisDigest&&s.frame.sourceDigest===row.recordedSourceDigest&&
  s.evidence.text.length===row.recordedSourceLength&&row.callState===undefined&&!row.hasDependencies;
 if(!frame(prior,source)||prior.stored.reply.result.status!=='ok')return null;
 const n=prior.stored.staged.outcomes[0]?.nodes?.[0];
 if(!n?.parameters||n.operation!==owner)return null;
 if(!original){
  if(b.checkpointHead!==null||b.checkpointMac!==null||expected.clarificationTargetDigest||expected.clarificationProtocol)return null;
  const bound=bindRecognitionCalculatorQuery(source,b,budget);
  if(bound.status!=='proven'||!same(bound.node,n))return null;
 }else{
  const first=original.prior,firstBasis=first.recordedBasis;
  const pin={version:recognitionCheckpointVersion,head:b.checkpointHead,mac:b.checkpointMac};
  if(!isRecognitionCheckpoint(pin)||!same(first.checkpoint,pin)||!frame(first,original.source)||!scopesAgree(firstBasis,b)||
    firstBasis.checkpointHead!==null||firstBasis.checkpointMac!==null||(expected.clarificationProtocol!==savingsHorizonClarificationVersion&&expected.clarificationProtocol!==goalRateClarificationVersion)||
    b.clarificationProtocol!==expected.clarificationProtocol||expected.clarificationTargetDigest!==b.clarificationTargetDigest||
    first.stored.reply.result.status!=='planless'||first.stored.reply.answer.mode!=='clarification')return null;
  const gap=first.stored.staged.outcomes[0]?.pendingClarification;
  if(gap?.version!==expected.clarificationProtocol||recognitionDigest(gap)!==b.clarificationTargetDigest)return null;
  if(gap.version===goalRateClarificationVersion){
   // Rate is the user's recognized same-value annual declaration, not a
   // market quote or a value from the rendered result. Reprove the whole
   // original incomplete task and exact confirmation in their recorded scopes.
   if(gap.owner!==owner||!same(gap,proveGoalRateGap(original.source,firstBasis,budget)))return null;
   const reply=proposeGoalRateCompletion(gap,first.recordedSourceLength,firstBasis,source,b,budget);
   if(reply.status!=='completion_proposed'||!same(reply.completion.node,n))return null;
  }else if(gap.version===savingsHorizonClarificationVersion&&owner==='savings_goal'){
   const proved=proveRecognitionSavingsHorizonSource(original.source,firstBasis,budget);
   if(proved.status!=='savings_horizon_source_proof'||!same(gap,{version:savingsHorizonClarificationVersion,...proved.proof}))return null;
   const reply=proposeRecognitionSavingsHorizonCompletion(gap,first.recordedSourceLength,source,b,budget);
   if(reply.status!=='completion_proposed'||!same(reply.completion.node,n))return null;
  }else return null;
 }
 const origin=Object.freeze({owner,pin:prior.checkpoint,planDigest:prior.stored.staged.planDigest,parameters:n.parameters});
 origins.set(origin,prior);return origin;
}
export type ContributionOrigin=NonNullable<ReturnType<typeof proveContributionOrigin>>;
export const validContributionOrigin=(origin:ContributionOrigin|undefined,prior:Prior,active:RecognitionCheckpoint,basis:JsonObject)=>
 !!origin&&origins.get(origin)===prior&&same(origin.pin,active)&&scopesAgree(prior.recordedBasis,basis);
