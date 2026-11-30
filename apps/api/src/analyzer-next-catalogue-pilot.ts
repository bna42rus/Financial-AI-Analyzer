import {createHash} from 'node:crypto';
import {check} from './analyzer-next-delivery-pilot.ts';
import type {DeliveryCase} from './analyzer-next-delivery-pilot.ts';
import {pilotAttemptId} from './analyzer-next-connected-pilot.ts';

function scenario(id:string,approved:string,question:string,expected:DeliveryCase['expected'],options:Partial<Pick<DeliveryCase,'chain'|'requiresModel'|'status'>>={}){
 return check(id,approved.slice(0,3),question,expected,{approved,...options});
}
const reviewed={requiresModel:true} as const;

export const catalogueVersion='cashneuro-catalogue-a05-a13/1';
const originalCases:readonly DeliveryCase[]=[
 scenario('catalogue-compare-months','A05-01','Сопоставь два месяца моих расходов: сентябрь 2025 и октябрь 2025. Нужна разница в рублях.',{
  'answer.query.filter.from':'2025-10-01','answer.result.comparisonFilter.from':'2025-09-01','answer.analysis.comparison.difference':'4800',
 },reviewed),
 scenario('catalogue-aligned-months','A05-06','Сравни этот неполный месяц с таким же числом дней прошлого месяца.',{
  'answer.query.filter.through':'2026-11-25','answer.result.comparisonFilter.through':'2026-10-25',
 }),
 scenario('catalogue-proof','A06-03','Мне нужны исходные операции по расходам категории «Продукты» за октябрь 2025. Выведи список операций без группировки.',{
  'answer.query.grouping':'operation','answer.query.filter.from':'2025-10-01','answer.result.operationCount':1,'answer.analysis.value':'15000',
 },reviewed),
 scenario('catalogue-cut-taxi','A07-01','За октябрь 2025 посчитай экономию, если сократить расходы по категории «Такси» на 25%; покажи исходную сумму и величину сокращения.',{
  'answer.analysis.savings.0.label':'Такси','answer.analysis.savings.0.baseMinor':'1800','answer.analysis.savings.0.savingMinor':'450',
 },reviewed),
 scenario('catalogue-budget-pace','A08-07','Какой получится итог расходов по бюджету «Учебный план» к концу его периода, если темп на 2025-10-15 сохранится?',{
  'answer.report.sections.0.budgets.items.0.name':'Учебный план','answer.report.sections.0.budgets.items.0.projection.projectedMinor':'34720',
 },reviewed),
 scenario('catalogue-budget-fact','A08-10','Сравни план бюджета с фактом и объясни отклонения.',{
  'answer.report.sections.0.budgets.items.0.indicator.remainingMinor':'14200',
 }),
 scenario('catalogue-goal-contribution','A09-02','Мне нужно собрать 15000 рублей за 6 месяцев. Уже есть 3000 рублей, доходность 0% годовых. Какой взнос в конце каждого месяца позволит набрать нужную сумму?',{
  'answer.calculation.kind':'savings_goal','answer.calculation.metrics.1.value':'200000','answer.calculation.metrics.3.value':'1500000',
 },reviewed),
 scenario('catalogue-installment','A10-08','Посчитай беспроцентную рассрочку на 12000 рублей на 4 месяца.',{
  'answer.calculation.rows.0.paymentMinor':'300000','answer.calculation.interestMinor':'0','answer.calculation.months':4,
 }),
 scenario('catalogue-bank-schedule','A10-09','Почему расчёт отличается от графика банка?',{}, {status:'explanation'}),
 scenario('catalogue-rate-base','A10-10','Кредит 24000 рублей под 0% на 24 месяца, аннуитетный.',{'answer.calculation.interestMinor':'0'},{chain:'rate'}),
 scenario('catalogue-rate-followup','A10-10','Оставь сумму займа и общий срок как были. Первые 12 месяцев оставь из прошлого расчёта, с 13-го месяца ставка будет 12% годовых. Пересчитай график аннуитетных платежей.',{
  'answer.calculation.principalMinor':'2400000','answer.calculation.input.annualRatePercent':'0','answer.calculation.rows.11.interestMinor':'0',
  'answer.calculation.rows.12.interestMinor':'12000','answer.calculation.rows.23.closingMinor':'0',
 },{...reviewed,chain:'rate'}),
 scenario('catalogue-car-terms','A11-01','Автомобиль стоит 120000 рублей. В начале внесу 20000 рублей, а остаток возьму в автокредит под 0% годовых на 10 месяцев. Разовая комиссия 2000 рублей, ежемесячная страховка 50 рублей. Сколько заплачу вместе со взносом?',{
  'answer.calculation.kind':'secured_loan','answer.calculation.metrics.0.value':'10000000','answer.calculation.metrics.6.value':'12250000',
 },{...reviewed,chain:'car'}),
 scenario('catalogue-car-no-insurance','A11-06','А теперь без страховки.',{
  'answer.calculation.input.monthlyInsuranceRubles':'0','answer.calculation.metrics.6.value':'12200000',
 },{chain:'car'}),
 scenario('catalogue-car-higher-down','A11-07','А если первоначальный взнос будет 30000 рублей?',{
  'answer.calculation.metrics.0.value':'9000000','answer.calculation.metrics.1.value':'900000','answer.calculation.metrics.6.value':'12200000',
 },{chain:'car'}),
 scenario('catalogue-insurance-base','A11-06','Автокредит: цена 120000 рублей; первоначальный взнос 20000 рублей; ставка 0%; срок 10 месяцев; разовые комиссии 2000 рублей; ежемесячная страховка 50 рублей.',{
  'answer.calculation.metrics.6.value':'12250000',
 },{chain:'insurance'}),
 scenario('catalogue-insurance-zero','A11-06','А теперь без страховки.',{'answer.calculation.metrics.6.value':'12200000'},{chain:'insurance'}),
 scenario('catalogue-insurance-compare','A11-06','Сравни эти варианты автокредита со страховкой и без неё.',{
  'answer.report.sections.0.calculation.metrics.6.value':'12250000','answer.report.sections.1.calculation.metrics.6.value':'12200000',
 },{chain:'insurance'}),
 scenario('catalogue-prepay-base','A12-02','Кредит 12000 рублей под 0% на 6 месяцев, аннуитетный.',{'answer.calculation.months':6},{chain:'prepay'}),
 scenario('catalogue-prepay-once','A12-02','После второго обычного платежа отдельно внесу ещё 2000 рублей в счёт долга. Прежний обычный платёж сохрани. Сколько месяцев останется по пересчитанному графику всего от начала кредита?',{
  'answer.calculation.months':5,'answer.calculation.rows.1.extraMinor':'200000','answer.calculation.rows.4.closingMinor':'0',
 },{...reviewed,chain:'prepay'}),
 scenario('catalogue-recurring-base','A12-03','Кредит 12000 рублей под 0% на 6 месяцев, аннуитетный.',{'answer.calculation.months':6},{chain:'recurring'}),
 scenario('catalogue-recurring-prepay','A12-03','Добавь ежемесячно досрочно по 1000 рублей после обычного платежа, уменьши срок.',{
  'answer.calculation.months':4,'answer.calculation.rows.0.extraMinor':'100000','answer.calculation.rows.3.closingMinor':'0',
 },{chain:'recurring'}),
 scenario('catalogue-prepay-term','A12-04','Когда закрою кредит с таким планом?',{'answer.mode':'deterministic'},{status:'explanation',chain:'recurring'}),
 scenario('catalogue-card-statement','A13-01','В выписке моей кредитки 17000 рублей к погашению для сохранения льготного периода. Из них банк засчитал 5000 рублей. Погасить нужно до 2025-10-05. На дату 2025-10-08 определи недостающую сумму и сколько дней прошло после срока.',{
  'answer.calculation.kind':'card_grace','answer.calculation.metrics.0.value':'1200000','answer.calculation.metrics.1.value':'3',
 },{...reviewed,chain:'card'}),
 scenario('catalogue-card-deadline','A13-02','Когда заканчивается беспроцентный период по моим условиям?',{
  'answer.calculation.input.graceThrough':'2025-10-05',
 },{status:'explanation',chain:'card'}),
 scenario('catalogue-card-fixed-minimum','A13-03','Кредитка с фиксированным минимальным платежом: сумма 12000 рублей; ставка 0%; ежемесячный платёж 3000 рублей.',{
  'answer.calculation.kind':'loan_term','answer.calculation.metrics.0.value':'4','answer.calculation.rows.3.closingMinor':'0',
 }),
 scenario('catalogue-card-classification','A13-05','Почему погашение карты не считается повторной покупкой?',{},{status:'explanation'}),
 scenario('catalogue-personal-debt','A13-07','Рассчитай график возврата личного долга 12000 рублей без процентов на 4 месяца.',{
  'answer.calculation.interestMinor':'0','answer.calculation.months':4,'answer.calculation.rows.3.closingMinor':'0',
 }),
];
export const catalogueSignature=createHash('sha256').update(JSON.stringify({version:catalogueVersion,cases:originalCases})).digest('hex');
const optimized=new Set(['catalogue-compare-months','catalogue-proof','catalogue-cut-taxi','catalogue-budget-pace','catalogue-rate-followup','catalogue-prepay-once']);
export const catalogueCases=originalCases.map(c=>optimized.has(c.id)?{...c,requiresModel:false}:c);
export function cataloguePilotPlan(ids:readonly string[],replayOnly:boolean){
 return catalogueCases.map((scenario,index)=>({scenario,index,
  requestId:optimized.has(scenario.id)?pilotAttemptId(ids[index]!,'cashneuro-catalogue-local/1'):ids[index]!,
  dispatch:replayOnly||!scenario.requiresModel?'replay_only' as const:'allow' as const,
 }));
}
