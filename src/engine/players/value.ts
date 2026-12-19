/** Player value helpers shared by contracts, trades and roster decisions. */
import type { League, Player } from '../types';
import { POS } from './positions';
import { clamp } from '../util';

/** Small market bump for decorated players (Pro Bowls, All-Pro, MVP in the last three seasons). */
export function careerBonus(lg: League, p: Player): number {
  const recent = p.aw.filter((a) => a.y >= lg.season - 2);
  let b = 0;
  for (const a of recent) b += a.a === 'MVP' ? 1.5 : /All-Pro|Player of the Year/.test(a.a) ? 0.8 : 0.3;
  return Math.min(2.5, b);
}

/** Value for keeping a player: quality now, future upside, and position importance. */
export function keepValue(lg: League, p: Player): number {
  const age = lg.season - p.born;
  const up = age <= 24 ? (p.pot - p.ovr) * 0.45 : age <= 26 ? (p.pot - p.ovr) * 0.25 : 0;
  const old = Math.max(0, age - POS[p.pos].age[1]) * 0.8;
  return p.ovr + up - old;
}

/**
 * Long-term value on an open scale (roughly: 1000 = very good young starter, 3000 = MVP quarterback).
 * Convex in OVR, which is what stops "three average players for a star" trades.
 */
export function assetValue(lg: League, p: Player): number {
  const age = lg.season - p.born;
  const [, peakEnd, dec] = POS[p.pos].age;
  const yrs = clamp(peakEnd + 2 - age, 0.6, 8);
  const eff = p.ovr + Math.max(0, p.pot - p.ovr) * (age <= 23 ? 0.6 : age <= 25 ? 0.45 : 0.2);
  const q = Math.max(0, eff - 58);
  const base = Math.pow(q / 10, 3.1) * 17;
  const longevity = clamp(0.35 + yrs * 0.13 - dec * 0.02, 0.3, 1.25);
  const inj = p.inj && p.inj.wks > 8 ? 0.8 : 1;
  const rep = clamp(0.85 + p.rep / 400, 0.85, 1.05);
  return base * longevity * Math.pow(POS[p.pos].value, 0.8) * inj * rep;
}
