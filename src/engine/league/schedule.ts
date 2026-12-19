/**
 * Schedule generator following the real formula:
 *  6 division games, 4 vs a rotating division of the same conference, 4 vs a rotating division of the other conference,
 *  2 vs same-place finishers of the remaining same-conference divisions, and a 17th game vs a same-place cross-conference team.
 * Games are placed into 18 weeks by repeatedly extracting perfect matchings from the opponent graph.
 */
import type { Game, GameSlot } from '../types';
import { chance, pick, rand, shuffle, type RngHost } from '../rng';

export interface SchedTeam { tid: number; conf: number; div: number; lastFinish: number; elo?: number }
export interface Matchup { h: number; a: number }

const INTRA = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];

export function matchups(teams: SchedTeam[], y: number): Matchup[] {
  const out: Matchup[] = [];
  // within a division teams are ordered by last year's finish, so index == place
  const div = (c: number, d: number): SchedTeam[] => teams.filter((t) => t.conf === c && t.div === d).sort((a, b) => a.lastFinish - b.lastFinish || a.tid - b.tid);
  const flip = y % 2;
  for (let c = 0; c < 2; c++) {
    for (let d = 0; d < 4; d++) {
      const l = div(c, d);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) out.push({ h: l[i].tid, a: l[j].tid });
    }
    const pairs = INTRA[y % 3];
    for (const [d1, d2] of pairs) cross(div(c, d1), div(c, d2), flip, out);
    // the remaining same-conference division graph is a 4-cycle: orient it so everyone gets one home and one away game
    const [[p, q], [r, s]] = pairs;
    const cyc = [p, r, q, s];
    for (let i = 0; i < 4; i++) {
      const A = div(c, cyc[i]);
      const B = div(c, cyc[(i + 1) % 4]);
      for (let k = 0; k < 4; k++) out.push(flip ? { h: A[k].tid, a: B[k].tid } : { h: B[k].tid, a: A[k].tid });
    }
  }
  for (let d = 0; d < 4; d++) {
    cross(div(0, d), div(1, (d + y) % 4), flip, out);
    const A = div(0, d);
    const N = div(1, (d + y + 2) % 4); // two years removed from the cross-conference rotation
    for (let k = 0; k < 4; k++) out.push(flip ? { h: A[k].tid, a: N[k].tid } : { h: N[k].tid, a: A[k].tid });
  }
  return out;
}
function cross(A: SchedTeam[], B: SchedTeam[], flip: number, out: Matchup[]): void {
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) out.push((i + j + flip) % 2 ? { h: A[i].tid, a: B[j].tid } : { h: B[j].tid, a: A[i].tid });
}

/** Randomised perfect matching on the remaining edges (most-constrained vertex first, with backtracking). */
function perfectMatching(h: RngHost, n: number, edges: { u: number; v: number; id: number }[], limit = 4000): number[] | null {
  const adj: { to: number; id: number }[][] = Array.from({ length: n }, () => []);
  for (const e of edges) {
    adj[e.u].push({ to: e.v, id: e.id });
    adj[e.v].push({ to: e.u, id: e.id });
  }
  for (const l of adj) shuffle(h, l);
  const used = new Array<boolean>(n).fill(false);
  const chosen: number[] = [];
  let steps = 0;
  const rec = (left: number): boolean => {
    if (left === 0) return true;
    if (++steps > limit) return false;
    let best = -1;
    let bc = 99;
    for (let v = 0; v < n; v++) {
      if (used[v]) continue;
      let c = 0;
      for (const e of adj[v]) if (!used[e.to]) c++;
      if (c < bc) {
        bc = c;
        best = v;
      }
    }
    if (bc === 0) return false;
    used[best] = true;
    for (const e of adj[best]) {
      if (used[e.to]) continue;
      used[e.to] = true;
      chosen.push(e.id);
      if (rec(left - 2)) return true;
      chosen.pop();
      used[e.to] = false;
      if (steps > limit) break;
    }
    used[best] = false;
    return false;
  };
  return rec(n) ? chosen : null;
}

export function generateSchedule(h: RngHost, teams: SchedTeam[], y: number, firstGid: number): Game[] {
  const ms = matchups(teams, y);
  const divOf = new Map(teams.map((t) => [t.tid, t.conf * 4 + t.div]));
  const n = 32;
  for (let attempt = 0; attempt < 400; attempt++) {
    const byes = shuffle(h, Array.from({ length: n }, (_, i) => i));
    let edges = ms.map((m, id) => ({ u: m.h, v: m.a, id }));
    const weeks: number[][] = [];
    const take = (pool: typeof edges): boolean => {
      const m = perfectMatching(h, n, pool);
      if (!m) return false;
      const s = new Set(m);
      edges = edges.filter((e) => !s.has(e.id));
      weeks.push(m);
      return true;
    };
    let ok = take(edges.filter((e) => divOf.get(e.u) === divOf.get(e.v))); // week 18: division games only
    for (let i = 0; i < 7 && ok; i++) ok = take(edges);
    if (!ok) continue;
    // the ten bye weeks (5-14): 16 dummy "bye" edges join the pool
    for (let i = 0; i < 16; i++) edges.push({ u: byes[i * 2], v: byes[i * 2 + 1], id: -1 - i });
    for (let i = 0; i < 10 && ok; i++) ok = take(edges);
    if (!ok) continue;
    const label = (perm: number[]): number[][] => {
      const o: number[][] = [];
      perm.forEach((w, i) => (o[w] = weeks[i]));
      return o;
    };
    for (let k = 0; k < 60; k++) {
      const perm = [17, ...shuffle(h, [0, 1, 2, 3, 14, 15, 16]), ...shuffle(h, [4, 5, 6, 7, 8, 9, 10, 11, 12, 13])];
      const byWeek = label(perm);
      let bad = 0;
      for (let w = 1; w < 18; w++) {
        const prev = new Set(byWeek[w - 1].filter((i) => i >= 0).map((i) => pairKey(ms[i])));
        for (const i of byWeek[w]) if (i >= 0 && prev.has(pairKey(ms[i]))) bad++;
      }
      if (bad > (k < 40 ? 0 : 2)) continue;
      let gid = firstGid;
      const games: Game[] = [];
      byWeek.forEach((ids, w) => {
        const list = ids.filter((i) => i >= 0).map((i) => ({ gid: gid++, y, wk: w + 1, h: ms[i].h, a: ms[i].a, slot: 'early' as GameSlot, day: 'Sun', wx: null, res: null }));
        assignSlots(h, list, w + 1, teams);
        games.push(...list);
      });
      return games;
    }
  }
  throw new Error('schedule generation failed');
}
const pairKey = (m: Matchup): string => (m.h < m.a ? `${m.h}-${m.a}` : `${m.a}-${m.h}`);

function assignSlots(h: RngHost, list: Game[], wk: number, teams: SchedTeam[]): void {
  const elo = new Map(teams.map((t) => [t.tid, t.elo ?? 1500]));
  const order = [...list].sort((a, b) => elo.get(b.h)! + elo.get(b.a)! - elo.get(a.h)! - elo.get(a.a)! + (rand(h) - 0.5) * 260);
  const set = (g: Game | undefined, slot: GameSlot, day: string): void => {
    if (!g) return;
    g.slot = slot;
    g.day = day;
  };
  let i = 0;
  if (wk === 18) {
    set(order[i++], 'snf', 'Sun');
  } else {
    set(order[i++], 'snf', 'Sun');
    set(order[i++], 'mnf', 'Mon');
    set(order[i++], 'tnf', 'Thu');
    if (wk === 12) for (let k = 0; k < 3; k++) set(order[i++], 'hol', 'Thu');
    if (wk === 16) for (let k = 0; k < 2; k++) set(order[i++], 'hol', 'Fri');
    if (wk >= 4 && wk <= 10 && chance(h, 0.6)) set(order[order.length - 1], 'intl', 'Sun');
  }
  const rest = order.slice(i).filter((g) => g.slot === 'early');
  for (let k = 0; k < Math.min(4, rest.length); k++) set(pick(h, rest), 'late', 'Sun');
}

/** Three preseason weeks: random opponents, no repeats, no division rivals. */
export function preseason(h: RngHost, teams: SchedTeam[], y: number, firstGid: number): Game[] {
  const out: Game[] = [];
  const used = new Set<string>();
  const homes = new Map<number, number>();
  let gid = firstGid;
  for (let w = -3; w <= -1; w++) {
    const pool: { u: number; v: number; id: number }[] = [];
    const ms: Matchup[] = [];
    for (const a of teams)
      for (const b of teams)
        if (a.tid < b.tid && !(a.conf === b.conf && a.div === b.div) && !used.has(`${a.tid}-${b.tid}`)) {
          pool.push({ u: a.tid, v: b.tid, id: ms.length });
          ms.push({ h: a.tid, a: b.tid });
        }
    const m = perfectMatching(h, 32, pool)!;
    for (const id of m) {
      const { h: x, a: z } = ms[id];
      used.add(`${x}-${z}`);
      const hx = homes.get(x) ?? 0;
      const hz = homes.get(z) ?? 0;
      const homeFirst = hx < hz || (hx === hz && chance(h, 0.5));
      const [home, away] = homeFirst ? [x, z] : [z, x];
      homes.set(home, (homes.get(home) ?? 0) + 1);
      out.push({ gid: gid++, y, wk: w, h: home, a: away, slot: 'early', day: 'Sat', wx: null, res: null });
    }
  }
  return out;
}
