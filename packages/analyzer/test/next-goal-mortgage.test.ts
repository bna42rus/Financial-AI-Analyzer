import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeGoal,goalLocalEdits} from '../src/next/goal-context.ts';
import {relatedPlan,relatedText,updateRelated,relatedRequest} from '../src/next/goal-related.ts';
import {applyGoalMarket,goalMarketSelection,goalMarketRequest} from '../src/next/goal-market.ts';
import {familyRuleUrl,nisContributionUrl,loanScheduleTotals} from '../src/next/goal-mortgage.ts';
import {calculateFinancial} from '../src/calculators.ts';
import {emptyState,prepareTask,executeTask,finishTask} from '../src/next/tasks.ts';
import type {Environment,State} from '../src/next/tasks.ts';
import type {FinancialSourcesResult} from '../src/financial-sources.ts';
import {intentVersion} from '../src/next/intent.ts';
import {id,scope,catalog} from './fixtures/next-finances.ts';
const question='Хочу купить квартиру, нужно накопить на первоначальный взнос 3,5 млн, зарплата 200к, накоплено 50000 рублей, на жизнь 100000 рублей, цена квартиры 10 млн, сколько откладывать?';
const draft=()=>mergeGoal({purpose:null,edits:[]},question);
const date='2026-12-06';
function family():FinancialSourcesResult{
 return {version:'cashneuro-financial-sources/1',request:{kind:'market_reference',product:'mortgage_family'},sources:[{id:'s1',title:'Объясняем.рф',url:familyRuleUrl,retrievedAt:date+'T00:00:00Z',publishedDate:'2026-09-24',facts:[
 {label:'Дата начала применения к новым договорам',value:'2026-10-01',unit:'text'},
 {label:'Максимальный срок субсидирования',value:'15 лет',unit:'text'},
 {label:'Другие регионы, 1 ребёнок — номинальная ставка по шкале',value:'10% годовых',unit:'percent'},
 {label:'Другие регионы, 1 ребёнок — максимальная льготная сумма',value:'6 млн ₽',unit:'money',minor:'600000000'},
 {label:'Москва, МО, Санкт-Петербург, ЛО, 2 детей — номинальная ставка по шкале',value:'10% годовых',unit:'percent'},
 {label:'Москва, МО, Санкт-Петербург, ЛО, 2 детей — максимальная льготная сумма',value:'15 млн ₽',unit:'money',minor:'1500000000'}]}]};
}
function nis():FinancialSourcesResult{return {version:'cashneuro-financial-sources/1',request:{kind:'market_reference',product:'nis_contribution'},sources:[{id:'s1',title:'НИС',url:nisContributionUrl,retrievedAt:date+'T00:00:00Z',facts:[{label:'Год',value:'2026',unit:'text'},{label:'Ежегодный накопительный взнос НИС',value:'411184.90 ₽',unit:'money',minor:'41118490'},{label:'Условный месячный эквивалент (1/12 годового взноса)',value:'34265.41 ₽',unit:'money',minor:'3426541'}]}]};}
test('family profile is gathered locally, rate and cap come from exact tier, and above-cap loan becomes a split calculation',async()=>{
 const base:Environment={date,scope,catalog,requestId:id(201),question,global:{revision:1,filter:{},touched:{}},dataRevision:'d1',accessRevision:'a1',timezone:'Europe/Moscow'};
 let state:State=emptyState(scope),counter=201;
 const prepare=(q:string)=>{
  const env={...base,requestId:id(++counter),question:q};
  const binding=state.pending?{mode:'answer',clarification:state.pending.handle,option:null}:state.active?{mode:'continue',conditions:'pin'}:{mode:'new'};
  const p=prepareTask(state,env,{version:intentVersion,action:'goal',binding,presentation:{format:'auto',detail:'normal'},parameters:{purpose:null,edits:[]}});
  state=p.state;return {env,p};
 };
 const run=async(q:string,source?:FinancialSourcesResult)=>{
  const {env,p}=prepare(q);
  if(p.status!=='ready')return {p,out:null};
  const out=await executeTask(p.task,{guard:async()=>{},read:async()=>assert.fail('unexpected ledger read'),source:async req=>{assert.deepEqual(req,source?.request);assert.ok(source);return source;}});
  state=finishTask(state,env,p.task,out).state;return {p,out};
 };
 assert.equal((await run(question)).out?.kind,'calculation');
 assert.equal((await run('Семейная ипотека')).p.status,'waiting');
 const ask=await run('Возьми среднюю ставку');assert.equal(ask.p.status,'waiting');
 if(ask.p.status!=='waiting')assert.fail('profile');
 assert.ok(ask.p.missing.includes('family_age_at_contract'));
 assert.equal((await run('1 ребенок, младшему на дату договора 4 года, другой регион, новостройка')).p.status,'waiting');
 const final=await run('Обычная шкала',family());
 if(final.out?.kind!=='source'||final.out.application?.kind!=='missing')assert.fail('apply rule while term is missing');
 if(state.pending?.draft.kind!=='goal')assert.fail('goal');
 assert.equal(state.pending.draft.related?.ratePercent,'10');
 assert.equal(state.pending.draft.related?.familyCapRubles,'6000000.00');
 assert.equal(state.pending.draft.related?.rateSource?.selection,'family_rule');
 assert.equal((await run('Срок ипотеки 15 лет')).p.status,'waiting');
 const split=await run('Ставка рыночной части 18%');
 if(split.out?.kind!=='loan')assert.fail('loan');
 assert.equal(split.out.results.length,4);
 assert.deepEqual(split.out.results.map(r=>r.principalMinor),['600000000','50000000','600000000','50000000']);
 const last=state.history.at(-1);assert.ok(last?.kind==='loan'&&last.goal);assert.deepEqual(last.input,{});
 const text=relatedText({kind:'mortgage',draft:last.goal},split.out.results);
 assert.match(text,/комбинированный кредит/);assert.match(text,/суммированием по каждому месяцу/);assert.match(text,/не средневзвешенная ставка/);
 const agg=loanScheduleTotals(split.out.results.slice(0,2));assert.equal(agg.principal,650000000n);
 assert.equal(agg.total,agg.principal+agg.interest);
 assert.equal(agg.first,BigInt(split.out.results[0]!.rows[0]!.paymentMinor)+BigInt(split.out.results[1]!.rows[0]!.paymentMinor));
});
test('family selection rejects stale, ambiguous, unsupported and nonmatching facts; profile updates invalidate the old rate',()=>{
 const d=draft();updateRelated('Семейная ипотека',d,'mortgage');
 assert.equal(goalLocalEdits('двое детей, младшему на дату договора 3 года, Москва, новостройка, обычная шкала',d)?.edits.length,0);
 updateRelated('двое детей, младшему на дату договора 3 года, Москва, новостройка, обычная шкала',d,'mortgage');
 d.related!.familyRuleRequested=true;
 const req=goalMarketRequest('Подбери по условиям программы',d)!;
 assert.equal(goalMarketSelection('Подбери по условиям программы',d),'family_rule');
 const valid=applyGoalMarket(d,req,family(),'family_rule',date)!;assert.equal(valid.related?.familyCapRubles,'15000000.00');
 const dup=family();dup.sources[0]!.facts.push(dup.sources[0]!.facts.at(-1)!);
 assert.equal(applyGoalMarket(d,req,dup,'family_rule',date),null);
 assert.equal(applyGoalMarket(d,req,family(),'family_rule','2027-03-01'),null);
 const bad=structuredClone(d);bad.related!.familyProfile!.housing='other';assert.equal(applyGoalMarket(bad,req,family(),'family_rule',date),null);
 const down=structuredClone(d);updateRelated('Первоначальный взнос 6 млн',down,'mortgage');assert.equal(applyGoalMarket(down,req,family(),'family_rule',date),null);
 updateRelated('Другой регион',valid,'mortgage');assert.equal(valid.related?.ratePercent,undefined);assert.equal(valid.related?.familyCapRubles,undefined);assert.equal(valid.related?.familyProfile?.children,2);
 assert.equal(relatedRequest('двое детей и удали операции',d),null);
});
test('manual split never applies the lower rate to all principal and switches clear program-specific roles',()=>{
 const d=draft();updateRelated('Семейная ипотека',d,'mortgage');
 updateRelated('Ставка ипотеки 6%, срок ипотеки 20 лет, льготная часть 5 млн, ставка рыночной части 18%, ставка после льготного периода 10%',d,'mortgage');
 const p=relatedPlan(d);assert.ok('kind' in p&&p.kind==='loan');assert.equal(p.inputs.length,4);
 assert.deepEqual(p.inputs.map(i=>i.rateChanges),[[{month:181,annualRatePercent:'10'}],[],[{month:181,annualRatePercent:'10'}],[]]);
 const results=p.inputs.map(i=>calculateFinancial(i));assert.match(relatedText({kind:'mortgage',draft:d},results),/181-го месяца/);
 updateRelated('Военная ипотека',d,'mortgage');assert.equal(d.related?.combinedMarketRatePercent,undefined);assert.equal(d.related?.combinedSubsidizedRubles,undefined);
});
test('NIS is an explicitly selected conditional first-year contribution, not income or a promise to cover all years',()=>{
 const d=draft();updateRelated('Военная ипотека',d,'mortgage');updateRelated('Ставка ипотеки 18%, срок ипотеки 20 лет',d,'mortgage');
 const req=goalMarketRequest('Учти текущий взнос НИС',d)!;
 assert.equal(goalMarketSelection('Учти текущий взнос НИС',d),'nis');
 const applied=applyGoalMarket(d,req,nis(),'nis',date)!;assert.equal(applied.related?.nisMonthlyRubles,'34265.41');
 assert.deepEqual(applied.values,d.values);assert.equal(applied.related?.ratePercent,'18');
 assert.equal(applyGoalMarket(d,req,nis(),'nis','2027-01-01'),null);
 const wrong=nis();wrong.sources[0]!.facts[2]!.minor='9999999';assert.equal(applyGoalMarket(d,req,wrong,'nis',date),null);
 const p=relatedPlan(applied);assert.ok('kind' in p&&p.kind==='loan');
 const results=p.inputs.map(i=>calculateFinancial(i));assert.match(relatedText({kind:'mortgage',draft:applied},results),/только в первые 12 месяцев/);
 const first=results[0];assert.ok(first?.kind==='loan');
 const schedule=loanScheduleTotals([first],3426541n,12);
 assert.equal(schedule.firstPersonal,schedule.first>3426541n?schedule.first-3426541n:0n);
 assert.equal(schedule.rows[12]!.payment,schedule.rows[12]!.personal);
 assert.equal(loanScheduleTotals([first],99999999999n,12).firstPersonal,0n);
 updateRelated('Взнос НИС в месяц 30000 рублей',applied,'mortgage');assert.equal(applied.related?.nisSource,undefined);
 updateRelated('Рыночная ипотека',applied,'mortgage');assert.equal(applied.related?.nisMonthlyRubles,undefined);
});

test('family rate and cap evidence is indivisible from selected tier and chronology',()=>{
 const d=draft();updateRelated('Семейная ипотека',d,'mortgage');
 updateRelated('двое детей, младшему на дату договора 3 года, Москва, новостройка, обычная шкала',d,'mortgage');
 d.related!.familyRuleRequested=true;
 const req=goalMarketRequest('Подбери по условиям программы',d)!;
 for(const mutate of [
  (r:FinancialSourcesResult)=>{r.sources[0]!.retrievedAt='2026-12-07T00:00:00Z';},
  (r:FinancialSourcesResult)=>{r.sources[0]!.retrievedAt='2026-09-23T00:00:00Z';},
  (r:FinancialSourcesResult)=>{r.sources[0]!.facts.push({...r.sources[0]!.facts.at(-1)!,unit:'text'});},
  (r:FinancialSourcesResult)=>{r.sources.push({...r.sources[0]!,publishedDate:'2026-09-25'});},
 ]){
  const r=family();mutate(r);assert.equal(applyGoalMarket(d,req,r,'family_rule',date),null);
 }
 const applied=applyGoalMarket(d,req,family(),'family_rule',date)!;
 assert.equal(applied.related!.rateSource!.familyCapRubles,'15000000.00');
 for(const mutate of [
  (v:typeof applied)=>{v.related!.familyProfile!.region='other';},
  (v:typeof applied)=>{v.related!.familyCapRubles='20000000.00';},
  (v:typeof applied)=>{delete v.related!.rateSource!.familyCapRubles;},
  (v:typeof applied)=>{v.values.priceRubles='6000000';},
 ]){
  const copy=structuredClone(applied);mutate(copy);const plan=relatedPlan(copy,date);
  assert.ok('missing'in plan);assert.equal(copy.related!.ratePercent,undefined);assert.equal(copy.related!.familyCapRubles,undefined);
 }
});
test('NIS rejects future retrieval, ambiguous units and impossible calendar date',()=>{
 const d=draft();updateRelated('Военная ипотека',d,'mortgage');
 const req=goalMarketRequest('Учти текущий взнос НИС',d)!;
 const future=nis();future.sources[0]!.retrievedAt='2026-12-07T00:00:00Z';
 assert.equal(applyGoalMarket(d,req,future,'nis',date),null);
 const duplicate=nis();duplicate.sources[0]!.facts.push({...duplicate.sources[0]!.facts[0]!,unit:'money'});
 assert.equal(applyGoalMarket(d,req,duplicate,'nis',date),null);
 assert.equal(applyGoalMarket(d,req,nis(),'nis','2026-12-32'),null);
});
