/** Draft-class generation, combine numbers and the scouting fog of war. */
import type { League, Player, Pos } from '../types';
import { chance, gauss, pick, rand, randInt, weighted } from '../rng';
import { clamp, clamp99, curve } from '../util';
import { POS, POSITIONS } from '../players/positions';
import { makePlayer } from '../players/make';
import { perk, staffOf } from '../league/core';

export const REGIONS = ['Northeast', 'South', 'Midwest', 'Texas & Plains', 'West'];
const MED = ['Chronic knee issue', 'Shoulder surgery history', 'Recurring hamstring trouble', 'Back concerns', 'Two concussions in college', 'Foot stress fracture'];

/** Creates ~275 prospects. Talent is drawn on an overall-pick-like scale so every class has stars, starters and camp bodies. */
export function generateClass(lg: League, cls: number): void {
  const strength = gauss(lg, 0, 0.8);
  const list: { pos: Pos; n: number }[] = [];
  for (const pos of POSITIONS) {
    const n = Math.max(1, Math.round(POS[pos].draft * (0.85 + rand(lg) * 0.3)));
    for (let i = 0; i < n; i++) list.push({ pos, n });
  }
  for (const { pos } of list) {
    // quality percentile: skewed, a few blue-chippers per class
    const z = Math.pow(rand(lg), 1.9);
    const special = pos === 'K' || pos === 'P' || pos === 'LS' || pos === 'FB';
    const ovr = clamp(50 + z * 25 + strength + gauss(lg, 0, 2) + (special ? 6 : 0), 42, 83);
    const age = weighted(lg, [21, 22, 23, 24], (a) => (a === 22 ? 5 : a === 21 ? 2.5 : a === 23 ? 3 : 1));
    const p = makePlayer(lg, pos, ovr, age, { tid: -2, exp: 0, fit: 35, mor: 75, rep: 55 });
    const boom = gauss(lg, 0, 5);
    p.pot = Math.round(clamp(p.ovr + 4 + Math.abs(gauss(lg, 6, 5.5)) + (23 - age) * 1.2 + z * 4, p.ovr + 1, 99));
    p.born = cls - age;
    if (chance(lg, 0.1)) p.per.ego = clamp99(p.per.ego + 25);
    if (chance(lg, 0.07)) {
      p.r.dis = clamp99(p.r.dis - 25);
      p.rep = 35;
    }
    const med = chance(lg, 0.09) ? pick(lg, MED) : null;
    if (med) p.r.inj = clamp99(p.r.inj + 25);
    p.sc = {
      lvl: 0, errO: gauss(lg, 0, 1), errP: gauss(lg, 0, 1), combine: null, interviewed: false, proDay: false, med, boom, cls, region: pick(lg, REGIONS), ai: gauss(lg, 0, 2.6),
    };
    lg.players.push(p);
  }
}

export const FORTY_OF = (spd: number): number => curve([[40, 5.5], [52, 5.35], [60, 5.17], [67, 5.0], [74, 4.84], [80, 4.7], [85, 4.6], [89, 4.5], [93, 4.41], [96, 4.33], [99, 4.25]], spd);
export function runCombine(lg: League, p: Player): void {
  if (!p.sc || p.sc.combine) return;
  const r = p.r;
  const heavy = p.wt > 270;
  p.sc.combine = {
    forty: Math.round((FORTY_OF(r.spd) + gauss(lg, 0, 0.035)) * 100) / 100,
    bench: Math.round(clamp((heavy ? (r.str - 62) * 0.85 : (r.str - 40) * 0.6) + gauss(lg, 0, 2), 3, 45)),
    vert: Math.round(clamp(24 + (r.jmp - 45) * 0.31 + gauss(lg, 0, 1.2), 20, 46) * 2) / 2,
    broad: Math.round(clamp(92 + ((r.jmp + r.acc) / 2 - 50) * 0.83 + gauss(lg, 0, 2.5), 84, 140)),
    cone: Math.round((8.3 - (r.agi - 50) * 0.034 + gauss(lg, 0, 0.07)) * 100) / 100,
    shuttle: Math.round((5.02 - (r.agi - 50) * 0.0205 + gauss(lg, 0, 0.05)) * 100) / 100,
  };
}

/** Standard error (rating points) of the user's reports at each scouting level. */
export function scoutSd(lg: League, lvl: number): number {
  const hs = staffOf(lg, lg.user, 'HS')?.evl ?? 45;
  const base = [8, 5.2, 3.1, 1.6][clamp(lvl, 0, 3)];
  return base * clamp(1.5 - (hs - 40) * 0.012 - perk(lg, 'scout') * 0.08, 0.55, 1.5) * [0.8, 1, 1.15, 1.35][lg.set.diff];
}
export interface ScoutView { lo: number; hi: number; mid: number; potLo: number; potHi: number; exact: boolean }
/** What the user sees. The centre is off by a hidden error, so bad scouts can be confidently wrong. */
export function scoutView(lg: League, p: Player): ScoutView {
  if (!p.sc || !lg.set.fog) return { lo: p.ovr, hi: p.ovr, mid: p.ovr, potLo: p.pot, potHi: p.pot, exact: true };
  const sd = scoutSd(lg, p.sc.lvl);
  const extra = (p.sc.combine ? 0.92 : 1) * (p.sc.proDay ? 0.9 : 1);
  const mid = clamp(Math.round(p.ovr + p.sc.errO * sd * 0.7 * extra), 35, 92);
  const pm = clamp(Math.round(p.pot + p.sc.errP * sd * 0.95 * extra), mid, 99);
  const w = Math.max(1, Math.round(sd * 0.8 * extra));
  const wp = Math.max(1, Math.round(sd * 1.1 * extra));
  return { lo: mid - w, hi: mid + w, mid, potLo: clamp(pm - wp, 35, 99), potHi: clamp(pm + wp, 35, 99), exact: false };
}
/** Consensus rating used for AI boards and mock drafts. */
export function consensus(p: Player): number {
  const v = p.ovr * 0.42 + p.pot * 0.58 + (p.sc?.ai ?? 0);
  const pv = Math.pow(POS[p.pos].value, 0.42);
  const med = p.sc?.med ? -1.5 : 0;
  return (v - 50) * pv + 50 + med + (p.rep < 45 ? -1.2 : 0);
}
export const scoutBudget = (lg: League): number => Math.round(60 + ((staffOf(lg, lg.user, 'HS')?.evl ?? 45) - 45) * 0.9 + perk(lg, 'scout') * 10);
/** Letter grade shown for potential. */
export const potGrade = (v: number): string => (v >= 91 ? 'A+' : v >= 87 ? 'A' : v >= 83 ? 'B+' : v >= 79 ? 'B' : v >= 75 ? 'C+' : v >= 71 ? 'C' : v >= 66 ? 'D' : 'F');
export const seedMental = (lg: League, p: Player): void => {
  p.r.iq = clamp99(p.r.iq + randInt(lg, -4, 4));
};
