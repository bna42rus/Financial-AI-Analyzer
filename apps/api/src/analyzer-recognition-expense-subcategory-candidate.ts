import {readCapability} from '../../../packages/analyzer/src/registry.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionExpenseSubcategoryScope,isIssuedRecognitionExpenseSubcategoryScope} from './analyzer-recognition-expense-subcategory-scope.ts';
import type {ExpenseSubcategoryScope} from './analyzer-recognition-expense-subcategory-scope.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {readRecognitionExpenseSubcategoryPeriod} from './analyzer-recognition-ledger-binding.ts';
import {freezeRecognitionValue} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {expenseSubcategoryBreakdownCap} from './analyzer-recognition-subcategory-breakdown-display.ts';

type Candidate=Readonly<{scope:ExpenseSubcategoryScope;period:Readonly<{start:string;end:string}>}>;
const candidates=new WeakMap<Candidate,RecognitionExtractionSource>();
export function bindRecognitionExpenseSubcategoryCandidate(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  const scope=bindRecognitionExpenseSubcategoryScope(source,basis,budget);
  if(!scope)return null;
  const period=readRecognitionExpenseSubcategoryPeriod(source,basis,scope,budget);
  if(!period||!isIssuedRecognitionExpenseSubcategoryScope(scope,source,basis))return null;
  const candidate=freezeRecognitionValue({scope,period});
  candidates.set(candidate,source);
  return candidate;
}

export const expenseCategoryQuery=(period:Candidate['period'],categoryId:string,subcategoryId?:string,breakdown=false)=>readCapability.parse({
 name:'query_finances',grouping:breakdown?'subcategory':'none',comparison:'none',metric:'expenses',filter:{from:period.start,
  through:new Date(Date.parse(period.end)-86_400_000).toISOString().slice(0,10),categoryIds:[categoryId],
  ...(subcategoryId?{subcategoryIds:[subcategoryId]}:{})},
 ...(breakdown?{options:{topN:expenseSubcategoryBreakdownCap}}:{}),
});
/** Pure candidate compiler for testing the terminal selector. Not wired to
 * dispatch/C10; possessing the object is insufficient to execute a query. */
export function projectRecognitionExpenseSubcategoryCandidate(candidate:Candidate,source:RecognitionExtractionSource,basis:JsonObject){
  if(candidates.get(candidate)!==source||!isIssuedRecognitionExpenseSubcategoryScope(candidate.scope,source,basis))return null;
  return freezeRecognitionValue(expenseCategoryQuery(candidate.period,candidate.scope.categoryId,candidate.scope.subcategoryId));
}
