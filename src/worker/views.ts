/** Read models for the UI. Every view is a pure function of the league; the UI never sees the League object itself. */
import type { Attr, DelegKey, DepthSlot, DraftPick, Game, GamePlan, League, Player, Pos, PracticePlan, Staff, StaffRole, StatKey, StatLine, Team, TradeSide } from '../engine/types';
import { t } from '../i18n/en';
import { avg, clamp, money, round } from '../engine/util';
import { hashSeed } from '../engine/rng';
import { ATTRS, ATTR_NAMES, MOVES, PHYS, POS } from '../engine/players/positions';
import { absWeek, activeRoster, ageOf, allOf, canPlay, careerStats, findP, inSeason, nameOf, onRoster, perk, rosterLimit, shortName, staffOf, statsIn, teamName, userTeam } from '../engine/league/core';
import { CAMP_DAYS, PHASE_NAMES, PO_WEEK, SIM_TARGETS, blockers, userGame } from '../engine/league/calendar';
import { FA_DAYS, expiring, interest } from '../engine/ai/freeagency';
import { PACKAGES, SLOTS, SLOT_NAMES, autoDepth, autoInactives, depthProblems, inactivesFor, slotRating, startersAt } from '../engine/league/depth';
import { PS_LIMIT, IR_RETURNS, faPrice, irWeeksLeft, psEligible } from '../engine/league/roster';
import { chemistryParts, depthWarn, nextOpponent, previewPrep, staffPlan, staffPractice } from '../engine/league/week';
import { SCENARIOS, createLeague, teamStrength } from '../engine/league/create';
import { table, type Row } from '../engine/league/standings';
import { schemeFit, ovrAt } from '../engine/players/fit';
import { estimate, canPlayThrough } from '../engine/sim/injuries';
import { FOCUS_NAMES } from '../engine/sim/postgame';
import { apyOf, capHit, capOutlook, capSheet, contractEnd, deadOnCut, gtdLeft, isPostJune1, marketApy, optionPrice, restructureGain, tagPrice, vetMin, yearsLeft } from '../engine/contracts/cap';
import { PRIO_NAMES, previewDeal, priorities } from '../engine/contracts/negotiate';
import { evalTrade, pickName, pickValue, teamAssets, tradeLabel, tradesOpen } from '../engine/ai/trades';
import { needs, cutOrder, freeAgents } from '../engine/ai/roster';
import { autoChoice, draftPool, fantasyAuto, fantasyTurn, myTurn, offerValue, onClock, rankFor } from '../engine/draft/draft';
import { consensus, potGrade, scoutBudget, scoutView } from '../engine/draft/prospects';
import { COST, knowsMed, knowsPer } from '../engine/draft/scouting';
import { HIREABLE, ROLE_NAMES, staffPayroll, staffScore } from '../engine/staff/staff';
import { FAC, OWNER_DESC, PERKS, expectedWins, facCost, fairTicket, finances, goalMet, goalText, perkCost } from '../engine/owner/owner';
import { ACHIEVEMENTS } from '../engine/league/achievements';
import { REC_KEYS, STAT_NAMES } from '../engine/history/records';
import { careerValue, statLine } from '../engine/history/awards';
import { talkedThisWeek, pressDone } from '../engine/events/press';
import { OTA_FOCUS } from '../engine/league/camp';
import { isRival } from '../engine/league/rivals';
import { attendance, miles } from '../engine/sim/context/context';
import { MOOD_LABEL } from '../engine/sim/context/context';
import { assetValue } from '../engine/players/value';
import { cardOdds, fourthAdvice, suggest, aiDef } from '../engine/sim/playcall';
import { yl } from '../engine/sim/game';
import { keyMoment } from '../engine/sim/run';
import { liveSide, liveSim } from '../engine/sim/live';
import type { PlayType } from '../engine/sim/simConfig';

// ------------------------------------------------------------------ shared rows
export interface PRow {
  id: number; name: string; short: string; pos: Pos; age: number; exp: number; ovr: number; d: number; pot: string; tid: number; no: number; st: Player['st']; inj: string | null; wks: number; susp: number; mor: number; fit: number; fat: number;
  hit: number; end: number; apy: number; arch: string; hold: boolean; req: boolean; block: boolean; elev: boolean;
}
/** Grade of a player's upside. Scouts are precise about their own players and vague about others. */
export function potSeen(lg: League, p: Player): number {
  if (!lg.set.fog || ageOf(lg, p) >= 28) return p.pot;
  const q = staffOf(lg, lg.user, 'HS')?.evl ?? 45;
  const sd = (p.tid === lg.user ? 1.6 : 3.6) * clamp(1.5 - (q - 40) * 0.012, 0.5, 1.5);
  const z = ((hashSeed('pot', lg.seed, p.id) % 2001) / 1000 - 1) * 1.6;
  return clamp(Math.round(p.pot + z * sd), p.ovr, 99);
}
export const prow = (lg: League, p: Player): PRow => ({
  id: p.id, name: nameOf(p), short: shortName(p), pos: p.pos, age: ageOf(lg, p), exp: p.exp, ovr: p.ovr, d: p.ovr - p.prev, pot: potGrade(potSeen(lg, p)), tid: p.tid, no: p.no, st: p.st, inj: p.inj ? t(p.inj.type) : null, wks: p.inj?.wks ?? 0, susp: p.susp, mor: Math.round(p.mor),
  fit: p.tid >= 0 ? Math.round((schemeFit(p, lg.teams[p.tid]) + p.fit) / 2) : schemeFit(p, userTeam(lg)), fat: Math.round(p.fat), hit: capHit(p, lg.season), end: contractEnd(p.ct), apy: apyOf(p.ct), arch: p.arch, hold: !!p.holdout, req: !!p.tradeReq, block: !!p.block, elev: !!p.elev,
});
export interface Ref { id: number; name: string; pos: Pos; tid: number; ovr: number }
const ref = (p: Player): Ref => ({ id: p.id, name: nameOf(p), pos: p.pos, tid: p.tid, ovr: p.ovr });

export interface TLite { tid: number; abbr: string; city: string; name: string; conf: 0 | 1; div: number; c1: string; c2: string; w: number; l: number; t: number }
const tlite = (x: Team): TLite => ({ tid: x.tid, abbr: x.abbr, city: x.city, name: x.name, conf: x.conf, div: x.div, c1: x.c1, c2: x.c2, w: x.w, l: x.l, t: x.t });
export const recStr = (x: { w: number; l: number; t: number }): string => `${x.w}-${x.l}${x.t ? `-${x.t}` : ''}`;
export const weekName = (w: number): string => (w < 0 ? t('Preseason {n}', { n: 4 + w }) : PO_WEEK[w] ? t(PO_WEEK[w]) : t('Week {n}', { n: w }));

const ASK: { key: DelegKey; link: string; text: string }[] = [
  { key: 'depth', link: 'depth', text: 'Review the depth chart your staff suggests' },
  { key: 'practice', link: 'practice', text: 'Approve the practice plan' },
  { key: 'plan', link: 'plan', text: 'Approve the game plan' },
  { key: 'inactives', link: 'inactives', text: 'Set the inactive list' },
];
export const reviewed = (lg: League, k: DelegKey): boolean => lg.flags[`ok:${k}`] === absWeek(lg);
export interface Todo { text: string; link: string; n?: number; tone: 'bad' | 'warn' | 'info' }
export function todos(lg: League): Todo[] {
  const out: Todo[] = [];
  const add = (tone: Todo['tone'], text: string, link: string, n?: number): void => void out.push({ text, link, tone, n });
  const bl = blockers(lg);
  for (const b of bl) add('bad', b.text, b.link);
  const mine = allOf(lg, lg.user);
  const has = (l: string): boolean => bl.some((b) => b.link === l);
  const inj = mine.filter((p) => p.inj?.needs).length;
  if (inj) add('warn', inj === 1 ? t('1 injury needs a decision') : t('{n} injuries need decisions', { n: inj }), 'injuries', inj);
  if (lg.offers.length) add('warn', lg.offers.length === 1 ? t('Trade offer received') : t('{n} trade offers received', { n: lg.offers.length }), 'trade-offers', lg.offers.length);
  if (lg.jobs.length && !lg.fired) add('info', t('Other teams want to hire you'), 'coach', lg.jobs.length);
  for (const p of mine) if (lg.evLog[`eject:${p.id}`] !== undefined) add('warn', t('{n} was ejected. How do you respond?', { n: nameOf(p) }), `player/${p.id}`);
  if (['PRE', 'REG', 'PO'].includes(lg.phase) && userGame(lg) && !userGame(lg)!.res) {
    for (const a of ASK) if (!reviewed(lg, a.key) && (lg.deleg[a.key] === 'ask' || (lg.deleg[a.key] === 'me' && a.key !== 'depth' && a.key !== 'inactives')) && !has(a.link)) add('info', t(a.text), a.link);
    if (lg.week > 0 && !pressDone(lg, 'pre')) add('info', t('Speak to the press before the game'), 'press');
  }
  if (lg.phase === 'RESIGN' && lg.deleg.resign !== 'staff') {
    const n = expiring(lg, lg.user).length;
    if (n) add('warn', t('{n} contracts expire when this window closes', { n }), 'contracts', n);
    const o = mine.filter((p) => p.ct?.opt5 === 'open' && p.dr && lg.season === p.dr.y + 3).length;
    if (o) add('warn', t('Decide on {n} fifth-year option(s)', { n: o }), 'contracts', o);
  }
  if (['RESIGN', 'COMBINE', 'FA', 'DRAFT'].includes(lg.phase) && lg.deleg.scouting !== 'staff' && lg.draft && !lg.draft.done && lg.draft.pts >= 9 && !lg.flags.fantasy) add('info', t('{n} scouting points left to spend', { n: lg.draft.pts }), 'draft');
  if (lg.phase === 'FA') add('info', t('Look for bargains in free agency'), 'free-agents');
  if (lg.phase === 'DRAFT' && lg.draft?.udfa) add('info', t('Sign undrafted rookies before the scramble ends'), 'free-agents');
  if (lg.phase === 'OTA' && lg.flags.otaY !== lg.season) add('warn', t('Choose the focus of the spring program'), 'camp');
  const open = lg.battles.filter((b) => !b.winner).length;
  if (lg.phase === 'CAMP' && open) add('info', open === 1 ? t('1 position battle is open') : t('{n} position battles are open', { n: open }), 'camp', open);
  if (lg.phase === 'PRE') {
    const n = mine.filter(onRoster).length;
    if (n > 53 && !has('roster')) add('warn', t('Cut {n} players to reach 53 before week 1', { n: n - 53 }), 'cuts', n - 53);
  }
  const vac = HIREABLE.filter((r) => !staffOf(lg, lg.user, r)).length;
  if (vac) add('warn', vac === 1 ? t('1 staff job is vacant') : t('{n} staff jobs are vacant', { n: vac }), 'staff', vac);
  if (PERKS.some((p) => perk(lg, p.key) < p.max && lg.coach.sp >= perkCost(perk(lg, p.key)))) add('info', t('You can unlock a coaching perk'), 'coach');
  if (lg.season > lg.start && lg.phase === 'END' && lg.review) add('info', t('Read your season review'), 'season-review');
  else if (lg.phase === 'END' && lg.review) add('info', t('Read your season review'), 'season-review');
  return out;
}

// ------------------------------------------------------------------ head: sent after every action
const ADV: Record<string, string> = { RESIGN: 'Go to the combine', COMBINE: 'Open free agency', FA: 'Next day', OTA: 'Start training camp', CAMP: 'Next camp day', END: 'New league year' };
export function head(lg: League) {
  const me = userTeam(lg);
  const g = userGame(lg);
  const games = ['PRE', 'REG', 'PO'].includes(lg.phase);
  const adv = games ? (g && !g.res ? t('Sim week') : t('Next week')) : lg.phase === 'DRAFT' ? (lg.draft?.done ? t('Start OTAs') : myTurn(lg) ? t('Your pick') : t('Run the draft')) : t(ADV[lg.phase]);
  const sub = games ? weekName(lg.week) : lg.phase === 'FA' ? t('Day {n} of {m}', { n: lg.day, m: FA_DAYS }) : lg.phase === 'CAMP' ? t('Day {n} of {m}', { n: lg.day + 1, m: CAMP_DAYS }) : '';
  return {
    id: lg.id, name: lg.name, user: lg.user, season: lg.season, start: lg.start, phase: lg.phase, week: lg.week, day: lg.day, phaseName: lg.flags.fantasy ? t('Fantasy draft') : t(PHASE_NAMES[lg.phase]), sub, adv,
    rec: recStr(me), teams: lg.teams.map(tlite), blockers: blockers(lg), targets: SIM_TARGETS.filter((x) => x.ph.includes(lg.phase)).map((x) => ({ key: x.key, name: t(x.name) })),
    unread: lg.inbox.filter((m) => !m.read).length, todo: todos(lg).filter((x) => x.tone !== 'info').length, live: !!lg.live, fired: lg.fired, retired: lg.retired, cards: lg.cards.length, stop: lg.stop, space: capSheet(lg, lg.user).space, capOn: lg.set.capOn, set: { ...lg.set }, deleg: { ...lg.deleg }, tut: { ...lg.tut },
    fantasy: !!lg.flags.fantasy, gameDue: games && !!g && !g.res, bye: games && !g, coach: lg.coach.name, draftTurn: myTurn(lg), scenario: lg.scenario, lastGid: lg.lastGid, trades: tradesOpen(lg), offers: lg.offers.length,
  };
}
export type Head = ReturnType<typeof head>;

// ------------------------------------------------------------------ games
export interface GameLite { gid: number; y: number; wk: number; h: number; a: number; slot: Game['slot']; day: string; s: [number, number] | null; ot: boolean; week: string }
const glite = (g: Game): GameLite => ({ gid: g.gid, y: g.y, wk: g.wk, h: g.h, a: g.a, slot: g.slot, day: g.day, s: g.res?.s ?? null, ot: !!g.res?.ot, week: weekName(g.wk) });
export const SLOT_LABEL: Record<Game['slot'], string> = { early: 'Sunday early', late: 'Sunday late', snf: 'Sunday Night Football', mnf: 'Monday Night Football', tnf: 'Thursday Night Football', hol: 'Holiday game', intl: 'International game' };
function nextGame(lg: League) {
  const g = userGame(lg);
  if (!g) return null;
  const h = lg.teams[g.h];
  const a = lg.teams[g.a];
  const opp = g.h === lg.user ? a : h;
  const wp = (x: Team): number => (x.w + x.l + x.t ? (x.w + x.t / 2) / (x.w + x.l + x.t) : 0.5);
  const rival = isRival(h, a);
  const prime = ['snf', 'mnf', 'tnf', 'hol'].includes(g.slot);
  const att = g.wx ? Math.round(attendance({ cap: h.stadium.cap, hype: h.hype, winPct: wp(h), oppWinPct: wp(a), rival, playoff: g.wk > 18, price: h.ticket, basePrice: 110 + h.market * 15, wx: g.wx, market: h.market, prime, stad: h.fac.stad, noise: 0 }) * (g.wk < 1 ? 0.82 : 1)) : 0;
  const diff = (userTeam(lg).elo - opp.elo) / 25 + (g.neutral ? 0 : g.h === lg.user ? 1.8 : -1.8);
  return { ...glite(g), home: g.h === lg.user, opp: opp.tid, oppRec: recStr(opp), neutral: !!g.neutral, rival, prime, slotName: t(SLOT_LABEL[g.slot]), wx: g.wx, stadium: h.stadium.name, city: h.city, cap: h.stadium.cap, att, dome: h.stadium.dome, turf: h.stadium.turf, alt: h.stadium.alt, spread: Math.round(diff * 2) / 2, miles: Math.round(miles(h.stadium, a.stadium)) };
}

export function home(lg: League) {
  const me = userTeam(lg);
  const last = lg.games.find((g) => g.gid === lg.lastGid && g.res && g.y === lg.season);
  const tb = table(lg);
  return {
    next: nextGame(lg), last: last ? glite(last) : null, todos: todos(lg), goals: me.owner.goals.map((g) => ({ text: goalText(g), met: goalMet(lg, g) })), trust: Math.round(me.owner.trust), owner: me.owner.name, chem: Math.round(me.chem), hype: Math.round(me.hype), mor: Math.round(avg(allOf(lg, me.tid).filter((p) => p.st !== 'P').map((p) => p.mor))),
    stories: lg.stories.slice(0, 4), news: lg.news.slice(0, 6).map(newsRow), divRank: tb.division(me.conf, me.div).indexOf(me.tid) + 1, seed: tb.seeds(me.conf).indexOf(me.tid) + 1, power: lg.power.findIndex((x) => x.tid === me.tid) + 1, streak: me.streak, trust10: me.owner.trust < 30,
    battles: lg.battles.length, preDone: pressDone(lg, 'pre'), postDone: pressDone(lg, 'post'),
  };
}
const newsRow = (n: League['news'][number]) => ({ id: n.id, y: n.y, w: n.w, when: n.ph === 'REG' || n.ph === 'PRE' || n.ph === 'PO' ? `${weekName(n.w)}, ${n.y}` : `${t(PHASE_NAMES[n.ph])} ${n.y}`, t: n.t, kind: n.kind, pid: n.pid, tid: n.tid, gid: n.gid, big: !!n.big });
export const news = (lg: League, kind = 'all') => lg.news.filter((n) => kind === 'all' || (kind === 'mine' ? n.tid === lg.user : kind === 'big' ? n.big : n.kind === kind)).map(newsRow);
export const transactions = (lg: League, tid: number) => lg.tx.filter((x, i) => (tid < 0 ? i === 0 || lg.tx[i - 1].t !== x.t : x.tid === tid)).slice(0, 400).map((x, i) => ({ id: i, when: x.ph === 'REG' || x.ph === 'PRE' || x.ph === 'PO' ? `${weekName(x.w)}, ${x.y}` : `${t(PHASE_NAMES[x.ph])} ${x.y}`, t: x.t, pid: x.pid, kind: x.kind, tid: x.tid }));
export const inbox = (lg: League) => lg.inbox.map((m) => ({ ...m, when: m.w ? `${weekName(m.w)}, ${m.y}` : String(m.y) }));
export const events = (lg: League) => lg.cards.map((c) => ({ ...c, who: c.pid !== undefined && findP(lg, c.pid) ? prow(lg, findP(lg, c.pid)!) : null }));

// ------------------------------------------------------------------ roster & player
export function roster(lg: League, tid: number) {
  const l = allOf(lg, tid);
  const c = (s: string): number => l.filter((p) => p.st === s).length;
  return { rows: l.map((p) => prow(lg, p)), active: l.filter(onRoster).length, limit: rosterLimit(lg), ps: c('P'), ir: c('I'), susp: c('S'), pup: c('U') + c('N'), space: capSheet(lg, tid).space, mine: tid === lg.user, off: lg.teams[tid].off, def: lg.teams[tid].def };
}
const TRAITS: [keyof Player['per'], string][] = [['work', 'Work ethic'], ['ego', 'Ego'], ['lead', 'Leadership'], ['loy', 'Loyalty'], ['comp', 'Competitiveness'], ['coach', 'Coachability'], ['media', 'Media handling']];
const LEVELS = ['Very low', 'Low', 'Average', 'High', 'Very high'];
const lvl = (v: number): number => (v < 36 ? 0 : v < 50 ? 1 : v < 66 ? 2 : v < 80 ? 3 : 4);
const REL: Record<string, Attr[]> = {
  QB: ['sac', 'mac', 'dac', 'thp', 'tor', 'pkt', 'car', 'elu'], RB: ['vis', 'elu', 'btk', 'car', 'cth', 'rte', 'rbk', 'pbk'], FB: ['rbk', 'pbk', 'car', 'btk', 'cth'], WR: ['cth', 'rte', 'rel', 'cit', 'elu', 'car', 'rbk'], TE: ['cth', 'rte', 'cit', 'rel', 'rbk', 'pbk', 'btk'],
  OL: ['pbk', 'rbk'], DL: ['prs', 'shd', 'tck', 'pur', 'hit'], LB: ['tck', 'pur', 'shd', 'hit', 'prs', 'zon', 'man', 'bsk'], DB: ['man', 'zon', 'pre', 'bsk', 'tck', 'pur', 'hit'], K: ['kpw', 'kac'], P: ['ppw', 'pac'], LS: ['rbk', 'pbk'],
};
const relOf = (p: Pos): Attr[] => REL[p] ?? (['LT', 'LG', 'C', 'RG', 'RT'].includes(p) ? REL.OL : ['DE', 'DT'].includes(p) ? REL.DL : REL.DB);
const num = (s: StatLine, k: StatKey): number => s[k] ?? 0;
function gamelog(lg: League, p: Player) {
  const out: { gid: number; wk: string; opp: number; home: boolean; res: string; line: string; y: number }[] = [];
  for (const g of lg.games) {
    if (!g.res?.lines || g.wk < 1) continue;
    const s = (g.res.lines[0][p.id] ? 0 : 1) as 0 | 1;
    if (!g.res.lines[s][p.id]) continue;
    const a = g.res.s[s];
    const b = g.res.s[1 - s];
    out.push({ gid: g.gid, y: g.y, wk: weekName(g.wk), opp: s ? g.a : g.h, home: s === 1, res: `${a > b ? t('W') : a < b ? t('L') : t('T')} ${a}-${b}`, line: statLine({ p, st: g.res.lines[s][p.id] }) });
  }
  return out.reverse();
}
export function player(lg: League, id: number) {
  const p = findP(lg, id);
  if (!p) {
    const r = lg.hist.retired.find((x) => x.id === id);
    return r ? { kind: 'retired' as const, id, name: r.name, pos: r.pos, tid: r.tid, last: r.last, peak: r.peak, st: r.st, aw: r.aw, hof: r.hof ?? null, col: r.col, dr: r.dr, seasons: r.seasons, no: r.no, score: r.score } : null;
  }
  const pro = p.tid === -2;
  const mine = p.tid === lg.user;
  const tm = p.tid >= 0 ? lg.teams[p.tid] : userTeam(lg);
  const v = scoutView(lg, p);
  const knowP = pro ? knowsPer(p) : true;
  const show = (a: Attr): number | [number, number] => {
    if (!pro || v.exact) return Math.round(p.r[a]);
    const w = v.hi - v.mid + 1;
    const off = Math.round(((hashSeed('a', p.id, a) % 201) / 100 - 1) * w * 0.5);
    return [clamp(Math.round(p.r[a] + off - w), 1, 99), clamp(Math.round(p.r[a] + off + w), 1, 99)];
  };
  const idx = new Map(ATTRS.map((a, i) => [a, i]));
  const at = (l: Attr[]) => l.map((a) => ({ k: a, name: t(ATTR_NAMES[a]), v: a === 'inj' && !mine && !knowsMed(p) ? null : show(a), d: p.r0 ? Math.round(p.r[a] - p.r0[idx.get(a)!]) : 0, w: POS[p.pos].w[a] ?? 0, low: a === 'inj' }));
  const hits = (p.ct?.yrs ?? []).filter((x) => x.y >= lg.season).map((x) => ({ ...x, hit: x.base + x.sb + x.rb + x.inc, void: x.y > contractEnd(p.ct) }));
  const j1 = isPostJune1(lg);
  const cut = deadOnCut(p.ct, lg.season, j1);
  const cutJ = deadOnCut(p.ct, lg.season, true);
  const rs = restructureGain(p.ct, lg.season, vetMin(p.exp, lg.cap));
  const seasons = [...p.stats].sort((a, b) => b.y - a.y);
  const refs = (ids: (number | undefined)[]): Ref[] => ids.map((x) => findP(lg, x)).filter((x): x is Player => !!x && x.tid === p.tid).map(ref);
  const reasons: string[] = [];
  if (p.tagged === lg.season) reasons.push(t('Unhappy about the tag'));
  if (p.tradeReq) reasons.push(t('Has asked for a trade'));
  if (p.holdout) reasons.push(t('Is holding out'));
  if (tm.streak >= 3) reasons.push(t('Enjoys the winning streak'));
  if (tm.streak <= -3) reasons.push(t('Tired of losing'));
  if (mine && p.ct && marketApy(lg, p) > apyOf(p.ct) * 1.8 && p.ovr >= 76) reasons.push(t('Feels underpaid'));
  if (tm.captains.includes(p.id)) reasons.push(t('Proud to be a captain'));
  if (p.ovr >= 74 && !Object.entries(tm.depth).some(([s, l]) => l.slice(0, startersAt(s as DepthSlot)).includes(p.id))) reasons.push(t('Wants to start'));
  return {
    kind: 'player' as const, row: prow(lg, p), pro, mine, fa: p.tid === -1, gen: !!p.gen, hs: p.hs ?? null, bio: { ht: p.ht, wt: p.wt, col: p.col, born: p.born, exp: p.exp, dr: p.dr, since: p.since ?? null, prevTid: p.prevTid ?? null },
    skill: at(relOf(p.pos)), mental: at(['awr', 'rec', 'cmp', 'dis', 'iq']), phys: at(PHYS), prog: p.prog ?? [],
    per: TRAITS.map(([k, n]) => ({ k, name: t(n), v: knowP && (mine || pro || hashSeed('kn', p.id, k) % 100 < 55) ? lvl(p.per[k]) : null, label: t(LEVELS[lvl(p.per[k])]) })),
    rep: Math.round(p.rep), reasons, fit: { scheme: schemeFit(p, tm), fam: Math.round(p.fit), off: tm.off, def: tm.def },
    ct: p.ct ? { hits, kind: p.ct.kind, end: contractEnd(p.ct), left: yearsLeft(p.ct, lg.season), apy: apyOf(p.ct), gtd: gtdLeft(p.ct, lg.season), opt5: p.ct.opt5 ?? null, cut, cutJ, j1, re: rs } : null,
    market: marketApy(lg, p), ask: p.tid === -1 ? faPrice(lg, p) : null, interest: p.tid === -1 ? interest(lg, p.id) : 0, prio: (Object.entries(priorities(p)) as [keyof typeof PRIO_NAMES, number][]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => t(PRIO_NAMES[k])),
    seasons, career: careerStats(p), log: p.log.slice(0, 30).map((e) => ({ ...e, when: e.w ? `${weekName(e.w)}, ${e.y}` : String(e.y) })), injHist: p.injHist, aw: [...p.aw].reverse(), pb: p.pb ?? 0, ap: p.ap ?? 0, games: gamelog(lg, p),
    inj: p.inj ? { ...p.inj, est: estimate(lg, p), can: canPlayThrough(p.inj), left: irWeeksLeft(lg, p) } : null, susp: p.susp,
    mentor: refs([p.ment])[0] ?? null, mentees: p.tid >= 0 ? allOf(lg, p.tid).filter((x) => x.ment === p.id).map(ref) : [], friends: refs(p.friends ?? []), foe: refs([p.foe])[0] ?? null,
    promise: p.promise ? { kind: p.promise.kind, w: p.promise.w } : null, talked: talkedThisWeek(lg, p), eject: lg.evLog[`eject:${p.id}`] !== undefined, moves: (MOVES[p.pos] ?? []).map((x) => ({ pos: x, ovr: ovrAt(p, x) })), untouch: !!p.untouch, captain: tm.captains.includes(p.id),
    tag: mine && lg.phase === 'RESIGN' && contractEnd(p.ct) < lg.season && p.tagged === undefined && !allOf(lg, lg.user).some((x) => x.tagged === lg.season) ? { tag: tagPrice(lg, p, 'tag'), ttag: tagPrice(lg, p, 'ttag') } : null,
    option: mine && p.ct?.opt5 === 'open' && p.dr && lg.season === p.dr.y + 3 && ['RESIGN', 'COMBINE', 'FA'].includes(lg.phase) ? optionPrice(lg, p) : null, nego: lg.nego[p.id]?.y === lg.season ? { dead: !!lg.nego[p.id].dead } : null,
    sc: pro && p.sc ? { ...v, gLo: potGrade(v.potLo), gHi: potGrade(v.potHi), lvl: p.sc.lvl, combine: p.sc.combine, interviewed: p.sc.interviewed, proDay: p.sc.proDay, med: knowsMed(p) ? (p.sc.med ? t(p.sc.med) : t('No concerns')) : null, region: t(p.sc.region), cost: COST.report[p.sc.lvl] ?? 0, pts: lg.draft?.pts ?? 0, iv: lg.draft?.interviews ?? 0, rank: draftPool(lg).findIndex((x) => x.id === p.id) + 1, onBoard: !!lg.draft?.board.includes(p.id), canIv: ['COMBINE', 'FA', 'DRAFT'].includes(lg.phase), mock: lg.draft?.mock.find((m) => m.pid === p.id) ?? null } : null,
    elig: { ps: p.tid === lg.user && p.st === 'A' && psEligible(p), season: inSeason(lg), phase: lg.phase, trades: tradesOpen(lg) }, canPlay: canPlay(p), value: Math.round(careerValue(p)), season: lg.season,
  };
}
export function compare(lg: League, a: number, b: number) {
  const side = (id: number) => {
    const p = findP(lg, id);
    return p ? { row: prow(lg, p), r: p.r, ht: p.ht, wt: p.wt, st: statsIn(p, lg.season).gp ? statsIn(p, lg.season) : statsIn(p, lg.season - 1), apy: apyOf(p.ct), market: marketApy(lg, p) } : null;
  };
  const A = side(a);
  const B = side(b);
  const keys = A ? [...new Set([...relOf(A.row.pos), ...(B ? relOf(B.row.pos) : []), 'awr', 'cmp', 'dis', 'spd', 'acc', 'agi', 'str', 'sta'] as Attr[])] : [];
  return { a: A, b: B, keys: keys.map((k) => ({ k, name: t(ATTR_NAMES[k]) })), options: allOf(lg, lg.user).concat(A && A.row.tid !== lg.user && A.row.tid >= 0 ? allOf(lg, A.row.tid) : []).sort((x, y) => Number(y.pos === A?.row.pos) - Number(x.pos === A?.row.pos) || y.ovr - x.ovr).map(ref) };
}

export interface DepthP { id: number; name: string; pos: Pos; r: number; warn: string | null; out: boolean; fat: number; no: number }
export function depth(lg: League) {
  const tm = userTeam(lg);
  const sug = autoDepth(lg, tm);
  const slots = SLOTS.map((s) => ({
    slot: s, name: t(SLOT_NAMES[s]), n: startersAt(s),
    list: (tm.depth[s] ?? []).map((id) => findP(lg, id)).filter((p): p is Player => !!p).map((p): DepthP => ({ id: p.id, name: nameOf(p), pos: p.pos, r: Math.round(slotRating(p, s)), warn: depthWarn(p, tm), out: !canPlay(p), fat: Math.round(p.fat), no: p.no })),
    better: sug[s].slice(0, startersAt(s)).some((id) => !tm.depth[s].slice(0, startersAt(s)).includes(id)) ? shortName(findP(lg, sug[s].slice(0, startersAt(s)).find((id) => !tm.depth[s].slice(0, startersAt(s)).includes(id)))!) : null,
  }));
  return { slots, packages: Object.entries(PACKAGES).map(([name, l]) => ({ name: t(name), slots: l })), bad: depthProblems(lg, tm).map((s) => t(SLOT_NAMES[s])), ask: lg.deleg.depth === 'ask' && !reviewed(lg, 'depth'), mode: lg.deleg.depth };
}
export function inactives(lg: League) {
  const tm = userTeam(lg);
  const sit = inactivesFor(lg, tm);
  const auto = autoInactives(lg, tm);
  const l = activeRoster(lg, tm.tid);
  return { rows: l.map((p) => ({ ...prow(lg, p), sit: sit.has(p.id), can: canPlay(p) })).sort((a, b) => Number(b.sit) - Number(a.sit) || b.ovr - a.ovr), up: l.length - sit.size, auto: !tm.inactive, suggested: auto, mode: lg.deleg.inactives };
}
export function injuries(lg: League) {
  const tm = userTeam(lg);
  const l = allOf(lg, tm.tid).filter((p) => p.inj || p.st === 'I' || p.st === 'U' || p.st === 'N');
  return {
    rows: l.map((p) => ({ ...prow(lg, p), est: estimate(lg, p), can: !!p.inj && canPlayThrough(p.inj), plan: p.inj?.plan ?? 'rest', surgery: p.inj?.surgery, needs: !!p.inj?.needs, irLeft: irWeeksLeft(lg, p), conc: !!p.inj?.conc, tier: p.inj?.tier ?? 0, type: p.inj ? t(p.inj.type) : t('Healthy') })).sort((a, b) => Number(b.needs) - Number(a.needs) || b.ovr - a.ovr),
    md: staffOf(lg, tm.tid, 'MD')?.name ?? null, mdQ: staffOf(lg, tm.tid, 'MD')?.med ?? 45, irUsed: tm.irUsed, irMax: IR_RETURNS, season: inSeason(lg), camp: ['OTA', 'CAMP', 'PRE'].includes(lg.phase), mode: lg.deleg.medical,
    league: lg.players.filter((p) => p.tid >= 0 && p.tid !== tm.tid && p.inj && p.inj.wks >= 3 && p.ovr >= 82).sort((a, b) => b.ovr - a.ovr).slice(0, 25).map((p) => prow(lg, p)),
  };
}
export function practiceSquad(lg: League) {
  const l = allOf(lg, lg.user);
  return { ps: l.filter((p) => p.st === 'P').sort((a, b) => b.ovr - a.ovr).map((p) => ({ ...prow(lg, p), elevN: p.elevN ?? 0 })), limit: PS_LIMIT, pool: freeAgents(lg).filter(psEligible).slice(0, 60).map((p) => prow(lg, p)), season: inSeason(lg), active: l.filter(onRoster).length, lim: rosterLimit(lg), mode: lg.deleg.ps };
}
export function captains(lg: League) {
  const tm = userTeam(lg);
  return { ids: tm.captains, rows: activeRoster(lg, tm.tid).map((p) => ({ ...prow(lg, p), lead: lvl(p.per.lead), leadName: t(LEVELS[lvl(p.per.lead)]), leadV: p.per.lead })).sort((a, b) => Number(tm.captains.includes(b.id)) - Number(tm.captains.includes(a.id)) || b.leadV + b.ovr * 0.4 - a.leadV - a.ovr * 0.4).slice(0, 30) };
}
export function chemistry(lg: League) {
  const tm = userTeam(lg);
  const l = allOf(lg, tm.tid).filter((p) => p.st !== 'P');
  return {
    chem: Math.round(tm.chem), parts: chemistryParts(lg, tm).map((x) => ({ label: t(x.label), v: round(x.v, 1) })), happy: [...l].sort((a, b) => b.mor - a.mor).slice(0, 5).map((p) => prow(lg, p)), sad: [...l].sort((a, b) => a.mor - b.mor).slice(0, 5).map((p) => prow(lg, p)),
    feuds: l.filter((p) => p.foe !== undefined && p.foe > p.id && findP(lg, p.foe)?.tid === tm.tid).map((p) => [ref(p), ref(findP(lg, p.foe)!)]), mentors: l.filter((p) => p.ment && findP(lg, p.ment)?.tid === tm.tid).map((p) => [ref(findP(lg, p.ment)!), ref(p)]), trend: tm.trend,
  };
}
export function trends(lg: League) {
  const tm = userTeam(lg);
  return { trend: tm.trend, hist: tm.hist };
}

// ------------------------------------------------------------------ game week
const UNITS: [string, DepthSlot[], number[]][] = [['Quarterback', ['QB'], [1]], ['Running back', ['RB'], [1]], ['Receivers', ['WR', 'TE'], [3, 1]], ['Offensive line', ['LT', 'LG', 'C', 'RG', 'RT'], [1, 1, 1, 1, 1]], ['Defensive line', ['DE', 'DT'], [2, 2]], ['Linebackers', ['LB'], [3]], ['Secondary', ['CB', 'NB', 'FS', 'SS'], [2, 1, 1, 1]], ['Kicking', ['K', 'P'], [1, 1]]];
const unit = (lg: League, tm: Team, u: (typeof UNITS)[number]): number => {
  const v: number[] = [];
  u[1].forEach((s, i) => v.push(...(tm.depth[s] ?? []).map((id) => findP(lg, id)).filter((p): p is Player => !!p && canPlay(p)).slice(0, u[2][i]).map((p) => p.ovr)));
  return Math.round(avg(v) * 10) / 10;
};
export const unitsOf = (lg: League, tid: number): { name: string; v: number; rank: number }[] => UNITS.map((u) => {
  const all = lg.teams.map((x) => unit(lg, x, u));
  return { name: t(u[0]), v: Math.round(all[tid]), rank: all.filter((x) => x > all[tid]).length + 1 };
});
const PAIRS: [number, number, string][] = [[0, 6, 'Passing game vs. secondary'], [2, 6, 'Receivers vs. secondary'], [3, 4, 'Blocking vs. defensive line'], [1, 5, 'Run game vs. linebackers']];
export function scouting(lg: League) {
  const o = nextOpponent(lg, lg.user);
  const g = nextGame(lg);
  if (!o || !g) return null;
  const me = userTeam(lg);
  // the analytics department decides how sharp the tendencies are
  const fog = (k: string, v: number): string => {
    const w = [14, 10, 7, 4, 2, 1][me.fac.anal] ?? 7;
    const off = Math.round(((hashSeed('ten', lg.season, lg.week, k) % 201) / 100 - 1) * w * 0.6);
    return `${clamp(Math.round(v + off - w / 2), 0, 100)}-${clamp(Math.round(v + off + w / 2), 0, 100)}%`;
  };
  const mine = unitsOf(lg, me.tid);
  const their = unitsOf(lg, o.tid);
  const keyP = activeRoster(lg, o.tid).sort((a, b) => b.ovr - a.ovr).slice(0, 6);
  const shell = { '4-3': 'Cover 3', '3-4': 'Cover 3', Nickel: 'Cover 4', 'Cover 2': 'Cover 2', Blitz: 'Cover 1' }[o.def];
  const gp = Math.max(1, o.w + o.l + o.t);
  const hc = staffOf(lg, o.tid, 'HC');
  const tip: string[] = [];
  const sorted = [...their].sort((a, b) => b.rank - a.rank);
  if (sorted[0].rank >= 18) tip.push(t('Their weakest unit is the {u} (number {n} in the league). Attack it.', { u: sorted[0].name.toLowerCase(), n: sorted[0].rank }));
  const best = [...their].sort((a, b) => a.rank - b.rank)[0];
  if (best.rank <= 10) tip.push(t('Respect their {u}: number {n} in the league.', { u: best.name.toLowerCase(), n: best.rank }));
  if (o.plan.blitz >= 35) tip.push(t('They blitz a lot. Screens and quick passes hurt them.'));
  if (o.def === 'Cover 2') tip.push(t('Their two-deep look takes away long passes but leaves room to run.'));
  if (!g.home && o.passion > 86) tip.push(t('It will be loud. A crowd-noise practice cuts false starts.'));
  if (g.wx && g.wx.wind >= 16) tip.push(t('Strong wind in the forecast: plan for a ground game.'));
  return {
    g, opp: o.tid, ppg: round(o.pf / gp, 1), papg: round(o.pa / gp, 1), off: o.off, def: o.def, hc: hc?.name ?? '', pers: hc?.pers ?? o.gm.type, units: their.map((u, i) => ({ ...u, mine: mine[i].v, myRank: mine[i].rank })), pairs: PAIRS.flatMap(([a, b, n]) => [{ name: t(n), us: mine[a].v, them: their[b].v, side: 'off' }, { name: t(n), us: mine[b].v, them: their[a].v, side: 'def' }]),
    tend: [{ name: t('Run share'), v: fog('run', o.plan.run) }, { name: t('Blitz rate'), v: fog('blitz', o.plan.blitz) }, { name: t('Man coverage'), v: fog('man', o.plan.man) }, { name: t('Deep shots'), v: fog('aggr', o.plan.aggr) }, { name: t('Runs in the red zone'), v: fog('rz', clamp(o.plan.run + 6, 0, 90)) }, { name: t('Goes for it on 4th down'), v: fog('go', o.plan.go4) }], shell, key: keyP.map((p) => prow(lg, p)), inj: allOf(lg, o.tid).filter((p) => p.inj && p.ovr >= 68).sort((a, b) => b.ovr - a.ovr).slice(0, 8).map((p) => prow(lg, p)), tips: tip, level: me.fac.anal,
    meet: [...lg.hist.games, ...lg.games].filter((x, i, l) => x.res && x.wk > 0 && (x.h === o.tid || x.a === o.tid) && (x.h === me.tid || x.a === me.tid) && l.findIndex((z) => z.gid === x.gid && z.y === x.y) === i).slice(-4).map(glite),
  };
}
export function practice(lg: League, plan?: PracticePlan) {
  const tm = userTeam(lg);
  const p = plan ?? tm.prac;
  const sug = staffPractice(lg, tm);
  const prep = previewPrep(lg, tm, p);
  return { plan: p, prep: Object.entries(prep).filter(([, v]) => v > 0.05).map(([k, v]) => ({ k, name: t(FOCUS_NAMES[k]), v })).sort((a, b) => b.v - a.v), fat: Math.round(avg(activeRoster(lg, tm.tid).map((x) => x.fat))), sug, sugText: sug.days.map((d) => t(FOCUS_NAMES[d.focus])).join(', '), focus: Object.entries(FOCUS_NAMES).map(([k, n]) => ({ k, name: t(n) })), mode: lg.deleg.practice, ok: reviewed(lg, 'practice'), done: lg.flags.prepped === absWeek(lg), games: ['PRE', 'REG', 'PO'].includes(lg.phase) };
}
export function plan(lg: League, live = false) {
  const tm = userTeam(lg);
  const cur: GamePlan = live && lg.live ? lg.live.side[liveSide(lg)].plan : tm.plan;
  const targets = (['WR', 'TE', 'RB'] as const).flatMap((s) => (tm.depth[s] ?? []).slice(0, s === 'WR' ? 3 : 1)).map((id) => findP(lg, id)).filter((p): p is Player => !!p).map(ref);
  return { plan: cur, sug: staffPlan(lg, tm, tm.plan), targets, mode: lg.deleg.plan, ok: reviewed(lg, 'plan'), off: tm.off, def: tm.def };
}
export function play(lg: League) {
  const g = nextGame(lg);
  return { g, live: !!lg.live, mode: lg.live?.mode ?? null, blockers: blockers(lg).filter((b) => b.link !== 'live'), done: !!userGame(lg)?.res, units: g ? unitsOf(lg, lg.user).map((u, i) => ({ ...u, them: unitsOf(lg, g.opp)[i].v })) : [], prep: practice(lg).prep.slice(0, 3), todo: todos(lg).filter((x) => ['depth', 'practice', 'plan', 'inactives', 'injuries'].includes(x.link)), score: lg.live ? lg.live.side.map((s) => s.score) : null };
}
const CARDS: PlayType[] = ['inside', 'outside', 'qbrun', 'screen', 'quick', 'short', 'deep', 'pa', 'trick'];
export function live(lg: League) {
  const gs = lg.live;
  if (!gs) return null;
  const sim = liveSim(lg);
  const me = liveSide(lg);
  const need = sim.need(me);
  const wp = sim.homeWp();
  const adv = (): { text: string; go: number; fg: number | null; punt: number | null; conv: number; fgP: number; best: string } | null => {
    if (need !== 'fourth' || !lg.set.advisor) return null;
    const a = fourthAdvice(sim, me);
    // a weak analytics department is not always right
    const lv = userTeam(lg).fac.anal;
    const n = (k: string): number => ((hashSeed('adv', gs.gid, gs.snap, k) % 201) / 100 - 1) * (0.06 - lv * 0.011);
    const go = clamp(a.go + n('g'), 0.01, 0.99);
    const fg = a.fg === null ? null : clamp(a.fg + n('f'), 0.01, 0.99);
    const punt = a.punt === null ? null : clamp(a.punt + n('p'), 0.01, 0.99);
    const best = fg !== null && fg >= go && fg >= (punt ?? 0) ? 'fg' : punt !== null && punt > go ? 'punt' : 'go';
    return { text: best === 'go' ? t('Go for it') : best === 'fg' ? t('Kick the field goal') : t('Punt'), go, fg, punt, conv: a.conv, fgP: a.fgP, best };
  };
  const two = (): string | null => {
    if (need !== 'pat' || !lg.set.advisor) return null;
    const m = sim.margin(me);
    return gs.q === 4 && [-2, -5, -10, 1, 5, -8].includes(m) ? t('Two points: the score makes it worth the risk.') : t('Take the extra point.');
  };
  const side = (i: 0 | 1) => {
    const s = gs.side[i];
    return { tid: s.tid, score: s.score, to: s.to, mom: Math.round(s.mom), mind: s.mind, mood: t(MOOD_LABEL[s.mind]), box: s.box, ch: s.ch };
  };
  const lines = (i: 0 | 1) => Object.entries(gs.side[i].lines).map(([id, l]) => ({ p: findP(lg, Number(id)), l })).filter((x) => x.p && (num(x.l, 'pa') || num(x.l, 'ra') || num(x.l, 'tg') || num(x.l, 'sack') || num(x.l, 'di'))).map((x) => ({ id: x.p!.id, name: shortName(x.p!), pos: x.p!.pos, line: liveLine(x.l), v: num(x.l, 'py') * 0.4 + num(x.l, 'ry') + num(x.l, 'rcy') + num(x.l, 'sack') * 30 + num(x.l, 'di') * 40 })).sort((a, b) => b.v - a.v).slice(0, 7);
  const lu = sim.c[me].lu;
  const bench = gs.side[me].bench;
  const tired = (p: Player) => ({ ...ref(p), name: shortName(p), fat: Math.round(gs.side[me].fat[p.id] ?? 0), line: liveLine(gs.side[me].lines[p.id] ?? {}) });
  // the suggestion uses the game's dice: put them back, reading the screen must not change the game
  const dice = gs.rng;
  const d = need === 'def' ? aiDef(sim, me) : null;
  gs.rng = dice;
  const key = gs.mode === 'key' ? keyMoment(sim, me) : null;
  return {
    gid: gs.gid, me, need, key, phase: gs.phase, q: gs.q, clock: Math.round(gs.clock), ot: gs.ot, poss: gs.poss, ball: Math.round(gs.ball), down: gs.down, dist: Math.round(gs.dist), yl: yl(gs.ball), side: [side(0), side(1)] as const, wp: me === 1 ? wp : 1 - wp, wps: gs.wps.filter((_, i, l) => l.length < 90 || i % Math.ceil(l.length / 90) === 0).map((x) => (me === 1 ? x : 1 - x)), mode: gs.mode,
    crowd: Math.round(gs.crowd), att: gs.att, cap: gs.cap, wx: gs.wx, home: me === 1 && !gs.neutral, last: gs.last, log: gs.log.slice(-60), n: gs.log.length, drive: gs.drive, drives: gs.drives.slice(-8),
    cards: need === 'off' || need === 'fourth' ? CARDS.map((c) => ({ type: c, odds: cardOdds(sim, me, c) })) : [], pick: need === 'off' || need === 'fourth' ? suggest(sim, me) : null, advice: adv(), two: two(), defPick: d, chal: gs.chal && gs.chal.side === me ? { text: gs.chal.text, left: gs.side[me].ch, hint: gs.side[me].to > 0 } : null,
    subs: [lu.qb, ...lu.rb.slice(0, 2), ...lu.wr.slice(0, 3), lu.te[0], ...lu.dl, ...lu.lb, ...lu.cb, lu.fs, lu.ss].filter(Boolean).map(tired), benched: bench.map((id) => findP(lg, id)).filter((p): p is Player => !!p).map(ref), qbs: (userTeam(lg).depth.QB ?? []).map((id) => findP(lg, id)).filter((p): p is Player => !!p && sim.c[me].by.has(p.id)).map((p) => ({ ...tired(p), on: p.id === lu.qb.id })), lines: [lines(0), lines(1)] as const, spoke: gs.keySeen.includes('speech'), inj: gs.inj.map((i) => ({ name: findP(lg, i.pid) ? shortName(findP(lg, i.pid)!) : '', t: t(i.t), side: i.side, w: i.w })), fgDist: Math.round(100 - gs.ball + 17), margin: sim.margin(me), speed: 0, qb: shortName(lu.qb), hurry: gs.side[me].hurry,
  };
}
function liveLine(l: StatLine): string {
  const o: string[] = [];
  if (num(l, 'pa')) o.push(t('{a}/{b}, {c} yds, {d} TD, {e} INT', { a: num(l, 'pc'), b: num(l, 'pa'), c: num(l, 'py'), d: num(l, 'ptd'), e: num(l, 'int') }));
  if (num(l, 'ra')) o.push(t('{a} car, {b} yds, {c} TD', { a: num(l, 'ra'), b: num(l, 'ry'), c: num(l, 'rtd') }));
  if (num(l, 'tg')) o.push(t('{a} rec, {b} yds, {c} TD', { a: num(l, 'rec'), b: num(l, 'rcy'), c: num(l, 'rctd') }));
  if (num(l, 'sack')) o.push(t('{a} sacks', { a: num(l, 'sack') }));
  if (num(l, 'di')) o.push(t('{a} INT', { a: num(l, 'di') }));
  return o.join('; ');
}
export function result(lg: League, gid: number, y: number) {
  const g = (y === lg.season ? lg.games.find((x) => x.gid === gid) : undefined) ?? lg.hist.games.find((x) => x.gid === gid && (x.y === y || !y)) ?? lg.games.find((x) => x.gid === gid);
  if (!g?.res) return null;
  const r = g.res;
  const pl = (s: 0 | 1) => Object.entries(r.lines?.[s] ?? {}).map(([id, l]) => {
    const p = findP(lg, Number(id));
    return { id: Number(id), name: p ? shortName(p) : t('Retired player'), pos: p?.pos ?? 'QB', l };
  });
  const pg = findP(lg, r.potg);
  return { ...glite(g), res: { s: r.s, ot: r.ot, att: r.att, wx: r.wx, box: r.box, notes: r.notes, scoring: r.scoring ?? [], log: r.log ?? [], mode: r.mode, inj: (r.inj ?? []).map((i) => ({ ...i, name: findP(lg, i.pid) ? nameOf(findP(lg, i.pid)!) : '' })) }, pl: [pl(0), pl(1)] as const, potg: pg ? { ...ref(pg), line: statLine({ p: pg, st: r.lines?.[0][pg.id] ?? r.lines?.[1][pg.id] ?? {} }) } : null, stadium: lg.teams[g.h].stadium.name, cap: lg.teams[g.h].stadium.cap, mine: g.h === lg.user || g.a === lg.user, canPress: g.gid === lg.lastGid && g.y === lg.season && g.wk > 0 && !pressDone(lg, 'post') && ['REG', 'PO'].includes(lg.phase), neutral: !!g.neutral, thisWeek: g.wk === lg.week && g.y === lg.season };
}
export const press = (lg: League) => ({ p: lg.press, pre: pressDone(lg, 'pre'), post: pressDone(lg, 'post'), played: !!userGame(lg)?.res, can: ['REG', 'PO'].includes(lg.phase) && !!userGame(lg), opp: nextOpponent(lg, lg.user)?.tid ?? null });

// ------------------------------------------------------------------ league
export function standings(lg: League, y = 0) {
  if (y && y !== lg.season) {
    const s = lg.hist.standings.find((x) => x.y === y);
    return { y, past: s?.rows ?? [], div: [], seeds: [[], []] as number[][], years: [lg.season, ...lg.hist.standings.map((x) => x.y)], rows: {} as Record<number, Row>, po: [] as GameLite[], week: lg.week, phase: lg.phase };
  }
  const tb = table(lg);
  const rows: Record<number, Row> = {};
  for (const [k, v] of tb.rows) rows[k] = v;
  return { y: lg.season, past: [], div: [0, 1].flatMap((c) => [0, 1, 2, 3].map((d) => ({ c, d, tids: tb.division(c, d) }))), seeds: [tb.seeds(0), tb.seeds(1)], rows, years: [lg.season, ...lg.hist.standings.map((x) => x.y).filter((x) => x !== lg.season)], po: lg.games.filter((g) => g.wk > 18).map(glite), week: lg.week, phase: lg.phase };
}
export const schedule = (lg: League, wk: number, tid: number) => ({ games: lg.games.filter((g) => (tid >= 0 ? g.h === tid || g.a === tid : g.wk === wk)).sort((a, b) => a.wk - b.wk).map(glite), weeks: [...new Set(lg.games.map((g) => g.wk))].sort((a, b) => a - b).map((w) => ({ w, name: weekName(w) })), now: lg.week, bye: tid >= 0 && lg.games.length ? [...Array(18).keys()].map((i) => i + 1).find((w) => !lg.games.some((g) => g.wk === w && (g.h === tid || g.a === tid))) ?? null : null });
export const LEADER_KEYS: StatKey[] = ['py', 'ptd', 'int', 'pc', 'ry', 'ra', 'rtd', 'rcy', 'rec', 'rctd', 'tk', 'tfl', 'sack', 'di', 'pd', 'ff', 'fgm', 'pny', 'pen'];
export const LEADER_NAMES: Partial<Record<StatKey, string>> = { py: 'Passing yards', ptd: 'Passing TD', int: 'Interceptions thrown', pc: 'Completions', ry: 'Rushing yards', ra: 'Rush attempts', rtd: 'Rushing TD', rcy: 'Receiving yards', rec: 'Receptions', rctd: 'Receiving TD', tk: 'Tackles', tfl: 'Tackles for loss', sack: 'Sacks', di: 'Interceptions', pd: 'Passes defended', ff: 'Forced fumbles', fgm: 'Field goals', pny: 'Punt yards', pen: 'Penalties' };
export function leaders(lg: League, k: StatKey, y: number, po: boolean) {
  const yy = y || (lg.players.some((p) => statsIn(p, lg.season).gp) ? lg.season : lg.season - 1);
  const rows = lg.players.filter((p) => p.tid !== -2).map((p) => ({ p, v: statsIn(p, yy, po)[k] ?? 0 })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 50);
  return { y: yy, years: Array.from({ length: 8 }, (_, i) => lg.season - i), rows: rows.map(({ p, v }) => ({ id: p.id, name: nameOf(p), pos: p.pos, tid: p.stats.filter((s) => s.y === yy).slice(-1)[0]?.tid ?? p.tid, v: round(v, 1), gp: statsIn(p, yy, po).gp ?? 0 })), keys: LEADER_KEYS.map((x) => ({ k: x, name: t(LEADER_NAMES[x]!) })) };
}
export function teamStats(lg: League) {
  const a = lg.teams.map((x) => ({ tid: x.tid, gp: 0, pf: x.pf, pa: x.pa, py: 0, ry: 0, oy: 0, dy: 0, to: 0, sk: 0, pen: 0 }));
  for (const g of lg.games) if (g.res && g.wk > 0 && g.wk < 19) for (const s of [0, 1] as const) {
    const r = a[s ? g.h : g.a];
    const b = g.res.box[s];
    const o = g.res.box[1 - s];
    r.gp++;
    r.py += b.py;
    r.ry += b.ry;
    r.oy += b.py + b.ry;
    r.dy += o.py + o.ry;
    r.to += o.int + o.fl - b.int - b.fl;
    r.sk += o.sk;
    r.pen += b.pen;
  }
  return a;
}
export const power = (lg: League) => lg.power.map((p, i) => ({ tid: p.tid, rank: i + 1, d: p.prev ? p.prev - i - 1 : 0, score: p.score }));
export function teamPage(lg: League, tid: number) {
  const x = lg.teams[tid];
  const tb = table(lg);
  return {
    tid, stadium: x.stadium, market: x.market, hype: Math.round(x.hype), off: x.off, def: x.def, strat: x.strat, owner: { name: x.owner.name, type: x.owner.type }, gm: x.gm.name, gmType: x.gm.type, mem: x.gm.mem, hot: Math.round(x.gm.hot), staff: lg.staff.filter((s) => s.tid === tid).map(staffRow).sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role)), units: unitsOf(lg, tid), rows: allOf(lg, tid).filter((p) => p.st !== 'P').sort((a, b) => b.ovr - a.ovr).map((p) => prow(lg, p)), space: capSheet(lg, tid).space, hist: x.hist, titles: x.titles, divRank: tb.division(x.conf, x.div).indexOf(tid) + 1, power: lg.power.findIndex((p) => p.tid === tid) + 1, ovr: Math.round(teamStrength(lg, x)), needs: Object.entries(needs(lg, tid)).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k), picks: lg.picks.filter((k) => k.own === tid && !k.pid).sort((a, b) => a.y - b.y || a.r - b.r).map((k) => pickName(lg, k)), mine: tid === lg.user, fac: x.fac,
  };
}
export function teamsList(lg: League) {
  return lg.teams.map((x) => ({ tid: x.tid, ovr: Math.round(teamStrength(lg, x)), strat: x.strat, space: capSheet(lg, x.tid).space, hc: x.tid === lg.user ? lg.coach.name : (staffOf(lg, x.tid, 'HC')?.name ?? '') }));
}
export const history = (lg: League) => ({ champs: lg.hist.champs, seasons: lg.hist.seasons, drafts: lg.hist.drafts.map((d) => ({ y: d.y, g: d.grades[lg.user] ?? '-', picks: d.picks })) });
export const records = (lg: League, scope: 'game' | 'season' | 'career', tid: number) => (tid < 0 ? lg.hist.rec : (lg.hist.frec[tid] ?? [])).filter((r) => r.scope === scope).map((r) => ({ ...r, what: t(STAT_NAMES[r.k as StatKey] ?? r.k), now: !!findP(lg, r.pid) })).sort((a, b) => [...REC_KEYS, 'fglg'].indexOf(a.k as StatKey) - [...REC_KEYS, 'fglg'].indexOf(b.k as StatKey) || b.v - a.v);
export function awards(lg: League, y: number) {
  const years = [...new Set(lg.hist.awards.map((a) => a.y))].sort((a, b) => b - a);
  const yy = y || years[0] || 0;
  return { y: yy, years, list: lg.hist.awards.filter((a) => a.y === yy), all: lg.hist.allPro.find((a) => a.y === yy) ?? null };
}
export const hof = (lg: League) => ({ in: lg.hist.retired.filter((r) => r.hof).sort((a, b) => b.hof! - a.hof! || b.score - a.score), next: lg.hist.retired.filter((r) => !r.hof && r.score >= 40).sort((a, b) => b.score - a.score).slice(0, 15), season: lg.season });
export function legacy(lg: League) {
  const tm = userTeam(lg);
  return { hist: tm.hist, titles: lg.hist.champs.filter((c) => c.w.endsWith(` ${tm.name}`)).map((c) => c.y), ring: lg.hist.retired.filter((r) => tm.ring.includes(r.id)), retNo: tm.retNo, cand: lg.hist.retired.filter((r) => r.tid === tm.tid && !tm.ring.includes(r.id)).sort((a, b) => b.score - a.score).slice(0, 12), used: lg.flags.ringY === lg.season, coach: lg.coach.timeline };
}

// ------------------------------------------------------------------ office: money
export function cap(lg: League, tid = lg.user) {
  const s = capSheet(lg, tid);
  const j1 = isPostJune1(lg);
  return {
    s, season: lg.season, j1, rows: allOf(lg, tid).filter((p) => p.st !== 'P').map((p) => ({ ...prow(lg, p), dead: deadOnCut(p.ct, lg.season, j1).now, save: deadOnCut(p.ct, lg.season, j1).save, gain: restructureGain(p.ct, lg.season, vetMin(p.exp, lg.cap)).gain })).sort((a, b) => b.hit - a.hit), out: capOutlook(lg, tid), on: lg.set.capOn, cash: lg.teams[tid].cash,
    exp: allOf(lg, tid).filter((p) => p.st !== 'P' && contractEnd(p.ct) === lg.season).sort((a, b) => b.ovr - a.ovr).map((p) => prow(lg, p)),
  };
}
export function contracts(lg: League) {
  const mine = allOf(lg, lg.user).filter((p) => p.st !== 'P');
  const deal = (p: Player) => ({ ...prow(lg, p), market: marketApy(lg, p), dead: !!lg.nego[p.id]?.dead && lg.nego[p.id].y === lg.season, talks: !!lg.nego[p.id] && lg.nego[p.id].y === lg.season, keep: p.ovr >= 74 && ageOf(lg, p) <= POS[p.pos].age[1] + 1 });
  const win = lg.phase === 'RESIGN';
  return {
    win, expiring: expiring(lg, lg.user).sort((a, b) => b.ovr - a.ovr).map(deal), last: mine.filter((p) => contractEnd(p.ct) === lg.season && p.ct?.kind !== 'ps').sort((a, b) => b.ovr - a.ovr).map(deal), opts: mine.filter((p) => p.ct?.opt5 === 'open' && p.dr && lg.season === p.dr.y + 3).map((p) => ({ ...deal(p), price: optionPrice(lg, p) })), canOpt: ['RESIGN', 'COMBINE', 'FA'].includes(lg.phase),
    tagged: mine.filter((p) => p.tagged === lg.season).map(deal), space: capSheet(lg, lg.user).space, mode: lg.deleg.resign, season: lg.season,
  };
}
export function nego(lg: League, pid: number) {
  const p = findP(lg, pid);
  const n = lg.nego[pid];
  if (!p) return null;
  return { row: prow(lg, p), n: n && n.y === lg.season ? n : null, market: marketApy(lg, p), min: vetMin(p.exp, lg.cap), space: capSheet(lg, lg.user).space, cash: userTeam(lg).cash, interest: interest(lg, pid), bid: lg.bids.find((b) => b.pid === pid && b.tid === lg.user)?.offer ?? null, season: lg.season, capOn: lg.set.capOn, cur: capHit(p, lg.season), fa: lg.phase === 'FA', done: p.tid === lg.user && n?.y !== undefined && !!p.ct && p.ct.signed === lg.season && p.ct.kind === 'vet' && contractEnd(p.ct) > lg.season - 1 && !!n.last && !n.dead && n.msg === t('We have a deal!') };
}
export function dealPreview(lg: League, pid: number, yrs: number, apy: number, gtd: number, bonus: number, voidYrs: number) {
  const p = findP(lg, pid);
  const n = lg.nego[pid];
  if (!p || !n) return [];
  return previewDeal(lg, p, { yrs, apy, gtd, bonus, voidYrs }, n.kind).yrs.filter((x) => x.y >= lg.season).map((x) => ({ y: x.y, hit: x.base + x.sb + x.rb + x.inc, g: x.g }));
}
export function freeAgentsView(lg: League, pos: string, sort: string, q: string) {
  const grp = (p: Player): boolean => pos === 'ALL' || p.pos === pos || (pos === 'OL' && ['LT', 'LG', 'C', 'RG', 'RT'].includes(p.pos)) || (pos === 'DL' && ['DE', 'DT'].includes(p.pos)) || (pos === 'S' && ['FS', 'SS'].includes(p.pos)) || (pos === 'ST' && ['K', 'P', 'LS'].includes(p.pos));
  const l = lg.players.filter((p) => p.tid === -1 && grp(p) && (!q || nameOf(p).toLowerCase().includes(q.toLowerCase())));
  const nd = needs(lg, lg.user);
  const rows = l.map((p) => ({ ...prow(lg, p), ask: faPrice(lg, p), int: interest(lg, p.id), bid: lg.bids.some((b) => b.pid === p.id && b.tid === lg.user), need: nd[p.pos] > 1.1, rookie: p.exp === 0 && !!p.sc && !p.dr, prev: p.prevTid ?? null }));
  rows.sort((a, b) => (sort === 'ask' ? b.ask - a.ask : sort === 'age' ? a.age - b.age : sort === 'need' ? Number(b.need) - Number(a.need) || b.ovr - a.ovr : b.ovr - a.ovr));
  return { rows: rows.slice(0, 300), total: rows.length, space: capSheet(lg, lg.user).space, phase: lg.phase, day: lg.day, days: FA_DAYS, n: allOf(lg, lg.user).filter(onRoster).length, limit: rosterLimit(lg), needs: Object.entries(nd).filter(([, v]) => v > 1.1).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k), bids: lg.bids.filter((b) => b.tid === lg.user).map((b) => ({ ...b, p: ref(findP(lg, b.pid)!) })), cash: userTeam(lg).cash };
}
export interface PickV { id: number; name: string; v: number }
const pv = (lg: League, k: DraftPick): PickV => ({ id: k.id, name: pickName(lg, k), v: Math.round(pickValue(lg, k)) });
export function tradeAssets(lg: League, tid: number) {
  const one = (x: number) => {
    const a = teamAssets(lg, x);
    return { players: a.players.map((p) => ({ ...prow(lg, p), v: Math.round(assetValue(lg, p)) })), picks: a.picks.sort((m, n) => m.y - n.y || m.r - n.r).map((k) => pv(lg, k)), space: capSheet(lg, x).space };
  };
  const o = lg.teams[tid];
  return { me: one(lg.user), them: one(tid), open: tradesOpen(lg), strat: o.strat, gm: o.gm.name, type: o.gm.type, mem: o.gm.mem, needs: Object.entries(needs(lg, tid)).filter(([, v]) => v > 1).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k), deadline: 9 };
}
export function tradeEval(lg: League, ai: number, give: TradeSide, get: TradeSide) {
  if (!give.players.length && !give.picks.length && !get.players.length && !get.picks.length) return null;
  const e = evalTrade(lg, ai, give, get);
  return { ok: e.ok, ratio: round(Math.min(2, e.ratio), 2), msg: e.msg };
}
const sideView = (lg: League, s: TradeSide) => ({ players: s.players.map((id) => findP(lg, id)).filter((p): p is Player => !!p).map((p) => prow(lg, p)), picks: s.picks.map((id) => lg.picks.find((k) => k.id === id)).filter((k): k is DraftPick => !!k).map((k) => pv(lg, k)) });
export function tradeOffers(lg: League) {
  return { list: lg.offers.map((o) => ({ ...o, giveV: sideView(lg, o.give), getV: sideView(lg, o.get), value: offerValue(lg, o), gm: lg.teams[o.from].gm.name })), block: allOf(lg, lg.user).filter((p) => p.block).map(ref), open: tradesOpen(lg) };
}
export const sideLabel = (lg: League, s: TradeSide) => ({ text: tradeLabel(lg, s), v: sideView(lg, s) });

// ------------------------------------------------------------------ draft
export interface ProRow { id: number; name: string; pos: Pos; age: number; col: string; arch: string; lo: number; hi: number; g: string; rank: number; lvl: number; board: number; forty: number | null; med: boolean; iv: boolean; need: boolean; region: string; proj: string }
export function draftHub(lg: League) {
  const d = lg.draft;
  if (!d || lg.flags.fantasy) return null;
  const nd = needs(lg, lg.user);
  const pool = draftPool(lg);
  const rows = pool.map((p, i): ProRow => {
    const v = scoutView(lg, p);
    const a = potGrade(v.potLo);
    const b = potGrade(v.potHi);
    const n = d.at + i + 1;
    return { id: p.id, name: nameOf(p), pos: p.pos, age: ageOf(lg, p), col: p.col, arch: p.arch, lo: v.lo, hi: v.hi, g: a === b ? a : `${a}-${b}`, rank: i + 1, lvl: p.sc!.lvl, board: d.board.indexOf(p.id) + 1, forty: p.sc!.combine?.forty ?? null, med: !!p.sc!.med && knowsMed(p), iv: p.sc!.interviewed, need: nd[p.pos] > 1.1, region: p.sc!.region, proj: n <= 224 ? t('Round {n}', { n: Math.ceil(n / 32) }) : t('Undrafted') };
  });
  const k = onClock(lg);
  const mine = lg.picks.filter((x) => x.own === lg.user && !x.pid && x.y === d.y).sort((a, b) => (a.n ?? a.r * 40) - (b.n ?? b.r * 40));
  return {
    y: d.y, done: d.done, at: d.at, total: d.order.length, pts: d.pts, budget: scoutBudget(lg), iv: d.interviews, rows, board: d.board, mock: d.mock.map((m) => ({ ...m, p: findP(lg, m.pid) ? ref(findP(lg, m.pid)!) : null })), needs: Object.entries(nd).filter(([, v]) => v > 1).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([x]) => x), phase: lg.phase, cost: COST, mode: lg.deleg.draft, scMode: lg.deleg.scouting, scout: staffOf(lg, lg.user, 'HS')?.name ?? null,
    clock: k ? { n: k.n!, r: k.r, tid: k.own, mine: k.own === lg.user, id: k.id } : null, myPicks: mine.map((x) => ({ ...pv(lg, x), n: x.n ?? null })), log: d.log.slice(-60).reverse().map((x) => ({ ...x, p: findP(lg, x.pid) ? ref(findP(lg, x.pid)!) : null })), mineLog: d.log.filter((x) => x.tid === lg.user).map((x) => ({ ...x, p: findP(lg, x.pid) ? ref(findP(lg, x.pid)!) : null })), grades: d.done ? d.grades : {},
    offers: d.offers.map((o) => ({ ...o, giveV: sideView(lg, o.give), getV: sideView(lg, o.get), value: offerValue(lg, o) })), sug: k && k.own === lg.user && pool.length ? ref(autoChoice(lg)) : null, next: d.order.slice(d.at, d.at + 16).map((id) => lg.picks.find((x) => x.id === id)!).map((x) => ({ id: x.id, n: x.n!, r: x.r, tid: x.own })), udfa: d.udfa,
    tops: k && k.own !== lg.user ? rankFor(lg, lg.teams[k.own], pool, undefined, 3).map((x) => x.p.pos) : [], cons: pool.length ? Math.round(consensus(pool[0])) : 0,
  };
}
export function fantasy(lg: League, pos: string) {
  const d = lg.draft;
  if (!lg.flags.fantasy || !d) return null;
  const tid = fantasyTurn(lg);
  const pool = lg.players.filter((p) => p.tid === -1 && (pos === 'ALL' || p.pos === pos)).sort((a, b) => assetValue(lg, b) - assetValue(lg, a)).slice(0, 80);
  const mine = allOf(lg, lg.user);
  const c: Record<string, number> = {};
  for (const p of mine) c[p.pos] = (c[p.pos] ?? 0) + 1;
  return { at: d.at, total: d.order.length, round: Math.floor(d.at / 32) + 1, tid, mineTurn: tid === lg.user, rows: pool.map((p) => prow(lg, p)), mine: mine.map(ref), counts: c, sug: tid === lg.user ? ref(fantasyAuto(lg)) : null, log: d.log.slice(-12).reverse().map((x) => ({ n: x.n, tid: x.tid, p: ref(findP(lg, x.pid)!) })) };
}
export function camp(lg: League) {
  const b = lg.battles.map((x, i) => ({ i, slot: t(SLOT_NAMES[x.pos]), a: findP(lg, x.a) ? prow(lg, findP(lg, x.a)!) : null, b: findP(lg, x.b) ? prow(lg, findP(lg, x.b)!) : null, sa: x.sa, sb: x.sb, log: x.log, winner: x.winner ?? null }));
  return { phase: lg.phase, day: lg.day, days: CAMP_DAYS, battles: b, focus: OTA_FOCUS.map((f, i) => ({ i, name: t(f.name), desc: t(f.desc) })), chosen: lg.flags.ota ?? 0, set: lg.flags.otaY === lg.season };
}
export function cuts(lg: League) {
  const l = allOf(lg, lg.user).filter(onRoster);
  const order = cutOrder(lg, lg.user);
  const lim = lg.phase === 'CAMP' || lg.phase === 'PRE' ? 53 : rosterLimit(lg);
  const over = l.length - lim;
  return { n: l.length, lim, over, rows: order.map((p, i) => ({ ...prow(lg, p), sug: i < over, psOk: psEligible(p), dead: deadOnCut(p.ct, lg.season, isPostJune1(lg)).now })), ps: allOf(lg, lg.user).filter((p) => p.st === 'P').length, psMax: PS_LIMIT };
}

// ------------------------------------------------------------------ staff, owner, coach
const ORDER: StaffRole[] = ['HC', 'OC', 'DC', 'ST', 'QB', 'OL', 'DL', 'DB', 'SC', 'HS', 'MD'];
const staffRow = (s: Staff) => ({ id: s.id, name: s.name, role: s.role, roleName: t(ROLE_NAMES[s.role]), age: s.age, score: staffScore(s), dev: s.dev, call: s.call, sch: s.sch, mot: s.mot, evl: s.evl, med: s.med, off: s.role === 'OC' || s.role === 'HC' ? s.off : undefined, def: s.role === 'DC' || s.role === 'HC' ? s.def : undefined, sal: s.sal, since: s.since, pers: s.pers, real: !!s.real });
export type StaffRow = ReturnType<typeof staffRow>;
export function staff(lg: League) {
  const tm = userTeam(lg);
  const pay = staffPayroll(lg, tm.tid);
  return { jobs: HIREABLE.map((r) => ({ role: r, name: t(ROLE_NAMES[r]), s: staffOf(lg, tm.tid, r) ? staffRow(staffOf(lg, tm.tid, r)!) : null })), pool: lg.staff.filter((s) => s.tid === -1 && s.role !== 'HC').map(staffRow).sort((a, b) => b.score - a.score), pay, budget: tm.owner.staffBudget, season: inSeason(lg), off: tm.off, def: tm.def };
}
export function owner(lg: League) {
  const tm = userTeam(lg);
  return { name: tm.owner.name, type: tm.owner.type, desc: t(OWNER_DESC[tm.owner.type]), trust: Math.round(tm.owner.trust), goals: tm.owner.goals.map((g) => ({ text: goalText(g), met: goalMet(lg, g) })), exp: round(expectedWins(lg, tm), 1), cash: tm.cash, staffBudget: tm.owner.staffBudget, ult: lg.flags.ultimatum === lg.season };
}
export function business(lg: League) {
  const tm = userTeam(lg);
  const home = lg.games.filter((g) => g.h === tm.tid && g.res && g.wk > 0);
  return { f: finances(lg, tm), ticket: tm.ticket, fair: fairTicket(tm), hype: Math.round(tm.hype), loyalty: tm.loyalty, cash: tm.cash, market: tm.market, fac: FAC.map((x) => ({ key: x.key, name: t(x.name), desc: t(x.desc), lvl: tm.fac[x.key], cost: facCost(tm, x.key) })), build: tm.build ? { name: t(FAC.find((x) => x.key === tm.build!.key)!.name), done: tm.build.done } : null, att: home.length ? Math.round(avg(home.map((g) => g.res!.att))) : 0, cap: tm.stadium.cap, stadium: tm.stadium.name };
}
export const coach = (lg: League) => ({ c: lg.coach, perks: PERKS.map((p) => ({ ...p, name: t(p.name), desc: t(p.desc), lvl: perk(lg, p.key), cost: perkCost(perk(lg, p.key)) })), jobs: lg.jobs.map((j) => ({ ...j, ovr: Math.round(teamStrength(lg, lg.teams[j.tid])), space: capSheet(lg, j.tid).space, owner: lg.teams[j.tid].owner.type })), fired: lg.fired, retired: lg.retired, season: lg.season, best: [...lg.coach.trades].sort((a, b) => b.net - a.net).slice(0, 5) });
export const achievements = (lg: League) => ACHIEVEMENTS.map((a) => ({ id: a.id, name: t(a.name), desc: t(a.desc), tier: a.tier, y: lg.ach[a.id] ?? null }));
export function review(lg: League) {
  const tm = userTeam(lg);
  const h = lg.coach.hist[0] ?? null;
  return { r: lg.review ? { ...lg.review, goals: lg.review.goals.map((g) => ({ text: goalText(g), done: !!g.done })) } : null, h, champ: lg.hist.champs[0] ?? null, awards: h ? lg.hist.awards.filter((a) => a.y === h.y && a.tid === h.tid) : [], top: h ? allOf(lg, tm.tid).map((p) => ({ p, st: statsIn(p, h.y) })).filter((x) => x.st.gp).sort((a, b) => num(b.st, 'py') * 0.3 + num(b.st, 'ry') + num(b.st, 'rcy') + num(b.st, 'sack') * 80 - (num(a.st, 'py') * 0.3 + num(a.st, 'ry') + num(a.st, 'rcy') + num(a.st, 'sack') * 80)).slice(0, 5).map((x) => ({ ...ref(x.p), line: statLine(x) })) : [], trend: tm.trend, fired: lg.fired };
}
export const stories = (lg: League) => lg.stories;

// ------------------------------------------------------------------ before a league exists
let preview: { seed: number; rows: { tid: number; ovr: number; rank: number; space: number; owner: string; market: number; hard: number; off: string; def: string; star: string; rec: number[] }[] } | null = null;
export function teamsPreview() {
  if (preview) return { ...preview, scenarios: Object.entries(SCENARIOS).map(([id, s]) => ({ id, ...s })) };
  const lg = createLeague({ user: 0, coach: '-', seed: 1 });
  const s = lg.teams.map((x) => teamStrength(lg, x));
  preview = {
    seed: 1, rows: lg.teams.map((x) => {
      const rank = s.filter((v) => v > s[x.tid]).length + 1;
      const space = capSheet(lg, x.tid).space;
      const pat = { patient: 0, frugal: 6, flashy: 8, meddling: 12, 'win-now': 15 }[x.owner.type];
      return { tid: x.tid, ovr: Math.round(s[x.tid]), rank, space, owner: x.owner.type, market: x.market, hard: clamp(Math.round(((rank / 32) * 60 + pat + (space < 8000 ? 12 : 0) + (3 - x.market) * 4) / 20) + 1, 1, 5), off: x.off, def: x.def, star: nameOf(activeRoster(lg, x.tid).sort((a, b) => b.ovr - a.ovr)[0]), rec: [x.w, x.l] };
    }),
  };
  return { ...preview, scenarios: Object.entries(SCENARIOS).map(([id, s]) => ({ id, ...s })) };
}
export const moneyText = money;
export { teamName };

export const VIEWS = {
  head, home, news, transactions, inbox, events, roster, player, compare, depth, inactives, injuries, practiceSquad, captains, chemistry, trends, scouting, practice, plan, play, live, result, press, standings, schedule, leaders, teamStats, power, teamPage, teamsList, history, records, awards, hof, legacy, cap, contracts, nego, dealPreview, freeAgents: freeAgentsView, tradeAssets, tradeEval, tradeOffers, sideLabel, draftHub, fantasy, camp, cuts, staff, owner, business, coach, achievements, review, stories,
};
export type Views = typeof VIEWS;
