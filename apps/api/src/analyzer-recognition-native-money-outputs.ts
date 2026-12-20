/** Exact finite RUB outcomes admitted by the existing native deposit/loan
 * scalar adapter. The same row defines the C04 named output and the C09
 * receipt locator/role; payment cadence, tables and display are not money
 * transfers. Each caller still needs independently proved source/destination. */
export type RecognitionNativeMoneyOutput=Readonly<{
 owner:'deposit'|'loan';output:string;flow:'stock'|'once_amount'|'period_total';locator:string;
}>;
export const recognitionNativeMoneyOutputs:readonly RecognitionNativeMoneyOutput[]=Object.freeze(([
 {owner:'deposit',output:'deposit.ending',flow:'stock',locator:'endingMinor'},
 {owner:'deposit',output:'deposit.interest',flow:'period_total',locator:'interestMinor'},
 {owner:'deposit',output:'deposit.contributed',flow:'period_total',locator:'contributedMinor'},
 {owner:'loan',output:'loan.principal',flow:'once_amount',locator:'principalMinor'},
 {owner:'loan',output:'loan.interest',flow:'period_total',locator:'interestMinor'},
 {owner:'loan',output:'loan.total_paid',flow:'period_total',locator:'totalPaidMinor'},
] as const satisfies readonly RecognitionNativeMoneyOutput[]).map(row=>Object.freeze(row)));

/** A catalog entity can be an incidental proper substring of a complete
 * named output cell, never the whole cell or a crossing/outside operand. */
export function isStrictRecognitionMoneyOutputAnnotation(token:Readonly<{start:number;end:number}>,cell:Readonly<{start:number;end:number}>){
 return token.start>=cell.start&&token.end<=cell.end&&(token.start>cell.start||token.end<cell.end);
}
