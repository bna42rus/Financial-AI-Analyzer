import assert from 'node:assert/strict';
import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';
import {scheduledDeposit as d,annualTrajectory as p} from './recognition-related-financial-examples.ts';
function display(b:Record<string,unknown>){return b.answer as {text:string;calculation:{interestMinor:string;contributedMinor:string;input:{rateChanges:unknown[];trajectory:{months:number}};rows:unknown[];metrics:{metricId:string;value:string}[]}};}
// Primary amounts, not a reconstruction from the pre-formatted currency.
registerStockFinancialScenarios('investment and deposit variants keep signed period, changing rates and cash movements in their own registered scopes',[
 [d,'deposit','endingMinor','1538240',b=>{const {calculation:c}=display(b);assert.deepEqual(c.input.rateChanges,[{month:2,annualRatePercent:'24'},{month:3,annualRatePercent:'0'}]);assert.equal(c.interestMinor,'38240');assert.equal(c.contributedMinor,'1500000');}],
 [d.replace('ежемесячная капитализация','без капитализации'),'deposit','interestMinor','38000'],
 [d.replace('1000 рублей в месяц','0 рублей в месяц'),'deposit','interestMinor','36240'],
 [p,'investment_change','ending','1424120',b=>{const c=display(b).calculation;assert.equal(c.input.trajectory.months,2);assert.equal(c.rows.length,2);const m=new Map(c.metrics.map(x=>[x.metricId,x.value]));assert.equal(m.get('contributed'),'1400000');assert.equal(m.get('cost'),'1000');}],
 [p.replace('12% годовых','минус 12% годовых'),'investment_change','ending','1374120'],
 [p.replace('годовая комиссия: 0% годовых','годовая комиссия: 12% годовых'),'investment_change','ending','1398750'],
],[
 d.replace('месяц 2 →','месяц 1 →'),d.replace('месяц 3 →','месяц 2 →'),d.replace('месяц 3 →','месяц 4 →'),
 d.replace('24% годовых','24% в месяц'),d.replace('месяц 2 → 24% годовых | месяц 3 → 0% годовых','нет'),
 d.replace('1000 рублей в месяц','1000 рублей'),d.replace('пополнением в конце','пополнением в начале'),
 d.replace('; ставка вклада: 12% годовых',''),d+'; возьми ставку у моего банка',
 p.replace('12% годовых','12%'),p.replace('12% годовых','12% за весь срок'),p.replace('0% годовых','0% в месяц'),
 p.replace('1000 рублей в месяц','1000 рублей'),p.replace('2 месяца','2 дня'),p.replace('10 рублей','10 рублей в месяц'),
 p.replace('; годовая комиссия: 0% годовых',''),p.replace('комиссией до пополнения','комиссией после пополнения'),
 p+'; добавь купоны как прошлый раз',p+'; используй фактическую доходность моего портфеля',
],39768);
