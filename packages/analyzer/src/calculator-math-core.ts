/** Exact half-up rounding for a nonnegative magnitude and positive divisor. */
export function roundNonnegativeRatio(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / 2n) / denominator;
}

export const monthlyBasisPointDenominator = 120_000n;

export function roundSignedRatio(numerator: bigint, denominator: bigint): bigint {
  return numerator < 0n ? -roundNonnegativeRatio(-numerator, denominator) : roundNonnegativeRatio(numerator, denominator);
}

/** Both rates describe the same period, and the price index is positive. */
export function realReturnRate(netBps: bigint, inflationBps: bigint): string {
  const scaled = roundSignedRatio((netBps - inflationBps) * 10_000n, 10_000n + inflationBps);
  const magnitude = scaled < 0n ? -scaled : scaled;
  return (scaled < 0n ? '-' : '') + (magnitude / 100n).toString() + '.' + (magnitude % 100n).toString().padStart(2, '0');
}
