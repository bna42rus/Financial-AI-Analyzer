import assert from 'node:assert/strict';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {compareCompleteRecognitionCategoryPartitions} from '../src/analyzer-recognition-category-comparison-evidence.ts';
import {expenseCategoryComparisonProjection,renderExpenseCategoryComparison} from '../src/analyzer-recognition-expense-category-comparison-display.ts';

const id=(n:number)=>'06ed37b4-0096-44af-9f65-23456789000'+n;
const record=(n:number,label:string,amountMinor:string)=>({key:id(n),label,amountMinor});
const base={metric:'expenses' as const,window:{from:'2024-01-01',through:'2024-01-31'},
 totalMinor:'110000',rows:[record(1,'Общая категория','50000'),record(2,'Только январь','60000')]};
const current={metric:'expenses' as const,window:{from:'2024-03-01',through:'2024-03-31'},
 totalMinor:'100000',rows:[record(1,'Общая категория','80000'),record(3,'Только март','20000')]};
const compare=(a:typeof base,b:typeof current)=>{
 const proof=compareCompleteRecognitionCategoryPartitions(a,b,recognitionWorkBudget(performance.now()+1000,()=>performance.now()));
 assert.ok(proof);const checked=expenseCategoryComparisonProjection(proof);assert.ok(checked);return checked;
};
test('certified expense display uses the ordered native difference and rate for each positive basis, never exposing keys',()=>{
 const projected=compare(base,current);
 assert.deepEqual(projected.total,{baseMinor:'110000',currentMinor:'100000',differenceMinor:'-10000',percentageChange:'-9.09'});
 assert.deepEqual(projected.rows.map(({label,differenceMinor,percentageChange})=>({label,differenceMinor,percentageChange})),[
  {label:'Общая категория',differenceMinor:'30000',percentageChange:'60.00'},
  {label:'Только март',differenceMinor:'20000',percentageChange:null},
  {label:'Только январь',differenceMinor:'-60000',percentageChange:'-100.00'},
 ]);
 assert.doesNotMatch(JSON.stringify(projected),/06ed37b4|operationId|filter/u);
 assert.match(renderExpenseCategoryComparison(projected),/Итого: 1[\s\u00a0]100,00 ₽ → 1[\s\u00a0]000,00 ₽; изменение −100,00 ₽; −9,09 %/u);
 const reversed=compare(current,base);
 assert.equal(reversed.total.differenceMinor,'10000');assert.equal(reversed.total.percentageChange,'10.00');
 assert.match(renderExpenseCategoryComparison(reversed),/изменение \+100,00 ₽; \+10,00 %/u);
});
test('certified zero or negative base does not yield a ratio or a guessed zero percent',()=>{
 for(const a of [{...base,totalMinor:'0',rows:[]},{...base,totalMinor:'-400',rows:[record(1,'Общая категория','-400')]}]){
  const projected=compare(a,current);
  assert.equal(projected.total.percentageChange,null);assert.ok(projected.rows.every(row=>row.percentageChange===null));
  assert.match(renderExpenseCategoryComparison(projected),/процент не определён: база не положительна/u);
  assert.doesNotMatch(renderExpenseCategoryComparison(projected),/NaN|∞|0,00 %/u);
 }
});
