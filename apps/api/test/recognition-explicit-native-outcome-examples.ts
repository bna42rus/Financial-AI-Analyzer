import {declaredExamples,olderScalarExamples} from './recognition-declared-finance-examples.ts';
import {alternativeExamples} from './recognition-alternative-c07-examples.ts';
export const command=/^(?:Рассчитай|Посчитай|Вычисли) /u;
const extra=[
 ['deposit','Рассчитай вклад: сумма 2300 рублей; ставка 12% годовых; срок 6 месяцев; капитализация нет'],
 ['savings_goal','Рассчитай ежемесячный взнос на цель: цель 50000 рублей; начальная сумма 2000 рублей; ставка накоплений 0% годовых; срок накопления 6 месяцев'],
 ['goal_term','Рассчитай срок накопления: ежемесячное пополнение 3000 рублей; начальная сумма 2000 рублей; ставка накоплений 0% годовых; цель 50000 рублей'],
 ['loan','Рассчитай кредит: сумма кредита: 12000 рублей; ставка кредита: 0% годовых; срок кредита: 12 месяцев; тип платежей: аннуитет'],
 ['percentage','Посчитай 15% от 2847 рублей'],
] as const;
export const explicitOutcomeExamples=[...declaredExamples,...olderScalarExamples.map(x=>[x[0],command.test(x[1])?x[1]:'Вычисли '+x[1]] as const),...alternativeExamples,...extra].filter(x=>command.test(x[1]));
