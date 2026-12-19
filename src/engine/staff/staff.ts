/** Coaches, scouts and medical staff: generation, effects, hiring and the yearly carousel helpers. */
import type { DefScheme, GmType, League, OffScheme, Staff, StaffRole, Team } from '../types';
import { gauss, pick, randInt, type RngHost } from '../rng';
import { clamp, clamp99 } from '../util';
import { fakeName } from '../players/make';
import { perk, staffOf } from '../league/core';

export const ROLES: StaffRole[] = ['HC', 'OC', 'DC', 'ST', 'QB', 'OL', 'DL', 'DB', 'SC', 'HS', 'MD'];
export const HIREABLE: StaffRole[] = ROLES.slice(1);
export const ROLE_NAMES: Record<StaffRole, string> = {
  HC: 'Head Coach', OC: 'Offensive Coordinator', DC: 'Defensive Coordinator', ST: 'Special Teams Coordinator', QB: 'QB Coach', OL: 'OL Coach', DL: 'DL Coach', DB: 'DB Coach', SC: 'Strength & Conditioning', HS: 'Head Scout', MD: 'Medical Director',
};
export const OFF_SCHEMES: OffScheme[] = ['West Coast', 'Spread', 'Power Run', 'Zone Run', 'Vertical'];
export const DEF_SCHEMES: DefScheme[] = ['4-3', '3-4', 'Nickel', 'Cover 2', 'Blitz'];
export const PERS: GmType[] = ['aggressive', 'conservative', 'analytics', 'old-school'];

type Key = 'dev' | 'call' | 'sch' | 'mot' | 'evl' | 'med';
const MAIN: Record<StaffRole, Key[]> = {
  HC: ['mot', 'call'], OC: ['call', 'sch'], DC: ['call', 'sch'], ST: ['call', 'dev'], QB: ['dev'], OL: ['dev'], DL: ['dev'], DB: ['dev'], SC: ['med', 'dev'], HS: ['evl'], MD: ['med'],
};
export const staffScore = (s: Staff): number => Math.round(MAIN[s.role].reduce((a, k) => a + s[k], 0) / MAIN[s.role].length);

export function staffSalary(role: StaffRole, score: number): number {
  const top = role === 'HC' ? 14000 : role === 'OC' || role === 'DC' ? 4800 : role === 'ST' ? 2200 : 1600;
  return Math.round((top * Math.pow(clamp((score - 35) / 60, 0.12, 1), 1.6)) / 50) * 50;
}
export function makeStaff(h: RngHost & { nextId: number; season: number }, role: StaffRole, tid: number, q = 66, over: Partial<Staff> = {}): Staff {
  const main = MAIN[role];
  const g = (k: Key): number => clamp99(gauss(h, main.includes(k) ? q : 55, 8));
  const { fn, ln } = fakeName(h);
  const s: Staff = {
    id: h.nextId++, name: `${fn} ${ln}`, role, tid, age: randInt(h, 34, 64), dev: g('dev'), call: g('call'), sch: g('sch'), mot: g('mot'), evl: g('evl'), med: g('med'),
    sal: 0, since: h.season, pers: pick(h, PERS), rep: 50, ...over,
  };
  if (role === 'OC' || role === 'HC') s.off ??= pick(h, OFF_SCHEMES);
  if (role === 'DC' || role === 'HC') s.def ??= pick(h, DEF_SCHEMES);
  s.sal = staffSalary(role, staffScore(s));
  return s;
}

/** Effective staff rating for a team (45 when the job is vacant). */
export const staffVal = (lg: League, tid: number, role: StaffRole, k: Key): number => staffOf(lg, tid, role)?.[k] ?? 45;

/** Development multiplier (0.8 - 1.25) for a player of this position. */
export function devFactor(lg: League, tm: Team, pos: string): number {
  const role: StaffRole | null = pos === 'QB' ? 'QB' : /^(LT|LG|C|RG|RT|TE|FB)$/.test(pos) ? 'OL' : /^(DE|DT|LB)$/.test(pos) ? 'DL' : /^(CB|FS|SS)$/.test(pos) ? 'DB' : null;
  const coord = /^(DE|DT|LB|CB|FS|SS)$/.test(pos) ? 'DC' : 'OC';
  const a = role ? staffVal(lg, tm.tid, role, 'dev') : staffVal(lg, tm.tid, 'OC', 'dev');
  const b = staffVal(lg, tm.tid, coord, 'dev');
  const user = tm.tid === lg.user ? perk(lg, 'teacher') * 0.04 : 0;
  return clamp(0.82 + ((a * 0.65 + b * 0.35 - 45) / 50) * 0.36 + tm.fac.train * 0.03 + user, 0.75, 1.4);
}
/** Injury-risk multiplier (<1 is better) and recovery-speed multiplier (>1 is better). */
export const injuryFactor = (lg: League, tm: Team): number => clamp(1.14 - (staffVal(lg, tm.tid, 'SC', 'med') - 45) * 0.0045 - tm.fac.med * 0.015, 0.75, 1.15);
export const recoveryFactor = (lg: League, tm: Team): number => clamp(0.9 + (staffVal(lg, tm.tid, 'MD', 'med') - 45) * 0.005 + tm.fac.med * 0.04, 0.85, 1.35);
export const motivation = (lg: League, tm: Team): number => (tm.tid === lg.user && !lg.fired ? lg.coach.mot + perk(lg, 'motivator') * 6 : staffVal(lg, tm.tid, 'HC', 'mot'));
export const staffPayroll = (lg: League, tid: number): number => lg.staff.reduce((s, x) => s + (x.tid === tid && x.role !== 'HC' ? x.sal : 0), 0);

/** Applies coordinator schemes to the team; a change resets part of the players' familiarity. */
export function applySchemes(lg: League, tm: Team): boolean {
  const oc = staffOf(lg, tm.tid, 'OC');
  const dc = staffOf(lg, tm.tid, 'DC');
  let changed = false;
  if (oc?.off && oc.off !== tm.off) {
    tm.off = oc.off;
    changed = true;
    for (const p of lg.players) if (p.tid === tm.tid && /^(QB|RB|FB|WR|TE|LT|LG|C|RG|RT)$/.test(p.pos)) p.fit = clamp99(p.fit * 0.55 + p.r.iq * 0.15);
  }
  if (dc?.def && dc.def !== tm.def) {
    tm.def = dc.def;
    changed = true;
    for (const p of lg.players) if (p.tid === tm.tid && /^(DE|DT|LB|CB|FS|SS)$/.test(p.pos)) p.fit = clamp99(p.fit * 0.55 + p.r.iq * 0.15);
  }
  return changed;
}

/** Keeps a healthy market of unemployed coaches. */
export function refillStaffPool(lg: League): void {
  for (const role of HIREABLE) {
    const free = lg.staff.filter((s) => s.tid === -1 && s.role === role);
    for (let i = free.length; i < 6; i++) lg.staff.push(makeStaff(lg, role, -1, clamp(gauss(lg, 64, 10), 45, 92)));
  }
  const hcs = lg.staff.filter((s) => s.tid === -1 && s.role === 'HC');
  for (let i = hcs.length; i < 8; i++) lg.staff.push(makeStaff(lg, 'HC', -1, clamp(gauss(lg, 66, 8), 50, 90)));
}
