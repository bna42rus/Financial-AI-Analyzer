import {test} from 'node:test';
import assert from 'node:assert/strict';
import {budgetForecastQuality,budgetHistoricalWindows,budgetSeasonalWindows,evaluateBudgetRead} from '../src/budget-evaluation.ts';
import {statementCoverage} from '../../finance-core/src/statement-coverage.ts';
import type {DayRange} from '../../finance-core/src/statement-coverage.ts';
import type {Budget} from '../../finance-core/src/budgets.ts';
import {catalog,rows,account,food,id} from './fixtures/next-finances.ts';
const budget:Budget={id:id(70),name:'Synthetic budget',enabled:true,definition:{filter:{categoryIds:[food]},period:{kind:'month'},timezone:'Europe/Moscow',basis:'net'},limits:[{from:'2025-06-01',limitMinor:'12000'}],dependencyStatus:'ready',revision:'0'};
const data={state:{...catalog,generation:id(1),revision:'1'},operations:[...rows]};
const period={from:'2025-12-01',through:'2025-12-31'},asOf='2025-12-10';
const verified=(range:DayRange)=>statementCoverage(range,[{id:account,name:'Account'}],[{...range,accountId:account,fileId:range.from,reconciled:true}]);
test('budget forecast separates pace from verified historical stress; zero only when interval reconciles',()=>{
 const windows=budgetHistoricalWindows(budget,period.from);
 assert.deepEqual(windows,[{from:'2025-09-01',through:'2025-09-30'},{from:'2025-10-01',through:'2025-10-31'},{from:'2025-11-01',through:'2025-11-30'}]);
 const result=budgetForecastQuality(budget,data,period,asOf,'forecast',verified,'12000');
 assert.equal(result.quality.status,'reconciled');assert.deepEqual(result.quality.historical?.periods.map(p=>p.usedMinor),['10000','15000','0']);assert.equal(result.quality.historical?.stressMinor,'15000');assert.equal(result.quality.historical?.overMinor,'3000');assert.deepEqual(result.dependencies.sort(),[id(10),id(12)].sort());
 const missing=budgetForecastQuality(budget,data,period,asOf,'forecast',w=>w.from==='2025-11-01'||w.from<'2025-01-01'?undefined:verified(w),'12000');
 assert.equal(missing.quality.status,'reconciled');assert.equal(missing.quality.historical,undefined);assert.equal(missing.dependencies.length,0);
 const unknown=budgetForecastQuality(budget,data,period,asOf,'weekly',()=>undefined,'12000');
 assert.equal(unknown.quality.status,'unverified');assert.match(unknown.quality.notice,/не подтверждено/);
 const fixed={...budget,definition:{...budget.definition,period:{kind:'fixed' as const,...period}}};
 assert.deepEqual(budgetHistoricalWindows(fixed,period.from),[]);
 assert.equal(budgetForecastQuality(fixed,data,period,asOf,'forecast',verified,'12000').quality.historical,undefined);
});
test('historical comparison is independent of budget limits in earlier periods and respects category filter',()=>{
 const current={...rows[0]!,id:id(100),date:{precision:'day' as const,date:'2025-12-01'},amountMinor:'-20000',parts:[{...rows[0]!.parts[0]!,amountMinor:'-20000'}]};
 const b={...budget,limits:[{from:'2025-12-01',limitMinor:'12000'}]};
 const r=budgetForecastQuality(b,{...data,operations:[...data.operations,current]},period,asOf,'forecast',verified,'12000');
 assert.equal(r.quality.historical?.stressMinor,'20000');assert.equal(r.quality.historical?.overMinor,'8000');
 const original=evaluateBudgetRead({...data,operations:[...data.operations,current]},[b],{date:asOf},new Date('2025-12-11T12:00:00Z'),'forecast');
 assert.equal(original.value.items[0]!.projection?.projectedMinor,'62000');
});

test('seasonal windows align month, quarter and clamped custom anchors across leap years',()=>{
 assert.deepEqual(budgetSeasonalWindows(budget,'2025-02-01'),[
  {from:'2022-02-01',through:'2022-02-28'},{from:'2023-02-01',through:'2023-02-28'},{from:'2024-02-01',through:'2024-02-29'}]);
 const withPeriod=(p:Budget['definition']['period']):Budget=>({...budget,definition:{...budget.definition,period:p}});
 assert.deepEqual(budgetSeasonalWindows(withPeriod({kind:'quarter'}),'2025-04-01').map(w=>w.from),['2022-04-01','2023-04-01','2024-04-01']);
 assert.deepEqual(budgetSeasonalWindows(withPeriod({kind:'custom_month',anchorDay:31,everyMonths:1,anchorMonth:'2022-01-01'}),'2025-02-28').at(-1),{from:'2024-02-29',through:'2024-03-30'});
 for(const p of [{kind:'week'},{kind:'year'},{kind:'custom_days',anchor:'2020-01-01',days:30},{kind:'custom_month',anchorDay:1,everyMonths:5,anchorMonth:'2020-01-01'},{kind:'fixed',...period}] as const)assert.deepEqual(budgetSeasonalWindows(withPeriod(p),'2025-12-01'),[]);
});
test('seasonal scenario independent of recent windows; median and stress never below current expenses',()=>{
 const make=(n:number,date:string,amount:string)=>({...rows[0]!,id:id(n),date:{precision:'day' as const,date},amountMinor:'-'+amount,parts:[{...rows[0]!.parts[0]!,amountMinor:'-'+amount}]});
 const records=[make(100,'2022-12-02','10000'),make(101,'2023-12-02','30000'),make(102,'2024-12-02','90000'),make(103,'2025-12-01','40000')];
 const seasonalOnly=(w:DayRange)=>w.from.startsWith('2025-')&&w.from!==period.from?undefined:verified(w);
 const r=budgetForecastQuality(budget,{...data,operations:records},period,asOf,'forecast',seasonalOnly,'12000');
 assert.equal(r.quality.historical,undefined);
 assert.deepEqual(r.quality.seasonal?.periods.map(p=>p.usedMinor),['10000','30000','90000']);
 assert.equal(r.quality.seasonal?.medianMinor,'30000');assert.equal(r.quality.seasonal?.typicalScenarioMinor,'40000');
 assert.equal(r.quality.seasonal?.stressMinor,'90000');assert.equal(r.quality.seasonal?.overMinor,'78000');
 assert.deepEqual(r.dependencies.sort(),records.map(r=>r.id).sort());
 const high=[...records,make(104,'2025-12-02','100000')];
 assert.equal(budgetForecastQuality(budget,{...data,operations:high},period,asOf,'forecast',seasonalOnly,'12000').quality.seasonal?.stressMinor,'140000');
});
test('seasonal scenario refuses absent, partial, mismatched and conflicting statement coverage',()=>{
 const target='2024-12-01';
 const different=(w:DayRange)=>w.from===target?statementCoverage(w,[{id:id(999),name:'Other'}],[{...w,accountId:id(999),fileId:'other',reconciled:true}]):verified(w);
 const partial=(w:DayRange)=>w.from===target?statementCoverage(w,[{id:account,name:'Account'}],[{...w,through:'2024-12-20',accountId:account,fileId:'partial',reconciled:true}]):verified(w);
 const conflict=(w:DayRange)=>w.from===target?statementCoverage(w,[{id:account,name:'Account'}],[{...w,accountId:account,fileId:'good',reconciled:true},{...w,accountId:account,fileId:'conflict',reconciled:false,balanceConflict:true}]):verified(w);
 for(const lookup of [(w:DayRange)=>w.from===target?undefined:verified(w),different,partial,conflict]){
  const r=budgetForecastQuality(budget,data,period,asOf,'forecast',lookup,'12000');assert.equal(r.quality.seasonal,undefined);assert.ok(r.quality.historical);
 }
 assert.equal(budgetForecastQuality(budget,data,period,asOf,'weekly',verified,'12000').quality.seasonal,undefined);
});
