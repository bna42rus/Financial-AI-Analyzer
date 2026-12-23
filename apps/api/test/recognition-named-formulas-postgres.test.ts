import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {parseAcceptanceFixture,evaluateChecks} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-explicit-financial-decisions.json',import.meta.url));
assert.equal(createHash('sha256').update(raw).digest('hex'),'79aa14cb13fb6fb292a2b32cf5e469389a35500b6a83ee19965da042d360eff3');
const turns=parseAcceptanceFixture(raw.toString()).scenarios.filter(x=>x.id.startsWith('custom-financial-formula-')).map(x=>x.turns[0]!);
assert.equal(turns.length,4);
const original=(n:number)=> (body:Record<string,unknown>)=>assert.deepEqual(evaluateChecks(body,turns[n]!.checks),[]);
const cash='Вычисли показатель «Баланс»: B = 4,25 рубля; формула A − B; A = -6,75 рубля';
const count='Рассчитай коэффициент «Мера»: A=2 штуки; B=3 штуки; формула A/B×100%';
const months='Рассчитай показатель «Запас»: капитал = 1120 рублей; формула капитал / ежемесячные расходы; ежемесячные расходы = 300 рублей в месяц';
registerStockFinancialScenarios('named formula definitions must own two compatible inputs and the complete operation',[
 [turns[0]!.text,'custom_formula_money','formula_percentage','25000',original(0)],
 [turns[1]!.text,'custom_formula_count','formula_percentage','3750',original(1)],
 [turns[2]!.text,'custom_formula_money','formula_money','-49950',original(2)],
 [cash,'custom_formula_money','formula_money','-1100'],
 [count,'custom_formula_count','formula_percentage','6667'],
 [months,'custom_formula_duration','months','3'],
 [months.replace('«Запас»','«A−B»'),'custom_formula_duration','remaining','22000'],
],[
 turns[3]!.text,cash.replace('A − B','A**B'),cash.replace('B = 4,25 рубля','B = 4 операции'),
 count.replace('3 штуки','3 операции'),months.replace('300 рублей в месяц','300 рублей'),
 months.replace('300 рублей','0 рублей'),count.replace('A/B×100%','A/B').replace('3 штуки','0 штук'),
 cash+'; со счёта «Учебный счёт архива»',count.replace('формула A/B×100%','формула как раньше'),
]);
