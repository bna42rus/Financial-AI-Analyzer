/** Model-free staged hypothetical calculation authority, entirely separate
 * from staged model grants and the disposable local/ledger namespaces. */
import type {Pool} from 'pg';
import {readRecognitionStagingApplicationOwner,type RecognitionStagingApplicationRuntime} from './analyzer-recognition-staging-application-runtime.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';
import {bindRecognitionCalculatorQuery,verifyRecognitionCalculatorCandidate,bindRecognitionCalculatorWithSavingsHorizon,proveRecognitionLoanRateCadenceSource,isIssuedRecognitionPendingCalculatorClarification} from './analyzer-recognition-calculator-binding.ts';
import {recognitionIndependentSegments} from './analyzer-recognition-branch-isolation.ts';
import {bindStagingNativeCalculatorGroup,livePrivateNativeCalculatorGroup,type StagingNativeCalculatorGroup} from './analyzer-recognition-stated-pair.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {loanRateCadenceClarificationVersion,savingsHorizonClarificationVersion} from './analyzer-recognition-read-contract.ts';
import {bindRecognitionLedgerQuery,verifyRecognitionLedgerCandidate} from './analyzer-recognition-ledger-binding.ts';
import {recognitionExecutionKey} from './analyzer-recognition-catalogue.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
export const stagingNativeRecognitionVersion='cashneuro-recognition-staging-native-hypothesis/1' as const;
export const stagingDialogueRecognitionVersion='cashneuro-recognition-staging-hypothesis-dialogue/1' as const;
export const stageDialogueProtocol=(v:unknown)=>v===loanRateCadenceClarificationVersion||v===savingsHorizonClarificationVersion;
/** Source-prove a single typed gap; an archived body or a free-text label cannot supply the slot. */
export function bindRecognitionStagingDialogueGap(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||basis.globalScope!=='unfiltered'||
  basis.checkpointHead!==null||basis.checkpointMac!==null||basis.clarificationTargetDigest!==undefined||basis.clarificationProtocol!==undefined)return null;
 const savings=bindRecognitionCalculatorWithSavingsHorizon(source,basis,budget);
 if(savings.status==='savings_horizon_pending'&&isIssuedRecognitionPendingCalculatorClarification(savings.gap,source))return savings.gap;
 if(savings.status!=='unresolved')return null;
 const loan=proveRecognitionLoanRateCadenceSource(source,basis,budget);
 return loan.status==='loan_rate_cadence_source_proof'&&isIssuedRecognitionPendingCalculatorClarification(loan.proof,source)?loan.proof:null;
}
export type StagingNativeRecognitionBinding=Readonly<{deterministicRecognition:typeof stagingNativeRecognitionVersion|typeof stagingDialogueRecognitionVersion;releaseBinding:string;archiveProfile:string;ownerId:string}>;
/** Stage grant is checked on use, not inferred from a durable marker string.
 * Stage native can never obtain an operator ledger/calendar capability. */
export function recognitionStagingNativeBinding(runtime:RecognitionStagingApplicationRuntime,pool:Pool,ownerId:string,dialogue=false):StagingNativeRecognitionBinding|null{
 if(!readRecognitionStagingApplicationOwner(runtime,pool,ownerId))return null;
 return Object.freeze({deterministicRecognition:dialogue?stagingDialogueRecognitionVersion:stagingNativeRecognitionVersion,releaseBinding:runtime.binding.releaseBinding,archiveProfile:runtime.binding.archiveProfile,ownerId});
}
/** Use the existing complete ledger binder; no phrase grammar or unsigned
 * account data, no composed reference, edit, list or historical replay. */
export function bindRecognitionStagingLedgerTotal(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||basis.globalScope!=='unfiltered'||
  basis.checkpointHead!==null||basis.checkpointMac!==null||basis.clarificationTargetDigest!==undefined||basis.clarificationProtocol!==undefined)return null;
 const p=bindRecognitionLedgerQuery(source,basis,budget);
 return p.status==='proven'&&p.mode==='standalone'&&p.node.operation==='sum'&&!p.node.blocked&&!p.node.internal&&p.node.visible&&
  p.node.proof==='true'&&verifyRecognitionLedgerCandidate(p,p.expectedTask,budget)?p:null;
}
type Ready=Extract<ReturnType<typeof bindRecognitionCalculatorQuery>,{status:'proven'}>;
const valid=(p:Ready,budget:RecognitionWorkBudget)=>{
 const leaf=typeof p.node.operation==='string'?recognitionNativeCalculator(p.node.operation):null;
 return !!leaf&&leaf.key===recognitionExecutionKey(p.node)&&leaf.variant===p.node.variant&&p.node.proof==='true'&&p.node.action==='compute'&&
  !p.node.internal&&!p.node.blocked&&p.node.visible&&!!p.node.parameters&&verifyRecognitionCalculatorCandidate(p,p.expectedTask,budget);
};
export type StagingNativeHypothesis=Readonly<{proofs:readonly Ready[];group?:StagingNativeCalculatorGroup}>;
const issuedHypotheses=new WeakMap<StagingNativeHypothesis,RecognitionExtractionSource>();
function issued(source:RecognitionExtractionSource,p:StagingNativeHypothesis){const proof=Object.freeze(p);issuedHypotheses.set(proof,source);return proof;}
export function bindRecognitionStagingNativeHypothesis(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):StagingNativeHypothesis|null{
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||basis.globalScope!=='unfiltered'||
  basis.checkpointHead!==null||basis.checkpointMac!==null||basis.clarificationTargetDigest!==undefined||basis.clarificationProtocol!==undefined)return null;
 const direct=bindRecognitionCalculatorQuery(source,basis,budget);
 if(direct.status==='proven'&&valid(direct,budget))return issued(source,{proofs:Object.freeze([direct])});
 if(direct.status!=='unresolved')return null;
 const segments=recognitionIndependentSegments(source,budget),group=segments&&bindStagingNativeCalculatorGroup(source,basis,segments,budget);
 return group&&group.proofs.every(p=>valid(p,budget))?issued(source,{proofs:group.proofs,group}):null;
}
export function liveRecognitionStagingNativeHypothesis(proof:StagingNativeHypothesis,source:RecognitionExtractionSource,basis:JsonObject){
 return issuedHypotheses.get(proof)===source&&isIssuedRecognitionExtractionSource(source)&&source.frame.basisDigest===recognitionDigest(basis)&&
  proof.proofs.every(p=>p.frame.requestId===source.frame.requestId&&p.frame.basisDigest===source.frame.basisDigest&&p.frame.sourceDigest===source.frame.sourceDigest)&&
  (proof.group?livePrivateNativeCalculatorGroup(proof.group,source,basis):proof.proofs.length===1);
}
