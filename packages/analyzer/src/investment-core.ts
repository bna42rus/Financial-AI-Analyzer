import { monthlyBasisPointDenominator, roundSignedRatio } from './calculator-math-core.ts';

type InvestmentTerms = {
  initial: bigint;
  months: number;
  addition: bigint;
  rate: bigint;
  feeRate: bigint;
  exitFee: bigint;
  taxRate?: bigint;
  inflation?: bigint;
  coupons?: ReadonlyMap<number, bigint>;
  shocks?: ReadonlyMap<number, bigint>;
  reinvestCoupons?: boolean;
};

/** Monthly price, shock, coupon, fee, then contribution. Exit costs occur after the last row. */
export function monthlyInvestment(terms: InvestmentTerms) {
  const { initial, months, addition, rate, feeRate, exitFee, taxRate, inflation, coupons, shocks, reinvestCoupons } = terms;
  let invested = initial, cash = 0n, contributed = initial, priceResult = 0n, couponTotal = 0n, managementFees = 0n;
  let maxShortfall = 0n, realContributions = initial;
  // Exact rational price index, updated only when the scenario includes inflation.
  let priceNumerator = 1n, priceDenominator = 1n;
  const inInitialPrices = (amount: bigint) => roundSignedRatio(amount * priceDenominator, priceNumerator);
  const rows: { month: number; amount: bigint; closing: bigint }[] = [];
  for (let month = 1; month <= months; month++) {
    const gain = roundSignedRatio(invested * rate, monthlyBasisPointDenominator);
    invested += gain;
    const shockRate = shocks?.get(month);
    const shock = shockRate === undefined ? 0n : roundSignedRatio(invested * shockRate, 10_000n);
    invested += shock;
    priceResult += gain + shock;
    const coupon = coupons?.get(month) ?? 0n;
    couponTotal += coupon;
    if (reinvestCoupons) invested += coupon;
    else cash += coupon;
    const fee = roundSignedRatio(invested * feeRate, monthlyBasisPointDenominator);
    invested += addition - fee;
    managementFees += fee;
    contributed += addition;
    if (inflation !== undefined) {
      priceNumerator *= monthlyBasisPointDenominator + inflation;
      priceDenominator *= monthlyBasisPointDenominator;
      realContributions += inInitialPrices(addition);
    }
    const closing = invested + cash;
    if (contributed - closing > maxShortfall) maxShortfall = contributed - closing;
    rows.push({ month, amount: addition, closing });
  }
  const beforeTax = invested + cash - exitFee;
  const taxable = beforeTax > contributed ? beforeTax - contributed : 0n;
  const tax = taxRate === undefined ? 0n : roundSignedRatio(taxable * taxRate, 10_000n);
  const net = beforeTax - tax;
  if (contributed - net > maxShortfall) maxShortfall = contributed - net;
  return { cash, contributed, priceResult, couponTotal, managementFees, maxShortfall, net, tax, rows,
    real: inflation === undefined ? undefined : { ending: inInitialPrices(net), contributions: realContributions } };
}
