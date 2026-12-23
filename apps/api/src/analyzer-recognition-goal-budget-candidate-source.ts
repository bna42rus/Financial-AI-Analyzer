/** Current GoalContext explicitly requests an actual budget diagnostic.
 * Twelve ordinary registered sum leaves, no private financial calculation,
 * no user data, no write, no completed-C06 receipt or reference authority. */
import {isDeepStrictEqual as same} from 'node:util';
import {asksGoalBudget,genericBudgetDelegation} from '../../../packages/analyzer/src/next/goal-budget.ts';
import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import {completedCivilMonthWindow} from '../../../packages/analyzer/src/civil-day-window.ts';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionGoalAdviceCurrentSubject,type GoalAdviceDraft} from './analyzer-recognition-goal-multi-draft.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionApplicationGoalBudgetView,recognitionUnifiedProtectedComparisonProfile} from './analyzer-recognition-read-contract.ts';
import {recognitionCausalSourceUnionProfile} from './analyzer-recognition-causal-source-union.ts';
import {recognitionExecutionKey} from './analyzer-recognition-catalogue.ts';
import type {compileRecognitionPlan,VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {recognitionDigest,recognitionWire,freezeRecognitionValue,type JsonObject} from './analyzer-recognition-wire.ts';

import {recognitionGoalBudgetCandidateProfile,recognitionGoalBudgetCandidateMetrics} from './analyzer-recognition-goal-budget-observation.ts';
export {recognitionGoalBudgetCandidateProfile,recognitionGoalBudgetCandidateMetrics,recognitionGoalBudgetCandidateRootId} from './analyzer-recognition-goal-budget-observation.ts';
type Period=Readonly<{start:string;end:string}>;
type PlanProof=Parameters<typeof compileRecognitionPlan>[1];
const ledgerKey=recognitionExecutionKey({action:'compute',subject:'report',operation:'sum'});
const budgetMissing=(draft:GoalAdviceDraft)=>draft.missing.some(x=>x==='budget.monthlyExpenses'||x.startsWith('budget.monthlyExpenses:'));
export const potentialRecognitionGoalBudgetCandidate=(text:string)=>text.length<=512&&asksGoalBudget(text);
export function recognitionGoalBudgetCandidatePeriods(asOf:string,timezone:string):readonly Period[]|null {
 try {
  if(typeof asOf!=='string'||new Date(asOf).toISOString()!==asOf||typeof timezone!=='string')return null;
  const {currentDate}=profileCalendar(new Date(asOf),timezone);
  const a=completedCivilMonthWindow(currentDate,3),b=completedCivilMonthWindow(currentDate,2),c=completedCivilMonthWindow(currentDate,1);
  if(!a||!b||!c)return null;
  return freezeRecognitionValue([{start:a.start,end:b.start},{start:b.start,end:c.start},{start:c.start,end:c.end}]);
 }catch(e){if(e instanceof RangeError||e instanceof TypeError)return null;return null;}
}
export type GoalBudgetCandidateSource=Readonly<{source:RecognitionExtractionSource;subjectDigest:string;periods:readonly Period[];nodes:readonly VerifiedRecognitionNode[];
 adoptionOffered:boolean;planProof:Pick<PlanProof,'verifyNode'|'verifyBinding'>}>;
const live=new WeakMap<GoalBudgetCandidateSource,GoalAdviceDraft>();
function matches(source:RecognitionExtractionSource,draft:GoalAdviceDraft,basis:JsonObject){
 return isIssuedRecognitionExtractionSource(source)&&source.frame.basisDigest===recognitionDigest(basis)&&
  source.frame.requestId!==draft.frame.requestId&&basis.goalBudgetCandidateProfile===recognitionGoalBudgetCandidateProfile&&
  basis.goalBudgetParentDigest===recognitionDigest(draft)&&basis.causalSourceUnionProfile===recognitionCausalSourceUnionProfile&&
  basis.certificate===recognitionDigest(null)&&!Object.hasOwn(basis,'goalAdviceVersion')&&!Object.hasOwn(basis,'clarificationProtocol')&&
  (!Object.hasOwn(basis,'protectedLedgerView')&&!Object.hasOwn(basis,'protectedComparisonProfile')||
   basis.protectedLedgerView===recognitionApplicationGoalBudgetView&&basis.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile)&&recognitionGoalAdviceCurrentSubject(draft,basis);
}
export function proveRecognitionGoalBudgetCandidateSource(source:RecognitionExtractionSource,draft:GoalAdviceDraft,basis:JsonObject,budget:RecognitionWorkBudget):GoalBudgetCandidateSource|null {
 if(!matches(source,draft,basis)||!potentialRecognitionGoalBudgetCandidate(source.evidence.text))return null;
 try{
  const {text,lexical,syntax,incomplete,numbers,wordNumbers}=source.evidence;
  budget.tick(text.length+lexical.length+numbers.length+wordNumbers.length);
  if(syntax.length||incomplete.length||numbers.length||wordNumbers.length||/[\p{Cf}\p{Cs}\x00-\x1f\x7f\u2028\u2029]/u.test(text)||
   lexical.some(x=>x.quoted||x.kind==='entity'||x.entityRef!==undefined)||genericBudgetDelegation(text)&&!budgetMissing(draft))return null;
  const periods=recognitionGoalBudgetCandidatePeriods(String(basis.asOf),String(basis.timezone));if(!periods)return null;
  const nodes=freezeRecognitionValue(periods.flatMap((period,i)=>recognitionGoalBudgetCandidateMetrics.map(metric=>({
   id:'goal-budget-'+(i+1)+'-'+metric,action:'compute',subject:'report',operation:'sum',visible:true,proof:'true',
   parameters:{'analysis.metric':metric},conditions:{rows:{field:'period',op:'eq',value:period}},requestedOutputs:['report.total'],
  } satisfies VerifiedRecognitionNode))));
  const grant:GoalBudgetCandidateSource=Object.freeze({source,subjectDigest:recognitionDigest(draft),periods,nodes,adoptionOffered:!draft.fields['budget.monthlyExpenses'],
   planProof:Object.freeze({
    verifyBinding:async()=>false,
    async verifyNode(node:VerifiedRecognitionNode,d:Parameters<PlanProof['verifyNode']>[1],frame:Parameters<PlanProof['verifyNode']>[2],work:RecognitionWorkBudget){
     work.tick();return matches(source,draft,basis)&&frame.requestId===source.frame.requestId&&frame.basisDigest===source.frame.basisDigest&&frame.sourceDigest===source.frame.sourceDigest&&
      frame.registryHash===recognitionWire.registryHash&&d.key===ledgerKey&&d.owner==='ledger'&&nodes.some(n=>same(n,node));
    }
   })});
  live.set(grant,draft);return grant;
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError)return null;throw e;}
}
export const recognitionGoalBudgetCandidateSourceCurrent=(g:GoalBudgetCandidateSource,basis:JsonObject)=>{
 const parent=live.get(g);return !!parent&&matches(g.source,parent,basis)&&g.subjectDigest===recognitionDigest(parent);
};
export const recognitionGoalBudgetCandidateSubject=(g:GoalBudgetCandidateSource,basis:JsonObject)=>
 recognitionGoalBudgetCandidateSourceCurrent(g,basis)?live.get(g):undefined;
