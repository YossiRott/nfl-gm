/** The core loop: what "Advance" does in every phase, the weekly cycle, and "simulate until". */
import type { Game, League, Phase, Team } from '../types';
import { chance } from '../rng';
import { avg, clamp } from '../util';
import { absWeek, activeRoster, allOf, inSeason, mail, nameOf, news, onRoster, rosterLimit, teamMorale, teamName, userTeam } from './core';
import { aiWeekly, nextOpponent, runDelegated, runPractice, updateChem, weeklyMorale } from './week';
import { addPicks } from './create';
import { playoffRound, table } from './standings';
import { generateSchedule, preseason } from './schedule';
import { blockers as rosterBlockers, type Blocker } from './roster';
import { depthProblems, syncDepth } from './depth';
import { campDay, campInjuries, closePup, openBattles, runOta, staffBattles } from './camp';
import { newYear, openSeason, seasonEnd } from './season';
import { powerRankings, updateStories } from './stories';
import { checkAchievements } from './achievements';
import { cutDown, emergency, ensureCap, fillPracticeSquad, fillRoster, legalize, upkeep } from '../ai/roster';
import { FA_DAYS, aiDepthSignings, aiResign, faDay, openMarket, prepareCap } from '../ai/freeagency';
import { aiTrades, maybeOffer, tradesOpen } from '../ai/trades';
import { fantasyTurn, mockDraft, myTurn, newDraft, prospects, simDraft, simToUser, startFantasy, udfaScramble } from '../draft/draft';
import { generateClass, runCombine } from '../draft/prospects';
import { autoScout } from '../draft/scouting';
import { autoCards, rollEvents } from '../events/engine';
import { finishGame } from '../sim/postgame';
import { quickSim } from '../sim/run';
import { healWeek } from '../sim/injuries';
import { makeWeather } from '../sim/weather';
import { capSheet } from '../contracts/cap';
import { t } from '../../i18n/en';

export const PHASE_NAMES: Record<Phase, string> = { RESIGN: 'Re-sign window', COMBINE: 'Scouting combine', FA: 'Free agency', DRAFT: 'Draft', OTA: 'OTAs', CAMP: 'Training camp', PRE: 'Preseason', REG: 'Regular season', PO: 'Playoffs', END: 'Season end' };
export const PO_WEEK: Record<number, string> = { 19: 'Wild Card', 20: 'Divisional round', 21: 'Conference finals', 22: 'Super Bowl' };
export const CAMP_DAYS = 4;

export const userGame = (lg: League): Game | undefined => lg.games.find((g) => g.wk === lg.week && (g.h === lg.user || g.a === lg.user));
const auto = (lg: League): boolean => lg.set.autoPlay;
const aiTeams = (lg: League): Team[] => lg.teams.filter((x) => x.tid !== lg.user || auto(lg));

/** Everything that stops "Advance", including drafts in progress. */
export function blockers(lg: League): Blocker[] {
  if (fantasyTurn(lg) !== null && !auto(lg)) return [{ text: t('Finish the fantasy draft first.'), link: 'fantasy' }];
  if (auto(lg)) return [];
  const b = rosterBlockers(lg);
  if (myTurn(lg) && lg.deleg.draft !== 'staff') b.push({ text: t('You are on the clock.'), link: 'draft' });
  return b;
}

/** Called once for a new career. */
export function kickoff(lg: League): void {
  if (lg.scenario === 'fantasy' && !lg.flags.fantasyDone) {
    lg.flags.fantasyDone = 1;
    startFantasy(lg);
    return;
  }
  if (!lg.draft || lg.draft.y !== lg.season + 1) newDraft(lg, lg.season + 1);
  lg.flags.hired = lg.season;
  mail(lg, userTeam(lg).owner.name, 'owner', t('Welcome to the {t}', { t: userTeam(lg).name }), t('You have the keys to the building, {n}. Check your goals on the Owner screen and show me what you can do.', { n: lg.coach.name }), { link: 'owner' });
  if (lg.phase === 'CAMP') {
    enterCamp(lg);
    openSeason(lg);
    return;
  }
  openSeason(lg);
  powerRankings(lg);
  beginWeek(lg);
}

// ------------------------------------------------------------------ weekly cycle
/** Monday: rosters settle, staff plan, news and events arrive. */
export function beginWeek(lg: League): void {
  lg.tick++;
  const now = absWeek(lg);
  lg.mods = lg.mods.filter((m) => m.until >= now);
  lg.offers = lg.offers.filter((o) => o.until >= lg.tick && tradesOpen(lg));
  const season = inSeason(lg);
  for (const p of lg.players) {
    if (p.tid < 0) continue;
    if (season && p.susp > 0 && p.st === 'A') p.st = 'S';
    else if (p.st === 'S' && p.susp <= 0) p.st = 'A';
  }
  for (const tm of lg.teams) {
    if (tm.tid === lg.user && !auto(lg)) continue;
    if (season) upkeep(lg, tm);
    emergency(lg, tm);
    aiWeekly(lg, tm);
  }
  if (season) for (const tm of aiTeams(lg)) legalize(lg, tm);
  if (!auto(lg)) userUpkeep(lg);
  runDelegated(lg);
  for (const g of lg.games) if (g.wk === lg.week && !g.wx) g.wx = makeWeather(lg, lg.teams[g.h].stadium, g.wk);
  if (season) {
    const w = lg.week;
    const deadline = lg.phase === 'REG' && w >= 7 && w <= 9;
    for (let i = 0; i < (deadline ? 7 : 1); i++) aiTrades(lg, deadline ? 0.8 : 0.35);
    if (!auto(lg)) maybeOffer(lg, (deadline ? 0.5 : 0.2) + (allOf(lg, lg.user).some((p) => p.block) ? 0.3 : 0));
    if (lg.phase === 'REG' && w === 9) news(lg, 'league', 'The trade deadline is after this week\'s games', {}, { big: true });
    if (lg.phase === 'REG' && w === 9) for (const tm of lg.teams) tm.strat = tm.l - tm.w >= 4 ? 'rebuild' : tm.w - tm.l >= 4 ? 'win' : tm.strat;
    if ((w === 6 || w === 12) && (lg.deleg.scouting === 'staff' || auto(lg))) autoScout(lg, 0.35);
  }
  if (!lg.fired) rollEvents(lg, season ? 0.42 : 0.25);
  if (auto(lg)) autoCards(lg);
  if (season) for (const tm of aiTeams(lg)) legalize(lg, tm);
  powerRankings(lg);
  updateStories(lg);
}
/** Housekeeping on the user's roster, only for areas handed to the staff. */
function userUpkeep(lg: League): void {
  const tm = userTeam(lg);
  if (!inSeason(lg)) return;
  if (lg.deleg.medical === 'staff') upkeep(lg, tm, { ir: true });
  if (lg.deleg.cuts === 'staff') {
    if (allOf(lg, tm.tid).filter(onRoster).length > rosterLimit(lg)) cutDown(lg, tm, rosterLimit(lg));
    if (lg.set.capOn && capSheet(lg, tm.tid).space < 0) ensureCap(lg, tm, 0);
    syncDepth(lg, tm);
    if (activeRoster(lg, tm.tid).length < 48 || depthProblems(lg, tm).length) fillRoster(lg, tm, 48);
  }
  if (lg.deleg.ps === 'staff') fillPracticeSquad(lg, tm);
  syncDepth(lg, tm);
}

/** Wednesday to Friday: practices, once per week. Must run before the first snap of the week. */
export function prepareWeek(lg: League): void {
  const now = absWeek(lg);
  if (lg.flags.prepped === now) return;
  lg.flags.prepped = now;
  if (inSeason(lg)) for (const p of lg.players) if (p.tid >= 0 && p.susp > 0 && p.st === 'A') p.st = 'S';
  for (const tm of lg.teams) {
    runPractice(lg, tm);
    if (tm.tid !== lg.user || auto(lg)) emergency(lg, tm);
    syncDepth(lg, tm);
  }
  runDelegated(lg);
}
function play(lg: League, g: Game): void {
  const side = g.h === lg.user ? 1 : g.a === lg.user ? 0 : -1;
  finishGame(lg, quickSim(lg, g, auto(lg) ? -1 : side));
}
/** Quick-sims only the user's game of the week. */
export function playUserGame(lg: League): Game | null {
  const g = userGame(lg);
  if (!g || g.res) return g ?? null;
  prepareWeek(lg);
  play(lg, g);
  return g;
}
/** Plays everything left this week and closes it. */
export function finishWeek(lg: League): void {
  prepareWeek(lg);
  for (const g of lg.games) if (g.wk === lg.week && !g.res) play(lg, g);
  endWeek(lg);
}
function endWeek(lg: League): void {
  const wk = lg.week;
  const played = new Map<number, [number, number]>();
  for (const g of lg.games) if (g.wk === wk && g.res) {
    played.set(g.h, [g.res.s[1], g.res.s[0]]);
    played.set(g.a, [g.res.s[0], g.res.s[1]]);
  }
  for (const p of lg.players) {
    if (p.tid < 0) continue;
    if (p.st === 'S' && played.has(p.tid) && wk >= 1) p.susp = Math.max(0, p.susp - 1);
    if (p.elev) {
      p.elev = undefined;
      if (p.st === 'A') p.st = 'P';
    }
  }
  healWeek(lg);
  for (const tm of lg.teams) {
    weeklyMorale(lg, tm);
    updateChem(lg, tm);
    const r = played.get(tm.tid);
    if (r && wk >= 1) {
      const l = allOf(lg, tm.tid).filter((p) => p.st !== 'P');
      tm.trend.push({ w: wk, pf: r[0], pa: r[1], mor: Math.round(avg(l.map((p) => p.mor))), inj: l.filter((p) => p.inj).length, chem: Math.round(tm.chem) });
    }
    syncDepth(lg, tm);
  }
  lg.press = null;
  checkAchievements(lg);
  nextWeek(lg);
}
const seedsOf = (lg: League): [number[], number[]] => [table(lg).seeds(0).slice(0, 7), table(lg).seeds(1).slice(0, 7)];
function nextWeek(lg: League): void {
  if (lg.phase === 'PRE') {
    if (lg.week < -1) lg.week++;
    else {
      lg.phase = 'REG';
      lg.week = 1;
      closePup(lg);
      for (const tm of lg.teams) {
        if (tm.tid === lg.user && !auto(lg) && lg.deleg.cuts !== 'staff') continue;
        cutDown(lg, tm, 53);
        ensureCap(lg, tm, tm.tid === lg.user ? 0 : 2500);
        fillRoster(lg, tm, 53);
      }
      for (const tm of aiTeams(lg)) fillPracticeSquad(lg, tm);
      openSeason(lg);
      news(lg, 'league', 'Rosters are set. The {y} season kicks off!', { y: lg.season }, { big: true });
    }
  } else if (lg.phase === 'REG') {
    if (lg.week < 18) lg.week++;
    else {
      lg.phase = 'PO';
      lg.week = 19;
      const s = seedsOf(lg);
      lg.games.push(...playoffRound(s, 19, [], lg.season, 300));
      const me = s.findIndex((x) => x.includes(lg.user));
      news(lg, 'league', 'The playoff field is set. Top seeds: {a} and {b}', { a: teamName(lg.teams[s[0][0]]), b: teamName(lg.teams[s[1][0]]) }, { big: true });
      mail(lg, t('League office'), 'league', t('Playoff bracket'), me < 0 ? t('Your season is over. You can scout the draft class while the playoffs go on.') : s[me][0] === lg.user ? t('You earned the first seed: a week off and home field until the Super Bowl.') : t('You are in. Win or go home.'), { link: 'standings/playoffs' });
    }
  } else if (lg.phase === 'PO') {
    if (lg.week < 22) {
      const wk = ++lg.week;
      lg.games.push(...playoffRound(seedsOf(lg), wk, lg.games, lg.season, 300 + (wk - 18) * 10));
    } else {
      lg.phase = 'END';
      lg.day = 0;
      seasonEnd(lg);
      if (auto(lg)) lg.fired = false;
      checkAchievements(lg);
      powerRankings(lg);
      updateStories(lg);
      return;
    }
  }
  beginWeek(lg);
}

// ------------------------------------------------------------------ offseason
function springNoise(lg: League, p = 0.55): void {
  lg.tick++;
  lg.offers = lg.offers.filter((o) => o.until >= lg.tick);
  aiTrades(lg, p);
  if (!auto(lg)) maybeOffer(lg, 0.22);
  if (!lg.fired) rollEvents(lg, 0.3);
  if (auto(lg)) autoCards(lg);
  updateStories(lg);
}
function enterCamp(lg: League): void {
  lg.phase = 'CAMP';
  lg.day = 0;
  lg.week = 0;
  for (const tm of aiTeams(lg)) fillRoster(lg, tm, 78);
  if (!auto(lg)) syncDepth(lg, userTeam(lg));
  openBattles(lg);
  powerRankings(lg);
}
/** One press of the big button. */
export function advance(lg: League): void {
  if (blockers(lg).length) return;
  lg.stop = null;
  switch (lg.phase) {
    case 'RESIGN':
      for (const tm of lg.teams) if (tm.tid !== lg.user || auto(lg) || lg.deleg.resign === 'staff') aiResign(lg, tm);
      lg.phase = 'COMBINE';
      for (const p of prospects(lg)) runCombine(lg, p);
      if (lg.deleg.scouting === 'staff' || auto(lg)) autoScout(lg, 0.6);
      mockDraft(lg);
      mail(lg, t('Head scout'), 'staff', t('Combine results are in'), t('Forty times, jumps and drills are on every prospect page. We can also interview 12 players.'), { link: 'draft' });
      springNoise(lg);
      break;
    case 'COMBINE':
      openMarket(lg);
      prepareCap(lg);
      lg.phase = 'FA';
      lg.day = 1;
      news(lg, 'league', 'Free agency is open', {}, { big: true });
      mail(lg, t('Front office'), 'staff', t('Free agency: day 1'), t('The best players go fast. Offers are answered overnight, and prices drop every day.'), { link: 'free-agents' });
      springNoise(lg);
      break;
    case 'FA':
      faDay(lg);
      springNoise(lg, 0.2);
      if (lg.day < FA_DAYS) lg.day++;
      else {
        for (const tm of aiTeams(lg)) aiDepthSignings(lg, tm, 58);
        lg.bids = [];
        lg.phase = 'DRAFT';
        lg.day = 0;
        if (lg.deleg.scouting === 'staff' || auto(lg)) autoScout(lg, 1);
        mockDraft(lg);
        news(lg, 'league', 'Draft day is here', {}, { big: true });
      }
      break;
    case 'DRAFT':
      if (!lg.draft!.done) {
        if (auto(lg) || lg.deleg.draft === 'staff') simDraft(lg);
        else simToUser(lg);
        break;
      }
      checkAchievements(lg);
      udfaScramble(lg);
      for (const tm of aiTeams(lg)) {
        ensureCap(lg, tm, 3000);
        aiDepthSignings(lg, tm, 70);
      }
      generateClass(lg, lg.season + 1);
      newDraft(lg, lg.season + 1);
      addPicks(lg, lg.season + 3);
      lg.games = [...preseason(lg, lg.teams, lg.season, 500), ...generateSchedule(lg, lg.teams, lg.season, 1)];
      lg.phase = 'OTA';
      lg.day = 0;
      news(lg, 'league', 'The {y} schedule is out', { y: lg.season });
      springNoise(lg);
      break;
    case 'OTA': {
      const f = ['balanced', 'scheme', 'youth', 'strength', 'mental', 'bond'];
      for (const tm of lg.teams) runOta(lg, tm, tm.tid === lg.user && !auto(lg) ? f[lg.flags.ota ?? 0] : tm.strat === 'rebuild' ? 'youth' : 'scheme');
      teamMorale(lg, lg.user, 1);
      enterCamp(lg);
      springNoise(lg, 0.2);
      break;
    }
    case 'CAMP':
      campInjuries(lg);
      campDay(lg);
      lg.day++;
      if (lg.day >= CAMP_DAYS) {
        staffBattles(lg);
        for (const tm of aiTeams(lg)) ensureCap(lg, tm, 0);
        lg.phase = 'PRE';
        lg.week = -3;
        beginWeek(lg);
      } else springNoise(lg, 0.1);
      break;
    case 'PRE':
    case 'REG':
    case 'PO':
      finishWeek(lg);
      break;
    case 'END':
      newYear(lg);
      springNoise(lg);
      break;
  }
  checkTalks(lg);
}
/** Agents get impatient when talks stay open for too long. */
function checkTalks(lg: League): void {
  for (const id in lg.nego) {
    const n = lg.nego[id];
    if (!n.dead && n.rounds && chance(lg, 0.1)) n.mood = clamp(n.mood - 3, 0, 100);
  }
}

// ------------------------------------------------------------------ simulate until
export type SimTarget = 'step' | 'decision' | 'deadline' | 'regEnd' | 'seasonEnd' | 'resign' | 'fa' | 'draft' | 'camp' | 'opener';
export const SIM_TARGETS: { key: SimTarget; name: string; ph: Phase[] }[] = [
  { key: 'decision', name: 'Next decision', ph: ['RESIGN', 'COMBINE', 'FA', 'DRAFT', 'OTA', 'CAMP', 'PRE', 'REG', 'PO', 'END'] },
  { key: 'deadline', name: 'Trade deadline', ph: ['PRE', 'REG'] },
  { key: 'regEnd', name: 'End of regular season', ph: ['PRE', 'REG'] },
  { key: 'seasonEnd', name: 'End of season', ph: ['REG', 'PO'] },
  { key: 'fa', name: 'Free agency', ph: ['RESIGN', 'COMBINE'] },
  { key: 'draft', name: 'Draft', ph: ['RESIGN', 'COMBINE', 'FA', 'PO', 'END'] },
  { key: 'camp', name: 'Training camp', ph: ['DRAFT', 'OTA', 'FA'] },
  { key: 'opener', name: 'Week 1', ph: ['DRAFT', 'OTA', 'CAMP', 'PRE'] },
];
export function arrived(lg: League, k: SimTarget): boolean {
  switch (k) {
    case 'deadline': return lg.phase === 'REG' && lg.week >= 9;
    case 'regEnd': return lg.phase === 'PO';
    case 'seasonEnd': return lg.phase === 'END';
    case 'resign': return lg.phase === 'RESIGN';
    case 'fa': return lg.phase === 'FA';
    case 'draft': return lg.phase === 'DRAFT';
    case 'camp': return lg.phase === 'CAMP';
    case 'opener': return lg.phase === 'REG' && lg.week === 1;
    default: return false;
  }
}
interface Mark { offers: number; needs: number; phase: Phase; hurt: number }
const mark = (lg: League): Mark => {
  const tm = userTeam(lg);
  const starters = new Set(Object.values(tm.depth).flatMap((l) => l.slice(0, 1)));
  const mine = allOf(lg, lg.user);
  return { offers: Math.max(0, ...lg.offers.map((o) => o.id)), needs: mine.filter((p) => p.inj?.needs).length, phase: lg.phase, hurt: mine.filter((p) => p.inj && p.inj.wks >= 3 && (starters.has(p.id) || p.st === 'I')).length };
};
/** Advances repeatedly and pauses as soon as something needs the user. `lg.stop` explains why. */
export function simUntil(lg: League, k: SimTarget, max = 60, onStep?: (lg: League) => void): void {
  lg.stop = null;
  for (let i = 0; i < max; i++) {
    const b = blockers(lg);
    if (b.length) {
      lg.stop = b[0].text;
      return;
    }
    const a = mark(lg);
    advance(lg);
    onStep?.(lg);
    if (k === 'step' || arrived(lg, k)) return;
    const z = mark(lg);
    if (auto(lg)) continue;
    if (lg.fired) lg.stop = t('You have been fired.');
    else if (lg.cards.length) lg.stop = lg.cards[0].title;
    else if (z.needs > a.needs) lg.stop = t('An injury needs your decision.');
    else if (z.offers > a.offers) lg.stop = t('A new trade offer arrived.');
    else if (z.hurt > a.hurt && lg.deleg.medical === 'me') lg.stop = t('A starter is injured.');
    else if (myTurn(lg) && lg.deleg.draft !== 'staff') lg.stop = t('You are on the clock.');
    else if (k === 'decision' && z.phase !== a.phase) lg.stop = t('New phase: {p}', { p: t(PHASE_NAMES[lg.phase]) });
    if (lg.stop) return;
  }
}
export const opponentName = (lg: League): string => {
  const o = nextOpponent(lg, lg.user);
  return o ? teamName(o) : '';
};
export const starNames = (lg: League, tid: number): string[] => activeRoster(lg, tid).sort((a, b) => b.ovr - a.ovr).slice(0, 5).map(nameOf);
