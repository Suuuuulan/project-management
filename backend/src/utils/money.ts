import Decimal from 'decimal.js';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type Num = string | number | Decimal | null | undefined;

export const D = (v: Num): Decimal => {
  if (v === null || v === undefined || v === '') return new Decimal(0);
  return new Decimal(v as any);
};

export const round2 = (v: Num): string => D(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
export const round4 = (v: Num): string => D(v).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);
export const add = (a: Num, b: Num): Decimal => D(a).plus(D(b));
export const sub = (a: Num, b: Num): Decimal => D(a).minus(D(b));
export const mul = (a: Num, b: Num): Decimal => D(a).times(D(b));
export const div = (a: Num, b: Num): Decimal => D(a).dividedBy(D(b || 1));
export const sum = (values: Num[]): Decimal => values.reduce<Decimal>((acc, v) => acc.plus(D(v)), new Decimal(0));
export const gt = (a: Num, b: Num): boolean => D(a).greaterThan(D(b));
export const lt = (a: Num, b: Num): boolean => D(a).lessThan(D(b));
export const max0 = (a: Num): Decimal => (D(a).lessThan(0) ? new Decimal(0) : D(a));
export const pct = (part: Num, total: Num): string => {
  if (D(total).lessThanOrEqualTo(0)) return '0.00';
  return D(part).dividedBy(D(total)).times(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
};
