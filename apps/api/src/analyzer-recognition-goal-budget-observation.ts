/** Pure projection, not authority to read, issue a financial Ref, or write a
 * budget. The caller must independently verify manifests, all native root
 * receipts and the live session on the same transaction. No IDs are exposed. */
import {isDeepStrictEqual as same} from 'node:util';
import type {OperationRow} from '../../../packages/finance-core/src/operations.ts';
import {metricMatches,metricAmount} from '../../../packages/finance-core/src/metrics.ts';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {CausalRootSelection} from './analyzer-recognition-causal-source-union.ts';
import {expenseEntityWindowFromPeriod,expenseEntityCalendarMonth} from './analyzer-recognition-exact-civil-window.ts';
import {freezeRecognitionValue} from './analyzer-recognition-wire.ts';
export const recognitionGoalBudgetCandidateProfile='cashneuro-recognition-goal-budget-candidate/1' as const;
export const recognitionGoalBudgetCandidateMetrics=['income','expenses','loan_principal','unresolved'] as const;
export const recognitionGoalBudgetCandidateRootId=(i:number,metric:typeof recognitionGoalBudgetCandidateMetrics[number])=>'goal-budget-'+(i+1)+'-'+metric;
type Period=Readonly<{start:string;end:string}>;
type Month=Readonly<{from:string;through:string;operationCount:number;incomeMinor:string;expensesMinor:string;principalMinor:string;additionalPrincipalMinor:string;
 outflowMinor:string;remainingMinor:string;unresolvedMinor:string;otherTransfersMinor:string;cashOutMinor:string}>;
const integer=/^-?(?:0|[1-9]\d{0,31})$/u;
export function observeRecognitionGoalBudget(selections:readonly CausalRootSelection[],operations:readonly OperationRow[],periods:readonly Period[],budget:RecognitionWorkBudget){
 if(periods.length!==3||selections.length!==12||operations.length>10_000)return null;
 try{
  budget.tick(operations.length+12);
  const rows=new Map(operations.map(r=>[r.id,r]));
  if(rows.size!==operations.length)return null;
  const months:Month[]=[],seenOperations=new Set<string>();
  for(let i=0;i<3;i++){
   const period=periods[i]!,range=expenseEntityWindowFromPeriod(period);
   if(!range||!expenseEntityCalendarMonth(period)||i&&period.start!==periods[i-1]!.end)return null;
   const group=selections.slice(i*4,i*4+4),base=group[0]!;
   if(group.some((s,j)=>s.recipe.stepId!==recognitionGoalBudgetCandidateRootId(i,recognitionGoalBudgetCandidateMetrics[j]!)||
    s.recipe.metric!==recognitionGoalBudgetCandidateMetrics[j]||!s.recipe.visible||!same(s.recipe.range,range)||
    !same(s.scopedIds,base.scopedIds)||!same(s.causalIds,base.causalIds)||!same(s.retirementIds,base.retirementIds)||
    s.terminals.length!==base.terminals.length||!integer.test(s.sum)))return null;
   const includedSums=[0n,0n,0n,0n],contributors=group.map(()=>new Set<string>());
   let principal=0n,transfer=0n,cash=0n;
   const terminalIndex=new Map<string,Map<string,number>>();
   for(const [j,t] of base.terminals.entries()){
    budget.tick();const parts=terminalIndex.get(t.operationId)??new Map<string,number>();
    if(parts.has(t.partId))return null;parts.set(t.partId,j);terminalIndex.set(t.operationId,parts);
   }
   for(const id of base.scopedIds){
    budget.tick();const row=rows.get(id),index=terminalIndex.get(id);
    if(seenOperations.has(id)||!row||!index||index.size!==row.parts.length||!row.parts.length)return null;
    seenOperations.add(id);terminalIndex.delete(id);
    for(const p of row.parts){
     budget.tick(5+p.basis.length);const j=index.get(p.id);if(j===undefined)return null;index.delete(p.id);
     const projected={operationId:id,partId:p.id,componentId:p.componentId,allocationId:p.allocationId,role:p.role,categoryId:p.categoryId,
      subcategoryId:p.subcategoryId,included:p.included,amountMinor:p.amountMinor,basis:p.basis};
     if(!integer.test(p.amountMinor))return null;
     for(const [k,s] of group.entries()){
      const t=s.terminals[j],metric=s.recipe.metric,matched=p.included&&metricMatches(metric,p,row),
       amount=matched?metricAmount(metric,p,row):null;
      if(!t||!same(t,{...projected,contributionMinor:amount===null?null:String(amount)}))return null;
      if(amount!==null){includedSums[k]=includedSums[k]!+amount;contributors[k]!.add(id);
       // Principal already in expenses must not consume household money twice.
       if(metric==='loan_principal'&&(p.role==='neutral'||p.role==='unresolved'))principal+=amount;
      }
     }
     if(p.included){transfer+=metricAmount('other_transfers_out',p,row);cash+=metricAmount('cash_out',p,row);}
    }
    if(index.size)return null;
   }
   if(terminalIndex.size||group.some((s,k)=>s.sum!==String(includedSums[k])||!same([...contributors[k]!].sort(),s.contributorIds)))return null;
   const [income,expenses,allPrincipal,unresolved]=includedSums as [bigint,bigint,bigint,bigint],outflow=expenses+principal;
   if(principal<0n||principal>allPrincipal||unresolved<0n||transfer<0n||cash<0n)return null;
   months.push({...range,operationCount:base.scopedIds.length,incomeMinor:String(income),expensesMinor:String(expenses),principalMinor:String(allPrincipal),
    additionalPrincipalMinor:String(principal),outflowMinor:String(outflow),remainingMinor:String(income-outflow),unresolvedMinor:String(unresolved),otherTransfersMinor:String(transfer),cashOutMinor:String(cash)});
  }
  const maxOutflow=months.reduce((a,m)=>BigInt(m.outflowMinor)>a?BigInt(m.outflowMinor):a,BigInt(months[0]!.outflowMinor));
  const blockers:string[]=[];
  if(months.some(m=>m.unresolvedMinor!=='0'))blockers.push('unresolved_operations');
  if(months.some(m=>m.otherTransfersMinor!=='0'))blockers.push('external_outgoing_transfers');
  if(months.some(m=>m.cashOutMinor!=='0'))blockers.push('unattributed_cash_withdrawals');
  if(months.some(m=>BigInt(m.incomeMinor)<0n||BigInt(m.outflowMinor)<0n||BigInt(m.remainingMinor)<=0n)||maxOutflow<=0n)blockers.push('no_positive_budget_margin');
  return freezeRecognitionValue({version:'cashneuro-recognition-goal-budget-observation/1' as const,months,maximumOutflowMinor:String(maxOutflow),blockers});
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof RangeError||e instanceof TypeError)return null;throw e;}
}
