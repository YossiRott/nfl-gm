/** Creates generated players (free-agent depth, undrafted bodies). Draft prospects build on top of this. */
import type { League, Player, Pos } from '../types';
import { gauss, pick, rand, randInt, type RngHost } from '../rng';
import { clamp } from '../util';
import { RAW_PLAYERS } from '../data';
import { buildRatings, rollArch, rollPersonality, rollSize } from './build';

let pool: { f: string[]; l: string[]; c: string[] } | null = null;
function names(): { f: string[]; l: string[]; c: string[] } {
  if (!pool) {
    const uniq = (a: string[]): string[] => [...new Set(a)];
    pool = {
      f: uniq(RAW_PLAYERS.map((p) => p.fn)).filter((x) => /^[A-Z][a-z]+$/.test(x)),
      l: uniq(RAW_PLAYERS.map((p) => p.ln)).filter((x) => /^[A-Z][A-Za-z'-]+$/.test(x)),
      c: RAW_PLAYERS.map((p) => p.col).filter((x) => x && x !== 'Unknown'), // repeats keep big programmes more likely
    };
  }
  return pool;
}
const REAL = new Set(RAW_PLAYERS.map((p) => `${p.fn} ${p.ln}`));
export function fakeName(h: RngHost): { fn: string; ln: string } {
  const n = names();
  for (;;) {
    const fn = pick(h, n.f);
    const ln = pick(h, n.l);
    if (!REAL.has(`${fn} ${ln}`)) return { fn, ln };
  }
}
export const fakeCollege = (h: RngHost): string => pick(h, names().c);

export function makePlayer(lg: League, pos: Pos, ovr: number, age: number, opt: Partial<Player> = {}): Player {
  const { fn, ln } = fakeName(lg);
  const arch = rollArch(lg, pos);
  const target = Math.round(clamp(ovr, 30, 99));
  const r = buildRatings(lg, pos, arch, target, {}, age);
  const pot = Math.round(clamp(target + Math.max(0, 27 - age) * (0.4 + rand(lg) * 1.6) + gauss(lg, 0, 1), target, 99));
  return {
    id: lg.nextId++, fn, ln, pos, born: lg.season - age, ...rollSize(lg, pos), col: fakeCollege(lg), exp: Math.max(0, age - 22), dr: null, tid: -1, no: 0, arch, r, ovr: target, prev: target, pot,
    per: rollPersonality(lg), mor: randInt(lg, 60, 75), rep: 55, st: 'A', ct: null, inj: null, injHist: [], susp: 0, fit: 50, fat: 0, stats: [], log: [], aw: [], gen: true, prog: [], ...opt,
  };
}
