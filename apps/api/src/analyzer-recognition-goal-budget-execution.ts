/** Separate C09 profile for a current goal's three-month ledger diagnostic.
 * Twelve exact visible roots, no implicit Ref and no ability to adopt a number
 * or complete a goal. Output must still pass authenticated C10 publication. */
import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from './analyzer-recognition-plan.ts';
import {executeRecognitionPlan,type RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import {goalBudgetUnionMatchesTransaction,type VerifiedCausalSourceUnion,causalSourceRootPins,causalSourceUnionMatchesNativeProducers,currentCausalGoalBudgetObservation,verifyCausalSourceUnion,isCurrentCausalSourceUnion,collectCausalRootRecipes} from './analyzer-recognition-causal-source-union.ts';
import {recognitionGoalBudgetCandidateSourceCurrent,recognitionGoalBudgetCandidateSubject,type GoalBudgetCandidateSource} from './analyzer-recognition-goal-budget-candidate-source.ts';
import {recognitionExecutionKey} from './analyzer-recognition-catalogue.ts';
import type {OperatorStatementArchive} from './analyzer-statement-source-archive.ts';
import {freezeRecognitionValue,recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';
type Receipt=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
const historicalUnions=new WeakMap<object,VerifiedCausalSourceUnion>();
export function goalBudgetObservationMatchesTransaction(db:PoolClient,tx:unknown,result:object){
 const union=historicalUnions.get(result);return !!union&&goalBudgetUnionMatchesTransaction(db,tx,union);
}
const total='report.total';
const ledgerKey=recognitionExecutionKey({action:'compute',subject:'report',operation:'sum'});
const refused=():never=>{throw new TypeError('GOAL_BUDGET_C09_UNPROVED');};
export async function executeRecognitionGoalBudgetCandidate(db:PoolClient,basis:JsonObject,g:GoalBudgetCandidateSource,archive:OperatorStatementArchive,binding:unknown,budget:RecognitionWorkBudget){
 const live=()=>recognitionGoalBudgetCandidateSourceCurrent(g,basis);
 if(!live())return null;
 const {source}=g,{envelope}=await compileRecognitionPlan({...source.frame,basis,nodes:g.nodes,bindings:[]},{...g.planProof,current:async()=>live()},budget);
 if(!envelope||envelope.blocked.length||envelope.pruned.length||envelope.bindings.length||envelope.plan.steps.length!==12)return null;
 const recipes=collectCausalRootRecipes(envelope,budget);
 if(!recipes||recipes.length!==12||!recipes.every(r=>r.visible&&!r.range.bankId))return null;
 const union=await verifyCausalSourceUnion(db,basis,source,envelope,archive,binding,budget,g);if(!union||!live())return null;
 const observation=await currentCausalGoalBudgetObservation(db,union,g,envelope,basis);
 if(!observation||union.evidence.roots.length!==12)return null;
 const sourceById=new Map(recipes.map(r=>[r.stepId,r])),stepById=new Map(envelope.plan.steps.map(s=>[String(s.id),s])),receipts=new Map<string,Receipt>();
 const roots=new Map(union.evidence.roots.map(r=>[r.stepId,r]));
 // Same DB transaction as C09. Full current-transaction and receipt checks
 // before and after the batch. No model transport or state-changing ports.
 const current:RecognitionPlanPorts['current']=async p=>p===envelope&&live();
 const accepts:RecognitionPlanPorts['validateMaterialized']=async(step,d,links,p)=>!links.length&&p===envelope&&
  live()&&d.key===ledgerKey&&d.owner==='ledger'&&d===recognitionStepDescriptor(p,stepById.get(String(step.id))!)&&same(step,stepById.get(String(step.id)));
 let claimed=false;
 const run=await executeRecognitionPlan(envelope,{current,claimExecution:async p=>{if(claimed||!await current(p)||!await isCurrentCausalSourceUnion(db,union,source,p,basis))return false;claimed=true;return true;},
  validateMaterialized:accepts,verifyResultBinding:async()=>false,materialize:async()=>refused(),
  async invoke(step,d,links,p,w){
   const id=String(step.id),r=sourceById.get(id),root=roots.get(id);
   if(!claimed||!r||!root||receipts.has(id)||!await accepts(step,d,links,p,w))return refused();
   const pins=await causalSourceRootPins(db,union,id,source,p,basis);if(!pins)return refused();
   const period={start:r.range.from,end:new Date(Date.parse(r.range.through)+86400000).toISOString().slice(0,10)};
   const receipt:Receipt=freezeRecognitionValue({stepId:id,executionKey:d.key,basisDigest:p.basisDigest,status:'ok',outputs:{[total]:{quality:'exact',
    type:'money',role:'money',referenceEligible:false,value:root.sum,provenance:{...pins,owner:'ledger',flow:'period_total',source:'workspace_ledger',scope:'known_workspace_accounts',
     unit:'RUB',encoding:'minor_integer_string',metric:r.metric,period,basisDigest:p.basisDigest,planDigest:p.planDigest,registryHash:p.registryHash,stepId:id,
     dataRevision:basis.dataRevision!,accessRevision:basis.accessRevision!,inputDigest:recognitionDigest(step),queryDigest:root.queryDigest,
     dependencyDigest:root.retirementDigest,totalAnalysis:{statistic:'sum',unit:'money',sum:root.sum,count:root.count}}}}});
   receipts.set(id,receipt);return receipt;
  },async verifyResult(r,step,d,p){return await current(p)&&d.key===ledgerKey&&same(r,receipts.get(String(step.id)))&&same(step,stepById.get(r.stepId));},
  async verifyOutput(f,o,r,d,p){return await current(p)&&d.key===ledgerKey&&o.key===total&&same(r,receipts.get(r.stepId))&&f===r.outputs[total]&&f.quality==='exact'&&!f.referenceEligible;},
  verifyIndependentOutput:async()=>false,classifyError:async()=>'global'},budget);
 if(run.status!=='ok'||receipts.size!==12||run.outputs.length!==12||!same(run.metrics,{invocations:12,materializations:0}))return null;
 const all=run.outputs.flatMap(o=>o.outputs.length===1&&o.outputs[0]!.key===total?[o.outputs[0]!.fact]:[]);
 if(all.some(f=>f.quality!=='exact'||f.referenceEligible)||!await causalSourceUnionMatchesNativeProducers(db,union,all,source,envelope,basis,budget)||
  await currentCausalGoalBudgetObservation(db,union,g,envelope,basis)!==observation)return null;
 const subject=recognitionGoalBudgetCandidateSubject(g,basis);if(!subject)return null;
 // Observed historical income never sets net income. Existing declared living
 // costs cannot be overwritten by a diagnostic, even with full source coverage.
 const net=subject.fields['budget.monthlyIncomeNet'],exactNet=net?.kind==='money'&&net.currency==='RUB'&&net.cadence==='month'&&net.incomeBasis==='net'&&net.minor!==undefined?BigInt(net.minor):null;
 const mayOffer=!observation.blockers.length&&g.adoptionOffered&&exactNet!==null&&exactNet>BigInt(observation.maximumOutflowMinor);
 const proposal=mayOffer?{version:'cashneuro-recognition-goal-monthly-expense-candidate/1',role:'budget.monthlyExpenses',currency:'RUB',cadence:'month',minor:observation.maximumOutflowMinor,
  basis:'maximum_observed_monthly_outflow',ownerSubjectDigest:g.subjectDigest,sourceDigest:recognitionDigest(union.evidence),rootFactDigest:recognitionDigest(all),
  observationDigest:recognitionDigest(observation),requiresExplicitOwnerConfirmation:true}:null;
 const result=freezeRecognitionValue({profile:'cashneuro-recognition-goal-budget-diagnostic-execution/1',observation,proposal,
  sourceUnion:union.evidence,rootFactDigest:recognitionDigest(all),transactions:union.transactions,statementFiles:union.statementFiles});
 historicalUnions.set(result,union);return result;
}
export type RecognitionGoalBudgetExecution=NonNullable<Awaited<ReturnType<typeof executeRecognitionGoalBudgetCandidate>>>;
export function renderRecognitionGoalBudgetCandidate(result:RecognitionGoalBudgetExecution){
 const {observation:o,proposal}=result,fmt=(n:string|bigint)=>{const a=BigInt(n),v=a<0n?-a:a;return (a<0n?'−':'')+(v/100n).toLocaleString('ru-RU')+(v%100n?','+String(v%100n).padStart(2,'0'):'')+' ₽';};
 const sum=(field:'incomeMinor'|'outflowMinor')=>o.months.reduce((a,m)=>a+BigInt(m[field]),0n);
 const min=o.months.reduce((a,m)=>BigInt(m.remainingMinor)<a?BigInt(m.remainingMinor):a,BigInt(o.months[0]!.remainingMinor));
 const roundedThird=(n:bigint)=>(n+(n<0n?-1n:1n))/3n;
 const reasons:Record<string,string>={unresolved_operations:'не определено назначение части операций',external_outgoing_transfers:'есть внешние исходящие переводы',unattributed_cash_withdrawals:'есть снятие наличных',no_positive_budget_margin:'нет подтверждённого положительного запаса во всех трёх месяцах'};
 return ['По сверенным выпискам подключённых счетов за три завершённых месяца:',
  ...o.months.map(m=>m.from.slice(0,7)+': поступления '+fmt(m.incomeMinor)+', расходы с погашением тела кредита '+fmt(m.outflowMinor)+', остаток '+fmt(m.remainingMinor)+'.'),
  'В среднем за месяц (до копейки): поступления '+fmt(roundedThird(sum('incomeMinor')))+', расходы '+fmt(roundedThird(sum('outflowMinor')))+'. Максимальные месячные расходы: '+fmt(o.maximumOutflowMinor)+'. Минимальный месячный остаток: '+fmt(min)+'.',
  'Поступления по выпискам не доказывают доход на руки. Другие счета, расходы наличными, будущие обязательства и полнота импорта не подтверждаются этим отчётом.',
  ...(o.blockers.length?['Сумму на жизнь не предлагаю: '+o.blockers.map(b=>reasons[b]??b).join('; ')+'.']:[]),
  ...(proposal?['Вариант для плана: '+fmt(proposal.minor)+' на жизнь в месяц. Только если эта сумма покрывает обязательства, резерв и расходы вне импорта, можно подтвердить её для цели. Это принятие условного сценария, не подтверждение полноты выписок.']:
   ['Исторические траты не подставлены в план. Для расчёта нужны явно подтверждённые доход на руки и месячный бюджет.']),
  'Исходная цель и фактические операции не изменены.'].join('\n');
}
