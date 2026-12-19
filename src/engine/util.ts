export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
export const clamp99 = (x: number): number => Math.round(clamp(x, 1, 99));
export const avg = (a: number[]): number => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
export const sum = (a: number[]): number => a.reduce((s, x) => s + x, 0);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const round = (x: number, d = 0): number => Math.round(x * 10 ** d) / 10 ** d;
export const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));

/** Piecewise-linear interpolation over sorted [x, y] points. */
export function curve(points: readonly (readonly [number, number])[], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (x <= points[i][0]) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return points[points.length - 1][1];
}

/** Money is stored in thousands of dollars. */
export const money = (k: number): string => {
  const a = Math.abs(k);
  const s = k < 0 ? '-' : '';
  return a >= 1000 ? `${s}$${(a / 1000).toFixed(a >= 99950 ? 0 : 1)}M` : `${s}$${Math.round(a)}K`;
};
export const heightStr = (inches: number): string => `${Math.floor(inches / 12)}'${inches % 12}"`;
export const groupBy = <T, K extends string | number>(arr: T[], f: (t: T) => K): Record<K, T[]> => {
  const o = {} as Record<K, T[]>;
  for (const x of arr) (o[f(x)] ??= []).push(x);
  return o;
};
