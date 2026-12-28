import type {PoolClient} from 'pg';
import {LedgerScopeBook,nativeReadAdapters} from '../../../packages/analyzer/src/agent/read-tools.ts';
import type {AgentBasis} from '../../../packages/analyzer/src/agent/facts.ts';
import type {BudgetTaskRequest} from '../../../packages/analyzer/src/budget-read.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import {operationsDataset} from './operations.ts';
import {readAnalyzerBudgets} from './analyzer-budget-read.ts';
import {readStatementCoverageWithLineage} from './import-statement-coverage.ts';
import {obligationBook} from './obligations.ts';
import {prepareFinance} from './finance.ts';
import {obligationAdapter} from '../../../packages/analyzer/src/agent/other-tools.ts';
import {calendarDay} from '../../../packages/finance-core/src/budgets.ts';
type Within=<T>(fn:(db:PoolClient)=>Promise<T>)=>Promise<T>;
import type {AgentLineage as Lineage} from './analyzer-agent-lineage.ts';
/** Construct only inside a Next request with its guarded transaction runner.
 * Data never comes from model-supplied identities. The caller must retain
 * lineage (privately) for final publication and source erasure. */
export function assembleOwnedAgentReads(input:{basis:AgentBasis;book:LedgerScopeBook;calendar:{now:Date;timezone:string};within:Within;
 keepLineage:(l:Lineage,db:PoolClient)=>void|Promise<void>;allowObligations?:true;allowBudget?:(r:BudgetTaskRequest)=>boolean}){
 const {basis,book,calendar,within,keepLineage}=input;
 const adapters=nativeReadAdapters(basis,book,{
  ledger:query=>within(async db=>{
   const dataset=await operationsDataset(db,basis.ownerId);
   if(dataset.state.generation!==basis.generation||dataset.state.revision!==basis.dataRevision)throw new TypeError('AGENT_BASIS_CHANGED');
   const {answer,dependencyIds}=await calculateAnalyzerQuery(db,basis.ownerId,query,calendar.now,{mode:'deterministic',timezone:calendar.timezone,periodFromQuestion:true,followUp:false},dataset);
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
   await keepLineage({transactionIds:dependencyIds,fileIds:files},db);
   return {answer,coverage:complete?'exact':'partial'};
  }),
  ...(input.allowBudget?{budgets:(q:BudgetTaskRequest)=>within(async db=>{
   const {view,...request}=q,result=await readAnalyzerBudgets(db,basis.ownerId,request,calendar.now,view);
   if(result.value.generation!==basis.generation||result.value.revision!==basis.dataRevision)throw new TypeError('AGENT_BASIS_CHANGED');
   await keepLineage({transactionIds:result.dependencyIds,fileIds:[],budgetIds:result.value.items.map(x=>x.id)},db);return result.value;
  })}:{})
 },input.allowBudget??(()=>false));
 if(input.allowObligations)adapters.push(obligationAdapter(basis,()=>within(async db=>{
  const w=await prepareFinance(db,basis.ownerId);if(w.generation!==basis.generation||w.revision!==basis.dataRevision)throw new TypeError('AGENT_BASIS_CHANGED');
  const out=await obligationBook(db,basis.ownerId,w.generation,true);await keepLineage({transactionIds:[],fileIds:[],obligationIds:out.entries.filter(e=>e.enabled&&e.entry.kind==='mandatory').slice(0,12).map(e=>e.id)},db);return out;
 })));
 return adapters;
}
