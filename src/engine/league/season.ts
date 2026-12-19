/** Season end and rollover: awards, retirements, coaching carousel, progression, new league year. */
import type { League, Staff, Team } from '../types';
import { chance, gauss, pick, rand, randInt } from '../rng';
import { clamp } from '../util';
import { pickCaptains, relationships, teamStrength } from './create';
import { hype, mail, nameOf, news, staffOf, statsIn, teamName, userTeam } from './core';
import { table } from './standings';
import { giveAwards, hallOfFame, retire } from '../history/awards';
import { seasonRecords } from '../history/records';
import { retireChance, yearlyStep } from '../players/progress';
import { HIREABLE, applySchemes, refillStaffPool, staffPayroll, staffSalary, staffScore } from '../staff/staff';
import { jobOffers, ownerReview, setGoals, yearlyBusiness } from '../owner/owner';
import { compensatory, rolloverCap } from '../ai/freeagency';
import { snapRatings } from './manage';
import { newDraft, setOrder } from '../draft/draft';
import { t } from '../../i18n/en';

const PO_NAMES: Record<number, string> = { 18: '', 19: 'Wild Card', 20: 'Divisional', 21: 'Conference final', 22: 'Super Bowl' };
/** Last playoff round a team reached: 18 = missed, 23 = champion. */
export function reached(lg: League, tid: number): number {
  let r = 18;
  for (const c of [0, 1]) if (table(lg).seeds(c)[0] === tid) r = 19;
  for (const g of lg.games) if (g.wk > 18 && (g.h === tid || g.a === tid)) {
    r = Math.max(r, g.wk);
    if (g.wk === 22 && g.res && (g.res.s[1] > g.res.s[0] ? g.h : g.a) === tid) r = 23;
  }
  return r;
}
export const reachedName = (r: number): string => (r === 23 ? 'Champions' : r === 22 ? 'Lost Super Bowl' : PO_NAMES[r] ?? '');

/** Runs once, right after the Super Bowl. */
export function seasonEnd(lg: League): void {
  const y = lg.season;
  const tb = table(lg);
  const sb = lg.games.find((g) => g.wk === 22)!;
  const [as, hs] = sb.res!.s;
  const champ = lg.teams[hs > as ? sb.h : sb.a];
  const run = lg.teams[hs > as ? sb.a : sb.h];
  const mv = lg.players.find((p) => p.id === sb.res!.potg);
  lg.hist.champs.unshift({ y, w: teamName(champ), l: teamName(run), score: `${Math.max(as, hs)}-${Math.min(as, hs)}`, mvp: mv ? nameOf(mv) : undefined });
  champ.titles.push(y);
  hype(champ, 14);
  news(lg, 'title', 'The {t} are Super Bowl champions!', { t: teamName(champ) }, { tid: champ.tid, gid: sb.gid, big: true });
  if (mv) {
    mv.aw.push({ y, a: 'Super Bowl MVP' });
    lg.hist.awards.push({ y, a: 'Super Bowl MVP', pid: mv.id, name: nameOf(mv), tid: mv.tid });
  }
  for (const p of lg.players) if (p.tid === champ.tid && p.st !== 'P') p.aw.push({ y, a: 'Champion' });

  giveAwards(lg);
  seasonRecords(lg);

  // standings, finishes, team history
  const rows: League['hist']['standings'][number]['rows'] = [];
  const strength = [...lg.teams].sort((a, b) => teamStrength(lg, b) - teamStrength(lg, a));
  for (const c of [0, 1]) {
    const seeds = tb.seeds(c);
    seeds.forEach((tid, i) => {
      const x = lg.teams[tid];
      rows.push({ tid, w: x.w, l: x.l, t: x.t, pf: x.pf, pa: x.pa, seed: i + 1 });
    });
    for (const d of [0, 1, 2, 3]) tb.division(c, d).forEach((tid, i) => (lg.teams[tid].lastFinish = i + 1));
  }
  lg.hist.standings.unshift({ y, rows });
  if (lg.hist.standings.length > 30) lg.hist.standings.length = 30;
  for (const x of lg.teams) {
    const r = reached(lg, x.tid);
    x.hist.unshift({ y, w: x.w, l: x.l, t: x.t, pf: x.pf, pa: x.pa, fin: x.lastFinish, po: reachedName(r), coach: x.tid === lg.user ? lg.coach.name : (staffOf(lg, x.tid, 'HC')?.name ?? '') });
    if (r >= 19) hype(x, r - 17);
  }
  const g1 = lg.games.filter((g) => g.wk >= 1 && g.wk <= 18 && g.res);
  lg.hist.seasons.unshift({ y, champ: champ.tid, runner: run.tid, mvp: lg.hist.awards.find((a) => a.y === y && a.a === 'MVP')?.name ?? '', avgPts: Math.round((g1.reduce((s, g) => s + g.res!.s[0] + g.res!.s[1], 0) / Math.max(1, g1.length) / 2) * 10) / 10, best: strength[0].tid });

  // draft order: worst record first, then playoff teams by round
  const order = [...lg.teams].map((x) => ({ tid: x.tid, k: [reached(lg, x.tid), (x.w + x.t / 2) / Math.max(1, x.w + x.l + x.t), tb.sos(x.tid), rand(lg)] })).sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2] || a.k[3] - b.k[3]).map((x) => x.tid);
  order.forEach((tid, i) => (lg.flags[`ord${tid}`] = i));

  // user career
  const me = userTeam(lg);
  const r = reached(lg, me.tid);
  const c = lg.coach;
  const rec = (me.w + me.t / 2) / Math.max(1, me.w + me.l + me.t);
  const legacy = Math.round((rec - 0.4) * 22 + Math.max(0, r - 18) * 5 + (r === 23 ? 25 : 0));
  c.legacy = Math.max(0, c.legacy + legacy);
  c.hist.unshift({ y, tid: me.tid, w: me.w, l: me.l, t: me.t, po: reachedName(r), legacy });
  c.rep = clamp(Math.round(c.rep + (rec - 0.48) * 18 + Math.max(0, r - 18) * 2.5), 5, 100);
  c.sp += 1 + (rec >= 0.5 ? 1 : 0) + (r >= 19 ? 1 : 0) + (r >= 21 ? 1 : 0) + (r === 23 ? 2 : 0);
  c.age++;
  c.mot = clamp(c.mot + (rec > 0.6 ? 1 : 0), 40, 90);
  if (r === 23) {
    c.titles++;
    c.timeline.unshift({ y, t: t('Won the Super Bowl with the {t}', { t: teamName(me) }) });
  } else if (r === 22) c.timeline.unshift({ y, t: t('Reached the Super Bowl with the {t}', { t: teamName(me) }) });

  hallOfFame(lg);
  lg.review = ownerReview(lg);
  // the user's games keep their box scores for two seasons; only the latest keeps full play-by-play
  const mine = lg.games.filter((g) => g.res && g.wk > 0 && (g.h === lg.user || g.a === lg.user));
  lg.hist.games = [...mine, ...lg.hist.games.filter((g) => g.y >= y - 1).map((g) => ({ ...g, res: g.res && { ...g.res, log: undefined } }))];

  carousel(lg);
  // retirements and the yearly step
  for (const p of lg.players) {
    if (p.tid === -2) continue;
    if (p.tid === -1) p.yrsFA = (p.yrsFA ?? 0) + 1;
    else p.yrsFA = 0;
    const c0 = retireChance(lg, p);
    const gone = p.tid === -1 && ((p.yrsFA >= 1 && p.ovr < 60) || p.yrsFA >= 2);
    if (gone || chance(lg, c0)) {
      retire(lg, p);
      continue;
    }
    if (p.ovr >= 86 && p.exp >= 7 && p.exp <= 10 && chance(lg, 0.004)) {
      retire(lg, p, true);
      continue;
    }
    const d = yearlyStep(lg, p);
    if (p.tid === lg.user && p.st !== 'P' && (d >= 5 || d <= -5)) lg.review!.lines.push(d > 0 ? t('{n} took a big step: {a} to {b} overall.', { n: nameOf(p), a: p.prev, b: p.ovr }) : t('{n} declined: {a} to {b} overall.', { n: nameOf(p), a: p.prev, b: p.ovr }));
  }
  lg.players = lg.players.filter((p) => p.tid !== -3);
  contractYears(lg);
  const R = lg.review!;
  mail(lg, me.owner.name, 'owner', t('Season review {y}', { y }), `${R.verdict} ${R.lines.slice(0, 2).join(' ')}`, { link: lg.fired ? 'career-end' : 'season-review' });
}
/** Contract-year players who produced get noticed. */
function contractYears(lg: League): void {
  for (const p of lg.players) if (p.tid === lg.user && p.ct && p.ct.yrs[p.ct.yrs.length - 1].y === lg.season && p.ovr >= 80) mail(lg, t('Agent of {n}', { n: nameOf(p) }), 'agent', t('Contract of {n}', { n: nameOf(p) }), t('The deal of {n} is up. Talk to us in the re-sign window or he will test the market.', { n: nameOf(p) }), { link: `player/${p.id}` });
}

/** Coaching changes around the league. Coordinators of winning teams get promoted elsewhere, also from the user's staff. */
function carousel(lg: League): void {
  const y = lg.season;
  const winp = (x: Team): number => (x.w + x.t / 2) / Math.max(1, x.w + x.l + x.t);
  const open: Team[] = [];
  for (const x of lg.teams) {
    if (x.tid === lg.user) continue;
    const hc = staffOf(lg, x.tid, 'HC');
    const prev = x.hist[1] ? (x.hist[1].w + x.hist[1].t / 2) / 17 : 0.5;
    const years = hc ? y - hc.since : 0;
    x.gm.hot = clamp(x.gm.hot * 0.5 + (0.5 - winp(x)) * 90 + (0.5 - prev) * 25 + (x.owner.type === 'win-now' ? 8 : x.owner.type === 'patient' ? -8 : 0), 0, 100);
    if (!hc || (x.gm.hot > 24 && years >= 1 && chance(lg, clamp((x.gm.hot - 18) / 40, 0.1, 0.9))) || (hc.age >= 68 && chance(lg, 0.25))) {
      if (hc) {
        news(lg, 'coach', hc.age >= 68 ? '{n} steps down as head coach of the {t}' : 'The {t} fire head coach {n}', { t: teamName(x), n: hc.name }, { tid: x.tid, big: true });
        hc.tid = -1;
        hc.rep = clamp(hc.rep - 8, 20, 99);
      }
      open.push(x);
      lg.flags[`open${x.tid}`] = y;
      x.gm.hot = 10;
      if (chance(lg, 0.4)) {
        x.gm.mem = 0;
        x.gm.shrewd = randInt(lg, 45, 92);
        x.gm.name = `${pick(lg, ['Alex', 'Chris', 'Pat', 'Sam', 'Jordan', 'Morgan', 'Taylor', 'Casey'])} ${pick(lg, lg.players).ln}`;
      }
    } else x.gm.mem *= 0.75;
  }
  if (lg.fired) lg.jobs = jobOffers(lg, true);
  else if (lg.coach.rep >= 74 && open.length && chance(lg, 0.6)) {
    lg.jobs = jobOffers(lg, false).slice(0, 2);
    mail(lg, t('Your agent'), 'agent', t('Other teams are interested in you'), t('Clubs with open jobs have asked about you. You can stay, or look at the offers on your coach profile.'), { link: 'coach' });
  } else lg.jobs = [];
  for (const x of open) {
    const cands: { s: Staff; v: number }[] = lg.staff
      .filter((s) => (s.role === 'OC' || s.role === 'DC') && s.tid >= 0 && s.tid !== x.tid)
      .map((s) => ({ s, v: staffScore(s) + winp(lg.teams[s.tid]) * 22 + gauss(lg, 0, 7) }));
    cands.push(...lg.staff.filter((s) => s.role === 'HC' && s.tid === -1).map((s) => ({ s, v: staffScore(s) + 8 + gauss(lg, 0, 7) })));
    const b = cands.sort((p, q) => q.v - p.v)[0].s;
    const from = b.tid;
    if (from === lg.user) {
      mail(lg, b.name, 'staff', t('I got a head coaching job'), t('The {t} offered me their head coaching job and I accepted. Thank you for everything.', { t: teamName(x) }), { link: 'staff' });
      lg.coach.rep = clamp(lg.coach.rep + 2, 0, 100);
      x.gm.mem += 0.04;
    }
    news(lg, 'coach', from >= 0 ? 'The {t} hire {n} ({f} {r}) as head coach' : 'The {t} hire {n} as head coach', { t: teamName(x), n: b.name, f: from >= 0 ? lg.teams[from].abbr : '', r: b.role }, { tid: x.tid });
    b.role = 'HC';
    b.tid = x.tid;
    b.since = y + 1;
    b.off ??= x.off;
    b.def ??= x.def;
    b.sal = staffSalary('HC', staffScore(b));
    // a new head coach usually brings his own coordinators
    for (const role of ['OC', 'DC'] as const) if (chance(lg, 0.6)) {
      const old = staffOf(lg, x.tid, role);
      if (old) old.tid = -1;
    }
  }
  for (const x of lg.teams) if (x.tid !== lg.user && winp(x) < 0.4) for (const role of ['OC', 'DC'] as const) if (chance(lg, 0.25)) {
    const old = staffOf(lg, x.tid, role);
    if (old) old.tid = -1;
  }
  for (const s of lg.staff) {
    s.age++;
    for (const k of ['dev', 'call', 'sch', 'mot', 'evl', 'med'] as const) s[k] = Math.round(clamp(s[k] + gauss(lg, s.age < 50 ? 0.6 : -0.3, 1.5), 30, 97));
  }
  lg.staff = lg.staff.filter((s) => s.tid >= 0 || s.age < 70);
  refillStaffPool(lg);
  for (const x of lg.teams) if (x.tid !== lg.user || lg.set.autoPlay) hireStaff(lg, x);
}
/** Fills vacant jobs within the staff budget. */
export function hireStaff(lg: League, tm: Team): void {
  for (const role of HIREABLE) {
    if (staffOf(lg, tm.tid, role)) continue;
    const room = tm.owner.staffBudget - staffPayroll(lg, tm.tid);
    const l = lg.staff.filter((s) => s.tid === -1 && s.role === role).sort((a, b) => staffScore(b) - staffScore(a));
    const s = l.find((x) => x.sal <= Math.max(room, 400)) ?? l[l.length - 1] ?? null;
    if (!s) continue;
    s.tid = tm.tid;
    s.since = lg.season + (lg.phase === 'END' ? 1 : 0);
  }
  applySchemes(lg, tm);
  refillStaffPool(lg);
}

/** Opens the next league year. */
export function newYear(lg: League): void {
  yearlyBusiness(lg);
  rolloverCap(lg);
  lg.season++;
  const capUp = 1.05 + rand(lg) * 0.03;
  lg.cap = Math.round((lg.cap * capUp) / 100) * 100;
  lg.phase = 'RESIGN';
  lg.week = 0;
  lg.day = 0;
  lg.games = [];
  const cut = lg.season;
  for (const x of lg.teams) {
    x.adj = 0;
    for (const k in x.dead) if (Number(k) < cut) delete x.dead[k];
    x.w = x.l = x.t = x.pf = x.pa = x.streak = 0;
    x.irUsed = 0;
    x.trend = [];
    x.inactive = null;
    x.elo = Math.round(1500 + (x.elo - 1500) * 0.6);
  }
  for (const p of lg.players) {
    if (p.tid === -2) continue;
    if (p.tid >= 0 || statsIn(p, lg.season - 1).gp) p.exp++;
    p.fat = 0;
    p.elevN = 0;
    p.elev = undefined;
    if (p.st === 'I' || p.st === 'S' || p.st === 'U' || p.st === 'N') p.st = 'A';
    p.irWk = undefined;
    if (p.tid >= 0) p.mor = clamp(p.mor + (68 - p.mor) * 0.3, 1, 99);
    // about half a year passes between the last game and training camp
    if (p.inj) {
      p.inj.wks = Math.max(0, p.inj.wks - 4);
      if (!p.inj.wks) p.inj = null;
    }
    // contracts forget the past
    if (p.ct) p.ct.yrs = p.ct.yrs.filter((x) => x.y >= lg.season - 1);
    if (p.tagged !== undefined && p.tagged < lg.season) p.tagged = undefined;
    // stats older than 15 seasons are merged by career totals only for active players: nothing to drop
  }
  lg.nego = {};
  lg.offers = [];
  lg.bids = [];
  lg.battles = [];
  lg.mods = [];
  lg.hist.awards = lg.hist.awards.filter((a) => a.y > lg.season - 40);
  lg.picks = lg.picks.filter((k) => k.y >= lg.season);
  compensatory(lg, lg.season);
  if (!lg.draft || lg.draft.y !== lg.season) newDraft(lg, lg.season);
  setOrder(lg, lg.teams.map((x) => x.tid).sort((a, b) => (lg.flags[`ord${a}`] ?? 0) - (lg.flags[`ord${b}`] ?? 0)));
  strategies(lg);
  news(lg, 'league', 'A new league year begins. The salary cap is {c}', { c: `$${(lg.cap / 1000).toFixed(1)}M` }, { big: true });
}
/** Win-now, balanced or rebuild: follows results, talent and the age of the core. */
export function strategies(lg: League): void {
  const str = lg.teams.map((x) => ({ x, v: teamStrength(lg, x) })).sort((a, b) => b.v - a.v);
  str.forEach(({ x }, i) => {
    const last = x.hist[0] ? (x.hist[0].w - x.hist[0].l) / 17 : 0;
    const s = 15.5 - i + last * 10;
    x.strat = s > 6 ? 'win' : s < -8 ? 'rebuild' : 'balanced';
  });
}
/** Before week 1: captains, relationships, owner goals. */
export function openSeason(lg: League): void {
  for (const x of lg.teams) {
    x.captains = x.captains.filter((id) => lg.players.some((p) => p.id === id && p.tid === x.tid));
    if (x.tid !== lg.user || lg.set.autoPlay || !x.captains.length) x.captains = pickCaptains(lg, x);
  }
  relationships(lg);
  snapRatings(lg);
  setGoals(lg);
}
