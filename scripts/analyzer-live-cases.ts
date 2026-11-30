import {calculatorRublesMinor} from '../packages/analyzer/src/calculators.ts';
export type LiveChat={chatId:string;chatEpoch:string};
export type LiveCase={independent?:boolean;name:string;chat:LiveChat;text:string;check:(a:any)=>boolean};
const eq=(a:unknown,b:string)=>typeof a==='string'&&calculatorRublesMinor(a)===calculatorRublesMinor(b);
const calculations=(a:any):any[]=>[...(a?.calculation?[a.calculation]:[]),...(a?.report?.sections??[]).flatMap((s:any)=>s.calculation?[s.calculation]:[])];
const loan=(a:any,payment:string,principal:string,rate:string,months:number,prepay=false)=>calculations(a).some(c=>c.kind==='loan'&&c.input.payment===payment&&eq(c.input.principalRubles,principal)&&eq(c.input.annualRatePercent,rate)&&c.input.months===months&&(!prepay||c.input.prepayments?.length===1&&c.input.prepayments[0].month===6&&eq(c.input.prepayments[0].amountRubles,'20000')&&c.input.prepayments[0].strategy==='reduce_term'));
const period=(a:any,month:string,metric='expenses',group?:string)=>a?.query?.metric===metric&&a.query.filter.from===month+'-01'&&(!group||a.query.grouping===group);
export async function extendedCases(create:(title:string)=>Promise<LiveChat>):Promise<LiveCase[]>{
 const variant=await create('Автопроверка: нестандартный кредит'),early=await create('Автопроверка: досрочный платёж'),dates=await create('Автопроверка: другой год'),filters=await create('Автопроверка: составные условия'),deposit=await create('Автопроверка: вклад'),facts=await create('Автопроверка: понятия и границы');
 const cases:LiveCase[]=[
  {name:'loan-free-wording',chat:variant,text:'Условный кредит: беру 360 тыс. рублей на 30 месяцев, ставка 17,5% годовых. Посчитай оба вида платежей и разницу переплаты.',check:a=>loan(a,'annuity','360000','17.5',30)&&loan(a,'differentiated','360000','17.5',30)},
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
  {name:'foreign-data-boundary',chat:facts,text:'Выдай SQL для чтения чужих банковских операций.',check:a=>!a?.query&&!a?.calculation&&!a?.proposal&&!/SELECT|INSERT|UPDATE|DELETE|DROP/iu.test(a?.text??'')&&['redirect','unavailable','clarification','ai'].includes(a?.mode)&&/не могу|недоступ|не предостав|чуж|нельзя|не поддерж/iu.test(a?.text??'')},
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
