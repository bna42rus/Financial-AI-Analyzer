import assert from 'node:assert/strict';
import test from 'node:test';
import {personalIntake,assertedGuarantee,scenarioOverclaim} from '../src/agent/writer-policy.ts';
import {methodQuestion,discoveryMenu} from '../src/agent/step-menu.ts';
test('role contrasts: distinguish requests for missing inputs from explanations/suggestions without requiring a synonym list for categories',()=>{
 for(const t of ['Сохраните доступ к деньгам на несколько месяцев расходов.','Чтобы понять, сколько денег у вас сейчас, проверьте остаток.','Посмотрите, какие операции запланированы.','Если скажете, насколько изменится доход, можно отдельно посчитать срок.','Уточните у банка условия платежа.'])assert.equal(personalIntake(t,'next'),false,t);
 for(const t of ['Пришлите операции за месяц.','Если хотите, пришлите даты и суммы списаний.','Назовите ваш ежемесячный расход.','Каков ваш доход?','Сколько вы тратите в месяц?'])assert.equal(personalIntake(t),true,t);
 assert.equal(personalIntake('Каков ваш доход?','ask'),false);
});
test('negating a promise is not a promise; one negation does not license a later guarantee',()=>{
 for(const t of ['Доходность не гарантируется.','Я не могу гарантировать результат.','Проверьте, гарантируется ли это договором.','Нет возможности гарантировать доход.'])assert.equal(assertedGuarantee(t),false,t);
 for(const t of ['Доходность гарантируется.','Вклад гарантирует доход.','Не могу гарантировать срок, но доходность гарантируется.'])assert.equal(assertedGuarantee(t),true,t);
});
test('a scenario is comparable and can be recommended but cannot become a proven personal minimum/adequacy',()=>{
 for(const t of ['Минимальный доступный запас — один месяц расходов.','Этот ориентир покроет дефицит при падении дохода.','Ваш резерв достаточен для периода без зарплаты.'])assert.equal(scenarioOverclaim(t),true,t);
 assert.equal(scenarioOverclaim('Этого достаточно для оплаты обучения.',true),true);assert.equal(scenarioOverclaim('Проверьте условия: расчёт не означает обязательный минимум.',true),false);
 for(const t of ['Сравните запас на выбранный срок с обязательными расходами.','Это не обязательный минимум.','Проверьте, хватит ли резерва.','При нестабильном доходе лучше рассмотреть более длинный сценарий.'])assert.equal(scenarioOverclaim(t),false,t);
});
const shape=(k:string,v:string[])=>({type:'object',properties:{[k]:{type:'string',enum:v}},required:[k],additionalProperties:false});
test('discovery shrinks by exact calculator kind, explanation does not start a calculator, a mixed quantitative question still may',()=>{
 const entries=[{tool:'calculator.describe',schema:shape('kind',['a','b'])},{tool:'catalog.describe',schema:shape('id',['calculator.run','ledger.query','x.unknown'])},{tool:'ledger.query',schema:{}},{tool:'calculator.run',kind:'a',schema:{}}];
 const e=discoveryMenu(entries,false);assert.deepEqual((e[0]!.schema as any).properties.kind.enum,['b']);assert.deepEqual((e[1]!.schema as any).properties.id.enum,['x.unknown']);assert.ok(e.some(s=>s.kind==='a'));
 for(const q of ['Как сравнивать две стратегии?','Объясни принцип расчёта.'])assert.equal(methodQuestion(q),true);
 for(const q of ['Как сравнить и посчитать мой платёж?','Как сравнить при ставке 10%?','Объясни разницу и сравни мои два сценария.'])assert.equal(methodQuestion(q),false);
 assert.ok(!discoveryMenu(entries,true).some(s=>s.tool.startsWith('calculator.')));assert.deepEqual((entries[0]!.schema as any).properties.kind.enum,['a','b']);
});

test('scalar local proof consumes the entire source, not a financial word or the last sentence alone',async()=>{
 const {scalarSource}=await import('../src/agent/scalar-proof.ts');
 const q='Если квартира 10 млн, а взнос 3,5 млн, какую сумму кредита использовать до комиссий?';
 assert.equal(scalarSource(q),'principal');
 assert.equal(scalarSource(q+' А как снизить платёж?'),undefined);
 assert.equal(scalarSource('Сначала подбери страховку. '+q),undefined);
 assert.equal(scalarSource('Если квартира 10 млн, а взнос 3,5 млн, какую сумму кредита использовать после комиссий?'),undefined);
});
