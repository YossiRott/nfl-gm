/** Small shared helpers for reading and annotating the league. */
import type { CharEvent, League, Msg, News, Phase, Player, StatKey, StatLine, Team, SeasonStats, Staff, StaffRole } from '../types';
import { t, type Vars } from '../../i18n/en';
import { clamp, clamp99 } from '../util';

const idx = new WeakMap<Player[], Map<number, Player>>();
function pmap(lg: League): Map<number, Player> {
  let m = idx.get(lg.players);
  if (!m || m.size !== lg.players.length) {
    m = new Map(lg.players.map((p) => [p.id, p]));
    idx.set(lg.players, m);
  }
  return m;
}
/** Player by id (undefined when he left the database, e.g. retired long ago). */
export const findP = (lg: League, id: number | undefined | null): Player | undefined => (id == null ? undefined : pmap(lg).get(id));
export function getP(lg: League, id: number): Player {
  const p = pmap(lg).get(id);
  if (!p) throw new Error(`player ${id} not found`);
  return p;
}
export const nameOf = (p: { fn: string; ln: string }): string => `${p.fn} ${p.ln}`;
export const shortName = (p: { fn: string; ln: string }): string => `${p.fn[0]}. ${p.ln}`;
export const ageOf = (lg: { season: number }, p: { born: number }): number => lg.season - p.born;
export const userTeam = (lg: League): Team => lg.teams[lg.user];
export const teamName = (tm: Team): string => `${tm.city} ${tm.name}`;

/** Everyone under contract with a team (active, practice squad, IR, suspended ...). */
export const allOf = (lg: League, tid: number): Player[] => lg.players.filter((p) => p.tid === tid);
/** Counts against the 53/90-man limit. */
export const onRoster = (p: Player): boolean => p.st === 'A' && !p.elev;
export const activeRoster = (lg: League, tid: number): Player[] => lg.players.filter((p) => p.tid === tid && p.st === 'A');
export const canPlay = (p: Player): boolean => p.st === 'A' && p.susp === 0 && !p.holdout && (!p.inj || (p.inj.plan === 'play' && !p.inj.conc));

export const staffOf = (lg: League, tid: number, role: StaffRole): Staff | undefined => lg.staff.find((s) => s.tid === tid && s.role === role);
export const perk = (lg: League, k: string): number => lg.coach.perks[k] ?? 0;

/** Absolute week counter used for cooldowns and event chains: ~40 "weeks" per league year. */
export const absWeek = (lg: { season: number; phase: Phase; week: number; day: number }): number => lg.season * 60 + phaseOffset(lg);
const OFFSET: Record<Phase, number> = { RESIGN: 0, COMBINE: 2, FA: 3, DRAFT: 12, OTA: 15, CAMP: 18, PRE: 0, REG: 0, PO: 0, END: 52 };
function phaseOffset(lg: { phase: Phase; week: number; day: number }): number {
  if (lg.phase === 'PRE' || lg.phase === 'REG' || lg.phase === 'PO') return 26 + lg.week; // -3 -> 23, 22 -> 48
  return OFFSET[lg.phase] + Math.min(9, lg.day);
}
export const inSeason = (lg: League): boolean => lg.phase === 'REG' || lg.phase === 'PO';
export const rosterLimit = (lg: League): number => (inSeason(lg) ? 53 : 90);

export function news(lg: League, kind: string, key: string, vars: Vars, ref: Partial<News> = {}): void {
  lg.news.unshift({ id: lg.nextId++, y: lg.season, w: lg.week, ph: lg.phase, kind, t: t(key, vars), ...ref });
  if (lg.news.length > 350) lg.news.length = 350;
}
export function tx(lg: League, tid: number, kind: string, key: string, vars: Vars, pid?: number): void {
  lg.tx.unshift({ y: lg.season, w: lg.week, ph: lg.phase, tid, kind, t: t(key, vars), pid });
  if (lg.tx.length > 1500) lg.tx.length = 1500;
}
export function mail(lg: League, from: string, role: string, subj: string, body: string, extra: Partial<Msg> = {}): Msg {
  const m: Msg = { id: lg.nextId++, y: lg.season, w: lg.week, from, role, subj, body, read: false, ...extra };
  lg.inbox.unshift(m);
  if (lg.inbox.length > 150) lg.inbox.length = 150;
  return m;
}
export function note(lg: League, p: Player, kind: CharEvent['kind'], key: string, vars: Vars = {}): void {
  p.log.unshift({ y: lg.season, w: lg.week, kind, text: t(key, vars) });
  if (p.log.length > 40) p.log.length = 40;
}

export const morale = (p: Player, d: number): void => {
  p.mor = clamp99(p.mor + d);
};
export const teamMorale = (lg: League, tid: number, d: number): void => {
  for (const p of lg.players) if (p.tid === tid) morale(p, d);
};
export const trust = (lg: League, d: number): void => {
  const o = userTeam(lg).owner;
  o.trust = clamp(o.trust + d, 0, 100);
};
export const hype = (tm: Team, d: number): void => {
  tm.hype = clamp(tm.hype + d, 5, 100);
};
export const addMod = (lg: League, k: string, v: number, weeks: number): void => {
  lg.mods.push({ k, v, until: absWeek(lg) + weeks });
};
export const modSum = (lg: League, k: string): number => {
  let s = 0;
  const now = absWeek(lg);
  for (const m of lg.mods) if (m.k === k && m.until >= now) s += m.v;
  return s;
};

export const addStats = (a: StatLine, b: StatLine): void => {
  for (const k in b) {
    const key = k as StatKey;
    if (key === 'plg' || key === 'rlg' || key === 'rclg' || key === 'fglg') a[key] = Math.max(a[key] ?? 0, b[key] ?? 0);
    else a[key] = (a[key] ?? 0) + (b[key] ?? 0);
  }
};
export function seasonRow(p: Player, y: number, tid: number): SeasonStats {
  let r = p.stats.find((s) => s.y === y && s.tid === tid);
  if (!r) {
    r = { y, tid };
    p.stats.push(r);
  }
  return r;
}
const META = new Set(['y', 'tid', 'po']);
/** Sum of all rows for one season (regular season or playoffs). */
export function statsIn(p: Player, y: number, po = false): StatLine {
  const o: StatLine = {};
  for (const s of p.stats) if (s.y === y) addStats(o, strip(po ? (s.po ?? {}) : s));
  return o;
}
export function careerStats(p: Player): StatLine {
  const o: StatLine = {};
  for (const s of p.stats) addStats(o, strip(s));
  return o;
}
function strip(s: StatLine): StatLine {
  const o: StatLine = {};
  for (const k in s) if (!META.has(k)) o[k as StatKey] = (s as Record<string, number>)[k];
  return o;
}
export function removeFromTeam(lg: League, p: Player): void {
  if (p.tid >= 0) {
    const tm = lg.teams[p.tid];
    for (const k in tm.depth) {
      const l = tm.depth[k as keyof typeof tm.depth];
      const i = l.indexOf(p.id);
      if (i >= 0) l.splice(i, 1);
    }
    tm.captains = tm.captains.filter((x) => x !== p.id);
    if (tm.plan.feature === p.id) tm.plan.feature = null;
    if (tm.inactive) tm.inactive = tm.inactive.filter((x) => x !== p.id);
    p.prevTid = p.tid;
  }
  p.tid = -1;
  p.st = 'A';
  p.no = 0;
  p.promise = undefined;
  p.tradeReq = undefined;
  p.holdout = undefined;
  p.block = undefined;
  p.untouch = undefined;
  p.irWk = undefined;
  p.elev = undefined;
}
export function joinTeam(lg: League, p: Player, tid: number): void {
  if (p.tid >= 0 && p.tid !== tid) removeFromTeam(lg, p);
  p.tid = tid;
  p.st = 'A';
  p.since = lg.season;
  p.fit = Math.round(clamp(25 + p.r.iq * 0.35 + p.exp * 2, 20, 75));
  if (p.foe !== undefined && findP(lg, p.foe)?.tid !== tid) p.foe = undefined;
  const used = new Set(allOf(lg, tid).filter((x) => x.id !== p.id).map((x) => x.no));
  for (const r of lg.teams[tid].retNo) used.add(r.no);
  p.no = freeNumber(p, used);
}
const NUMS: Record<string, [number, number][]> = {
  QB: [[1, 19]], RB: [[0, 49]], FB: [[30, 49]], WR: [[0, 19], [80, 89]], TE: [[80, 89], [40, 49]], OLINE: [[60, 79], [50, 59]], DE: [[90, 99], [50, 59]], DT: [[90, 99], [60, 79]], LB: [[40, 59], [0, 9]], DB: [[20, 39], [0, 9], [40, 49]], K: [[1, 19]],
};
export function freeNumber(p: Player, used: Set<number>): number {
  if (p.no && !used.has(p.no)) return p.no;
  const key = ['LT', 'LG', 'C', 'RG', 'RT', 'LS'].includes(p.pos) ? 'OLINE' : ['CB', 'FS', 'SS'].includes(p.pos) ? 'DB' : p.pos === 'P' ? 'K' : p.pos;
  for (const [a, b] of NUMS[key]) for (let n = a + (p.id % Math.max(1, b - a)), i = 0; i <= b - a; i++, n = n >= b ? a : n + 1) if (!used.has(n) && n > 0) return n;
  for (let n = 1; n < 100; n++) if (!used.has(n)) return n;
  return 0;
}
export const ordinal = (n: number): string => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
};
