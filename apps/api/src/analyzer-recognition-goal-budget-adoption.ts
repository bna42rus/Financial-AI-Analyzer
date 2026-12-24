/** Confirmation is a planning assumption only. Do not copy a phrase or
 * quoted amount into a calculator. The protected C10 reader supplies a fresh
 * reverified historical candidate and the reopened exact original goal. */
import {isDeepStrictEqual as same} from 'node:util';
import {acceptsGoalBudget} from '../../../packages/analyzer/src/next/goal-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {CalculatorResult} from '../../../packages/analyzer/src/calculators.ts';
import {factDisplay} from '../../../packages/analyzer/src/fact-display.ts';
import {currentConfirmedGoalEdit} from './analyzer-recognition-goal-budget-editor.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionGoalAdviceLivingAssumption,type GoalAdviceDraft} from './analyzer-recognition-goal-multi-draft.ts';
import {recognitionNativeCalculator,recognitionNativeCalculatorVariant} from './analyzer-recognition-native-calculators.ts';
import {recognitionCalculatorExecutionPorts} from './analyzer-recognition-calculator-execution.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {compileRecognitionPlan,type VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {executeRecognitionPlan} from './analyzer-recognition-execute.ts';
import {recognitionDigest,recognitionWire,freezeRecognitionValue,type JsonObject} from './analyzer-recognition-wire.ts';
import type {RecognitionGoalBudgetExecution} from './analyzer-recognition-goal-budget-execution.ts';
import {recognitionApplicationGoalBudgetEditView,recognitionApplicationGoalBudgetAdoptionView,recognitionUnifiedProtectedComparisonProfile,goalNetIncomeConfirmationWindowMs} from './analyzer-recognition-read-contract.ts';
import {recognitionHypotheticalClarificationScope} from './analyzer-recognition-calculator-binding.ts';
export const potentialRecognitionGoalBudgetAdoption=(q:string)=>typeof q==='string'&&q.length<=200&&acceptsGoalBudget(q);
export function recognitionGoalBudgetExplicitConfirmation(s:RecognitionExtractionSource){
 if(!isIssuedRecognitionExtractionSource(s)||!potentialRecognitionGoalBudgetAdoption(s.evidence.text))return false;
 const e=s.evidence;return !e.syntax.length&&!e.incomplete.length&&!e.numbers.length&&!e.wordNumbers.length&&
  !/[\p{Cf}\p{Cs}\x00-\x1f\x7f\u2028\u2029]/u.test(e.text)&&!e.lexical.some(l=>l.quoted||l.kind==='entity'||l.entityRef!==undefined);
}
export function recognitionGoalBudgetApprovalScope(basis:JsonObject,diagnostic:JsonObject,digest:string){
 const now=recognitionHypotheticalClarificationScope(basis),prior=recognitionHypotheticalClarificationScope(diagnostic);
 return !!now&&!!prior&&same(now.stable,prior.stable)&&now.asOf>=prior.asOf&&
  Date.parse(now.asOf)-Date.parse(prior.asOf)<goalNetIncomeConfirmationWindowMs&&basis.protectedLedgerView===recognitionApplicationGoalBudgetAdoptionView&&
  basis.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile&&basis.goalBudgetParentDigest===digest&&basis.certificate===recognitionDigest(null)&&
  !Object.hasOwn(basis,'goalAdviceVersion')&&!Object.hasOwn(basis,'clarificationProtocol');
}
export async function buildGoalBudgetAssumptionStage(s:RecognitionExtractionSource,basis:JsonObject,draft:GoalAdviceDraft,
 e:RecognitionGoalBudgetExecution,diagnosticDigest:string,budget:RecognitionWorkBudget){
 const q=e.proposal;if(!q||q.ownerSubjectDigest!==recognitionDigest(draft)||e.observation.blockers.length||q.minor!==e.observation.maximumOutflowMinor||
  q.observationDigest!==recognitionDigest(e.observation)||q.rootFactDigest!==e.rootFactDigest||q.sourceDigest!==recognitionDigest(e.sourceUnion)||
  !recognitionGoalBudgetExplicitConfirmation(s)||s.frame.basisDigest!==recognitionDigest(basis)||basis.goalBudgetParentDigest!==diagnosticDigest)return null;
 const scenario=recognitionGoalAdviceLivingAssumption(draft,q.minor,budget);
 const remaining=draft.missing.filter(f=>f!=='budget.monthlyExpenses');
 const adopted=freezeRecognitionValue({version:'cashneuro-goal-confirmed-planning-assumption/1',role:q.role,currency:q.currency,cadence:q.cadence,
  minor:q.minor,basis:'confirmed_historical_peak',sourceDigest:recognitionDigest(q),diagnosticDigest,confirmationFrame:s.frame,goalSubjectDigest:q.ownerSubjectDigest});
 const prefix='По введённому плану принят бюджет на жизнь '+factDisplay(q.minor,'money')+' в месяц. Списание, перевод и изменение фактических операций не выполнялись.';
 const live=()=>recognitionGoalBudgetExplicitConfirmation(s)&&s.frame.basisDigest===recognitionDigest(basis);
 return renderGoalScenario(s,basis,scenario,remaining,adopted,prefix,live,budget);
}
export function renderBoundGoalBudgetEdit(s:RecognitionExtractionSource,basis:JsonObject,bound:NonNullable<Awaited<ReturnType<typeof import('./analyzer-recognition-goal-budget-editor.ts').bindConfirmedGoalEditSource>>>,budget:RecognitionWorkBudget){
 const live=()=>basis.protectedLedgerView===recognitionApplicationGoalBudgetEditView&&currentConfirmedGoalEdit(bound,s,basis)&&s.frame.basisDigest===recognitionDigest(basis)&&same(bound.frame,s.frame);
 if(!live())return null;
 const {edit}=bound,e=edit.fields['budget.monthlyExpenses'];
 const prefix='По введённому плану условия цели пересчитаны.'+(edit.replacesConfirmedExpense&&e?.kind==='money'&&typeof e.minor==='string'?' Новый бюджет на жизнь: '+factDisplay(e.minor,'money')+' в месяц.':'')+' Фактические операции не изменены.';
 return renderGoalScenario(s,basis,edit.scenario,edit.remaining,bound,prefix,live,budget);
}
async function renderGoalScenario<A extends Parameters<typeof recognitionDigest>[0]>(s:RecognitionExtractionSource,basis:JsonObject,
 scenario:ReturnType<typeof recognitionGoalAdviceLivingAssumption>,remaining:readonly string[],adopted:A,prefix:string,live:()=>boolean,budget:RecognitionWorkBudget){
 if(!live())return null;
 if(!scenario){
  if(!remaining.length)return null;
  return {text:prefix+' Для завершения расчёта уточните оставшиеся условия цели: '+remaining.join(', ')+'.',projection:{adopted,remaining},proof:{adopted,registryHash:recognitionWire.registryHash,planDigest:null}};
 }
 if(scenario.status!=='conditional_goal_source')return {text:prefix+(scenario.status==='goal_already_met_source'?' Начальные накопления уже покрывают цель.':' Свободного ежемесячного остатка нет.'),
  projection:{adopted,scenario},proof:{adopted,registryHash:recognitionWire.registryHash,planDigest:null}};
 const cap=recognitionNativeCalculator(Object.hasOwn(scenario.parameters,'savings.months')?'savings_goal':'goal_term')!;
 const node:VerifiedRecognitionNode={id:'calculator',...cap.leaf,visible:true,variant:cap.variant,proof:'true',parameters:scenario.parameters,requestedOutputs:[recognitionResultKey]};
 const {envelope}=await compileRecognitionPlan({...s.frame,basis,nodes:[node],bindings:[]},{current:async()=>live(),verifyBinding:async()=>false,
  verifyNode:async(n,d,f)=>live()&&same(n,node)&&recognitionNativeCalculatorVariant(d,n.variant)===cap&&f.sourceDigest===s.frame.sourceDigest&&
  f.basisDigest===s.frame.basisDigest&&f.requestId===s.frame.requestId&&f.registryHash===recognitionWire.registryHash},budget);
 if(!envelope||envelope.bindings.length||envelope.blocked.length||envelope.pruned.length||envelope.plan.steps.length!==1)return null;
 const native=recognitionCalculatorExecutionPorts();let claimed=false;
 const run=await executeRecognitionPlan(envelope,{...native,current:async p=>live()&&p===envelope,claimExecution:async p=>{
  if(claimed||!live()||p!==envelope)return false;claimed=true;return true;},validateMaterialized:async(step,_d,edges,p)=>claimed&&live()&&p===envelope&&!edges.length&&same(step,p.plan.steps[0]),
  verifyResultBinding:async()=>false,materialize:async()=>{throw new TypeError('UNREGISTERED_GOAL_BUDGET_EDGE');},classifyError:async()=>'global'},budget);
 if(!live()||!same(run.metrics,{invocations:1,materializations:0})||run.outputs.length!==1||run.outputs[0]?.outputs.length!==1)return null;
 const f=run.outputs[0]!.outputs[0]!.fact;
 if(f.quality==='unavailable'){
  if(run.status!=='unavailable'||f.reason!=='calculator_goal_not_reached')return null;
  return {text:prefix+' При таких условиях цель не достигается в расчётном горизонте.',projection:{adopted,status:f.reason},proof:{adopted,planDigest:envelope.planDigest,factDigest:recognitionDigest(f)}};
 }
 if(run.status!=='ok'||f.quality!=='exact'||f.type!=='display_result'||f.role!=='display'||f.referenceEligible||f.producer!=='calculator'||
  f.provenance.owner!==node.operation||f.provenance.planDigest!==envelope.planDigest||f.provenance.locator!=='native_result'||!same(f.provenance.sourceReceipts,[]))return null;
 const result=f.value as unknown as CalculatorResult;if(!result||result.kind!==node.operation)return null;
 return {text:prefix+' По этому условному сценарию доступно '+factDisplay(scenario.availableMonthlyMinor,'money')+' в месяц. '+
  (scenario.rateBasis==='zero_return_baseline'?'Базовый сценарий без доходности, а не банковская ставка. ':'')+cap.render(result),
  projection:{adopted,scenario,calculation:result},proof:{adopted,registryHash:envelope.registryHash,planDigest:envelope.planDigest,factDigest:recognitionDigest(f)}};
}
