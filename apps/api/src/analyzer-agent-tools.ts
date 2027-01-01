import type {PoolClient} from 'pg';
import {createOperationSelector,type OperationRow} from '../../../packages/finance-core/src/operations.ts';
import {metricMatches} from '../../../packages/finance-core/src/metrics.ts';
import type {AmountPart} from '../../../packages/analyzer/src/agent/facts.ts';
import {LedgerScopeBook,nativeReadAdapters,componentEligible} from '../../../packages/analyzer/src/agent/read-tools.ts';
import type {AgentBasis} from '../../../packages/analyzer/src/agent/facts.ts';
import type {BudgetTaskRequest} from '../../../packages/analyzer/src/budget-read.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import {operationsDataset} from './operations.ts';
import {readAnalyzerBudgets} from './analyzer-budget-read.ts';
import {readStatementCoverageWithLineage} from './import-statement-coverage.ts';
import {obligationBook,mandatoryObligationBook} from './obligations.ts';
import {prepareFinance} from './finance.ts';
import {obligationWindowAdapter} from '../../../packages/analyzer/src/agent/obligation-window.ts';
import {obligationAdapter} from '../../../packages/analyzer/src/agent/other-tools.ts';
import {calendarDay} from '../../../packages/finance-core/src/budgets.ts';
type Within=<T>(fn:(db:PoolClient)=>Promise<T>)=>Promise<T>;
import type {AgentLineage as Lineage} from './analyzer-agent-lineage.ts';
export function observedCreditParts(ops:readonly OperationRow[],total:string):AmountPart[]|undefined{
 if(!ops.length||ops.length>5000||!/^\d+$/u.test(total))return;
 const sums={principal:0n,interest:0n,fee:0n,insurance:0n};
 for(const o of ops)for(const p of o.parts){
  if(!p.included||!metricMatches('loan_payments',p,o))continue;
  const k=o.componentTypes?.[p.componentId??''];if(!k||!Object.hasOwn(sums,k))return;
  if(k!=='principal'&&!metricMatches('loan_costs',p,o))return;
  sums[k as keyof typeof sums]-=BigInt(p.amountMinor);
 }
 const cost=sums.interest+sums.fee+sums.insurance;if(sums.principal+cost!==BigInt(total))return;
 const children=[['Проценты',sums.interest],['Комиссии',sums.fee],['Страховка',sums.insurance]] as const;
 return [{label:'Погашение основного долга',value:String(sums.principal)},{label:'Стоимость кредита',value:String(cost),...(cost?{parts:children.filter(([,v])=>v>0n).map(([label,v])=>({label,value:String(v)}))}:{})}];
}
/** Construct only inside a Next request with its guarded transaction runner.
 * Data never comes from model-supplied identities. The caller must retain
 * lineage (privately) for final publication and source erasure. */
export function assembleOwnedAgentReads(input:{basis:AgentBasis;book:LedgerScopeBook;calendar:{now:Date;timezone:string};within:Within;
 rememberRead?:(query:import('../../../packages/analyzer/src/registry.ts').Query)=>void;keepLineage:(l:Lineage,db:PoolClient)=>void|Promise<void>;obligationPlanOnly?:{question:string};obligationScope?:{from?:string;through?:string};allowObligations?:true;budgetScope?:{name:string;date:string};allowBudget?:(r:BudgetTaskRequest)=>boolean}){
 const {basis,book,calendar,within,keepLineage}=input;
 const adapters=nativeReadAdapters(basis,book,{
  ledger:query=>within(async db=>{
   const dataset=await operationsDataset(db,basis.ownerId);
   if(dataset.state.generation!==basis.generation||dataset.state.revision!==basis.dataRevision)throw new TypeError('AGENT_BASIS_CHANGED');
   const {answer,dependencyIds}=await calculateAnalyzerQuery(db,basis.ownerId,query,calendar.now,{mode:'deterministic',timezone:calendar.timezone,periodFromQuestion:true,followUp:false,...(query.grouping==='time'?{monthlyEvidence:true as const}:{})},dataset);
   const {from,through}=query.filter;let complete=false,files:readonly string[]=[];
   // Restrict positive coverage to a closed, actual, single historical window.
   // Comparisons, forecasts and projections need their own multi-window proof.
   if(from&&through&&query.comparison==='none'&&!query.options&&through<calendarDay(calendar.now,calendar.timezone)){
    const days=(Date.parse(through)-Date.parse(from))/86400000+1;
    if(days>0&&days<=366){
     const result=await readStatementCoverageWithLineage(db,basis.ownerId,dataset,{from,through},query.filter.calendarBasis??'operation'),c=result.coverage;
     files=result.fileIds;
     complete=c.from===from&&c.through===through&&c.days===days&&!c.limited&&c.accounts.length>0&&
      c.accounts.every(a=>a.coveredDays===days&&!a.uncovered.length&&!a.balanceConflictFiles);
    }
   }
   await keepLineage({transactionIds:dependencyIds,fileIds:files},db);input.rememberRead?.(query);
   // Preserve the native selector; do not aggregate connected lineage rows.
   const f=query.filter,eligible=componentEligible(query);
   const parts=eligible&&answer.result?observedCreditParts(createOperationSelector(dataset.operations,dataset.state)(f),answer.result.totals.loan_payments??''):undefined;
   return {answer,...(parts?{parts}:{}),coverage:complete?'exact':'partial'};
  }),
  ...(input.allowBudget?{budgets:(q:BudgetTaskRequest)=>within(async db=>{
   const {view,...request}=q,g=input.obligationScope??{};
   if(request.date&&(g.from&&request.date<g.from||g.through&&request.date>g.through))throw new TypeError('AGENT_BUDGET_OUTSIDE_ACTIVE_PERIOD');
   const result=await readAnalyzerBudgets(db,basis.ownerId,request,calendar.now,view);
   if(result.value.generation!==basis.generation||result.value.revision!==basis.dataRevision)throw new TypeError('AGENT_BASIS_CHANGED');
   if(result.value.items.some(b=>g.from&&b.period.from<g.from||g.through&&b.period.through>g.through))throw new TypeError('AGENT_BUDGET_OUTSIDE_ACTIVE_PERIOD');
   await keepLineage({transactionIds:result.dependencyIds,fileIds:[],budgetIds:result.value.items.map(x=>x.id)},db);return result.value;
  })}:{})
 },input.allowBudget??(()=>false),input.budgetScope);
 if(input.allowObligations||input.obligationPlanOnly){const readBook=(all:boolean)=>within(async db=>{
  const w=await prepareFinance(db,basis.ownerId);if(w.generation!==basis.generation||w.revision!==basis.dataRevision)throw new TypeError('AGENT_BASIS_CHANGED');
  const out=all?await mandatoryObligationBook(db,basis.ownerId,w.generation):await obligationBook(db,basis.ownerId,w.generation,true);await keepLineage({transactionIds:[],fileIds:[],obligationIds:out.entries.filter(e=>e.enabled&&e.entry.kind==='mandatory').slice(0,all?120:12).map(e=>e.id)},db);return out;
 });adapters.push(obligationWindowAdapter(basis,()=>readBook(true),calendarDay(calendar.now,calendar.timezone),input.obligationScope,input.allowObligations?undefined:input.obligationPlanOnly?.question));if(input.allowObligations)adapters.push(obligationAdapter(basis,()=>readBook(false)));}
 return adapters;
}
