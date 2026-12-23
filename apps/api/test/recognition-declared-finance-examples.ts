/** Independent expected native output values from the stock financial scenario fixtures. */
export const declaredExamples=[
 ["minimum_down_payment", "Посчитай минимальный первоначальный взнос: аннуитет; цена покупки: 15000 рублей; размер платежа: 1000 рублей в месяц; ставка кредита: 0% годовых; срок кредита: 12 месяцев; ежемесячная страховка: 100 рублей в месяц; разовые издержки: 50 рублей", "down_payment", "420000"],
 ["secured_loan", "Рассчитай кредит с первоначальным взносом: аннуитет; цена покупки: 15000 рублей; первый взнос: 4200 рублей; ставка кредита: 0% годовых; срок кредита: 12 месяцев; страховка в месяц: 100 рублей в месяц; разовые комиссии: 50 рублей", "total_cost", "1625000"],
 ["affordability", "Вычисли доступность покупки: цена покупки: 10000 рублей; свободные средства: 12000 рублей; доход на руки: 5000 рублей в месяц; расходы на жизнь: 4000 рублей в месяц; защищенный остаток: 3000 рублей; горизонт сценария: 3 месяца", "ending", "500000"],
 ["income_stress", "Посчитай снижение дохода: уже накоплено: 500 рублей; зарплата нетто: 1000 рублей в месяц; траты в месяц: 900 рублей в месяц; падение дохода: 20%; срок сценария: 6 месяцев", "first_shortage", "6"],
 ["rent_increase", "Рассчитай рост арендной платы: исходные расходы уже включают прежнюю аренду; начальный денежный остаток: 200 рублей; доход на руки: 2000 рублей в месяц; траты в месяц: 1600 рублей в месяц; текущая аренда: 500 рублей в месяц; новая аренда: 1100 рублей в месяц; горизонт сценария: 3 месяца", "ending", "-40000"],
 ["reserve_vacation_split", "Рассчитай резерв и отпуск: свободная сумма сверх уже отложенного; приоритет резерва до целевой суммы перед отпуском; без процентов на накопления; свободные средства: 2000 рублей; уже в резерве: 400 рублей; целевой размер резерва: 1200 рублей; уже на отпуск: 100 рублей; целевая сумма отпуска: 1800 рублей; горизонт сценария: 3 месяца", "monthly_addition", "16667"],
 ["reserve_debt_compare", "Посчитай резерв или долг: досрочный платеж до первого начисления; обычные платежи из отдельного бюджета; постоянная ставка и равные месяцы; освободившийся платеж не перераспределять; доступная сумма: 2000 рублей; защищённый остаток: 1200 рублей; остаток долга: 3000 рублей; ставка кредита: 0% годовых; ежемесячный платеж: 100 рублей в месяц; горизонт сравнения: 3 месяца", "debt_gap", "120000"],
 ["real_return", "Вычисли доходность после инфляции: оба процента за один и тот же период; доходность после комиссий и налогов; чистая номинальная доходность: -10%; инфляция: -5%", "realReturnPercent", "-5.26"],
 ["loan_budget", "Посчитай остаток бюджета после кредита: все платежи по действующим кредитам входят в кассовые расходы; платежи по новому кредиту не входят в кассовые расходы; сумма кредита: 12000 рублей; ставка кредита: 0% годовых; срок кредита: 12 месяцев; схема погашения: аннуитет; зарплата нетто: 6000,50 рублей в месяц; денежные списания с учетом тела кредита: 4850 рублей в месяц; страховка в месяц: 125,25 рублей в месяц; разовые издержки: 75,50 рублей", "minimum_remaining", "-5025"],
 ["missed_payment_budget", "Вычисли пропуск платежа: в следующем месяце два платежа за этот кредит; кредитный платеж не входит в ежемесячные расходы; размер платежа: 2000 рублей в месяц; доход на руки: 6000 рублей в месяц; расходы на жизнь: 3000 рублей в месяц; сумма для расчета пени: 2000 рублей; процент пени: 18,25% годовых; дней просрочено: 10 дней; база дней для расчета: 366 дней; расходы на сделку: 25,50 рублей; дополнительные проценты: 15,25 рублей", "next", "-105072"],
 ["daily_allowance", "Вычисли дневной лимит до зарплаты: обязательства и резерв еще не вычтены; резерв указан отдельно от обязательств; остаток наличных или бюджет: по бюджету; доступная сумма: 1000,03 рубля; сумма обязательств до зарплаты: 200,01 рубля; защищенный остаток: 100,01 рубля; на дату: 2028-02-28; до даты: 2 марта 2028 года", "daily", "23333"],
 ["card_grace", "Посчитай льготный период кредитки: указана исходная сумма этой выписки; платежи зачтены в погашение той же выписки; долг по выписке: 5000,01 рубля; уже погашено: 3000,29 рубля; окончание льготного периода: 2028-02-29; по состоянию на: 1 марта 2028 года", "shortfall", "199972"],
 ["card_loan_compare", "Рассчитай кредитка или кредит: обычные платежи финансируются отдельно; фиксированная ставка с равными месяцами; высвободившийся платеж не перераспределяется; новых покупок и льготного периода нет; комиссий по обоим долгам нет; доступная сумма: 600 рублей; остаток задолженности по карте: 1000 рублей; процент по кредитке: 24% годовых; ежемесячный платеж по кредитной карте: 100 рублей в месяц; остаток долга: 1100 рублей; ставка кредита: 0% годовых; ежемесячный платеж: 100 рублей в месяц; срок сценария: 3 месяца", "card_interest", "1844"],
 ["credit_holiday", "Вычисли отсрочка по кредиту: оба графика аннуитетные; без погашения тела в период каникул; ставка неизменна на весь расчетный период; текущая задолженность: 12000 рублей; ставка кредита: 12% годовых; срок кредита: 12 месяцев; длительность каникул: 2 месяца; новый срок после каникул: 12 месяцев; что делать с процентами: присоединить проценты к долгу; расходы на сделку: 0 рублей", "holiday_interest", "24120"],
 ["payoff_deadline", "Вычисли погасить к дате: первая указанная дата это дата обычного платежа; сначала досрочное погашение до начисления процентов; сокращение срока без изменения обычного платежа; проценты каждый месяц по указанной постоянной ставке; остаток долга: 1000 рублей; ставка кредита: 0% годовых; ежемесячный платеж: 200 рублей в месяц; начало расчета: 2028-01-31; до даты: 30 марта 2028 года", "prepayment", "60000"],
 ["credit_or_save", "Рассчитай взять кредит или накопить: аннуитет; общие цена и горизонт сравнения; покупка сразу в кредит или в конце срока из накоплений; ежемесячная капитализация с взносами в конце месяца; цена покупки: 12000 рублей; начальный капитал: 3000 рублей; ставка кредита: 0% годовых; доходность накоплений: 0% годовых; горизонт сценария: 3 месяца; ежемесячная страховка: 100 рублей в месяц; разовые издержки: 50 рублей", "cash_difference", "35000"],
] as const;

// Pinned local C07 callback frames (inputs, not the C09 result oracle).
export const declaredReplies={
 "minimum_down_payment": {
  "action": "compute",
  "subject": "mortgage",
  "operation": "minimum_down_payment",
  "parameters": {
   "scenario.price": "1500000",
   "loan.monthlyPayment": "100000",
   "loan.annualRate": "0",
   "loan.months": "12",
   "insurance.monthly": "10000",
   "scenario.upfrontFees": "5000"
  }
 },
 "secured_loan": {
  "action": "compute",
  "subject": "mortgage",
  "operation": "secured_loan",
  "parameters": {
   "scenario.price": "1500000",
   "mortgage.downPayment": "420000",
   "loan.annualRate": "0",
   "loan.months": "12",
   "insurance.monthly": "10000",
   "scenario.upfrontFees": "5000"
  }
 },
 "affordability": {
  "action": "compute",
  "subject": "mortgage",
  "operation": "affordability",
  "parameters": {
   "scenario.price": "1000000",
   "budget.available": "1200000",
   "budget.monthlyIncome": "500000",
   "budget.monthlyExpenses": "400000",
   "budget.reserve": "300000",
   "scenario.months": "3"
  }
 },
 "income_stress": {
  "action": "compute",
  "subject": "budget",
  "operation": "income_stress",
  "parameters": {
   "savings.initialCapital": "50000",
   "budget.monthlyIncome": "100000",
   "budget.monthlyExpenses": "90000",
   "scenario.incomeDrop": "20",
   "scenario.months": "6"
  }
 },
 "rent_increase": {
  "action": "compute",
  "subject": "budget",
  "operation": "rent_increase",
  "parameters": {
   "calendar.initial": "20000",
   "budget.monthlyIncome": "200000",
   "budget.monthlyExpenses": "160000",
   "scenario.currentRent": "50000",
   "scenario.newRent": "110000",
   "scenario.months": "3"
  }
 },
 "reserve_vacation_split": {
  "action": "compute",
  "subject": "savings",
  "operation": "reserve_vacation_split",
  "parameters": {
   "budget.available": "200000",
   "budget.reserveCurrent": "40000",
   "budget.reserveTarget": "120000",
   "budget.vacationCurrent": "10000",
   "budget.vacationTarget": "180000",
   "scenario.months": "3"
  }
 },
 "reserve_debt_compare": {
  "action": "compute",
  "subject": "savings",
  "operation": "reserve_debt_compare",
  "parameters": {
   "budget.available": "200000",
   "budget.reserve": "120000",
   "loan.remainingBalance": "300000",
   "loan.annualRate": "0",
   "loan.monthlyPayment": "10000",
   "loan.months": "3"
  }
 },
 "real_return": {
  "action": "compute",
  "subject": "investment",
  "operation": "real_return",
  "parameters": {
   "investment.netReturn": "-10",
   "investment.inflation": "-5"
  }
 },
 "loan_budget": {
  "action": "compute",
  "subject": "loan",
  "operation": "loan_budget",
  "parameters": {
   "loan.principal": "1200000",
   "loan.annualRate": "0",
   "loan.months": "12",
   "loan.payment": "annuity",
   "budget.monthlyIncome": "600050",
   "budget.monthlyCashExpenses": "485000",
   "insurance.monthly": "12525",
   "scenario.upfrontFees": "7550"
  }
 },
 "missed_payment_budget": {
  "action": "compute",
  "subject": "loan",
  "operation": "missed_payment_budget",
  "parameters": {
   "loan.monthlyPayment": "200000",
   "budget.monthlyIncome": "600000",
   "budget.monthlyExpenses": "300000",
   "scenario.penaltyBase": "200000",
   "scenario.penaltyRate": "18.25",
   "scenario.daysLate": "10",
   "scenario.yearDays": "366",
   "scenario.fees": "2550",
   "scenario.additionalInterest": "1525"
  }
 },
 "daily_allowance": {
  "action": "compute",
  "subject": "budget",
  "operation": "daily_allowance",
  "parameters": {
   "scenario.availabilityBasis": "budget",
   "budget.available": "100003",
   "budget.commitments": "20001",
   "budget.reserve": "10001",
   "calendar.asOf": "2028-02-28",
   "calendar.through": "2028-03-02"
  }
 },
 "card_grace": {
  "action": "compute",
  "subject": "credit_card",
  "operation": "card_grace",
  "parameters": {
   "card.statementAmount": "500001",
   "card.alreadyPaid": "300029",
   "card.graceThrough": "2028-02-29",
   "calendar.asOf": "2028-03-01"
  }
 },
 "card_loan_compare": {
  "action": "compute",
  "subject": "credit_card",
  "operation": "card_loan_compare",
  "parameters": {
   "budget.available": "60000",
   "card.balance": "100000",
   "card.annualRate": "24",
   "card.monthlyPayment": "10000",
   "loan.remainingBalance": "110000",
   "loan.annualRate": "0",
   "loan.monthlyPayment": "10000",
   "scenario.months": "3"
  }
 },
 "credit_holiday": {
  "action": "compute",
  "subject": "loan",
  "operation": "credit_holiday",
  "parameters": {
   "loan.remainingBalance": "1200000",
   "loan.annualRate": "12",
   "loan.months": "12",
   "loan.holidayMonths": "2",
   "scenario.holidayNewTerm": "12",
   "loan.interestTreatment": "capitalized",
   "scenario.fees": "0"
  }
 },
 "payoff_deadline": {
  "action": "compute",
  "subject": "loan",
  "operation": "payoff_deadline",
  "parameters": {
   "loan.remainingBalance": "100000",
   "loan.annualRate": "0",
   "loan.monthlyPayment": "20000",
   "calendar.asOf": "2028-01-31",
   "calendar.through": "2028-03-30"
  }
 },
 "credit_or_save": {
  "action": "compute",
  "subject": "savings",
  "operation": "credit_or_save",
  "parameters": {
   "scenario.price": "1200000",
   "savings.initialCapital": "300000",
   "loan.annualRate": "0",
   "savings.annualRate": "0",
   "scenario.months": "3",
   "insurance.monthly": "10000",
   "scenario.upfrontFees": "5000"
  }
 }
} as const;

export const olderScalarExamples=[
 ["loan_capacity", "Рассчитай кредит под заданный платеж: ставка кредита: 0% годовых; ежемесячный платеж: 999,75 рублей в месяц; срок кредита: 12 месяцев; тип платежей: аннуитет", "principal", "1199700"],
 ["loan_term", "Посчитай срок погашения кредита: аннуитет; тело кредита: 11997 рублей; размер платежа: 999,75 рублей в месяц; годовая ставка: 0% годовых", "months", "12"],
 ["fee_tariff_bounded", "Ограниченная комиссия: для одной операции по указанному тарифу; исходная сумма: 999,99 рублей; процент: 2%; постоянная часть комиссии: 10 рублей; минимальная комиссия: 2 рубля; потолок комиссии: 25 рублей; списанная комиссия: 28 рублей", "expected", "2500"],
 ["reserve", "Рассчитай размер подушки: траты в месяц: 1250,50 рублей в месяц; месяцев резерва: 3 месяца; свободные средства: 1000 рублей", "target", "375150"],
 ["cash_runway", "Посчитай на сколько хватит денег: без доходов; уже накоплено: 2501 рубль; расходы на жизнь: 1000 рублей в месяц", "months", "2"],
 ["refinance", "Вычисли рефинансирование: оба кредита аннуитетные; остаток долга: 12000 рублей; текущая ставка: 0% годовых; текущий срок: 12 месяцев; новая ставка: 0% годовых; новый срок: 24 месяца; разовые расходы: 200 рублей", "net_result", "-20000"],
 ["fee_tariff", "Расчет комиссии: на одну операцию по заданному тарифу без минимума и максимума; исходная сумма: 999,99 рублей; процент: 2%; фиксированная комиссия: 10 рублей; фактическая комиссия: 28 рублей", "expected", "3000"],
] as const;

// The previous /2 independent-pair roles are separately pinned for the new singleton.
export const olderScalarReplies={
 "loan_capacity": {
  "action": "compute",
  "subject": "loan",
  "operation": "loan_capacity",
  "parameters": {
   "loan.annualRate": "0",
   "loan.monthlyPayment": "99975",
   "loan.months": "12"
  }
 },
 "loan_term": {
  "action": "compute",
  "subject": "loan",
  "operation": "loan_term",
  "parameters": {
   "loan.principal": "1199700",
   "loan.monthlyPayment": "99975",
   "loan.annualRate": "0"
  }
 },
 "fee_tariff_bounded": {
  "action": "compute",
  "subject": "fee",
  "operation": "fee_assessment",
  "parameters": {
   "scenario.base": "99999",
   "scenario.percent": "2",
   "scenario.fixedFee": "1000",
   "scenario.minimumFee": "200",
   "scenario.maximumFee": "2500",
   "scenario.actualFee": "2800"
  }
 },
 "reserve": {
  "action": "compute",
  "subject": "reserve",
  "operation": "reserve",
  "parameters": {
   "budget.monthlyExpenses": "125050",
   "budget.reserveMonths": "3",
   "budget.available": "100000"
  }
 },
 "cash_runway": {
  "action": "compute",
  "subject": "cashflow",
  "operation": "cash_runway",
  "parameters": {
   "savings.initialCapital": "250100",
   "budget.monthlyExpenses": "100000"
  }
 },
 "refinance": {
  "action": "compute",
  "subject": "loan",
  "operation": "refinance_comparison",
  "parameters": {
   "loan.remainingBalance": "1200000",
   "refinance.currentRate": "0",
   "refinance.currentMonths": "12",
   "refinance.newRate": "0",
   "refinance.newMonths": "24",
   "refinance.upfrontFees": "20000"
  }
 },
 "fee_tariff": {
  "action": "compute",
  "subject": "fee",
  "operation": "fee_assessment",
  "parameters": {
   "scenario.base": "99999",
   "scenario.percent": "2",
   "scenario.fixedFee": "1000",
   "scenario.actualFee": "2800"
  }
 }
} as const;
