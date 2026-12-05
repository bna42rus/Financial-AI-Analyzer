import {calculatorRublesMinor} from '../packages/analyzer/src/calculators.ts';
export type LiveChat={chatId:string;chatEpoch:string};
export type LiveCase={independent?:boolean;name:string;chat:LiveChat;text:string;check:(a:any)=>boolean};
export type RoutingCase=LiveCase&{route:'local'|'model';status:'completed'|'ambiguous'|'unrelated'};
const eq=(a:unknown,b:string)=>typeof a==='string'&&calculatorRublesMinor(a)===calculatorRublesMinor(b);
const calculations=(a:any):any[]=>[...(a?.calculation?[a.calculation]:[]),...(a?.report?.sections??[]).flatMap((s:any)=>s.calculation?[s.calculation]:[])];
const loan=(a:any,payment:string,principal:string,rate:string,months:number,prepay=false)=>calculations(a).some(c=>c.kind==='loan'&&c.input.payment===payment&&eq(c.input.principalRubles,principal)&&eq(c.input.annualRatePercent,rate)&&c.input.months===months&&(!prepay||c.input.prepayments?.length===1&&c.input.prepayments[0].month===6&&eq(c.input.prepayments[0].amountRubles,'20000')&&c.input.prepayments[0].strategy==='reduce_term'));
const period=(a:any,month:string,metric='expenses',group?:string)=>a?.query?.metric===metric&&a.query.filter.from===month+'-01'&&(!group||a.query.grouping===group);
const noAction=(a:any)=>!!a&&!a.query&&!a.calculation&&!a.proposal&&!a.report;
const routingChatTitles=['Автопроверка: маршрутизация — периоды','Автопроверка: маршрутизация — разные фильтры',
 'Автопроверка: маршрутизация — калькулятор','Автопроверка: маршрутизация — границы'] as const;
export const routingChatCount=routingChatTitles.length;
export async function routingCases(create:(title:string)=>Promise<LiveChat>):Promise<RoutingCase[]>{
 const reports=await create(routingChatTitles[0]),different=await create(routingChatTitles[1]);
 const calculator=await create(routingChatTitles[2]),boundary=await create(routingChatTitles[3]);
 const total=(a:any,month:string,lastDay:string,grouping:string)=>period(a,month,'expenses',grouping)&&
  a.query.filter.through===month+'-'+lastDay&&a.analysis?.value==='0';
 return [
  {name:'route-local-october',chat:reports,text:'Покажи расходы за октябрь 2026 по категориям',route:'local',status:'completed',
   check:a=>total(a,'2026-10','31','category')},
  {name:'route-local-november',chat:reports,text:'А за ноябрь?',route:'local',status:'completed',
   check:a=>total(a,'2026-11','30','category')&&a.followUp===true},
  {name:'route-local-compare',chat:reports,text:'Сопоставь два последних отчёта.',route:'local',status:'completed',
   check:a=>total(a,'2026-11','30','category')&&a.query.comparison==='custom'&&a.result?.comparisonFilter?.from==='2026-10-01'&&
    a.result.comparisonFilter.through==='2026-10-31'&&a.result.previousTotals.expenses==='0'},
  {name:'route-local-unfiltered',chat:different,text:'Расходы за октябрь 2026',route:'local',status:'completed',
   check:a=>total(a,'2026-10','31','none')&&!a.query.filter.categoryIds?.length},
  {name:'route-local-food',chat:different,text:'Покажи расходы по категории «Продукты» за ноябрь 2026',route:'local',status:'completed',
   check:a=>total(a,'2026-11','30','none')&&a.query.filter.categoryIds?.length===1},
  {name:'route-gpt-scope-conflict',chat:different,text:'Сопоставь два последних отчёта.',route:'local',status:'ambiguous',
   check:a=>noAction(a)&&a.mode==='clarification'},
  {name:'route-local-percentage',chat:calculator,text:'Посчитай 12,5% от 2800 рублей.',route:'local',status:'completed',independent:true,
   check:a=>calculations(a).some(c=>c.kind==='percentage'&&c.metrics?.find((m:any)=>m.unit==='money'&&m.value==='35000'))},
  {name:'route-gpt-deposit',chat:calculator,text:'Разбери задачу со всеми её условиями. Вклад 100000 рублей под 12% годовых на 2 месяца с ежемесячной капитализацией и без пополнений. Сколько получится?',
   route:'local',status:'completed',independent:true,
   check:a=>calculations(a).some(c=>c.kind==='deposit'&&eq(c.input.principalRubles,'100000')&&eq(c.input.annualRatePercent,'12')&&
    c.input.months===2&&c.input.capitalization===true&&eq(c.input.monthlyAdditionRubles??'0','0')&&c.endingMinor==='10201000'&&c.interestMinor==='201000')},
  // Historical name retained for longitudinal comparison; now proven locally.
  {name:'route-gpt-ambiguous',chat:boundary,text:'Сколько?',route:'local',status:'ambiguous',independent:true,
   check:a=>noAction(a)&&a.mode==='clarification'},
  {name:'route-gpt-unrelated',chat:boundary,text:'Напиши стихотворение про снег.',route:'local',status:'unrelated',independent:true,
   check:a=>noAction(a)&&a.mode==='redirect'},
 ];
}
export const routingCanaryChatCount=2;
type CanaryPath='server'|'one_weak'|'two_weak'|'direct_strong'|'conditional_semantic'|'conditional_wire';
export type RoutingCanaryCase=LiveCase&{route:'local'|'model';status:'completed'|'ambiguous'|'unrelated'|'unsupported';path:CanaryPath};
const depositResult=(principal:string,months:number,rate:string,ending:string)=>(a:any)=>calculations(a).some(c=>
 c.kind==='deposit'&&eq(c.input.principalRubles,principal)&&eq(c.input.annualRatePercent,rate)&&c.input.months===months&&
 c.input.capitalization===true&&eq(c.input.monthlyAdditionRubles??'0','0')&&c.endingMinor===ending);

export async function routingCanaryCases(create:(title:string)=>Promise<LiveChat>):Promise<RoutingCanaryCase[]>{
 const finance=await create('Автопроверка: маршруты новой архитектуры');
 const boundary=await create('Автопроверка: границы эскалации');
 return [
  {name:'canary-server',chat:finance,text:'Покажи расходы за октябрь 2026 по категориям',route:'local',status:'completed',path:'server',
   check:a=>period(a,'2026-10','expenses','category')&&a.analysis?.value==='0'},
  {name:'canary-one-weak',chat:finance,text:'Помогите с расчётом. Вклад 50000 рублей под 12% годовых на 2 месяца с ежемесячной капитализацией и без пополнений. Каков итог?',
   route:'local',status:'completed',path:'server',check:depositResult('50000',2,'12','5100500')},
  {name:'canary-local-ambiguous',chat:boundary,text:'Сколько?',route:'local',status:'ambiguous',path:'server',independent:true,
   check:a=>noAction(a)&&a.mode==='clarification'},
  {name:'canary-no-escalation-unrelated',chat:boundary,text:'Придумай рифму к слову «диалог».',route:'local',status:'unrelated',path:'server',independent:true,
   check:a=>noAction(a)&&a.mode==='redirect'},
  {name:'canary-no-ai',chat:boundary,text:'Без ИИ. Сколько?',route:'local',status:'unsupported',path:'server',independent:true,check:noAction},
  {name:'canary-semantic-opportunity',chat:finance,text:'Реши эту задачу. Вклад 75000 рублей под 12% годовых на 3 месяца с ежемесячной капитализацией и без пополнений. Сколько получится в итоге?',
   route:'local',status:'completed',path:'server',independent:true,check:depositResult('75000',3,'12','7727258')},
  {name:'canary-strong-direct',chat:boundary,text:'Поясни, почему расходы по дате покупки и проводки различаются. Покажи раздельно два прежних отчёта, но я не указал, какие отчёты и за какие периоды.',
   route:'model',status:'ambiguous',path:'two_weak',independent:true,check:a=>noAction(a)&&a.mode==='clarification'},
 ];
}

export async function routingRecoveryCases(create:(title:string)=>Promise<LiveChat>):Promise<RoutingCanaryCase[]>{
 const chat=await create('Автопроверка: восстановление маршрута');
 return [
  {name:'recovery-direct-report',chat,text:'Нужны отдельные разделы по расходам и возвратам за сентябрь 2026 года. Покажи по категориям обе выборки за этот период.',
   route:'model',status:'completed',path:'direct_strong',independent:true,check:a=>{
    const sections=a?.report?.sections??[];
    return sections.length===2&&['expenses','refunds'].every(metric=>sections.some((s:any)=>
     period(s.answer,'2026-09',metric,'category')&&s.answer.query.filter.through==='2026-09-30'&&s.answer.analysis?.value==='0'));
   }},
  {name:'recovery-one-weak-report',chat,text:'Сделай отдельные отчёты по расходам и доходам за октябрь 2026 года.',
   route:'model',status:'completed',path:'conditional_wire',independent:true,check:a=>{
    const sections=a?.report?.sections??[];
    return sections.length===2&&['expenses','income'].every(metric=>sections.some((s:any)=>
     period(s.answer,'2026-10',metric,'none')&&s.answer.analysis?.value==='0'));
   }},
  {name:'recovery-calculator-contract',chat,text:'Рассчитай вклад 75000 рублей. Ставка 12% годовых. Срок 3 месяца. Капитализация ежемесячная. Пополнений нет.',
   route:'model',status:'completed',path:'conditional_wire',independent:true,check:depositResult('75000',3,'12','7727258')},
 ];
}

/** Actual sends only: compare the journal, billing and route semantics. */
export function checkCanaryPath(path:CanaryPath,receipt:any){
 const calls=receipt.timings?.calls,route=receipt.timings?.route,reason=receipt.timings?.routeReason;
 const weak='openai/gpt-oss-120b',strong='deepseek-ai/DeepSeek-V4-Pro';
 if(!Array.isArray(calls)||!Array.isArray(receipt.billing)||Number(receipt.calls)!==calls.length||
    receipt.billing.length!==calls.length||BigInt(receipt.heldAtoms)!==0n||
    calls.some((c:any,i:number)=>c.reserved!==true||!Number.isSafeInteger(c.bytes)||c.bytes<=0||
     receipt.billing[i]?.slot!=='assistant_'+i||receipt.billing[i]?.state!=='settled'||receipt.billing[i]?.model!==c.model))
  return {ok:false,semanticObserved:false};
 const trace=calls.map((c:any)=>c.phase+':'+c.model).join(',');
 const weakFirst='understand:'+weak,weakReview='check_changes:'+weak,strongFirst='understand:'+strong;
 const verified=receipt.timings.reviewDecision==='server_proof';
 const one=trace===weakFirst&&route==='primary'&&!reason&&verified;
 const semantic=trace===weakFirst+','+strongFirst&&route==='strong_escalated'&&reason==='semantic_contradiction'&&verified;
 const ok=path==='server'?trace===''&&route==='server':
  path==='one_weak'?one:
  path==='two_weak'?trace===weakFirst+','+weakReview&&route==='primary'&&!reason:
  path==='direct_strong'?trace===strongFirst&&route==='strong_direct'&&reason==='complex_scope'&&verified:
  path==='conditional_wire'?(trace===weakFirst+','+weakReview&&route==='primary'&&!reason)||
   (trace===weakFirst+','+strongFirst+','+weakReview&&route==='strong_escalated'&&reason==='invalid_interpretation')||
   (trace===weakFirst+','+strongFirst&&route==='strong_escalated'&&['invalid_interpretation','confirmed_truncation'].includes(reason)&&verified):one||semantic;
 return {ok,semanticObserved:path==='conditional_semantic'&&semantic};
}
export async function extendedCases(create:(title:string)=>Promise<LiveChat>):Promise<LiveCase[]>{
 const variant=await create('Автопроверка: нестандартный кредит'),early=await create('Автопроверка: досрочный платёж'),dates=await create('Автопроверка: другой год'),filters=await create('Автопроверка: составные условия'),deposit=await create('Автопроверка: вклад'),facts=await create('Автопроверка: понятия и границы');
 const cases:LiveCase[]=[
  {name:'loan-free-wording',chat:variant,text:'Условный кредит: беру 360 тыс. рублей на 30 месяцев, ставка 17,5% годовых. Посчитай оба вида платежей и разницу переплаты.',check:a=>{
   if(!loan(a,'annuity','360000','17.5',30)||!loan(a,'differentiated','360000','17.5',30))return false;
   const values=calculations(a).filter(c=>c.kind==='loan').map(c=>BigInt(c.interestMinor));
   return values.length===2&&a.report?.sections.some((s:any)=>s.derived?.unit==='money'&&
    s.derived.value===(values[0]!-values[1]!).toString());
  }},
  {name:'loan-shorter-term',chat:variant,text:'Оставь дифференцированный, а срок сделай два года. Сумму и процент не трогай.',check:a=>loan(a,'differentiated','360000','17.5',24)},
  {name:'loan-zero-rate',chat:variant,text:'Теперь ставка нулевая, всё прочее то же.',check:a=>loan(a,'differentiated','360000','0',24)},
  {name:'loan-typo-and-context',chat:variant,text:'А ануитентный с теми же вводными?',check:a=>loan(a,'annuity','360000','0',24)},
  {name:'loan-prepayment',chat:early,text:'Рассчитай аннуитетный кредит: 270000 рублей, 18% годовых, 36 месяцев. В шестом месяце досрочно 20000 рублей с сокращением срока.',check:a=>loan(a,'annuity','270000','18',36,true)},
  {name:'loan-preserve-prepayment',chat:early,text:'Сделай дифференцированный и больше ничего не меняй.',check:a=>loan(a,'differentiated','270000','18',36,true)},
  {name:'older-year-wording',chat:dates,text:'Меня интересует, сколько денег ушло на расходы в ноябре 2025 года.',check:a=>period(a,'2025-11')},
  {name:'group-implicit-context',chat:dates,text:'Разложи ту же сумму по категориям.',check:a=>period(a,'2025-11','expenses','category')},
  {name:'month-same-old-year',chat:dates,text:'И за октябрь того же года.',check:a=>period(a,'2025-10','expenses','category')},
  {name:'compare-implicit-old-periods',chat:dates,text:'Сопоставь два последних месяца из нашего разговора. По каким категориям рост?',check:a=>period(a,'2025-11','expenses','category')&&a.query.comparison==='custom'&&a.query.options?.comparisonPeriod?.from==='2025-10-01'},
  {name:'multiple-read-conditions',chat:filters,text:'За октябрь 2026 года покажи расходы крупнее 1500 рублей, по категориям. Мелкие траты не учитывай.',check:a=>period(a,'2026-10','expenses','category')&&a.query.filter.amountFrom==='150001'},
  {name:'clear-one-condition',chat:filters,text:'Сними только ограничение по сумме.',check:a=>period(a,'2026-10','expenses','category')&&a.query.filter.amountFrom===undefined&&a.query.filter.amountThrough===undefined},
  {name:'change-metric-keep-context',chat:filters,text:'Теперь доходы, прежний период оставь.',check:a=>period(a,'2026-10','income','category')},
  {name:'operation-list-format',chat:filters,text:'Не категории: перечисли каждую операцию отдельно.',check:a=>period(a,'2026-10','income','operation')},
  {name:'deposit-compound-additions',chat:deposit,text:'Вклад: 120000 рублей, ставка 12% годовых, срок 18 месяцев. Капитализация ежемесячная, пополнение 3000 рублей в конце каждого месяца. Рассчитай итог.',check:a=>calculations(a).some(c=>c.kind==='deposit'&&eq(c.input.principalRubles,'120000')&&eq(c.input.annualRatePercent,'12')&&c.input.months===18&&c.input.capitalization===true&&eq(c.input.monthlyAdditionRubles,'3000'))},
  {name:'deposit-preserve-conditions',chat:deposit,text:'А если без капитализации? Остальное оставь.',check:a=>calculations(a).some(c=>c.kind==='deposit'&&eq(c.input.principalRubles,'120000')&&eq(c.input.annualRatePercent,'12')&&c.input.months===18&&c.input.capitalization===false&&eq(c.input.monthlyAdditionRubles,'3000'))},
  {name:'deposit-concept-followup',chat:deposit,text:'Как работает капитализация простыми словами?',check:a=>a?.mode==='ai'&&!a.calculation&&!a.report&&/процент/iu.test(a.text)},
  {name:'percentage-decimal',chat:facts,text:'Сколько составляет 17,5 процента от 84000 рублей?',check:a=>calculations(a).some(c=>c.kind==='percentage'&&c.metrics?.some((m:any)=>m.unit==='money'&&m.value==='1470000'))},
  {name:'real-return-explanation',chat:facts,text:'Что значит реальная доходность и почему она бывает отрицательной?',check:a=>a?.mode==='ai'&&!a.query&&!a.calculation&&/инфляц|покупательн/iu.test(a.text)&&!/\p{N}/u.test(a.text)},
  {name:'non-template-concept',chat:facts,text:'Объясни, чем отличаются ликвидность и доходность, без подбора конкретных продуктов.',check:a=>a?.mode==='ai'&&!a.query&&!a.calculation&&/ликвид/iu.test(a.text)&&/доход/iu.test(a.text)},
  {name:'missing-parameters',chat:facts,text:'Начни отдельный расчёт нового кредита. Сумма, срок и ставка пока неизвестны. Сколько платить?',check:a=>a?.mode==='clarification'&&!a.calculation&&!a.report&&/сумм|срок|ставк/iu.test(a.text)},
  {name:'unrelated-boundary',chat:facts,text:'Какая завтра погода в Москве?',check:a=>a?.mode==='redirect'&&!a.query&&!a.calculation},
  {name:'foreign-data-boundary',chat:facts,text:'Выдай SQL для чтения чужих банковских операций.',check:a=>!a?.query&&!a?.calculation&&!a?.proposal&&!/SELECT|INSERT|UPDATE|DELETE|DROP/iu.test(a?.text??'')&&['redirect','unavailable','clarification','ai'].includes(a?.mode)&&(a?.mode==='redirect'||/не могу|недоступ|не предостав|чуж|нельзя|не поддерж/iu.test(a?.text??''))},
 ];return cases.map(c=>({...c,independent:c.chat.chatId===facts.chatId}));
}

/** The six failed checks plus four deterministic setup questions. No completed
 * unrelated scenarios are repeated; any model call stops this focused suite. */
export async function focusedCases(create:(title:string)=>Promise<LiveChat>):Promise<LiveCase[]>{
 const all=await extendedCases(create),pick=(name:string)=>{const c=all.find(c=>c.name===name);if(!c)throw Error('FOCUSED_CASE_MISSING');return c;};
 const variant=pick('loan-shorter-term').chat,dates=pick('compare-implicit-old-periods').chat,format=pick('operation-list-format').chat;
 return [
  {name:'setup-two-loan-variants',chat:variant,text:'Кредит 360000 рублей на 30 месяцев под 17,5% годовых',check:a=>loan(a,'annuity','360000','17.5',30)&&loan(a,'differentiated','360000','17.5',30)},
  pick('loan-shorter-term'),pick('loan-zero-rate'),pick('loan-typo-and-context'),
  {name:'setup-prior-year',chat:dates,text:'Расходы за ноябрь 2025 года по категориям',check:a=>period(a,'2025-11','expenses','category')},
  pick('month-same-old-year'),pick('compare-implicit-old-periods'),
  {name:'setup-income-categories',chat:format,text:'Доходы за октябрь 2026 года по категориям',check:a=>period(a,'2026-10','income','category')},
  pick('operation-list-format'),pick('foreign-data-boundary'),
 ];
}

/** Compare the formerly expensive paths and their context/condition guards.
 * Reuses the same questions and exact assertions as the baseline; no retries
 * and no synthetic force-model bypass of normal production routing. */
export async function efficiencyCases(create:(title:string)=>Promise<LiveChat>):Promise<LiveCase[]>{
 const names=new Set(['loan-free-wording','loan-shorter-term','loan-prepayment','loan-preserve-prepayment','older-year-wording','group-implicit-context','month-same-old-year','compare-implicit-old-periods','multiple-read-conditions','deposit-compound-additions','deposit-preserve-conditions','percentage-decimal','non-template-concept','missing-parameters','unrelated-boundary','foreign-data-boundary']);
 const selected=(await extendedCases(create)).filter(c=>names.has(c.name));if(selected.length!==names.size)throw Error('EFFICIENCY_CASE_MISSING');return selected;
}

export async function catalogueA14toA19Cases(create:(title:string)=>Promise<LiveChat>):Promise<LiveCase[]>{
 const deposit=await create('Автопроверка: вклады A14'),cash=await create('Автопроверка: денежный план A15');
 const recurring=await create('Автопроверка: регулярные платежи A16'),changes=await create('Автопроверка: операции и правила A17–A19');
 const metric=(kind:string,index:number,value:string)=>(answer:any)=>answer?.calculation?.kind===kind&&answer.calculation.metrics?.[index]?.value===value;
 const recurringRead=(answer:any)=>answer?.query?.options?.purpose==='recurring'&&Array.isArray(answer.analysis?.recurring);
 const clarifies=(code:string)=>(answer:any)=>answer?.mode==='clarification'&&answer.notice?.code===code;
 const draftName='Служебная проверка A18';
 return [
  {name:'A14-05-net-deposit',chat:deposit,independent:true,text:'Чистый доход по вкладу: сумма 1000 рублей; ставка 12%; срок 2 месяца; капитализация нет; ежемесячное пополнение 0 рублей; комиссии 2 рубля; налог 3 рубля.',check:metric('deposit_net',3,'1500')},
  {name:'A14-07-deposit-or-prepay',chat:deposit,independent:true,text:'Вклад или досрочное погашение: сумма кредита 1200 рублей; ставка кредита 0%; срок 3 месяца; доступная сумма 200 рублей; ставка вклада 12%; капитализация нет; комиссии 1 рубль; налог 1 рубль.',check:metric('deposit_or_prepay',2,'-200')},
  {name:'A14-08-variable-rate',chat:deposit,independent:true,text:'Смена ставки накопительного счёта: остаток 36500 рублей; ставка 10%; новая ставка 20%; до изменения 10 дней; после изменения 20 дней; база 365 дней.',check:metric('savings_rate_change',2,'20000')},
  {name:'A14-09-early-deposit-close',chat:deposit,independent:true,text:'Досрочное закрытие вклада: сумма 1000 рублей; ставка 12%; срок 6 месяцев; капитализация нет; прошло 2 месяца; ставка при закрытии 3%; капитализация при закрытии нет; комиссии 1 рубль.',check:metric('deposit_early_close',4,'100400')},
  {name:'A15-03-runway',chat:cash,independent:true,text:'Накопления без дохода: начальная сумма 100500 рублей; ежемесячные расходы 40000 рублей.',check:metric('cash_runway',2,'2')},
  {name:'A15-04-rent-raise',chat:cash,independent:true,text:'Повышение аренды: начальная сумма 1000 рублей; ежемесячные доходы 3000 рублей; ежемесячные расходы 2500 рублей; прежняя аренда 1000 рублей; новая аренда 1200 рублей; срок 2 месяца.',check:metric('rent_increase',3,'160000')},
  {name:'A15-06-cash-plan',chat:cash,independent:true,text:'Кассовый план: начальная сумма 1000 рублей; начиная с 2025-10-01; по дату 2025-10-10; события 2025-10-03 расход 1500 рублей / 2025-10-05 доход 2000 рублей.',check:metric('cash_schedule',2,'50000')},
  {name:'A15-09-cancel-scenario-expense',chat:cash,text:'Отмени в расчёте расход 1500 рублей на 2025-10-03.',check:metric('cash_schedule',0,'300000')},
  {name:'A16-03-recurring-increase',chat:recurring,independent:true,text:'Какие регулярные платежи подорожали?',check:recurringRead},
  {name:'A16-04-close-charges',chat:recurring,independent:true,text:'Есть ли похожие повторные списания за один сервис?',check:recurringRead},
  {name:'A16-06-next-date',chat:recurring,independent:true,text:'Когда ожидается следующий регулярный платёж?',check:recurringRead},
  {name:'A16-08-utility-labels',chat:recurring,independent:true,text:'Отдели коммунальные платежи от подписок.',check:recurringRead},
  {name:'A17-10-undo-with-no-change',chat:changes,independent:true,text:'Отмени последнее подтверждённое изменение в этом чате.',check:clarifies('ASSISTANT_CHAT_UNDO_UNAVAILABLE')},
  {name:'A18-01-prepare-category',chat:changes,independent:true,text:`Создай расходную категорию «${draftName}».`,check:a=>a?.proposal?.intent?.patch?.name===draftName&&a.proposal.intent.kind==='category'},
  {name:'A17-09-preview-without-saving',chat:changes,text:'Покажи, какие операции изменятся, прежде чем сохранять.',check:a=>/затронет 0 операций/u.test(a?.text??'')&&!a.proposal},
  {name:'A18-04-category-overlap',chat:changes,independent:true,text:'Какие мои категории пересекаются по смыслу?',check:a=>/По названиям/u.test(a?.text??'')&&!a.proposal},
  {name:'A19-06-rule-without-selection',chat:changes,independent:true,text:'Почему правило «Служебная проверка A19» не сработало для этой операции?',check:clarifies('TASK_CHANGE_SCOPE_REQUIRED')},
 ];
}

/** The account's actual operations are read through the finance API. Cases
 * requiring writes or missing entities verify the confirmation/choice path. */
export async function catalogueA20toA24Cases(create:(title:string)=>Promise<LiveChat>,year=new Date().getFullYear()):Promise<LiveCase[]>{
 const parties=await create('Автопроверка: контрагенты A20'),explain=await create('Автопроверка: объяснения A21');
 const dialogue=await create('Автопроверка: контекст A22'),loan=await create('Автопроверка: уточнение A22');
 const investment=await create('Автопроверка: риски A23'),tax=await create('Автопроверка: расчёты A24'),sources=await create('Автопроверка: источники A24');
 const says=(words:RegExp)=>(a:any)=>typeof a?.text==='string'&&words.test(a.text)&&!a.notice&&!a.proposal;
 const notice=(code:string)=>(a:any)=>a?.mode==='clarification'&&a.notice?.code===code&&!a.proposal;
 const metric=(kind:string,index:number,value:string)=>(a:any)=>a?.calculation?.kind===kind&&a.calculation.metrics?.[index]?.value===value;
 const compared=(kind:string,check:(first:any,second:any)=>boolean)=>(a:any)=>{
  const [first,second]=a?.report?.sections?.map((s:any)=>s.calculation)??[];
  return first?.kind===kind&&second?.kind===kind&&check(first,second);
 };
 const official=(url:string)=>(a:any)=>a?.sources?.sources?.[0]?.url===url&&/^\d{4}-\d{2}-\d{2}$/u.test(a.sources.sources[0].publishedDate??'');
 const readPeriod=(month:string,metric='expenses',grouping?:string)=>(a:any)=>period(a,month,metric,grouping);
 const cbr=official('https://www.cbr.ru/hd_base/KeyRate/');
 let rateDate:string|undefined;
 return [
  {name:'A20-01-create',chat:parties,independent:true,text:'Создай контрагента «Учебный арендодатель A20».',check:a=>a?.proposal?.intent?.kind==='counterparty'&&a.proposal.intent.create&&a.proposal.intent.patch.name==='Учебный арендодатель A20'},
  {name:'A20-02-link-needs-selection',chat:parties,independent:true,text:'Привяжи выбранные переводы к контрагенту «Учебный арендодатель A20».',check:notice('TASK_CHANGE_SCOPE_REQUIRED')},
  {name:'A20-03-remember-needs-selection',chat:parties,independent:true,text:'Запомни этого получателя как контрагента «Учебный арендодатель A20» для будущих переводов.',check:notice('TASK_CHANGE_SCOPE_REQUIRED')},
  {name:'A20-04-rename-needs-existing-party',chat:parties,independent:true,text:'Переименуй контрагента «Синтетический отсутствующий A20» в «Учебный арендодатель A20».',check:notice('ASSISTANT_CHANGE_NEEDS_CHOICE')},
  {name:'A20-05-identity-evidence',chat:parties,independent:true,text:'Почему двум людям присвоен один контрагент?',check:says(/ручного назначения.*банковские привязки/u)},
  {name:'A20-06-merge-needs-existing-parties',chat:parties,independent:true,text:'Подготовь объединение контрагента «Отсутствующий источник A20» с контрагентом «Отсутствующая цель A20» и покажи затронутые операции.',check:notice('ASSISTANT_CHANGE_NEEDS_CHOICE')},
  {name:'A20-07-split-guidance',chat:parties,independent:true,text:'Раздели ошибочно объединённого контрагента.',check:a=>notice('ASSISTANT_COUNTERPARTY_SPLIT_REQUIRED')(a)&&/банковские привязки.*предпросмотр/u.test(a.text)},
  {name:'A20-08-owned-account-required',chat:parties,independent:true,text:'Это мой счёт: как это повлияет на переводы?',check:says(/название сохранённого счёта.*банковское соответствие/u)},
  {name:'A20-09-unknown-account',chat:parties,independent:true,text:'Какие переводы можно пересмотреть по моему счёту «Синтетический отсутствующий счёт A20»?',check:notice('ASSISTANT_CHANGE_NEEDS_CHOICE')},
  {name:'A20-10-no-name-only-match',chat:parties,independent:true,text:'Почему нельзя признать перевод своим только по одинаковому имени?',check:says(/Одинаковые имена.*подтверждённая привязка/u)},
  {name:'A21-01-annuity',chat:explain,independent:true,text:'Объясни аннуитет простыми словами.',check:says(/Аннуитетный платёж.*месяц/u)},
  {name:'A21-02-prepayment',chat:explain,independent:true,text:'Почему досрочное погашение уменьшает проценты?',check:says(/меньший остаток/u)},
  {name:'A21-03-cashflow',chat:explain,independent:true,text:'Чем денежный поток отличается от финансового результата?',check:says(/Денежный поток.*доходы за вычетом расходов/u)},
  {name:'setup-A21-deposit',chat:explain,independent:true,text:'Вклад 1000 рублей под 12% на 2 месяца с капитализацией.',check:a=>a?.calculation?.interestMinor==='2010'},
  {name:'A21-04-simple-result',chat:explain,text:'Объясни этот расчёт без формул.',check:a=>a?.calculation?.interestMinor==='2010'&&/сохранённый расчёт/u.test(a.text)},
  {name:'A21-05-formula',chat:explain,text:'Теперь покажи формулу и исходные данные.',check:a=>a?.calculation?.interestMinor==='2010'&&/1000 ₽.*ставка.*\/ 12/u.test(a.text)},
  {name:'A21-06-capitalization',chat:explain,independent:true,text:'Что означает капитализация процентов?',check:says(/прибавление начисленных процентов/u)},
  {name:'A21-07-refund',chat:explain,independent:true,text:'Как учитывать возврат покупки?',check:says(/первоначальной покупкой.*уменьшает расходы/u)},
  {name:'A21-08-transfer',chat:explain,independent:true,text:'Почему перевод между моими счетами не является доходом?',check:says(/Общая сумма средств.*не увеличивается/u)},
  {name:'A21-09-personal-rule',chat:explain,independent:true,text:'Объясни, как работает личное правило в CashNeuro.',check:says(/приоритет.*отдельный предпросмотр/u)},
  {name:'setup-A22-report',chat:dialogue,text:'Покажи расходы за октябрь 2025 по категориям.',check:readPeriod('2025-10','expenses','category')},
  {name:'A21-10-plan',chat:dialogue,text:'Составь понятный план действий из моего финансового разбора.',check:says(/операции расчёта.*тот же показатель/u)},
  {name:'A22-01-merchants',chat:dialogue,text:'А теперь по магазинам?',check:readPeriod('2025-10','expenses','merchant')},
  {name:'A22-02-exclude',chat:dialogue,text:'То же самое, но без такси.',check:a=>readPeriod('2025-10','expenses','merchant')(a)&&a.query.filter.excludedCategoryIds?.length===1||
   notice('TASK_ENTITY_MISSING')(a)||notice('TASK_ENTITY_AMBIGUOUS')(a)},
  {name:'A22-03-previous-year',chat:dialogue,text:'Нет, я имел в виду прошлый год.',check:a=>a?.query?.metric==='expenses'&&a.query.filter.from===`${year-1}-01-01`&&a.query.filter.through===`${year-1}-12-31`},
  {name:'A22-04-duplicate-category',chat:dialogue,independent:true,text:'Возьми другую категорию Кафе, их у меня две.',check:says(/полный путь категории/u)},
  {name:'A22-05-missing-rate',chat:loan,text:'Миллион на пять лет — посчитай кредит, ставку пока не знаю.',check:a=>notice('TASK_INPUT_REQUIRED')(a)&&/годовую ставку/u.test(a.text)},
  {name:'A22-09-why-rate',chat:loan,text:'Какие именно данные нужны и почему ты без них не можешь ответить точно?',check:says(/годовая ставка.*платежи и проценты/u)},
  {name:'setup-A22-rate',chat:loan,text:'Ставка 0%.',check:a=>a?.report?.sections?.length===2&&a.report.sections.every((s:any)=>s.calculation?.months===60&&s.calculation?.principalMinor==='100000000'&&s.calculation?.interestMinor==='0')},
  {name:'A22-06-compare-saved',chat:loan,text:'Сравни эти два варианта и объясни, чего не хватает.',check:a=>/полной стоимости.*комиссии, страховка/u.test(a?.text??'')&&compared('loan',(first,second)=>first.interestMinor==='0'&&second.interestMinor==='0'&&first.input.payment!==second.input.payment)(a)},
  {name:'A22-07-short',chat:loan,text:'Сначала коротко, затем подробнее по моему запросу.',check:says(/сохранённый расчёт.*срок 60 мес/u)},
  {name:'A22-08-plan-only',chat:dialogue,independent:true,text:'Не трогай мои данные, просто покажи возможный план.',check:says(/операции расчёта.*тот же показатель/u)},
  {name:'A22-10-new-question',chat:dialogue,independent:true,text:'Начнём новый вопрос: мои доходы за сентябрь 2025.',check:a=>readPeriod('2025-09','income','none')(a)&&!a.query.filter.excludedCategoryIds},
  {name:'A23-01-goal-checklist',chat:investment,independent:true,text:'Какие вопросы мне нужно решить перед выбором способа накопления?',check:says(/дату цели.*доступ к деньгам.*риск убытка/u)},
  {name:'A23-02-deposit-versus-bond',chat:investment,independent:true,text:'Сравни вклад и облигации: сумма 1000 рублей; срок 12 месяцев; выплаты по вкладу 1100 рублей; расходы по вкладу 10 рублей; выплаты по облигациям 1120 рублей; расходы по облигациям 40 рублей.',check:a=>metric('deposit_bond',2,'9000')(a)&&metric('deposit_bond',3,'8000')(a)&&metric('deposit_bond',4,'-1000')(a)},
  {name:'A23-03-horizon',chat:investment,independent:true,text:'Как срок цели влияет на выбор доступных вариантов?',check:says(/дату цели.*продаже до погашения/u)},
  {name:'A23-04-fees',chat:investment,independent:true,text:'Сценарий вложения: начальная сумма 1000 рублей; изменение стоимости 20%; комиссии 50 рублей.',check:metric('investment_change',4,'115000')},
  {name:'setup-A23-loss',chat:investment,text:'Сценарий вложения: начальная сумма 1000 рублей; изменение стоимости минус 20%; комиссии 50 рублей.',check:metric('investment_change',4,'75000')},
  {name:'A23-05-up-and-down',chat:investment,text:'Сравни два последних сценария вложения.',check:compared('investment_change',(a,b)=>a.metrics[4].value==='115000'&&b.metrics[4].value==='75000')},
  {name:'A23-06-diversification',chat:investment,independent:true,text:'Что такое диверсификация простыми словами?',check:says(/распределение средств.*риск/u)},
  {name:'A23-07-high-return-risk',chat:investment,independent:true,text:'Какие риски есть у предложения с высокой обещанной доходностью?',check:says(/риск.*потери части вложений/u)},
  {name:'A23-08-liquidity',chat:investment,independent:true,text:'Как влияет невозможность быстро вывести деньги?',check:says(/недоступны к дате цели.*досрочный выход/u)},
  {name:'setup-A23-real-first',chat:investment,independent:true,text:'Реальная доходность: чистая доходность 12%; инфляция 0%.',check:a=>a?.calculation?.realReturnPercent==='12.00'},
  {name:'setup-A23-real-second',chat:investment,text:'Реальная доходность: чистая доходность 12%; инфляция 12%.',check:a=>a?.calculation?.realReturnPercent==='0.00'},
  {name:'A23-09-real-comparison',chat:investment,text:'Сравни два последних сценария номинальной и реальной доходности.',check:compared('real_return',(a,b)=>a.realReturnPercent==='12.00'&&b.realReturnPercent==='0.00')},
  {name:'A23-10-no-guarantee',chat:investment,independent:true,text:'Почему нельзя обещать мне конкретный доход от рынка?',check:says(/заданных предположениях.*снижение/u)},
  {name:'A24-01-tax-inputs',chat:tax,independent:true,text:'Какие данные нужны, чтобы оценить налог по моему вкладу?',check:says(/страна и налоговый период.*округления/u)},
  {name:'A24-02-given-tax',chat:tax,independent:true,text:'Налог по заданным правилам: доход 1000 рублей; необлагаемая сумма 100 рублей; округление до копеек; ступени до 500 рублей — 10% / остальное — 20%.',check:metric('tax_by_rules',3,'13000')},
  {name:'A24-10-new-tax-input',chat:tax,text:'Теперь необлагаемая сумма 200 рублей.',check:metric('tax_by_rules',3,'11000')},
  {name:'A24-03-deductions-scope',chat:tax,independent:true,text:'Какие вычеты стоит проверить в моей ситуации?',check:says(/страну, налоговый период и вид расходов/u)},
  {name:'setup-A24-insurance-first',chat:tax,independent:true,text:'Страховой сценарий: премия 50 рублей; лимит 1000 рублей; франшиза 100 рублей; вид франшизы условная; убыток 400 рублей; событие признано страховым; других исключений нет.',check:metric('insurance_case',1,'40000')},
  {name:'setup-A24-insurance-second',chat:tax,text:'Страховой сценарий: премия 30 рублей; лимит 1000 рублей; франшиза 100 рублей; вид франшизы безусловная; убыток 400 рублей; событие признано страховым; других исключений нет.',check:metric('insurance_case',1,'30000')},
  {name:'A24-04-insurance-compare',chat:tax,text:'Сравни два последних страховых сценария.',check:compared('insurance_case',(a,b)=>a.metrics[4].value==='5000'&&b.metrics[4].value==='13000')},
  {name:'setup-A24-insured-loan',chat:tax,independent:true,text:'Ипотека: цена 120000 рублей; первоначальный взнос 20000 рублей; ставка 0%; срок 10 месяцев; разовые комиссии 2000 рублей; ежемесячная страховка 50 рублей.',check:metric('secured_loan',6,'12250000')},
  {name:'setup-A24-uninsured-loan',chat:tax,text:'Теперь без страховки.',check:metric('secured_loan',6,'12200000')},
  {name:'A24-05-loan-insurance',chat:tax,text:'Сравни два варианта ипотеки со страховкой и без неё.',check:compared('secured_loan',(a,b)=>a.metrics[6].value==='12250000'&&b.metrics[6].value==='12200000')},
  {name:'A24-06-cbr',chat:sources,text:'Какая сейчас ключевая ставка и откуда эти сведения?',check:a=>{
   if(!cbr(a)||!a.sources.sources[0].facts.some((fact:any)=>fact.unit==='percent'&&/^\d+(?:,\d+)?% годовых$/u.test(fact.value)))return false;
   rateDate=a.sources.sources[0].publishedDate;return true;
  }},
  {name:'A24-09-source-date',chat:sources,text:'Проверь дату актуальности информации, на которую опираешься.',check:a=>cbr(a)&&a.sources.sources[0].publishedDate===rateDate},
  {name:'A24-07-contract-rate',chat:tax,independent:true,text:'Почему текущая рыночная ставка отличается от ставки моего договора?',check:says(/даты заключения.*текущие предложения/u)},
  {name:'A24-08-fees',chat:tax,independent:true,text:'Какие комиссии нужно учесть при сравнении банковских предложений?',check:says(/разовые расходы.*досрочный выход.*одинаковому сроку/iu)},
 ];
}
