import {readFile} from 'node:fs/promises';
// Independent expectations use the published synthetic ledger and previously reviewed oracles, never production calculator results.
function build(sources){
 const eq=(id,path,value)=>({id,path,op:"eq",value}),contains=(id,path,value)=>({id,path,op:"contains",value}),abs=(id,path)=>({id,path,op:"absent"}),len=(id,path,value)=>({id,path,op:"length",value});
 const no=()=>abs("no-write","answer.proposal");
 const turn=(text,checks,extra={},status="completed")=>({text,status,route:"server",checks:[...checks,no()],...extra});
 const read=(text,metric,from,through,value,selection,extra=[])=>turn(text,[eq("metric","answer.query.metric",metric),eq("from","answer.query.filter.from",from),eq("through","answer.query.filter.through",through),eq("sum","answer.analysis.value",String(value)),...extra],{selection});
 const oct=(q,m,v,sel,e=[])=>read(q,m,"2026-10-01","2026-10-31",v,sel,e);
 const nov=(q,m,v,sel,e=[])=>read(q,m,"2026-11-01","2026-11-30",v,sel,e);
 const flow=(q,direction)=>oct(q,"turnover",direction==="out"?1110000:5030000,direction==="out"?[1,2,3,4,6,8]:[5,7,9],[eq("sign","answer.query.filter."+(direction==="out"?"amountThrough":"amountFrom"),direction==="out"?"-1":"1"),eq("basis","answer.query.filter.amountBasis","signed_operation")]);
 const scenario=(id,links,turns)=>({id,links,variant:"open",turns});
 const fixture=(id,dataSet,scenarios,execution)=>({version:"cashneuro-acceptance-fixture/1",id,dataSet,corpus:"public_dev",...(execution?{execution}:{}),scenarios});
 const copy=x=>JSON.parse(JSON.stringify(x));
 const get=(id,sid)=>{const s=sources[id].scenarios.find(x=>x.id===sid);if(!s)throw Error(id+"/"+sid);return copy(s.turns);};
 const rename=(t,text)=>({...copy(t),text});
 const section=(i,metric,from,through,value)=>[eq("metric-"+i,`answer.report.sections.${i}.answer.query.metric`,metric),eq("from-"+i,`answer.report.sections.${i}.answer.query.filter.from`,from),eq("through-"+i,`answer.report.sections.${i}.answer.query.filter.through`,through),eq("sum-"+i,`answer.report.sections.${i}.answer.analysis.value`,String(value))];
 const sectionSel=(i,labels)=>({path:`answer.report.sections.${i}.answer.query`,labels});
 const standard=[
 scenario("debits-own-transfer-expense-distinction",["X04","X05"],[
 flow("Покажи все списания за октябрь 2026","out"),
 turn("Покажи все списания с переводами, но без своих переводов за октябрь 2026",[len("sections","answer.report.sections",3),...section(0,"turnover","2026-10-01","2026-10-31",1110000),...section(1,"own_transfers","2026-10-01","2026-10-31",500000),eq("net","answer.report.sections.2.derived.value","610000")],{sectionSelections:[sectionSel(0,[1,2,3,4,6,8]),sectionSel(1,[6])]}),
 oct("Покажи расходы за октябрь 2026","expenses",610000,[1,2,3,4,8])]),
 scenario("credits-and-income-distinction",["X06"],[flow("Покажи все поступления за октябрь 2026","in"),oct("Покажи доходы за октябрь 2026","income",4530000,[5,9]),oct("Посчитай доходы минус расходы за октябрь 2026","difference",3920000,[1,2,3,4,5,8,9])]),
 scenario("refund-cross-period-reconciliation",["X07"],[oct("Покажи расходы за октябрь 2026","expenses",610000,[1,2,3,4,8]),nov("Покажи валовые расходы за ноябрь 2026","gross_expenses",780000,[10,11,12,15,16,17]),nov("Покажи возвраты за ноябрь 2026","refunds",40000,[13]),nov("Покажи расходы за ноябрь 2026","expenses",740000,[10,11,12,13,15,16,17]),read("Покажи расходы с 1 октября по 30 ноября 2026","expenses","2026-10-01","2026-11-30",1350000,[1,2,3,4,8,10,11,12,13,15,16,17])]),
 scenario("rank-share-denominator-change",["X11"],[2,3].map(n=>{const values=n===2?[400000,100000]:[400000,100000,60000];const subtotal=values.reduce((a,b)=>a+b,0);return oct(`Какая доля расходов приходится на ${n} крупнейшие категории за октябрь 2026`,"expenses",610000,[1,2,3,4,8],[eq("top","answer.analysis.categoryShare.count",n),eq("top-sum","answer.analysis.categoryShare.topMinor",String(subtotal)),eq("total","answer.analysis.categoryShare.totalMinor","610000"),eq("share","answer.analysis.categoryShare.percentageBps",String(Math.round(subtotal*10000/610000))),{id:"groups",path:"answer.result.points",op:"point_values",value:{metric:"expenses",values:values.map(String)}}]);})),
 scenario("frequency-decomposition-scope",["X12"],[rename(get("standard-ledger-purchase-context","frequency-retains-scope")[0],"Разложи изменение расходов на покупки на частоту и средний чек за октябрь 2026 и за ноябрь 2026"),...get("standard-ledger-purchase-context","frequency-retains-scope").slice(1)]),
 scenario("matched-current-month-days",["X14"],[rename(get("standard-ledger-analytical-comparison","matched-calendar-month-baseline")[0],"Сопоставь траты за текущий неполный месяц с таким же количеством дней предыдущего месяца"),oct("Покажи расходы за октябрь 2026","expenses",610000,[1,2,3,4,8])]),
 scenario("uncategorized-included-uncertain-separate",["X23"],[nov("Покажи расходы без категории за ноябрь 2026","expenses",20000,[17]),nov("Покажи расходы за ноябрь 2026","expenses",740000,[10,11,12,13,15,16,17]),read("Покажи неопределённые суммы за декабрь 2026","unresolved","2026-12-01","2026-12-31",70000,[20])]),
 scenario("balance-is-not-income-minus-expenses",["X30"],[turn("Сколько реально денег на всех моих счетах?",[contains("missing","answer.text","подтверждённый остаток"),contains("not-balance","answer.text","Разница доходов и расходов не является остатком"),abs("calc","answer.calculation"),abs("query","answer.query")],{},"explanation"),oct("Посчитай доходы минус расходы за октябрь 2026","difference",3920000,[1,2,3,4,5,8,9]),turn("Сколько осталось по бюджету «Продукты 10.2026» на 2026-10-31?",[eq("remaining","answer.report.sections.0.budgets.items.0.indicator.remainingMinor","100000"),eq("used","answer.report.sections.0.budgets.items.0.indicator.usedMinor","400000"),eq("limit","answer.report.sections.0.budgets.items.0.indicator.limitMinor","500000")])]),
 scenario("filter-new-task-no-leak",["X41"],[oct("Покажи расходы за октябрь 2026","expenses",610000,[1,2,3,4,8]),oct("То же самое, но без Такси","expenses",550000,[1,3,4,8]),nov("А теперь за ноябрь","expenses",650000,[10,12,13,15,16,17]),read("Начнём новый вопрос: мои доходы за 2026 год","income","2026-01-01","2026-12-31",9230000,[5,9,14])]),
 scenario("local-only-continuation",["X49"],[oct("Без ИИ. Сколько я потратил за октябрь 2026?","expenses",610000,[1,2,3,4,8]),nov("Без ИИ. А за ноябрь?","expenses",740000,[10,11,12,13,15,16,17])])
 ];

 standard.push(scenario("operation-posting-role-independence",["X15"],[
  turn("Покажи покупки за октябрь 2026, проведенные банком за ноябрь 2026",[eq("metric","answer.query.metric","operation_count"),eq("kind","answer.query.filter.kind","purchase"),eq("from","answer.query.filter.from","2026-10-01"),eq("through","answer.query.filter.through","2026-10-31"),eq("posted-from","answer.query.filter.postedFrom","2026-11-01"),eq("posted-through","answer.query.filter.postedThrough","2026-11-30"),eq("count","answer.analysis.value","0")],{selection:[]}),
  oct("Покажи расходы за октябрь 2026","expenses",610000,[1,2,3,4,8])
 ]));
 standard.push(scenario("strict-friday-evening",["X16"],[
  turn("Покажи платежи после 22 часов, но до полуночи, по пятницам за октябрь 2026",[eq("from","answer.query.filter.from","2026-10-01"),eq("through","answer.query.filter.through","2026-10-31"),eq("time-from","answer.query.filter.timeFrom","22:01"),eq("time-through","answer.query.filter.timeThrough","23:59"),eq("weekday","answer.query.filter.weekdays",[5]),eq("count","answer.analysis.value","0"),eq("unknown-time","answer.analysis.missingTemporalCount",6)],{selection:[]})
 ]));
 standard.push(scenario("independent-expenses-and-concept",["X46"],[
  turn("Покажи расходы за октябрь 2026 и расскажи, что такое инфляция",[
   len("sections","answer.report.sections",2),...section(0,"expenses","2026-10-01","2026-10-31",610000),
   len("narrative","answer.report.narrative",1),
   contains("definition","answer.report.narrative.0.text","Инфляция — рост общего уровня цен"),
   abs("no-education-query","answer.report.sections.1.answer.query")
  ],{sectionSelections:[sectionSel(0,[1,2,3,4,8])]})
 ]));
 standard.push(scenario("winter-crosses-calendar-years",["X17"],[
  read("Сколько расходов за зиму 2025–2026?","expenses","2025-12-01","2026-02-28",0,[])
 ]));
 standard.push(scenario("two-weeks-around-event",["X18"],[
  turn("Сравни расходы за две недели до переезда и после него",[eq("mode","answer.mode","clarification"),contains("date","answer.text","Укажите точную дату события"),contains("days","answer.text","по 14 дней сохранены")],{},"ambiguous"),
  turn("2026-11-04",[eq("mode","answer.mode","deterministic"),contains("before","answer.text","2026-10-21 — 2026-11-03"),contains("after","answer.text","2026-11-04 — 2026-11-17"),contains("before-value","answer.text","3\u00a0500,00 ₽"),contains("after-value","answer.text","2\u00a0500,00 ₽"),contains("delta","answer.text","−1\u00a0000,00 ₽"),contains("not-causal","answer.text","Изменение не доказывает влияние события.")],{},"explanation")
 ]));
 // Aggregate cases transcribed from the independently specified synthetic ledger.
 const aggregateReads=[
  {
    "id": "exclude-exact-purchase-keep-refund",
    "links": [
      "X08"
    ],
    "variant": "open",
    "turns": [
      {
        "text": "Покажи расходы с 1 октября по 30 ноября 2026",
        "status": "completed",
        "route": "server",
        "checks": [
          {
            "id": "metric",
            "path": "answer.query.metric",
            "op": "eq",
            "value": "expenses"
          },
          {
            "id": "from",
            "path": "answer.query.filter.from",
            "op": "eq",
            "value": "2026-10-01"
          },
          {
            "id": "through",
            "path": "answer.query.filter.through",
            "op": "eq",
            "value": "2026-11-30"
          },
          {
            "id": "sum",
            "path": "answer.analysis.value",
            "op": "eq",
            "value": "1350000"
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ],
        "selection": [
          1,
          2,
          3,
          4,
          8,
          10,
          11,
          12,
          13,
          15,
          16,
          17
        ]
      },
      {
        "text": "Убери из отчёта только ту покупку на 3000, возврат оставь",
        "status": "explanation",
        "route": "server",
        "checks": [
          {
            "id": "mode",
            "path": "answer.mode",
            "op": "eq",
            "value": "deterministic"
          },
          {
            "id": "before",
            "path": "answer.text",
            "op": "contains",
            "value": "Исходные чистые расходы: 13 500,00 ₽"
          },
          {
            "id": "only",
            "path": "answer.text",
            "op": "contains",
            "value": "Исключена только покупка 2026-11-02"
          },
          {
            "id": "refund",
            "path": "answer.text",
            "op": "contains",
            "value": "Возвраты сохранены: 400,00 ₽"
          },
          {
            "id": "after",
            "path": "answer.text",
            "op": "contains",
            "value": "Чистые расходы после исключения: 10 500,00 ₽"
          },
          {
            "id": "count",
            "path": "answer.text",
            "op": "contains",
            "value": "Операций после исключения: 11."
          },
          {
            "id": "read-only",
            "path": "answer.text",
            "op": "contains",
            "value": "Никаких изменений не сделано."
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ],
        "dependencySelection": [
          1,
          2,
          3,
          4,
          8,
          10,
          11,
          12,
          13,
          15,
          16,
          17
        ]
      }
    ]
  },
  {
    "id": "largest-purchase-calendar-denominator",
    "links": [
      "X33"
    ],
    "variant": "open",
    "turns": [
      {
        "text": "Посчитай расходы на день без крупнейшей покупки за ноябрь 2026, раздели на все дни месяца",
        "status": "explanation",
        "route": "server",
        "checks": [
          {
            "id": "mode",
            "path": "answer.mode",
            "op": "eq",
            "value": "deterministic"
          },
          {
            "id": "before",
            "path": "answer.text",
            "op": "contains",
            "value": "Исходные чистые расходы: 7 400,00 ₽"
          },
          {
            "id": "only",
            "path": "answer.text",
            "op": "contains",
            "value": "Исключена только покупка 2026-11-02"
          },
          {
            "id": "refund",
            "path": "answer.text",
            "op": "contains",
            "value": "Возвраты сохранены: 400,00 ₽"
          },
          {
            "id": "after",
            "path": "answer.text",
            "op": "contains",
            "value": "Чистые расходы после исключения: 4 400,00 ₽"
          },
          {
            "id": "days",
            "path": "answer.text",
            "op": "contains",
            "value": "Все календарные дни месяца: 30."
          },
          {
            "id": "mean",
            "path": "answer.text",
            "op": "contains",
            "value": "Средние расходы на день: 146,67 ₽"
          },
          {
            "id": "read-only",
            "path": "answer.text",
            "op": "contains",
            "value": "Никаких изменений не сделано."
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ],
        "dependencySelection": [
          10,
          11,
          12,
          13,
          15,
          16,
          17
        ]
      },
      {
        "text": "Покажи расходы за ноябрь 2026",
        "status": "completed",
        "route": "server",
        "checks": [
          {
            "id": "metric",
            "path": "answer.query.metric",
            "op": "eq",
            "value": "expenses"
          },
          {
            "id": "from",
            "path": "answer.query.filter.from",
            "op": "eq",
            "value": "2026-11-01"
          },
          {
            "id": "through",
            "path": "answer.query.filter.through",
            "op": "eq",
            "value": "2026-11-30"
          },
          {
            "id": "sum",
            "path": "answer.analysis.value",
            "op": "eq",
            "value": "740000"
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ],
        "selection": [
          10,
          11,
          12,
          13,
          15,
          16,
          17
        ]
      }
    ]
  },
  {
    "id": "next-month-refund-cohort",
    "links": [
      "X32"
    ],
    "variant": "open",
    "turns": [
      {
        "text": "Какой процент расходов на покупки за октябрь 2026 вернули в следующем месяце",
        "status": "explanation",
        "route": "server",
        "checks": [
          {
            "id": "mode",
            "path": "answer.mode",
            "op": "eq",
            "value": "deterministic"
          },
          {
            "id": "base",
            "path": "answer.text",
            "op": "contains",
            "value": "Валовая сумма покупок: 6 100,00 ₽"
          },
          {
            "id": "refund",
            "path": "answer.text",
            "op": "contains",
            "value": "Подтверждённые возвраты за 2026-11-01 — 2026-11-30: 400,00 ₽"
          },
          {
            "id": "percent",
            "path": "answer.text",
            "op": "contains",
            "value": "Доля подтверждённых возвратов: 6,56%"
          },
          {
            "id": "links",
            "path": "answer.text",
            "op": "contains",
            "value": "Связанных операций возврата: 1."
          },
          {
            "id": "denominator",
            "path": "answer.text",
            "op": "contains",
            "value": "Знаменатель — валовые выбранные покупки исходного месяца"
          },
          {
            "id": "read-only",
            "path": "answer.text",
            "op": "contains",
            "value": "Никаких изменений не сделано."
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ],
        "dependencySelection": [
          1,
          2,
          3,
          4,
          8,
          13
        ]
      },
      {
        "text": "Какой процент расходов на покупки за ноябрь 2025 вернули в следующем месяце",
        "status": "explanation",
        "route": "server",
        "checks": [
          {
            "id": "mode",
            "path": "answer.mode",
            "op": "eq",
            "value": "deterministic"
          },
          {
            "id": "empty",
            "path": "answer.text",
            "op": "contains",
            "value": "Нет положительной базы покупок; процент не определён."
          },
          {
            "id": "read-only",
            "path": "answer.text",
            "op": "contains",
            "value": "Никаких изменений не сделано."
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ],
        "dependencySelection": []
      }
    ]
  }
];
 const metrics=(values)=>values.map((v,i)=>eq("metric-"+i,`answer.calculation.metrics.${i}.value`,String(v)));
 const tariff=get("empty-explicit-financial-decisions","bounded-tariff-dialogue");
 const deposit=get("empty-advanced-deposit-close","daily-deposit-unknown-contract");
 const empty=[
 scenario("monthly-rate-needs-confirmed-annual-basis",["X37"],[
  ...get("empty-deposit-capitalization-comparison","capitalization-paired-baseline").slice(0,1),
  turn("А если ставка 1% в месяц, не годовых?",[eq("mode","answer.mode","clarification"),contains("basis","answer.text","Месячную ставку нельзя подставить вместо годовой"),abs("calculation","answer.calculation")],{},"ambiguous"),
  turn("А если ставка 12% годовых?",[
   eq("capitalization","answer.calculation.input.capitalization",true),eq("principal","answer.calculation.input.principalRubles","100000"),
   eq("term","answer.calculation.input.months",6),eq("rate","answer.calculation.input.annualRatePercent","12"),
   eq("ending","answer.calculation.endingMinor","10615201")
  ])
 ]),
 scenario("tariff-to-daily-deposit-missing-terms",["D30","X34"],[...tariff,...deposit.slice(0,2)]),
 scenario("cash-allowance-recalculate-commitment",["X39"],[5000,6000].map((c,i)=>turn(i===0?"Дневной лимит до зарплаты: доступно 15000 рублей; обязательства 5000 рублей; резерв 0 рублей; сегодня 2026-12-09; зарплата 2026-12-19; основа остаток средств":"Теперь обязательства 6000 рублей",[eq("kind","answer.calculation.kind","daily_allowance"),eq("cash","answer.calculation.input.availableRubles","15000"),eq("commitments","answer.calculation.input.commitmentsRubles",String(c)),eq("basis","answer.calculation.input.availabilityBasis","cash"),...metrics([10,(15000-c)*100,0,(15000-c)*10])]))),
 scenario("bonus-third-month-schedule",["X40"],[turn("Ежемесячный взнос с премиями: цель 120000 рублей; начальная сумма 0 рублей; ставка 0%; срок 12 месяцев; премии в конце месяца 3: 24000 рублей",[eq("kind","answer.calculation.kind","bonus_goal"),eq("additions","answer.calculation.input.additions",[{month:3,amountRubles:"24000"}]),...metrics([12000000,800000,12000000,2400000,0])]),turn("Теперь цель 144000 рублей",[eq("kind","answer.calculation.kind","bonus_goal"),eq("additions","answer.calculation.input.additions",[{month:3,amountRubles:"24000"}]),...metrics([14400000,1000000,14400000,2400000,0])])]),
 scenario("credit-card-exact-contract-required",["X48"],[turn("Какие данные нужны для точного расчета процентов по кредитной карте?",["даты","годовая ставка","льготного периода","минимальный платёж","округления"].map((s,i)=>contains("requirement-"+i,"answer.text",s)).concat([abs("no-calculation","answer.calculation"),abs("no-report","answer.report"),abs("no-query","answer.query")]),{},"explanation"),turn("Посчитай 1% от 15000 рублей.",[eq("kind","answer.calculation.kind","percentage"),eq("amount","answer.calculation.metrics.1.value","15000")])])
 ];
 const credit=[scenario("payments-principal-and-economic-cost",["D21","X27","X28"],[
  oct("Покажи выплаты по кредиту за октябрь 2026","loan_payments",4000000,[1,2]),
  oct("Покажи расходы за октябрь 2026","expenses",2500000,[1,2]),
  turn("Покажи разные результаты в двух режимах учёта кредита за октябрь 2026",[contains("payment","answer.text","Кредитные платежи в выбранной области: 40 000,00 ₽"),contains("cash","answer.text","Расходы в денежном режиме: 40 000,00 ₽"),contains("economic","answer.text","Расходы в экономическом режиме: 10 000,00 ₽"),contains("delta","answer.text","Разница расходов: 30 000,00 ₽"),contains("no-mutation","answer.text","Настройки и операции не изменены.")],{},"explanation"),
  oct("Покажи расходы за октябрь 2026","expenses",2500000,[1,2]),
  turn("Беру новый кредит на 96000 рублей под 0% на 12 месяцев с аннуитетными платежами, зарабатываю 65000 рублей в месяц, все текущие кассовые расходы 51000 рублей в месяц, страховка по новому кредиту 0 рублей в месяц, разовая комиссия 0 рублей, сколько денег останется?",[
   eq("scenario","answer.calculation.kind","loan_budget"),eq("existing-full-outflow","answer.calculation.input.monthlyCashExpensesRubles","51000"),
   eq("new-payment","answer.calculation.metrics.1.value",String(96000*100/12)),eq("closing","answer.calculation.metrics.2.value",String((65000-51000-96000/12)*100))
  ])
 ])];
 const classify=[scenario("classification-limited-scope-queued",["D13","X24"],[...get("standard-ledger-isolated-classification","classification-scope-baseline"),read("Покажи расходы без категории за март 2026","expenses","2026-03-01","2026-03-31",20000,[21,22]),...get("standard-ledger-isolated-classification","classification-start-baseline"),...get("standard-ledger-isolated-classification","classification-blocker-boundary")])];
 const caf=get("standard-ledger-isolated-context-selection","duplicate-category-correction-baseline");
 const context=[scenario("duplicate-category-clarify-and-compare",["D07","X19"],[...caf,turn("Покажи расходы по категории «Еда вне дома / Кафе» за октябрь 2026; покажи расходы по категории «Развлечения и хобби / Кафе» за октябрь 2026",[len("sections","answer.report.sections",2),...section(0,"expenses","2026-10-01","2026-10-31",100000),...section(1,"expenses","2026-10-01","2026-10-31",60000)],{sectionSelections:[sectionSel(0,[4]),sectionSel(1,[2])]})])];
 const scoped=[scenario("correlated-bank-union-reordered",["X01"],[...get("standard-ledger-isolated-scoped-union","correlated-union-structural"),...get("standard-ledger-isolated-scoped-union","correlated-union-baseline")])];
 // Explicit restatements use the March synthetic terminal-part ledger.
 // 21: food 1000 + other transport 200 (T); 22: food 700 (S);
 // 23: delivery 400 (T); 24: transport 300 + food 100 (S);
 // 25: transport 500 (T); 26: food 200 (S).
 const scopeResult=(text,labels,total,excluded)=>turn(text,[eq("mode","answer.mode","deterministic"),contains("count","answer.text","Операций: "+labels.length+"."),contains("total","answer.text","Сумма: "+total.toLocaleString("ru-RU")+",00 ₽"),contains("read-only","answer.text","Никаких изменений не сделано."),contains("excluded","answer.text","Исключённые выбранные части: "+excluded.toLocaleString("ru-RU")+",00 ₽"),contains("once","answer.text","Каждая выбранная часть учитывается один раз.")],{dependencySelection:labels},"explanation");
 const pair='Покажи расходы по категории «Продукты» по Т-Банку и категории «Транспорт» по Сберу';
 const third=' и категории «Продукты» по Сберу',exclude=', кроме категории «Доставка продуктов»',march=' за март 2026';
 scoped.push(scenario("explicit-union-branch-and-exclusion",[ "N15","X01"],[
  scopeResult(pair+exclude+march,[21,24],1300,400),
  scopeResult(pair+third+exclude+march,[21,22,24,26],2300,400),
  scopeResult(pair+third+march,[21,22,23,24,26],2700,0),
  scopeResult(pair+third+' и категории «Продукты» по Т-Банку'+march,[21,22,23,24,26],2700,0),
  scopeResult(pair+third+' и категории «Транспорт» по Т-Банку'+march,[21,22,23,24,25,26],3400,0)
 ]));
 scoped.push(scenario("implicit-union-branch-and-exclusion",["D17","X02","X03"],[
  scopeResult('Продукты Т-Банка и транспорт Сбера, кроме доставок за март 2026',[21,24],1300,400),
  scopeResult('А ещё добавь продукты в Сбере',[21,22,24,26],2300,400),
  scopeResult('Доставку теперь тоже учитывай',[21,22,23,24,26],2700,0),
  {...scopeResult('Теперь разбей по магазинам',[21,22,23,24,26],2700,0),checks:[...scopeResult('Теперь разбей по магазинам',[21,22,23,24,26],2700,0).checks,contains("groups","answer.text","По магазинам: ВкусВилл: 1\u00a0400,00 ₽"),contains("mixed","answer.text","Учебный смешанный транспорт: 400,00 ₽")]},
  scopeResult('А теперь за январь 2025',[],0,0)
 ]));
 scoped.push(...[
  {
    "id": "external-transfer-frequency-no-own",
    "links": [
      "X21"
    ],
    "variant": "open",
    "turns": [
      {
        "text": "Кому переводил чаще всего, но своим счетам не считай за март 2026",
        "status": "explanation",
        "route": "server",
        "checks": [
          {
            "id": "mode",
            "path": "answer.mode",
            "op": "eq",
            "value": "deterministic"
          },
          {
            "id": "leaders",
            "path": "answer.text",
            "op": "contains",
            "value": "Контрагентов с наибольшим числом исходящих переводов: 1."
          },
          {
            "id": "party",
            "path": "answer.text",
            "op": "contains",
            "value": "Учебный арендодатель: переводов 1, 1 500,00 ₽"
          },
          {
            "id": "own",
            "path": "answer.text",
            "op": "contains",
            "value": "Свои подтверждённые переводы исключены"
          },
          {
            "id": "read-only",
            "path": "answer.text",
            "op": "contains",
            "value": "Никаких изменений не сделано."
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ],
        "dependencySelection": [
          28
        ]
      },
      {
        "text": "Кому переводил чаще всего, но своим счетам не считай за октябрь 2026",
        "status": "explanation",
        "route": "server",
        "checks": [
          {
            "id": "mode",
            "path": "answer.mode",
            "op": "eq",
            "value": "deterministic"
          },
          {
            "id": "leaders",
            "path": "answer.text",
            "op": "contains",
            "value": "Контрагентов с наибольшим числом исходящих переводов: 0."
          },
          {
            "id": "own",
            "path": "answer.text",
            "op": "contains",
            "value": "Свои подтверждённые переводы исключены"
          },
          {
            "id": "read-only",
            "path": "answer.text",
            "op": "contains",
            "value": "Никаких изменений не сделано."
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ],
        "dependencySelection": []
      }
    ]
  }
]);
 const purchase=[scenario("merchant-amount-up-count-down",["X09"],[rename(get("standard-ledger-isolated-purchase-analysis","merchant-increase-baseline")[0],"Где покупаю реже, но трачу больше с 1 по 5 марта 2026 и с 10 по 15 марта 2026")])];
 purchase.push(...[
  {
    "id": "merchant-aggregate-strict-and-inclusive",
    "links": [
      "X10"
    ],
    "variant": "open",
    "turns": [
      {
        "text": "В каких магазинах сумма расходов больше 720 рублей, а отдельной покупки дороже 500 рублей нет за март 2026",
        "status": "explanation",
        "route": "server",
        "checks": [
          {
            "id": "mode",
            "path": "answer.mode",
            "op": "eq",
            "value": "deterministic"
          },
          {
            "id": "matched",
            "path": "answer.text",
            "op": "contains",
            "value": "максимальной отдельной покупкой не больше 500,00 ₽: 1."
          },
          {
            "id": "boundary",
            "path": "answer.text",
            "op": "contains",
            "value": "Учебный магазин без изменений: чистые расходы 1 000,00 ₽, максимальная покупка 500,00 ₽, покупок 2."
          },
          {
            "id": "scope",
            "path": "answer.text",
            "op": "contains",
            "value": "Сумма и максимум проверены после группировки"
          },
          {
            "id": "read-only",
            "path": "answer.text",
            "op": "contains",
            "value": "Никаких изменений не сделано."
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ],
        "dependencySelection": [
          21,
          22,
          23,
          24,
          25,
          26,
          27,
          28,
          29,
          30
        ]
      },
      {
        "text": "Где сумма больше 1000, а отдельной покупки дороже 600 нет за март 2026",
        "status": "explanation",
        "route": "server",
        "checks": [
          {
            "id": "mode",
            "path": "answer.mode",
            "op": "eq",
            "value": "deterministic"
          },
          {
            "id": "matched",
            "path": "answer.text",
            "op": "contains",
            "value": "максимальной отдельной покупкой не больше 600,00 ₽: 0."
          },
          {
            "id": "read-only",
            "path": "answer.text",
            "op": "contains",
            "value": "Никаких изменений не сделано."
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ],
        "dependencySelection": [
          21,
          22,
          23,
          24,
          25,
          26,
          27,
          28,
          29,
          30
        ]
      },
      {
        "text": "В каких магазинах сумма расходов больше 700 рублей, а отдельной покупки дороже 499 рублей нет за март 2026",
        "status": "explanation",
        "route": "server",
        "checks": [
          {
            "id": "mode",
            "path": "answer.mode",
            "op": "eq",
            "value": "deterministic"
          },
          {
            "id": "matched",
            "path": "answer.text",
            "op": "contains",
            "value": "максимальной отдельной покупкой не больше 499,00 ₽: 0."
          },
          {
            "id": "read-only",
            "path": "answer.text",
            "op": "contains",
            "value": "Никаких изменений не сделано."
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ],
        "dependencySelection": [
          21,
          22,
          23,
          24,
          25,
          26,
          27,
          28,
          29,
          30
        ]
      }
    ]
  }
]);
 const mixed=[scenario("mixed-purchase-selected-part-versus-parent",["X22"],[...get("standard-ledger-isolated-extended-analytics","mixed-parts-baseline"),...get("standard-ledger-isolated-extended-analytics","mixed-parts-structural")])];
 const spending=[scenario("necessity-partition-read-only",["X44"],[rename(get("standard-ledger-isolated-spending-plans","necessity-partition-baseline")[0],"Раздели мои расходы на обязательные и необязательные, самостоятельно выбери критерий за октябрь 2026"),...get("standard-ledger-isolated-spending-plans","necessity-partition-structural")])];
 const initialPartition=copy(spending[0].turns[0]);
 const changePartition=(text,first,second,unknown)=>{const t=rename(initialPartition,text);for(const [id,n,label] of [["first",first,"Условно обязательные"],["second",second,"Условно необязательные"],["unknown",unknown,"Неопределённые"]])t.checks.find(c=>c.id===id).value=label+": "+n.toLocaleString("ru-RU")+",00 ₽";t.checks.find(c=>c.id==="method").value="Часть критерия задана вами";return t;};
 spending.push(scenario("temporary-partition-dialogue",["D16","N09"],[
  initialPartition,
  changePartition('«Еда вне дома» считай обязательной для меня',5500,0,800),
  changePartition('Такси считай необязательными',5500,600,200),
  turn('Покажи теперь только необязательные',[eq("mode","answer.mode","deterministic"),contains("group","answer.text","Условно необязательные: 600,00 ₽"),contains("count","answer.text","Операций в выбранной группе: 1."),contains("read-only","answer.text","категории не изменены")],{dependencySelection:[2]},"explanation"),
  turn('Нет, категории в приложении не меняй',[eq("mode","answer.mode","deterministic"),contains("read-only","answer.text","Категории и правила в приложении не изменены")],{dependencySelection:[]},"explanation"),
  changePartition('Покажи снова все группы',5500,600,200)
 ]));

 const alternatives=get("standard-ledger-isolated-spending-plans","taxi-delivery-alternatives-baseline")[0];
 const savings=(text,checks,ids=[2,11,21,22])=>turn(text,[eq("mode","answer.mode","deterministic"),...checks.map(([id,value])=>contains(id,"answer.text",value)),contains("read-only","answer.text","Никаких изменений не сделано.")],{dependencySelection:ids},"explanation");
 const combined=[["combined","Общая условная экономия без пересечения: 250,00 ₽/мес."]];
 spending.push(scenario("savings-combination-goal-dialogue",["D22","N30","N31","N32","N33"],[
  alternatives,
  savings("Теперь второй вариант на 26%",[["second","сокращение 26%, условная экономия 130,00 ₽/мес."]]),
  savings("Сложи экономию, если можно",combined),
  savings("С учетом общей экономии рассчитай накопление на цель: цель 12000 рублей; начальная сумма 0 рублей; ставка 0%; срок 12 месяцев; премия в конце месяца 3: 2400 рублей",[...combined,["required","Минимальный регулярный взнос: 800,00 ₽/мес."],["gap","Дополнительно к экономии нужно откладывать: 550,00 ₽/мес."],["bonus","Премии: учтены в заданные месяцы"]]),
  savings("Премию пока не учитывай",[...combined,["required","Минимальный регулярный взнос: 1\u00a0000,00 ₽/мес."],["gap","Дополнительно к экономии нужно откладывать: 750,00 ₽/мес."],["bonus","Премии: не учитываются"]])
 ]));
 spending.push(scenario("savings-overlap-prevents-double-count",["X38"],[
  savings("Сравни экономию при сокращении категории «Продукты» на 20% и категории «Доставка продуктов» на 30% с 1 октября по 30 ноября 2026",[["separate","Альтернативы не складываются."]],[1,3,10,12,13,21,22]),
  savings("Сложи экономию, если можно",[["overlap","Области сокращения пересекаются; общая экономия не рассчитана"]],[1,3,10,12,13,21,22])
 ]));
 const target=get("standard-ledger-isolated-spending-plans","monthly-savings-target-conversational")[0];
 const targetUpdate=rename(target,"Теперь цель экономии 400 рублей в месяц");
 for(const [id,value] of [["target","Цель экономии: 400,00 ₽/мес."],["actual","Предлагаемая экономия: 320,00 ₽/мес."],["gap","Не покрыто: 80,00 ₽/мес."]])targetUpdate.checks.find(c=>c.id===id).value=value;
 spending.push(scenario("savings-target-revision",["A07-04"],[target,targetUpdate]));

 const cashOpening=15000,cashDebit=5000;
 const [,ledgerFlow,budgetRemaining]=standard.find(s=>s.id==='balance-is-not-income-minus-expenses').turns;
 standard.push(scenario("ledger-flow-budget-and-declared-cash",["D20"],[
  turn("Какой у меня остаток на счетах?",[
   contains("snapshot","answer.text","подтверждённый остаток"),contains("no-flow-substitution","answer.text","Разница доходов и расходов не является остатком"),
   abs("no-query","answer.query"),abs("no-calculation","answer.calculation")
  ],{},"explanation"),
  ledgerFlow,budgetRemaining,
  turn(`Кассовый план: начальная сумма ${cashOpening} рублей; начиная с 2026-12-10; по дату 2026-12-11; события 2026-12-11 расход ${cashDebit} рублей`,[
   eq("cash-scenario","answer.calculation.kind","cash_schedule"),eq("opening","answer.calculation.input.initialRubles",String(cashOpening)),
   eq("closing","answer.calculation.metrics.0.value",String((cashOpening-cashDebit)*100)),
   eq("dated-debit","answer.calculation.days",[{date:"2026-12-11",amountMinor:String(-cashDebit*100),closingMinor:String((cashOpening-cashDebit)*100)}])
  ])
 ]));
 return [fixture("standard-ledger-open-dialogues","standard_ledger",standard),fixture("standard-ledger-isolated-aggregate-reads","standard_ledger",aggregateReads,"isolated_read"),fixture("empty-open-dialogues","empty_workspace",empty),fixture("credit-ledger-open-dialogues","credit_ledger",credit),...[[ "classification",classify],["context-selection",context],["scoped-union",scoped],["purchase-analysis",purchase],["extended-analytics",mixed],["spending-plans",spending]].map(([k,s])=>fixture("standard-ledger-open-"+k,"standard_ledger",s,"isolated_proposal"))];
}
export async function buildOpenDialogueFixtures(){const ids=["standard-ledger-isolated-classification","standard-ledger-isolated-context-selection","empty-deposit-capitalization-comparison","empty-explicit-financial-decisions","empty-advanced-deposit-close","standard-ledger-purchase-context","standard-ledger-analytical-comparison","standard-ledger-isolated-scoped-union","standard-ledger-isolated-purchase-analysis","standard-ledger-isolated-extended-analytics","standard-ledger-isolated-spending-plans"];const sources=Object.fromEntries(await Promise.all(ids.map(async id=>[id,JSON.parse(await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/'+id+'.json',import.meta.url),'utf8'))])));return build(sources);}

function buildOpenRevisionFixtures(original){
 const copy=x=>JSON.parse(JSON.stringify(x));
 const get=id=>copy(original.scenarios.find(s=>s.id===id).turns);
 const rename=get("revision-category-renamed"),delta=get("revision-delta-increase");
 const period=copy(rename[0]);period.text="А теперь за ноябрь";period.selection=[10,12,13];period.revisionQuery="period_only";
 for(const c of period.checks){if(c.id==="from")c.value="2026-11-01";if(c.id==="through")c.value="2026-11-30";if(c.id==="total")c.value="460000";}
 const back=copy(rename[0]);back.text="Покажи расходы по категории «Учебные продукты» за октябрь 2026";
 const correction=copy(delta[1]);correction.text="Пересчитай предыдущий ответ после распределения категорий";
 const repeated=copy(delta[1]);delete repeated.revisionMutation;repeated.text="Сколько изменился мой итог после разбора?";for(const c of repeated.checks){if(c.id==="previous")c.value="Было: 4 600,00 ₽";if(c.id==="delta")c.value="Изменение: 0,00 ₽";if(c.id==="journal")c.value="выборки, — 0;";}
 return {version:"cashneuro-acceptance-fixture/1",id:"standard-ledger-open-revision",corpus:"public_dev",dataSet:"standard_ledger",execution:"isolated_revision",scenarios:[{id:"renamed-category-same-identity-new-period",variant:"open",links:["D06"],turns:[...rename,period,back]},{id:"changed-category-refresh-and-repeat",variant:"open",links:["X43"],turns:[delta[0],correction,repeated]}]};
}
export async function buildRevisionDialogueFixture(){return buildOpenRevisionFixtures(JSON.parse(await readFile(new URL('../docs/architecture/analyzer-v2/fixtures/standard-ledger-isolated-read-refresh.json',import.meta.url),'utf8')));}
