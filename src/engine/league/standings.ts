/** Standings, NFL tiebreakers and playoff seeding / bracket generation. */
import type { Game, League } from '../types';
import { hashSeed } from '../rng';

export interface STeam { tid: number; conf: number; div: number }
interface Rec { w: number; l: number; t: number }
export interface Row extends STeam { w: number; l: number; t: number; pf: number; pa: number; pct: number; dw: number; dl: number; dt: number; cw: number; cl: number; ct: number; hw: number; hl: number; ht: number; aw: number; al: number; at: number; streak: string; last5: string }

const pct = (r: Rec): number => (r.w + r.l + r.t ? (r.w + r.t / 2) / (r.w + r.l + r.t) : 0);
const add = (r: Rec, d: number): void => {
  if (d > 0) r.w++;
  else if (d < 0) r.l++;
  else r.t++;
};

export class Table {
  rows: Map<number, Row> = new Map();
  vs: Map<number, { opp: number; d: number }[]> = new Map();
  private salt: number;
  constructor(public teams: STeam[], games: Game[], salt = 0) {
    this.salt = salt;
    for (const t of teams) {
      this.rows.set(t.tid, { tid: t.tid, conf: t.conf, div: t.div, w: 0, l: 0, t: 0, pf: 0, pa: 0, pct: 0, dw: 0, dl: 0, dt: 0, cw: 0, cl: 0, ct: 0, hw: 0, hl: 0, ht: 0, aw: 0, al: 0, at: 0, streak: '', last5: '' });
      this.vs.set(t.tid, []);
    }
    for (const g of games) {
      if (!g.res || g.wk < 1 || g.wk > 18) continue;
      const [as, hs] = g.res.s;
      this.one(g.h, g.a, hs, as, true);
      this.one(g.a, g.h, as, hs, false);
    }
    for (const r of this.rows.values()) {
      r.pct = pct(r);
      const l = this.vs.get(r.tid)!;
      const c = (d: number): string => (d > 0 ? 'W' : d < 0 ? 'L' : 'T');
      if (l.length) {
        const last = c(l[l.length - 1].d);
        let n = 0;
        for (let i = l.length - 1; i >= 0 && c(l[i].d) === last; i--) n++;
        r.streak = last + n;
        const five = l.slice(-5).map((x) => c(x.d));
        r.last5 = `${five.filter((x) => x === 'W').length}-${five.filter((x) => x === 'L').length}`;
      }
    }
  }
  private one(me: number, opp: number, pf: number, pa: number, home: boolean): void {
    const r = this.rows.get(me)!;
    const o = this.rows.get(opp)!;
    const d = pf - pa;
    const bump = (a: 'w' | 'dw' | 'cw' | 'hw' | 'aw', b: 'l' | 'dl' | 'cl' | 'hl' | 'al', c: 't' | 'dt' | 'ct' | 'ht' | 'at'): void => {
      if (d > 0) r[a]++;
      else if (d < 0) r[b]++;
      else r[c]++;
    };
    r.pf += pf;
    r.pa += pa;
    bump('w', 'l', 't');
    if (r.conf === o.conf) bump('cw', 'cl', 'ct');
    if (r.conf === o.conf && r.div === o.div) bump('dw', 'dl', 'dt');
    if (home) bump('hw', 'hl', 'ht');
    else bump('aw', 'al', 'at');
    this.vs.get(me)!.push({ opp, d });
  }
  h2h(tid: number, group: number[]): { pct: number; n: number; sweep: number } {
    const r: Rec = { w: 0, l: 0, t: 0 };
    const beat = new Map<number, number>();
    for (const g of this.vs.get(tid)!) {
      if (g.opp === tid || !group.includes(g.opp)) continue;
      add(r, g.d);
      beat.set(g.opp, (beat.get(g.opp) ?? 0) + Math.sign(g.d));
    }
    const n = r.w + r.l + r.t;
    const all = group.filter((x) => x !== tid);
    const sweep = all.every((x) => (beat.get(x) ?? 0) > 0) ? 1 : all.every((x) => (beat.get(x) ?? 0) < 0) ? -1 : 0;
    return { pct: pct(r), n, sweep };
  }
  common(tid: number, group: number[]): { pct: number; n: number } {
    let opps = new Set(this.vs.get(group[0])!.map((g) => g.opp));
    for (const x of group.slice(1)) {
      const s = new Set(this.vs.get(x)!.map((g) => g.opp));
      opps = new Set([...opps].filter((o) => s.has(o)));
    }
    const r: Rec = { w: 0, l: 0, t: 0 };
    for (const g of this.vs.get(tid)!) if (opps.has(g.opp)) add(r, g.d);
    return { pct: pct(r), n: r.w + r.l + r.t };
  }
  sov(tid: number): number {
    const r: Rec = { w: 0, l: 0, t: 0 };
    for (const g of this.vs.get(tid)!)
      if (g.d > 0) {
        const o = this.rows.get(g.opp)!;
        r.w += o.w;
        r.l += o.l;
        r.t += o.t;
      }
    return pct(r);
  }
  sos(tid: number): number {
    const r: Rec = { w: 0, l: 0, t: 0 };
    for (const g of this.vs.get(tid)!) {
      const o = this.rows.get(g.opp)!;
      r.w += o.w;
      r.l += o.l;
      r.t += o.t;
    }
    return pct(r);
  }
  private coin(tid: number): number {
    return hashSeed('coin', this.salt, tid);
  }

  /** Orders teams that are tied on win percentage. The best subset at the first separating step goes first, then rules restart. */
  breakTie(group: number[], kind: 'div' | 'conf'): number[] {
    if (group.length < 2) return group;
    const conf = (x: number): number => {
      const r = this.rows.get(x)!;
      return pct({ w: r.cw, l: r.cl, t: r.ct });
    };
    const divp = (x: number): number => {
      const r = this.rows.get(x)!;
      return pct({ w: r.dw, l: r.dl, t: r.dt });
    };
    const enough = group.every((x) => this.common(x, group).n >= (kind === 'conf' ? 4 : 1));
    const played = group.every((x) => this.h2h(x, group).n > 0);
    const steps: ((x: number) => number)[] = [];
    if (kind === 'div') {
      if (played) steps.push((x) => this.h2h(x, group).pct);
      steps.push(divp);
      if (enough) steps.push((x) => this.common(x, group).pct);
      steps.push(conf);
    } else {
      if (group.length === 2 && played) steps.push((x) => this.h2h(x, group).pct);
      else if (group.length > 2) steps.push((x) => this.h2h(x, group).sweep);
      steps.push(conf);
      if (enough) steps.push((x) => this.common(x, group).pct);
    }
    steps.push((x) => this.sov(x), (x) => this.sos(x), (x) => this.coin(x));
    for (const f of steps) {
      const v = new Map(group.map((x) => [x, f(x)]));
      const best = Math.max(...v.values());
      const top = group.filter((x) => v.get(x)! >= best - 1e-9);
      if (top.length < group.length) {
        const rest = group.filter((x) => !top.includes(x));
        return [...this.breakTie(top, kind), ...this.breakTie(rest, kind)];
      }
    }
    return group;
  }
  private order(tids: number[], kind: 'div' | 'conf'): number[] {
    const s = [...tids].sort((a, b) => this.rows.get(b)!.pct - this.rows.get(a)!.pct);
    const out: number[] = [];
    for (let i = 0; i < s.length; ) {
      let j = i;
      while (j < s.length && Math.abs(this.rows.get(s[j])!.pct - this.rows.get(s[i])!.pct) < 1e-9) j++;
      const g = s.slice(i, j);
      out.push(...(kind === 'div' || g.length < 2 ? this.breakTie(g, kind) : this.confOrder(g)));
      i = j;
    }
    return out;
  }
  /** Wild-card rule: only the best team of each division is compared at a time. */
  private confOrder(g: number[]): number[] {
    const left = [...g];
    const out: number[] = [];
    while (left.length) {
      const reps = new Map<number, number[]>();
      for (const x of left) {
        const d = this.rows.get(x)!.div;
        if (!reps.has(d)) reps.set(d, []);
        reps.get(d)!.push(x);
      }
      const heads = [...reps.values()].map((l) => this.breakTie(l, 'div')[0]);
      const best = this.breakTie(heads, heads.length === 1 ? 'div' : 'conf')[0];
      out.push(best);
      left.splice(left.indexOf(best), 1);
    }
    return out;
  }
  division(conf: number, div: number): number[] {
    return this.order(this.teams.filter((t) => t.conf === conf && t.div === div).map((t) => t.tid), 'div');
  }
  /** All 16 teams of a conference in seed order: 4 division winners, then everybody else. */
  seeds(conf: number): number[] {
    const winners = [0, 1, 2, 3].map((d) => this.division(conf, d)[0]);
    const others = this.teams.filter((t) => t.conf === conf && !winners.includes(t.tid)).map((t) => t.tid);
    return [...this.order(winners, 'conf'), ...this.order(others, 'conf')];
  }
}

const cache = new WeakMap<Game[], { key: string; t: Table }>();
export function table(lg: League): Table {
  const done = lg.games.reduce((n, g) => n + (g.res && g.wk > 0 ? g.gid : 0), 0);
  const key = `${lg.season}:${done}`;
  const c = cache.get(lg.games);
  if (c && c.key === key) return c.t;
  const t = new Table(lg.teams, lg.games, lg.seed + lg.season);
  cache.set(lg.games, { key, t });
  return t;
}

/** Bracket for playoff week wk (19 wild card, 20 divisional, 21 conference, 22 Super Bowl). seeds[conf] = 7 tids. */
export function playoffRound(seeds: [number[], number[]], wk: number, prev: Game[], y: number, firstGid: number): Game[] {
  const mk = (h: number, a: number, i: number, slot: Game['slot'] = 'late'): Game => ({ gid: firstGid + i, y, wk, h, a, slot, day: wk === 19 || wk === 20 ? (i % 2 ? 'Sun' : 'Sat') : 'Sun', wx: null, res: null, ...(wk === 22 ? { neutral: true } : {}) });
  const winners = (w: number): number[] => prev.filter((g) => g.wk === w && g.res).map((g) => (g.res!.s[1] > g.res!.s[0] ? g.h : g.a));
  if (wk === 19) return seeds.flatMap((s, c) => [[1, 6], [2, 5], [3, 4]].map(([h, a], i) => mk(s[h], s[a], c * 3 + i, i === 0 ? 'snf' : 'late')));
  if (wk === 20) {
    const w = winners(19);
    return seeds.flatMap((s, c) => {
      const alive = s.filter((x, i) => i === 0 || w.includes(x));
      return [mk(alive[0], alive[3], c * 2), mk(alive[1], alive[2], c * 2 + 1, 'snf')];
    });
  }
  if (wk === 21) {
    const w = winners(20);
    return seeds.map((s, c) => {
      const alive = s.filter((x) => w.includes(x));
      return mk(alive[0], alive[1], c, c ? 'snf' : 'late');
    });
  }
  const w = winners(21);
  const afc = seeds[0].find((x) => w.includes(x))!;
  const nfc = seeds[1].find((x) => w.includes(x))!;
  return [y % 2 ? mk(afc, nfc, 0, 'snf') : mk(nfc, afc, 0, 'snf')];
}
