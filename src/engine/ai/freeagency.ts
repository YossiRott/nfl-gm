/** Re-sign window and free agency for AI teams, plus compensatory picks. */
import type { League, Offer, Player, Pos, Team } from '../types';
import { chance, gauss, rand } from '../rng';
import { clamp, money, round } from '../util';
import { POS } from '../players/positions';
import { allOf, activeRoster, ageOf, mail, morale, nameOf, news, removeFromTeam, teamName, tx } from '../league/core';
import { addDead, apyOf, buildContract, capFor, capHit, capSheet, contractEnd, marketApy, optionPrice, tagContract, tagPrice, vetMin, yearOf } from '../contracts/cap';
import { appeal, applySigning, demand, idealYears, offerUtility } from '../contracts/negotiate';
import { MAX_AT, ensureCap, freeAgents, needs } from './roster';
import { signMinimum } from '../league/roster';
import { t } from '../../i18n/en';

export const FA_DAYS = 10; // days 1-5 = opening frenzy, 6-10 = following weeks
export const expiring = (lg: League, tid: number): Player[] => allOf(lg, tid).filter((p) => p.st !== 'P' && contractEnd(p.ct) < lg.season && !p.tagged);

/** Cap room next year, so AI teams do not mortgage the future. */
function nextYearRoom(lg: League, tid: number): number {
  const y = lg.season + 1;
  const used = allOf(lg, tid).reduce((s, p) => s + capHit(p, y), 0) + (lg.teams[tid].dead[y] ?? 0);
  return capFor(lg, y) - used;
}
function dealFor(lg: League, p: Player, f: number): Offer {
  const star = clamp((p.ovr - 66) / 26, 0, 1);
  return { yrs: idealYears(lg, p), apy: Math.max(vetMin(p.exp, lg.cap), round((marketApy(lg, p) * f) / 50) * 50), gtd: round(0.1 + star * 0.48, 2), bonus: round(0.06 + star * 0.24, 2) };
}

/** AI teams keep their core, use tags and decide on fifth-year options. */
export function aiResign(lg: League, tm: Team): void {
  const list = expiring(lg, tm.tid).sort((a, b) => b.ovr * POS[b.pos].value ** 0.2 - a.ovr * POS[a.pos].value ** 0.2);
  let tagged = false;
  for (const p of list) {
    const age = ageOf(lg, p);
    const want = clamp((p.ovr - 66) * 0.045 + (POS[p.pos].value - 1) * 0.12 + (p.pot - p.ovr) * 0.02 - Math.max(0, age - POS[p.pos].age[1]) * 0.1 - (tm.strat === 'rebuild' && age > 28 ? 0.25 : 0), 0.04, 0.93);
    const o = dealFor(lg, p, 0.94 + rand(lg) * 0.12);
    const ct = buildContract(o, lg.season, 'vet', vetMin(p.exp, lg.cap), lg.cap);
    const hit = capHit({ ct }, lg.season);
    const space = capSheet(lg, tm.tid).space;
    const fits = space > hit + 4000 && nextYearRoom(lg, tm.tid) > o.apy + 25000;
    const yes = chance(lg, want * (0.55 + p.mor / 160));
    if (yes && fits) applySigning(lg, p, tm, ct, 'resign', o);
    else if (!tagged && p.ovr >= 86 && age <= 31 && space > tagPrice(lg, p, 'tag') + 3000 && p.tagged === undefined && chance(lg, 0.6)) {
      applyTag(lg, p, 'tag');
      tagged = true;
    }
  }
  for (const p of allOf(lg, tm.tid)) if (p.ct?.opt5 === 'open' && p.dr && lg.season === p.dr.y + 3) decideOption(lg, p, p.ovr >= 78 || (p.pot >= 86 && p.ovr >= 75));
}
export function applyTag(lg: League, p: Player, kind: 'tag' | 'ttag'): void {
  p.ct = tagContract(lg, p, kind);
  p.tagged = lg.season;
  morale(p, -10 - (p.per.ego - 50) * 0.15);
  const tm = lg.teams[p.tid];
  const v = { t: teamName(tm), team: tm.abbr, n: nameOf(p), pos: p.pos, m: money(p.ct.yrs[0].base), k: kind === 'tag' ? t('franchise') : t('transition') };
  tx(lg, tm.tid, 'tag', '{team} placed the {k} tag on {pos} {n} ({m})', v, p.id);
  news(lg, 'tag', '{t} use the {k} tag on {pos} {n}', v, { pid: p.id, tid: tm.tid, big: p.ovr >= 88 });
}
export function decideOption(lg: League, p: Player, take: boolean): void {
  if (!p.ct) return;
  p.ct.opt5 = take ? 'taken' : 'declined';
  if (take) {
    const price = optionPrice(lg, p);
    const y = p.dr!.y + 4;
    if (!yearOf(p.ct, y)) p.ct.yrs.push({ y, base: price, sb: 0, rb: 0, g: price, inc: 0 });
    tx(lg, p.tid, 'option', '{team} exercised the fifth-year option of {n} ({m})', { team: lg.teams[p.tid].abbr, n: nameOf(p), m: money(price) }, p.id);
  } else morale(p, -4);
}

/** Start of the new league year: expired deals end, void years accelerate, the market opens. */
export function openMarket(lg: League): void {
  for (const tm of lg.teams) {
    tm.lostFA = tm.lostFA.filter((x) => x.y >= lg.season - 1);
    tm.gotFA = tm.gotFA.filter((x) => x.y >= lg.season - 1);
  }
  for (const p of lg.players) {
    if (p.tid < 0) continue;
    if (p.st === 'P' || contractEnd(p.ct) < lg.season) {
      const from = p.tid;
      const rest = (p.ct?.yrs ?? []).filter((x) => x.y >= lg.season).reduce((s, x) => s + x.sb, 0);
      if (rest) addDead(lg.teams[from], lg.season, { now: rest, next: 0, save: 0 });
      const ps = p.st === 'P';
      removeFromTeam(lg, p);
      p.ct = null;
      if (ps) p.prevTid = undefined;
      if (from === lg.user && !ps && p.ovr >= 70) tx(lg, from, 'expire', '{n} ({p}) left as a free agent', { n: nameOf(p), p: p.pos }, p.id);
    }
  }
  for (const p of freeAgents(lg)) p.ask = round((marketApy(lg, p) * (1 + gauss(lg, 0.02, 0.06))) / 50) * 50;
  lg.bids = [];
}

/** One day of free agency: AI clubs bid, players decide. */
export function faDay(lg: League): void {
  const day = lg.day;
  const frenzy = day <= 5;
  const pool = freeAgents(lg).filter((p) => p.ovr >= (frenzy ? 70 : 64)).slice(0, frenzy ? 130 : 160);
  for (const tm of lg.teams) {
    if (tm.tid === lg.user && !lg.set.autoPlay) continue;
    const mine = allOf(lg, tm.tid).filter((p) => p.st !== 'P');
    if (activeRoster(lg, tm.tid).length >= 80) continue;
    let space = capSheet(lg, tm.tid).space - 9000 - lg.bids.filter((b) => b.tid === tm.tid).reduce((s, b) => s + b.offer.apy * 0.7, 0);
    let next = nextYearRoom(lg, tm.tid) - 45000;
    if (space < 1500) continue;
    const need = needs(lg, tm.tid, mine);
    const cnt: Partial<Record<Pos, number>> = {};
    for (const p of mine) cnt[p.pos] = (cnt[p.pos] ?? 0) + 1;
    const targets = pool
      .filter((p) => (cnt[p.pos] ?? 0) < MAX_AT[p.pos] + 2 && !lg.bids.some((b) => b.tid === tm.tid && b.pid === p.id))
      .map((p) => {
        const age = ageOf(lg, p);
        const starter = mine.filter((x) => x.pos === p.pos).sort((a, b) => b.ovr - a.ovr)[Math.max(0, Math.round(POS[p.pos].starters) - 1)];
        const up = p.ovr - (starter?.ovr ?? 60);
        return { p, s: need[p.pos] * 4 + clamp(up, -8, 14) * 0.6 + (p.ovr - 72) * 0.35 - (tm.strat === 'rebuild' && age >= 29 ? 4 : 0) - (p.pos === 'QB' && up < 2 ? 8 : 0) + gauss(lg, 0, 2) };
      })
      .filter((x) => x.s > (frenzy ? 5 : 3.2))
      .sort((a, b) => b.s - a.s)
      .slice(0, tm.strat === 'win' ? 4 : 3);
    for (const { p, s } of targets) {
      const f = clamp(0.9 + s * 0.008 + rand(lg) * 0.12, 0.85, 1.18) * ((p.ask ?? marketApy(lg, p)) / marketApy(lg, p));
      const offer = dealFor(lg, p, f);
      if (offer.apy * 0.75 > space || offer.apy > next) continue;
      space -= offer.apy * 0.7;
      next -= offer.apy;
      lg.bids.push({ pid: p.id, tid: tm.tid, offer, day });
    }
  }
  decide(lg, day);
  for (const p of freeAgents(lg)) if (p.ask) p.ask = Math.max(vetMin(p.exp, lg.cap), round((p.ask * (frenzy ? 0.965 : 0.9)) / 25) * 25);
}
function decide(lg: League, day: number): void {
  const by = new Map<number, typeof lg.bids>();
  for (const b of lg.bids) by.set(b.pid, [...(by.get(b.pid) ?? []), b]);
  for (const [pid, bids] of by) {
    const p = lg.players.find((x) => x.id === pid);
    if (!p || p.tid !== -1) continue;
    const ready = clamp(0.34 + bids.length * 0.1 + day * 0.07, 0, 1);
    if (!chance(lg, ready)) continue;
    const ask = demand(lg, p, bids[0].tid, 'fa');
    const ranked = bids.map((b) => ({ b, u: offerUtility(lg, p, b.offer, { ...ask, apy: p.ask ?? ask.apy }) + appeal(lg, p, b.tid) * 0.6 })).sort((a, b) => b.u - a.u);
    const floor = 0.9 - day * 0.025;
    for (const { b, u } of ranked) {
      if (u < floor) break;
      const tm = lg.teams[b.tid];
      const ct = buildContract(b.offer, lg.season, 'vet', vetMin(p.exp, lg.cap), lg.cap);
      if (capSheet(lg, tm.tid).space < capHit({ ct }, lg.season) + (tm.tid === lg.user ? 0 : 1500) && (tm.tid !== lg.user || lg.set.capOn)) continue;
      const other = ranked.find((x) => x.b.tid === lg.user && x.b !== b);
      if (tm.tid === lg.user) {
        tm.cash = Math.max(0, tm.cash - Math.round(b.offer.apy * b.offer.yrs * b.offer.bonus));
        mail(lg, t('Agent of {n}', { n: nameOf(p) }), 'agent', t('{n} accepts your offer!', { n: nameOf(p) }), t('{n} chose the {t}: {y} years at {m} per year.', { n: nameOf(p), t: teamName(tm), y: b.offer.yrs, m: money(b.offer.apy) }), { link: `player/${p.id}` });
      } else if (other) mail(lg, t('Agent of {n}', { n: nameOf(p) }), 'agent', t('{n} signs elsewhere', { n: nameOf(p) }), t('{n} decided to join the {t}. Thank you for your offer.', { n: nameOf(p), t: teamName(tm) }), { link: `player/${p.id}` });
      applySigning(lg, p, tm, ct, 'fa', b.offer);
      break;
    }
  }
  const signed = new Set(lg.players.filter((p) => p.tid !== -1).map((p) => p.id));
  lg.bids = lg.bids.filter((b) => !signed.has(b.pid) && b.day >= day - 2);
}
/** Teams interested in a free agent (exact offers stay secret). */
export const interest = (lg: League, pid: number): number => new Set(lg.bids.filter((b) => b.pid === pid && b.tid !== lg.user).map((b) => b.tid)).size;

/** After the main wave clubs add cheap depth. */
export function aiDepthSignings(lg: League, tm: Team, target: number): void {
  const mine = activeRoster(lg, tm.tid);
  const need = needs(lg, tm.tid);
  const cnt: Partial<Record<Pos, number>> = {};
  for (const p of mine) cnt[p.pos] = (cnt[p.pos] ?? 0) + 1;
  let n = mine.length;
  for (const p of freeAgents(lg).slice(0, 220)) {
    if (n >= target) break;
    if ((cnt[p.pos] ?? 0) >= MAX_AT[p.pos] + (need[p.pos] > 1 ? 1 : 0)) continue;
    if ((p.ask ?? 0) > vetMin(p.exp, lg.cap) * 1.6 || capSheet(lg, tm.tid).space < 6000) continue;
    if (!chance(lg, 0.4 + need[p.pos] * 0.2)) continue;
    signMinimum(lg, p, tm.tid);
    cnt[p.pos] = (cnt[p.pos] ?? 0) + 1;
    n++;
  }
}

/** Net free-agent losses of last year earn extra picks in rounds 3-7 (max 4 per club). */
export function compensatory(lg: League, y: number): void {
  let made = 0;
  for (const tm of lg.teams) {
    const lost = tm.lostFA.filter((x) => x.y === y - 1 && x.apy > lg.cap * 0.011).sort((a, b) => b.apy - a.apy);
    const got = tm.gotFA.filter((x) => x.y === y - 1 && x.apy > lg.cap * 0.011).sort((a, b) => b.apy - a.apy);
    for (const g of got) {
      const i = lost.findIndex((l) => l.apy <= g.apy * 1.35);
      if (i >= 0) lost.splice(i, 1);
      else lost.shift();
    }
    for (const l of lost.slice(0, 4)) {
      if (made >= 32) break;
      const s = l.apy / lg.cap;
      const r = s > 0.058 ? 3 : s > 0.04 ? 4 : s > 0.027 ? 5 : s > 0.018 ? 6 : 7;
      lg.picks.push({ id: lg.nextId++, y, r, orig: tm.tid, own: tm.tid, comp: true });
      made++;
      if (tm.tid === lg.user) mail(lg, t('League office'), 'league', t('Compensatory pick'), t('For last year\'s free-agent losses you receive an extra round {r} pick.', { r }), { link: 'draft' });
    }
  }
}
export function rolloverCap(lg: League): void {
  for (const tm of lg.teams) tm.roll = Math.round(clamp(capSheet(lg, tm.tid).space, 0, lg.cap * 0.14));
}
export const prepareCap = (lg: League): void => {
  for (const tm of lg.teams) if (tm.tid !== lg.user || lg.set.autoPlay) ensureCap(lg, tm, tm.strat === 'win' ? 14000 : 9000);
};
export const currentApy = (p: Player): number => apyOf(p.ct);
