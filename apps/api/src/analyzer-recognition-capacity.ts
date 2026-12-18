import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';

/** A caught inner exhaustion is not a negative result. Do not admit a
 * final-slot turn on the apparent absence of a question after any denial. */
export function recognitionFinalSlotBudget(underlying:RecognitionWorkBudget){
  let exhausted=false;
  const budget={tick(amount?:number){
    if(exhausted)throw new RecognitionWorkLimit();
    try{underlying.tick(amount);}
    catch(error){if(error instanceof RecognitionWorkLimit)exhausted=true;throw error;}
  }};
  // Check monotonic wall time as well, even if the last helper did no work.
  return {budget,check:()=>budget.tick(0)};
}
