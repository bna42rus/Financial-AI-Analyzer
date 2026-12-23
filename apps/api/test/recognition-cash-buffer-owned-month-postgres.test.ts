import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseAcceptanceFixture,evaluateChecks} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';

const fixtures=[
 ['empty-calculators-and-routes','fd2797cd8f24ad3241fa8ce20edf9ac4e0e989ccb70d01d3cae28551c6941a48',
 ['reserve-baseline','reserve-conversational','reserve-structural','reserve-boundary','runway-structural','runway-boundary']],
 ['empty-planning-deep-variants','4154fe9ca7ded4772fc3fc8e58ab6e40d063f3117fb6a4710a7cbe1d0cc54354',
 ['emergency-reserve-baseline','emergency-reserve-conversational','emergency-reserve-structural','emergency-reserve-boundary',
 'cash-runway-no-income-baseline','cash-runway-no-income-structural','cash-runway-no-income-boundary',
 'open-reserve-months-conversational','open-reserve-months-structural','open-reserve-months-boundary']],
] as const;
let count=0;
const original=fixtures.flatMap(([label,sha,ids])=>{
 const f=parseAcceptanceFixture(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/'+label+'.json',import.meta.url),'utf8'));
 assert.equal(f.sha256,sha);assert.equal(f.dataSet,'empty_workspace');assert.equal(f.corpus,'public_dev');
 return ids.map(id=>{
  const q=f.scenarios.find(s=>s.id===id)!.turns[0]!;const checks=q.checks.filter(c=>c.path.startsWith('answer.calculation.'));
  count+=checks.length;
  const kind=checks.find(c=>c.path==='answer.calculation.kind')!.value;assert.ok(kind==='reserve'||kind==='cash_runway');
  const reserve=kind==='reserve',value=checks.find(c=>c.path==='answer.calculation.metrics.'+(reserve?0:1)+'.value')!.value;
  assert.equal(typeof value,'string');
  return [q.text,kind,reserve?'target':'monthly_expenses',String(value),(response:Record<string,unknown>)=>assert.deepEqual(evaluateChecks(response,checks),[],id)] as const;
 });
});
assert.equal(original.length,16);assert.equal(count,130);
const sample='Финансовый резерв: доступно 111,23 рубля; запас 3 месяца; траты в месяц 1200,54 рубля';
const nil='Накопления без дохода: ежемесячные расходы 400,50 рубля; начальная сумма 1234 рубля';
registerStockFinancialScenarios('cash buffer: bind explicit monthly expense from role; verify unchanged public native projections',
 [...original,[sample,'reserve','shortfall','349039'],[nil,'cash_runway','months','3']],
 [sample.replace('траты в месяц','расходы на жизнь'),sample.replace('рубля; запас','USD; запас'),sample.replace('1200,54 рубля','1200,54 рубля в неделю'),
  sample.replace('1200,54 рубля','1200,54 доллара'),sample.replace('запас 3 месяца','запас 3 дня'),
  sample.replace('траты в месяц','«траты в месяц»'),sample+'; доступно 200 рублей',sample.replace('траты в месяц','ожидаемые разовые расходы'),
  nil.replace(' без дохода',''),nil+'; доход 400 рублей в месяц',nil.replace('400,50 рубля','400,50 рубля в год'),
  nil.replace('начальная сумма','зарплата'),nil+'?',nil.replace('ежемесячные расходы','используй мои операции, расходы')],39768);
