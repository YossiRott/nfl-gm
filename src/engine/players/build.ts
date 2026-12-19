/** Builds a full attribute set for a target overall. Shared by real-player derivation and the prospect generator. */
import type { Attr, Personality, Pos, Ratings } from '../types';
import { gauss, rand, weighted, type RngHost } from '../rng';
import { clamp, clamp99 } from '../util';
import { ATTRS, PHYS, POS, calcOvr } from './positions';

/** Levels for relevant skills that are not part of the OVR formula (everything else gets a low value). */
const SECONDARY: Partial<Record<Pos, Partial<Record<Attr, number>>>> = {
  QB: { car: 62, elu: 52, btk: 45, vis: 60 },
  RB: { rte: 55, rel: 50, cit: 58, pbk: 50, rbk: 40 },
  FB: { pbk: 62, vis: 60, elu: 50, rte: 45, cit: 55 },
  WR: { car: 68, elu: 76, btk: 50, vis: 62, rbk: 45 },
  TE: { car: 64, elu: 55, btk: 66, vis: 55, rel: 60 },
  DE: { hit: 74, zon: 42 },
  DT: { hit: 74 },
  LB: { prs: 58, bsk: 55, pre: 50 },
  CB: { pur: 66, hit: 50, shd: 35, elu: 65, cth: 55, car: 60 },
  FS: { hit: 62, pre: 50, shd: 42, cth: 52 },
  SS: { bsk: 62, shd: 52, pre: 52, cth: 48 },
  K: { ppw: 60, pac: 50 },
  P: { kpw: 62, kac: 50 },
  LS: { pbk: 50 },
};

export function buildRatings(h: RngHost, pos: Pos, arch: string, target: number, hints: Partial<Ratings> = {}, age = 25): Ratings {
  const cfg = POS[pos];
  const r = {} as Ratings;
  const am = cfg.arch[arch] ?? {};
  const [spd, acc, agi, str, jmp] = cfg.ph;
  const physBase: Partial<Record<Attr, number>> = { spd, acc, agi, str, jmp, sta: 82, inj: 45, tou: 76 };
  const t = target - 78;
  for (const a of ATTRS) {
    let v: number;
    if (PHYS.includes(a)) v = physBase[a]! + (a === 'inj' ? 0 : t * 0.25) + gauss(h, 0, a === 'inj' ? 14 : 2.6) + (am[a] ?? 0);
    else if (cfg.w[a] !== undefined) v = target + gauss(h, 0, 3.5) + (am[a] ?? 0);
    else if (SECONDARY[pos]?.[a] !== undefined) v = SECONDARY[pos]![a]! + t * 0.4 + gauss(h, 0, 6) + (am[a] ?? 0);
    else if (a === 'awr' || a === 'rec' || a === 'iq') v = target - 4 + (age - 25) * 0.9 + gauss(h, 0, 6);
    else if (a === 'cmp') v = 70 + (age - 25) * 0.8 + t * 0.4 + gauss(h, 0, 9);
    else if (a === 'dis') v = 72 + (age - 25) * 0.5 + gauss(h, 0, 13);
    else v = 24 + rand(h) * 18 + (am[a] ?? 0);
    r[a] = clamp99(v);
  }
  for (const k in hints) r[k as Attr] = clamp99(hints[k as Attr]!);
  return fitToOvr(pos, r, target, Object.keys(hints) as Attr[]);
}

/** Shifts weighted skill attributes until the OVR formula returns the target. Hinted attributes move last. */
export function fitToOvr(pos: Pos, r: Ratings, target: number, pinned: Attr[] = []): Ratings {
  const keys = Object.keys(POS[pos].w) as Attr[];
  let free = keys.filter((k) => !pinned.includes(k) && !PHYS.includes(k));
  for (let i = 0; i < 60; i++) {
    const d = target - calcOvr(pos, r);
    if (d === 0) break;
    if (i === 25) free = keys.filter((k) => !PHYS.includes(k));
    if (i === 45) free = keys;
    const usable = free.length ? free : keys;
    for (const k of usable) r[k] = clamp99(r[k] + (Math.abs(d) > 2 ? d * 0.8 : Math.sign(d)));
  }
  return r;
}

export function rollPersonality(h: RngHost, over: Partial<Personality> = {}): Personality {
  const g = (m: number, s = 15) => clamp99(gauss(h, m, s));
  return { work: g(70, 13), ego: g(48, 18), lead: g(52, 18), loy: g(52, 18), comp: g(72, 12), coach: g(68, 13), media: g(60, 16), ...over };
}

export function rollArch(h: RngHost, pos: Pos): string {
  const ks = Object.keys(POS[pos].arch);
  return weighted(h, ks, (_, i) => (i === 0 ? 1.2 : 1));
}

export function rollSize(h: RngHost, pos: Pos): { ht: number; wt: number } {
  const [hm, hs, wm, ws] = POS[pos].size;
  const z = gauss(h);
  return { ht: Math.round(clamp(hm + z * hs, 66, 82)), wt: Math.round(wm + (z * 0.5 + gauss(h) * 0.85) * ws) };
}
