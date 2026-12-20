/** N28 C04 → C06 source-only prototype. The current immutable C10
 * clarification contracts do not authorize a budget net-income confirmation.
 * Nothing in this module issues a pending publication, executable node,
 * ledger read, financial result, or migration. */
import {isDeepStrictEqual} from 'node:util';
import {
 proveRecognitionGoalBudgetIncomeDraftSource,proveRecognitionGoalBudgetNetIncomeLiteral,recognitionHypotheticalClarificationScope,
} from './analyzer-recognition-calculator-binding.ts';
import type {RecognitionGoalBudgetIncomeDraftSource} from './analyzer-recognition-calculator-binding.ts';
import {recognitionCalculatorSlot,validateRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {isRecognitionCheckpoint,recognitionCheckpointVersion} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';

export const goalBudgetIncomeDraftVersion='cashneuro-goal-budget-income-basis-draft/1' as const;
const capability=recognitionNativeCalculator('goal_budget_gap')!;
const income='budget.monthlyIncome' as const;
const stableFields=new Set(['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision',
 'globalSnapshotDigest','globalRevision','globalScope','timezone','anchorAt','periodStart','registryVersion','registryHash','semanticHash',
 'planHash','promptHash','policyVersion','certificate','contextVersion','checkpointHead','checkpointMac','asOf']);
const noModel=recognitionDigest(null);
type Scope=NonNullable<ReturnType<typeof recognitionHypotheticalClarificationScope>>;
type Gap=Readonly<RecognitionGoalBudgetIncomeDraftSource&{
 version:typeof goalBudgetIncomeDraftVersion;owner:'goal_budget_gap';path:readonly [typeof income];missing:'net_income_basis';
}>;
const admitted=new WeakMap<Gap,Readonly<{source:RecognitionExtractionSource;scope:Scope;digest:string}>>();
const openedSources=new WeakSet<RecognitionExtractionSource>();
const invalid=Object.freeze({status:'invalid_goal_budget_income_reply' as const});
const scope=(basis:JsonObject,replies:boolean)=>{
 if(basis.certificate!==noModel||Object.keys(basis).some(k=>!stableFields.has(k)&&
   !(replies&&(k==='clarificationProtocol'||k==='clarificationTargetDigest'))))return null;
 return recognitionHypotheticalClarificationScope(basis);
};

/** No ledger, model or public follow-up. Returning the message copy does not
 * publish it or make the partial monetary value an authorized net income. */
export function proveRecognitionGoalBudgetIncomeBasisGap(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 const original=scope(basis,false);
 if(!original||basis.checkpointHead!==null||basis.checkpointMac!==null||!isIssuedRecognitionExtractionSource(source)||
    openedSources.has(source)||source.frame.basisDigest!==recognitionDigest(basis))return null;
 const partial=proveRecognitionGoalBudgetIncomeDraftSource(source,basis,budget);
 if(!partial)return null;
 const gap:Gap=freezeRecognitionValue({...partial,version:goalBudgetIncomeDraftVersion,
  owner:'goal_budget_gap',path:[income],missing:'net_income_basis'});
 const digest=recognitionDigest(gap);
 admitted.set(gap,{source,scope:original,digest});
 openedSources.add(source);
 return Object.freeze({status:'goal_budget_income_basis_source_proof' as const,gap,targetDigest:digest,
  question:'Указанный ежемесячный доход — на руки или до вычета налогов? Если сумма на руки, повторите её с подписью «Доход на руки» и единицей «рублей в месяц».'});
}

/** Match a whole literal reply to the same exact previously stated amount.
 * This only verifies semantic compatibility. The checkpoint values supplied
 * to this prototype are not an HMAC authorization: before a future writer
 * can consume anything, C10 must authenticate, lock and reissue the original.
 * A returned typed input draft is not executable or a certified financial fact. */
export function proveRecognitionGoalBudgetIncomeBasisReply(gap:Gap,original:RecognitionExtractionSource,
 reply:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget) {
 const prior=admitted.get(gap),current=scope(basis,true);
 const pin={version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac};
 if(!prior||!current||prior.source!==original||!isIssuedRecognitionExtractionSource(original)||
  !isIssuedRecognitionExtractionSource(reply)||original.frame.requestId===reply.frame.requestId||
  reply.frame.basisDigest!==recognitionDigest(basis)||!isRecognitionCheckpoint(pin)||pin.head!==gap.frame.requestId||
  basis.clarificationProtocol!==goalBudgetIncomeDraftVersion||basis.clarificationTargetDigest!==prior.digest||
  current.asOf<prior.scope.asOf||!isDeepStrictEqual(current.stable,prior.scope.stable))return invalid;
 const literal=proveRecognitionGoalBudgetNetIncomeLiteral(reply,budget);
 if(!literal||literal.minor!==gap.unknown.minor)return invalid;
 try{
  const descriptor=recognitionCalculatorSlot(capability.key,capability.variant,gap.path,budget)?.slot;
  if(!descriptor||recognitionDigest(descriptor)!==gap.descriptorDigest)return invalid;
  const parameters={...gap.draft.parameters as JsonObject,[income]:literal.minor};
  validateRecognitionStandaloneCalculatorInput(capability.key,capability.variant,parameters,budget);
  admitted.delete(gap);
  return freezeRecognitionValue({status:'goal_budget_net_income_confirmed' as const,
    targetDigest:prior.digest,original:gap.frame,literal,inputDraft:{...gap.draft,parameters}});
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return invalid;throw error;}
}
