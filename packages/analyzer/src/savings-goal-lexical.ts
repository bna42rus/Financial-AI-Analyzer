/** Existing native goal notation shared by both source adapters. The
 * owner's registry layout, not the label alone, decides the permitted role. */
export const savingsGoalLexical=Object.freeze({
 titles:Object.freeze(['ежемесячный взнос на цель','накопить к сроку'] as const),
 termTitles:Object.freeze(['срок накопления'] as const),
 fields:Object.freeze({targetRubles:'цель',initialRubles:'начальная сумма',monthlyAdditionRubles:'ежемесячное пополнение'} as const),
});
