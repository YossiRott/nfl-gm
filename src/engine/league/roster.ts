/** Roster transactions and rules: cuts, waivers, practice squad, IR, validation. */
import type { DepthSlot, League, Player, Team } from '../types';
import { activeRoster, allOf, findP, joinTeam, mail, morale, nameOf, news, onRoster, removeFromTeam, rosterLimit, teamName, tx, userTeam, getP } from './core';
import { addDead, capSheet, deadOnCut, isPostJune1, marketApy, minContract, psContract, vetMin } from '../contracts/cap';
import { depthProblems, SLOT_NAMES, syncDepth } from './depth';
import { keepValue } from '../players/value';
import { t } from '../../i18n/en';
import { POS } from '../players/positions';

export const PS_LIMIT = 16;
export const IR_RETURNS = 8;
export const IR_MIN = 4;

export class RuleError extends Error {}
const fail = (key: string, vars?: Record<string, string | number>): never => {
  throw new RuleError(t(key, vars));
};

export interface CutOpts { june1?: boolean; silent?: boolean; free?: boolean; noWaiver?: boolean }
export function cutPlayer(lg: League, p: Player, o: CutOpts = {}): void {
  const tid = p.tid;
  if (tid < 0) return;
  const tm = lg.teams[tid];
  if (!o.free) addDead(tm, lg.season, deadOnCut(p.ct, lg.season, o.june1 || isPostJune1(lg)));
  if (!o.silent) {
    for (const f of p.friends ?? []) {
      const x = findP(lg, f);
      if (x && x.tid === tid) morale(x, -5);
    }
    tx(lg, tid, 'cut', '{team} released {pos} {name}', { team: tm.abbr, pos: p.pos, name: nameOf(p) }, p.id);
    if (p.ovr >= 76 || tid === lg.user) news(lg, 'cut', '{team} release {pos} {name}', { team: teamName(tm), pos: p.pos, name: nameOf(p) }, { pid: p.id, tid, big: p.ovr >= 82 });
  }
  const wasPs = p.st === 'P';
  const ct = p.ct;
  removeFromTeam(lg, p);
  p.ct = null;
  p.ask = undefined;
  // players with fewer than four years of service go through waivers
  if (!o.silent && !o.noWaiver && !wasPs && p.exp < 4 && ['CAMP', 'PRE', 'REG'].includes(lg.phase)) waivers(lg, p, tid, ct);
}

function waivers(lg: League, p: Player, from: number, ct: Player['ct']): void {
  const order = lg.teams.filter((x) => x.tid !== from && x.tid !== lg.user).sort((a, b) => a.w - a.l - (b.w - b.l) || a.elo - b.elo);
  for (const tm of order) {
    const mine = activeRoster(lg, tm.tid);
    const same = mine.filter((x) => x.pos === p.pos).sort((a, b) => a.ovr - b.ovr);
    const worst = mine.slice().sort((a, b) => keepValue(lg, a) - keepValue(lg, b))[0];
    const gain = same.length < Math.ceil(POS[p.pos].need) ? 4 : keepValue(lg, p) - keepValue(lg, same[0]);
    if (gain < 5 || p.ovr < 62) continue;
    if (capSheet(lg, tm.tid).space < 2500) continue;
    if (mine.length >= rosterLimit(lg) && worst) cutPlayer(lg, same.length >= 2 ? same[0] : worst, { noWaiver: true });
    joinTeam(lg, p, tm.tid);
    p.ct = ct && ct.kind === 'rookie' ? { ...ct, yrs: ct.yrs.filter((x) => x.y >= lg.season).map((x) => ({ ...x, sb: 0 })) } : minContract(p, lg.season, lg.cap);
    syncDepth(lg, tm);
    tx(lg, tm.tid, 'waiver', '{team} claimed {pos} {name} off waivers', { team: tm.abbr, pos: p.pos, name: nameOf(p) }, p.id);
    if (from === lg.user) mail(lg, t('League office'), 'league', t('{name} claimed on waivers', { name: nameOf(p) }), t('The {team} claimed {name} off waivers.', { team: teamName(tm), name: nameOf(p) }), { link: `player/${p.id}` });
    return;
  }
}

export function signMinimum(lg: League, p: Player, tid: number, yrs = 1): void {
  joinTeam(lg, p, tid);
  p.ct = minContract(p, lg.season, lg.cap, yrs);
  p.mor = Math.max(p.mor, 62);
  syncDepth(lg, lg.teams[tid]);
  tx(lg, tid, 'sign', '{team} signed {pos} {name}', { team: lg.teams[tid].abbr, pos: p.pos, name: nameOf(p) }, p.id);
}

export const psEligible = (p: Player): boolean => p.exp <= 3 || p.ovr < 72;
export function toPracticeSquad(lg: League, p: Player, tid: number): void {
  const tm = lg.teams[tid];
  if (allOf(lg, tid).filter((x) => x.st === 'P').length >= PS_LIMIT) fail('Practice squad is full ({n} players).', { n: PS_LIMIT });
  if (!psEligible(p)) fail('{name} is too established for the practice squad.', { name: nameOf(p) });
  if (p.tid === tid) {
    addDead(tm, lg.season, deadOnCut(p.ct, lg.season, isPostJune1(lg)));
    morale(p, -8);
  } else joinTeam(lg, p, tid);
  for (const k in tm.depth) tm.depth[k as DepthSlot] = tm.depth[k as DepthSlot].filter((x) => x !== p.id);
  p.st = 'P';
  p.ct = psContract(lg.season, lg.cap);
  syncDepth(lg, tm);
  tx(lg, tid, 'ps', '{team} signed {pos} {name} to the practice squad', { team: tm.abbr, pos: p.pos, name: nameOf(p) }, p.id);
}
export function elevate(lg: League, p: Player): void {
  const tm = lg.teams[p.tid];
  if (p.st !== 'P') fail('{name} is not on the practice squad.', { name: nameOf(p) });
  if (activeRoster(lg, p.tid).length >= rosterLimit(lg)) fail('The active roster is full. Release someone first.');
  const need = vetMin(p.exp, lg.cap);
  if (lg.set.capOn && capSheet(lg, p.tid).space < need) fail('Not enough cap space.');
  p.st = 'A';
  p.ct = minContract(p, lg.season, lg.cap);
  morale(p, 10);
  syncDepth(lg, tm);
  tx(lg, tm.tid, 'sign', '{team} promoted {pos} {name} from the practice squad', { team: tm.abbr, pos: p.pos, name: nameOf(p) }, p.id);
}
export function placeIR(lg: League, p: Player): void {
  if (!p.inj) fail('{name} is not injured.', { name: nameOf(p) });
  const tm = lg.teams[p.tid];
  p.st = 'I';
  p.irWk = lg.week;
  if (p.inj) p.inj.needs = false;
  for (const k in tm.depth) tm.depth[k as DepthSlot] = tm.depth[k as DepthSlot].filter((x) => x !== p.id);
  syncDepth(lg, tm);
  tx(lg, tm.tid, 'ir', '{team} placed {pos} {name} on injured reserve', { team: tm.abbr, pos: p.pos, name: nameOf(p) }, p.id);
}
export const irWeeksLeft = (lg: League, p: Player): number => Math.max(0, IR_MIN - (lg.week - (p.irWk ?? lg.week)));
export function activateIR(lg: League, p: Player): void {
  const tm = lg.teams[p.tid];
  if (p.st !== 'I') fail('{name} is not on injured reserve.', { name: nameOf(p) });
  if (inSeasonPhase(lg) && irWeeksLeft(lg, p) > 0) fail('{name} must stay on IR for {n} more weeks.', { name: nameOf(p), n: irWeeksLeft(lg, p) });
  if (p.inj && p.inj.wks > 1) fail('{name} is still {n} weeks away.', { name: nameOf(p), n: p.inj.wks });
  if (inSeasonPhase(lg) && tm.irUsed >= IR_RETURNS) fail('All {n} IR returns are used for this season.', { n: IR_RETURNS });
  if (activeRoster(lg, p.tid).length >= rosterLimit(lg)) fail('The active roster is full. Release someone first.');
  p.st = 'A';
  p.irWk = undefined;
  if (inSeasonPhase(lg)) tm.irUsed++;
  syncDepth(lg, tm);
  tx(lg, tm.tid, 'ir', '{team} activated {pos} {name} from injured reserve', { team: tm.abbr, pos: p.pos, name: nameOf(p) }, p.id);
}
const inSeasonPhase = (lg: League): boolean => lg.phase === 'REG' || lg.phase === 'PO';

/** Estimated yearly price to sign a free agent right now (market cools during the year). */
export const faPrice = (lg: League, p: Player): number => Math.max(vetMin(p.exp, lg.cap), p.ask ?? marketApy(lg, p));

export interface Blocker { text: string; link: string }
/** Everything that stops the user from advancing. */
export function blockers(lg: League): Blocker[] {
  const out: Blocker[] = [];
  if (lg.fired || lg.retired) return [{ text: t('Choose your next step: your job here has ended.'), link: 'career-end' }];
  const tm: Team = userTeam(lg);
  const n = allOf(lg, tm.tid).filter(onRoster).length;
  const lim = lg.phase === 'PRE' && lg.week === -1 ? 90 : rosterLimit(lg);
  if (lg.live) out.push({ text: t('A game is in progress. Finish it first.'), link: 'live' });
  if (lg.cards.length) out.push({ text: t('{n} event needs your decision.', { n: lg.cards.length }), link: 'events' });
  if (n > lim) out.push({ text: t('Roster has {n} players. The limit is {l}.', { n, l: lim }), link: 'roster' });
  if (lg.phase === 'PRE' || lg.phase === 'REG' || lg.phase === 'PO') {
    if (n < 46) out.push({ text: t('Only {n} players on the active roster. You need at least 46.', { n }), link: 'free-agents' });
    const bad = depthProblems(lg, tm);
    if (bad.length) out.push({ text: t('No healthy starter at: {s}', { s: bad.map((s) => SLOT_NAMES[s]).join(', ') }), link: 'depth' });
  }
  if (lg.set.capOn && lg.phase !== 'RESIGN' && lg.phase !== 'COMBINE') {
    const sp = capSheet(lg, tm.tid).space;
    if (sp < 0) out.push({ text: t('You are {m} over the salary cap.', { m: `$${(-sp / 1000).toFixed(1)}M` }), link: 'cap' });
  }
  const ps = allOf(lg, tm.tid).filter((p) => p.st === 'P').length;
  if (ps > PS_LIMIT) out.push({ text: t('Practice squad has {n} players. The limit is {l}.', { n: ps, l: PS_LIMIT }), link: 'practice-squad' });
  return out;
}
export const mustP = getP;
