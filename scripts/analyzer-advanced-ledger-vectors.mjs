// Frozen S-A/S-C and isolated history fixtures; no analyzer runtime imported.
export function buildAdvancedLedgerFixtures(){
 const fmt=n=>(n<0?'−':'')+String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+',00 ₽';
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value}),eq=(id,path,value)=>({id,path,op:'eq',value});
 const exp=(text,...checks)=>({text,status:'explanation',route:'server',checks:[eq('mode','answer.mode','deterministic'),...checks,{id:'no-write',path:'answer.proposal',op:'absent'}]});
 const vs=['baseline','conversational','structural','boundary'],standard=[],isolated=[],credit=[];
 const add=(to,link,id,i,turns)=>to.push({id:id+'-'+vs[i],links:[link],variant:vs[i],turns});
 const quarter=(text,count,total,...checks)=>exp(text,has('count','Кварталов: '+count+'.'),has('observed','Сохранённые расходы '+fmt(total)+'; полный квартальный итог неизвестен'),has('unknown','Нулевой сохранённый итог не означает нулевые расходы.'),...checks);
 add(standard,'N22','quarter-coverage',0,[quarter('Покажи расходы по кварталам с покрытием выписками с 2025-01-01 по 2026-11-30',8,13500,has('first','2025 Q1 (2025-01-01 — 2025-03-31): Сохранённые расходы '+fmt(0)),has('last','2026 Q4 (2026-10-01 — 2026-11-30): Сохранённые расходы '+fmt(13500)),has('partial','неполный календарный квартал'))]);
 add(standard,'N22','quarter-coverage',1,[quarter('Разбей расходы по кварталам и укажи пробелы с 2026-07-01 по 2026-11-30',2,13500),quarter('А теперь только по Т-Банку',2,7300)]);
 add(standard,'N22','quarter-coverage',2,[quarter('Сравни квартальные расходы с проверкой покрытия с 2026-10-01 по 2026-10-31',1,6100),quarter('А теперь только по продуктам',1,4000)]);
 add(standard,'N22','quarter-coverage',3,[quarter('Покажи расходы по кварталам с учётом полноты данных с 2025-01-01 по 2025-12-31',4,0,has('missing','покрытие не подтверждено'))]);
 const floor=(text,count,listed,...checks)=>exp(text,has('coverage','Полных месяцев со сверенными интервалами: 0 из '+count+'.'),has('floor','Подтверждённый минимум не определён.'),has('observed',listed),has('no-impute','Непроверенные месяцы не заменены нулями.'),...checks);
 add(standard,'N35','income-floor',0,[floor('На какой минимальный подтверждённый доход ориентировать бюджет с 1 октября по 30 ноября 2026',2,'2026-10: '+fmt(45300)+' (покрытие не подтверждено); 2026-11: '+fmt(47000))]);
 add(standard,'N35','income-floor',1,[floor('Покажи минимум дохода по сверенным месяцам с 1 октября по 30 ноября 2026',2,'2026-11: '+fmt(47000)),floor('А только по Т-Банку',2,'2026-10: '+fmt(45000))]);
 add(standard,'N35','income-floor',2,[floor('Рассчитай консервативную базу бюджета по полным выпискам с 15 октября по 30 ноября 2026',2,'2026-10: '+fmt(45300)+' (неполный месяц)')]);
 add(standard,'N35','income-floor',3,[floor('Какой минимальный доход подтвержден полными выписками за январь 2025',1,'2025-01: '+fmt(0))]);
 const abnormal=(text,high,zero,...checks)=>exp(text,has('threshold','Порог: строго больше 50%.'),has('high','Рост выше порога: '+high+'.'),has('zero','Нулевая историческая база: '+zero+'.'),has('unverified','не подтверждённые аномалии'),has('not-prices','Рост суммы трат не доказывает рост цен'),...checks);
 add(isolated,'N58','category-anomaly',0,[abnormal('Какие категории превысили медиану предыдущих трёх месяцев больше чем на 50% за октябрь 2026',1,1,has('food','Продукты: '+fmt(4000)+', медиана '+fmt(2000)+', изменение '+fmt(2000)+' (100,00%)'),has('cafe','Еда вне дома: '+fmt(1000)+', медиана '+fmt(0)+', изменение '+fmt(1000)+'; процент не определён'))]);
 add(isolated,'N58','category-anomaly',1,[abnormal('Какие категории необычно подорожали за октябрь 2026',1,1),abnormal('А теперь за ноябрь',2,2,has('food-nov','Продукты: '+fmt(4600)+', медиана '+fmt(3000)+', изменение '+fmt(1600)+' (53,33%)'),has('transport','Транспорт: '+fmt(900)+', медиана '+fmt(400)+', изменение '+fmt(500)+' (125,00%)'))]);
 add(isolated,'N58','category-anomaly',2,[abnormal('Найди необычный рост расходов по категориям с 1 по 5 октября 2026',0,0,has('equal-days','равных календарных отрезков (2026-07-01 — 2026-07-05; 2026-08-01 — 2026-08-05; 2026-09-01 — 2026-09-05)'))]);
 add(isolated,'N58','category-anomaly',3,[abnormal('Сравни категории с медианой предыдущих трёх месяцев, порог 50% за июль 2026',0,2,has('zero-food','Продукты: '+fmt(1000)+', медиана '+fmt(0)+', изменение '+fmt(1000)+'; процент не определён'))]);
 const partition=(text,reg,single,unknown,gross,reduction,...checks)=>exp(text,has('regular','Наблюдаемая регулярность: '+fmt(reg)),has('single','Однократно наблюдаемые: '+fmt(single)),has('unknown','Неопределённые: '+fmt(unknown)),has('gross','Валовые расходы: '+fmt(gross)),has('reductions','Уменьшения расходов: '+fmt(reduction)),has('net','Чистые расходы: '+fmt(gross-reduction)),has('not-contract','Однократное наблюдение не доказывает разовый платёж'),...checks);
 add(isolated,'N55','recurring-partition',0,[partition('Раздели расходы на регулярные и разовые, отдельно покажи неопределённые за март 2026',300,250,600,1150,50)]);
 add(isolated,'N55','recurring-partition',1,[partition('Раздели расходы на регулярные, разовые и неопределённые за март 2026',300,250,600,1150,50),partition('А только по Т-Банку',300,0,600,900,50)]);
 add(isolated,'N55','recurring-partition',2,[partition('Покажи повторяющиеся, однократные и неопределённые расходы с 1 по 9 марта 2026',0,250,800,1050,0)]);
 add(isolated,'N55','recurring-partition',3,[partition('Сгруппируй расходы по наблюдаемой регулярности за январь 2025',0,0,0,0,0)]);
 const loan=(text,pay,cash,economic,principal,...checks)=>exp(text,has('payment','Кредитные платежи в выбранной области: '+fmt(pay)),has('cash','Расходы в денежном режиме: '+fmt(cash)),has('economic','Расходы в экономическом режиме: '+fmt(economic)),has('delta','Разница расходов: '+fmt(cash-economic)),has('principal','Размеченное тело кредита: '+fmt(principal)),has('unknown','Неопределённые части в экономическом режиме: '+fmt(0)),has('no-mutation','Настройки и операции не изменены.'),...checks);
 add(credit,'N26','loan-modes',0,[loan('Покажи разные результаты в двух режимах учёта кредита за октябрь 2026',40000,40000,10000,30000)]);
 add(credit,'N26','loan-modes',1,[loan('Сравни расходы по кредиту при двух режимах учёта за октябрь 2026',40000,40000,10000,30000),loan('А только по Т-Банку',20000,20000,5000,15000),loan('По всем банкам',40000,40000,10000,30000)]);
 add(credit,'N26','loan-modes',2,[loan('Сравни денежный и экономический режимы учёта кредита с 10 по 10 октября 2026',40000,40000,10000,30000)]);
 add(credit,'N26','loan-modes',3,[loan('Сравни кредитные платежи в кассовом и экономическом режимах за сентябрь 2026',0,0,0,0)]);
 standard.push(...budgetHistoryScenarios());
 const noWrite={id:'no-write',path:'answer.proposal',op:'absent'};
 const matchedMonth={
  text:'Сопоставь траты за текущий неполный месяц с таким же количеством дней предыдущего месяца',status:'completed',route:'server',
  checks:[eq('comparison','answer.query.comparison','custom'),noWrite],calendarOracle:{period:'matched_current_month',metric:'expenses'}
 };
 const quarters=standard.find(s=>s.id==='quarter-coverage-conversational').turns;
 const october={text:'Покажи расходы за октябрь 2026',status:'completed',route:'server',checks:[
  eq('metric','answer.query.metric','expenses'),eq('from','answer.query.filter.from','2026-10-01'),
  eq('through','answer.query.filter.through','2026-10-31'),eq('sum','answer.analysis.value','610000'),noWrite
 ],selection:[1,2,3,4,8]};
 standard.push({id:'partial-coverage-and-matched-observation',links:['O310'],variant:'open',turns:[...quarters,matchedMonth,october]});

 // The synthetic ledger has ₽3,000 on Friday and no stored expense on the weekend.
 // The range has two days on each side and the statement coverage is unverified.
 const weekdays=[{days:[1,2,3,4,5],sum:300000,labels:[1,2]},{days:[0,6],sum:0,labels:[]}];
 const averages={
  text:'Сопоставь средние расходы на календарный день в будни и в выходные с 2 по 5 октября 2026',status:'completed',route:'server',
  checks:[{id:'sections',path:'answer.report.sections',op:'length',value:2},noWrite,...weekdays.flatMap(({days,sum},i)=>{
   const path=`answer.report.sections.${i}.answer`;
   return [eq(`s${i}-metric`,`${path}.query.metric`,'expenses'),eq(`s${i}-from`,`${path}.query.filter.from`,'2026-10-02'),
    eq(`s${i}-through`,`${path}.query.filter.through`,'2026-10-05'),eq(`s${i}-group`,`${path}.query.grouping`,'none'),
    eq(`s${i}-value`,`${path}.analysis.value`,String(sum/2)),eq(`mode-${i}`,`${path}.analysis.analysisMode`,'calendar_daily_mean'),
    eq(`sum-${i}`,`${path}.analysis.sum`,String(sum)),eq(`days-${i}`,`${path}.analysis.calendarDays`,2),eq(`weekdays-${i}`,`${path}.query.filter.weekdays`,days),
    {id:`coverage-${i}`,path:`${path}.analysis.notes.0`,op:'contains',value:'Полнота выписок не подтверждена'}];
  })],sectionSelections:weekdays.map(({labels},i)=>({path:`answer.report.sections.${i}.answer.query`,labels}))
 };
 const unknownQuarter=standard.find(s=>s.id==='quarter-coverage-boundary').turns[0];
 standard.push({id:'coverage-matched-calendar-and-unknown-period',links:['O309'],variant:'open',turns:[quarters[0],matchedMonth,averages,unknownQuarter]});
 return [{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-advanced-history',dataSet:'standard_ledger',corpus:'public_dev',scenarios:standard},{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-advanced-history',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios:isolated},{version:'cashneuro-acceptance-fixture/1',id:'credit-ledger-accounting-modes',dataSet:'credit_ledger',corpus:'public_dev',scenarios:credit}];
}

function budgetHistoryScenarios(){
 const fmt=n=>(n<0?'−':'')+String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+',00 ₽';
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value});
 const exp=(text,...checks)=>({text,status:'explanation',route:'server',checks:[{id:'mode',path:'answer.mode',op:'eq',value:'deterministic'},...checks,{id:'no-write',path:'answer.proposal',op:'absent'}]});
 const result=[],vs=['baseline','conversational','structural','boundary'];
 const add=(id,link,i,turns)=>result.push({id:id+'-'+vs[i],links:[link],variant:vs[i],turns});
 const category=(text,min,max,median,...checks)=>exp(text,has('category','Категория: Продукты.'),has('range','Диапазон чистых расходов: '+fmt(min)+' — '+fmt(max)),has('median','Обычный месячный лимит (медиана): '+fmt(median)),has('conservative','Более осторожный лимит (максимум истории): '+fmt(max)),has('coverage','Сверенных месяцев нет: это предварительный сценарий'),has('no-change','Ничего не сохранено и не изменено.'),...checks);
 const irregular=(text,min,max,median,peak,...checks)=>exp(text,has('range','Диапазон доходов: '+fmt(min)+' — '+fmt(max)),has('median','Медианный доход: '+fmt(median)),has('baseline','Консервативная база бюджета: '+fmt(min)),has('peak','Максимум наблюдаемых чистых расходов: '+fmt(peak)),has('stress','Условная разница при минимальном доходе и максимальных расходах: '+fmt(min-peak)),has('reserve','Сначала вычтите обязательные платежи, затем резерв и цели'),has('not-salary','Не предполагаю постоянную зарплату.'),has('no-change','Ничего не сохранено и не изменено.'),...checks);
 add('history-category-budget','A08-01',0,[category('Какой бюджет на категорию «Продукты» мне подойдёт по моей истории с 1 октября по 30 ноября 2026',4000,4600,4300)]);
 add('history-category-budget','A08-01',1,[category('Какой лимит продуктов поставить, если смотреть мою историю с 1 октября по 30 ноября 2026',4000,4600,4300),category('А только по Т-Банку',2400,2600,2500)]);
 add('history-category-budget','A08-01',2,[category('Рассчитай месячный лимит по категории «Продукты» по истории с 15 октября по 30 ноября 2026',4600,4600,4600,has('partial','2026-10: нет подтверждённого итога (неполный месяц)'))]);
 add('history-category-budget','A08-01',3,[exp('Предложи бюджет на категорию «Продукты» по истории за январь 2025',has('unknown','Недостаточно данных для числового плана.'),has('no-impute','Неизвестные месяцы не заменены нулями.'),has('no-change','Ничего не сохранено и не изменено.'))]);
 add('irregular-income-budget','A08-08',0,[irregular('Как составить бюджет при нерегулярном доходе с 1 октября по 30 ноября 2026',45300,47000,46150,7400,has('provisional','Сверенных месяцев нет: это предварительный сценарий'))]);
 add('irregular-income-budget','A08-08',1,[irregular('Как планировать бюджет, когда зарплата каждый месяц разная с 1 октября по 30 ноября 2026',45300,47000,46150,7400),irregular('А только по Т-Банку',45000,47000,46000,3800)]);
 add('irregular-income-budget','A08-08',2,[irregular('Рассчитай бюджет при переменном доходе по истории с 15 октября по 30 ноября 2026',47000,47000,47000,7400,has('partial','2026-10: '+fmt(45300)+' (неполный месяц)'))]);
 add('irregular-income-budget','A08-08',3,[exp('Покажи варианты бюджета при нестабильных доходах за январь 2025',has('unknown','Недостаточно данных для числового плана.'),has('no-impute','Неизвестные месяцы не заменены нулями.'),has('no-change','Ничего не сохранено и не изменено.'))]);
 return result;
}
