/** Independent signed GoalAdvice lane. All numeric work remains in the
 * common registry/C09 executor; this module only derives the native request
 * from the live source draft and checks the exact returned stage. */
import {isDeepStrictEqual as same} from 'node:util';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {CalculatorResult} from '../../../packages/analyzer/src/calculators.ts';
import type {RecognitionWorkBudget as Budget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import type {NextRecognitionStaged} from './analyzer-next-store.ts';
import type {RecognitionExtractionSource as Source} from './analyzer-recognition-extraction-source.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import {recognitionGoalAdviceScenarioSource,recognitionGoalAdviceQuestion,isIssuedRecognitionGoalAdviceDraft} from './analyzer-recognition-goal-multi-draft.ts';
import type {GoalAdviceDraft} from './analyzer-recognition-goal-multi-draft.ts';
import {recognitionGoalAdvicePublicationVersion,validGoalAdviceExpected,recognitionCheckpointVersion} from './analyzer-recognition-read-contract.ts';
import type {Expected,RecognitionCheckpoint,RecognitionGoalAdvicePublicationVersion} from './analyzer-recognition-read-contract.ts';
import {invokeRecognitionCalculator} from './analyzer-recognition-calculators.ts';

export type GoalAdviceRecord=Readonly<{version:RecognitionGoalAdvicePublicationVersion;draft:GoalAdviceDraft}>;
export type GoalAdviceAdmission=Readonly<{source:Source;record:GoalAdviceRecord;parent?:Readonly<{checkpoint:RecognitionCheckpoint;digest:string}>}>;
export const goalAdviceRecord=(draft:GoalAdviceDraft,version:RecognitionGoalAdvicePublicationVersion=recognitionGoalAdvicePublicationVersion):GoalAdviceRecord=>({version,draft});
export const goalAdviceCurrent=(a:GoalAdviceAdmission)=>isIssuedRecognitionGoalAdviceDraft(a.record.draft,a.source);
const minorText=(value:string)=>{const amount=BigInt(value),abs=amount<0n?-amount:amount;return (amount<0n?'−':'')+String(abs/100n)+','+String(abs%100n).padStart(2,'0')+' ₽';};
type Target=Readonly<{kind:'question'|'text_only';answer:Answer;node:null}>|
 Readonly<{kind:'calculate';node:VerifiedRecognitionNode;source:NonNullable<ReturnType<typeof recognitionGoalAdviceScenarioSource>>}>;
export function goalAdviceTarget(draft:GoalAdviceDraft,budget:Budget):Target|null {
 const question=recognitionGoalAdviceQuestion(draft);
 if(question)return {kind:'question',node:null,answer:{registryVersion,mode:'clarification',notice:{kind:'clarification',code:question.code},text:question.text}};
 const scenario=recognitionGoalAdviceScenarioSource(draft,budget);if(!scenario)return null;
 if(scenario.status==='budget_deficit_source'||scenario.status==='goal_already_met_source'){
  const text=scenario.status==='budget_deficit_source'?'По введённым доходу на руки и бюджету на жизнь доступно для новых накоплений '+minorText(scenario.availableMonthlyMinor)+' в месяц. Сначала нужно увеличить свободный остаток; достижимость цели не подтверждена.':
   'По введённому плану начальные накопления уже покрывают цель.';
  return {kind:'text_only',node:null,answer:{registryVersion,mode:'deterministic',text}};
 }
 const cap=recognitionNativeCalculator(Object.hasOwn(scenario.parameters,'savings.months')?'savings_goal':'goal_term')!;
 return {kind:'calculate',source:scenario,node:{id:'calculator',...cap.leaf,visible:true,variant:cap.variant,proof:'true',parameters:scenario.parameters,requestedOutputs:[recognitionResultKey]}};
}
export function goalAdviceMatchesAdmission(a:GoalAdviceAdmission,basis:JsonObject,expected:Expected) {
 return goalAdviceCurrent(a)&&a.record.version===expected.goalAdviceVersion&&a.source.frame.basisDigest===recognitionDigest(basis)&&validGoalAdviceExpected(expected)&&
  (expected.goalAdviceTargetDigest===undefined?!a.parent:!!a.parent&&a.parent.digest===expected.goalAdviceTargetDigest&&
  same(a.parent.checkpoint,{version:recognitionCheckpointVersion,head:expected.checkpointHead,mac:expected.checkpointMac}));
}
export function goalAdviceAnswerFromStage(draft:GoalAdviceDraft,staged:NextRecognitionStaged,budget:Budget,recompute=false):Answer|null{
 const target=goalAdviceTarget(draft,budget);if(!target)return null;
 if(target.kind!=='calculate')return same(staged,{outcomes:[{id:'request',status:'clarify',nodes:[]}],execution:null,planDigest:null})?target.answer:null;
 const {node,source}=target;if(source.status!=='conditional_goal_source')return null;
 const cap=recognitionNativeCalculator(node.operation!)!;
 const step={id:node.id,action:'compute',operation:recognitionExecutionKey(node),inputs:node.parameters};
 const planDigest=recognitionDigest({steps:[step],outputs:[{ref:node.id,output:recognitionResultKey}]});
 if(staged.planDigest!==planDigest||!same(staged.outcomes,[{id:'request',status:'semantic_ready',nodes:[node]}])||
  staged.execution?.outputs.length!==1||staged.execution.outputs[0]?.id!==node.id||staged.execution.outputs[0]?.outputs.length!==1)return null;
 const entry=staged.execution.outputs[0]!.outputs[0]!;
 if(entry.key!==recognitionResultKey)return null;
 if(staged.execution.status==='unavailable'){
  if(entry.fact.quality!=='unavailable'||entry.fact.reason!=='calculator_goal_not_reached')return null;
  return {registryVersion,mode:'deterministic',text:'По введённому плану цель не достигается в пределах расчётного горизонта. Увеличьте свободный ежемесячный остаток или уточните условия.'};
 }
 const fact=entry.fact;
 if(staged.execution.status!=='ok'||fact.quality!=='exact'||fact.type!=='display_result'||fact.role!=='display'||fact.referenceEligible||
  fact.basisDigest!==draft.frame.basisDigest||fact.provenance.planDigest!==planDigest||fact.provenance.owner!==node.operation||
  fact.provenance.inputDigest!==recognitionDigest(step)||fact.provenance.locator!=='native_result'||!same(fact.provenance.sourceReceipts,[])||
  !same(staged.execution.metrics,{invocations:1,materializations:0}))return null;
 const calculation=fact.value as unknown as CalculatorResult;
 if(calculation.kind!==node.operation||recompute&&!same(invokeRecognitionCalculator(cap.key,cap.variant,node.parameters!,budget),calculation))return null;
 const nominal=source.rateBasis==='zero_return_baseline'?' Базовый сценарий без доходности, а не банковская ставка.':' Ставка — условие введённого сценария.';
 const comparison=calculation.kind==='savings_goal'?
  (()=>{const amount=calculation.metrics.find(m=>m.metricId==='monthly_addition')?.value;if(typeof amount!=='string')return null;const margin=BigInt(source.availableMonthlyMinor)-BigInt(amount);return margin<0n?' До необходимого взноса не хватает '+minorText(String(-margin))+' в месяц.':' Необходимый взнос укладывается во введённый месячный бюджет.';})():'';
 if(comparison===null)return null;
 return {registryVersion,mode:'deterministic',text:'По введённому бюджету доступно '+minorText(source.availableMonthlyMinor)+' в месяц.'+nominal+comparison+' '+cap.render(calculation),calculation};
}
