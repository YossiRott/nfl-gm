/** Weekly team life: practice effects, chemistry, morale, staff defaults for delegated areas. */
import type { Focus, GamePlan, League, Player, PracticePlan, Team } from '../types';
import { chance, gauss } from '../rng';
import { avg, clamp } from '../util';
import { activeRoster, allOf, canPlay, findP, getP, mail, morale, nameOf } from './core';
import { applyInjury, canPlayThrough, rollInjury, staffMedical } from '../sim/injuries';
import { injuryFactor, staffVal, devFactor } from '../staff/staff';
import { weeklyDev } from '../players/progress';
import { t } from '../../i18n/en';
import { autoDepth, syncDepth } from './depth';
import { schemeFit } from '../players/fit';
import { perk } from './core';

const PREP_KEYS: Focus[] = ['runO', 'passO', 'runD', 'passD', 'rz', 'two', 'st', 'opp', 'noise'];
export const INT_GAIN = [0.6, 1, 1.45];
export const INT_FAT = [-7, 2, 11];
export const INT_INJ = [0.0005, 0.0016, 0.004];

/** Prep points (rating points in that phase on game day) a plan would give. Shown live in the practice screen. */
export function previewPrep(lg: League, tm: Team, plan: PracticePlan): Record<string, number> {
  const o: Record<string, number> = {};
  const q = (f: Focus): number => {
    const r = f === 'runO' || f === 'passO' || f === 'rz' || f === 'two' ? 'OC' : f === 'st' ? 'ST' : f === 'opp' || f === 'noise' ? 'HC' : 'DC';
    return tm.tid === lg.user && r === 'HC' ? 0.95 + perk(lg, 'tactician') * 0.08 : 0.72 + staffVal(lg, tm.tid, r, r === 'HC' ? 'mot' : 'sch') / 230;
  };
  for (const k of PREP_KEYS) o[k] = (tm.prep[k] ?? 0) * 0.3;
  for (const d of plan.days) if (PREP_KEYS.includes(d.focus)) o[d.focus] += INT_GAIN[d.int] * q(d.focus) * [1.12, 1, 0.86][plan.backups] * (d.focus === 'opp' ? 0.75 : 1);
  for (const k in o) o[k] = Math.round(clamp(o[k], 0, 3) * 100) / 100;
  return o;
}
/** Runs the week's practices for a team: preparation, fatigue, injuries, development, familiarity. */
export function runPractice(lg: League, tm: Team): void {
  const list = allOf(lg, tm.tid).filter((p) => p.st === 'A' || p.st === 'P');
  tm.prep = previewPrep(lg, tm, tm.prac);
  const starters = new Set(Object.values(tm.depth).flatMap((l) => l.slice(0, 1)));
  const inj = injuryFactor(lg, tm) * lg.set.injFreq;
  for (const d of tm.prac.days) {
    const cond = d.focus === 'cond';
    for (const p of list) {
      if (p.inj) continue;
      p.fat = clamp(p.fat + INT_FAT[d.int] * (starters.has(p.id) ? 1 : 0.6) - (cond ? 6 : 0), 0, 100);
      if (chance(lg, INT_INJ[d.int] * inj * (0.5 + p.r.inj / 80) * (1 + p.fat / 120))) {
        const i = rollInjury(lg, lg.season, lg.week, 0.5);
        if (i.tier > 1) {
          applyInjury(lg, p, i);
          if (tm.tid === lg.user && p.st === 'A') {
            p.inj!.needs = lg.deleg.medical !== 'staff' && (canPlayThrough(i) || i.surgery === null || i.wks >= 4);
            mail(lg, t('Medical staff'), 'medical', t('Practice injury: {n}', { n: nameOf(p) }), t('{n} ({p}) got hurt in practice: {i}, about {w} weeks.', { n: nameOf(p), p: p.pos, i: t(i.type).toLowerCase(), w: i.wks }), { link: 'injuries' });
          }
        }
      }
    }
  }
  weeklyDev(lg, tm, list, tm.prac);
}

export function chemistryParts(lg: League, tm: Team): { label: string; v: number }[] {
  const list = allOf(lg, tm.tid).filter((p) => p.st !== 'P');
  const mor = avg(list.map((p) => p.mor));
  const caps = tm.captains.map((id) => findP(lg, id)).filter((p): p is Player => !!p && p.tid === tm.tid);
  const lead = caps.length ? avg(caps.map((p) => p.per.lead)) : 35;
  const gp = tm.w + tm.l + tm.t;
  const res = gp ? ((tm.w + tm.t / 2) / gp - 0.5) * Math.min(1, gp / 6) : 0;
  const stay = list.filter((p) => (p.since ?? lg.season) < lg.season).length / Math.max(1, list.length);
  const fit = avg(list.map((p) => p.fit));
  const feud = list.filter((p) => p.foe !== undefined && findP(lg, p.foe)?.tid === tm.tid).length / 2 + list.filter((p) => p.tradeReq || p.holdout).length;
  return [
    { label: 'Average morale', v: (mor - 62) * 0.75 },
    { label: 'Captains\' leadership', v: (lead - 60) * 0.28 },
    { label: 'Results', v: res * 26 },
    { label: 'Roster stability', v: (stay - 0.55) * 18 },
    { label: 'Scheme familiarity', v: (fit - 66) * 0.2 },
    { label: 'Unresolved conflicts', v: -feud * 3.2 },
  ];
}
export function updateChem(lg: League, tm: Team): void {
  const target = clamp(58 + chemistryParts(lg, tm).reduce((s, x) => s + x.v, 0), 5, 98);
  tm.chem = Math.round(clamp(tm.chem + (target - tm.chem) * 0.35, 1, 99) * 10) / 10;
}

/** Morale effects that do not come from the game itself. */
export function weeklyMorale(lg: League, tm: Team): void {
  for (const p of allOf(lg, tm.tid)) {
    if (p.promise && !p.susp && !p.inj && lg.season * 100 + lg.week >= p.promise.y * 100 + p.promise.w) {
      const kept = p.promise.kind === 'contract' ? (p.ct?.signed ?? 0) >= p.promise.y && p.ct!.yrs[p.ct!.yrs.length - 1].y > lg.season : Object.entries(tm.depth).some(([s, l]) => l.slice(0, s === 'WR' || s === 'LB' ? 3 : s === 'CB' || s === 'DE' || s === 'DT' ? 2 : 1).includes(p.id));
      if (!kept) {
        morale(p, -16);
        if (tm.tid === lg.user) {
          lg.coach.rep = clamp(lg.coach.rep - 2, 0, 100);
          mail(lg, nameOf(p), 'player', t('You broke your promise'), p.promise.kind === 'play' ? t('You told me I would start. I am still waiting. I will remember this.') : t('You said we would talk about my contract. Nothing happened.'), { link: `player/${p.id}` });
        }
      } else morale(p, 5);
      p.promise = undefined;
    }
    if (p.tagged === lg.season && chance(lg, 0.15)) morale(p, -1);
    if (p.tradeReq && chance(lg, 0.3)) morale(p, -1.5);
  }
}

// ---------- coordinators decide (delegation and AI teams) ----------
export function staffPractice(lg: League, tm: Team): PracticePlan {
  const opp = nextOpponent(lg, tm.tid);
  const list = activeRoster(lg, tm.tid);
  const tired = avg(list.map((p) => p.fat));
  const off = tm.depth.QB?.length ? avg(['QB', 'WR', 'LT'].map((s) => findP(lg, tm.depth[s as 'QB'][0])?.ovr ?? 70)) : 70;
  const days: PracticePlan['days'] = [
    { int: tired > 34 ? 0 : 1, focus: off >= 78 ? 'passO' : 'runO' },
    { int: 1, focus: opp && opp.plan.run > 48 ? 'runD' : 'passD' },
    { int: tired > 24 ? 0 : 1, focus: 'opp' },
  ];
  const g = lg.games.find((x) => x.wk === lg.week && !x.res && (x.h === tm.tid || x.a === tm.tid));
  if (g && g.a === tm.tid && opp && opp.passion > 88) days[0].focus = 'noise';
  if (tm.strat === 'rebuild') days[0] = { int: 1, focus: 'rook' };
  return { days, backups: tm.strat === 'rebuild' ? 2 : 1 };
}
export function nextOpponent(lg: League, tid: number): Team | null {
  const g = lg.games.find((x) => x.wk === lg.week && (x.h === tid || x.a === tid));
  return g ? lg.teams[g.h === tid ? g.a : g.h] : null;
}
/** Game plan from the coordinators' schemes, personnel and the opponent. */
export function staffPlan(lg: League, tm: Team, cur: GamePlan): GamePlan {
  const P = (s: keyof Team['depth'], i = 0): Player | undefined => (tm.depth[s]?.[i] !== undefined ? findP(lg, tm.depth[s][i]) : undefined);
  const qb = P('QB')?.ovr ?? 65;
  const rb = P('RB')?.ovr ?? 65;
  const scheme = { 'West Coast': 42, Spread: 37, 'Power Run': 55, 'Zone Run': 51, Vertical: 41 }[tm.off];
  const opp = nextOpponent(lg, tm.tid);
  const ol = avg((['LT', 'LG', 'C', 'RG', 'RT'] as const).map((s) => P(s)?.ovr ?? 65));
  const dscheme = { '4-3': [25, 40], '3-4': [32, 42], Nickel: [24, 42], 'Cover 2': [17, 22], Blitz: [42, 58] }[tm.def];
  const oppQb = opp ? findP(lg, opp.depth.QB?.[0]) : undefined;
  const oppWr = opp ? findP(lg, opp.depth.WR?.[0]) : undefined;
  const cb = P('CB');
  const type = tm.gm.type;
  return {
    ...cur, run: clamp(Math.round(scheme + (rb - qb) * 0.35), 22, 70), aggr: clamp(Math.round(48 + (qb - 78) * 1.1 + (tm.off === 'Vertical' ? 12 : 0)), 15, 90), tempo: tm.off === 'Spread' ? 2 : 1, pa: tm.off === 'Zone Run' ? 34 : 24, protect: clamp(Math.round(40 + (76 - ol) * 2), 10, 85),
    go4: type === 'analytics' ? 72 : type === 'aggressive' ? 62 : type === 'conservative' ? 25 : 38, two: type === 'analytics' ? 45 : 25, blitz: dscheme[0] + (oppQb && oppQb.r.cmp < 68 ? 8 : 0), man: clamp(dscheme[1] + Math.round(((cb?.r.man ?? 75) - (cb?.r.zon ?? 75)) * 0.8), 10, 85), shell: 5,
    shadow: !!cb && !!oppWr && cb.ovr >= 88 && oppWr.ovr >= 88, spy: !!oppQb && oppQb.r.spd >= 86, focus: clamp(50 - (opp ? (opp.plan.run - 45) * 0.8 : 0), 15, 85), onside: 5, ret: 50, fake: 3, rot: 50,
    lead: type === 'aggressive' || type === 'analytics' ? 'attack' : type === 'old-school' ? 'clock' : 'balanced', trail: 'aggr', feature: cur.feature,
  };
}
export function aiWeekly(lg: League, tm: Team): void {
  tm.prac = staffPractice(lg, tm);
  tm.plan = staffPlan(lg, tm, tm.plan);
  for (const p of allOf(lg, tm.tid)) if (p.inj) staffMedical(lg, p);
  tm.depth = autoDepth(lg, tm);
  tm.inactive = null;
}
/** Weak coordinators misjudge players: noise grows as the rating drops. */
export function staffDepth(lg: League, tm: Team): void {
  const q = (staffVal(lg, tm.tid, 'OC', 'evl') + staffVal(lg, tm.tid, 'DC', 'evl')) / 2;
  const sd = clamp((78 - q) * 0.07, 0, 2.5);
  tm.depth = autoDepth(lg, tm, () => gauss(lg, 0, sd));
}
/** Applies every area the user has fully delegated. Called at the start of each week and before games. */
export function runDelegated(lg: League): void {
  const tm = lg.teams[lg.user];
  const all = lg.set.autoPlay;
  if (lg.deleg.medical === 'staff' || all) for (const p of allOf(lg, tm.tid)) if (p.inj) staffMedical(lg, p);
  if (lg.deleg.depth === 'staff' || all) staffDepth(lg, tm);
  else syncDepth(lg, tm);
  if (lg.deleg.practice === 'staff' || all) tm.prac = staffPractice(lg, tm);
  if (lg.deleg.plan === 'staff' || all) tm.plan = { ...staffPlan(lg, tm, tm.plan) };
  if (lg.deleg.inactives === 'staff' || all) tm.inactive = null;
}
/** Warnings shown next to a player in the depth chart. */
export function depthWarn(p: Player, tm: Team): string | null {
  if (p.susp) return t('Suspended');
  if (p.inj) return canPlay(p) ? t('Playing hurt') : t('Injured');
  if (p.fat > 55) return t('Fatigued');
  if (schemeFit(p, tm) < 60 && p.fit < 60) return t('Low scheme fit');
  return null;
}
export const devSpeed = (lg: League, p: Player): number => (p.tid >= 0 ? devFactor(lg, lg.teams[p.tid], p.pos) : 0.8);
export const benchable = (lg: League, id: number): Player => getP(lg, id);
