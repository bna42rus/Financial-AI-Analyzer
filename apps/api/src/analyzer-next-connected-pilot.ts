/** Synthetic connected-feature acceptance. Expectations run only after the
 * ordinary HTTP engine; they never choose a tool or authorize execution. */
import {createHash} from 'node:crypto';
import {executeNextTurn} from './analyzer-next-turn.ts';
import {calculatorExamples,exampleMatches} from '../../../packages/analyzer/test/fixtures/next-calculators.ts';
import type {CalculatorExample} from '../../../packages/analyzer/test/fixtures/next-calculators.ts';
import type {LoanInput} from '../../../packages/analyzer/src/calculators.ts';
import type {PrototypeSession} from '../../../packages/analyzer/src/next/workflow.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {nextReviewSchema} from './analyzer-next-review.ts';
import type {AssistantModel,AssistantJournal} from './assistant-workflow.ts';

type Case={id:string;chain:string;question:string;example?:CalculatorExample;loan?:CalculatorExample<LoanInput>;information?:RegExp;missing?:string[];
 requiresModel?:boolean;comparisonKind?:'loan_comparison'|'deposit_comparison';comparison?:{valuesMinor:string[];deltasFromFirstMinor:string[];winnerIndexes:number[]}};
const deposit=calculatorExamples.find(c=>c.id==='deposit')!,reserve=calculatorExamples.find(c=>c.id==='reserve')!;
const changed=(base:CalculatorExample,id:string,question:string,input:Record<string,unknown>,numbers:Record<string,string>):Case=>({id,chain:base.id,question,example:{...base,id,question,input:{...base.input,...input} as CalculatorExample['input'],numbers}});
export const connectedCases:readonly Case[]=[
 ...calculatorExamples.map(example=>({id:'connected-'+example.id,chain:example.id,question:example.question,example})),
 {id:'connected-help',chain:'help',question:'Что ты умеешь?',information:/Могу посчитать доходы/},
 {id:'connected-unavailable',chain:'unavailable',question:'А какие функции у тебя пока недоступны?',information:/недоступны работа с финансовыми документами/},
 {id:'connected-deposit-capability',chain:'capability',question:'Ты умеешь посчитать вклад с капитализацией?',information:/могу рассчитать вклад/},
 {id:'connected-help-typo',chain:'help-typo',question:'Что ты умееш?',information:/Могу посчитать доходы/},
 {id:'connected-term-in-context',chain:'deposit',question:'Что означает капитализцаия процентов?',information:/Капитализация/},
 changed(deposit,'connected-deposit-zero','Теперь ставка 0% годовых, прочие условия оставь прежними.',{annualRatePercent:'0'},{contributedMinor:'120000',interestMinor:'0',endingMinor:'120000'}),
 changed(reserve,'connected-reserve-months','Теперь запас на 3 месяца, остальные условия прежние.',{reserveMonths:3},{'metrics.0.value':'12000000','metrics.1.value':'5000000','metrics.2.value':'7000000'}),
 changed(reserve,'connected-reserve-expenses','А ежемесячные расходы 30000 рублей, остальное не меняй.',{reserveMonths:3,monthlyExpensesRubles:'30000'},{'metrics.0.value':'9000000','metrics.1.value':'5000000','metrics.2.value':'4000000'}),
 {id:'connected-deposit-missing',chain:'deposit-clarification',question:'Новый вклад: 1000 рублей под 12% годовых на 2 месяца, пополнение 100 рублей в конце каждого месяца. Капитализацию ещё не выбрал — уточни её.',missing:['capitalization']},
 // Separate interest: 10 RUB in month one, 11 RUB in month two after the
 // first 100 RUB addition; the second addition earns nothing this period.
 {id:'connected-deposit-answer',chain:'deposit-clarification',question:'Без капитализации.',example:{...deposit,input:{...deposit.input,capitalization:false} as CalculatorExample['input'],numbers:{contributedMinor:'120000',interestMinor:'2100',endingMinor:'122100'}}},
];
export const connectedVersion='analyzer-next-connected/1';
// The v1 receipts use the original criterion for this free help question.
 // The current answer is still checked against the updated criterion below.
export const connectedSignature=createHash('sha256').update(JSON.stringify({version:connectedVersion,cases:connectedCases.map(c=>({
 ...c,information:c.id==='connected-unavailable'?'недоступны изменение операций':c.information?.source,
}))})).digest('hex');
export async function runConnectedTurn(c:Case,session:PrototypeSession,environment:Environment,model:()=>AssistantModel,journal:AssistantJournal,authorize:()=>Promise<void>,dispatch:'allow'|'replay_only'='allow'){
 const before=session.snapshot(),received=journal.receipt.calls.filter(c=>c.state==='received').length;
 const {result,answer,localClarification}=await executeNextTurn(session,environment,model,journal,authorize,async()=>{throw Error('CONNECTED_PRIVATE_READ_FORBIDDEN');},dispatch);
 const after=session.snapshot(),calls=journal.receipt.calls;
 let matches=false;
 if(c.information)matches=result.status==='explanation'&&answer.mode==='ai'&&c.information.test(answer.text)&&calls.length===0&&JSON.stringify(before)===JSON.stringify(after);
 else if(c.missing)matches=result.status==='waiting'&&answer.mode==='clarification'&&c.missing.every(f=>result.preparation.status==='waiting'&&result.preparation.missing.includes(f))&&after.history.length===before.history.length;
 else if(c.example)matches=result.status==='completed'&&result.outcome.kind==='calculation'&&exampleMatches(c.example,result.outcome.result)&&JSON.stringify(answer.calculation)===JSON.stringify(result.outcome.result)&&after.history.length===before.history.length+1;
 else if(c.loan&&result.status==='completed'&&result.outcome.kind==='loan'){
  const [loan]=result.outcome.results;
  matches=result.outcome.results.length===1&&!!loan&&exampleMatches(c.loan,loan)&&
   JSON.stringify(answer.calculation)===JSON.stringify(loan)&&after.history.length===before.history.length+1;
 }
 else if(c.comparison&&result.status==='completed'&&result.outcome.kind===(c.comparisonKind??'deposit_comparison')){
  const {valuesMinor,deltasFromFirstMinor,winnerIndexes,results}=result.outcome;
  matches=JSON.stringify({valuesMinor,deltasFromFirstMinor,winnerIndexes})===JSON.stringify(c.comparison)&&
   JSON.stringify(answer.report?.sections.map(section=>section.calculation))===JSON.stringify(results)&&after.history.length===before.history.length+1;
 }
 if(c.requiresModel!==undefined)matches=matches&&(c.requiresModel?calls.length===2:calls.length===0);
 if(localClarification)matches=matches&&calls.length===0&&result.understandingCalls===0;
 else if(!c.information&&calls.length===0)matches=matches&&result.understandingCalls===0;
 else if(!c.information)matches=matches&&calls.length===2&&calls.every(c=>c.state==='received'&&!!c.usage)&&(calls[1]?.value as any)?.decision==='accept';
 const review=calls[1];
 const decision=review?.state==='received'&&review.usage?(review.value as {decision?:unknown}|null)?.decision:undefined;
 const accepted=decision==='accept'?true:decision==='reject'?false:undefined;
 return {result,matches,resolved:localClarification?'local_clarification':c.information?'local_information':result.status==='completed'?result.outcome.kind:result.status,replayed:received>0,accepted};
}

// Each of the four received failures is the first turn of its chain.
const connectedRetestFailures: Readonly<Record<string,string>>={
 'connected-deposit':'INTENT_PROTOTYPE_INVALID',
 'connected-savings-goal':'SEMANTIC_REVIEW_REJECTED',
 'connected-goal-term':'INTENT_PROTOTYPE_INVALID',
 'connected-refinance':'TASK_REFERENCE_INVALID',
};
export function pilotAttemptId(originalId:string,version:string){
 const bytes=createHash('sha256').update(version+'\0'+originalId).digest().subarray(0,16);
 bytes[6]=(bytes[6]!&0x0f)|0x50;
 bytes[8]=(bytes[8]!&0x3f)|0x80;
 const hex=bytes.toString('hex');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
export function connectedRetestCases(ids:readonly string[]){
 return connectedCases.flatMap((scenario,index)=>{
  const expectedFailure=connectedRetestFailures[scenario.id];
  if(!expectedFailure)return [];
  const originalId=ids[index]!;
  const id=pilotAttemptId(originalId,'cashneuro-connected-retest/1');
  return [{index,originalId,id,expectedFailure}];
 });
}

export async function verifyConnectedRetest(
 scenario:Case, expectedFailure:string, session:PrototypeSession, environment:Environment,
 model:()=>AssistantModel, receipt:AssistantJournal['receipt'], authorize:()=>Promise<void>,
){
 const invalidReview=expectedFailure==='SEMANTIC_REVIEW_FAILED';
 const twoCalls=invalidReview||expectedFailure==='SEMANTIC_REVIEW_REJECTED';
 if(receipt.result||receipt.calls.length!==(twoCalls?2:1)||
    receipt.calls.some((call,index)=>call.state!=='received'||!call.usage||call.phase!==(index===0?'understand':'check_changes'))){
  throw Error('CONNECTED_RETEST_RECEIPT_INVALID');
 }
 if(invalidReview){
  let valid=true;
  try{assertClosedSchema(receipt.calls[1]!.value,nextReviewSchema);}catch{valid=false;}
  if(valid)throw Error('CONNECTED_RETEST_OUTCOME_CHANGED');
 }
 const deny=async()=>{throw Error('CONNECTED_RETEST_PREFLIGHT_DISPATCH');};
 const journal={receipt,persist:deny,reserve:deny,settle:deny};
 const old=await runConnectedTurn(scenario,session,environment,model,journal,authorize,'replay_only');
 if(old.matches||old.result.status!=='failed'||old.result.code!==expectedFailure){
  throw Error('CONNECTED_RETEST_OUTCOME_CHANGED');
 }
}

// Reconstruct the prerequisite states with saved replies before letting any
// unfinished turn reach the provider.
const unfinishedConnectedCases=new Set([
 'connected-tax-rules','connected-insurance','connected-savings-schedule',
 'connected-term-in-context','connected-deposit-zero','connected-reserve-months',
 'connected-reserve-expenses','connected-deposit-missing','connected-deposit-answer',
]);
export function connectedCompletionPlan(ids:readonly string[]){
 const retestIds=new Map(connectedRetestCases(ids).map(attempt=>[attempt.index,attempt.id]));
 const plan=connectedCases.map((scenario,index)=>({
  scenario,index,requestId:retestIds.get(index)??ids[index]!,
  dispatch:unfinishedConnectedCases.has(scenario.id)?'allow' as const:'replay_only' as const,
 }));
 return [...plan.filter(entry=>entry.dispatch==='replay_only'),...plan.filter(entry=>entry.dispatch==='allow')];
}

export function connectedDepositRepairs(ids:readonly string[]){
 return connectedCases.flatMap((scenario,index)=>{
  const reviewOnly=scenario.id==='connected-deposit-zero';
  if(!reviewOnly&&scenario.id!=='connected-deposit-missing')return [];
  const originalId=ids[index]!;
  return [{index,originalId,id:pilotAttemptId(originalId,'cashneuro-connected-deposit-repair/1'),
   reviewOnly,expectedFailure:reviewOnly?'SEMANTIC_REVIEW_FAILED':'TASK_CLARIFICATION_REFERENCE_INVALID'}];
 });
}

export function connectedDepositAnswerId(ids:readonly string[]){
 const index=connectedCases.findIndex(scenario=>scenario.id==='connected-deposit-answer');
 return pilotAttemptId(ids[index]!,'cashneuro-connected-local-deposit-answer/1');
}

export function connectedDepositRepairPlan(ids:readonly string[]){
 const repairs=new Map(connectedDepositRepairs(ids).map(attempt=>[attempt.index,attempt]));
 const previous=connectedCompletionPlan(ids);
 const confirmed=[],pending=[];
 for(const entry of previous){
  const attempt=repairs.get(entry.index);
  if(attempt){
   pending.push({...entry,requestId:attempt.id,dispatch:'allow' as const});
  }else if(entry.scenario.id==='connected-deposit-answer'){
   pending.push({...entry,requestId:connectedDepositAnswerId(ids),dispatch:'replay_only' as const});
  }else confirmed.push({...entry,dispatch:'replay_only' as const});
 }
 return [...confirmed,...pending];
}
