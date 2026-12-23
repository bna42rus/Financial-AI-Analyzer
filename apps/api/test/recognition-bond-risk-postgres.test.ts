import assert from 'node:assert/strict';
import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';
import {bondStress} from './recognition-bond-risk-examples.ts';

const changed=bondStress.replace('1000 рублей','33,33 рубля').replace('95%','99,99%').replace('10%','0%').replace('40%','100%');
const terms=(body:Record<string,unknown>)=>{
 const value=(body.answer as {calculation:{assumptions:string[];metrics:{metricId?:string;value:string}[]}}).calculation;
 const by=Object.fromEntries(value.metrics.filter(m=>m.metricId).map(m=>[m.metricId,m.value]));
 // Value 3 × 950, price drop 10% of clean value, recovery 40% of face
 // value. Defaults and price drops are independent: do not aggregate losses.
 assert.deepEqual(by,{principal:'285000',ending:'256500',shortfall:'28500',payout:'120000'});
 assert.match(value.assumptions.join(' '),/ликвидность не оценивается/u);
 assert.match(value.assumptions.join(' '),/рейтинг/iu);
};
registerStockFinancialScenarios('bond stress uses a stated clean price and recoverable fraction of face, not a quote',[
 [bondStress,'bond_risk','shortfall','28500',terms],
 [bondStress.replace('3 бумаги','3 облигации').replace('40%','0%'),'bond_risk','payout','0'],
 [changed,'bond_risk','ending','9999'],
 [bondStress.replace('10%','100%'),'bond_risk','ending','0'],
],[
 bondStress.replace('3 бумаги','3 лота'),bondStress.replace('3 бумаги','3 операции'),bondStress.replace('10%','10% годовых'),
 bondStress.replace('40%','101%'),bondStress.replace('40%','вероятность 40%'),bondStress.replace('3 бумаги','0 бумаг'),
 bondStress.replace('1000 рублей','1000 долларов'),bondStress.replace('падение цены и дефолт отдельно; ',''),
 bondStress.replace('цена указана без накопленного купона','определи цену по моему счету'),
 bondStress+'; используй текущий рейтинг банка',bondStress+'; посоветуй где купить эти бумаги',
],39767);
