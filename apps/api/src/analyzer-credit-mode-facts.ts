import {factDisplay} from '../../../packages/analyzer/src/fact-display.ts';
import {reconcile} from '../../../packages/finance-core/src/graph.ts';
import {metricAmount} from '../../../packages/finance-core/src/metrics.ts';
import type {Metric} from '../../../packages/finance-core/src/metrics.ts';
import type {Graph} from '../../../packages/finance-core/src/model.ts';
import {createOperationSelector,operationPartMatches,temporalInformationKnown} from '../../../packages/finance-core/src/operations.ts';
import type {OperationRow,OperationsCatalog,OperationsFilter} from '../../../packages/finance-core/src/operations.ts';

type ProjectionPair=Readonly<{cashflow:OperationRow[];economic:OperationRow[]}>;
/** Scenario-specific overrides exist only in the two local copies passed to
 * the ordinary reconciliation engine. Preserve user overrides of role/kind,
 * component allocations, account semantics, and all persisted settings. */
export function projectCreditModes(graph:Graph,rows:readonly OperationRow[]):ProjectionPair{
 const components=new Map(graph.components.map(part=>[part.id,part.type]));
 const mode=(loanMode:'cashflow'|'economic')=>{
  const result=reconcile({...graph,loanMode,accounts:graph.accounts.map(account=>({...account,loanMode}))});
  const byId=new Map(result.operations.map(op=>[op.id,op]));
  if(byId.size!==rows.length)throw new TypeError('LEDGER_CREDIT_PROJECTION_SCOPE_MISMATCH');
  const active=new Set(result.links.filter(link=>link.active).map(link=>link.id));
  const links=graph.links.filter(link=>active.has(link.id)), kinds=new Map(links.map(link=>[link.id,link.kind]));
  const linked=new Set(links.flatMap(link=>[link.sourceId,link.targetId]));
  return rows.map(row=>{
   const op=byId.get(row.id);if(!op||op.accountId!==row.accountId)throw new TypeError('LEDGER_CREDIT_PROJECTION_SCOPE_MISMATCH');
   return {...row,...op,componentTypes:Object.fromEntries(op.parts.flatMap(p=>p.componentId?[[p.componentId,components.get(p.componentId)!]]:[])),
    allocationKinds:Object.fromEntries(op.parts.flatMap(p=>p.basis).filter(id=>kinds.has(id)).map(id=>[id,kinds.get(id)!])),
    linked:linked.has(row.id)};
  });
 };
 return {cashflow:mode('cashflow'),economic:mode('economic')};
}

/** Common finance-core selector and monetary parts for legacy and recognition.
 * Dependencies include both scenarios; zero-valued unmapped parts remain
 * distinguishable from unknown classification in the economic projection. */
export function compareCreditModeFacts(modes:ProjectionPair,catalog:OperationsCatalog,scope:OperationsFilter){
 const dependencies=new Set<string>(),paymentsSeen=new Set<string>();
 const calculate=(projection:'cashflow'|'economic',metric:Metric)=>{
  const filter={...scope,kind:'loan_payment' as const,metric};
  const rows=createOperationSelector(modes[projection],catalog)(filter).filter(row=>temporalInformationKnown(row,filter));
  let sum=0n;
  for(const row of rows){
   dependencies.add(row.id);
   let relevant=false;
   for(const part of row.parts)if(operationPartMatches(part,row,filter)&&(part.included||filter.includeExcluded)){
    const amount=metricAmount(metric,part,row);
    sum+=amount;relevant||=amount!==0n;
   }
   if(metric==='loan_payments'&&relevant)paymentsSeen.add(row.id);
  }
  return sum;
 };
 const cashflow=calculate('cashflow','expenses'),economic=calculate('economic','expenses');
 const principal=calculate('cashflow','loan_principal'),unresolved=calculate('economic','unresolved'),payments=calculate('cashflow','loan_payments');
 return {cashflow,economic,principal,unresolved,payments,difference:cashflow-economic,paymentCount:paymentsSeen.size,dependencies:[...dependencies].sort()};
}

type CreditModeDisplayAmounts=Readonly<Record<'payments'|'cashflow'|'economic'|'difference'|'principal'|'unresolved',bigint|string>>;
/** Stable presentation of already-verified scenario facts. Callers add their
 * own scope and evidence notes; this formatter does not certify coverage. */
export function renderCreditModeAmounts(facts:CreditModeDisplayAmounts):string{
 const rub=(amount:bigint|string)=>factDisplay(amount.toString(),'money');
 return 'Кредитные платежи в выбранной области: '+rub(facts.payments)+'. Расходы в денежном режиме: '+rub(facts.cashflow)+
  '. Расходы в экономическом режиме: '+rub(facts.economic)+'. Разница расходов: '+rub(facts.difference)+
  '. Размеченное тело кредита: '+rub(facts.principal)+'. Неопределённые части в экономическом режиме: '+rub(facts.unresolved)+'.';
}
