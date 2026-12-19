/**
 * Seeded RNG (mulberry32). The generator state is a single uint32 stored on the host object
 * (League or GameState), so saving the host saves the RNG and replays are deterministic.
 */
export interface RngHost {
  rng: number;
}

export function rand(h: RngHost): number {
  h.rng = (h.rng + 0x6d2b79f5) >>> 0;
  let t = h.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
/** Integer in [a, b] inclusive. */
export const randInt = (h: RngHost, a: number, b: number): number => a + Math.floor(rand(h) * (b - a + 1));
export const randRange = (h: RngHost, a: number, b: number): number => a + rand(h) * (b - a);
export const chance = (h: RngHost, p: number): boolean => rand(h) < p;
export const pick = <T>(h: RngHost, arr: readonly T[]): T => arr[Math.floor(rand(h) * arr.length)];

export function gauss(h: RngHost, mean = 0, sd = 1): number {
  const u = Math.max(1e-9, rand(h));
  const v = rand(h);
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function weighted<T>(h: RngHost, items: readonly T[], w: (t: T, i: number) => number): T {
  let sum = 0;
  const ws: number[] = new Array(items.length);
  for (let i = 0; i < items.length; i++) {
    const x = Math.max(0, w(items[i], i));
    ws[i] = x;
    sum += x;
  }
  let r = rand(h) * sum;
  for (let i = 0; i < items.length; i++) {
    r -= ws[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}

export function shuffle<T>(h: RngHost, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand(h) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Derives an independent seed, used so each game has its own stream. */
export function hashSeed(...parts: (number | string)[]): number {
  let h = 2166136261;
  for (const ch of parts.join('|')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
