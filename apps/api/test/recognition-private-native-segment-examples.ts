import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-budget-scenario-adapters.json',import.meta.url));
if(createHash('sha256').update(raw).digest('hex')!=='ff86d2c2dc0c9a10772cde0052f6334a159447cedeed37e109199185f6cfb5b5')throw Error('Immutable N33 fixture changed');
const f=parseAcceptanceFixture(raw.toString());
const bonus=f.scenarios.find(x=>x.id.startsWith('bonus-goal-')&&!x.turns[0]!.text.includes('ставка 12%'))?.turns[0];
if(!bonus)throw Error('Missing immutable N33 source fixture');
const metric=bonus.checks.find(c=>c.path==='answer.calculation.metrics.1.value');
if(!metric||!('value' in metric)||typeof metric.value!=='string')throw Error('Missing immutable N33 metric');
export const privateNativeExamples=[
 ['custom_formula_money','Вычисли показатель «Личный исходный остаток»: B = 4,25 рубля; формула A − B; A = -6,75 рубля','formula_money','-1100','Личный исходный остаток'],
 ['custom_formula_count','Рассчитай коэффициент «Мой личный счётчик отдельно»: A=23 штуки; B=46 штук; формула A/B×100%','formula_percentage','5000','Мой личный счётчик отдельно'],
 ['custom_formula_duration','Рассчитай показатель «Запас»: капитал = 1120 рублей; формула капитал / ежемесячные расходы; ежемесячные расходы = 300 рублей в месяц','months','3','1120 рублей'],
 ['priority_allocation','Распределение по приоритетам за месяц: зарплата нетто: 123000 рублей в месяц; расходы на жизнь: 60000 рублей в месяц; приоритеты: «Личная цель» = 30000 рублей | «Ремонт» = 20000 рублей | «Резерв» = 10000 рублей','allocation_1','3000000','Личная цель'],
 ['income_allocation','Распределение дохода: чистый доход: 100000 рублей в месяц; обязательные расходы: 60000 рублей в месяц; взнос в резерв: 30000 рублей; взнос на цель: 20000 рублей; порядок за месяц: обязательные расходы, резерв, цель','goal','1000000','100000 рублей'],
 ['salary_allocation','Распределение зарплаты: порядок за месяц: обязательные расходы, резерв, цель, досуг; доход на руки: 100000 рублей в месяц; обязательные расходы: 60000 рублей в месяц; взнос в резерв: 30000 рублей; взнос на цель: 20000 рублей; сумма на досуг: 5000 рублей','leisure','0','100000 рублей'],
 ['bonus_goal',bonus.text,'monthly_addition',metric.value,'премии'],
] as const;
