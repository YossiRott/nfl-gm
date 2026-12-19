/** The draft: order, mock drafts, AI selections, trades on the clock, grades, undrafted free agents, fantasy draft. */
import type { DraftPick, DraftState, League, Player, Pos, Team, TradeOffer } from '../types';
import { chance, gauss, hashSeed, pick, rand, weighted } from '../rng';
import { clamp } from '../util';
import { POS, POSITIONS } from '../players/positions';
import { activeRoster, allOf, findP, getP, joinTeam, mail, nameOf, news, teamName, tx, userTeam } from '../league/core';
import { buildContract, capSheet, marketApy, minContract, rookieContract, vetMin } from '../contracts/cap';
import { MAX_AT, MIN_AT, cutOrder, needs } from '../ai/roster';
import { buildReturn, evalTrade, packageValue, pickById, pickValue, playerValue } from '../ai/trades';
import { consensus, scoutBudget, scoutView } from './prospects';
import { syncDepth } from '../league/depth';
import { cutPlayer } from '../league/roster';
import { assetValue } from '../players/value';
import { finishTeams } from '../league/create';
import { t } from '../../i18n/en';

export const prospects = (lg: League): Player[] => lg.players.filter((p) => p.tid === -2);

export function newDraft(lg: League, y: number): void {
  lg.draft = { y, order: [], at: 0, done: false, board: [], log: [], offers: [], mock: [], grades: {}, udfa: false, pts: scoutBudget(lg), interviews: 12 };
}
/** Numbers all picks of the coming draft. `order` = 32 tids, worst team first. */
export function setOrder(lg: League, order: number[]): void {
  const d = lg.draft!;
  const rank = new Map(order.map((tid, i) => [tid, i]));
  const picks = lg.picks.filter((k) => k.y === d.y && !k.pid).sort((a, b) => a.r - b.r || Number(!!a.comp) - Number(!!b.comp) || rank.get(a.orig)! - rank.get(b.orig)!);
  picks.forEach((k, i) => (k.n = i + 1));
  d.order = picks.map((k) => k.id);
}

/** Each club sees prospects through its own (noisy) reports. Harder difficulties make AI clubs smarter. */
function clubView(lg: League, tid: number, p: Player): number {
  const h = { rng: hashSeed('view', tid, p.id, lg.draft?.y ?? 0) };
  return consensus(p) + gauss(h, 0, [2.6, 2, 1.6, 1.2][lg.set.diff]);
}
export interface Scored { p: Player; s: number }
/** Best player available blended with needs. */
export function rankFor(lg: League, tm: Team, pool: Player[], need = needs(lg, tm.tid), n = 12): Scored[] {
  const taken = new Set((lg.draft?.log ?? []).filter((x) => x.tid === tm.tid).map((x) => findP(lg, x.pid)?.pos));
  return pool
    .slice(0, 70)
    .map((p) => {
      const nd = clamp(need[p.pos], 0, 3);
      const qb = p.pos === 'QB' ? (need.QB > 1.1 ? 4.5 : need.QB < 0.5 ? -12 : -2) : 0;
      return { p, s: clubView(lg, tm.tid, p) + nd * 1.7 + qb - (taken.has(p.pos) ? 2.2 : 0) - (p.pos === 'K' || p.pos === 'P' || p.pos === 'LS' || p.pos === 'FB' ? 9 : 0) };
    })
    .sort((a, b) => b.s - a.s)
    .slice(0, n);
}
export const draftPool = (lg: League): Player[] => prospects(lg).sort((a, b) => consensus(b) - consensus(a));

export function mockDraft(lg: League, rounds = 1): void {
  const d = lg.draft!;
  if (!d.order.length) return;
  let pool = draftPool(lg);
  const need = new Map(lg.teams.map((x) => [x.tid, needs(lg, x.tid)]));
  const h = { rng: hashSeed('mock', lg.season, lg.phase, lg.day, lg.week) };
  d.mock = [];
  for (const id of d.order.slice(0, rounds * 32)) {
    const k = pickById(lg, id);
    const nd = need.get(k.own)!;
    const top = rankFor(lg, lg.teams[k.own], pool, nd, 4);
    const c = weighted(h, top, (_, i) => [10, 4, 2, 1][i]).p;
    nd[c.pos] *= 0.3;
    pool = pool.filter((p) => p !== c);
    d.mock.push({ n: k.n!, pid: c.id, tid: k.own });
  }
}

export const onClock = (lg: League): DraftPick | null => {
  const d = lg.draft;
  return d && !d.done && d.order.length && d.at < d.order.length ? pickById(lg, d.order[d.at]) : null;
};
export const myTurn = (lg: League): boolean => lg.phase === 'DRAFT' && !lg.set.autoPlay && onClock(lg)?.own === lg.user;

const gradeOf = (diff: number): string => (diff >= 1.1 ? 'A+' : diff >= 0.6 ? 'A' : diff >= 0.25 ? 'B+' : diff >= -0.1 ? 'B' : diff >= -0.4 ? 'C+' : diff >= -0.75 ? 'C' : diff >= -1.2 ? 'D' : 'F');
/** Records a selection and signs the player to his slotted rookie deal. */
export function makePick(lg: League, pid: number): void {
  const d = lg.draft!;
  const k = onClock(lg)!;
  const p = getP(lg, pid);
  const rank = draftPool(lg).findIndex((x) => x.id === pid) + 1 + d.at; // expected slot
  const tm = lg.teams[k.own];
  const nd = needs(lg, tm.tid)[p.pos];
  const diff = Math.log2((k.n! + 4) / (rank + 4)) + clamp(nd - 1, -0.6, 0.6) * 0.35;
  const g = gradeOf(diff);
  k.pid = pid;
  p.dr = { y: d.y, r: k.r, p: k.n!, tid: tm.tid };
  joinTeam(lg, p, tm.tid);
  p.fit = 30 + Math.round(p.r.iq * 0.15);
  p.ct = rookieContract(k.n!, k.r, lg.season, lg.cap);
  p.mor = 80;
  const how = diff >= 0.6 ? t('great value') : diff <= -0.75 ? t('a reach') : nd > 1.1 ? t('fills a need') : t('solid pick');
  d.log.push({ pk: k.id, n: k.n!, r: k.r, pid, tid: tm.tid, grade: g, note: how });
  d.at++;
  d.offers = [];
  if (tm.tid === lg.user) lg.coach.picks.push({ y: d.y, pid, name: nameOf(p), r: k.r, n: k.n! });
  if (k.r === 1 || tm.tid === lg.user) news(lg, 'draft', 'Pick {n}: the {t} select {pos} {name}, {c}', { n: k.n!, t: teamName(tm), pos: p.pos, name: nameOf(p), c: p.col }, { pid, tid: tm.tid, big: k.n! <= 3 });
  tx(lg, tm.tid, 'draft', '{t} drafted {pos} {name} (round {r}, pick {n})', { t: tm.abbr, pos: p.pos, name: nameOf(p), r: k.r, n: k.n! }, pid);
  if (d.at >= d.order.length) finishDraft(lg);
}
/** AI pick, with an occasional AI-AI swap when a quarterback falls. */
export function aiPick(lg: League): void {
  const k = onClock(lg)!;
  const pool = draftPool(lg);
  const top = rankFor(lg, lg.teams[k.own], pool, undefined, 3);
  makePick(lg, (chance(lg, 0.84) ? top[0] : pick(lg, top)).p.id);
}
/** What the user's staff (or the user's board) would take. */
export function autoChoice(lg: League): Player {
  const d = lg.draft!;
  const left = d.board.map((id) => findP(lg, id)).filter((p): p is Player => !!p && p.tid === -2);
  if (left.length) return left[0];
  const tm = userTeam(lg);
  const need = needs(lg, tm.tid);
  // staff work with the same foggy reports the user sees
  return draftPool(lg)
    .slice(0, 60)
    .map((p) => {
      const v = scoutView(lg, p);
      const mid = v.mid * 0.42 + ((v.potLo + v.potHi) / 2) * 0.58;
      return { p, s: (mid - 50) * Math.pow(POS[p.pos].value, 0.42) + need[p.pos] * 1.8 + consensus(p) * 0.6 + (p.pos === 'QB' && need.QB < 0.6 ? -12 : 0) };
    })
    .sort((a, b) => b.s - a.s)[0].p;
}
/** Runs AI picks until the user is on the clock (or the draft ends). */
export function simToUser(lg: League, max = 400): number {
  let n = 0;
  while (!lg.draft!.done && !myTurn(lg) && n < max) {
    if (onClock(lg)!.own === lg.user) makePick(lg, autoChoice(lg).id);
    else aiPick(lg);
    n++;
  }
  if (myTurn(lg) && !lg.draft!.offers.length) clockOffers(lg);
  return n;
}
export function simDraft(lg: League): void {
  while (!lg.draft!.done) {
    if (onClock(lg)!.own === lg.user) makePick(lg, autoChoice(lg).id);
    else aiPick(lg);
  }
}
/** Clubs behind the user call to move up. */
function clockOffers(lg: League): void {
  const d = lg.draft!;
  const k = onClock(lg)!;
  const pool = draftPool(lg);
  const mine = pickValue(lg, k);
  const later = d.order.slice(d.at + 1, d.at + 22).map((id) => pickById(lg, id)).filter((x) => x.own !== lg.user);
  const seen = new Set<number>();
  for (const x of later) {
    if (d.offers.length >= 3 || seen.has(x.own)) continue;
    seen.add(x.own);
    const tm = lg.teams[x.own];
    const want = rankFor(lg, tm, pool, undefined, 2);
    const hot = want.length > 1 && (want[0].s - want[1].s > 1.2 || want[0].p.pos === 'QB');
    if (!chance(lg, (hot ? 0.5 : 0.22) * (k.r <= 3 ? 1 : 0.7))) continue;
    const base = pickValue(lg, x);
    const gap = mine * (1.02 + rand(lg) * 0.14) - base;
    if (gap <= 0) continue;
    const adds = lg.picks.filter((y) => y.own === x.own && !y.pid && y.id !== x.id && y.y <= lg.season + 2).map((y) => ({ y, v: pickValue(lg, y) })).sort((a, b) => b.v - a.v);
    const ids = [x.id];
    const vals = [base];
    for (const a of adds) {
      if (ids.length >= 4) break;
      if (packageValue([...vals, a.v]) <= mine * 1.18) {
        ids.push(a.y.id);
        vals.push(a.v);
      }
      if (packageValue(vals) >= mine) break;
    }
    if (packageValue(vals) < mine * 0.96) continue;
    const o: TradeOffer = { id: lg.nextId++, from: x.own, give: { players: [], picks: [k.id] }, get: { players: [], picks: ids }, y: lg.season, w: lg.week, msg: t('We want to move up for a player we love. Trade down with us?'), until: lg.tick + 1 };
    d.offers.push(o);
  }
}

function finishDraft(lg: League): void {
  const d = lg.draft!;
  d.done = true;
  d.offers = [];
  const pts: Record<string, number> = { 'A+': 4.3, A: 4, 'B+': 3.4, B: 3, 'C+': 2.4, C: 2, D: 1, F: 0 };
  for (const tm of lg.teams) {
    const l = d.log.filter((x) => x.tid === tm.tid);
    const w = l.map((x) => 1 / Math.sqrt(x.r));
    const s = l.reduce((a, x, i) => a + pts[x.grade] * w[i], 0) / (w.reduce((a, b) => a + b, 0) || 1);
    d.grades[tm.tid] = !l.length ? '-' : s >= 3.7 ? 'A' : s >= 3.2 ? 'B+' : s >= 2.8 ? 'B' : s >= 2.3 ? 'C+' : s >= 1.8 ? 'C' : 'D';
  }
  lg.hist.drafts.unshift({
    y: d.y, grades: { ...d.grades }, picks: d.log.filter((x) => x.r <= 3 || x.tid === lg.user).map((x) => {
      const p = getP(lg, x.pid);
      return { n: x.n, r: x.r, tid: x.tid, pid: x.pid, name: nameOf(p), pos: p.pos, col: p.col, g: x.grade };
    }),
  });
  if (lg.hist.drafts.length > 25) lg.hist.drafts.length = 25;
  mail(lg, t('Draft analysts'), 'media', t('Your draft grade: {g}', { g: d.grades[lg.user] }), t('Analysts graded the class of the {t} with {g}. Time will tell.', { t: teamName(userTeam(lg)), g: d.grades[lg.user] }), { link: 'draft' });
  // everybody else becomes an undrafted free agent
  for (const p of prospects(lg)) {
    p.tid = -1;
    p.ask = vetMin(0, lg.cap);
  }
  d.udfa = true;
  for (const tm of lg.teams) syncDepth(lg, tm);
}
/** AI clubs sign undrafted rookies. */
export function udfaScramble(lg: League): void {
  const pool = lg.players.filter((p) => p.tid === -1 && p.sc?.cls === lg.draft!.y && !p.dr).sort((a, b) => consensus(b) - consensus(a));
  const teams = lg.teams.filter((x) => x.tid !== lg.user || lg.set.autoPlay);
  for (const p of pool) {
    const c = teams.filter((x) => allOf(lg, x.tid).filter((q) => q.st !== 'P').length < 84);
    if (!c.length) break;
    const tm = weighted(lg, c, (x) => 0.3 + clamp(MAX_AT[p.pos] + 2 - allOf(lg, x.tid).filter((q) => q.pos === p.pos).length, 0, 4));
    if (chance(lg, 0.25)) continue;
    joinTeam(lg, p, tm.tid);
    p.ct = minContract(p, lg.season, lg.cap, 3);
    tx(lg, tm.tid, 'sign', '{t} signed undrafted {pos} {name}', { t: tm.abbr, pos: p.pos, name: nameOf(p) }, p.id);
  }
  lg.draft!.udfa = false;
}

/** Ask for a price to trade up to a pick still ahead of the user's own. */
export function tradeUpPrice(lg: League, pickId: number): { players: number[]; picks: number[] } | null {
  const k = pickById(lg, pickId);
  const tm = lg.teams[k.own];
  for (const f of [1.08, 1.2, 1.35, 1.6]) {
    const s = buildReturn(lg, lg.user, pickValue(lg, k, tm) * f, tm, false);
    if (s && evalTrade(lg, tm.tid, s, { players: [], picks: [pickId] }).ok) return s;
  }
  return null;
}

// ---------- fantasy draft ----------
export const FANTASY_ROUNDS = 53;
/** Positions a club still needs in the fantasy draft, so that all 32 rosters end up legal. */
function fantasyScore(lg: League, p: Player, have: Partial<Record<Pos, number>>, round: number): number {
  const n = have[p.pos] ?? 0;
  const st = Math.max(1, Math.round(POS[p.pos].starters));
  const left = FANTASY_ROUNDS - round;
  const missing = POSITIONS.reduce((s, q) => s + Math.max(0, MIN_AT[q] - (have[q] ?? 0)), 0);
  const must = n < MIN_AT[p.pos] && missing >= left ? 5000 : 0;
  const special = (p.pos === 'K' || p.pos === 'P' || p.pos === 'LS' || p.pos === 'FB') && round < 42 ? 0.02 : 1;
  const fill = n < st ? 1 : n < MIN_AT[p.pos] ? 0.45 : n < MAX_AT[p.pos] ? 0.18 : 0.01;
  const salary = Math.max(1, marketApy(lg, p) / 1000);
  return (assetValue(lg, p) + p.ovr * 2 + 60 / salary) * fill * special + must + gauss(lg, 0, 12);
}
/** Snake draft of every player. The user picks by hand or lets the staff continue. */
export function startFantasy(lg: League): void {
  const order = lg.teams.map((x) => ({ tid: x.tid, s: rand(lg) })).sort((a, b) => a.s - b.s).map((x) => x.tid);
  const d: DraftState = { y: lg.season, order: [], at: 0, done: false, board: [], log: [], offers: [], mock: [], grades: {}, udfa: false, pts: 0, interviews: 0 };
  // `order` holds team ids here: the league flag tells the UI which kind of draft is running
  for (let r = 0; r < FANTASY_ROUNDS; r++) d.order.push(...(r % 2 ? [...order].reverse() : order));
  lg.draft = d;
  lg.flags.fantasy = 1;
}
export const fantasyTurn = (lg: League): number | null => (lg.flags.fantasy && lg.draft && !lg.draft.done ? lg.draft.order[lg.draft.at] : null);
let fp: { lg: League; pool: Player[]; have: Partial<Record<Pos, number>>[] } | null = null;
function fState(lg: League): NonNullable<typeof fp> {
  if (!fp || fp.lg !== lg || lg.draft!.at === 0) {
    const have = lg.teams.map(() => ({}) as Partial<Record<Pos, number>>);
    for (const x of lg.draft!.log) {
      const p = getP(lg, x.pid);
      have[x.tid][p.pos] = (have[x.tid][p.pos] ?? 0) + 1;
    }
    fp = { lg, have, pool: lg.players.filter((p) => p.tid === -1).sort((a, b) => assetValue(lg, b) - assetValue(lg, a)) };
  }
  return fp;
}
export function fantasyPick(lg: League, pid: number): void {
  const d = lg.draft!;
  const s = fState(lg);
  const tid = d.order[d.at];
  const p = getP(lg, pid);
  p.tid = tid;
  p.since = lg.season;
  s.pool = s.pool.filter((x) => x !== p);
  s.have[tid][p.pos] = (s.have[tid][p.pos] ?? 0) + 1;
  d.log.push({ pk: 0, n: d.at + 1, r: Math.floor(d.at / 32) + 1, pid, tid, grade: '', note: '' });
  d.at++;
  if (d.at >= d.order.length) finishFantasy(lg);
}
export function fantasyAuto(lg: League): Player {
  const s = fState(lg);
  const d = lg.draft!;
  const tid = d.order[d.at];
  const round = Math.floor(d.at / 32);
  const cand = new Set(s.pool.slice(0, 40));
  // always consider the best remaining player of positions still short
  for (const pos of POSITIONS) if ((s.have[tid][pos] ?? 0) < MIN_AT[pos]) {
    const b = s.pool.find((p) => p.pos === pos);
    if (b) cand.add(b);
  }
  let best: Player | null = null;
  let bs = -1e9;
  for (const p of cand) {
    const v = fantasyScore(lg, p, s.have[tid], round);
    if (v > bs) {
      bs = v;
      best = p;
    }
  }
  return best!;
}
export function fantasySim(lg: League, toUser: boolean): void {
  let first = true;
  while (lg.flags.fantasy) {
    if (toUser && !first && lg.draft!.order[lg.draft!.at] === lg.user) break;
    if (toUser && first && lg.draft!.order[lg.draft!.at] === lg.user) break;
    first = false;
    fantasyPick(lg, fantasyAuto(lg).id);
  }
}
/** Contracts are scaled so that every new roster fits the cap. */
function finishFantasy(lg: League): void {
  lg.draft!.done = true;
  lg.flags.fantasy = 0;
  fp = null;
  for (const tm of lg.teams) {
    const list = allOf(lg, tm.tid).sort((a, b) => b.ovr - a.ovr);
    const want = list.map((p) => marketApy(lg, p));
    const total = want.reduce((a, b) => a + b, 0);
    const f = Math.min(1, (lg.cap * 0.9 - list.length * 900) / total);
    list.forEach((p, i) => {
      const min = vetMin(p.exp, lg.cap);
      const apy = Math.max(min, Math.round(want[i] * f));
      const yrs = 1 + (hashSeed('fy', p.id) % (p.ovr >= 80 ? 4 : 3));
      p.ct = buildContract({ yrs, apy, gtd: apy > 8000 ? 0.35 : 0.05, bonus: apy > 8000 ? 0.2 : 0 }, lg.season, 'vet', min, lg.cap);
      p.no = 0;
      p.st = 'A';
      p.prevTid = undefined;
      p.friends = undefined;
      p.ment = undefined;
      p.foe = undefined;
    });
    const used = new Set<number>();
    for (const p of list) {
      p.no = 0;
      p.tid = -1;
      p.fit = 50 + Math.round(p.r.iq * 0.2);
    }
    for (const p of list) {
      joinTeam(lg, p, tm.tid);
      used.add(p.no);
    }
    tm.dead = {};
    tm.adj = 0;
  }
  finishTeams(lg);
  for (const tm of lg.teams) {
    while (activeRoster(lg, tm.tid).length > 53) cutPlayer(lg, cutOrder(lg, tm.tid)[0], { silent: true, free: true });
    const sp = capSheet(lg, tm.tid).space;
    if (sp < 1500) tm.adj = 1500 - sp;
  }
  newDraft(lg, lg.season + 1);
  news(lg, 'league', 'The great redraft is complete: all 32 rosters start from zero', {}, { big: true });
}
export const offerValue = (lg: League, o: TradeOffer): { get: number; give: number } => {
  const me = userTeam(lg);
  const side = (s: TradeOffer['get']): number => packageValue([...s.players.map((id) => playerValue(lg, getP(lg, id), me, 'in')), ...s.picks.map((id) => pickValue(lg, pickById(lg, id)))]);
  return { get: side(o.get), give: side(o.give) };
};
