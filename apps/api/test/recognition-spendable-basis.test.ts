import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {collectSpendableIncomeGap,validSpendableGap} from '../src/analyzer-recognition-spendable-basis.ts';
const question='Сценарий снижения дохода: начальная сумма 1000 рублей; ежемесячные доходы 10000 рублей; ежемесячные расходы 8000 рублей; снижение дохода 20%; срок 3 месяцев.';
const afford='Доступность покупки: цена покупки 50000 рублей; доступная сумма 10000 рублей; ежемесячный доход 25000 рублей; ежемесячные расходы 15000 рублей; резерв 5000 рублей; срок 4 месяца.';
const budget=()=>recognitionWorkBudget(performance.now()+5000,()=>performance.now());
const build=(text:string)=>{const basisDigest=recognitionDigest({}),a=issueRecognitionExtractionSource({requestId:'test-income-role',sourceDigest:recognitionDigest(text),basisDigest},text,{basisDigest,complete:true,entities:[]},budget());assert.equal(a.status,'issued');try{return collectSpendableIncomeGap(a.source,budget());}finally{retireRecognitionExtractionSource(a.source);}};
test('sole spendable basis gap contains no unconfirmed financial role and holds the original number and cadence',()=>{
 for(const [text,owner,minor] of [[question,'income_stress','1000000'],[afford,'affordability','2500000']] as const){
  const gap=build(text);assert.ok(gap,text);assert.equal(gap.owner,owner);assert.equal(gap.unknown.minor,minor);assert.equal(gap.unknown.unit,'money_per_month');
  assert.equal(Object.hasOwn(gap.draft.parameters as object,'budget.monthlyIncome'),false);assert.equal(validSpendableGap(gap,budget(),text.length),true);
  assert.equal(validSpendableGap({...gap,owner:'goal_budget_gap'},budget(),text.length),false);
 }
});
test('explicit taxes, alternate / missing / duplicate role, mixed operation and out-of-domain scenario never open this confirmation',()=>{
 for(const text of [question.replace('10000 рублей','10000 долларов'),question.replace('ежемесячные доходы','ежемесячные доходы до налогов'),
  question.replace('ежемесячные доходы','ежемесячные доходы на руки'),question.replace('ежемесячные доходы','доход'),
  question.replace('начальная сумма 1000 рублей; ',''),question.replace('20%','101%'),
  question.replace('снижение дохода 20%','ежемесячные расходы 1000 рублей'),
  question+' И переведи деньги.',afford.replace('резерв 5000','резерв от 5000 до 10000'),afford.replace('25000 рублей','25000 рублей в год')])
  assert.equal(build(text),null,text);
});
