/** Existing native fixed-goal notation shared by both source adapters. These
 * labels are not aliases outside a separately established savings_goal owner. */
export const savingsGoalLexical=Object.freeze({
 titles:Object.freeze(['ежемесячный взнос на цель','накопить к сроку'] as const),
 fields:Object.freeze({targetRubles:'цель',initialRubles:'начальная сумма'} as const),
});
