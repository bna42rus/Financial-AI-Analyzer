/** Typed output capabilities of the existing deterministic calculators.
 * Keys are semantic aliases, not freely addressable metric indexes. The
 * destination roles are deliberately narrower than the set of money fields. */
import type {GeneralCalculatorKind} from './calculation.ts';
import type {Fact} from '../report.ts';
import {registeredScenarioMetrics,depositContractMetricInventory,explicitDecisionMetricInventory,extendedDecisionMetricInventory,expressionMetricInventory} from '../financial-metrics.ts';
import type {FinancialFactRole} from '../financial-metrics.ts';
import {selectedGroupTotalFact,selectedGroupTotalLabel} from '../group-filter.ts';
import {cohortRefundFactFields} from './aggregate-read.ts';
import {isSpecializedMode,specializedFields} from './specialized-read.ts';
import {contractFact,contractLabel} from './composition-contract-terms.ts';
export type CompositionFactDescriptor={key:string;label:string;unit:Exclude<Fact['unit'],'text'>;role:FinancialFactRole;monthly?:true};
type D=CompositionFactDescriptor;
const money=(key:string,label:string,role:D['role']='money'):D=>({key,label,role,unit:'money'});
const duration=(key:string,label='Срок, месяцев'):D=>({key,label,role:'duration',unit:'count'});
const percent=(key:string,label:string):D=>({key,label,role:'percent',unit:'percent'});
const m=(index:number,label:string,role:D['role']='money')=>money('metric'+index,label,role);
const d=(index:number,label?:string)=>duration('metric'+index,label);
export const cohortRefundFactDescriptors:Record<string,D>=Object.fromEntries(Object.entries(cohortRefundFactFields).map(([key,{unit,label}])=>[key,{key,label,unit,role:unit}]));
const goalFacts={target:m(1,'Цель накопления','goal'),monthly_addition:m(2,'Расчётное ежемесячное пополнение','monthly_addition'),months:d(3),ending:m(4,'Расчётный итог накоплений')};
export const compositionCalculatorFacts:Partial<Record<GeneralCalculatorKind,Record<string,D>>>={
 deposit:{ending:money('ending','Итог вклада'),interest:money('interest','Проценты по вкладу'),contributed:money('contributed','Внесено во вклад')},
 reserve:{target:m(1,'Целевой финансовый резерв','reserve'),shortfall:m(3,'Недостающая сумма резерва','goal')},
 savings_goal:goalFacts,goal_term:goalFacts,
 loan_capacity:{principal:m(1,'Расчётная сумма кредита'),payment:m(2,'Расчётный обычный платёж','monthly_payment'),interest:m(3,'Проценты по расчётному кредиту')},
 loan_term:{months:d(1),interest:m(2,'Проценты по расчётному кредиту'),total_paid:m(3,'Всего выплат по расчётному кредиту')},
 percentage:{share:m(2,'Доля от суммы')},
 real_return:{return_percent:percent('total','Реальная доходность за заданный период')},
 secured_loan:{principal:m(1,'Тело кредита'),payment:m(2,'Регулярный платёж со страховкой','monthly_payment'),interest:m(3,'Проценты'),cost:m(6,'Расходы сверх цены покупки'),total_cost:m(7,'Все выплаты с первоначальным взносом и издержками')},
 card_grace:{shortfall:m(1,'Осталось внести по выписке','goal')},
 income_stress:{monthly_income:m(1,'Доход за месяц после снижения','monthly_income'),cashflow:m(2,'Денежный поток за месяц','monthly_money'),ending:m(3,'Остаток на конец сценария')},
 deposit_net:{interest:m(1,'Начисленные проценты'),tax:m(3,'Указанный налог'),net_result:m(4,'Чистый доход'),ending:m(5,'Взносы и чистый доход')},
 deposit_early_close:{interest:m(3,'Проценты после пересчёта'),ending:m(5,'Сумма к получению при закрытии')},
 savings_rate_change:{interest:m(2,'Проценты после изменения ставки'),change:m(3,'Разница процентов')},
 deposit_or_prepay:{net_result:m(1,'Чистые проценты по вкладу'),interest_saved:m(2,'Проценты, сэкономленные на кредите'),change:m(3,'Экономия процентов минус доход вклада')},
 cash_runway:{monthly_expenses:m(2,'Расходы за месяц','monthly_expenses'),months:d(3,'Полных месяцев, на которые хватит накоплений')},
 rent_increase:{monthly_expenses:m(1,'Расходы за месяц после повышения','monthly_expenses'),change:m(2,'Изменение свободной суммы за месяц','monthly_money'),ending:m(4,'Остаток после повышения аренды')},
 cash_schedule:{ending:m(1,'Остаток на конец срока'),shortfall:m(3,'Резерв для покрытия дефицита','goal')},
 investment_change:{ending:m(5,'Чистая стоимость после издержек'),net_result:m(6,'Финансовый результат'),cost:m(4,'Издержки')},
 tax_by_rules:{tax:m(4,'Расчётный налог')},
 insurance_case:{payout:m(2,'Расчётная выплата'),shortfall:m(3,'Непокрытая часть убытка','goal'),cost:m(5,'Общие расходы пользователя')},
 savings_schedule:{contributed:m(1,'Всего внесено'),interest:m(2,'Проценты'),ending:m(3,'Итог накоплений'),shortfall:m(4,'Осталось до цели','goal')},
 affordability:{cashflow:m(2,'Ежемесячный денежный поток','monthly_money'),ending:m(4,'В конце сценария')},
 refinance:{payment:m(2,'Новый платёж','monthly_payment'),change:m(3,'Снижение платежа','monthly_money'),net_result:m(4,'Экономия за вычетом разовых расходов'),cost:m(5,'Разовые расходы')},
};
export const compositionLoanFacts:Record<string,D>={
 principal:money('principal','Сумма кредита'),payment:money('payment','Обычный платёж','monthly_payment'),
 interest:money('interest','Проценты по кредиту'),total_paid:money('total_paid','Всего выплат по кредиту'),
 months:duration('months','Фактический расчётный срок кредита, месяцев'),interest_saved:money('interest_saved','Экономия процентов'),
};
/** Monthly monetary rates cannot silently become one-time capital. */
export function isMonthlyCompositionFact(d:D){return d.monthly===true||d.role.startsWith('monthly_');}
export function compositionFactAccepts(d:D,field:string){
 if(d.unit==='count')return d.role==='duration'&&['months','reserveMonths'].includes(field);
 if(d.unit==='percent')return d.role==='percent'&&field==='percent';
 if(field==='baseRubles')return true;
 // An explicitly selected hypothetical principal is not evidence of available
 // money or approval. A historical monthly flow is not a principal.
 if(field==='principalRubles')return !isMonthlyCompositionFact(d);
 if(field==='targetRubles')return d.role==='goal'||d.role==='reserve';
 if(field==='reserveRubles')return d.role==='reserve';
 if(field==='monthlyIncomeRubles')return d.role==='monthly_income';
 if(field==='monthlyExpensesRubles')return d.role==='monthly_expenses';
 if(field==='monthlyPaymentRubles')return d.role==='monthly_payment';
 if(field==='monthlyAdditionRubles')return d.role==='monthly_addition';
 return false;
}
export const compositionExtraFactKeys=[...new Set([...Object.values(compositionCalculatorFacts).flatMap(f=>Object.keys(f)),...Object.keys(compositionLoanFacts)])].filter(key=>!['total','monthly_average','ending','interest','contributed','principal','payment','total_paid','target','shortfall','share'].includes(key));
export const compositionExtraBindingFields=['monthlyPaymentRubles','monthlyAdditionRubles','months','reserveMonths','percent'] as const;

/** Versioned extension: keep the original R11 inventory used in historical
 * prompt fingerprints immutable. Same descriptor and role checks at runtime. */
export const standaloneInvestmentFacts:Partial<Record<GeneralCalculatorKind,Record<string,D>>>={
 bond_cashflow:{initial_cost:m(1,'Первоначальные затраты на облигации с НКД и комиссией'),coupons:m(4,'Купоны до налога'),payout:m(6,'Выплата при выходе с НКД'),cost:m(7,'Все комиссии'),ending:m(10,'Чистая сумма всех выплат'),net_result:m(11,'Финансовый результат облигаций')},
 portfolio_cashflow:{contributed:m(1,'Всего внесено'),ending:m(5,'Чистый итог инвестиционного сценария'),net_result:m(6,'Финансовый результат'),cost:m(4,'Заданные издержки и налоги'),coupons:m(10,'Купонные выплаты'),tax:m(13,'Условный налог')},
 ru_deposit_tax:{tax:m(7,'Оценочный прирост НДФЛ с процентного дохода'),net_result:m(8,'Учитываемые проценты после оценочного налога'),tax_base:m(4,'Расчётная налоговая база по процентам')},
};
export const standaloneInvestmentFactKeys=[...new Set(Object.values(standaloneInvestmentFacts).flatMap(f=>Object.keys(f)))];

/** New diagnostic facts: keep preceding inventory stable for paid receipts. */
export const investmentDiagnosticFacts:Partial<Record<GeneralCalculatorKind,Record<string,D>>>={
 ru_securities_tax:{tax_base:m(1,'Документированная база ценных бумаг'),tax:m(4,'Оценочный прирост налога')},
 bond_risk:{principal:m(1,'Базовая чистая стоимость позиции'),ending:m(2,'Чистая стоимость стресс-сценария'),shortfall:m(3,'Потеря стоимости при заданном падении'),payout:m(4,'Условное возмещение при дефолте')},
};
export const investmentDiagnosticFactKeys=[...new Set(Object.values(investmentDiagnosticFacts).flatMap(f=>Object.keys(f)))];

/** Calendar facts remain hypothetical; no "available balance" or monthly flow binding. */
export const cashflowCalendarFacts:Partial<Record<GeneralCalculatorKind,Record<string,D>>>={cashflow_calendar:{ending:m(1,'Итог заданного плана'),shortfall:m(3,'Дополнительные средства для сохранения резерва в стресс-сценарии','goal'),reserve:m(6,'Защищённый резерв по заданному плану','reserve')}};
export const cashflowCalendarFactKeys=['ending','shortfall','reserve'];


/** Current registered fact inventory, derived from stable output IDs and
 * explicit dimensional roles. Non-bindable outputs (e.g. daily money and
 * event counts) remain inspectable but never become monthly rates/capital. */
export const registeredScenarioFacts:Partial<Record<GeneralCalculatorKind,Record<string,D>>>=Object.fromEntries(
 Object.entries(registeredScenarioMetrics).map(([kind,metrics])=>[kind,Object.fromEntries(Object.entries(metrics).flatMap(([key,definition])=>
 definition.bindRole?[[key,{key:'semantic:'+key,label:definition.labels[0]!,unit:definition.unit,role:definition.bindRole}]]:[]))])
);
export const registeredScenarioFactKeys=[...new Set(Object.values(registeredScenarioFacts).flatMap(f=>Object.keys(f??{})))];
export const depositContractFacts:Partial<Record<GeneralCalculatorKind,Record<string,D>>>=Object.fromEntries(
 Object.entries(depositContractMetricInventory).map(([kind,metrics])=>[kind,Object.fromEntries(Object.entries(metrics).flatMap(([key,definition])=>
 definition.bindRole?[[key,{key:'semantic:'+key,label:definition.labels[0]!,unit:definition.unit,role:definition.bindRole}]]:[]))])
);
export const depositContractFactKeys=['contributed','interest','ending','tax'];
export const explicitDecisionFacts:Partial<Record<GeneralCalculatorKind,Record<string,D>>>=Object.fromEntries(
 Object.entries(explicitDecisionMetricInventory).map(([kind,metrics])=>[kind,Object.fromEntries(Object.entries(metrics).flatMap(([key,definition])=>
 definition.bindRole?[[key,{key:'semantic:'+key,label:definition.labels[0]!,unit:definition.unit,role:definition.bindRole}]]:[]))])
);
export const explicitDecisionFactKeys=[...new Set(Object.values(explicitDecisionFacts).flatMap(f=>Object.keys(f??{})))];
export const extendedDecisionFacts:Partial<Record<GeneralCalculatorKind,Record<string,D>>>=Object.fromEntries(Object.entries(extendedDecisionMetricInventory).map(([kind,entries])=>[kind,Object.fromEntries(Object.entries(entries).flatMap(([key,d])=>d.bindRole?[[key,{key:'semantic:'+key,label:d.labels[0]!,unit:d.unit,role:d.bindRole}]]:[]))]));
export const extendedDecisionFactKeys=[...new Set(Object.values(extendedDecisionFacts).flatMap(f=>Object.keys(f??{})))];
export const expressionFacts:Partial<Record<GeneralCalculatorKind,Record<string,D>>>=Object.fromEntries(Object.entries(expressionMetricInventory).map(([kind,entries])=>[kind,Object.fromEntries(Object.entries(entries).flatMap(([key,d])=>d.bindRole?[[key,{key:'semantic:'+key,label:d.labels[0]!,unit:d.unit,role:d.bindRole}]]:[]))]));
export const expressionFactKeys=[...new Set(Object.values(expressionFacts).flatMap(f=>Object.keys(f??{})))];
export function calculatorCompositionFacts(kind:GeneralCalculatorKind):Record<string,D>|undefined{
 return compositionCalculatorFacts[kind]??standaloneInvestmentFacts[kind]??investmentDiagnosticFacts[kind]??cashflowCalendarFacts[kind]??registeredScenarioFacts[kind]??depositContractFacts[kind]??explicitDecisionFacts[kind]??extendedDecisionFacts[kind]??expressionFacts[kind];
}
/** Explicitly selected capital is a hypothetical next scenario input, not
 * a confirmed account balance. The new destination roles are deliberately
 * not added to legacy model-facing enum/prompt inventories. */
export const explicitCapitalFields=['initialRubles','downPaymentRubles','cashRubles'] as const;
const fundingSources=new Set<string>(['deposit','deposit_net','deposit_early_close','savings_goal','goal_term','savings_schedule','portfolio_cashflow','investment_change','bond_cashflow']);
export function explicitCapitalFact(kind:string,fact:string,field:string){
 return (explicitCapitalFields as readonly string[]).includes(field)&&fact==='ending'&&fundingSources.has(kind);
}
// Historical inventories above are intentionally unchanged.
export const specialReportFactDescriptors:Record<'monthly_report'|'savings_review',Record<string,D>>={
 monthly_report:{report_expenses:money('report_expenses','Расходы по месячному отчёту'),report_loan_payments:money('report_loan_payments','Фактические выплаты по кредитам')},
 savings_review:{saved_plan_base:money('saved_plan_base','Исходная база плана'),planned_saving:money('planned_saving','Плановая экономия'),actual_expenses:money('actual_expenses','Фактические расходы следующего месяца'),observed_saving:money('observed_saving','Наблюдаемая экономия'),savings_variance:money('savings_variance','Отклонение от плановой экономии')}
};
export const specialReportFactKeys=Object.values(specialReportFactDescriptors).flatMap(f=>Object.keys(f));
const factAliases:Readonly<Record<string,readonly string[]>>={
 [contractFact]:['условия договора','условия банковского договора'],
 goal_monthly_capacity:['доступно для накоплений в месяц'],
 cohort_refund_share:['доля возвратов'],cohort_purchase_total:['валовая сумма покупок'],cohort_refund_total:['сумма связанных возвратов'],
 leading_transfer_total:['сумма переводов лидеру','сумма переводов получателю с наибольшим количеством'],
 selection_total:['итог','сумма','сумма выбранных операций'],selection_count:['число операций','количество выбранных операций'],
 transfers_before_rename:['сумма переводов до переименования'],transfers_after_rename:['сумма переводов после переименования'],
 total:['итог','сумма по операциям','сумма за период','всего'],
 monthly_average:['среднемесячное значение','среднемесячные расходы','среднемесячные доходы','в среднем за месяц'],
 ending:['итог','итоговая сумма','итог накоплений','итог вклада','накопленная сумма','конечная сумма'],
 interest:['проценты','начисленные проценты','переплата по процентам'],
 contributed:['взносы','внесено','всего внесено'],
 principal:['сумма кредита','тело кредита','основной долг'],
 payment:['платеж','ежемесячный платеж','обычный платеж'],
 total_paid:['всего выплат','общая сумма выплат'],
 months:['срок','срок в месяцах','месяцы'],
 target:['цель','целевой резерв','целевая сумма'],
 shortfall:['дефицит','нехватка','недостающая сумма'],
 share:['доля','рассчитанный процент от суммы'],
 monthly_addition:['ежемесячный взнос','ежемесячное пополнение'],
 monthly_income:['ежемесячный доход','доход за месяц'],
 monthly_expenses:['ежемесячные расходы','расходы за месяц'],
 return_percent:['реальная доходность','доходность за период'],
 interest_saved:['экономия процентов'],
 net_result:['чистый доход','чистый результат'],
 tax:['налог','сумма налога'],
 payout:['выплата'],
 cost:['расходы','издержки'],
 total_cost:['все выплаты','общие расходы'],
 change:['разница','изменение'],
 cashflow:['денежный поток'],
 coupons:['купоны'],
 initial_cost:['начальные затраты'],
 reserve:['резерв'],
 tax_base:['налоговая база'],
 report_expenses:['расходы','расходы по отчёту','общие расходы'],report_loan_payments:['выплаты по кредитам','платежи по кредитам'],saved_plan_base:['исходная база','база плана'],planned_saving:['плановая экономия','план экономии'],actual_expenses:['фактические расходы'],observed_saving:['наблюдаемая экономия','фактическая экономия'],savings_variance:['отклонение от плана','отклонение от плановой экономии'],
};
const fold=(s:string)=>s.toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
/** Resolve names only in the actual earlier tool inventory. Ambiguous
 * aliases are not chosen by order or a default metric index. */
export function explicitFactKey(kind:string,phrase:string,metric?:string|null,groupFiltered=false){
 const q=fold(phrase);
 const facts=kind==='read'?{
  total:{label:'Сумма по выбранным операциям'},
  ...(groupFiltered?{[selectedGroupTotalFact]:{label:selectedGroupTotalLabel}}:{}),
  ...(['income','expenses','gross_expenses'].includes(metric??'')?{monthly_average:{label:metric==='income'?'Среднемесячные доходы':'Среднемесячные расходы'}}:{})
 }:kind==='contract_terms'?{[contractFact]:{label:contractLabel}}:kind==='goal'?{...goalFacts,goal_monthly_capacity:{label:'Расчётная сумма для накоплений в месяц'}}:
  kind==='loan'?compositionLoanFacts:kind==='refund_cohort'?cohortRefundFactDescriptors:kind==='monthly_report'||kind==='savings_review'?specialReportFactDescriptors[kind]:isSpecializedMode(kind)?specializedFields(kind):calculatorCompositionFacts(kind as GeneralCalculatorKind);
 if(!facts)return null;
 const matches=Object.entries(facts).filter(([key,d])=>{
  // A named income average must not read an expense average and vice versa.
  if(key==='monthly_average'&&(/доход/u.test(q)&&metric!=='income'||/расход/u.test(q)&&!['expenses','gross_expenses'].includes(metric??'')))return false;
  return q===key||q===fold(d.label)||factAliases[key]?.some(a=>fold(a)===q);
 }).map(([key])=>key);
 return matches.length===1?matches[0]!:null;
}

/** Source matching can reuse a registered native monthly-report metric, not an arbitrary model-selected title. */
export function registeredMonthlyMetricNames(metric:string):readonly string[]{
 const key='report_'+metric;
 return Object.hasOwn(specialReportFactDescriptors.monthly_report,key)?factAliases[key]??[]:[];
}
