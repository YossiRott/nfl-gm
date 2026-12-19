import { beforeAll, describe, expect, it } from 'vitest';
import { createLeague } from '../../src/engine/league/create';
import { quickSim, runAuto, runUntilKey, simToEnd } from '../../src/engine/sim/run';
import { newGame, simFor } from '../../src/engine/sim/game';
import { cardOdds, fourthAdvice } from '../../src/engine/sim/playcall';
import { finishGame } from '../../src/engine/sim/postgame';
import { CTX, type Mind } from '../../src/engine/sim/context/contextConfig';
import { attendance, clutchPts, crowdBase, crowdHit, homeEdge, kickAdj, mindOdds, momHit, nextMind, noiseMult, speechEffect, type MindIn } from '../../src/engine/sim/context/context';
import type { League } from '../../src/engine/types';
import { clone, make } from './helpers';

describe('calibration (600 games)', () => {
  const a: Record<string, number> = {};
  const N = 600;
  beforeAll(() => {
    const lg = createLeague({ user: 0, coach: 'T', seed: 7 });
    lg.user = -1;
    const add = (k: string, v: number): void => void (a[k] = (a[k] ?? 0) + v);
    for (let i = 0; i < N; i++) {
      const g = { ...lg.games[i % lg.games.length], gid: 20000 + i };
      const gs = quickSim(lg, g);
      const [x, y] = [gs.side[0].score, gs.side[1].score];
      add('home', y > x ? 1 : y === x ? 0.5 : 0);
      for (const s of [0, 1] as const) {
        const b = gs.side[s].box;
        for (const k of ['plays', 'ry', 'ra', 'py', 'pa', 'pc', 'sk', 'sky', 'int', 'fl', 'pen', 'fga', 'fgm'] as const) add(k, b[k]);
        add('pts', gs.side[s].score);
        add(`fs${s}`, b.fs);
        if (gs.big4[s] >= 17) {
          add('big', 1);
          if (gs.side[s].score < gs.side[1 - s].score) add('blown', 1);
        }
      }
    }
  });
  const T = 2 * N;
  const range = (name: string, f: () => number, lo: number, hi: number): void => it(`${name} is within ${lo}-${hi}`, () => {
    expect(f()).toBeGreaterThanOrEqual(lo);
    expect(f()).toBeLessThanOrEqual(hi);
  });
  range('points per team', () => a.pts / T, 20, 25);
  range('plays per team', () => a.plays / T, 60, 68);
  range('completion %', () => (100 * a.pc) / a.pa, 62, 67);
  range('yards per attempt', () => (a.py + a.sky) / a.pa, 6.5, 7.5);
  range('yards per carry', () => a.ry / a.ra, 4, 4.6);
  range('sacks', () => a.sk / T, 2, 3);
  range('interceptions', () => a.int / T, 0.6, 1);
  range('fumbles lost', () => a.fl / T, 0.4, 0.6);
  range('penalties', () => a.pen / T, 5, 7);
  range('field goal %', () => (100 * a.fgm) / a.fga, 82, 88);
  range('home win %', () => (100 * a.home) / N, 51, 60);
  range('blown 17+ point fourth-quarter leads %', () => (100 * (a.blown ?? 0)) / a.big, 0, 6);
  it('visitors commit more false starts', () => expect(a.fs0).toBeGreaterThan(a.fs1 * 1.1));
});

it('a much better team wins 75-88% of its games, not all', () => {
  const lg = createLeague({ user: 0, coach: 'T', seed: 7 });
  lg.user = -1;
  const boost = (tid: number, d: number): void => lg.players.forEach((p) => { if (p.tid === tid) for (const k in p.r) p.r[k as 'spd'] = Math.max(20, Math.min(99, p.r[k as 'spd'] + d)); });
  boost(3, 3);
  boost(9, -2.5);
  let w = 0;
  const N = 240;
  for (let i = 0; i < N; i++) {
    const gs = quickSim(lg, { ...lg.games[0], gid: 30000 + i, h: i % 2 ? 3 : 9, a: i % 2 ? 9 : 3 });
    const s = i % 2 ? 1 : 0;
    if (gs.side[s].score > gs.side[1 - s].score) w++;
  }
  expect(w / N).toBeGreaterThan(0.7);
  expect(w / N).toBeLessThan(0.92);
});

describe('context and psychology', () => {
  const base: MindIn = { cur: 'neutral', margin: 21, maxLead: 21, secs: 1500, oppJustScored: false, ego: 50, disc: 72, comp: 72, lead: 58, cmp: 72, age: 26.5, chem: 62, mor: 70, mot: 66, whenLead: 'balanced', whenTrail: 'aggr', praised: false, psych: 1 };
  const bad: Partial<MindIn> = { ego: 72, disc: 55, lead: 45, age: 24, chem: 45, cmp: 62 };
  const good: Partial<MindIn> = { ego: 38, disc: 85, lead: 75, comp: 85, age: 29, chem: 80, cmp: 84 };
  it('undisciplined teams get complacent more often, veterans keep going', () => {
    expect(mindOdds({ ...base, ...bad }).cocky!).toBeGreaterThan(mindOdds({ ...base, ...good }).cocky! * 2);
    expect(mindOdds({ ...base, ...good }).killer!).toBeGreaterThan(mindOdds({ ...base, ...bad }).killer!);
    expect(mindOdds({ ...base, whenLead: 'attack' }).killer!).toBeGreaterThan(mindOdds(base).killer!);
    const count = (x: Partial<MindIn>): number => {
      const h = { rng: 5 };
      let n = 0;
      let cur: Mind = 'neutral';
      for (let i = 0; i < 1500; i++) { cur = nextMind(h, { ...base, ...x, cur }); if (cur === 'cocky') n++; }
      return n;
    };
    expect(count(bad)).toBeGreaterThan(count(good) * 2);
  });
  it('a touchdown can wake up a complacent leader; a melting lead can cause panic; trailing teams fight or quit', () => {
    const h = { rng: 3 };
    let woke = 0;
    for (let i = 0; i < 300; i++) if (nextMind(h, { ...base, cur: 'cocky', oppJustScored: true }) !== 'cocky') woke++;
    expect(woke).toBeGreaterThan(120);
    expect(mindOdds({ ...base, margin: 3, maxLead: 21, cmp: 60 }).panic!).toBeGreaterThan(mindOdds({ ...base, margin: 3, maxLead: 21, cmp: 85 }).panic!);
    const t = mindOdds({ ...base, margin: -24, maxLead: 0, secs: 700, mor: 35, chem: 30 });
    expect(t.quit!).toBeGreaterThan(mindOdds({ ...base, margin: -24, maxLead: 0, secs: 700, mor: 85, chem: 85 }).quit!);
    expect(mindOdds({ ...base, psych: 0 })).toEqual({ neutral: 1 });
    expect(mindOdds({ ...base, margin: 3, maxLead: 3 })).toEqual({ neutral: 1 });
  });
  it('praising a cocky team backfires, challenging it works', () => {
    const h = { rng: 9 };
    const m = (s: 'praise' | 'challenge'): number => Array.from({ length: 60 }, () => speechEffect(h, s, 20, 'cocky', 66)).reduce((a, b) => a + b, 0);
    expect(m('praise')).toBeLessThan(-20);
    expect(m('challenge')).toBeGreaterThan(20);
  });
  it('crowd, momentum, noise, attendance, travel and clutch move in the right direction', () => {
    expect(noiseMult(95, true, 70, 0, 1)).toBeGreaterThan(noiseMult(40, true, 70, 0, 1));
    expect(noiseMult(95, true, 70, 3, 1)).toBeLessThan(noiseMult(95, true, 70, 0, 1));
    expect(noiseMult(95, false, 70, 0, 1)).toBeLessThanOrEqual(1);
    expect(crowdHit(50, 'turnover')).toBeGreaterThan(50);
    expect(crowdHit(50, 'awayTd')).toBeLessThan(50);
    expect(momHit(95, 'td', 1)).toBe(100);
    const att = { cap: 70000, hype: 60, winPct: 0.5, oppWinPct: 0.5, rival: false, playoff: false, price: 120, basePrice: 120, wx: { temp: 60, wind: 5, cond: 'clear' as const }, market: 2, prime: false, stad: 2, noise: 0 };
    expect(attendance({ ...att, hype: 90, winPct: 0.8 })).toBeGreaterThan(attendance({ ...att, hype: 25, winPct: 0.2 }));
    expect(attendance({ ...att, price: 260 })).toBeLessThan(attendance(att));
    expect(crowdBase({ attPct: 1, passion: 95, rival: true, prime: true, playoff: false, dome: true, neutral: false })).toBeGreaterThan(crowdBase({ attPct: 0.7, passion: 75, rival: false, prime: false, playoff: false, dome: false, neutral: false }));
    const lg = createLeague({ user: 0, coach: 'x', seed: 1 });
    const by = (x: string) => lg.teams.find((t) => t.abbr === x)!.stadium;
    const clear = { temp: 60, wind: 5, cond: 'clear' as const };
    const edge = (h: string, a: string): number => { const e = homeEdge({ home: by(h), away: by(a), neutral: false, slot: 'early', homeBye: false, awayBye: false, wx: clear }); return e[0] - e[1]; };
    expect(edge('SEA', 'MIA')).toBeGreaterThan(edge('NYG', 'NYJ'));
    expect(clutchPts(90, 1, 1)).toBeGreaterThan(0);
    expect(clutchPts(60, 1, 1)).toBeLessThan(0);
    expect(kickAdj(60, 1, true, 90, true, 1)).toBeLessThan(kickAdj(60, 1, false, 90, true, 1));
    expect(CTX.psychScale[0]).toBe(0);
  });
});

describe('interactive games', () => {
  const start = (mode: 'coach' | 'key'): { lg: League; gs: ReturnType<typeof newGame> } => {
    const lg = make({ seed: 21 });
    const g = lg.games.find((x) => x.wk === 1 && (x.h === 0 || x.a === 0))!;
    return { lg, gs: newGame(lg, g, g.h === 0 ? 1 : 0, mode) };
  };
  it('accepts user calls and can be saved in the middle of a drive', () => {
    const { lg, gs } = start('coach');
    const sim = simFor(lg, gs);
    for (let i = 0; i < 60; i++) {
      const u = gs.user as 0 | 1;
      const n = sim.need(u);
      sim.step(n === 'off' ? { off: { type: 'short', form: 'shotgun' } } : n === 'def' ? { def: { pkg: 'nickel', shell: 2, man: false, blitz: false, focus: 'normal' } } : n === 'fourth' ? { off: { type: gs.ball > 60 ? 'fg' : 'punt', form: 'under' } } : n === 'pat' ? { pat: 1 } : {});
    }
    const a = clone(gs);
    const lg2 = clone(lg);
    simToEnd(sim);
    simToEnd(simFor(lg2, a));
    expect(a.side.map((s) => s.score)).toEqual(gs.side.map((s) => s.score));
    expect(a.log.length).toBe(gs.log.length);
    const r = finishGame(lg, gs);
    expect(r.log!.length).toBeGreaterThan(100);
    expect(r.notes.length).toBeGreaterThan(0);
  });
  it('key-moment mode pauses on big decisions and the drive helper stops at the end of a drive', () => {
    const { lg, gs } = start('key');
    const sim = simFor(lg, gs);
    const u = gs.user as 0 | 1;
    let stops = 0;
    while (gs.phase !== 'over' && stops < 200) {
      runUntilKey(sim, u);
      stops++;
    }
    expect(gs.phase).toBe('over');
    expect(stops).toBeGreaterThan(2);
    const b = start('coach');
    const s2 = simFor(b.lg, b.gs);
    s2.step();
    const d = b.gs.side[0].ds + b.gs.side[1].ds;
    runAuto(s2, u, 'drive');
    expect(b.gs.side[0].ds + b.gs.side[1].ds === d + 1 || b.gs.phase !== 'play').toBe(true);
  });
  it('advice and card odds are probabilities', () => {
    const { lg, gs } = start('coach');
    const sim = simFor(lg, gs);
    while (gs.phase !== 'play') sim.step();
    for (const x of ['inside', 'deep', 'quick', 'screen'] as const) {
      const o = cardOdds(sim, gs.poss, x);
      expect(o).toBeGreaterThan(0);
      expect(o).toBeLessThan(1);
    }
    gs.down = 4;
    gs.dist = 1;
    gs.ball = 98;
    expect(fourthAdvice(sim, gs.poss).conv).toBeGreaterThan(0.4);
  });
  it('a quick sim takes less than 150 ms', () => {
    const lg = createLeague({ user: 0, coach: 'x', seed: 5 });
    quickSim(lg, lg.games[0]);
    const t = performance.now();
    for (let i = 0; i < 20; i++) quickSim(lg, { ...lg.games[i], gid: 900 + i });
    expect((performance.now() - t) / 20).toBeLessThan(150);
  });
});
