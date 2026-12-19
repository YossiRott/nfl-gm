/** Coordinator AI: offensive and defensive calls, fourth-down decisions, and success estimates for the play-call cards. */
import { chance, rand, weighted } from '../rng';
import { clamp, curve } from '../util';
import { EP, SIM, type DefCall, type Formation, type OffCall, type PlayType } from './simConfig';
import { winProb, type Sim } from './game';

const FORMS: Record<PlayType, [Formation, number][]> = {
  inside: [['under', 4], ['shotgun', 3], ['heavy', 2]], outside: [['shotgun', 4], ['under', 4], ['heavy', 1]], qbrun: [['shotgun', 1]], screen: [['shotgun', 4], ['under', 1]], quick: [['shotgun', 5], ['empty', 2]],
  short: [['shotgun', 6], ['empty', 1], ['under', 1]], deep: [['shotgun', 4], ['under', 2]], pa: [['under', 5], ['shotgun', 3]], trick: [['shotgun', 1]],
};

/** Pass tendency 0..1 for the current situation. */
export function passRate(sim: Sim, s: 0 | 1): number {
  const { gs } = sim;
  const pl = gs.side[s].plan;
  let p = 0.57 + (45 - pl.run) * 0.0075;
  const d = gs.dist;
  if (gs.down === 1) p -= 0.05;
  else if (gs.down === 2) p += d >= 8 ? 0.1 : d <= 3 ? -0.14 : 0;
  else if (gs.down >= 3) p = d <= 1 ? 0.28 : d <= 3 ? 0.58 : 0.9;
  if (gs.ball >= 97 && d <= 3) p -= 0.14;
  const m = sim.margin(s);
  const left = sim.secsLeft();
  if (gs.q >= 3 && m > 0) p -= clamp((m / 8) * (1 - left / 2000) * 0.3, 0, 0.42) * (pl.lead === 'attack' ? 0.45 : pl.lead === 'clock' ? 1.35 : 1);
  if (m < 0 && gs.q >= 3) p += clamp((-m / 8) * (1 - left / 2400) * 0.25, 0, 0.33) * (pl.trail === 'aggr' ? 1.15 : pl.trail === 'patient' ? 0.7 : 0.9);
  if (gs.clock < 120 && (gs.q === 2 || (gs.q === 4 && m < 0))) p += 0.25;
  if (gs.q === 4 && m > 0 && gs.clock < 150) p -= 0.35;
  if (gs.wx.wind > 18 || gs.wx.cond === 'snow') p -= 0.05;
  return clamp(p, 0.05, 0.97);
}

export function aiOff(sim: Sim, s: 0 | 1): OffCall {
  const { gs } = sim;
  const pl = gs.side[s].plan;
  const m = sim.margin(s);
  const oppTo = gs.side[1 - s].to;
  // victory formation
  if (gs.q === 4 && m > 0 && gs.down < 4 && gs.clock <= Math.max(0, (4 - gs.down) * 41 - oppTo * 40)) return { type: 'kneel', form: 'under' };
  if (gs.q === 2 && gs.clock < 25 && gs.ball < 30 && gs.down < 4) return { type: 'kneel', form: 'under' };
  // stop the clock for a kick
  if ((gs.q === 4 || gs.q === 2) && gs.running && gs.clock < 22 && gs.clock > 3 && gs.side[s].to === 0 && gs.down < 4 && (m <= 0 || gs.q === 2)) {
    if (gs.ball > 58 && gs.clock < 14) return { type: gs.down < 3 && gs.clock > 8 ? 'spike' : m >= -3 || gs.q === 2 ? 'fg' : 'deep', form: 'shotgun' };
  }
  if (gs.q === 2 && gs.clock <= 6 && gs.ball >= 62) return { type: 'fg', form: 'under' };
  if (gs.q >= 4 && gs.clock <= 6 && gs.ball >= 60 && m <= 0 && m >= -3) return { type: 'fg', form: 'under' };
  const sch = sim.c[s].tm.off;
  let type: PlayType;
  if (rand(gs) < passRate(sim, s)) {
    const long = gs.down >= 3 && gs.dist >= 8;
    const W: [PlayType, number][] = [
      ['screen', (sch === 'West Coast' ? 12 : sch === 'Spread' ? 11 : 8) + (long ? 4 : 0)],
      ['quick', (sch === 'West Coast' ? 30 : sch === 'Spread' ? 28 : 20) - (long ? 14 : 0)],
      ['short', 34 + (gs.down === 3 ? 18 : 0)],
      ['deep', (sch === 'Vertical' ? 17 : 11) * (0.4 + pl.aggr / 83) + (long ? 5 : 0) + (gs.q === 4 && m < -8 && gs.clock < 240 ? 12 : 0)],
      ['pa', (pl.pa / 25) * (gs.down >= 3 && gs.dist > 4 ? 3 : 17) * (sch === 'Zone Run' ? 1.25 : 1)],
      ['trick', 0.25 + pl.aggr / 300],
    ];
    if (gs.ball > 88) W[3][1] *= 0.25;
    type = weighted(gs, W, (x) => x[1])[0];
  } else {
    const mob = (sim.c[s].lu.qb.r.spd - 76) * 0.6 + (sim.c[s].lu.qb.r.elu - 60) * 0.2;
    type = weighted(gs, [['inside', sch === 'Power Run' ? 62 : sch === 'Zone Run' ? 42 : 50], ['outside', sch === 'Power Run' ? 28 : 42], ['qbrun', clamp(3 + mob, 1, 16)]] as [PlayType, number][], (x) => x[1])[0];
    if (gs.dist <= 1) type = chance(gs, 0.75) ? 'inside' : type;
  }
  const short = gs.dist <= 2 && (gs.down >= 3 || gs.ball >= 97);
  const form = type === 'inside' && short ? 'heavy' : weighted(gs, FORMS[type], (x) => x[1])[0];
  return { type, form };
}

export function aiDef(sim: Sim, s: 0 | 1, off?: OffCall): DefCall {
  const { gs } = sim;
  const pl = gs.side[s].plan;
  const sch = sim.c[s].tm.def;
  const pr = passRate(sim, (1 - s) as 0 | 1);
  const m = sim.margin(s);
  const goal = gs.ball >= 97 || (gs.dist <= 1 && gs.down >= 3);
  let pkg: DefCall['pkg'] = 'nickel';
  if (goal && pr < 0.5) pkg = 'goal';
  else if (gs.down >= 3 && gs.dist >= 7) pkg = chance(gs, 0.6) ? 'dime' : 'nickel';
  else if (off?.form === 'heavy') pkg = 'base';
  else pkg = chance(gs, sch === 'Nickel' ? 0.2 : sch === '4-3' || sch === '3-4' ? 0.42 : 0.33) ? 'base' : 'nickel';
  const blitzP = (pl.blitz / 100) * (gs.down === 3 ? 1.35 : 0.95) * (sch === 'Blitz' ? 1.15 : sch === 'Cover 2' ? 0.75 : 1);
  const blitz = chance(gs, clamp(blitzP, 0.02, 0.85));
  const man = chance(gs, clamp(pl.man / 100 + (blitz ? 0.18 : 0), 0.03, 0.97));
  const late = gs.clock < 60 && (gs.q === 2 || gs.q === 4);
  const prevent = late && gs.q === 4 && m > 3 && gs.ball < 60;
  let shell = pl.shell;
  if (shell > 4) shell = weighted(gs, [0, 1, 2, 3, 4], (x) => (x === 0 ? (blitz && man ? 5 : 0.5) : x === 1 ? (man ? 24 : 2) : x === 2 ? (sch === 'Cover 2' ? 34 : 17) : x === 3 ? (man ? 6 : 34) : 18 + (gs.dist > 10 ? 10 : 0)));
  else if (chance(gs, 0.35)) shell = weighted(gs, [1, 2, 3, 4], () => 1);
  const focus: DefCall['focus'] = prevent ? 'prevent' : (gs.dist <= 2 || pr < 0.35) && chance(gs, 0.55) ? 'run' : pl.focus < 30 && chance(gs, 0.25) ? 'run' : 'normal';
  return { pkg, shell: shell as DefCall['shell'], man, blitz, focus };
}

const CONV: [number, number][] = [[1, 0.69], [2, 0.58], [3, 0.53], [4, 0.48], [5, 0.44], [7, 0.37], [10, 0.28], [15, 0.17], [20, 0.09], [30, 0.03]];
export function convProb(sim: Sim, s: 0 | 1): number {
  const o = sim.c[s].lu;
  const d = sim.c[1 - s].lu;
  const q = (o.pass + o.run) / 2 + (o.qb.ovr - 78) * 0.5 - (d.stop.nickel + d.front) / 2;
  return clamp(curve(CONV, sim.gs.dist) + q * 0.006 + (sim.gs.ball > 92 ? -0.04 : 0), 0.02, 0.9);
}

export interface FourthAdvice { go: number; fg: number | null; punt: number | null; conv: number; fgP: number; best: 'go' | 'fg' | 'punt' }
/** Expected win probability (for the offence) of each fourth-down option. */
export function fourthAdvice(sim: Sim, s: 0 | 1): FourthAdvice {
  const { gs } = sim;
  const m = sim.margin(s);
  const secs = Math.max(0, sim.secsLeft() - 8);
  const wp = (margin: number, ep: number): number => winProb(margin, ep, secs, 0);
  const E = (b: number): number => curve(EP, clamp(b, 1, 99));
  const pc = convProb(sim, s);
  const nb = Math.min(99, gs.ball + gs.dist + 2);
  const goWin = gs.ball + gs.dist >= 100 ? wp(m + 7, -E(30)) : wp(m, E(nb));
  const go = pc * goWin + (1 - pc) * wp(m, -E(100 - gs.ball));
  const dist = 100 - gs.ball + 17;
  const fgP = sim.fgProb(s, dist);
  const fg = dist <= 66 ? fgP * wp(m + 3, -E(30)) + (1 - fgP) * wp(m, -E(clamp(100 - gs.ball + 7, 20, 93))) : null;
  const punt = gs.ball <= 68 ? wp(m, -E(Math.max(9, 100 - gs.ball - 43))) : null;
  const best = fg !== null && fg >= go && fg >= (punt ?? 0) ? 'fg' : punt !== null && punt > go ? 'punt' : 'go';
  return { go, fg, punt, conv: pc, fgP, best };
}
export function aiFourth(sim: Sim, s: 0 | 1): 'go' | 'fg' | 'punt' | 'fakepunt' | 'fakefg' {
  const { gs } = sim;
  const m = sim.margin(s);
  const pl = gs.side[s].plan;
  const a = fourthAdvice(sim, s);
  const last = gs.q === 4 && gs.clock < 130;
  if (last && m < 0) {
    if (m >= -3 && a.fg !== null && a.fgP > 0.3) return gs.clock > 70 && gs.dist <= 2 && a.conv > 0.6 ? 'go' : 'fg';
    if (gs.clock < 120 || m < -8) return 'go';
  }
  if (gs.ot && gs.otPoss[1 - s] && m < 0) return m >= -3 && a.fg !== null && a.fgP > 0.35 ? 'fg' : 'go';
  if (gs.q === 4 && gs.clock < 5 && m === 0 && a.fg !== null) return 'fg';
  // coaches are a little more careful than the model
  const bias = (pl.go4 - 72) * 0.0011;
  const best = Math.max(a.fg ?? -1, a.punt ?? -1);
  if (a.go + bias > best) return 'go';
  const kick = (a.fg ?? -1) >= (a.punt ?? -1) ? 'fg' : 'punt';
  if (a.fg === null && a.punt === null) return 'go';
  if (gs.dist <= 5 && chance(gs, pl.fake / 900)) return kick === 'fg' ? 'fakefg' : 'fakepunt';
  return kick;
}

/** Estimated chance that a call gains what the situation needs, shown on the play cards (0..1). */
export function cardOdds(sim: Sim, s: 0 | 1, type: PlayType): number {
  const { gs } = sim;
  const o = sim.c[s].lu;
  const l = sim.c[1 - s].lu;
  const need = gs.down === 1 ? Math.max(4, gs.dist * 0.4) : gs.down === 2 ? Math.max(3, gs.dist * 0.6) : gs.dist;
  const pr = passRate(sim, s);
  if (type === 'inside' || type === 'outside' || type === 'qbrun') {
    const rb = type === 'qbrun' ? o.qb : o.rb[0];
    const diff = (o.run - l.stop.nickel) * 0.62 + ((type === 'inside' ? rb.r.vis * 0.5 + rb.r.btk * 0.5 : rb.r.elu * 0.5 + rb.r.spd * 0.5) - 78) * 0.3 - (type === 'qbrun' ? (80 - rb.r.spd) * 0.25 : 0);
    const mean = SIM.run.mean[type] + diff * SIM.run.perPt + (pr - 0.55) * 1.5 + (gs.dist <= 2 ? -0.4 : 0);
    return clamp(1 / (1 + Math.exp((need - mean - 0.35) / (SIM.run.sd[type] * 0.62))), 0.02, 0.95);
  }
  const deep = type === 'deep' || type === 'trick';
  const wr = o.wr[0];
  const acc = deep ? o.qb.r.dac : type === 'quick' || type === 'screen' ? o.qb.r.sac : o.qb.r.mac;
  const press = clamp(SIM.pass.press[type as 'short'] + (l.front - o.pass) * 0.0095 + (pr - 0.6) * 0.1, 0.05, 0.7);
  const cp = clamp(SIM.pass.comp[type as 'short'] + (acc - 79) * 0.005 + (wr.r.rte * 0.6 + wr.r.spd * 0.4 - (l.cb[0].r.man * 0.4 + l.cb[0].r.zon * 0.4 + 18)) * 0.004 - press * 0.2 - (gs.wx.wind > 14 && deep ? 0.05 : 0), 0.1, 0.92);
  const air = SIM.pass.air[type][0] + SIM.pass.yac[type as 'short'] * 0.8;
  const enough = 1 / (1 + Math.exp((need - air) / (2.2 + SIM.pass.air[type][1] * 0.5)));
  return clamp(cp * enough * (1 - press * 0.15), 0.02, 0.95);
}
export function suggest(sim: Sim, s: 0 | 1): PlayType {
  const types: PlayType[] = ['inside', 'outside', 'qbrun', 'screen', 'quick', 'short', 'deep', 'pa'];
  const ref = passRate(sim, s);
  const bonus = (x: PlayType): number => (x === 'deep' ? 0.14 + sim.gs.side[s].plan.aggr * 0.001 : x === 'pa' ? 0.03 : 0) + (['inside', 'outside', 'qbrun'].includes(x) ? (0.5 - ref) * 0.35 : (ref - 0.5) * 0.35);
  return types.map((x) => [x, cardOdds(sim, s, x) + bonus(x)] as const).sort((a, b) => b[1] - a[1])[0][0];
}
