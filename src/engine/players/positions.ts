/**
 * Position configuration: OVR weights, physical profiles, archetypes, age curves and market value.
 * OVR = weighted average of the listed attributes (weights are normalised). This is the single source of truth.
 */
import type { Attr, Pos, Ratings } from '../types';

export const POSITIONS: Pos[] = ['QB', 'RB', 'FB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT', 'DE', 'DT', 'LB', 'CB', 'FS', 'SS', 'K', 'P', 'LS'];
export const OL: Pos[] = ['LT', 'LG', 'C', 'RG', 'RT'];
export const OFFENSE: Pos[] = ['QB', 'RB', 'FB', 'WR', 'TE', ...OL];
export const DEFENSE: Pos[] = ['DE', 'DT', 'LB', 'CB', 'FS', 'SS'];
export const ATTRS: Attr[] = [
  'spd', 'acc', 'agi', 'str', 'jmp', 'sta', 'inj', 'tou', 'awr', 'rec', 'cmp', 'dis', 'iq', 'thp', 'sac', 'mac', 'dac', 'tor', 'pkt',
  'car', 'elu', 'btk', 'vis', 'cth', 'rte', 'rel', 'cit', 'rbk', 'pbk', 'prs', 'shd', 'tck', 'pur', 'hit', 'man', 'zon', 'pre', 'bsk', 'kpw', 'kac', 'ppw', 'pac',
];
export const ATTR_NAMES: Record<Attr, string> = {
  spd: 'Speed', acc: 'Acceleration', agi: 'Agility', str: 'Strength', jmp: 'Jumping', sta: 'Stamina', inj: 'Injury proneness', tou: 'Toughness',
  awr: 'Awareness', rec: 'Play recognition', cmp: 'Composure', dis: 'Discipline', iq: 'Football IQ',
  thp: 'Throw power', sac: 'Short accuracy', mac: 'Medium accuracy', dac: 'Deep accuracy', tor: 'Throw on the run', pkt: 'Pocket presence',
  car: 'Carrying', elu: 'Elusiveness', btk: 'Break tackle', vis: 'Vision', cth: 'Catching', rte: 'Route running', rel: 'Release', cit: 'Catch in traffic',
  rbk: 'Run block', pbk: 'Pass block', prs: 'Pass rush', shd: 'Block shedding', tck: 'Tackling', pur: 'Pursuit', hit: 'Hit power',
  man: 'Man coverage', zon: 'Zone coverage', pre: 'Press', bsk: 'Ball skills', kpw: 'Kick power', kac: 'Kick accuracy', ppw: 'Punt power', pac: 'Punt accuracy',
};
export const PHYS: Attr[] = ['spd', 'acc', 'agi', 'str', 'jmp', 'sta', 'inj', 'tou'];

export interface PosCfg {
  w: Partial<Record<Attr, number>>;
  /** typical physical levels for a starter: spd, acc, agi, str, jmp */
  ph: [number, number, number, number, number];
  arch: Record<string, Partial<Record<Attr, number>>>;
  /** peak start, peak end, yearly decline after the peak */
  age: [number, number, number];
  /** share of the salary cap for a 99-OVR player, and the curve exponent */
  mkt: [number, number];
  need: number; // ideal bodies on a 53-man roster
  starters: number;
  value: number; // positional importance for trades / draft (1 = average)
  size: [number, number, number, number]; // height mean/sd, weight mean/sd
  draft: number; // prospects per class
}
const olArch = { 'Pass Protector': { pbk: 5, rbk: -5 }, 'Road Grader': { rbk: 6, str: 4, pbk: -6, agi: -2 }, Agile: { agi: 6, acc: 4, str: -4 } };

export const POS: Record<Pos, PosCfg> = {
  QB: {
    w: { sac: 18, mac: 17, dac: 11, awr: 18, pkt: 10, thp: 8, cmp: 8, tor: 5, rec: 3, spd: 2 }, ph: [76, 78, 76, 62, 70],
    arch: { 'Pocket Passer': { spd: -9, agi: -5, sac: 2, pkt: 4, tor: -4 }, Scrambler: { spd: 9, agi: 9, acc: 8, elu: 22, tor: 5, pkt: -3, sac: -2 }, 'Field General': { awr: 5, sac: 3, thp: -4, dac: -3, cmp: 3 }, Gunslinger: { thp: 6, dac: 5, awr: -4, sac: -2, dis: -4 } },
    age: [27, 34, 1.5], mkt: [0.225, 1.55], need: 3, starters: 1, value: 2.4, size: [75, 1.6, 221, 11], draft: 14,
  },
  RB: {
    w: { vis: 20, elu: 17, btk: 14, spd: 13, acc: 12, car: 8, agi: 8, cth: 5, awr: 3 }, ph: [90, 91, 89, 70, 82],
    arch: { 'Power Back': { btk: 9, str: 8, elu: -6, spd: -3 }, 'Elusive Back': { elu: 7, agi: 4, spd: 2, btk: -8, str: -6 }, 'Receiving Back': { cth: 14, rte: 14, btk: -5, vis: -2 } },
    age: [23, 26, 3.2], mkt: [0.075, 2.4], need: 3, starters: 1, value: 0.75, size: [70, 1.5, 213, 11], draft: 24,
  },
  FB: {
    w: { rbk: 45, str: 15, car: 8, cth: 10, btk: 10, awr: 12 }, ph: [78, 80, 74, 78, 70],
    arch: { 'Lead Blocker': { rbk: 4, cth: -4 }, 'H-Back': { cth: 8, rbk: -3 } },
    age: [25, 30, 1.8], mkt: [0.016, 1.5], need: 0.5, starters: 0, value: 0.2, size: [72, 1, 245, 8], draft: 3,
  },
  WR: {
    w: { rte: 20, cth: 18, spd: 15, rel: 11, cit: 10, acc: 9, agi: 7, awr: 6, jmp: 4 }, ph: [91, 92, 90, 60, 88],
    arch: { 'Deep Threat': { spd: 4, acc: 3, jmp: 2, rte: -4, cit: -5 }, Possession: { cth: 4, cit: 7, str: 6, spd: -4, acc: -3 }, Slot: { rte: 5, agi: 4, rel: 2, cit: -3, jmp: -4 } },
    age: [25, 29, 2.1], mkt: [0.15, 2.1], need: 6, starters: 3, value: 1.35, size: [72.5, 2.1, 199, 14], draft: 36,
  },
  TE: {
    w: { cth: 19, rte: 14, rbk: 19, cit: 12, pbk: 7, spd: 9, awr: 9, str: 6, acc: 5 }, ph: [82, 83, 80, 74, 80],
    arch: { Balanced: {}, 'Receiving TE': { rte: 6, cth: 4, spd: 4, rbk: -11, pbk: -8 }, 'Blocking TE': { rbk: 9, pbk: 8, str: 5, rte: -10, cth: -5, spd: -5 } },
    age: [26, 30, 1.9], mkt: [0.066, 2.2], need: 3, starters: 1, value: 0.85, size: [77, 1.3, 250, 8], draft: 17,
  },
  LT: { w: { pbk: 42, rbk: 25, awr: 12, agi: 9, str: 12 }, ph: [63, 72, 67, 88, 62], arch: olArch, age: [26, 32, 1.6], mkt: [0.098, 2.0], need: 1.8, starters: 1, value: 1.45, size: [77.5, 1.1, 314, 9], draft: 11 },
  LG: { w: { pbk: 32, rbk: 36, awr: 12, agi: 6, str: 14 }, ph: [59, 69, 63, 89, 58], arch: olArch, age: [26, 32, 1.6], mkt: [0.078, 2.3], need: 1.8, starters: 1, value: 0.9, size: [76, 1.1, 316, 9], draft: 9 },
  C: { w: { pbk: 30, rbk: 33, awr: 20, agi: 6, str: 11 }, ph: [60, 70, 65, 87, 58], arch: olArch, age: [26, 33, 1.5], mkt: [0.066, 2.3], need: 1.6, starters: 1, value: 0.85, size: [75.5, 1, 305, 7], draft: 8 },
  RG: { w: { pbk: 32, rbk: 36, awr: 12, agi: 6, str: 14 }, ph: [59, 69, 63, 89, 58], arch: olArch, age: [26, 32, 1.6], mkt: [0.078, 2.3], need: 1.8, starters: 1, value: 0.88, size: [76, 1.1, 316, 9], draft: 9 },
  RT: { w: { pbk: 39, rbk: 29, awr: 12, agi: 8, str: 12 }, ph: [62, 71, 66, 88, 61], arch: olArch, age: [26, 32, 1.6], mkt: [0.092, 2.1], need: 1.8, starters: 1, value: 1.25, size: [77.5, 1.1, 316, 9], draft: 10 },
  DE: {
    w: { prs: 36, shd: 16, tck: 10, str: 9, acc: 9, spd: 7, pur: 8, rec: 5 }, ph: [81, 85, 78, 80, 76],
    arch: { 'Speed Rusher': { spd: 4, acc: 4, prs: 3, shd: -7, str: -5 }, 'Power Rusher': { str: 6, shd: 5, spd: -4, prs: -1 }, 'Run Stopper': { shd: 8, tck: 6, prs: -7, str: 4 } },
    age: [25, 30, 2.0], mkt: [0.16, 2.1], need: 5, starters: 2, value: 1.6, size: [76, 1.4, 262, 13], draft: 30,
  },
  DT: {
    w: { shd: 27, prs: 25, str: 18, tck: 12, rec: 7, acc: 6, pur: 5 }, ph: [65, 74, 64, 91, 62],
    arch: { Balanced: {}, 'Nose Tackle': { str: 6, shd: 6, prs: -12, spd: -8 }, 'Interior Rusher': { prs: 7, acc: 4, shd: -4, str: -2 } },
    age: [26, 31, 1.8], mkt: [0.106, 2.3], need: 5, starters: 2, value: 1.15, size: [75, 1.3, 309, 13], draft: 24,
  },
  LB: {
    w: { tck: 21, rec: 17, pur: 13, shd: 10, zon: 12, spd: 9, awr: 8, man: 5, hit: 5 }, ph: [83, 85, 80, 77, 78],
    arch: { 'Field General': { awr: 5, rec: 5, spd: -4 }, 'Coverage LB': { zon: 9, man: 9, spd: 3, shd: -8, hit: -5 }, 'Run Thumper': { tck: 5, shd: 8, hit: 7, zon: -8, man: -9 } },
    age: [25, 30, 2.1], mkt: [0.07, 2.4], need: 6, starters: 2.4, value: 0.85, size: [73.5, 1.2, 234, 8], draft: 28,
  },
  CB: {
    w: { man: 22, zon: 18, spd: 15, acc: 9, pre: 8, bsk: 10, rec: 9, agi: 6, tck: 3 }, ph: [92, 92, 90, 58, 88],
    arch: { 'Man Corner': { man: 6, pre: 5, zon: -7 }, 'Zone Corner': { zon: 6, rec: 4, man: -6, pre: -3 }, 'Slot Corner': { agi: 4, tck: 8, man: 1, pre: -5 } },
    age: [24, 29, 2.4], mkt: [0.108, 2.2], need: 5.5, starters: 2.6, value: 1.3, size: [71.5, 1.4, 193, 8], draft: 32,
  },
  FS: {
    w: { zon: 24, rec: 18, spd: 13, bsk: 12, tck: 11, man: 9, awr: 8, pur: 5 }, ph: [89, 90, 86, 62, 85],
    arch: { 'Ball Hawk': { bsk: 8, zon: 3, tck: -7 }, 'Center Fielder': { zon: 5, spd: 3, hit: -6 }, Hybrid: { man: 6, tck: 3, zon: -3 } },
    age: [25, 30, 2.1], mkt: [0.085, 2.4], need: 2.3, starters: 1, value: 0.92, size: [72, 1.2, 201, 7], draft: 12,
  },
  SS: {
    w: { tck: 19, zon: 19, rec: 17, pur: 10, hit: 8, spd: 10, man: 8, awr: 9 }, ph: [88, 89, 84, 66, 83],
    arch: { 'Box Safety': { tck: 6, hit: 7, shd: 10, zon: -6, man: -4 }, 'Coverage Safety': { zon: 5, man: 5, hit: -6, tck: -2 }, Hybrid: {} },
    age: [25, 30, 2.1], mkt: [0.083, 2.4], need: 2.3, starters: 1, value: 0.88, size: [72.5, 1.2, 208, 7], draft: 12,
  },
  K: { w: { kac: 55, kpw: 33, cmp: 12 }, ph: [58, 60, 60, 48, 55], arch: { 'Power Kicker': { kpw: 6, kac: -3 }, 'Accurate Kicker': { kac: 3, kpw: -5 } }, age: [27, 38, 1.0], mkt: [0.023, 1.5], need: 1, starters: 1, value: 0.3, size: [72, 1.6, 196, 13], draft: 3 },
  P: { w: { ppw: 48, pac: 44, cmp: 8 }, ph: [60, 62, 60, 50, 56], arch: { 'Power Punter': { ppw: 5, pac: -5 }, 'Directional Punter': { pac: 5, ppw: -5 } }, age: [27, 38, 1.0], mkt: [0.015, 1.5], need: 1, starters: 1, value: 0.25, size: [74, 1.6, 211, 12], draft: 3 },
  LS: { w: { awr: 50, cmp: 25, rbk: 25 }, ph: [58, 62, 58, 74, 55], arch: { Snapper: {} }, age: [27, 38, 0.8], mkt: [0.006, 1.2], need: 1, starters: 1, value: 0.1, size: [74, 1.2, 240, 8], draft: 2 },
};

export function calcOvr(pos: Pos, r: Ratings): number {
  const w = POS[pos].w;
  let s = 0;
  let t = 0;
  for (const k in w) {
    const x = w[k as Attr]!;
    s += x * r[k as Attr];
    t += x;
  }
  return Math.round(s / t);
}

/** Positions a player could credibly move to. */
export const MOVES: Partial<Record<Pos, Pos[]>> = {
  QB: ['WR', 'TE'], RB: ['FB', 'WR'], FB: ['RB', 'TE'], WR: ['RB', 'CB', 'TE'], TE: ['FB', 'WR'], LT: ['RT', 'LG', 'RG'], RT: ['LT', 'RG', 'LG'], LG: ['RG', 'C', 'RT', 'LT'],
  RG: ['LG', 'C', 'RT', 'LT'], C: ['LG', 'RG'], DE: ['DT', 'LB'], DT: ['DE'], LB: ['DE', 'SS'], CB: ['FS', 'SS'], FS: ['SS', 'CB'], SS: ['FS', 'LB', 'CB'],
};
/** Emergency replacements when a depth slot is empty. */
export const SIMILAR: Record<Pos, Pos[]> = {
  QB: [], RB: ['FB'], FB: ['RB', 'TE'], WR: [], TE: ['FB'], LT: ['RT', 'LG', 'RG', 'C'], RT: ['LT', 'RG', 'LG', 'C'], LG: ['RG', 'C', 'RT', 'LT'], RG: ['LG', 'C', 'RT', 'LT'], C: ['LG', 'RG', 'RT', 'LT'],
  DE: ['LB', 'DT'], DT: ['DE'], LB: ['DE', 'SS'], CB: ['FS', 'SS'], FS: ['SS', 'CB'], SS: ['FS', 'CB'], K: ['P'], P: ['K'], LS: ['C', 'LG', 'RG', 'TE'],
};
export const POS_GROUPS: Record<string, Pos[]> = { QB: ['QB'], RB: ['RB', 'FB'], WR: ['WR'], TE: ['TE'], OL, DL: ['DE', 'DT'], LB: ['LB'], DB: ['CB', 'FS', 'SS'], ST: ['K', 'P', 'LS'] };
