/** Trade valuation, proposals, AI-initiated offers, trade finder and AI-AI trades. */
import type { DraftPick, League, Player, Team, TradeOffer, TradeSide } from '../types';
import { chance, gauss, pick, rand, shuffle } from '../rng';
import { clamp, curve, money } from '../util';
import { POS } from '../players/positions';
import { assetValue } from '../players/value';
import { activeRoster, ageOf, allOf, findP, getP, joinTeam, mail, morale, nameOf, news, ordinal, rosterLimit, shortName, teamName, tx, userTeam, inSeason } from '../league/core';
import { addDead, apyOf, capHit, capSheet, deadOnTrade, isPostJune1, marketApy, stripBonus, yearsLeft } from '../contracts/cap';
import { cutDown, needs } from './roster';
import { syncDepth } from '../league/depth';
import { t } from '../../i18n/en';
import { RuleError } from '../league/roster';

const CHART: [number, number][] = [[1, 900], [4, 680], [10, 500], [16, 400], [24, 320], [32, 265], [45, 190], [64, 125], [85, 84], [105, 58], [140, 34], [180, 18], [224, 9], [260, 5]];
export const pickChart = (n: number): number => curve(CHART, n);

/** Expected overall slot of a pick: known order if the draft is set, otherwise from team strength. */
export function pickSlot(lg: League, k: DraftPick): number {
  if (k.n) return k.n;
  const rank = [...lg.teams].sort((a, b) => a.elo - b.elo).findIndex((x) => x.tid === k.orig);
  const far = k.y - lg.season - (inSeason(lg) || lg.phase === 'END' ? 1 : 0);
  const slot = clamp(rank + (16 - rank) * clamp(far * 0.45, 0, 0.85), 0, 31);
  return Math.round((k.r - 1) * 32 + slot + 1 + (k.comp ? 10 : 0) + Math.max(0, k.r - 3) * 6);
}
export function pickValue(lg: League, k: DraftPick, tm?: Team): number {
  const far = Math.max(0, k.y - lg.season - (inSeason(lg) || lg.phase === 'END' ? 1 : 0));
  const ctx = tm ? (tm.strat === 'rebuild' ? 1.15 : tm.strat === 'win' ? 0.9 : 1) : 1;
  return pickChart(pickSlot(lg, k)) * Math.pow(0.85, far) * ctx;
}
export const pickName = (lg: League, k: DraftPick): string => `${k.y} R${k.r}${k.n ? ` #${k.n}` : ''}${k.orig !== k.own ? ` (${lg.teams[k.orig].abbr})` : ''}${k.comp ? '*' : ''}`;

/** Value of a player to a given team, including contract surplus, need and team direction. */
export function playerValue(lg: League, p: Player, tm: Team, role: 'in' | 'out', need?: Record<string, number>): number {
  let v = assetValue(lg, p);
  const yrs = clamp(yearsLeft(p.ct, lg.season), 0.5, 4);
  const surplus = ((marketApy(lg, p) - apyOf(p.ct && stripBonus(p.ct))) / lg.cap) * yrs * 1250;
  v += clamp(surplus, -v * 0.75 - 20, v * 0.65 + 40);
  if (yearsLeft(p.ct, lg.season) <= 1) v *= 0.72;
  const age = ageOf(lg, p);
  if (tm.strat === 'rebuild') v *= age >= 29 ? 0.7 : age <= 24 ? 1.1 : 1;
  if (tm.strat === 'win') v *= age >= 29 ? 1.05 : 1;
  const n = (need ?? needs(lg, tm.tid))[p.pos] ?? 1;
  if (role === 'in') v *= clamp(0.82 + n * 0.14, 0.75, 1.2);
  else {
    v *= clamp(1.02 + n * 0.03, 1, 1.12);
    // franchise quarterbacks and elite young players are nearly untouchable
    if (p.pos === 'QB' && p.ovr >= 80 && tm.depth.QB?.[0] === p.id) v *= 1.55;
    else if (p.ovr >= 90 && age <= 28) v *= 1.2;
  }
  if (p.inj && p.inj.wks > 4) v *= 0.75;
  if (p.tradeReq) v *= role === 'out' ? 0.88 : 0.95;
  return v;
}
/** Quantity never equals quality: every further asset counts less. */
export function packageValue(vals: number[]): number {
  return [...vals].sort((a, b) => b - a).reduce((s, v, i) => s + (v > 0 ? v * [1, 0.88, 0.7, 0.5, 0.35][Math.min(4, i)] : v), 0);
}

export interface TradeEval { ok: boolean; ratio: number; msg: string; inV: number; outV: number }
/** Evaluates a deal from the AI team's view: `give` goes from user to AI, `get` from AI to user. */
export function evalTrade(lg: League, ai: number, give: TradeSide, get: TradeSide): TradeEval {
  const tm = lg.teams[ai];
  const nd = needs(lg, ai);
  const inV = packageValue([...give.players.map((id) => playerValue(lg, getP(lg, id), tm, 'in', nd)), ...give.picks.map((id) => pickValue(lg, pickById(lg, id), tm))]);
  const outV = [...get.players.map((id) => playerValue(lg, getP(lg, id), tm, 'out', nd)), ...get.picks.map((id) => pickValue(lg, pickById(lg, id), tm))].reduce((s, x) => s + Math.max(x, 3), 0);
  const tough = [0.93, 1.02, 1.1, 1.2][lg.set.diff] * [0.92, 1, 1.12][lg.set.tradeDiff];
  const margin = tough * (1 + (tm.gm.shrewd - 65) * 0.0016) * (1 + clamp(tm.gm.mem, -0.1, 0.35)) * (1 - (lg.coach.perks.negotiator ?? 0) * 0.015);
  const ratio = outV > 0 ? inV / (outV * margin) : inV > 0 ? 9 : 0;
  const msg = ratio >= 1.25 ? t('That works for us. Deal?') : ratio >= 1 ? t('We can live with that.') : ratio >= 0.88 ? t('Close, but we need a little more.') : ratio >= 0.6 ? t('You are asking for a lot. Sweeten it.') : t('Not interested at that price.');
  return { ok: ratio >= 1, ratio, msg, inV, outV };
}
export function pickById(lg: League, id: number): DraftPick {
  const k = lg.picks.find((x) => x.id === id);
  if (!k) throw new RuleError(t('That pick no longer exists.'));
  return k;
}
export const DEADLINE = 9;
export const tradesOpen = (lg: League): boolean => !((lg.phase === 'REG' && lg.week > DEADLINE) || lg.phase === 'PO' || lg.phase === 'END');

const capDelta = (lg: League, out: number[], inn: number[]): number => {
  let d = 0;
  for (const id of out) d += deadOnTrade(getP(lg, id).ct, lg.season, isPostJune1(lg)).save;
  for (const id of inn) {
    const p = getP(lg, id);
    d -= p.ct ? capHit({ ct: stripBonus(p.ct) }, lg.season) : 0;
  }
  return d;
};
/** Rule checks shared by user proposals and AI offers. Throws a readable error. */
export function validateTrade(lg: League, ai: number, give: TradeSide, get: TradeSide): void {
  if (!tradesOpen(lg)) throw new RuleError(t('The trade deadline has passed.'));
  if (!give.players.length && !give.picks.length && !get.players.length && !get.picks.length) throw new RuleError(t('Add something to the trade first.'));
  for (const id of give.players) if (getP(lg, id).tid !== lg.user) throw new RuleError(t('{n} is not on your team anymore.', { n: nameOf(getP(lg, id)) }));
  for (const id of get.players) if (getP(lg, id).tid !== ai) throw new RuleError(t('{n} is not on their team anymore.', { n: nameOf(getP(lg, id)) }));
  for (const id of give.picks) if (pickById(lg, id).own !== lg.user || pickById(lg, id).pid) throw new RuleError(t('You no longer own that pick.'));
  for (const id of get.picks) if (pickById(lg, id).own !== ai || pickById(lg, id).pid) throw new RuleError(t('They no longer own that pick.'));
  for (const id of [...give.players, ...get.players]) if (getP(lg, id).st === 'P') throw new RuleError(t('Practice-squad players cannot be traded.'));
  const mine = capSheet(lg, lg.user).space + capDelta(lg, give.players, get.players);
  if (lg.set.capOn && mine < 0 && mine < capSheet(lg, lg.user).space) throw new RuleError(t('This trade would put you {m} over the cap.', { m: money(-mine) }));
  const theirs = capSheet(lg, ai).space + capDelta(lg, get.players, give.players);
  if (theirs < 0 && theirs < capSheet(lg, ai).space) throw new RuleError(t('The {t} cannot fit this under their cap.', { t: lg.teams[ai].name }));
  const n = activeRoster(lg, lg.user).length - give.players.length + get.players.length;
  if (n > rosterLimit(lg)) throw new RuleError(t('You would have {n} players. The limit is {l}.', { n, l: rosterLimit(lg) }));
}
function movePlayer(lg: League, p: Player, to: number): void {
  const from = lg.teams[p.tid];
  addDead(from, lg.season, deadOnTrade(p.ct, lg.season, isPostJune1(lg)));
  const ct = p.ct ? stripBonus(p.ct) : null;
  for (const f of p.friends ?? []) {
    const x = findP(lg, f);
    if (x && x.tid === from.tid) morale(x, -4);
  }
  const was = p.tradeReq;
  const st = p.st;
  joinTeam(lg, p, to);
  p.ct = ct;
  p.st = st === 'I' ? 'I' : 'A';
  p.mor = clamp(was ? Math.max(p.mor + 18, 68) : p.mor - 3, 1, 99);
}
const sideText = (lg: League, s: TradeSide): string => [...s.players.map((id) => `${getP(lg, id).pos} ${shortName(getP(lg, id))}`), ...s.picks.map((id) => pickName(lg, pickById(lg, id)))].join(', ') || t('nothing');

export function executeTrade(lg: League, ai: number, give: TradeSide, get: TradeSide, a = lg.user): void {
  const A = lg.teams[a];
  const B = lg.teams[ai];
  const txt = { a: A.abbr, b: B.abbr, x: sideText(lg, give), y: sideText(lg, get), ta: teamName(A), tb: teamName(B) };
  let net = 0;
  if (a === lg.user) {
    const e = evalTrade(lg, ai, give, get);
    net = Math.round(packageValue([...get.players.map((id) => playerValue(lg, getP(lg, id), A, 'in')), ...get.picks.map((id) => pickValue(lg, pickById(lg, id)))]) - packageValue([...give.players.map((id) => playerValue(lg, getP(lg, id), A, 'in')), ...give.picks.map((id) => pickValue(lg, pickById(lg, id)))]));
    // the GM remembers whether he came out ahead
    B.gm.mem = clamp(B.gm.mem + clamp((1 - e.ratio) * 0.25 + (net > 150 ? 0.05 : -0.01), -0.05, 0.15), -0.1, 0.4);
  }
  const big = [...give.players, ...get.players].some((id) => getP(lg, id).ovr >= 84) || [...give.picks, ...get.picks].some((id) => pickById(lg, id).r === 1);
  const ref = [...get.players, ...give.players][0];
  for (const id of give.players) movePlayer(lg, getP(lg, id), ai);
  for (const id of get.players) movePlayer(lg, getP(lg, id), a);
  for (const id of give.picks) pickById(lg, id).own = ai;
  for (const id of get.picks) pickById(lg, id).own = a;
  tx(lg, a, 'trade', 'Trade: {a} send {x} to {b} for {y}', txt, ref);
  tx(lg, ai, 'trade', 'Trade: {a} send {x} to {b} for {y}', txt, ref);
  news(lg, 'trade', 'Trade! {ta} send {x} to the {tb} for {y}', txt, { pid: ref, tid: a, big: big || a === lg.user });
  if (a === lg.user) {
    lg.coach.trades.push({ y: lg.season, w: lg.week, t: t('{x} to {b} for {y}', txt), net });
    lg.flags.trades = (lg.flags.trades ?? 0) + 1;
  }
  for (const tm of [A, B]) {
    if ((tm.tid !== lg.user || lg.set.autoPlay) && activeRoster(lg, tm.tid).length > rosterLimit(lg)) cutDown(lg, tm, rosterLimit(lg));
    syncDepth(lg, tm);
  }
  lg.offers = lg.offers.filter((o) => ![...o.give.players, ...o.get.players].some((id) => findP(lg, id)?.tid !== (o.give.players.includes(id) ? lg.user : o.from)) && ![...o.give.picks, ...o.get.picks].some((id) => lg.picks.find((k) => k.id === id)?.own !== (o.give.picks.includes(id) ? lg.user : o.from)));
}

/** Own assets of a team as small value-sorted lists used to balance deals. */
const tradablePicks = (lg: League, tid: number): DraftPick[] => lg.picks.filter((k) => k.own === tid && !k.pid && k.y <= lg.season + 3);

/** Finds the smallest set of picks (then players) from `tid` worth about `target`. */
export function buildReturn(lg: League, tid: number, target: number, viewer: Team, allowPlayers: boolean): TradeSide | null {
  const out: TradeSide = { players: [], picks: [] };
  const picks = tradablePicks(lg, tid).map((k) => ({ k, v: pickValue(lg, k, viewer) })).sort((a, b) => b.v - a.v);
  const vals: number[] = [];
  if (allowPlayers && chance(lg, 0.45)) {
    const nd = needs(lg, viewer.tid);
    const pl = activeRoster(lg, tid)
      .filter((p) => !p.untouch && p.ovr >= 66 && !(p.pos === 'QB' && p.ovr > 78))
      .map((p) => ({ p, v: playerValue(lg, p, viewer, 'in', nd) }))
      .filter((x) => x.v > target * 0.25 && x.v < target * 1.02 && nd[x.p.pos] > 0.8)
      .sort((a, b) => b.v - a.v);
    if (pl.length) {
      const c = pick(lg, pl.slice(0, 4));
      out.players.push(c.p.id);
      vals.push(c.v);
    }
  }
  for (const { k, v } of picks) {
    if (out.picks.length + out.players.length >= 4) break;
    if (packageValue([...vals, v]) <= target * 1.06) {
      out.picks.push(k.id);
      vals.push(v);
    }
    if (packageValue(vals) >= target * 0.97) break;
  }
  const got = packageValue(vals);
  if (got >= target * 0.9) return out;
  // one slightly bigger pick closes the gap
  const closer = picks.filter((x) => !out.picks.includes(x.k.id) && packageValue([...vals, x.v]) >= target * 0.97).sort((a, b) => a.v - b.v)[0];
  if (closer && packageValue([...vals, closer.v]) < target * 1.3) {
    out.picks.push(closer.k.id);
    return out;
  }
  return null;
}

/** "Shop this player": what the market would pay. */
export function shopPlayer(lg: League, pid: number): { tid: number; get: TradeSide }[] {
  const p = getP(lg, pid);
  const res: { tid: number; get: TradeSide; v: number }[] = [];
  for (const tm of lg.teams) {
    if (tm.tid === p.tid) continue;
    const nd = needs(lg, tm.tid);
    const v = playerValue(lg, p, tm, 'in', nd);
    if (v < 8 || nd[p.pos] < 0.35) continue;
    const tough = [0.95, 0.86, 0.8, 0.72][lg.set.diff];
    const get = buildReturn(lg, tm.tid, v * tough, lg.teams[p.tid], nd[p.pos] > 0.9);
    if (!get) continue;
    try {
      validateTrade(lg, tm.tid, { players: [pid], picks: [] }, get);
    } catch {
      continue;
    }
    if (!evalTrade(lg, tm.tid, { players: [pid], picks: [] }, get).ok) continue;
    res.push({ tid: tm.tid, get, v });
  }
  return res.sort((a, b) => b.v - a.v).slice(0, 5);
}
/** "What would you want for X?" — asks an AI team to name its price. */
export function priceFor(lg: League, pid: number): TradeSide | null {
  const p = getP(lg, pid);
  const tm = lg.teams[p.tid];
  const want = playerValue(lg, p, tm, 'out');
  for (const f of [1.12, 1.22, 1.35, 1.5]) {
    const side = buildReturn(lg, lg.user, want * f, tm, f > 1.2);
    if (side && evalTrade(lg, tm.tid, side, { players: [pid], picks: [] }).ok) return side;
  }
  return null;
}

/** AI clubs call the user. */
export function maybeOffer(lg: League, p0: number): void {
  if (!tradesOpen(lg) || !chance(lg, p0) || lg.offers.length >= 4) return;
  const me = userTeam(lg);
  const tm = pick(lg, lg.teams.filter((x) => x.tid !== lg.user));
  const nd = needs(lg, tm.tid);
  const pool = activeRoster(lg, lg.user).filter((p) => !p.untouch && p.ovr >= 72 && p.ct && !(p.pos === 'QB' && me.depth.QB?.[0] === p.id && p.ovr >= 78));
  if (!pool.length) return;
  const tgt = pool.map((p) => ({ p, s: nd[p.pos] * 2 + (p.block ? 3 : 0) + (p.tradeReq ? 2 : 0) + (p.ovr - 72) * 0.05 + rand(lg) * 2 })).sort((a, b) => b.s - a.s)[0].p;
  const give: TradeSide = { players: [tgt.id], picks: [] };
  const v = playerValue(lg, tgt, tm, 'in', nd) * clamp(gauss(lg, 0.88, 0.1), 0.65, 1.02);
  const get = buildReturn(lg, tm.tid, v, me, true);
  if (!get) return;
  try {
    validateTrade(lg, tm.tid, give, get);
  } catch {
    return;
  }
  if (!evalTrade(lg, tm.tid, give, get).ok) return;
  postOffer(lg, tm, give, get, t('We like {n}. Interested?', { n: nameOf(tgt) }));
}
export function postOffer(lg: League, tm: Team, give: TradeSide, get: TradeSide, msg: string): TradeOffer {
  const o: TradeOffer = { id: lg.nextId++, from: tm.tid, give, get, y: lg.season, w: lg.week, msg, until: lg.tick + 2 };
  lg.offers.push(o);
  mail(lg, `${tm.gm.name} (${tm.abbr} ${t('GM')})`, 'gm', t('Trade offer from the {t}', { t: tm.name }), `${msg} ${t('You send: {x}. You get: {y}.', { x: sideText(lg, give), y: sideText(lg, get) })}`, { link: 'trade-offers' });
  return o;
}

/** Occasional trades between AI clubs so the league feels alive. */
export function aiTrades(lg: League, p0: number): void {
  if (!tradesOpen(lg) || !chance(lg, p0)) return;
  const sellers = shuffle(lg, lg.teams.filter((x) => x.tid !== lg.user && x.strat !== 'win'));
  const buyers = shuffle(lg, lg.teams.filter((x) => x.tid !== lg.user && x.strat !== 'rebuild'));
  for (const s of sellers.slice(0, 5)) {
    const nS = needs(lg, s.tid);
    const list = activeRoster(lg, s.tid).filter((p) => p.ovr >= 74 && p.ovr <= 91 && p.ct && p.ct.kind !== 'tag' && nS[p.pos] < 1.3 && !(p.pos === 'QB' && s.depth.QB?.[0] === p.id) && (ageOf(lg, p) >= 27 || p.tradeReq));
    if (!list.length) continue;
    const p = pick(lg, list);
    for (const b of buyers.slice(0, 8)) {
      if (b.tid === s.tid) continue;
      const nB = needs(lg, b.tid);
      if (nB[p.pos] < 0.75) continue;
      const hit = p.ct ? capHit({ ct: stripBonus(p.ct) }, lg.season) : 0;
      if (capSheet(lg, b.tid).space < hit + 2500) continue;
      if (deadOnTrade(p.ct, lg.season, isPostJune1(lg)).save + capSheet(lg, s.tid).space < 500) continue;
      const side = buildReturn(lg, b.tid, playerValue(lg, p, s, 'out', nS) * 0.95, s, false);
      if (!side || packageValue(side.picks.map((id) => pickValue(lg, pickById(lg, id), b))) > playerValue(lg, p, b, 'in', nB) * 1.15) continue;
      executeTrade(lg, b.tid, { players: [p.id], picks: [] }, side, s.tid);
      return;
    }
  }
}
export const tradeLabel = (lg: League, s: TradeSide): string => sideText(lg, s);
export const roundName = (r: number): string => ordinal(r);
export const teamAssets = (lg: League, tid: number): { players: Player[]; picks: DraftPick[] } => ({ players: allOf(lg, tid).filter((p) => p.st !== 'P').sort((a, b) => b.ovr - a.ovr), picks: tradablePicks(lg, tid) });
export const posValue = (p: Player): number => POS[p.pos].value;
