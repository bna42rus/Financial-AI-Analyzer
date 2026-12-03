/** Synthetic acceptance. The oracle reads the finished result only. */
import {createHash} from 'node:crypto';
import {executeNextTurn} from './analyzer-next-turn.ts';
import {ledgerEvidence} from './analyzer-next-ledger-evidence.ts';
import {readFinancialSources,FinancialSourceError} from './financial-sources.ts';
import {compileAssistantChange} from '../../../packages/analyzer/src/assistant-changes.ts';
import {calculatorRublesMinor} from '../../../packages/analyzer/src/calculators.ts';
import {decorateAnalysis} from '../../../packages/analyzer/src/analysis.ts';
import {evaluateBudgetRead} from '../../../packages/analyzer/src/budget-evaluation.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import {calculateWidget,parseWidget} from '../../../packages/finance-core/src/overview.ts';
import {queryOperations} from '../../../packages/finance-core/src/operations.ts';
import type {OperationRow,OperationsCatalog} from '../../../packages/finance-core/src/operations.ts';
import type {Budget} from '../../../packages/finance-core/src/budgets.ts';
import {catalog,rows,scope,id} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import type {PrototypeSession,TurnResult} from '../../../packages/analyzer/src/next/workflow.ts';
import type {AssistantJournal,AssistantModel} from './assistant-workflow.ts';
import {PreparationError} from '../../../packages/analyzer/src/next/tasks.ts';
import type {SuiteCase} from './analyzer-next-pilot-suite.ts';
import {pilotAttemptId} from './analyzer-next-connected-pilot.ts';

type Scalar=string|number|boolean|null;
export type DeliveryCase=SuiteCase&{block:string;approved?:string;requiresModel:boolean;status:TurnResult['status'];expected:Record<string,Scalar>};
export function check(id:string,block:string,question:string,expected:DeliveryCase['expected'],options:Partial<Pick<DeliveryCase,'chain'|'approved'|'requiresModel'|'status'>>={}):DeliveryCase{
 return {id,block,chain:id,question,requiresModel:false,status:'completed',expected,...options};
}
export const deliveryCases:readonly DeliveryCase[]=[
 check('delivery-flow','reports','Покажи валовые расходы и возвраты отдельно.',{'answer.report.sections.0.answer.analysis.value':'28800','answer.report.sections.1.answer.analysis.value':'0'},{approved:'A01-04'}),
 check('delivery-purchase-count','reports','Сколько покупок я сделал и какова средняя сумма?',{'answer.report.sections.0.answer.analysis.value':'4','answer.report.sections.1.answer.analysis.value':'7200'},{approved:'A01-05'}),
 check('delivery-median','reports','Какова медианная сумма покупки?',{'answer.analysis.value':'6000'},{approved:'A01-06'}),
 check('delivery-extremes','reports','Какая самая крупная и самая маленькая покупка?',{'answer.report.sections.0.answer.analysis.value':'15000','answer.report.sections.1.answer.analysis.value':'1800'},{approved:'A01-07'}),
 check('delivery-calendar','reports','Разбей расходы по выходным и будням.',{'answer.report.sections.0.answer.analysis.value':'1800','answer.report.sections.1.answer.analysis.value':'27000'},{approved:'A02-08'}),
 check('delivery-bank','reports','Покажи расходы только по Т-Банку.',{'answer.query.filter.bankId':'tbank','answer.analysis.value':'28800'},{approved:'A04-01'}),
 check('delivery-bank-exclude','reports','Покажи расходы по всем банкам, кроме Т-Банка.',{'answer.query.filter.excludedBank':'tbank','answer.analysis.value':'0'},{approved:'A04-02'}),
 check('delivery-period-compare','reports','Сравни расходы за сентябрь 2025 и за октябрь 2025.',{'answer.query.comparison':'custom','answer.analysis.comparison.difference':'4800'},{approved:'A05-01'}),
 check('delivery-clock','reports','Найди платежи после 22 часов.',{'answer.query.filter.timeFrom':'22:01','answer.analysis.value':'1','answer.analysis.missingTemporalCount':2},{approved:'A02-09'}),
 check('delivery-unclassified','reports','Найди расходы, у которых есть категория, но нет подкатегории.',{'answer.query.filter.noSubcategory':true,'answer.analysis.value':'28800'},{approved:'A03-09'}),
 check('delivery-proof-start','reports','Покажи расходы по категории «Продукты» за октябрь 2025.',{'answer.analysis.value':'15000'},{chain:'proof'}),
 check('delivery-proof','reports','Из каких операций получились эти расходы?',{'answer.query.grouping':'operation','answer.analysis.value':'15000'},{chain:'proof',approved:'A06-03'}),
 check('delivery-reviewed-report','reports','Мне нужно увидеть полный расход за октябрь 2025 и отдельно сумму возвратов за октябрь 2025, двумя разными итогами.',{'answer.report.sections.0.answer.analysis.value':'16800','answer.report.sections.1.answer.analysis.value':'0'}),
 check('delivery-budget-source','plans','Где я могу сократить расходы?',{'answer.query.options.purpose':'savings','answer.analysis.value':'0'},{approved:'A07-01'}),
 check('delivery-budget-actual','plans','Сколько осталось по каждому бюджету?',{'answer.report.sections.0.budgets.items.0.indicator.remainingMinor':'14200'},{approved:'A08-02'}),
 check('delivery-budget-forecast','plans','Покажи прогноз по бюджету «Учебный план» на 2025-10-15.',{'answer.report.sections.0.budgets.items.0.projection.projectedMinor':'34720'},{chain:'budget-forecast',approved:'A08-07'}),
 check('delivery-budget-weekly','plans','А сколько могу тратить в неделю по этому бюджету?',{'answer.report.sections.0.budgets.items.0.weeklyMinor':'6212'},{chain:'budget-forecast',approved:'A08-09'}),
 check('delivery-goal','plans','Накопить к сроку: цель 15000 рублей; начальная сумма 3000 рублей; ставка 0%; срок 6 месяцев.',{'answer.calculation.metrics.1.value':'200000','answer.calculation.metrics.3.value':'1500000'}),
 check('delivery-reserve','plans','Финансовая подушка: ежемесячные расходы 20000 рублей; запас 3 месяца; доступно 10000 рублей.',{'answer.calculation.metrics.0.value':'6000000','answer.calculation.metrics.2.value':'5000000'},{approved:'A09-04'}),
 check('delivery-stress','plans','Сценарий снижения дохода: начальная сумма 5000 рублей; ежемесячные доходы 40000 рублей; ежемесячные расходы 35000 рублей; снижение дохода 20%; срок 3 месяца.',{'answer.calculation.metrics.0.value':'3200000','answer.calculation.metrics.2.value':'-400000','answer.calculation.metrics.3.value':'2'},{approved:'A15-02'}),
 check('delivery-recurring','plans','Какие подписки можно найти в моей истории?',{'answer.query.options.purpose':'recurring','answer.analysis.recurring.length':0},{approved:'A16-01'}),
 check('delivery-cash-calendar','plans','Кассовый план: начальная сумма 1000 рублей; начиная с 2025-10-01; по дату 2025-10-10; события 2025-10-03 расход 1500 рублей / 2025-10-05 доход 2000 рублей.',{'answer.calculation.days.0.closingMinor':'-50000','answer.calculation.days.1.closingMinor':'150000','answer.calculation.metrics.2.value':'50000'},{approved:'A15-07'}),
 check('delivery-mortgage','credit','Ипотека: цена 120000 рублей; первоначальный взнос 20000 рублей; ставка 0%; срок 10 месяцев; разовые комиссии 2000 рублей; ежемесячная страховка 50 рублей.',{'answer.calculation.metrics.0.value':'10000000','answer.calculation.metrics.1.value':'1005000','answer.calculation.metrics.6.value':'12250000'},{approved:'A11-01',chain:'mortgage'}),
 check('delivery-credit-zero','credit','Рассчитай кредит 120000 рублей под 0% на 12 месяцев.',{'answer.report.sections.0.calculation.totalPaidMinor':'12000000','answer.report.sections.1.calculation.regularPaymentMinor':'1000000'},{approved:'A10-01'}),
 check('delivery-mortgage-missing','credit','Ипотека: цена 120000 рублей; первоначальный взнос 20000 рублей; ставка 0%; срок 10 месяцев.',{'result.preparation.missing.0':'upfrontFeesRubles','result.preparation.missing.1':'monthlyInsuranceRubles'},{status:'waiting',chain:'mortgage-draft'}),
 check('delivery-mortgage-answer','credit','Без комиссий и страховки.',{'answer.calculation.input.upfrontFeesRubles':'0','answer.calculation.metrics.6.value':'12000000'},{chain:'mortgage-draft'}),
 check('delivery-card','credit','Льготный период кредитки: по выписке 17000 рублей; уже внесено 5000 рублей; оплатить до 2025-10-05; на дату 2025-10-08.',{'answer.calculation.metrics.0.value':'1200000','answer.calculation.metrics.1.value':'3'},{approved:'A13-01'}),
 check('delivery-debt-methods','credit','Очередность погашения долгов: бюджет на месяц 70 рублей; долги 100 рублей под 12% минимум 10 рублей / 40 рублей под 0% минимум 10 рублей.',{'answer.calculation.metrics.0.value':'141','answer.calculation.metrics.1.value':'3','answer.calculation.metrics.2.value':'173','answer.calculation.debtSchedules.1.rows.2.closingMinor':'0'},{approved:'A12-07'}),
 check('delivery-debt-insufficient','credit','Очередность погашения долгов: бюджет на месяц 19 рублей; долги 100 рублей под 12% минимум 10 рублей / 40 рублей под 0% минимум 10 рублей.',{'result.code':'CALCULATOR_DEBT_BUDGET_INSUFFICIENT'},{status:'failed'}),
 check('delivery-reviewed-card','credit','По выписке для льготного периода моей кредитной карты надо погасить 30000 рублей. Банк уже зачёл 10000 рублей. Последний день — 2025-10-31. Посчитай остаток и дни по состоянию на 2025-10-26.',{'answer.calculation.kind':'card_grace','answer.calculation.metrics.0.value':'2000000','answer.calculation.metrics.1.value':'5'}),
 check('delivery-deposit-2','credit','Вклад 1000 рублей под 12% на 2 месяца без капитализации.',{'answer.calculation.interestMinor':'2000'},{chain:'deposit-terms'}),
 check('delivery-deposit-3','credit','Вклад 1000 рублей под 12% на 3 месяца без капитализации.',{'answer.calculation.interestMinor':'3000'},{chain:'deposit-terms'}),
 check('delivery-deposit-terms','credit','Сравни последние два вклада с разными сроками.',{'result.outcome.winnerIndexes.length':0,'answer.report.sections.0.calculation.input.months':2,'answer.report.sections.1.calculation.input.months':3},{approved:'A14-02',chain:'deposit-terms'}),
 check('delivery-categorize-start','changes','Покажи расходы за октябрь 2025.',{'answer.analysis.value':'16800'},{chain:'categorize'}),
 check('delivery-categorize','changes','Назначь этим операциям категорию «Такси».',{'answer.proposal.intent.kind':'bulk_operations','answer.proposal.intent.operationIds.length':2},{chain:'categorize',approved:'A17-02'}),
 check('delivery-rename','changes','Переименуй категорию «Такси» в «Поездки».',{'answer.proposal.intent.patch.name':'Поездки'},{approved:'A18-04'}),
 check('delivery-rule-toggle','changes','Отключи правило «Учебное правило».',{'answer.proposal.intent.kind':'rule','answer.proposal.intent.patch.enabled':false},{approved:'A19-09'}),
 check('delivery-budget-proposal','changes','Создай месячный бюджет «Дорога» на категорию «Такси» с лимитом 1000 рублей со следующего месяца с учётом возвратов.',{'answer.proposal.intent.kind':'save_budget','answer.proposal.intent.limitMinor':'100000','answer.proposal.intent.applyFrom':'next'},{approved:'A08-05'}),
 check('delivery-party','changes','Создай контрагента «Арендодатель».',{'answer.proposal.intent.kind':'counterparty','answer.proposal.intent.patch.name':'Арендодатель'},{approved:'A20-01'}),
 check('delivery-explain-start','dialog','Вклад 1000 рублей под 12% на 2 месяца с капитализацией.',{'answer.calculation.interestMinor':'2010'},{chain:'formula'}),
 check('delivery-explain','dialog','Теперь покажи формулу и исходные данные.',{'answer.calculation.input.principalRubles':'1000','result.preparation.detail':'detailed'},{chain:'formula',approved:'A21-05',status:'explanation'}),
 check('delivery-explain-edit','dialog','Теперь ставка 0%.',{'answer.calculation.interestMinor':'0','answer.calculation.input.months':2},{chain:'formula'}),
 check('delivery-dialog-report','dialog','Покажи доходы и расходы по счёту «Учебный счёт» за октябрь 2025.',{'answer.report.sections.1.answer.analysis.value':'16800'},{chain:'report-followup'}),
 check('delivery-dialog-filter','dialog','А теперь только расходы.',{'answer.report.sections.length':1,'answer.report.sections.0.answer.analysis.value':'16800'},{chain:'report-followup'}),
 check('delivery-dialog-reset','dialog','Начнём новый вопрос: мои доходы за сентябрь 2025.',{'answer.query.filter.from':'2025-09-01','answer.query.metric':'income','answer.analysis.value':'0'},{chain:'report-followup',approved:'A22-10'}),
 check('delivery-capability','dialog','Что ты умеешь?',{'answer.mode':'ai'},{status:'explanation'}),
 check('delivery-off-topic','dialog','Объясни, как размножаются кораллы в океане.',{'result.code':'FINANCE_ONLY'},{status:'unrelated',requiresModel:true}),
 check('delivery-invest-up','external','Сценарий вложения: начальная сумма 1000 рублей; изменение стоимости 20%; комиссии 50 рублей.',{'answer.calculation.metrics.4.value':'115000'},{chain:'investment'}),
 check('delivery-invest-down','external','Сценарий вложения: начальная сумма 1000 рублей; изменение стоимости минус 20%; комиссии 50 рублей.',{'answer.calculation.metrics.4.value':'75000'},{chain:'investment'}),
 check('delivery-invest-compare','external','Сравни два последних сценария вложения.',{'answer.report.sections.0.calculation.metrics.4.value':'115000','answer.report.sections.1.calculation.metrics.4.value':'75000'},{chain:'investment',approved:'A23-05'}),
 check('delivery-source','external','Какая сейчас ключевая ставка и откуда эти сведения?',{'answer.sources.sources.0.publishedDate':'2026-11-20','answer.sources.sources.0.facts.0.value':'10% годовых'},{approved:'A24-06',chain:'source'}),
 check('delivery-source-date','external','Проверь дату актуальности информации, на которую опираешься.',{'answer.sources.sources.0.publishedDate':'2026-11-20','answer.sources.sources.0.url':'https://www.cbr.ru/hd_base/KeyRate/'},{approved:'A24-09',chain:'source'}),
];
export const deliveryVersion='cashneuro-analyzer-delivery-pilot/1';
const optimizedCases=new Set(['delivery-reviewed-report','delivery-reviewed-card']);
// The two new local attempts keep the original paid receipts and budget IDs.
const originalCases=deliveryCases.map(c=>optimizedCases.has(c.id)?{...c,requiresModel:true}:c);
export const deliverySignature=createHash('sha256').update(JSON.stringify({version:deliveryVersion,cases:originalCases})).digest('hex');
export function deliveryPilotPlan(ids:readonly string[],replayOnly:boolean){
 return deliveryCases.map((scenario,index)=>{
  const originalId=ids[index]!;
  const requestId=optimizedCases.has(scenario.id)?pilotAttemptId(originalId,'cashneuro-delivery-local/1'):originalId;
  return {scenario,index,requestId,dispatch:replayOnly||!scenario.requiresModel?'replay_only' as const:'allow' as const};
 });
}
const sample=rows.map((row,i)=>i<2?row:{...row,date:{precision:'day' as const,date:row.date.precision==='day'?row.date.date:'2025-10-10',time:i===2?'22:19':'22:00'}});
const budget:Budget={id:id(200),name:'Учебный план',enabled:true,dependencyStatus:'ready',revision:'1',
 definition:{basis:'net',filter:{},period:{kind:'fixed',from:'2025-10-01',through:'2025-10-31'},timezone:'Europe/Moscow'},
 limits:[{from:'2025-10-01',limitMinor:'31000'}]};
const changeCatalog={...catalog,rules:[{id:id(210),name:'Учебное правило',enabled:true,priority:0,
 conditions:{merchantEquals:'Учебный магазин'},assignments:{categoryId:catalog.categories[0]!.id}}],
 budgets:[{id:budget.id,name:budget.name}]};

export type DeliveryFixture={catalog:OperationsCatalog;rows:OperationRow[]};
export async function runDeliveryTurn(c:DeliveryCase,session:PrototypeSession,env:Environment,model:()=>AssistantModel,journal:AssistantJournal,authorize:()=>Promise<void>,dispatch:'allow'|'replay_only',fixture?:DeliveryFixture){
 const finances=fixture??{catalog,rows:sample};
 const received=journal.receipt.calls.some(call=>call.state==='received');
 const now=new Date(env.date+'T12:00:00Z');
 const read=async(query:Query)=>{
  const widget=parseWidget({id:scope.chatId,name:'Синтетическая выборка',metrics:[query.metric],grouping:query.grouping,filter:query.filter,
   comparison:query.comparison==='custom'?{kind:'custom',...query.options?.comparisonPeriod}:{kind:query.comparison},
   chart:query.options?.chart??'table',topN:query.options?.topN??10,direction:query.options?.direction??'desc',granularity:query.options?.granularity??'auto'});
  const result=calculateWidget(widget,finances.rows,finances.catalog,{},now,'Europe/Moscow',true);
  return {answer:{registryVersion,mode:'deterministic' as const,text:'Синтетические операции',result,query,analysis:decorateAnalysis(query,finances.rows,finances.catalog,result)}};
 };
 const outcome=await executeNextTurn(session,env,model,journal,authorize,read,dispatch,{
  ledgerEvidence:async request=>ledgerEvidence(request,env,finances),
  readReport:queries=>Promise.all(queries.map(({query})=>read(query))),
  async budgets({view,...request}){return evaluateBudgetRead({state:{...finances.catalog,generation:scope.generation,revision:'1'},operations:finances.rows},[budget],request,now,view);},
  async propose(change,sourceAnswerId){
   const snapshot=session.snapshot(),saved=snapshot.history.find(task=>task.requestId===sourceAnswerId);
   const query=saved?.kind==='read'?saved.node.query:null;
   const operationIds=query?queryOperations(finances.rows,finances.catalog,{filter:{...query.filter,metric:query.metric},sort:'date',direction:'asc',group:'none'}).operations.map(row=>row.id):undefined;
   return {proposal:compileAssistantChange(change,{...changeCatalog,...finances.catalog},{newId:env.requestId,sourceAnswerId,
    operationIds,parseRubles:calculatorRublesMinor,timezone:'Europe/Moscow'}),dependencyIds:[]};
  },
  async source(request){
   try{return await readFinancialSources(request,env.date,async(url)=>{
    if(url!=='https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx')throw Error('DELIVERY_SOURCE_NOT_IN_FIXTURE');
    return new Response('<Record><KR><DT>2026-11-20T00:00:00</DT><Rate>10</Rate></KR></Record>');
   },()=>now);}catch(error){if(error instanceof FinancialSourceError)throw new PreparationError(error.code);throw error;}
  },
 });
 const calls=journal.receipt.calls;
 const accepted=(calls[1]?.value as {decision?:string}|undefined)?.decision==='accept';
 const status=outcome.result.status===c.status;
 const fields=Object.entries(c.expected).every(([path,expected])=>path.split('.').reduce<unknown>((value,key)=>value&&typeof value==='object'?(value as Record<string,unknown>)[key]:undefined,outcome)===expected);
 const route=c.requiresModel?calls.length===2&&accepted&&calls.every(call=>call.state==='received'&&!!call.usage):outcome.result.understandingCalls===0&&calls.length===0;
 return {...outcome,matches:status&&fields&&route,replayed:received,resolved:outcome.result.status==='completed'?outcome.result.outcome.kind:outcome.result.status,accepted:calls[1]?.state==='received'?accepted:undefined};
}
