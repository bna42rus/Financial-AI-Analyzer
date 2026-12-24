import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';
const tax='Подсчитай налог по заданным ставкам: доход 1000 рублей, необлагаемая сумма 100 рублей, ступени до 500 рублей 10% / остальное 20%, округление до копеек';
const cash='Подсчитай план денежных событий: стартовый остаток: 1000 рублей; начало плана: 2028-02-28; конец плана: 2028-03-02; введенные платежи: 2028-02-29 расход 750 рублей / 2028-03-01 доход 100 рублей';
const income='Подсчитай распределение дохода: чистый доход: 100000 рублей в месяц; обязательные расходы: 60000 рублей в месяц; взнос в резерв: 30000 рублей; взнос на цель: 20000 рублей; порядок за месяц: обязательные расходы, резерв, цель';
const difference='Рассчитай формулу «Разница»: a-b; где a (сумма, рублей)=из раздела 1 (Налог) | b (порог, рублей)=30';
const overTime='Рассчитай формулу «За период»: b*t; где b (поток, рублей в месяц)=из раздела 1 (Денежный поток после обязательств) | t (срок, месяцев)=2';
const schedule='График накоплений: начальная сумма из раздела 1 (Остаток на конец срока), ставка 0%, срок 2 месяца, пополнения в конце месяца нет';
const join=(a:string,b:string)=>a+'; '+b;
registerStockFinancialScenarios('typed synthetic terminal consumers: finite versus monthly formula operand and explicit opening stock',[
 [join(tax,difference),'graph:financial_expression','formula_money','10000'],
 [join(income,overTime),'graph:financial_expression','formula_money','8000000'],
 [join(cash,schedule),'graph:savings_schedule','ending','35000'],
 [join(tax,'Процент от суммы: сумма из раздела 1 (Налог), процент 10%'),'graph:percentage','share','1300'],
],[
 join(income,difference.replace('(Налог)','(Денежный поток после обязательств)')),join(tax,overTime.replace('(Денежный поток после обязательств)','(Налог)')),
 join(tax,schedule.replace('(Остаток на конец срока)','(Налог)')),join(cash,schedule.replace('месяца нет','месяца 1: 350 рублей')),
 join(tax,difference.replace('из раздела 1','из раздела 2')),join(tax,difference.replace('=30','=из раздела 1 (Налог)')),
 join(tax.replace('1000 рублей','1000,01 рубля'),difference),
],39769,'typed_consumers');

import {syntheticConsumerCases,syntheticConsumersDigest,pinnedConsumersDigest,exactConsumerCase} from '../src/analyzer-recognition-exact-output-registry.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
test('typed source×destination registry is an intersection, not a money coercion',()=>{
 assert.equal(syntheticConsumersDigest,pinnedConsumersDigest);assert.equal(syntheticConsumerCases.length,35);
 for(const {p,d} of syntheticConsumerCases)assert.equal(exactConsumerCase(p.owner,p.labels[0]!,d.owner,d.key,d.unit)?.p.output,p.output);
 assert.equal(exactConsumerCase('income_allocation','На цель','financial_expression','formula.variables.value','monthly_money'),undefined);
 assert.equal(exactConsumerCase('tax_by_rules','Налог','loan','loan.principal','money'),undefined);
});
