import { describe, expect, it } from 'vitest';
import { gauss, rand, weighted } from '../../src/engine/rng';
import { createLeague } from '../../src/engine/league/create';
import { generateSchedule, matchups, preseason } from '../../src/engine/league/schedule';
import { Table, playoffRound } from '../../src/engine/league/standings';
import { POS, POSITIONS, calcOvr, ATTRS } from '../../src/engine/players/positions';
import { depthProblems } from '../../src/engine/league/depth';
import { audit } from '../../src/engine/soak';
import { RAW_PLAYERS, RAW_TEAMS } from '../../src/engine/data';
import type { Game, Ratings } from '../../src/engine/types';
import { existsSync } from 'node:fs';
import { make } from './helpers';

describe('rng', () => {
  it('is deterministic per seed', () => {
    const run = (s: number): number[] => { const h = { rng: s }; return Array.from({ length: 50 }, () => rand(h)); };
    expect(run(5)).toEqual(run(5));
    expect(run(5)).not.toEqual(run(6));
    for (const x of run(9)) expect(x >= 0 && x < 1).toBe(true);
  });
  it('gauss and weighted behave', () => {
    const h = { rng: 1 };
    const l = Array.from({ length: 4000 }, () => gauss(h, 10, 2));
    expect(l.reduce((a, b) => a + b, 0) / l.length).toBeCloseTo(10, 0);
    const n = Array.from({ length: 2000 }, () => weighted(h, ['a', 'b'], (x) => (x === 'a' ? 3 : 1))).filter((x) => x === 'a').length;
    expect(n / 2000).toBeGreaterThan(0.7);
    expect(n / 2000).toBeLessThan(0.8);
  });
  it('same seed gives the same league', () => {
    expect(JSON.stringify(createLeague({ user: 3, coach: 'A', seed: 11 }))).toBe(JSON.stringify(createLeague({ user: 3, coach: 'A', seed: 11 })));
  });
});

describe('real data import', () => {
  const lg = make();
  it('has 32 teams with logos, stadiums and 2x4x4 alignment', () => {
    expect(RAW_TEAMS).toHaveLength(32);
    for (const c of [0, 1]) for (const d of [0, 1, 2, 3]) expect(RAW_TEAMS.filter((t) => t.conf === c && t.div === d)).toHaveLength(4);
    for (const t of RAW_TEAMS) expect(existsSync(`public/logos/${t.abbr}.png`)).toBe(true);
  });
  it('every team has a legal, complete roster', () => {
    expect(audit(lg)).toEqual([]);
    for (const tm of lg.teams) {
      expect(depthProblems(lg, tm), tm.abbr).toEqual([]);
      const n = lg.players.filter((p) => p.tid === tm.tid && p.st === 'A').length;
      expect(n).toBeGreaterThanOrEqual(50);
      expect(n).toBeLessThanOrEqual(53);
    }
  });
  it('rating distribution looks like a modern football game', () => {
    const o = RAW_PLAYERS.map((p) => p.o);
    const n95 = o.filter((x) => x >= 95).length;
    expect(n95).toBeGreaterThanOrEqual(5);
    expect(n95).toBeLessThanOrEqual(30);
    const starters = lg.teams.flatMap((tm) => (['QB', 'WR', 'LT', 'DE', 'LB', 'CB'] as const).map((s) => lg.players.find((p) => p.id === tm.depth[s][0])!.ovr));
    const inRange = starters.filter((x) => x >= 70 && x <= 93).length / starters.length;
    expect(inRange).toBeGreaterThan(0.85);
  });
});

describe('overall formula', () => {
  it('weights use known attributes and stay within bounds', () => {
    for (const pos of POSITIONS) {
      const r = Object.fromEntries(ATTRS.map((a) => [a, 70])) as Ratings;
      expect(calcOvr(pos, r)).toBe(70);
      for (const k in POS[pos].w) {
        expect(ATTRS).toContain(k);
        expect(calcOvr(pos, { ...r, [k]: 99 })).toBeGreaterThanOrEqual(70);
      }
    }
  });
});

describe('schedule', () => {
  const teams = createLeague({ user: 0, coach: 'x', seed: 2 }).teams;
  for (const y of [2027, 2028, 2029, 2030]) {
    it(`follows the NFL formula in ${y}`, () => {
      const m = matchups(teams, y);
      expect(m).toHaveLength(272);
      const g = generateSchedule({ rng: y }, teams, y, 1);
      expect(g).toHaveLength(272);
      const nine = [new Set<number>(), new Set<number>()];
      for (const t of teams) {
        const mine = g.filter((x) => x.h === t.tid || x.a === t.tid);
        expect(mine).toHaveLength(17);
        expect(new Set(mine.map((x) => x.wk)).size).toBe(17);
        const opp = mine.map((x) => teams[x.h === t.tid ? x.a : x.h]);
        expect(opp.filter((o) => o.conf === t.conf && o.div === t.div)).toHaveLength(6);
        expect(opp.filter((o) => o.conf !== t.conf)).toHaveLength(5);
        const home = mine.filter((x) => x.h === t.tid).length;
        expect([8, 9]).toContain(home);
        nine[t.conf].add(home);
      }
      expect(nine[0].size).toBe(1);
      expect(nine[1].size).toBe(1);
      for (const x of g) expect(x.wk >= 1 && x.wk <= 18).toBe(true);
    });
  }
  it('preseason gives everybody three games', () => {
    const g = preseason({ rng: 3 }, teams, 2027, 500);
    for (const t of teams) expect(g.filter((x) => x.h === t.tid || x.a === t.tid)).toHaveLength(3);
  });
  it('the real 2026 schedule is complete', () => {
    const lg = createLeague({ user: 0, coach: 'x', seed: 2 });
    for (const t of lg.teams) expect(lg.games.filter((x) => x.h === t.tid || x.a === t.tid)).toHaveLength(17);
  });
});

const G = (gid: number, a: number, h: number, as: number, hs: number, wk = 1): Game => ({ gid, y: 2026, wk, h, a, slot: 'early', day: 'Sun', wx: null, res: { s: [as, hs] } as Game['res'] });
describe('standings', () => {
  const teams = Array.from({ length: 32 }, (_, tid) => ({ tid, conf: tid < 16 ? 0 : 1, div: Math.floor((tid % 16) / 4) }));
  it('head-to-head decides a two-team division tie', () => {
    const t = new Table(teams, [G(1, 0, 1, 10, 20), G(2, 0, 8, 20, 10, 2), G(3, 1, 9, 3, 20, 2)]);
    expect(t.rows.get(0)!.pct).toBe(0.5);
    expect(t.rows.get(1)!.pct).toBe(0.5);
    const d = t.division(0, 0);
    expect(d.indexOf(1)).toBeLessThan(d.indexOf(0));
  });
  it('division record breaks the tie when head-to-head is split', () => {
    const t = new Table(teams, [G(1, 0, 1, 10, 20), G(2, 1, 0, 10, 20, 2), G(3, 2, 0, 0, 7, 3), G(4, 2, 1, 7, 0, 3), G(5, 0, 8, 0, 7, 4), G(6, 1, 9, 7, 0, 4)]);
    expect(t.division(0, 0).indexOf(0)).toBeLessThan(t.division(0, 0).indexOf(1));
  });
  it('seeds put division winners first and the bracket reseeds', () => {
    const lg = createLeague({ user: 0, coach: 'x', seed: 4 });
    const t = new Table(lg.teams, []);
    for (const c of [0, 1]) {
      const s = t.seeds(c);
      expect(new Set(s).size).toBe(16);
      expect(new Set(s.slice(0, 4).map((x) => lg.teams[x].div)).size).toBe(4);
    }
    const seeds: [number[], number[]] = [t.seeds(0).slice(0, 7), t.seeds(1).slice(0, 7)];
    const w1 = playoffRound(seeds, 19, [], 2026, 300);
    expect(w1).toHaveLength(6);
    expect(w1.flatMap((g) => [g.h, g.a])).not.toContain(seeds[0][0]);
    // all road teams win: the top seed must face the lowest remaining seed
    for (const g of w1) g.res = { s: [20, 10] } as Game['res'];
    const w2 = playoffRound(seeds, 20, w1, 2026, 310);
    expect(w2).toHaveLength(4);
    expect(w2.find((g) => g.h === seeds[0][0])!.a).toBe(seeds[0][6]);
    for (const g of w2) g.res = { s: [10, 20] } as Game['res'];
    const w3 = playoffRound(seeds, 21, [...w1, ...w2], 2026, 320);
    expect(w3).toHaveLength(2);
    for (const g of w3) g.res = { s: [10, 20] } as Game['res'];
    const sb = playoffRound(seeds, 22, [...w1, ...w2, ...w3], 2026, 330);
    expect(sb).toHaveLength(1);
    expect(sb[0].neutral).toBe(true);
  });
});
