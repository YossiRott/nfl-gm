/** Player development: weekly micro progression, yearly progression / regression, retirement. */
import type { Attr, League, Player, Pos, PracticePlan, Team } from '../types';
import { chance, gauss, rand, weighted } from '../rng';
import { clamp, clamp99 } from '../util';
import { PHYS, POS, calcOvr } from './positions';
import { ageOf, findP, statsIn } from '../league/core';
import { devFactor } from '../staff/staff';

const weightsOf = (pos: Pos): Attr[] => Object.keys(POS[pos].w) as Attr[];

/** Adds `d` overall-equivalent points spread over the skills that matter at the position. */
export function grow(lg: League, p: Player, d: number): void {
  const keys = weightsOf(p.pos);
  const skills = keys.filter((k) => !PHYS.includes(k));
  // physical attributes hardly improve, so skills carry most of the change
  const w = POS[p.pos].w;
  const total = keys.reduce((s, k) => s + w[k]!, 0);
  const sk = skills.reduce((s, k) => s + w[k]!, 0);
  const per = (d * total) / sk;
  for (const k of skills) p.r[k] = clamp(p.r[k] + per * (0.6 + rand(lg) * 0.8), 1, 99);
  for (const k of skills) p.r[k] = Math.round(p.r[k] * 10) / 10;
}
export function refreshOvr(p: Player): void {
  p.ovr = calcOvr(p.pos, p.r);
  if (p.pot < p.ovr) p.pot = p.ovr;
}
const roundR = (p: Player): void => {
  for (const k in p.r) p.r[k as Attr] = clamp99(p.r[k as Attr]);
};

const FOCUS_POS: Record<string, Pos[]> = { runO: ['RB', 'FB', 'LT', 'LG', 'C', 'RG', 'RT', 'TE'], passO: ['QB', 'WR', 'TE', 'LT', 'RT'], runD: ['DT', 'DE', 'LB', 'SS'], passD: ['CB', 'FS', 'SS', 'LB', 'DE'], st: ['K', 'P', 'LS', 'WR', 'CB'], two: ['QB', 'WR'], rz: ['QB', 'TE', 'LB'] };
/** Small in-season gains from practice, playing time and mentors. */
export function weeklyDev(lg: League, tm: Team, list: Player[], prac: PracticePlan): void {
  const starters = new Set(Object.values(tm.depth).flatMap((l) => l.slice(0, 2)));
  for (const p of list) {
    if (p.inj && p.inj.wks > 1) continue;
    const room = p.pot - p.ovr;
    const age = ageOf(lg, p);
    p.fit = clamp(p.fit + (0.5 + p.r.iq / 110) * (p.fit < 90 ? 1 : 0.3), 0, 100);
    if (room <= 0 || age > 27) continue;
    let rate = 0.052 * Math.min(1.6, room / 8) * (0.55 + p.per.work / 155) * (0.75 + p.per.coach / 280) * devFactor(lg, tm, p.pos) * (0.8 + p.mor / 350);
    rate *= starters.has(p.id) ? 1.25 : [0.6, 0.9, 1.3][prac.backups];
    for (const d of prac.days) {
      if (FOCUS_POS[d.focus]?.includes(p.pos)) rate *= 1 + [0.06, 0.12, 0.2][d.int];
      if (d.focus === 'rook' && p.exp <= 1) rate *= 1 + [0.15, 0.3, 0.45][d.int];
    }
    if (p.ment && findP(lg, p.ment)?.tid === p.tid) rate *= 1.2;
    if (chance(lg, Math.min(0.5, rate))) {
      const k = weighted(lg, weightsOf(p.pos).filter((a) => !PHYS.includes(a)), (a) => POS[p.pos].w[a]!);
      p.r[k] = clamp99(p.r[k] + 2);
      refreshOvr(p);
    }
  }
}

/** The big yearly step, run once after the season. Returns change in OVR. */
export function yearlyStep(lg: League, p: Player): number {
  const before = p.ovr;
  const cfg = POS[p.pos];
  const [, peakEnd, dec] = cfg.age;
  const age = ageOf(lg, p) + 1; // age he will be next season
  const tm = p.tid >= 0 ? lg.teams[p.tid] : null;
  const dev = tm ? devFactor(lg, tm, p.pos) : 0.8;
  const st = statsIn(p, lg.season);
  const snaps = clamp((st.snp ?? 0) / 750, 0, 1);
  const room = p.pot - p.ovr;
  let d: number;
  if (age <= peakEnd && room > 0 && age <= 28) {
    const pace = age <= 23 ? 0.37 : age <= 25 ? 0.33 : 0.25;
    d = room * pace * (0.55 + p.per.work / 155) * (0.7 + snaps * 0.5) * dev + gauss(lg, 0, 1.4);
    if (p.ment && findP(lg, p.ment)?.tid === p.tid) d += 0.4;
    d = Math.max(-2.5, d);
  } else if (age <= peakEnd) d = gauss(lg, 0, 1.3) + Math.min(1, room * 0.12);
  else {
    const past = age - peakEnd;
    d = -dec * (0.45 + Math.min(1.3, past * 0.17)) * (1.25 - p.per.work / 330) + gauss(lg, 0, 1.3);
    if (p.injHist.some((i) => i.y === lg.season && i.w >= 16)) d -= 1;
  }
  // staying on top is harder than getting there
  if (before > 87) d -= (before - 87) * 0.17;
  // talent itself is re-evaluated every year: late bloomers and busts
  if (age <= 25) {
    const boom = p.sc ? p.sc.boom * 0.28 : 0;
    p.pot = clamp(Math.round(p.pot + gauss(lg, boom - 0.15, 2.1)), Math.round(p.ovr + Math.min(0, d)), 99);
    if (p.sc) p.sc.boom *= 0.45;
  } else if (age > 27) p.pot = Math.max(p.ovr, Math.round(p.pot - Math.max(0, room) * 0.5));
  // athleticism fades with age regardless of position
  const fade = Math.max(0, age - (['RB', 'CB', 'WR', 'FS', 'SS', 'LB', 'DE'].includes(p.pos) ? 28 : 30));
  if (fade) for (const a of ['spd', 'acc', 'agi', 'jmp'] as const) p.r[a] -= Math.min(2.2, 0.35 * fade) * (0.4 + rand(lg) * 0.9);
  else if (age <= 24 && d > 1) p.r.str = clamp(p.r.str + rand(lg) * 2, 1, 99);
  grow(lg, p, d);
  if (age < 32) {
    p.r.iq = clamp(p.r.iq + 1 + rand(lg) * 1.5, 1, 99);
    p.r.cmp = clamp(p.r.cmp + rand(lg) * 1.4, 1, 99);
  }
  roundR(p);
  refreshOvr(p);
  // keep the fading of athleticism from pushing the result far off the intended step
  const diff = Math.round(before + d) - p.ovr;
  if (Math.abs(diff) >= 1) {
    grow(lg, p, clamp(diff, -4, 4));
    roundR(p);
    refreshOvr(p);
  }
  p.prev = before;
  (p.prog ??= []).push(p.ovr);
  if (p.prog.length > 16) p.prog.shift();
  return p.ovr - before;
}

/** Yearly retirement probability. */
export function retireChance(lg: League, p: Player): number {
  const age = ageOf(lg, p) + 1;
  const late = ['QB', 'K', 'P', 'LS'].includes(p.pos) ? 4 : 0;
  if (age < 30) return p.inj && p.inj.tier >= 5 ? 0.25 : 0;
  let c = clamp((age - 32 - late) * 0.085, 0, 0.8);
  if (p.ovr < 66) c += 0.2 + (age - 30) * 0.05;
  else if (p.ovr >= 85) c *= 0.4;
  if (p.tid < 0 && age >= 31) c += 0.3;
  if (p.inj && p.inj.wks > 20) c += 0.15;
  if (age >= 43) c += 0.4;
  return clamp(c, 0, 0.97);
}
