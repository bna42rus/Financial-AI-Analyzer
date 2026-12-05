import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeGoal} from '../src/next/goal-context.ts';
import {updateRelated,relatedPlan,relatedText} from '../src/next/goal-related.ts';
import {goalMarketSelection,goalMarketRequest,applyGoalMarket} from '../src/next/goal-market.ts';
import type {FinancialSourcesResult} from '../src/financial-sources.ts';
import {calculateFinancial} from '../src/calculators.ts';
const draft=()=>mergeGoal({purpose:null,edits:[]},'Хочу купить квартиру, нужно накопить на первоначальный взнос 3,5 млн, зарплата 200к, накоплено 50000 рублей, на жизнь 100000 рублей, цена квартиры 10 млн, сколько откладывать?');
const date='2026-12-06';
function source(product:'deposit'|'mortgage_market'):FinancialSourcesResult{
 return {version:'cashneuro-financial-sources/1',request:{kind:'market_reference',product},sources:[{id:'s1',title:'Банк России',url:'https://www.cbr.ru/statistics/bank_sector/int_rat/1026/',publishedDate:'2026-12-01',retrievedAt:'2026-12-06T00:00:00Z',facts:[{label:'Период наблюдения',value:'2026-10',unit:'text'},{label:product==='deposit'?'Средневзвешенная ставка: до 1 года':'Средневзвешенная ставка по рыночным ИЖК',value:'12.8% годовых',unit:'percent'},...(product==='deposit'?[{label:'Средневзвешенная ставка: свыше 1 года',value:'11.8% годовых',unit:'percent' as const}]:[])]}]};
}
test('delegated deposit needs an explicit placement band, then applies only the selected CBR rate and preserves goal',()=>{
 const d=draft(),base=structuredClone(d.values);
 updateRelated('Сравни способы накопления',d,'savings');
 assert.equal(goalMarketSelection('Возьми среднюю ставку',d),null);
 assert.equal(goalMarketSelection('Возьми среднюю ставку свыше года',d),'long');
 const request=goalMarketRequest('Возьми среднюю ставку свыше года',d)!;
 const applied=applyGoalMarket(d,request,source('deposit'),'long',date)!;
 assert.equal(applied.related!.ratePercent,'11.8');assert.equal(d.related!.ratePercent,undefined);
 assert.deepEqual(applied.values,base);assert.equal(applied.related!.rateSource!.period,'2026-10');
 const plan=relatedPlan(applied);if(!('kind' in plan)||plan.kind!=='calculation_comparison')assert.fail('expected comparison');
 assert.match(relatedText({kind:'savings',draft:applied},plan.inputs.map(calculateFinancial)),/публикация 2026-12-01/);
 updateRelated('Ставка вклада 9%',applied,'savings');assert.equal(applied.related!.rateSource,undefined);
});
test('mortgage delegation is automatic only for a matching quantitative market reference',()=>{
 const d=draft();updateRelated('Рассчитай рыночную ипотеку',d,'mortgage');
 updateRelated('Срок ипотеки 20 лет',d,'mortgage');
 const request=goalMarketRequest('Возьми среднюю ставку',d)!;
 assert.equal(goalMarketSelection('Возьми среднюю ставку',d),'mortgage');assert.equal(goalMarketSelection('Найди среднюю ставку',d),null);
 const applied=applyGoalMarket(d,request,source('mortgage_market'),'mortgage',date)!;
 const plan=relatedPlan(applied);if(!('kind' in plan)||plan.kind!=='loan')assert.fail('loan');
 assert.equal(plan.input.annualRatePercent,'12.8');
 assert.equal(plan.input.principalRubles,'6500000.00');
 updateRelated('Семейная ипотека',applied,'mortgage');assert.equal(applied.related!.rateSource,undefined);
 assert.equal(applyGoalMarket(applied,request,source('mortgage_market'),'mortgage',date),null);
 const wrong=source('mortgage_market');wrong.sources[0]!.facts[1]!.label='ПСК';
 assert.equal(applyGoalMarket(d,request,wrong,'mortgage',date),null);
 assert.equal(applyGoalMarket(d,request,source('mortgage_market'),'mortgage','2027-03-01'),null);
 assert.equal(applyGoalMarket(d,request,source('deposit'),'mortgage',date),null);
});
