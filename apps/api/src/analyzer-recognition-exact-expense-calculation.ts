import { recognitionExecutionKey, recognitionLeafSignature } from './analyzer-recognition-catalogue.ts';
import type { NextRecognitionStaged } from './analyzer-next-store.ts';

export const recognitionExpenseLoanEdgeVersion='same-turn-exact-expense-loan-principal/1';
export const recognitionExpenseLoanWindowVersion='cashneuro-recognition-expense-loan-window/1';
export const recognitionExpensePercentageWindowVersion='cashneuro-recognition-expense-percentage-window/1';
export type RecognitionExpenseCalculationWindowVersion=typeof recognitionExpenseLoanWindowVersion|typeof recognitionExpensePercentageWindowVersion;
export type RecognitionExpenseCalculationMode='loan'|'percentage';
export const isRecognitionExpenseCalculationVersion=(v:unknown):v is RecognitionExpenseCalculationWindowVersion=>
  v===recognitionExpenseLoanWindowVersion||v===recognitionExpensePercentageWindowVersion;
const descriptor=(mode:RecognitionExpenseCalculationMode,slot:string,terms:readonly string[],edgeVersion:string,
  windowVersion:RecognitionExpenseCalculationWindowVersion)=>{
  const signature=recognitionLeafSignature(mode);
  return Object.freeze({mode,slot,terms:Object.freeze(terms),edgeVersion,windowVersion,signature,key:recognitionExecutionKey(signature)});
};
const destinations=Object.freeze({
  loan:descriptor('loan','loan.principal',['loan.annualRate','loan.months','loan.payment'],
    recognitionExpenseLoanEdgeVersion,recognitionExpenseLoanWindowVersion),
  percentage:descriptor('percentage','scenario.base',['scenario.percent'],
    'same-turn-exact-expense-percentage-base/1',recognitionExpensePercentageWindowVersion),
});
export const recognitionExpenseCalculation=(mode:RecognitionExpenseCalculationMode)=>destinations[mode];

/** Generic publication alone cannot authorize an exact native percentage
 * whose source was a hidden ledger node. Ordinary visible native DAGs keep
 * their existing, separate rules. Require the private exact-window lane. */
export function hasRecognitionHiddenExpensePercentage(staged:Pick<NextRecognitionStaged,'outcomes'|'execution'>){
  return !!staged.execution?.outputs.some(row=>row.outputs.some(({fact})=>fact.quality!=='unavailable'&&fact.provenance.owner==='percentage'))&&
    staged.outcomes.some(branch=>branch.nodes?.some(node=>node.visible===false&&node.subject==='report'&&
      node.requestedOutputs?.includes('report.total')));
}
