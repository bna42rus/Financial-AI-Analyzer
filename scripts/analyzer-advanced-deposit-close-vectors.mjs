// Independent exact elapsed interest, deductions and planned maturity amounts.
export function buildAdvancedDepositCloseFixtures(){
 const fmt=n=>(n<0?'−':'')+String(Math.floor(Math.abs(n)/100)).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+','+String(Math.abs(n)%100).padStart(2,'0')+' ₽';
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value}),no={id:'no-write',path:'answer.proposal',op:'absent'},eq=(id,path,value)=>({id,path,op:'eq',value});
 const answer=(text,principal,normal,early,paid,fees,tax,payout,total,maturityPrincipal,maturity)=>({text,status:'explanation',route:'server',checks:[eq('mode','answer.mode','deterministic'),has('principal','Внесено к закрытию: '+fmt(principal)),has('normal','Начислено по обычным условиям к этой дате: '+fmt(normal)),has('early','Проценты по условию закрытия: '+fmt(early)),has('difference','Изменение начисленных процентов (обычные минус досрочные): '+fmt(normal-early)),has('prior-payment','Уже выплаченные проценты: '+fmt(paid)),has('fee','Комиссия: '+fmt(fees)),has('tax','Налог: '+fmt(tax)),has('payout','К выплате при закрытии: '+fmt(payout)),has('total','Всего получено с учётом прошлых выплат: '+fmt(total)),has('planned','Плановое окончание: внесено '+fmt(maturityPrincipal)+', итог до налога и комиссий '+fmt(maturity)),has('not-official','не банковский расчёт'),no]});
 // Frozen hand-calculated amounts, independently specified; only the full
 // maturity values below use a small separate integer reference recurrence.
 const maturity=(p,rates,adds,n,cap)=>{let b=p,earned=0,principal=p,rate=0;for(let i=1;i<=n;i++){rate=rates[i]??rate;const interest=Math.floor((b*rate+60000)/120000);const add=adds[i]??0;principal+=add;earned+=interest;b+=add+(cap?interest:0);}return [principal,principal+earned];};
 const first=maturity(10000000,{1:1200,3:600},{1:1000000,3:500000,5:2000000},6,true),second=maturity(5000000,{1:1200,2:2400},{1:1000000},4,false),third=maturity(10000000,{1:1200},Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,100000])),12,true);
 const scenarios=[
 {id:'early-variable-baseline',links:['N42'],variant:'baseline',turns:[answer('Рассчитай досрочное закрытие вклада по месячной модели: начальная сумма 100000 рублей; срок 6 месяцев; ставки 1: 12% / 3: 6%; пополнения 1: 10000 рублей / 3: 5000 рублей / 5: 20000 рублей; капитализация ежемесячно; прошло 3 месяца; условие закрытия пересчёт по 0%; капитализация при закрытии нет; уже выплаченные проценты 0 рублей; комиссии 100 рублей; налог 0 рублей',11500000,267055,0,0,10000,0,11490000,11490000,...first)]},
 {id:'early-variable-conversational',links:['N42'],variant:'conversational',turns:[answer('Посчитай сложное досрочное закрытие вклада по месячной модели: срок 4 месяца; начальная сумма 50000 рублей; капитализация нет; ставки 1: 12% / 2: 24%; пополнения 1: 10000 рублей; прошло 2 месяца; условие закрытия сохраняются начисленные проценты; уже выплаченные проценты 500 рублей; налог 100 рублей; комиссии 0 рублей',6000000,170000,170000,50000,0,10000,6110000,6160000,...second)]},
 {id:'early-variable-structural',links:['N42'],variant:'structural',turns:[{text:'Вклад: сумма 100000 рублей; ставка 12%; срок 12 месяцев; капитализация ежемесячно; пополнение 1000 рублей',status:'completed',route:'server',checks:[eq('kind','answer.calculation.kind','deposit'),eq('addition','answer.calculation.input.monthlyAdditionRubles','1000'),no]},answer('Рассчитай досрочное закрытие предыдущего вклада по месячной модели: прошло 2 месяца; условие закрытия пересчёт по 6%; капитализация при закрытии ежемесячно; уже выплаченные проценты 0 рублей; комиссии 0 рублей; налог 0 рублей',10200000,202000,100750,0,0,0,10300750,10300750,...third)]},
 {id:'early-variable-boundary',links:['N42'],variant:'boundary',turns:[{text:'Что выйдет при закрытии вклада раньше, если ставка менялась и были пополнения?',status:'ambiguous',route:'server',checks:[eq('mode','answer.mode','clarification'),has('missing','Условия договора, график ставок и пополнений не указаны'),has('daily','Для ежедневного договора нужны реальные даты и правила банка'),no]}]}
 ];
 scenarios.push(...[
  {
    "id": "daily-deposit-leap-and-flows",
    "links": [
      "N42"
    ],
    "variant": "open",
    "turns": [
      {
        "text": "Сколько получу при досрочном закрытии вклада по фактическим датам: сумма вклада: 36600 рублей; открытие 28.02.2024; плановое окончание 04.03.2024; досрочное закрытие 02.03.2024; дневная база ACT/ACT; округление при капитализации и выплате; график ставок 28.02.2024: 10% / 02.03.2024: 20%; график пополнений 29.02.2024: 3660 рублей; частичные снятия 01.03.2024: 3660 рублей; капитализация нет; правило закрытия пересчёт по 5%; капитализация при закрытии нет; выплачено процентов 5 рублей; комиссия 1 рубль; налог 0,50 рубля",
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
            "id": "days",
            "path": "answer.text",
            "op": "contains",
            "value": "3 дн. База ACT/ACT"
          },
          {
            "id": "contributed",
            "path": "answer.text",
            "op": "contains",
            "value": "Внесено к закрытию: 40 260,00 ₽"
          },
          {
            "id": "withdrawn",
            "path": "answer.text",
            "op": "contains",
            "value": "Частично снято: 3 660,00 ₽"
          },
          {
            "id": "normal",
            "path": "answer.text",
            "op": "contains",
            "value": "Начислено по обычным условиям к этой дате: 31,00 ₽"
          },
          {
            "id": "early",
            "path": "answer.text",
            "op": "contains",
            "value": "Проценты по условию закрытия: 15,50 ₽"
          },
          {
            "id": "payout",
            "path": "answer.text",
            "op": "contains",
            "value": "К выплате при закрытии: 36 609,00 ₽"
          },
          {
            "id": "total",
            "path": "answer.text",
            "op": "contains",
            "value": "Всего получено с учётом прошлых выплат и снятий: 40 274,00 ₽"
          },
          {
            "id": "planned",
            "path": "answer.text",
            "op": "contains",
            "value": "остаток с процентами до налога и комиссий 36 671,00 ₽"
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ]
      }
    ]
  },
  {
    "id": "daily-deposit-rounding-at-credit",
    "links": [
      "N42"
    ],
    "variant": "open",
    "turns": [
      {
        "text": "Рассчитай досрочное закрытие вклада по дневной модели: начальная сумма 1 рубль; дата открытия 2025-01-01; дата окончания 2025-01-12; дата закрытия 2025-01-11; база дней ACT/365; округление при капитализации и выплате; ставки 2025-01-01: 36,5%; пополнения нет; снятия нет; капитализация нет; условие закрытия сохраняются начисленные проценты; уже выплаченные проценты 0 рублей; комиссии 0 рублей; налог 0 рублей",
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
            "id": "normal",
            "path": "answer.text",
            "op": "contains",
            "value": "Начислено по обычным условиям к этой дате: 0,01 ₽"
          },
          {
            "id": "payout",
            "path": "answer.text",
            "op": "contains",
            "value": "К выплате при закрытии: 1,01 ₽"
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ]
      }
    ]
  },
  {
    "id": "daily-deposit-rounding-per-day",
    "links": [
      "N42"
    ],
    "variant": "open",
    "turns": [
      {
        "text": "Рассчитай досрочное закрытие вклада по дневной модели: начальная сумма 1 рубль; дата открытия 2025-01-01; дата окончания 2025-01-12; дата закрытия 2025-01-11; база дней ACT/365; округление ежедневно; ставки 2025-01-01: 36,5%; пополнения нет; снятия нет; капитализация нет; условие закрытия сохраняются начисленные проценты; уже выплаченные проценты 0 рублей; комиссии 0 рублей; налог 0 рублей",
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
            "id": "normal",
            "path": "answer.text",
            "op": "contains",
            "value": "Начислено по обычным условиям к этой дате: 0,00 ₽"
          },
          {
            "id": "payout",
            "path": "answer.text",
            "op": "contains",
            "value": "К выплате при закрытии: 1,00 ₽"
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ]
      }
    ]
  },
  {
    "id": "daily-deposit-unknown-contract",
    "links": [
      "N42"
    ],
    "variant": "open",
    "turns": [
      {
        "text": "Сколько получу при досрочном закрытии вклада по фактическим датам: сумма вклада: 36600 рублей; открытие 28.02.2024; плановое окончание 04.03.2024; досрочное закрытие 02.03.2024; дневная база неизвестна; округление при капитализации и выплате; график ставок 28.02.2024: 10% / 02.03.2024: 20%; график пополнений 29.02.2024: 3660 рублей; частичные снятия 01.03.2024: 3660 рублей; капитализация нет; правило закрытия пересчёт по 5%; капитализация при закрытии нет; выплачено процентов 5 рублей; комиссия 1 рубль; налог 0,50 рубля",
        "status": "ambiguous",
        "route": "server",
        "checks": [
          {
            "id": "mode",
            "path": "answer.mode",
            "op": "eq",
            "value": "clarification"
          },
          {
            "id": "missing",
            "path": "answer.text",
            "op": "contains",
            "value": "Условия ежедневного расчёта не все указаны или несовместимы"
          },
          {
            "id": "no-write",
            "path": "answer.proposal",
            "op": "absent"
          }
        ]
      }
    ]
  }
]);
 // A complete proven contract is now an ordinary saved calculation.
 for(const s of scenarios)for(const t of s.turns)if(t.status==='explanation'){
  t.status='completed';
  t.checks.push(eq('registered-kind','answer.calculation.kind',/по (?:дневной|ежедневной|календарной) модели|по фактическим датам/u.test(t.text)?'deposit_contract_daily':'deposit_contract_monthly'));
 }
 const unknown=scenarios.find(s=>s.id==='daily-deposit-unknown-contract');
 unknown.turns[0].status='waiting';unknown.turns[0].checks=[{"id":"mode","path":"answer.mode","op":"eq","value":"clarification"},{"id":"missing","path":"answer.text","op":"contains","value":"база дней ACT/365 Fixed или ACT/ACT"},{"id":"no-calculation","path":"answer.calculation","op":"absent"},{"id":"no-write","path":"answer.proposal","op":"absent"}];
 unknown.turns.push(...[{"text":"ACT/ACT","status":"completed","route":"server","checks":[{"id":"registered-kind","path":"answer.calculation.kind","op":"eq","value":"deposit_contract_daily"},{"id":"basis","path":"answer.calculation.input.dayBasis","op":"eq","value":"actact"},{"id":"payout","path":"answer.text","op":"contains","value":"К выплате при закрытии: 36 609,00 ₽"},{"id":"no-write","path":"answer.proposal","op":"absent"}]},{"text":"А если комиссия 2 рубля?","status":"completed","route":"server","checks":[{"id":"registered-kind","path":"answer.calculation.kind","op":"eq","value":"deposit_contract_daily"},{"id":"payout","path":"answer.text","op":"contains","value":"К выплате при закрытии: 36 608,00 ₽"},{"id":"interest","path":"answer.text","op":"contains","value":"Проценты по условию закрытия: 15,50 ₽"},{"id":"no-write","path":"answer.proposal","op":"absent"}]},{"text":"А если налог 1 рубль?","status":"completed","route":"server","checks":[{"id":"registered-kind","path":"answer.calculation.kind","op":"eq","value":"deposit_contract_daily"},{"id":"payout","path":"answer.text","op":"contains","value":"К выплате при закрытии: 36 607,50 ₽"},{"id":"fee","path":"answer.text","op":"contains","value":"Комиссия: 2,00 ₽"},{"id":"normal","path":"answer.text","op":"contains","value":"Начислено по обычным условиям к этой дате: 31,00 ₽"},{"id":"no-write","path":"answer.proposal","op":"absent"}]}]);
 return [{version:'cashneuro-acceptance-fixture/1',id:'empty-advanced-deposit-close',dataSet:'empty_workspace',corpus:'public_dev',scenarios}];
}
