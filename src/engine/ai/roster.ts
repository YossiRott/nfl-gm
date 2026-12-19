/** AI general managers: needs, legal rosters, cap compliance, weekly roster upkeep. */
import type { League, Player, Pos, Team } from '../types';
import { POS, POSITIONS } from '../players/positions';
import { activeRoster, allOf, canPlay, inSeason, joinTeam, nameOf, rosterLimit, tx } from '../league/core';
import { keepValue } from '../players/value';
import { capHit, capSheet, deadOnCut, isPostJune1, minContract, restructure, restructureGain, vetMin, yearsLeft } from '../contracts/cap';
import { IR_RETURNS, PS_LIMIT, activateIR, cutPlayer, irWeeksLeft, placeIR, psEligible, signMinimum, toPracticeSquad } from '../league/roster';
import { autoDepth, depthProblems, syncDepth } from '../league/depth';
import { makePlayer } from '../players/make';
import { randInt } from '../rng';
import { clamp } from '../util';

export const MIN_AT: Record<Pos, number> = { QB: 2, RB: 3, FB: 0, WR: 5, TE: 3, LT: 1, LG: 1, C: 1, RG: 1, RT: 1, DE: 4, DT: 4, LB: 5, CB: 5, FS: 2, SS: 2, K: 1, P: 1, LS: 1 };
export const MAX_AT: Record<Pos, number> = { QB: 3, RB: 5, FB: 1, WR: 7, TE: 4, LT: 3, LG: 3, C: 3, RG: 3, RT: 3, DE: 6, DT: 6, LB: 8, CB: 7, FS: 3, SS: 3, K: 1, P: 1, LS: 1 };
/** Quality league-average teams expect from their starters. */
const START_Q = 76;

/** 0 (set) .. ~3 (desperate) for every position, looking at starters, depth and age. */
export function needs(lg: League, tid: number, list = allOf(lg, tid).filter((p) => p.st !== 'P')): Record<Pos, number> {
  const o = {} as Record<Pos, number>;
  for (const pos of POSITIONS) {
    const cfg = POS[pos];
    const l = list.filter((p) => p.pos === pos).sort((a, b) => b.ovr - a.ovr);
    const n = Math.max(1, Math.round(cfg.starters));
    let s = 0;
    for (let i = 0; i < n; i++) {
      const p = l[i];
      if (!p) s += 2.6;
      else {
        const old = Math.max(0, lg.season - p.born - cfg.age[1]) * 0.8;
        const future = lg.season - p.born <= 24 ? (p.pot - p.ovr) * 0.4 : 0;
        s += clamp((START_Q + 2 - (p.ovr + future - old)) / 7, 0, 2.4);
      }
    }
    s /= n;
    const depth = clamp((MIN_AT[pos] - l.length) * 0.5, 0, 1.5);
    o[pos] = (s + depth) * (cfg.starters ? 1 : 0.25) * (pos === 'K' || pos === 'P' || pos === 'LS' ? 0.5 : 1);
  }
  return o;
}

const countBy = (l: Player[]): Record<string, number> => {
  const c: Record<string, number> = {};
  for (const p of l) c[p.pos] = (c[p.pos] ?? 0) + 1;
  return c;
};

/** Who should go first when the roster must shrink. */
export function cutOrder(lg: League, tid: number): Player[] {
  const list = activeRoster(lg, tid);
  const c = countBy(list);
  const fit = countBy(list.filter(canPlay));
  const june1 = isPostJune1(lg);
  const v = (p: Player): number => {
    const d = deadOnCut(p.ct, lg.season, june1);
    const rookie = p.dr && lg.season - p.dr.y <= 1 && p.dr.r <= 4 ? 10 - p.dr.r * 1.5 : 0;
    const hurt = p.inj && p.inj.wks > 8 ? 2 : 0;
    return keepValue(lg, p) + rookie + hurt + (d.save < 0 ? 8 : -clamp(d.save / 2500, 0, 4)) + (c[p.pos] <= MIN_AT[p.pos] || (canPlay(p) && fit[p.pos] <= MIN_AT[p.pos]) ? 40 : 0) - (c[p.pos] > MAX_AT[p.pos] ? 12 : 0);
  };
  const val = new Map(list.map((p) => [p.id, v(p)]));
  return list.sort((a, b) => val.get(a.id)! - val.get(b.id)!);
}
export function cutDown(lg: League, tm: Team, limit: number): number {
  let n = 0;
  for (let guard = 0; guard < 60 && activeRoster(lg, tm.tid).length > limit; guard++) {
    const p = cutOrder(lg, tm.tid)[0];
    const ps = allOf(lg, tm.tid).filter((x) => x.st === 'P').length;
    if (inSeason(lg) && ps < PS_LIMIT && psEligible(p) && p.exp <= 2 && p.ovr < 70 && deadOnCut(p.ct, lg.season, true).now < 800) toPracticeSquad(lg, p, tm.tid);
    else cutPlayer(lg, p);
    n++;
  }
  return n;
}

/** When nobody is left on the market at a position, a replacement-level veteran answers the phone. */
export function streetPlayer(lg: League, pos: Pos): Player {
  const p = makePlayer(lg, pos, randInt(lg, 56, 63), randInt(lg, 24, 30));
  lg.players.push(p);
  return p;
}
/** Best available free agents at a position. */
export const freeAgents = (lg: League, pos?: Pos): Player[] => lg.players.filter((p) => p.tid === -1 && (!pos || p.pos === pos)).sort((a, b) => b.ovr - a.ovr);

/** Brings a roster to `target` bodies and covers positional minimums with minimum-salary signings. */
export function fillRoster(lg: League, tm: Team, target: number): void {
  const fa = freeAgents(lg).filter((p) => !p.inj || p.inj.wks < 3);
  const sign = (p: Player): void => {
    if (fa.includes(p)) fa.splice(fa.indexOf(p), 1);
    signMinimum(lg, p, tm.tid);
  };
  let list = activeRoster(lg, tm.tid);
  for (const pos of POSITIONS) {
    let have = list.filter((p) => p.pos === pos && (canPlay(p) || !inSeason(lg))).length;
    while (have < MIN_AT[pos]) {
      const up = inSeason(lg) ? allOf(lg, tm.tid).filter((p) => p.st === 'P' && p.pos === pos && !p.inj).sort((a, b) => b.ovr - a.ovr)[0] : undefined;
      const best = fa.find((p) => p.pos === pos) ?? (up ? undefined : streetPlayer(lg, pos));
      if (activeRoster(lg, tm.tid).length >= rosterLimit(lg)) {
        const out = cutOrder(lg, tm.tid).find((p) => p.pos !== pos);
        if (!out) break;
        cutPlayer(lg, out);
      }
      if (up && (!best || up.ovr >= best.ovr - 2)) {
        up.st = 'A';
        up.ct = minContract(up, lg.season, lg.cap);
        tx(lg, tm.tid, 'sign', '{team} promoted {pos} {name} from the practice squad', { team: tm.abbr, pos: up.pos, name: nameOf(up) }, up.id);
      } else sign(best!);
      have++;
    }
  }
  list = activeRoster(lg, tm.tid);
  const c = countBy(list);
  while (activeRoster(lg, tm.tid).length < target && fa.length) {
    const p = fa.slice(0, 120).find((x) => (c[x.pos] ?? 0) < MAX_AT[x.pos] + (target > 60 ? 2 : 0) && !['K', 'P', 'LS', 'FB', 'QB'].includes(x.pos)) ?? null;
    if (!p) break;
    sign(p);
    c[p.pos] = (c[p.pos] ?? 0) + 1;
  }
}

/** Restructures and cuts until the team has `target` cap room. */
export function ensureCap(lg: League, tm: Team, target = 0): void {
  if (!lg.set.capOn && tm.tid === lg.user) return;
  for (let guard = 0; guard < 45; guard++) {
    const space = capSheet(lg, tm.tid).space;
    if (space >= target) return;
    const list = allOf(lg, tm.tid).filter((p) => p.st !== 'P' && p.ct);
    const june1 = isPostJune1(lg);
    // 1. restructure good players with years left
    const r = list
      .map((p) => ({ p, g: restructureGain(p.ct, lg.season, vetMin(p.exp, lg.cap)) }))
      .filter((x) => x.g.gain > 1500 && x.p.ovr >= 80 && lg.season - x.p.born <= POS[x.p.pos].age[1] + 1 && yearsLeft(x.p.ct, lg.season) >= 2)
      .sort((a, b) => b.g.gain - a.g.gain)[0];
    // 2. cut overpaid players
    const cnt = countBy(list.filter((p) => p.st === 'A' && canPlay(p)));
    const cuts = list
      .filter((p) => !inSeason(lg) || p.st !== 'A' || cnt[p.pos] > MIN_AT[p.pos])
      .map((p) => ({ p, d: deadOnCut(p.ct, lg.season, june1) }))
      .filter((x) => x.d.save > 600)
      .map((x) => ({ ...x, eff: x.d.save / Math.pow(Math.max(4, keepValue(lg, x.p) - 52), 1.7) }))
      .sort((a, b) => b.eff - a.eff);
    const c = cuts[0];
    if (r && (!c || c.p.ovr >= 76 || target - space > 12000 || guard > 8)) restructure(r.p.ct!, lg.season, vetMin(r.p.exp, lg.cap));
    else if (c) {
      cutPlayer(lg, c.p);
      if (activeRoster(lg, tm.tid).length < 46 && inSeason(lg)) fillRoster(lg, tm, 46);
    } else if (r) restructure(r.p.ct!, lg.season, vetMin(r.p.exp, lg.cap));
    else {
      // last resort: convert or release whatever still saves money
      const any = list.map((p) => ({ p, g: restructureGain(p.ct, lg.season, vetMin(p.exp, lg.cap)), d: deadOnCut(p.ct, lg.season, june1) })).sort((a, b) => Math.max(b.g.gain, b.d.save) - Math.max(a.g.gain, a.d.save))[0];
      if (!any || Math.max(any.g.gain, any.d.save) <= 0) return;
      if (any.g.gain >= any.d.save) restructure(any.p.ct!, lg.season, vetMin(any.p.exp, lg.cap));
      else cutPlayer(lg, any.p);
    }
  }
}

/** Weekly housekeeping for AI teams and for areas the user delegated. */
export function upkeep(lg: League, tm: Team, only?: { ir?: boolean; ps?: boolean; cuts?: boolean }): void {
  const o = only ?? { ir: true, ps: true, cuts: true };
  if (o.cuts) cutDown(lg, tm, rosterLimit(lg));
  if (o.ir && inSeason(lg)) {
    for (const p of activeRoster(lg, tm.tid)) if (p.inj && p.inj.wks >= 5) placeIR(lg, p);
    for (const p of allOf(lg, tm.tid)) {
      if (p.st !== 'I' || (p.inj && p.inj.wks > 1) || irWeeksLeft(lg, p) > 0 || tm.irUsed >= IR_RETURNS) continue;
      if (activeRoster(lg, tm.tid).length >= rosterLimit(lg)) {
        if (!o.cuts || activeRoster(lg, tm.tid).length > rosterLimit(lg)) continue;
        const worst = cutOrder(lg, tm.tid)[0];
        if (!worst || keepValue(lg, worst) >= keepValue(lg, p)) continue;
        cutPlayer(lg, worst);
      }
      activateIR(lg, p);
    }
  }
  if (o.cuts) {
    if (inSeason(lg)) {
      fillRoster(lg, tm, 53);
      if (lg.set.capOn || tm.tid !== lg.user) ensureCap(lg, tm, 0);
      if (activeRoster(lg, tm.tid).length < 50) fillRoster(lg, tm, 50);
    }
  }
  if (o.ps && inSeason(lg)) fillPracticeSquad(lg, tm);
  syncDepth(lg, tm);
}
export function fillPracticeSquad(lg: League, tm: Team): void {
  let n = allOf(lg, tm.tid).filter((p) => p.st === 'P').length;
  if (n >= PS_LIMIT - 2) return;
  const pool = freeAgents(lg).filter((p) => p.exp <= 3 && !p.inj && p.ovr >= 50).sort((a, b) => b.pot - a.pot);
  const c = countBy(allOf(lg, tm.tid).filter((p) => p.st === 'P'));
  for (const p of pool) {
    if (n >= PS_LIMIT) break;
    if ((c[p.pos] ?? 0) >= 2 || ['K', 'P', 'LS', 'FB'].includes(p.pos)) continue;
    toPracticeSquad(lg, p, tm.tid);
    c[p.pos] = (c[p.pos] ?? 0) + 1;
    n++;
  }
}
/** Emergency body when a position has nobody healthy (used before every week for all teams). */
export function emergency(lg: League, tm: Team): void {
  for (const pos of ['QB', 'K', 'P', 'LS', 'C'] as Pos[]) {
    if (activeRoster(lg, tm.tid).some((p) => p.pos === pos && canPlay(p))) continue;
    const best = freeAgents(lg, pos).find((p) => !p.inj && !p.susp) ?? streetPlayer(lg, pos);
    if (activeRoster(lg, tm.tid).length >= rosterLimit(lg)) cutPlayer(lg, cutOrder(lg, tm.tid)[0]);
    joinTeam(lg, best, tm.tid);
    best.ct = minContract(best, lg.season, lg.cap);
    tx(lg, tm.tid, 'sign', '{team} signed {pos} {name}', { team: tm.abbr, pos, name: nameOf(best) }, best.id);
  }
}
/** Final check before kickoff: every AI club is under the cap and can line up. Cuts and signings interact, so it loops. */
export function legalize(lg: League, tm: Team): void {
  for (let i = 0; i < 4; i++) {
    const broke = capSheet(lg, tm.tid).space < 0 && (lg.set.capOn || tm.tid !== lg.user);
    const thin = depthProblems(lg, tm).length > 0 || activeRoster(lg, tm.tid).length < 46;
    if (!broke && !thin) return;
    if (thin) {
      emergency(lg, tm);
      fillRoster(lg, tm, 48);
    }
    if (capSheet(lg, tm.tid).space < 0) ensureCap(lg, tm, 1000);
    tm.depth = autoDepth(lg, tm);
  }
}
export const hitNow = (lg: League, p: Player): number => capHit(p, lg.season);
