/** Owner goals, job security, business and facilities, firing, job market, coach perks. */
import type { Facilities, JobOffer, League, Owner, OwnerGoal, OwnerType, SeasonReview, Team } from '../types';
import { chance, pick, rand, randInt, shuffle } from '../rng';
import { clamp, money, round } from '../util';
import { allOf, hype, mail, news, perk, staffOf, statsIn, teamMorale, teamName, userTeam } from '../league/core';
import { table } from '../league/standings';
import { teamStrength } from '../league/create';
import { capSheet } from '../contracts/cap';
import { RuleError } from '../league/roster';
import { makeStaff, staffPayroll } from '../staff/staff';
import { t } from '../../i18n/en';

export const OWNER_DESC: Record<OwnerType, string> = {
  patient: 'Patient: gives you time to build and rarely panics.', 'win-now': 'Win-now: expects January football every year.', frugal: 'Frugal: smaller budgets, likes cheap wins.', meddling: 'Meddling: has opinions about your roster.', flashy: 'Flashy: wants stars, headlines and full stadiums.',
};

/** Wins a neutral observer expects from this roster. */
export function expectedWins(lg: League, tm: Team): number {
  const all = lg.teams.map((x) => teamStrength(lg, x)).sort((a, b) => b - a);
  const v = teamStrength(lg, tm);
  const mid = (all[15] + all[16]) / 2;
  return clamp(8.5 + (v - mid) * 1.15, 3, 13.5);
}
type GoalDef = { id: string; text: string; w: number; ok: (lg: League, tm: Team) => boolean; mk: (lg: League, tm: Team, exp: number) => { target: number; vars: Record<string, string | number> }; check: (lg: League, tm: Team, g: OwnerGoal) => boolean };
const wins = (tm: Team): number => tm.w + tm.t * 0.5;
const madePO = (lg: League, tm: Team): boolean => lg.games.some((g) => g.wk === 19 && (g.h === tm.tid || g.a === tm.tid)) || [0, 1].some((c) => table(lg).seeds(c)[0] === tm.tid);
const GOALS: GoalDef[] = [
  { id: 'wins', text: 'Win at least {n} games', w: 1.4, ok: () => true, mk: (_l, tm, e) => { const n = Math.round(e + (tm.owner.type === 'win-now' ? 1 : tm.owner.type === 'patient' ? -1 : 0)); return { target: n, vars: { n } }; }, check: (_l, tm, g) => wins(tm) >= g.target },
  { id: 'playoffs', text: 'Make the playoffs', w: 1.3, ok: (lg, tm) => expectedWins(lg, tm) >= 8.8 || tm.owner.type === 'win-now', mk: () => ({ target: 1, vars: {} }), check: (lg, tm) => madePO(lg, tm) },
  { id: 'poWin', text: 'Win a playoff game', w: 1.2, ok: (lg, tm) => expectedWins(lg, tm) >= 10.8, mk: () => ({ target: 1, vars: {} }), check: (lg, tm) => lg.games.some((g) => g.wk > 18 && g.res && (g.h === tm.tid ? g.res.s[1] > g.res.s[0] : g.a === tm.tid && g.res.s[0] > g.res.s[1])) },
  { id: 'youth', text: 'Give {n} players aged 23 or younger at least 250 snaps', w: 0.8, ok: (_l, tm) => tm.strat !== 'win', mk: () => ({ target: 3, vars: { n: 3 } }), check: (lg, tm, g) => allOf(lg, tm.tid).filter((p) => lg.season - p.born <= 23 && (statsIn(p, lg.season).snp ?? 0) >= 250).length >= g.target },
  { id: 'qb', text: 'Develop a young quarterback: 1,500 passing yards from a QB aged 25 or younger', w: 0.9, ok: (lg, tm) => allOf(lg, tm.tid).some((p) => p.pos === 'QB' && lg.season - p.born <= 25 && p.pot >= 78), mk: () => ({ target: 1500, vars: {} }), check: (lg, tm, g) => allOf(lg, tm.tid).some((p) => p.pos === 'QB' && lg.season - p.born <= 25 && (statsIn(p, lg.season).py ?? 0) >= g.target) },
  { id: 'cap', text: 'Finish the season with at least {m} of cap space', w: 0.8, ok: (_l, tm) => tm.owner.type === 'frugal', mk: () => ({ target: 5000, vars: { m: money(5000) } }), check: (lg, tm, g) => capSheet(lg, tm.tid).space >= g.target },
  { id: 'hype', text: 'Raise fan hype to {n}', w: 0.8, ok: (_l, tm) => tm.owner.type === 'flashy' || tm.owner.type === 'frugal' || tm.hype < 60, mk: (_l, tm) => { const n = Math.min(90, Math.round(tm.hype + 8)); return { target: n, vars: { n } }; }, check: (_l, tm, g) => tm.hype >= g.target },
  { id: 'division', text: 'Finish in the top two of the division', w: 0.9, ok: () => true, mk: () => ({ target: 2, vars: {} }), check: (lg, tm) => table(lg).division(tm.conf, tm.div).indexOf(tm.tid) < 2 },
  { id: 'defense', text: 'Allow fewer than {n} points per game', w: 0.7, ok: () => true, mk: () => ({ target: 23, vars: { n: 23 } }), check: (_l, tm, g) => tm.pa / Math.max(1, tm.w + tm.l + tm.t) < g.target },
  { id: 'offense', text: 'Score at least {n} points per game', w: 0.7, ok: (_l, tm) => tm.owner.type !== 'frugal', mk: () => ({ target: 24, vars: { n: 24 } }), check: (_l, tm, g) => tm.pf / Math.max(1, tm.w + tm.l + tm.t) >= g.target },
];
export const goalText = (g: OwnerGoal): string => t(g.text, g.vars);
export function setGoals(lg: League): void {
  const tm = userTeam(lg);
  const e = expectedWins(lg, tm);
  const c = GOALS.filter((g) => g.id !== 'wins' && g.ok(lg, tm));
  const chosen = [GOALS[0], ...shuffle(lg, c).sort((a, b) => b.w - a.w + (rand(lg) - 0.5)).slice(0, 2)];
  tm.owner.goals = chosen.map((g) => ({ id: g.id, text: g.text, w: g.w, done: null, ...g.mk(lg, tm, e) }));
  lg.flags.expWins = Math.round(e * 10);
}
/** Live status for the Home screen. */
export const goalMet = (lg: League, g: OwnerGoal): boolean => !!GOALS.find((x) => x.id === g.id)?.check(lg, userTeam(lg), g);

/** End-of-season verdict. May fire the user. */
export function ownerReview(lg: League): SeasonReview {
  const tm = userTeam(lg);
  const o = tm.owner;
  const lines: string[] = [];
  let pts = 0;
  for (const g of o.goals) {
    g.done = goalMet(lg, g);
    const v = (g.done ? 6 : -7) * g.w * (o.type === 'patient' && !g.done ? 0.65 : o.type === 'win-now' && !g.done ? 1.2 : 1);
    pts += v;
  }
  const exp = (lg.flags.expWins ?? 85) / 10;
  const d = wins(tm) - exp;
  pts += clamp(d * 2.2, -14, 14);
  lines.push(d >= 1.5 ? t('You beat expectations: {w} wins against {e} projected.', { w: wins(tm), e: round(exp, 1) }) : d <= -1.5 ? t('You fell short of expectations: {w} wins against {e} projected.', { w: wins(tm), e: round(exp, 1) }) : t('The record was about what the roster promised: {w} wins, {e} projected.', { w: wins(tm), e: round(exp, 1) }));
  const champ = lg.hist.champs[0]?.y === lg.season && lg.hist.champs[0].w === teamName(tm);
  if (champ) {
    pts += 30;
    lines.push(t('You won the Super Bowl. Nothing else matters tonight.'));
  } else if (madePO(lg, tm)) pts += 5;
  o.trust = clamp(Math.round(o.trust * 0.85 + 60 * 0.15 + pts), 0, 100);
  const first = lg.season === (lg.flags.hired ?? lg.start);
  const line = [10, 18, 22, 27][lg.set.diff] + (o.type === 'win-now' ? 5 : o.type === 'patient' ? -6 : 0) - (first ? 8 : 0);
  let verdict = o.trust >= 75 ? t('The owner is delighted with you.') : o.trust >= 50 ? t('The owner is satisfied and wants progress next year.') : o.trust >= line + 10 ? t('The owner is losing patience.') : t('Your seat is very hot.');
  const ultimatum = lg.flags.ultimatum === lg.season && !madePO(lg, tm);
  if ((o.trust < line || ultimatum) && !champ && !lg.set.autoPlay) {
    verdict = t('The owner has decided to move on. You are fired.');
    fireUser(lg);
  }
  for (const n of seasonWhy(lg, tm)) lines.push(n);
  return { y: lg.season, lines, goals: o.goals.map((g) => ({ ...g })), trust: o.trust, verdict, points: Math.round(pts) };
}
/** Plain-language reasons behind the season, tied to decisions the user controls. */
function seasonWhy(lg: League, tm: Team): string[] {
  const out: string[] = [];
  const gp = Math.max(1, tm.w + tm.l + tm.t);
  const rank = (f: (x: Team) => number): number => [...lg.teams].sort((a, b) => f(b) - f(a)).indexOf(tm) + 1;
  const off = rank((x) => x.pf);
  const def = rank((x) => -x.pa);
  out.push(t('Offense ranked {a} in scoring ({x} per game), defense {b} ({y} allowed).', { a: off, b: def, x: round(tm.pf / gp, 1), y: round(tm.pa / gp, 1) }));
  let to = 0;
  let fs = 0;
  let cocky = 0;
  let close = 0;
  let closeW = 0;
  for (const g of lg.games) {
    if (!g.res || g.wk < 1 || (g.h !== tm.tid && g.a !== tm.tid)) continue;
    const s = g.h === tm.tid ? 1 : 0;
    const a = g.res.box[s];
    const b = g.res.box[1 - s];
    to += b.int + b.fl - a.int - a.fl;
    fs += a.fs;
    cocky += g.res.mind?.[s] ?? 0;
    const m = g.res.s[s] - g.res.s[1 - s];
    if (Math.abs(m) <= 7) {
      close++;
      if (m > 0) closeW++;
    }
  }
  out.push(to >= 5 ? t('A +{n} turnover margin carried the team.', { n: to }) : to <= -5 ? t('A {n} turnover margin cost you games.', { n: to }) : t('The turnover margin was close to even ({n}).', { n: to }));
  if (close >= 4) out.push(t('One-score games: {a} won out of {b}.', { a: closeW, b: close }));
  if (cocky >= 4) out.push(t('The team relaxed with big leads {n} times. Leadership, discipline and the "leading big" setting help.', { n: cocky }));
  const missed = allOf(lg, tm.tid).filter((p) => p.ovr >= 78 && p.injHist.some((i) => i.y === lg.season && i.w >= 6)).length;
  if (missed >= 3) out.push(t('{n} key players missed long stretches with injuries. Practice intensity and the medical staff matter here.', { n: missed }));
  if (fs > 22) out.push(t('{n} false starts: crowd-noise practice would help on the road.', { n: fs }));
  return out;
}

export function fireUser(lg: League): void {
  lg.fired = true;
  lg.flags.firedOnce = 1;
  const tm = userTeam(lg);
  news(lg, 'coach', 'The {t} fire head coach {n}', { t: teamName(tm), n: lg.coach.name }, { tid: tm.tid, big: true });
  lg.coach.timeline.unshift({ y: lg.season, t: t('Fired by the {t}', { t: teamName(tm) }) });
  lg.coach.rep = clamp(lg.coach.rep - 8, 0, 100);
  lg.jobs = jobOffers(lg, true);
}
/** Teams willing to hire the user. There is always at least one offer, so a career never hits a dead end. */
export function jobOffers(lg: League, fired: boolean): JobOffer[] {
  const rep = lg.coach.rep + (fired ? 0 : 12);
  const c = lg.teams.filter((x) => x.tid !== lg.user).sort((a, b) => a.elo - b.elo);
  const n = clamp(1 + Math.floor(rep / 28), 1, 4);
  const lim = clamp(Math.round(6 + rep / 6), 6, 24);
  const open = c.filter((x) => lg.flags[`open${x.tid}`] === lg.season);
  const pool = [...open, ...shuffle(lg, c.slice(0, lim))];
  const seen = new Set<number>();
  const out: JobOffer[] = [];
  for (const x of pool) {
    if (out.length >= n || seen.has(x.tid)) continue;
    seen.add(x.tid);
    out.push({ tid: x.tid, note: x.strat === 'rebuild' ? t('A full rebuild. Low expectations, high picks.') : x.elo > 1540 ? t('A good roster that needs a new voice.') : t('A middle-of-the-pack team that wants a new direction.') });
  }
  return out;
}
export function takeJob(lg: League, tid: number): void {
  if (!lg.jobs.some((j) => j.tid === tid)) throw new RuleError(t('That job is no longer available.'));
  const old = userTeam(lg);
  const nu = lg.teams[tid];
  // the old club hires a coach, the new club's coach leaves
  const free = lg.staff.filter((s) => s.role === 'HC' && s.tid === -1).sort((a, b) => b.mot + b.call - a.mot - a.call)[0] ?? makeStaff(lg, 'HC', -1, 64);
  if (!lg.staff.includes(free)) lg.staff.push(free);
  free.tid = old.tid;
  free.since = lg.season + 1;
  const hc = staffOf(lg, tid, 'HC');
  if (hc) hc.tid = -1;
  old.inactive = null;
  lg.user = tid;
  lg.fired = false;
  lg.jobs = [];
  lg.offers = [];
  lg.nego = {};
  lg.bids = lg.bids.filter((b) => b.tid !== tid);
  lg.flags.hired = lg.season + (lg.phase === 'END' ? 1 : 0);
  nu.owner.trust = nu.owner.type === 'patient' ? 68 : 60;
  nu.owner.goals = [];
  nu.inactive = null;
  lg.coach.timeline.unshift({ y: lg.season, t: t('Hired by the {t}', { t: teamName(nu) }) });
  news(lg, 'coach', 'The {t} hire {n} as head coach and general manager', { t: teamName(nu), n: lg.coach.name }, { tid, big: true });
  mail(lg, nu.owner.name, 'owner', t('Welcome to the {t}', { t: nu.name }), t('We believe in you. Build us a winner.'), { link: 'owner' });
  if (lg.draft && !lg.draft.done) lg.draft.board = [];
}

// ---------- business ----------
export const FAC: { key: keyof Facilities; name: string; desc: string; cost: number }[] = [
  { key: 'train', name: 'Training facility', desc: 'Faster player development', cost: 24000 },
  { key: 'med', name: 'Medical center', desc: 'Fewer injuries, quicker recovery', cost: 20000 },
  { key: 'anal', name: 'Analytics department', desc: 'Better scouting reports and in-game advice', cost: 14000 },
  { key: 'stad', name: 'Stadium improvements', desc: 'Higher attendance and a louder crowd', cost: 32000 },
];
export const facCost = (tm: Team, k: keyof Facilities): number => Math.round(FAC.find((f) => f.key === k)!.cost * (1 + tm.fac[k] * 0.45));
export function buildFacility(lg: League, k: keyof Facilities): void {
  const tm = userTeam(lg);
  if (tm.build) throw new RuleError(t('A project is already under construction.'));
  if (tm.fac[k] >= 5) throw new RuleError(t('This facility is already at the top level.'));
  const c = facCost(tm, k);
  if (tm.cash < c) throw new RuleError(t('Not enough cash: {a} needed, {b} available.', { a: money(c), b: money(tm.cash) }));
  tm.cash -= c;
  tm.build = { key: k, done: lg.season + 1 };
  news(lg, 'business', 'The {t} start work on their {f}', { t: teamName(tm), f: t(FAC.find((f) => f.key === k)!.name).toLowerCase() }, { tid: tm.tid });
}
export function setTicket(lg: League, v: number): void {
  userTeam(lg).ticket = clamp(Math.round(v), 50, 400);
}
export const fairTicket = (tm: Team): number => Math.round(95 + tm.market * 18 + (tm.hype - 50) * 1.1 + tm.fac.stad * 6);
export interface Finance { tickets: number; merch: number; tv: number; playoffs: number; players: number; staff: number; other: number; profit: number }
/** Season finances. Simple on purpose: one table, no spreadsheets. */
export function finances(lg: League, tm: Team): Finance {
  const gp = Math.max(1, tm.w + tm.l + tm.t);
  const f = Math.min(1, gp / 17);
  const tickets = tm.rev;
  const merch = Math.round((tm.market * 14000 + tm.hype * 620) * f);
  const tv = Math.round(lg.cap * 1.18 * f);
  const playoffs = lg.games.filter((g) => g.wk > 18 && g.res && g.h === tm.tid && !g.neutral).length * 22000;
  const s = capSheet(lg, tm.tid);
  const players = Math.round(s.players * f);
  const staff = Math.round((staffPayroll(lg, tm.tid) + 9000) * f);
  const other = Math.round((118000 + tm.market * 9000) * f);
  return { tickets, merch, tv, playoffs, players, staff, other, profit: tickets + merch + tv + playoffs - players - staff - other };
}
/** Yearly budget reset, construction, fan mood. */
export function yearlyBusiness(lg: League): void {
  for (const tm of lg.teams) {
    const f = finances(lg, tm);
    const share = { patient: 0.34, 'win-now': 0.42, frugal: 0.2, meddling: 0.34, flashy: 0.48 }[tm.owner.type];
    tm.cash = Math.round(clamp(tm.cash * 0.35 + 45000 + f.profit * share, 25000, 260000));
    tm.rev = 0;
    if (tm.build && tm.build.done <= lg.season + 1) {
      tm.fac[tm.build.key] = Math.min(5, tm.fac[tm.build.key] + 1);
      if (tm.tid === lg.user) mail(lg, tm.owner.name, 'owner', t('Construction finished'), t('Our {f} is ready. It is now level {n}.', { f: t(FAC.find((x) => x.key === tm.build!.key)!.name).toLowerCase(), n: tm.fac[tm.build.key] }), { link: 'business' });
      tm.build = null;
    } else if (tm.tid !== lg.user && !tm.build && chance(lg, 0.16)) {
      const k = pick(lg, FAC).key;
      if (tm.fac[k] < 4) tm.build = { key: k, done: lg.season + 2 };
    }
    if (chance(lg, 0.1)) for (const k of ['train', 'med', 'anal'] as const) if (tm.fac[k] > 2 && chance(lg, 0.4)) tm.fac[k]--;
    tm.hype = clamp(tm.hype + (62 - tm.hype) * 0.18, 10, 100);
    tm.owner.staffBudget = Math.round((tm.owner.staffBudget * 1.05) / 100) * 100;
    if (tm.tid !== lg.user) tm.ticket = fairTicket(tm);
  }
}
export function ownerSells(lg: League): Owner {
  const tm = userTeam(lg);
  const last = pick(lg, lg.staff).name.split(' ')[1];
  const types: OwnerType[] = ['patient', 'win-now', 'frugal', 'meddling', 'flashy'];
  tm.owner = { ...tm.owner, name: `${pick(lg, ['Alex', 'Jordan', 'Morgan', 'Sam', 'Robin', 'Taylor'])} ${last}`, type: pick(lg, types.filter((x) => x !== tm.owner.type)), trust: clamp(Math.round((tm.owner.trust + 60) / 2), 35, 75) };
  hype(tm, 4);
  return tm.owner;
}

// ---------- coach perks ----------
export const PERKS: { key: string; name: string; desc: string; max: number }[] = [
  { key: 'teacher', name: 'Teacher', desc: '+4% player development per level', max: 5 },
  { key: 'tactician', name: 'Tactician', desc: '+8% game preparation and slightly better situational calls per level', max: 5 },
  { key: 'negotiator', name: 'Negotiator', desc: 'Lower asking prices, calmer agents and easier trades', max: 5 },
  { key: 'scout', name: 'Talent scout', desc: '+10 scouting points and narrower reports per level', max: 5 },
  { key: 'motivator', name: 'Motivator', desc: '+6 motivation per level: fewer complacent leads, better speeches', max: 5 },
  { key: 'clock', name: 'Clock manager', desc: 'Better two-minute execution per level', max: 3 },
  { key: 'diplomat', name: 'Diplomat', desc: 'Press conferences and player talks work better', max: 3 },
];
export const perkCost = (lvl: number): number => 1 + lvl;
export function buyPerk(lg: League, k: string): void {
  const p = PERKS.find((x) => x.key === k);
  const lvl = perk(lg, k);
  if (!p || lvl >= p.max) throw new RuleError(t('This perk is at its maximum.'));
  if (lg.coach.sp < perkCost(lvl)) throw new RuleError(t('You need {n} skill points.', { n: perkCost(lvl) }));
  lg.coach.sp -= perkCost(lvl);
  lg.coach.perks[k] = lvl + 1;
}
export const ownerBonus = (lg: League): void => {
  if (chance(lg, 0.5)) teamMorale(lg, lg.user, 1);
  userTeam(lg).cash += randInt(lg, 2000, 6000);
};
