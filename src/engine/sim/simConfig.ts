/** All tuning constants of the play resolver. Calibrated by tests/unit/calibration.test.ts. */
export type PlayType = 'inside' | 'outside' | 'qbrun' | 'screen' | 'quick' | 'short' | 'deep' | 'pa' | 'trick';
export type Formation = 'shotgun' | 'under' | 'empty' | 'heavy';
export type Special = 'punt' | 'fg' | 'kneel' | 'spike' | 'fakepunt' | 'fakefg';
export interface OffCall { type: PlayType | Special; form: Formation; hurry?: boolean }
export type Pkg = 'base' | 'nickel' | 'dime' | 'goal';
export interface DefCall { pkg: Pkg; shell: 0 | 1 | 2 | 3 | 4; man: boolean; blitz: boolean; focus: 'normal' | 'run' | 'prevent' }

export const RUNS: PlayType[] = ['inside', 'outside', 'qbrun'];
export const PASSES: PlayType[] = ['screen', 'quick', 'short', 'deep', 'pa', 'trick'];
export const PLAY_NAMES: Record<PlayType, string> = {
  inside: 'Inside run', outside: 'Outside run', qbrun: 'QB run / option', screen: 'Screen', quick: 'Quick pass', short: 'Short / intermediate', deep: 'Deep shot', pa: 'Play-action', trick: 'Trick play',
};

export const SIM = {
  quarter: 900,
  /** rating points -> probability / yards */
  run: {
    mean: { inside: 4.5, outside: 4.6, qbrun: 4.8 }, sd: { inside: 2.5, outside: 3.5, qbrun: 3.6 }, perPt: 0.066, stuff: 0.085, stuffYds: -1.7,
    burst: 0.115, burstPt: 0.004, burstMean: 7.6, longP: 0.085, longMean: 20,
    fumble: 0.014,
  },
  pass: {
    press: { screen: 0.16, quick: 0.17, short: 0.3, deep: 0.38, pa: 0.34, trick: 0.36 }, pressPt: 0.0082, blitzPress: 0.1, protPress: -0.07,
    sack: 0.245, sackPt: 0.005, scram: 0.1, scramPt: 0.0045, throwaway: 0.1,
    comp: { screen: 0.845, quick: 0.772, short: 0.713, deep: 0.455, pa: 0.683, trick: 0.52 }, accPt: 0.0034, sepPt: 0.0037, pressComp: -0.19,
    air: { screen: [-3, 2], quick: [4, 2.5], short: [8.6, 4], deep: [26, 8], pa: [12, 6.5], trick: [20, 9] } as Record<string, [number, number]>,
    yac: { screen: 6.8, quick: 3.5, short: 2.6, deep: 3.2, pa: 3.2, trick: 4 }, yacPt: 0.035, yacLong: 0.035,
    int: { screen: 0.007, quick: 0.02, short: 0.0295, deep: 0.07, pa: 0.035, trick: 0.07 }, pressInt: 1.55,
    drop: 0.045, fumble: 0.0095, sackFumble: 0.11,
  },
  fumLost: 0.52,
  def: {
    // coverage shell: [deep comp, short comp, run yards, sack/pressure]
    shell: { 0: [0.05, -0.03, 0.1, 0.06], 1: [0.02, -0.015, -0.1, 0.02], 2: [-0.035, 0.005, 0.15, 0], 3: [-0.02, 0.012, -0.12, 0], 4: [-0.07, 0.035, 0.3, -0.01] } as Record<number, [number, number, number, number]>,
    pkgRun: { base: -0.15, nickel: 0.2, dime: 0.95, goal: -1.0 }, pkgPass: { base: 0.02, nickel: -0.008, dime: -0.028, goal: 0.09 },
    blitzRun: -0.25, blitzBurst: 0.05, blitzComp: { screen: 0.09, quick: 0.035, short: -0.005, deep: 0.03, pa: 0.02, trick: 0.05 }, focusRun: { normal: 0, run: -0.9, prevent: 1.6 }, focusPass: { normal: 0, run: 0.035, prevent: 0.06 }, preventDeep: -0.17,
  },
  pen: {
    falseStart: 0.01386, delay: 0.0037, offside: 0.0099, illegalForm: 0.00462, tooMany: 0.00158,
    offHold: 0.02046, dpi: 0.0165, illContact: 0.00726, defHold: 0.0099, opi: 0.00422, grounding: 0.0264, roughPasser: 0.00634, unnec: 0.00554, facemask: 0.00422, unsport: 0.00145, taunt: 0.00145,
  },
  clock: { play: [5, 8], run: 30.5, hurry: 11, kill: 38, oob: 0.14, jitter: 4 },
  kick: { touchback: 0.33, tbSpot: 35, retMean: 28, retSd: 6.5, retTd: 0.0025, onside: 0.07 },
  punt: { mean: 46, sd: 6, pt: 0.28, ret: 0.46, retMean: 9, retTd: 0.007, block: 0.005 },
  fg: { a: 63.2, b: 8.3, pt: 0.28, block: 0.014, xp: 0.955, two: 0.475 },
  inj: 0.0076, // chance per side and snap that somebody gets hurt, before modifiers
} as const;

/** Expected points for 1st-and-10 by yards from own goal line. */
export const EP: [number, number][] = [[1, -1.4], [10, -0.4], [20, 0.4], [30, 1.0], [40, 1.65], [50, 2.3], [60, 2.95], [70, 3.65], [80, 4.35], [90, 5.1], [97, 5.9], [99, 6.3]];
