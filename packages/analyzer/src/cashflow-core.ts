export type CashflowDay = { confirmed: bigint; conditional: bigint; mandatory: bigint; discretionary: bigint; savings: bigint };
export const emptyCashflowDay = (): CashflowDay => ({ confirmed: 0n, conditional: 0n, mandatory: 0n, discretionary: 0n, savings: 0n });
type CashflowRow = CashflowDay & { date: string; netChange: bigint; closing: bigint; conservativeClosing: bigint;
  intraday: bigint; stressIntraday: bigint };
const min = (a: bigint, b: bigint) => a < b ? a : b;

/** The input contains ordered, distinct dates with flows already classified and summed. */
export function datedCashflow(initial: bigint, reserve: bigint, asOf: string, days: Iterable<readonly [string, CashflowDay]>, includeRows: boolean) {
  let balance = initial, conservative = initial, lowest = initial, stressLowest = initial, endOfDayLowest = initial;
  let firstShortageDate: string | null = null, conservativeFirstShortageDate: string | null = null;
  let firstReserveBreachDate: string | null = initial < reserve ? asOf : null;
  let conservativeFirstReserveBreachDate = firstReserveBreachDate;
  const totals = emptyCashflowDay();
  const rows: CashflowRow[] = [];
  for (const [date, flow] of days) {
    // The existing conservative intraday policy evaluates outflows before inflows.
    const outflow = flow.mandatory + flow.discretionary + flow.savings;
    const intraday = balance - outflow, stressIntraday = conservative - outflow;
    balance = intraday + flow.confirmed + flow.conditional;
    conservative = stressIntraday + flow.confirmed;
    lowest = min(lowest, intraday);
    stressLowest = min(stressLowest, stressIntraday);
    endOfDayLowest = min(endOfDayLowest, balance);
    if (intraday < 0n && firstShortageDate === null) firstShortageDate = date;
    if (stressIntraday < 0n && conservativeFirstShortageDate === null) conservativeFirstShortageDate = date;
    if (intraday < reserve && firstReserveBreachDate === null) firstReserveBreachDate = date;
    if (stressIntraday < reserve && conservativeFirstReserveBreachDate === null) conservativeFirstReserveBreachDate = date;
    totals.confirmed += flow.confirmed;
    totals.conditional += flow.conditional;
    totals.mandatory += flow.mandatory;
    totals.discretionary += flow.discretionary;
    totals.savings += flow.savings;
    if (includeRows) rows.push({ ...flow, date, netChange: flow.confirmed + flow.conditional - outflow, closing: balance,
      conservativeClosing: conservative, intraday, stressIntraday });
  }
  return { balance, conservative, lowest, stressLowest, endOfDayLowest, firstShortageDate, firstReserveBreachDate,
    conservativeFirstShortageDate, conservativeFirstReserveBreachDate, totals, rows };
}
