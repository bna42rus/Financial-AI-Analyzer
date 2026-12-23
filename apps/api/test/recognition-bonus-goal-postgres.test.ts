import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-budget-scenario-adapters.json',import.meta.url));
assert.equal(createHash('sha256').update(raw).digest('hex'),'ff86d2c2dc0c9a10772cde0052f6334a159447cedeed37e109199185f6cfb5b5');
const turns=parseAcceptanceFixture(raw.toString()).scenarios.filter(x=>x.id.startsWith('bonus-goal-')).map(s=>s.turns[0]!);
assert.equal(turns.length,4);
const annual=turns.find(t=>t.text.includes('ставка 12%'))!, fixed=turns.filter(t=>t!==annual);
const rows=[...fixed.map(turn=>[turn,turn.text] as const),[annual,annual.text.replace('ставка 12%','ставка 12% годовых')] as const];
const examples=rows.map(([t,text])=>{
 const monthly=t.checks.find(c=>c.path==='answer.calculation.metrics.1.value');assert.ok(monthly&&'value' in monthly&&typeof monthly.value==='string');
 assert.equal(t.checks.length,14);
 return [text,'bonus_goal','monthly_addition',monthly.value,(response:Record<string,unknown>)=>assert.deepEqual(evaluateChecks(response,t.checks),[])] as const;
});
registerStockFinancialScenarios('inverse end-of-month contributions including explicit one-off premiums',examples,[
 annual.text,annual.text.replace('ставка 12%','ставка 12% в месяц'),
 fixed[0]!.text.replace('6: 24000 рублей','6: 24000 рублей / 6: 100 рублей'),
 fixed[0]!.text.replace('6: 24000 рублей','13: 24000 рублей'),
 fixed[0]!.text.replace('в конце месяца','в начале месяца'),fixed[0]!.text.replace('рублей','долларов'),
 fixed[0]!.text+'; по счету «Учебный счёт архива»',
]);
