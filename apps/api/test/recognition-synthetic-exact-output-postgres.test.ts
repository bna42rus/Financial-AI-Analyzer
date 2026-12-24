import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';
const percent=(first:string,output:string)=>first+'; Процент от суммы: сумма из раздела 1 ('+output+'), процент 10%';
const delivery='Подсчитай замена доставки: стоимость доставки: 310 рублей; стоимость замены: 200 рублей; доставок в неделю: 2; недель: 9';
const tax='Подсчитай налог по заданным ставкам: доход 1000 рублей, необлагаемая сумма 100 рублей, ступени до 500 рублей 10% / остальное 20%, округление до копеек';
const cash='Подсчитай план денежных событий: стартовый остаток: 1000 рублей; начало плана: 2028-02-28; конец плана: 2028-03-02; введенные платежи: 2028-02-29 расход 750 рублей / 2028-03-01 доход 100 рублей';
const alt='Подсчитай варианты экономии: сумма 100 рублей; первый процент 1%; второй процент 20%; третий процент 30%';
const taxRef=percent(tax,'Налог');
registerStockFinancialScenarios('separate synthetic exact money grant, only named compatible outputs of the immediately previous hypothetical',[
 [percent(delivery,'Экономия за заданный срок'),'graph:percentage','share','19800'],
 [taxRef,'graph:percentage','share','1300'],[percent(cash,'Остаток на конец срока'),'graph:percentage','share','3500'],
 [percent(alt,'Экономия, вариант 1'),'graph:percentage','share','10'],
],[
 percent(alt.replace('100 рублей','0,01 рубля'),'Экономия, вариант 1'),
 percent(tax.replace('1000 рублей','1000,01 рубля'),'Налог'),taxRef.replace('из раздела 1','из раздела 2'),
 taxRef.replace('сумма из раздела','ставка из раздела'),percent(tax,'Остаток на конец срока'),taxRef.replace('(Налог)','(130 рублей)'),
 percent('Подсчитай распределение дохода: чистый доход: 100000 рублей в месяц; обязательные расходы: 60000 рублей в месяц; взнос в резерв: 30000 рублей; взнос на цель: 20000 рублей; порядок за месяц: обязательные расходы, резерв, цель','Нераспределённая сумма'),
],39769,true);

import assert from 'node:assert/strict';
import test from 'node:test';
import {calculateFinancialWithNativeExactCandidates} from '../../../packages/analyzer/src/calculators.ts';
import {financialMetric} from '../../../packages/analyzer/src/financial-metrics.ts';
import {syntheticExactRefProducts,pinnedExactRefDigest,syntheticExactRefDigest} from '../src/analyzer-recognition-exact-output-registry.ts';
test('every admitted named output originates as a native integer, monthly cash and rounded minors cannot be retyped',()=>{
 const raw=[
 {kind:'delivery_savings',deliveryRubles:'310',replacementRubles:'200',weeklyCount:2,weeks:9},
 {kind:'transit_savings',taxiRubles:'3900',transitRubles:'2000',residualTaxiRubles:'0',months:3},
 {kind:'savings_alternatives',baseRubles:'100',percentA:'1',percentB:'20',percentC:'30'},
 {kind:'cash_schedule',initialRubles:'1000',asOf:'2028-02-28',through:'2028-03-02',events:[{date:'2028-02-29',kind:'expense',amountRubles:'750'}]},
 {kind:'tax_by_rules',incomeRubles:'1000',exemptionRubles:'100',rounding:'kopeck',bands:[{upToRubles:'500',ratePercent:'10'},{upToRubles:null,ratePercent:'20'}]},
 {kind:'fee_tariff',baseRubles:'1000',percent:'1',fixedFeeRubles:'2',actualFeeRubles:'15'}];
 assert.equal(syntheticExactRefDigest,pinnedExactRefDigest);
 const seen=[];for(const x of raw){const {result,candidates}=calculateFinancialWithNativeExactCandidates(x);
  for(const d of syntheticExactRefProducts.filter(d=>d.owner===x.kind)){const key=d.output.slice(d.owner.length+1),n=candidates[d.output];
   assert.match(n??'none',/^\d+$/u);assert.equal(financialMetric(result,key,'money'),n);seen.push(d.output);}}
 assert.equal(seen.length,14);assert.deepEqual(new Set(seen),new Set(syntheticExactRefProducts.map(d=>d.output)));
 const small=calculateFinancialWithNativeExactCandidates({...raw[2],baseRubles:'0.01'});assert.equal(small.candidates['savings_alternatives.saving_1'],undefined);
 assert.ok(!syntheticExactRefProducts.some(d=>d.owner==='income_allocation'));
});
