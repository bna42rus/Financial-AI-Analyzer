import assert from 'node:assert/strict';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {compareCompleteRecognitionCategoryPartitions} from '../src/analyzer-recognition-category-comparison-evidence.ts';
import {expenseCategoryHistoryGrowthProjection,renderExpenseCategoryHistoryGrowth} from '../src/analyzer-recognition-expense-category-comparison-display.ts';

const row=(index:number,label:string,amountMinor:string)=>({key:`1a3caf29-ab12-c678-eabc-${String(index).padStart(12,'0')}`,label,amountMinor});
const first={metric:'expenses' as const,window:{from:'2025-01-01',through:'2025-01-31'},totalMinor:'55000',rows:[
 row(1,'Продукты','20000'),row(2,'Дорога','20000'),row(3,'Книги','15000')]};
const second={metric:'expenses' as const,window:{from:'2026-10-01',through:'2026-10-31'},totalMinor:'95000',rows:[
 row(1,'Продукты','31000'),row(2,'Дорога','9000'),row(3,'Книги','15000'),row(4,'Досуг','20000'),row(5,'Быт','20000')]};
const proof=()=>recognitionWorkBudget(performance.now()+5000,()=>performance.now());

test('history projection compares only positive minor-RUB changes, stable ties, no percent for certified absent base',()=>{
 const native=compareCompleteRecognitionCategoryPartitions(first,second,proof());
 assert.ok(native);
 const projected=expenseCategoryHistoryGrowthProjection(native);
 assert.ok(projected);
 assert.deepEqual(projected.rows.map(({label,differenceMinor,percentageChange})=>({label,differenceMinor,percentageChange})),[
  {label:'Быт',differenceMinor:'20000',percentageChange:null},
  {label:'Досуг',differenceMinor:'20000',percentageChange:null},
  {label:'Продукты',differenceMinor:'11000',percentageChange:'55.00'}]);
 const display=renderExpenseCategoryHistoryGrowth(projected);
 assert.match(display,/Продукты: 200,00 ₽ → 310,00 ₽; изменение \+110,00 ₽; \+55,00 %/u);
 assert.match(display,/Быт: 0,00 ₽ → 200,00 ₽; изменение \+200,00 ₽; процент не определён/u);
 assert.doesNotMatch(display,/Итого|Дорога|Книги|[0-9a-f]{8}-[0-9a-f]{4}-/u);
 const reverse=compareCompleteRecognitionCategoryPartitions(second,first,proof());
 assert.ok(reverse);
 assert.equal(expenseCategoryHistoryGrowthProjection(reverse),null);
});

test('history projection has no synthetic growth when all certified categories are flat or down',()=>{
 const none=compareCompleteRecognitionCategoryPartitions(first,{...second,totalMinor:'55000',rows:first.rows},proof());
 assert.ok(none);
 const projected=expenseCategoryHistoryGrowthProjection(none);
 assert.ok(projected);
 assert.deepEqual(projected.rows,[]);
 assert.match(renderExpenseCategoryHistoryGrowth(projected),/Категорий с ростом нет\.$/u);
});
