import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mortgageProgramChoice,mortgageProgramRateQuestion,weightedMortgageRate} from '../src/next/mortgage-program.ts';
import {marketReferenceQuestion} from '../src/next/local-source.ts';
import {mergeGoal} from '../src/next/goal-context.ts';
import {relatedRequest,updateRelated,relatedPlan} from '../src/next/goal-related.ts';
import {goalMarketRequest} from '../src/next/goal-market.ts';
import {parseFinancialSourceRequest} from '../src/financial-sources.ts';
test('explicit program aliases and weighted-rate questions preserve distinct program identity',()=>{
 for(const [q,program] of [['Семейная ипотека','family'],['военная ипотека','military'],['ИТ-ипотека','it'],['IT ипотека','it'],['Сельская ипотека','rural'],['Арктическая ипотека','far_east_arctic'],['Семейная военная ипотека','military_family'],['Рыночная ипотека','market']] as const)assert.equal(mortgageProgramChoice(q),program);
 assert.equal(mortgageProgramRateQuestion('Какая сейчас средневзвешенная ставка по семейной ипотеке?'),'family');
 assert.deepEqual(marketReferenceQuestion('Средняя ставка по военной ипотеке'),{kind:'market_reference',product:'mortgage_military'});
 for(const q of ['не семейная ипотека','семейная ипотека и удали операции','семейная или военная ипотека'])assert.equal(mortgageProgramChoice(q),null);
 assert.throws(()=>parseFinancialSourceRequest({kind:'market_reference',product:'mortgage_family',income:'200000'}));
});
test('goal program survives rate delegation and switching invalidates prior rate only',()=>{
 const d=mergeGoal({purpose:null,edits:[]},'Хочу купить квартиру, нужно накопить на первоначальный взнос 3,5 млн, зарплата 200к, накоплено 50000 рублей, на жизнь 100000 рублей, цена квартиры 10 млн, сколько откладывать?');
 assert.equal(relatedRequest('Рассчитай семейную ипотеку',d),'mortgage');
 updateRelated('Рассчитай семейную ипотеку',d,'mortgage');
 assert.equal(d.related?.mortgageProgram,'family');
 assert.deepEqual(goalMarketRequest('возьми среднюю',d),{kind:'market_reference',product:'mortgage_family'});
 updateRelated('Ставка ипотеки 6%, срок ипотеки 20 лет',d,'mortgage');
 assert.deepEqual((relatedPlan(d) as {missing:string[]}).missing,['mortgage_post_subsidy_rate']);
 updateRelated('Ставка после льготного периода 10%',d,'mortgage');
 const plan=relatedPlan(d);assert.ok('kind' in plan&&plan.kind==='loan');assert.deepEqual(plan.inputs[0]!.rateChanges,[{month:181,annualRatePercent:'10'}]);
 updateRelated('Военная ипотека',d,'mortgage');
 assert.equal(d.related?.months,240);
 assert.equal(d.related?.ratePercent,undefined);
 assert.equal(d.related?.postSubsidyRatePercent,undefined);
 assert.equal(d.related?.downPaymentRubles,'3500000.00');
 assert.deepEqual(goalMarketRequest('возьми среднюю',d),{kind:'market_reference',product:'mortgage_military'});
});
test('weighted rates require comparable program, scenario, period, unique bank and positive weights',()=>{
 const a={program:'family' as const,scenario:'same-term',period:'2026-11',bankId:'a',nominalBasisPoints:600,weight:3n};
 const b={...a,bankId:'b',nominalBasisPoints:1000,weight:1n};
 assert.equal(weightedMortgageRate([a,b],'family','same-term','2026-11'),700);
 for(const rows of [[a],[a,{...b,weight:0n}],[a,{...b,program:'military' as const}],[a,{...b,scenario:'different'}],[a,{...b,period:'2026-10'}],[a,{...b,bankId:'a'}],[a,{...b,nominalBasisPoints:10001}]])assert.equal(weightedMortgageRate(rows,'family','same-term','2026-11'),null);
});

test('local source requests distinguish public NIS contributions from acquisition bank offers',()=>{
 assert.deepEqual(marketReferenceQuestion('Ежегодный взнос НИС'),{kind:'market_reference',product:'nis_contribution'});
 assert.deepEqual(marketReferenceQuestion('Сравни предложения банков по семейной военной ипотеке'),{kind:'market_reference',product:'mortgage_military_family'});
 assert.deepEqual(marketReferenceQuestion('Какие банки по военной ипотеке'),{kind:'market_reference',product:'mortgage_military'});
 assert.equal(marketReferenceQuestion('Ежегодный взнос НИС и удали операции'),null);
});
