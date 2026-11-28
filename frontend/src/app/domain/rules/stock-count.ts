export type CountOutcome = 'surplus' | 'shortage' | 'none';

export interface CountDifference {
  /** Counted minus the system quantity: positive is a surplus, negative a shortage. */
  readonly difference: number;
  readonly outcome: CountOutcome;
}

/** Rounds away binary noise (0.1 + 0.2) the way quantities are stored: three decimals. */
const clean = (value: number) => Math.round(value * 1000) / 1000;

/** The difference a stock count would post: what was counted against what the system holds at that place. */
export function countDifference(systemQuantity: number, countedQuantity: number): CountDifference {
  const difference = clean(clean(countedQuantity) - clean(systemQuantity));
  return { difference, outcome: difference > 0 ? 'surplus' : difference < 0 ? 'shortage' : 'none' };
}
