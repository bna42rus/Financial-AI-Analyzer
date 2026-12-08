/** Semantic calculator metric inventory. Legacy positions are compatibility
 * aliases only; no financial decision reads a metric by array position.
 * New results carry stable IDs; historical arrays without IDs use exact legacy labels. */
type Unit='money'|'count'|'percent';
type Definition={legacy:string;labels:readonly string[];unit:Unit};
type MetricResult={kind:string;input?:{kind:string};metrics:readonly {metricId?:string;label:string;value:string;unit:string}[]};
const metric=(position:number,labels:string|readonly string[],unit:Unit='money'):Definition=>({legacy:'metric'+position,labels:typeof labels==='string'?[labels]:labels,unit});
export const financialMetrics:Readonly<Record<string,Readonly<Record<string,Definition>>>>={
 reserve:{target:metric(1,"Целевой резерв"),shortfall:metric(3,"Осталось накопить")},
 savings_goal:{target:metric(1,"Цель"),monthly_addition:metric(2,"Пополнение в конце месяца"),months:metric(3,"Срок, месяцев","count"),ending:metric(4,"Итог накоплений")},
 loan_capacity:{principal:metric(1,"Расчётная сумма кредита"),payment:metric(2,"Обычный платёж"),interest:metric(3,"Проценты")},
 loan_term:{months:metric(1,"Срок, месяцев","count"),interest:metric(2,"Проценты"),total_paid:metric(3,"Всего выплат")},
 percentage:{share:metric(2,"Доля от суммы")},
 secured_loan:{principal:metric(1,"Тело кредита"),payment:metric(2,"Регулярный платёж со страховкой"),interest:metric(3,"Проценты"),cost:metric(6,"Расходы сверх цены покупки"),total_cost:metric(7,"Итого вместе с первоначальным взносом")},
 card_grace:{shortfall:metric(1,"Осталось внести по сумме выписки")},
 income_stress:{monthly_income:metric(1,"Доход после снижения"),cashflow:metric(2,"Изменение за месяц"),ending:metric(3,"Остаток на конец сценария"),first_shortage:metric(4,"Первый месяц с дефицитом","count")},
 deposit_net:{interest:metric(1,"Начисленные проценты"),tax:metric(3,"Указанный налог"),net_result:metric(4,"Чистый доход"),ending:metric(5,"Сумма взносов и чистого дохода")},
 deposit_early_close:{interest:metric(3,"Проценты после пересчёта"),ending:metric(5,"Сумма к получению при закрытии")},
 savings_rate_change:{interest:metric(2,"Проценты после изменения ставки"),change:metric(3,"Разница процентов")},
 deposit_or_prepay:{net_result:metric(1,"Чистые проценты по вкладу"),interest_saved:metric(2,"Проценты, сэкономленные на кредите"),change:metric(3,"Экономия процентов минус доход вклада")},
 cash_runway:{monthly_expenses:metric(2,"Расходы за месяц"),months:metric(3,"Полных месяцев","count")},
 rent_increase:{monthly_expenses:metric(1,"Расходы за месяц после повышения"),change:metric(2,"Изменение свободной суммы за месяц"),ending:metric(4,"Остаток после повышения аренды")},
 cash_schedule:{ending:metric(1,"Остаток на конец срока"),shortfall:metric(3,"Резерв для покрытия дефицита")},
 investment_change:{ending:metric(5,["Чистая стоимость после издержек","Итог после заданных издержек и налогов"]),net_result:metric(6,"Финансовый результат"),cost:metric(4,["Комиссии","Все издержки","Все заданные издержки и налоги"]),management_fees:metric(7,"Регулярные комиссии"),exit_fee:metric(8,"Комиссия при выходе"),capital_shortfall:metric(9,"Максимальный дефицит относительно внесённых средств"),coupons:metric(10,"Выплаты купонов за срок"),tax:metric(13,"Расчётный налог"),real_ending:metric(14,"Итог в покупательной способности начала периода"),real_result:metric(16,"Реальный финансовый результат")},
 tax_by_rules:{tax:metric(4,"Налог")},
 insurance_case:{payout:metric(2,"Расчётная выплата"),shortfall:metric(3,"Непокрытая часть убытка"),cost:metric(5,"Общие расходы пользователя")},
 savings_schedule:{contributed:metric(1,"Всего внесено"),interest:metric(2,"Проценты"),ending:metric(3,"Итог накоплений"),shortfall:metric(4,"Осталось до цели")},
 affordability:{cashflow:metric(2,"Ежемесячный денежный поток"),ending:metric(4,"В конце сценария")},
 refinance:{payment:metric(2,"Новый платёж"),change:metric(3,"Снижение платежа"),net_result:metric(4,"Экономия процентов за вычетом разовых расходов"),cost:metric(5,"Разовые расходы")},
 bond_cashflow:{initial_cost:metric(1,"Первоначальные затраты с НКД и комиссией"),coupons:metric(4,"Купоны до заданного налога"),payout:metric(6,"Выплата при выходе с НКД"),cost:metric(7,"Все комиссии"),ending:metric(10,"Чистая сумма всех выплат после заданных удержаний"),net_result:metric(11,"Финансовый результат")},
 portfolio_cashflow:{contributed:metric(1,"Всего внесено"),ending:metric(5,"Итог после заданных издержек и налогов"),net_result:metric(6,"Финансовый результат"),cost:metric(4,"Все заданные издержки и налоги"),coupons:metric(10,"Выплаты купонов за срок"),tax:metric(13,"Расчётный налог"),capital_shortfall:metric(9,"Максимальный дефицит относительно внесённых средств"),real_result:metric(16,"Реальный финансовый результат")},
 ru_deposit_tax:{tax:metric(7,"Оценка прироста НДФЛ из-за процентного дохода"),net_result:metric(8,"Учитываемые проценты после оценочного налога"),tax_base:metric(4,"Налоговая база по процентам")},
 ru_securities_tax:{tax_base:metric(1,"Подтверждённая или рассчитанная по документированным компонентам налоговая база"),tax:metric(4,"Оценка прироста НДФЛ от этой базы")},
 bond_risk:{principal:metric(1,"Базовая чистая стоимость позиции"),ending:metric(2,"Чистая стоимость после заданного падения цены"),shortfall:metric(3,"Убыток от падения цены"),payout:metric(4,"Условное возмещение в сценарии дефолта")},
 cashflow_calendar:{ending:metric(1,"Остаток к концу срока (все заданные доходы)"),shortfall:metric(3,"Дополнительные средства для сохранения резерва без условных доходов"),reserve:metric(6,"Заданный защищённый резерв")},
 goal_term:{target:metric(1,"Цель"),monthly_addition:metric(2,"Пополнение в конце месяца"),months:metric(3,"Срок, месяцев","count"),ending:metric(4,"Итог накоплений")},
};
export function financialMetric(result:unknown,key:string,unit?:Unit):string|null{
 if(!result||typeof result!=='object'||!('kind'in result)||!('metrics'in result)||!Array.isArray(result.metrics))return null;
 const r=result as MetricResult;
 if(r.input&&r.input.kind!==r.kind)return null;
 const inventory=Object.hasOwn(financialMetrics,r.kind)?financialMetrics[r.kind]:undefined;
 const d=inventory&&Object.hasOwn(inventory,key)?inventory[key]:undefined;
 if(!d||unit&&d.unit!==unit)return null;
 const tagged=r.metrics.some(m=>m.metricId!==undefined);
 const found=r.metrics.filter(m=>tagged?m.metricId===key:d.labels.includes(m.label));
 return found.length===1&&found[0]!.unit===d.unit&&/^-?(?:0|[1-9][0-9]*)$/u.test(found[0]!.value)?found[0]!.value:null;
}
export function requiredFinancialMetric(result:unknown,key:string,unit?:Unit):string{
 const value=financialMetric(result,key,unit);if(value===null)throw new TypeError('TASK_RESULT_KIND_MISMATCH');return value;
}
