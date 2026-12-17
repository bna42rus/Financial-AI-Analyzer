export interface RecognitionWorkBudget {
  tick(amount?: number): void;
}

export class RecognitionWorkLimit extends Error {
  constructor() { super('ANALYZER_WORK_LIMIT'); }
}

/** One allowance shared by source proof, materialization, solve, and rendering. */
export function recognitionWorkBudget(deadline: number, now: () => number = () => performance.now(), limit = 65536): RecognitionWorkBudget {
  if (!Number.isFinite(deadline) || !Number.isSafeInteger(limit) || limit < 1 || limit > 65536) {
    throw new TypeError('ANALYZER_BUDGET_INVALID');
  }
  let remaining = limit;
  return {
    tick(amount = 1) {
      if (!Number.isSafeInteger(amount) || amount < 0) throw new TypeError('ANALYZER_BUDGET_INVALID');
      if (amount > remaining || now() >= deadline) throw new RecognitionWorkLimit();
      remaining -= amount;
    },
  };
}
