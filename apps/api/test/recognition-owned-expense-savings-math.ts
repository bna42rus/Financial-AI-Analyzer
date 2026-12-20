/** Pure arithmetic for the nonactive typed savings proposal. Not a source,
 * financial fact, existing native input, Plan codec or publication DTO. */
import {calculatorMoneyInputMaximumMinor,calculatorRateBasisPoints} from '../../../packages/analyzer/src/calculators.ts';
import {roundNonnegativeRatio} from '../../../packages/analyzer/src/calculator-math-core.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {freezeRecognitionValue} from '../src/analyzer-recognition-wire.ts';

export type ProposedExpenseComponents=Readonly<{eligibleMinor:string;protectedMinor:string;unassignedMinor:string;totalMinor:string}>;
type Rate=Readonly<{index:number;rate:string}>;
const minor=/^(?:0|[1-9][0-9]{0,62})$(?![\s\S])/u;
const rate=/^(?:0|[1-9]\d{0,2})(?:\.(?:[1-9]|[0-9][1-9]))?$(?![\s\S])/u;
export const draftOwnedExpenseSavingsCompositionVersion='cashneuro-proposal-owned-expense-savings-composition/1' as const;
export const draftOwnedExpenseSavingsTarget=Object.freeze({version:draftOwnedExpenseSavingsCompositionVersion,
 destination:'owned-expense.eligible-history',role:'hypothetical_eligible_net_expenses',metric:'expenses',
 unit:'RUB',encoding:'minor_integer_string',source:'current_owned_exact_category_partition',transport:'private_preflight'} as const);

/** Each independently specified percentage applies to the eligible expense
 * subset, and all excluded amounts are left intact. No edits or forecasts. */
export function calculateDraftOwnedExpenseAlternatives(components:ProposedExpenseComponents,rates:readonly Rate[],budget:RecognitionWorkBudget){
 if(Object.keys(components).length!==4||!Object.hasOwn(components,'eligibleMinor')||!Object.hasOwn(components,'protectedMinor')||
  !Object.hasOwn(components,'unassignedMinor')||!Object.hasOwn(components,'totalMinor')||
  ![components.eligibleMinor,components.protectedMinor,components.unassignedMinor,components.totalMinor].every(x=>typeof x==='string'&&minor.test(x))||rates.length!==3)return null;
 const eligible=BigInt(components.eligibleMinor),protectedAmount=BigInt(components.protectedMinor),unassigned=BigInt(components.unassignedMinor),total=BigInt(components.totalMinor);
 if(eligible<=0n||eligible>calculatorMoneyInputMaximumMinor||eligible+protectedAmount+unassigned!==total)return null;
 const distinct=new Set<bigint>(),alternatives:{index:number;rateBasisPoints:string;savingMinor:string;remainingEligibleMinor:string;remainingTotalMinor:string}[]=[];
 for(const [index,entry] of rates.entries()){
  budget.tick();
  if(entry?.index!==index||typeof entry.rate!=='string'||!rate.test(entry.rate))return null;
  const bps=calculatorRateBasisPoints(entry.rate);
  if(bps>10_000n||distinct.has(bps))return null;
  distinct.add(bps);
  const saving=roundNonnegativeRatio(eligible*bps,10_000n),remaining=eligible-saving;
  alternatives.push({index,rateBasisPoints:bps.toString(),savingMinor:saving.toString(),remainingEligibleMinor:remaining.toString(),
   remainingTotalMinor:(remaining+protectedAmount+unassigned).toString()});
 }
 return freezeRecognitionValue({kind:'independent_hypothetical_expense_reductions' as const,unit:'RUB' as const,
  scope:'only_explicit_eligible_net_expense' as const,opening:{...components},alternatives});
}
