import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeGoal} from '../src/next/goal-context.ts';
import {updateRelated,relatedPlan,relatedText} from '../src/next/goal-related.ts';
import {goalMarketSelection,goalMarketRequest,applyGoalMarket,clearGoalMarketSelection} from '../src/next/goal-market.ts';
import type {FinancialSourcesResult} from '../src/financial-sources.ts';
import {calculateFinancial} from '../src/calculators.ts';
import {emptyState,prepareTask,executeTask} from '../src/next/tasks.ts';
import {intentVersion} from '../src/next/intent.ts';
import {id,scope,catalog} from './fixtures/next-finances.ts';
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
 assert.equal(goalMarketSelection('Возьми среднюю ставку',d),'mortgage');assert.equal(goalMarketSelection('Найди среднюю ставку',d),null);assert.equal(goalMarketSelection('Посмотри актуальную ставку',d),null);assert.equal(goalMarketSelection('Используй рыночную ставку',d),'mortgage');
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

test('saved market evidence is historical and cannot enter a fresh calculation past its validity period',()=>{
 const d=draft();updateRelated('Сравни способы накопления',d,'savings');
 const request=goalMarketRequest('Возьми среднюю ставку свыше года',d)!;
 const applied=applyGoalMarket(d,request,source('deposit'),'long',date)!;
 assert.ok('kind' in relatedPlan(structuredClone(applied),'2027-01-01'));
 const copy=structuredClone(applied),expired=relatedPlan(copy,'2027-03-01');
 assert.ok('missing' in expired);assert.match(expired.message,/повторной проверки/);
 assert.equal(copy.related!.ratePercent,undefined);assert.equal(copy.related!.rateSource,undefined);
 assert.equal(copy.related!.refreshRateSelection,'long');
 assert.equal(goalMarketSelection('Обнови ставку',copy),'long');
 assert.deepEqual(goalMarketRequest('Обнови ставку',copy),request);
 assert.equal(applyGoalMarket(copy,request,source('deposit'),'long','2027-03-01'),null);
 const refreshed=source('deposit');refreshed.sources[0]!.url='https://www.cbr.ru/statistics/bank_sector/int_rat/0127/';refreshed.sources[0]!.publishedDate='2027-02-25';refreshed.sources[0]!.retrievedAt='2027-03-01T00:00:00Z';refreshed.sources[0]!.facts[0]!.value='2027-01';
 const next=applyGoalMarket(copy,request,refreshed,'long','2027-03-01')!;
 assert.equal(next.related!.refreshRateSelection,undefined);assert.ok('kind' in relatedPlan(next,'2027-03-01'));
 updateRelated('Ставка вклада 9%',copy,'savings');assert.equal(copy.related!.refreshRateSelection,undefined);assert.ok('kind' in relatedPlan(copy,'2027-03-01'));
 assert.equal(applied.related!.ratePercent,'11.8');
 assert.equal(goalMarketSelection('Обнови ставку',applied),'long');
 const refresh=structuredClone(applied);clearGoalMarketSelection(refresh,'long');assert.equal(refresh.related!.ratePercent,undefined);
});
test('NIS is not reused as a current-year contribution after the year changes',()=>{
 const d=draft();updateRelated('Военная ипотека',d,'mortgage');updateRelated('Ставка ипотеки 18%, срок ипотеки 20 лет',d,'mortgage');
 d.related!.nisMonthlyRubles='30000';d.related!.nisSource={year:'2026',monthlyRubles:'30000',url:'https://rosvoenipoteka.ru/rp/lichnaya_informaciya/ejegodnie_vznosi',retrievedAt:'2026-12-06T00:00:00Z'};
 const p=relatedPlan(d,'2027-01-01');assert.ok('missing' in p);assert.deepEqual(p.missing,['mortgage_nis_refresh']);
 assert.equal(d.related!.nisMonthlyRubles,undefined);assert.equal(goalMarketSelection('Обнови взнос НИС',d),'nis');
 updateRelated('Без покрытия НИС',d,'mortgage');assert.equal(d.related!.nisRefreshRequired,undefined);
 assert.ok('kind' in relatedPlan(d,'2027-01-01'));
});

test('market rate application and reuse share strict chronology, label uniqueness and rate validation',()=>{
 const d=draft();updateRelated('Сравни способы накопления',d,'savings');
 const request=goalMarketRequest('Возьми среднюю ставку свыше года',d)!;
 for(const mutate of [
  (r:FinancialSourcesResult)=>{r.sources[0]!.retrievedAt='2026-12-07T00:00:00Z';},
  (r:FinancialSourcesResult)=>{r.sources[0]!.retrievedAt='2026-11-30T00:00:00Z';},
  (r:FinancialSourcesResult)=>{r.sources[0]!.retrievedAt='2026-12-06';},
  (r:FinancialSourcesResult)=>{r.sources[0]!.publishedDate='2026-11-31';},
  (r:FinancialSourcesResult)=>{r.sources[0]!.facts.push({...r.sources[0]!.facts[2]!,unit:'text'});},
  (r:FinancialSourcesResult)=>{r.sources[0]!.facts.push({...r.sources[0]!.facts[0]!,unit:'percent'});},
  (r:FinancialSourcesResult)=>{r.sources[0]!.facts[2]!.value='100.01% годовых';},
  (r:FinancialSourcesResult)=>{r.sources[0]!.url='https://www.cbr.ru/statistics/bank_sector/int_rat/0926/';},
 ]){
  const r=source('deposit');mutate(r);
  assert.equal(applyGoalMarket(d,request,r,'long',date),null,JSON.stringify(r));
 }
 assert.equal(applyGoalMarket(d,request,source('deposit'),'long','2026-12-32'),null);
 const applied=applyGoalMarket(d,request,source('deposit'),'long',date)!;assert.ok(applied);
 for(const mutate of [
  (e:NonNullable<typeof applied.related>['rateSource'])=>{e!.label='ПСК';},
  (e:NonNullable<typeof applied.related>['rateSource'])=>{e!.retrievedAt='2026-12-07T00:00:00Z';},
  (e:NonNullable<typeof applied.related>['rateSource'])=>{e!.publishedDate='2026-11-31';},
 ]){
  const copy=structuredClone(applied);mutate(copy.related!.rateSource);
  const p=relatedPlan(copy,date);assert.ok('missing'in p);assert.equal(copy.related!.ratePercent,undefined);
 }
 assert.equal(applied.related!.ratePercent,'11.8');
});

test('source execution rejects an adapter response for a different request before showing or applying it',async()=>{
 const question='Средняя ставка по вкладам';
 const p=prepareTask(emptyState(scope),{date,scope,catalog,requestId:id(9130),question,global:{revision:0,filter:{},touched:{}},dataRevision:'d1',accessRevision:'a1'},
 {version:intentVersion,action:'source',binding:{mode:'new'},parameters:{kind:'market_reference',product:'deposit'},presentation:{format:'auto',detail:'normal'}});
 if(p.status!=='ready'||p.task.kind!=='source')assert.fail('source');
 await assert.rejects(executeTask(p.task,{guard:async()=>{},read:async()=>assert.fail('no ledger'),source:async()=>source('mortgage_market')}),/TASK_RESULT_KIND_MISMATCH/);
 const outcome=await executeTask(p.task,{guard:async()=>{},read:async()=>assert.fail('no ledger'),source:async()=>source('deposit')});
 assert.equal(outcome.kind,'source');
});
