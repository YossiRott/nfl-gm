/** Salary-cap math: proration, cap hits, dead money, restructures, tags, market value. Money = thousands. */
import type { Contract, ContractKind, ContractYear, League, Offer, Player, Pos, Team } from '../types';
import { POS } from '../players/positions';
import { clamp, curve, round } from '../util';
import { ageOf, allOf } from '../league/core';
import { careerBonus } from '../players/value';

export const PS_SALARY = 0.00078; // share of cap for one practice-squad season
export const MAX_PRORATE = 5;

/** Minimum salary by experience, scaled with the cap (2026 values at a 301.2M cap). */
export function vetMin(exp: number, cap: number): number {
  const base = exp <= 0 ? 885 : exp === 1 ? 1005 : exp === 2 ? 1075 : exp === 3 ? 1145 : exp < 7 ? 1215 : 1300;
  return Math.round((base * cap) / 301200 / 5) * 5;
}

export const yearOf = (c: Contract | null, y: number): ContractYear | undefined => c?.yrs.find((x) => x.y === y);
export const hitOf = (x: ContractYear | undefined): number => (x ? x.base + x.sb + x.rb + x.inc : 0);
export const capHit = (p: { ct: Contract | null }, y: number): number => hitOf(yearOf(p.ct, y));
/** Last season the player is actually under contract (void years excluded). */
export const contractEnd = (c: Contract | null): number => (c && c.yrs.length ? c.yrs[c.yrs.length - 1].y - (c.voidYrs ?? 0) : 0);
export const yearsLeft = (c: Contract | null, season: number): number => Math.max(0, contractEnd(c) - season + 1);
export const apyOf = (c: Contract | null): number => {
  if (!c) return 0;
  const n = c.yrs.length - (c.voidYrs ?? 0);
  return n > 0 ? Math.round(c.yrs.reduce((s, x) => s + x.base + x.sb + x.rb, 0) / n) : 0;
};
export const totalOf = (c: Contract): number => c.yrs.reduce((s, x) => s + x.base + x.sb + x.rb, 0);
export const gtdLeft = (c: Contract | null, y: number): number => (c ? c.yrs.filter((x) => x.y >= y).reduce((s, x) => s + x.g, 0) : 0);

/** Builds a contract. Bonus is prorated over min(5, years + void years); base salaries escalate ~6% a year. */
export function buildContract(o: Offer, start: number, kind: ContractKind, minSalary: number, cap: number): Contract {
  const total = Math.max(o.apy, minSalary) * o.yrs;
  const voidYrs = clamp(o.voidYrs ?? 0, 0, Math.max(0, MAX_PRORATE - o.yrs));
  const bonus = Math.round(clamp(total * o.bonus, 0, total - minSalary * o.yrs));
  const pro = Math.min(MAX_PRORATE, o.yrs + voidYrs);
  const cash = total - bonus;
  const w = Array.from({ length: o.yrs }, (_, i) => Math.pow(1.06, i));
  const ws = w.reduce((a, b) => a + b, 0);
  let gLeft = Math.max(0, total * o.gtd - bonus);
  const inc = o.apy > cap * 0.02 ? 0.02 : 0;
  const yrs: ContractYear[] = [];
  for (let i = 0; i < o.yrs + voidYrs; i++) {
    const real = i < o.yrs;
    const pay = real ? Math.max(minSalary, Math.round((cash * w[i]) / ws)) : 0;
    const rb = real && o.apy > cap * 0.03 ? Math.round(pay * 0.15) : 0;
    const g = Math.round(Math.min(gLeft, pay));
    gLeft -= g;
    yrs.push({ y: start + i, base: pay - rb, rb, sb: i < pro ? Math.round(bonus / pro) : 0, g, inc: real ? Math.round(pay * inc) : 0 });
  }
  return { yrs, kind, signed: start, ...(voidYrs ? { voidYrs } : {}) };
}
export const minContract = (p: Player, start: number, cap: number, yrs = 1): Contract =>
  buildContract({ yrs, apy: vetMin(p.exp, cap), gtd: 0, bonus: 0 }, start, 'min', vetMin(p.exp, cap), cap);

export interface DeadMoney { now: number; next: number; save: number }
/** Dead money when released in season y. With june1 the future proration moves to next year. */
export function deadOnCut(c: Contract | null, y: number, june1: boolean): DeadMoney {
  if (!c || c.kind === 'ps') return { now: 0, next: 0, save: c ? hitOf(yearOf(c, y)) : 0 };
  let now = 0;
  let next = 0;
  for (const x of c.yrs) {
    if (x.y < y) continue;
    now += x.g;
    if (x.y === y || !june1) now += x.sb;
    else next += x.sb;
  }
  return { now, next, save: hitOf(yearOf(c, y)) - now };
}
/** Dead money when traded: only the unamortised bonus stays behind. */
export function deadOnTrade(c: Contract | null, y: number, june1: boolean): DeadMoney {
  if (!c) return { now: 0, next: 0, save: 0 };
  let now = 0;
  let next = 0;
  for (const x of c.yrs) {
    if (x.y < y) continue;
    if (x.y === y || !june1) now += x.sb;
    else next += x.sb;
  }
  return { now, next, save: hitOf(yearOf(c, y)) - now };
}
export function stripBonus(c: Contract): Contract {
  const yrs = c.yrs.map((x) => ({ ...x, sb: 0 })).filter((x) => x.base + x.rb > 0);
  return { ...c, yrs, voidYrs: undefined };
}
/** Post-June-1 rules apply automatically from OTAs until the new league year. */
export const isPostJune1 = (lg: League): boolean => ['OTA', 'CAMP', 'PRE', 'REG', 'PO', 'END'].includes(lg.phase);

export interface CapSheet { cap: number; adj: number; players: number; dead: number; used: number; space: number; top51: boolean; ps: number }
export function capSheet(lg: League, tid: number, y = lg.season): CapSheet {
  const tm = lg.teams[tid];
  const off = !['PRE', 'REG', 'PO', 'END'].includes(lg.phase) || y > lg.season;
  const hits: number[] = [];
  let ps = 0;
  for (const p of lg.players) {
    if (p.tid !== tid) continue;
    const h = capHit(p, y);
    if (p.st === 'P') ps += h;
    else if (h > 0) hits.push(h);
  }
  hits.sort((a, b) => b - a);
  const players = (off ? hits.slice(0, 51) : hits).reduce((a, b) => a + b, 0) + (off ? 0 : ps);
  const cap = capFor(lg, y);
  const adj = y === lg.season ? tm.roll + tm.adj : 0;
  const dead = tm.dead[y] ?? 0;
  const used = players + dead;
  return { cap, adj, players, dead, used, space: cap + adj - used, top51: off, ps };
}
export const CAP_GROWTH = 0.065;
export const capFor = (lg: League, y: number): number => (y <= lg.season ? lg.cap : Math.round(lg.cap * Math.pow(1 + CAP_GROWTH, y - lg.season)));
export const capSpace = (lg: League, tid: number): number => capSheet(lg, tid).space;
export const addDead = (tm: Team, y: number, d: DeadMoney): void => {
  if (d.now) tm.dead[y] = (tm.dead[y] ?? 0) + d.now;
  if (d.next) tm.dead[y + 1] = (tm.dead[y + 1] ?? 0) + d.next;
};

/** Converts base salary into signing bonus prorated over the remaining years. Returns the cap freed this year. */
export function restructureGain(c: Contract | null, y: number, minSalary: number): { convert: number; gain: number; years: number } {
  const cur = yearOf(c, y);
  if (!c || !cur || c.kind === 'tag' || c.kind === 'ttag' || c.kind === 'ps') return { convert: 0, gain: 0, years: 0 };
  const years = Math.min(MAX_PRORATE, c.yrs.filter((x) => x.y >= y).length);
  const convert = Math.max(0, cur.base + cur.rb - minSalary);
  return years < 2 || convert < 500 ? { convert: 0, gain: 0, years } : { convert, gain: Math.round(convert - convert / years), years };
}
export function restructure(c: Contract, y: number, minSalary: number): number {
  const { convert, gain, years } = restructureGain(c, y, minSalary);
  if (!gain) return 0;
  const cur = yearOf(c, y)!;
  cur.base = minSalary;
  cur.rb = 0;
  cur.g = Math.min(cur.g, minSalary);
  let n = 0;
  for (const x of c.yrs) if (x.y >= y && n < years) {
    x.sb += Math.round(convert / years);
    n++;
  }
  return gain;
}

/** Open-market yearly value. The curve is fitted to real 2026 contracts: share of cap = max * ((ovr-60)/37)^exp. */
/** The price curve was fitted on a steeper rating scale; this maps today's ratings onto it. */
const PRICE_SCALE: [number, number][] = [[58, 58], [62, 62.5], [65.5, 66], [69, 70], [72.5, 74], [75.5, 77.5], [79, 81.5], [83, 85.5], [86.5, 90], [90.5, 93], [94, 96], [99, 99]];
export function marketShare(pos: Pos, o: number): number {
  const ovr = curve(PRICE_SCALE, o);
  const [mx, ex] = POS[pos].mkt;
  return mx * Math.pow(clamp((ovr - 60) / 37, 0, 1.05), ex);
}
export function marketApy(lg: League, p: Player): number {
  const age = ageOf(lg, p);
  const [, peakEnd] = POS[p.pos].age;
  const eff = p.ovr + (age <= 25 ? Math.min(3, (p.pot - p.ovr) * 0.25) : 0) + careerBonus(lg, p);
  const old = Math.max(0, age - peakEnd);
  const v = marketShare(p.pos, eff) * clamp(1 - old * 0.1, 0.35, 1);
  return Math.max(vetMin(p.exp, lg.cap), round((v * lg.cap) / 50) * 50);
}

/** Franchise (top 5) / transition (top 10) tag price: average of the biggest cap hits at the position. */
export function tagPrice(lg: League, p: Player, kind: 'tag' | 'ttag'): number {
  const n = kind === 'tag' ? 5 : 10;
  const group: Pos[] = ['LT', 'LG', 'C', 'RG', 'RT'].includes(p.pos) ? ['LT', 'LG', 'C', 'RG', 'RT'] : p.pos === 'FS' || p.pos === 'SS' ? ['FS', 'SS'] : [p.pos];
  const apys = lg.players.filter((x) => x.tid >= 0 && x.ct && x.ct.kind !== 'rookie' && group.includes(x.pos)).map((x) => apyOf(x.ct)).sort((a, b) => b - a).slice(0, n);
  const avg = apys.length ? apys.reduce((a, b) => a + b, 0) / apys.length : marketApy(lg, p);
  const last = capHit(p, lg.season - 1);
  return Math.round(Math.max(avg * 0.88, last * 1.2, vetMin(p.exp, lg.cap) * 2));
}
export const tagContract = (lg: League, p: Player, kind: 'tag' | 'ttag'): Contract => {
  const v = tagPrice(lg, p, kind);
  return { kind, signed: lg.season, yrs: [{ y: lg.season, base: v, sb: 0, rb: 0, g: v, inc: 0 }] };
};

/** Fifth-year option price for first-round picks. */
export const optionPrice = (lg: League, p: Player): number => Math.round(Math.max(marketShare(p.pos, 80) * lg.cap * 1.05, vetMin(4, lg.cap) * 2));

const WAGE: [number, number][] = [[1, 0.189], [5, 0.145], [10, 0.096], [20, 0.068], [32, 0.055], [40, 0.039], [64, 0.0275], [100, 0.0215], [150, 0.0175], [260, 0.0155]];
/** Rookie wage scale: 4-year total value as a share of the cap by overall pick. */
export function rookieContract(n: number, r: number, y: number, cap: number): Contract {
  const total = Math.max(curve(WAGE, n) * cap, 885 * 4.35 * (cap / 301200));
  const bonusShare = clamp(0.66 - n * 0.0026, 0.04, 0.66);
  const min = vetMin(0, cap);
  const bonus = Math.max(0, Math.min(total * bonusShare, total - min * 4.4));
  const base = total - bonus;
  const yrs: ContractYear[] = [];
  const w = [0.84, 0.95, 1.05, 1.16];
  for (let i = 0; i < 4; i++) {
    const b = Math.round(Math.max(min, (base / 4) * w[i]));
    yrs.push({ y: y + i, base: b, sb: Math.round(bonus / 4), rb: 0, g: r === 1 ? b : r === 2 && i < 2 ? b : 0, inc: 0 });
  }
  return { yrs, kind: 'rookie', signed: y, ...(r === 1 ? { opt5: 'open' as const } : {}) };
}
export const psContract = (y: number, cap: number): Contract => ({ kind: 'ps', signed: y, yrs: [{ y, base: Math.round(cap * PS_SALARY), sb: 0, rb: 0, g: 0, inc: 0 }] });

/** Three-year outlook used by the Cap Outlook screen. */
export function capOutlook(lg: League, tid: number): { y: number; cap: number; committed: number; dead: number; space: number; signed: number; expiring: number }[] {
  return [0, 1, 2].map((i) => {
    const y = lg.season + i;
    const list = allOf(lg, tid).filter((p) => p.st !== 'P');
    const committed = list.reduce((s, p) => s + capHit(p, y), 0);
    const dead = lg.teams[tid].dead[y] ?? 0;
    const cap = capFor(lg, y) + (i === 0 ? lg.teams[tid].roll + lg.teams[tid].adj : 0);
    return { y, cap, committed, dead, space: cap - committed - dead, signed: list.filter((p) => contractEnd(p.ct) >= y).length, expiring: list.filter((p) => contractEnd(p.ct) === y).length };
  });
}
