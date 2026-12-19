/** Negotiations: asking price, priorities, offer evaluation, counters, walk-aways and signing. */
import type { Contract, League, Nego, Offer, Player, Team } from '../types';
import { chance, gauss, hashSeed, rand } from '../rng';
import { clamp, round } from '../util';
import { addDead, buildContract, capSheet, contractEnd, isPostJune1, marketApy, vetMin, yearOf } from './cap';
import { ageOf, joinTeam, morale, nameOf, news, perk, rosterLimit, teamName, tx, activeRoster, userTeam } from '../league/core';
import { POS } from '../players/positions';
import { syncDepth } from '../league/depth';
import { RuleError } from '../league/roster';
import { t } from '../../i18n/en';
import { money } from '../util';

export interface Priorities { money: number; contender: number; role: number; coach: number; market: number; loyalty: number }
export const PRIO_NAMES: Record<keyof Priorities, string> = { money: 'Top dollar', contender: 'A contender', role: 'A starting role', coach: 'Coach reputation', market: 'Big market & weather', loyalty: 'Loyalty' };
export function priorities(p: Player): Priorities {
  const h = { rng: hashSeed('prio', p.id) };
  const old = Math.max(0, p.exp - 7);
  const o = {
    money: 1 + (p.per.ego - 50) * 0.012 + rand(h) * 0.5 - old * 0.04, contender: 0.45 + (p.per.comp - 60) * 0.01 + old * 0.09 + rand(h) * 0.3, role: 0.4 + (p.per.ego - 45) * 0.01 + rand(h) * 0.3,
    coach: 0.2 + p.per.coach * 0.004 + rand(h) * 0.2, market: 0.1 + p.per.media * 0.003 + rand(h) * 0.3, loyalty: p.per.loy * 0.008,
  };
  const s = Object.values(o).reduce((a, b) => a + Math.max(0.05, b), 0);
  for (const k in o) o[k as keyof Priorities] = Math.max(0.05, o[k as keyof Priorities]) / s;
  return o;
}

/** How attractive a team is to a player beyond money, roughly -0.2 .. +0.2 (share of price). */
export function appeal(lg: League, p: Player, tid: number): number {
  const tm = lg.teams[tid];
  const w = priorities(p);
  const win = clamp((tm.elo - 1500) / 220, -1, 1);
  const same = lg.players.filter((x) => x.tid === tid && x.st === 'A' && x.pos === p.pos && x.id !== p.id).sort((a, b) => b.ovr - a.ovr);
  const slots = Math.max(1, Math.round(POS[p.pos].starters));
  const role = !same[slots - 1] ? 1 : clamp((p.ovr - same[slots - 1].ovr) / 6, -1, 1);
  const coach = tid === lg.user ? (lg.coach.rep - 50) / 50 : clamp(((lg.staff.find((s) => s.tid === tid && s.role === 'HC')?.rep ?? 55) - 60) / 40, -1, 1);
  const mk = (tm.market - 2) * 0.5 + (tm.stadium.zone === 'warm' || tm.stadium.dome ? 0.3 : tm.stadium.zone === 'cold' ? -0.2 : 0);
  const home = p.prevTid === tid || p.tid === tid ? 1 : 0;
  return (win * w.contender + role * w.role + coach * w.coach + mk * w.market) * 0.34 + home * w.loyalty * 0.5;
}

export const idealYears = (lg: League, p: Player): number => {
  const age = ageOf(lg, p);
  const left = POS[p.pos].age[1] + 2 - age;
  return clamp(Math.round(left * 0.7), 1, p.ovr >= 84 ? 5 : p.ovr >= 76 ? 4 : 2);
};
/** Full demand for a negotiation with a given team. */
export function demand(lg: League, p: Player, tid: number, kind: Nego['kind']): Offer {
  const h = { rng: hashSeed('ask', p.id, lg.season, kind) };
  const base = p.tid === -1 && p.ask ? p.ask : marketApy(lg, p);
  const diff = tid === lg.user ? [0.94, 1, 1.05, 1.1][lg.set.diff] : 1;
  const skill = tid === lg.user ? 1 - perk(lg, 'negotiator') * 0.025 : 1;
  let m = diff * skill * (1 + (p.per.ego - 50) * 0.0016 + gauss(h, 0, 0.035)) * (1 - appeal(lg, p, tid) * 0.45);
  if (kind === 'extend') m *= contractEnd(p.ct) > lg.season ? 0.95 : 1;
  if (kind === 'resign' || kind === 'extend') m *= 1 - (p.mor - 65) * 0.0022;
  const apy = Math.max(vetMin(p.exp, lg.cap), round((base * m) / 50) * 50);
  const star = clamp((p.ovr - 66) / 26, 0, 1);
  return { yrs: kind === 'udfa' ? 3 : idealYears(lg, p), apy, gtd: kind === 'udfa' ? 0 : round(0.08 + star * 0.5, 2), bonus: kind === 'udfa' ? 0 : round(0.05 + star * 0.22, 2) };
}

/** Utility of an offer relative to the demand: 1.0 = exactly what he wants. */
export function offerUtility(lg: League, p: Player, o: Offer, ask: Offer): number {
  const w = priorities(p);
  const pay = o.apy / ask.apy;
  const sec = (o.gtd - ask.gtd) * (0.22 + w.money * 0.15) + (o.bonus - ask.bonus) * 0.1;
  const dy = o.yrs - ask.yrs;
  const age = ageOf(lg, p);
  // young stars dislike long cheap deals, veterans love security
  const yrs = dy < 0 ? dy * (age >= 29 ? 0.045 : 0.02) : -dy * (age <= 26 ? 0.03 : 0.012);
  return pay + sec + yrs;
}

export function startNego(lg: League, p: Player, kind: Nego['kind']): Nego {
  const old = lg.nego[p.id];
  if (old && old.y === lg.season && (old.kind === kind || old.dead)) return old;
  const w = priorities(p);
  const order = (Object.keys(w) as (keyof Priorities)[]).sort((a, b) => w[b] - w[a]);
  const hints = order.slice(0, 3).map((k) => t(PRIO_NAMES[k]));
  const n: Nego = { pid: p.id, kind, mood: clamp(Math.round(62 + (p.mor - 65) * 0.4 + appeal(lg, p, lg.user) * 60), 25, 95), rounds: 0, ask: demand(lg, p, lg.user, kind), last: null, hints, y: lg.season, msg: t('We are listening. Show us you are serious.') };
  if (p.holdout || p.tradeReq) n.mood = Math.max(15, n.mood - 20);
  lg.nego[p.id] = n;
  return n;
}

export type NegoResult = 'accept' | 'counter' | 'walk' | 'consider';
/** The user puts an offer on the table. */
export function makeOffer(lg: League, p: Player, o: Offer): NegoResult {
  const n = lg.nego[p.id];
  if (!n) throw new RuleError(t('No negotiation is open with this player.'));
  if (n.dead) throw new RuleError(t('His agent has broken off talks for this year.'));
  validateOffer(lg, p, o, n.kind);
  n.rounds++;
  n.last = { ...o };
  const u = offerUtility(lg, p, o, n.ask);
  const flex = 0.015 + n.mood * 0.0005;
  const name = p.ln;
  if (u >= 1 - flex) {
    // on the open market he compares offers first, unless the deal is clearly above his price
    const rival = n.kind === 'fa' && lg.phase === 'FA' ? Math.max(0, ...lg.bids.filter((b) => b.pid === p.id && b.tid !== lg.user).map((b) => offerUtility(lg, p, b.offer, n.ask) + appeal(lg, p, b.tid) * 0.5)) : 0;
    if (rival > u + appeal(lg, p, lg.user) * 0.5) {
      addBid(lg, p, o);
      n.msg = t('It is a fair offer, but {n} has something better on the table. He will think about it overnight.', { n: name });
      return 'consider';
    }
    signDeal(lg, p, o, n.kind);
    n.msg = t('We have a deal!');
    return 'accept';
  }
  const gap = 1 - u;
  const low = gap > 0.28;
  n.mood = clamp(Math.round(n.mood - (low ? 24 : gap > 0.12 ? 9 : 3) + (lg.coach.perks.negotiator ?? 0) * 1.5), 0, 100);
  if (n.mood <= 8 || (n.rounds >= 7 && chance(lg, 0.35))) {
    n.dead = true;
    morale(p, -8);
    n.msg = low ? t('That is an insult. We are done here.') : t('We are too far apart. {n} will look elsewhere.', { n: name });
    return 'walk';
  }
  // counter: creep toward the offer, faster when the mood is good
  const give = clamp(0.1 + n.mood * 0.0022, 0.06, 0.32) * (low ? 0.25 : 1);
  const floor = 0.88 + (p.per.ego - 50) * 0.0012;
  n.ask = {
    ...n.ask, apy: Math.max(round((n.ask.apy * floor) / 50) * 50, round((n.ask.apy + (o.apy - n.ask.apy) * give) / 50) * 50), yrs: Math.abs(o.yrs - n.ask.yrs) <= 1 && n.mood > 50 ? o.yrs : n.ask.yrs, gtd: round(n.ask.gtd + (Math.min(o.gtd, n.ask.gtd) - n.ask.gtd) * give, 2), bonus: n.ask.bonus,
  };
  n.msg = low ? t('You cannot be serious. {n} knows what he is worth.', { n: name }) : gap > 0.12 ? t('That is not enough. Here is what it takes.') : t('We are close. Meet us here and we can sign today.');
  if (n.kind === 'fa' && lg.phase === 'FA') addBid(lg, p, o);
  return 'counter';
}
function addBid(lg: League, p: Player, o: Offer): void {
  lg.bids = lg.bids.filter((b) => !(b.pid === p.id && b.tid === lg.user));
  lg.bids.push({ pid: p.id, tid: lg.user, offer: { ...o }, day: lg.day });
}

export function validateOffer(lg: League, p: Player, o: Offer, kind: Nego['kind']): void {
  if (o.yrs < 1 || o.yrs > 7 || !Number.isInteger(o.yrs)) throw new RuleError(t('Contracts run from 1 to 7 years.'));
  if (o.apy < vetMin(p.exp, lg.cap)) throw new RuleError(t('The minimum salary for him is {m}.', { m: money(vetMin(p.exp, lg.cap)) }));
  if (o.gtd < 0 || o.gtd > 1 || o.bonus < 0 || o.bonus > 0.9) throw new RuleError(t('Invalid guarantee or bonus.'));
  const c = previewDeal(lg, p, o, kind);
  const now = yearOf(c, lg.season);
  const cur = kind === 'extend' ? yearOf(p.ct, lg.season) : undefined;
  const add = (now ? now.base + now.sb + now.rb + now.inc : 0) - (cur ? cur.base + cur.sb + cur.rb + cur.inc : 0);
  const sheet = capSheet(lg, lg.user);
  if (lg.set.capOn && add > 0 && add > sheet.space) throw new RuleError(t('Not enough cap space: this deal needs {a}, you have {b}.', { a: money(add), b: money(sheet.space) }));
  const bonus = o.apy * o.yrs * o.bonus;
  if (bonus > 5000 && bonus > userTeam(lg).cash) throw new RuleError(t('The owner will not approve a {b} bonus. Cash budget left: {c}.', { b: money(bonus), c: money(userTeam(lg).cash) }));
  if (kind !== 'extend' && p.tid !== lg.user && activeRoster(lg, lg.user).length >= rosterLimit(lg)) throw new RuleError(t('Your roster is full. Release someone first.'));
}
export function previewDeal(lg: League, p: Player, o: Offer, kind: Nego['kind']): Contract {
  const min = vetMin(p.exp, lg.cap);
  if (kind === 'extend' && p.ct && contractEnd(p.ct) >= lg.season) return extendContract(p.ct, o, lg.season, min, lg.cap);
  return buildContract(o, lg.season, 'vet', min, lg.cap);
}
/** Adds new years behind the current deal; the new bonus is prorated from today. */
export function extendContract(cur: Contract, o: Offer, season: number, min: number, cap: number): Contract {
  const end = contractEnd(cur);
  const fresh = buildContract({ ...o, bonus: 0, voidYrs: 0 }, end + 1, 'vet', min, cap);
  const total = o.apy * o.yrs;
  const bonus = Math.round(total * o.bonus);
  const keep = cur.yrs.filter((x) => x.y >= season && x.y <= end).map((x) => ({ ...x }));
  const old = cur.yrs.filter((x) => x.y > end); // proration of old void years
  const scale = total > 0 ? (total - bonus) / total : 1;
  const neu = fresh.yrs.map((x) => ({ ...x, base: Math.max(min, Math.round(x.base * scale)), rb: Math.round(x.rb * scale), g: 0 }));
  for (const v of old) {
    const n = neu.find((x) => x.y === v.y);
    if (n) n.sb += v.sb;
    else keep[keep.length - 1].sb += v.sb;
  }
  const yrs = [...keep, ...neu];
  const pro = Math.min(5, yrs.length);
  for (let i = 0; i < pro; i++) yrs[i].sb += Math.round(bonus / pro);
  let g = Math.max(0, total * o.gtd - bonus);
  for (const x of yrs) {
    const add = Math.min(g, x.base + x.rb - x.g);
    x.g += Math.round(add);
    g -= add;
  }
  return { yrs, kind: 'vet', signed: season };
}

/** Executes a signing for the user. */
export function signDeal(lg: League, p: Player, o: Offer, kind: Nego['kind']): void {
  const tm = userTeam(lg);
  const ct = previewDeal(lg, p, o, kind);
  tm.cash = Math.max(0, tm.cash - Math.round(o.apy * o.yrs * o.bonus));
  applySigning(lg, p, tm, ct, kind, o);
}
export function applySigning(lg: League, p: Player, tm: Team, ct: Contract, kind: Nego['kind'] | 'sign', o: Offer): void {
  const from = p.prevTid;
  if (p.tid !== tm.tid) {
    joinTeam(lg, p, tm.tid);
    if (kind === 'fa' && lg.phase === 'FA') {
      if (from !== undefined && from !== tm.tid && from >= 0) lg.teams[from].lostFA.push({ pid: p.id, apy: o.apy, y: lg.season });
      tm.gotFA.push({ pid: p.id, apy: o.apy, y: lg.season });
    }
  }
  p.ct = ct;
  p.ask = undefined;
  p.holdout = undefined;
  p.tradeReq = undefined;
  if (p.promise?.kind === 'contract') p.promise = undefined;
  morale(p, kind === 'resign' || kind === 'extend' ? 14 : 8);
  lg.bids = lg.bids.filter((b) => b.pid !== p.id);
  syncDepth(lg, tm);
  const v = { team: tm.abbr, t: teamName(tm), pos: p.pos, name: nameOf(p), y: o.yrs, m: money(o.apy * o.yrs) };
  const key = kind === 'resign' ? '{team} re-signed {pos} {name}: {y} years, {m}' : kind === 'extend' ? '{team} extended {pos} {name}: {y} years, {m}' : '{team} signed {pos} {name}: {y} years, {m}';
  tx(lg, tm.tid, kind === 'extend' ? 'extend' : 'sign', key, v, p.id);
  if (p.ovr >= 80 || tm.tid === lg.user) news(lg, 'sign', kind === 'resign' ? '{t} keep {pos} {name}: {y} years, {m}' : kind === 'extend' ? '{pos} {name} signs an extension with the {t}: {y} years, {m}' : '{t} sign {pos} {name} for {y} years and {m}', v, { pid: p.id, tid: tm.tid, big: p.ovr >= 88 });
}

/** Pay-cut request: he may refuse and get upset. */
export function askPayCut(lg: League, p: Player, share: number): boolean {
  const y = yearOf(p.ct, lg.season);
  if (!y || !p.ct) return false;
  const over = capHitShare(y) > 0 ? (y.base + y.rb) / Math.max(1, marketApy(lg, p)) : 1;
  const c = clamp(0.25 + (over - 1) * 0.5 + (p.per.loy - 50) * 0.008 - (p.per.ego - 50) * 0.009 - share * 1.4 + (ageOf(lg, p) >= 31 ? 0.15 : 0), 0.02, 0.9);
  if (!chance(lg, c)) {
    morale(p, -12);
    return false;
  }
  const min = vetMin(p.exp, lg.cap);
  const cut = Math.round((y.base + y.rb) * share);
  const fromBase = Math.min(cut, Math.max(0, y.base - min));
  y.base -= fromBase;
  y.rb = Math.max(0, y.rb - (cut - fromBase));
  y.g = Math.min(y.g, y.base + y.rb);
  morale(p, -4);
  tx(lg, p.tid, 'paycut', '{n} accepted a pay cut of {m}', { n: nameOf(p), m: money(cut) }, p.id);
  return true;
}
const capHitShare = (y: { base: number; rb: number }): number => y.base + y.rb;
export const releaseDead = (lg: League, tm: Team, now: number, next: number): void => addDead(tm, lg.season, { now, next: isPostJune1(lg) ? next : 0, save: 0 });
