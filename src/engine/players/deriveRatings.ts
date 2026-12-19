/**
 * deriveRatings — turns public real-world information into video-game style ratings (build time only).
 *
 * For every player a composite QUALITY score (on an OVR-like scale) is built from:
 *   1. market  — contract APY relative to the position market (inverse of our market-value curve), or draft slot for rookie deals
 *   2. perf    — position-specific production, z-scored inside the position, shrunk by volume (recent seasons weigh more)
 *   3. usage   — snap share this season and last (coaches play good players) and depth-chart rank
 *   4. honours — Pro Bowls / All-Pros, fading once a player is past his prime
 * Players are then ranked inside their position and mapped through QUANTILE so that every position has a realistic
 * distribution: a few 95+ superstars, starters mostly 70-88, backups 55-70. Attributes are shaped by the archetype,
 * the combine (40 time -> speed, vertical -> jumping, ...) and stat splits, then fitted so the OVR formula returns the target.
 */
import type { Attr, Personality, Pos, Ratings } from '../types';
import { clamp, clamp99, curve } from '../util';
import { gauss, rand, hashSeed, type RngHost } from '../rng';
import { buildRatings, rollArch, rollPersonality } from './build';
import { POS } from './positions';

export interface RawStats {
  g: number; att: number; cmp: number; yds: number; td: number; int: number; sk: number; epa: number; cpoe: number; deep: number; // passing
  car: number; ry: number; rtd: number; repa: number; rbrk: number; rfum: number; // rushing
  tgt: number; rec: number; rcy: number; rctd: number; cepa: number; yac: number; drop: number; air: number; // receiving
  tk: number; tfl: number; sack: number; qbh: number; pd: number; di: number; ff: number; prss: number; mtk: number; ratA: number; ratN: number; // defence
  fgm: number; fgx: number; fga: number; fglong: number; punts: number; pnet: number; pin: number; // kicking
  pen: number; // penalties
}
export const emptyRaw = (): RawStats => ({
  g: 0, att: 0, cmp: 0, yds: 0, td: 0, int: 0, sk: 0, epa: 0, cpoe: 0, deep: 0, car: 0, ry: 0, rtd: 0, repa: 0, rbrk: 0, rfum: 0, tgt: 0, rec: 0, rcy: 0, rctd: 0, cepa: 0, yac: 0,
  drop: 0, air: 0, tk: 0, tfl: 0, sack: 0, qbh: 0, pd: 0, di: 0, ff: 0, prss: 0, mtk: 0, ratA: 0, ratN: 0, fgm: 0, fgx: 0, fga: 0, fglong: 0, punts: 0, pnet: 0, pin: 0, pen: 0,
});

export interface RawPlayer {
  key: string; pos: Pos; age: number; exp: number; wt: number;
  pick: number | null; // overall draft pick
  apyPct: number; // APY / cap when signed
  rookieDeal: boolean;
  snap: number; snapLast: number; // share of unit snaps 0..1 (this season, last season)
  depth: number; // 1 = listed starter, 9 = unlisted
  pb: number; ap: number;
  s: RawStats; // recency weighted totals
  combine: { forty?: number; bench?: number; vert?: number; broad?: number; cone?: number; shuttle?: number } | null;
}
export interface Derived { ovr: number; pot: number; arch: string; r: Ratings; per: Personality; q: number }

/** rank / (league-wide starting slots) -> OVR */
export const QUANTILE: [number, number][] = [
  [0, 98], [0.012, 94], [0.05, 90.5], [0.13, 86.5], [0.3, 82.5], [0.5, 79], [0.75, 75.5], [1, 72.5], [1.3, 69], [1.7, 65.5], [2.2, 62], [3, 58], [4, 54], [6, 49],
];
const DRAFT_OVR: [number, number][] = [[1, 80], [5, 78], [15, 75.5], [32, 73], [64, 70], [100, 67.5], [150, 65], [220, 62], [260, 60]];
export const draftPrior = (pick: number | null): number => (pick ? curve(DRAFT_OVR, pick) : 58);

const sane = (x: number): number => (Number.isFinite(x) ? x : 0);
const per = (a: number, b: number): number => (b > 0 ? a / b : 0);

/** Position-specific metrics: [value, weight] list plus the volume used for shrinkage. */
export function perfMetrics(p: RawPlayer): { m: [number, number][]; vol: number; k: number } | null {
  const s = p.s;
  const g = Math.max(1, s.g);
  switch (p.pos) {
    case 'QB': {
      const db = s.att + s.sk;
      return { m: [[per(s.epa, db), 0.4], [per(s.cpoe, s.att), 0.15], [per(s.yds, s.att), 0.15], [per(s.td, s.att) - per(s.int, s.att) * 1.2, 0.2], [-per(s.sk, db), 0.05], [per(s.ry, g), 0.08]], vol: db, k: 180 };
    }
    case 'RB':
      return { m: [[per(s.ry + s.rcy, g), 0.45], [per(s.ry, s.car), 0.15], [per(s.repa, s.car), 0.15], [per(s.rbrk, s.car), 0.15], [per(s.rtd + s.rctd, g), 0.1]], vol: s.car + s.tgt, k: 70 };
    case 'WR':
    case 'TE':
      return { m: [[per(s.rcy, g), 0.45], [per(s.cepa, s.tgt), 0.2], [per(s.rec, s.tgt), 0.1], [per(s.rcy, s.tgt), 0.15], [-per(s.drop, s.tgt), 0.1]], vol: s.tgt, k: 35 };
    case 'DE':
      return { m: [[per(s.sack, g), 0.35], [per(s.prss, g), 0.35], [per(s.tfl, g), 0.15], [per(s.tk, g), 0.15]], vol: g, k: 6 };
    case 'DT':
      return { m: [[per(s.sack, g), 0.25], [per(s.prss, g), 0.3], [per(s.tfl, g), 0.25], [per(s.tk, g), 0.2]], vol: g, k: 6 };
    case 'LB':
      return { m: [[per(s.tk, g), 0.4], [per(s.tfl, g), 0.2], [per(s.pd + s.di, g), 0.15], [per(s.sack + s.prss * 0.3, g), 0.1], [-per(s.mtk, s.tk + s.mtk), 0.15]], vol: g, k: 6 };
    case 'CB':
      return { m: [[per(s.pd, g), 0.35], [per(s.di, g), 0.2], [-per(s.ratA, s.ratN), 0.35], [per(s.tk, g), 0.1]], vol: g, k: 7 };
    case 'FS':
    case 'SS':
      return { m: [[per(s.pd, g), 0.2], [per(s.di, g), 0.2], [-per(s.ratA, s.ratN), 0.2], [per(s.tk, g), 0.25], [-per(s.mtk, s.tk + s.mtk), 0.15]], vol: g, k: 7 };
    case 'K':
      return { m: [[per(s.fgm - s.fgx, s.fga), 0.75], [s.fglong, 0.25]], vol: s.fga, k: 25 };
    case 'P':
      return { m: [[per(s.pnet, s.punts), 0.7], [per(s.pin, s.punts), 0.3]], vol: s.punts, k: 40 };
    default:
      return null;
  }
}

/** Composite quality on an OVR-like scale. `z` is the shrunk performance z-score (null = no stats for this position). */
export function quality(p: RawPlayer, z: number | null): number {
  const [mx, ex] = POS[p.pos].mkt;
  const implied = 60 + 37 * Math.pow(clamp(p.apyPct / mx, 0, 1.05), 1 / ex);
  const prior = draftPrior(p.pick);
  const fade = clamp(p.exp / 4, 0, 1);
  const market = p.rookieDeal ? prior + p.exp * 0.5 : Math.max(implied, prior * 0.35 + implied * 0.65);
  const snap = p.snap * 0.6 + Math.max(p.snapLast, p.snap * 0.8) * 0.4;
  let usage = curve([[0, 54], [0.15, 60], [0.35, 67], [0.6, 73], [0.85, 78], [1, 80]], Math.max(snap, p.snapLast * 0.75));
  if (p.depth === 1) usage += 2;
  else if (p.depth > 2) usage -= 2;
  const perf = z === null ? null : 74 + 8.5 * z;
  const wM = p.rookieDeal ? 0.42 - fade * 0.2 : 0.34;
  const wP = perf === null ? 0 : 0.4;
  const wU = 0.3;
  let q = (market * wM + (perf ?? 0) * wP + usage * wU) / (wM + wP + wU);
  const past = Math.max(0, p.age - POS[p.pos].age[1]);
  const honour = (1.5 * Math.pow(p.pb, 0.65) + 2.4 * Math.pow(p.ap, 0.65)) * clamp(1 - past * 0.12, 0.25, 1);
  q += Math.min(8, honour) * clamp(0.35 + snap, 0.35, 1);
  return q - past * 0.3;
}

function archetype(h: RngHost, p: RawPlayer): string {
  const s = p.s;
  const g = Math.max(1, s.g);
  const c = p.combine;
  switch (p.pos) {
    case 'QB':
      if (per(s.ry, g) > 22) return 'Scrambler';
      if (s.att > 150) return per(s.air, s.att) > 8.4 ? 'Gunslinger' : per(s.cmp, s.att) > 0.67 ? 'Field General' : 'Pocket Passer';
      break;
    case 'RB':
      if (per(s.tgt, g) > 3.6) return 'Receiving Back';
      return p.wt >= 218 ? 'Power Back' : 'Elusive Back';
    case 'WR':
      if (per(s.air, s.tgt) > 12.5 || (c?.forty ?? 9) < 4.37) return 'Deep Threat';
      return p.wt >= 203 ? 'Possession' : 'Slot';
    case 'TE':
      return per(s.tgt, g) > 4 ? 'Receiving TE' : p.wt > 257 ? 'Blocking TE' : 'Balanced';
    case 'DE':
      return per(s.prss + s.sack, g) > 1.6 ? (p.wt < 258 ? 'Speed Rusher' : 'Power Rusher') : p.wt > 268 ? 'Run Stopper' : 'Speed Rusher';
    case 'DT':
      return p.wt >= 325 ? 'Nose Tackle' : per(s.prss, g) > 0.9 ? 'Interior Rusher' : 'Balanced';
    case 'LB':
      return per(s.pd, g) > 0.35 || p.wt < 228 ? 'Coverage LB' : p.wt > 238 ? 'Run Thumper' : 'Field General';
    case 'CB':
      return per(s.tk, g) > 4 && p.wt < 192 ? 'Slot Corner' : p.wt >= 195 ? 'Man Corner' : 'Zone Corner';
    default:
  }
  return rollArch(h, p.pos);
}

const FORTY: [number, number][] = [[4.24, 99], [4.33, 96], [4.4, 93.5], [4.5, 89], [4.6, 85], [4.7, 80.5], [4.85, 74], [5.0, 67], [5.2, 60], [5.45, 52]];

function physicalHints(p: RawPlayer): Partial<Ratings> {
  const c = p.combine;
  const h: Partial<Ratings> = {};
  if (!c) return h;
  const decay = Math.max(0, p.age - 28) * 0.9;
  if (c.forty) {
    h.spd = curve(FORTY, c.forty) - decay;
    h.acc = curve(FORTY, c.forty) + 1 + ((c.broad ?? 118) - 118) * 0.15 - decay;
  }
  if (c.vert) h.jmp = curve([[24, 50], [30, 68], [35, 82], [38, 90], [43, 98]], c.vert) - decay;
  const ag = c.cone ? curve([[6.5, 97], [6.9, 90], [7.2, 82], [7.6, 70], [8.2, 55]], c.cone) : c.shuttle ? curve([[3.95, 97], [4.15, 91], [4.35, 82], [4.6, 70], [5, 55]], c.shuttle) : 0;
  if (ag) h.agi = ag - decay;
  if (c.bench) {
    const heavy = p.wt > 270;
    h.str = curve(heavy ? [[14, 74], [22, 83], [28, 90], [36, 97]] : [[6, 50], [14, 62], [20, 72], [26, 82], [32, 90]], c.bench);
  }
  return h;
}

/** Ranks every player inside his position and produces final ratings. Deterministic for a given input. */
export function deriveAll(players: RawPlayer[], season: number): Map<string, Derived> {
  const out = new Map<string, Derived>();
  const byPos = new Map<Pos, RawPlayer[]>();
  for (const p of players) {
    if (!byPos.has(p.pos)) byPos.set(p.pos, []);
    byPos.get(p.pos)!.push(p);
  }
  for (const [pos, list] of byPos) {
    // z-scores among players with meaningful volume
    const met = list.map((p) => perfMetrics(p));
    const n = met.find((m) => m)?.m.length ?? 0;
    const stats: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const vals = met.filter((m): m is NonNullable<typeof m> => !!m && m.vol >= m.k * 0.6).map((m) => sane(m.m[i][0]));
      const mean = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
      const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, vals.length)) || 1;
      stats.push([mean, sd]);
    }
    const scored = list.map((p, idx) => {
      const m = met[idx];
      let z: number | null = null;
      if (m) {
        z = 0;
        let w = 0;
        m.m.forEach(([v, wt], i) => {
          z! += clamp((sane(v) - stats[i][0]) / stats[i][1], -2.5, 2.8) * wt;
          w += wt;
        });
        z = (z / w) * 1.35 * (m.vol / (m.vol + m.k)) - 0.5 * (m.k / (m.vol + m.k));
      }
      return { p, q: quality(p, z) };
    });
    scored.sort((a, b) => b.q - a.q || (a.p.key < b.p.key ? -1 : 1));
    const slots = Math.max(8, POS[pos].starters * 32);
    const cap = pos === 'FB' || pos === 'LS' ? 88 : 99;
    scored.forEach(({ p, q }, rank) => {
      const h: RngHost = { rng: hashSeed(p.key, season) };
      const byRank = curve(QUANTILE, rank / slots);
      const ovr = Math.round(clamp(byRank * 0.85 + clamp(q, 45, 99) * 0.15, 40, cap));
      const arch = archetype(h, p);
      const hints: Partial<Ratings> = physicalHints(p);
      const s = p.s;
      const g = Math.max(1, s.g);
      const set = (a: Attr, v: number): void => {
        hints[a] = clamp99(v);
      };
      if (pos === 'QB' && s.att > 120) {
        set('sac', ovr + (per(s.cmp, s.att) - 0.65) * 130);
        set('dac', ovr + (per(s.deep, s.att) - 0.095) * 160);
        set('pkt', ovr + (0.068 - per(s.sk, s.att + s.sk)) * 200);
        set('spd', clamp(70 + per(s.ry, g) * 0.55, 58, 93));
        set('cmp', clamp(ovr + 2 + gauss(h, 0, 4) + Math.min(6, p.exp * 0.5), 45, 99));
      }
      if (pos === 'RB' && s.car > 60) {
        set('car', clamp(91 - per(s.rfum, s.car) * 1300, 60, 97));
        set('cth', clamp(58 + per(s.rec, g) * 6, 50, 88));
        set('btk', ovr - 3 + (per(s.rbrk, s.car) - 0.07) * 130);
      }
      if ((pos === 'WR' || pos === 'TE') && s.tgt > 40) set('cth', clamp(ovr + 1 + (per(s.rec, s.tgt) - (pos === 'TE' ? 0.71 : 0.63)) * 40 - per(s.drop, s.tgt) * 40, 50, 99));
      if (pos === 'CB' && g > 6) set('bsk', clamp(ovr - 4 + per(s.di, g) * 28 + per(s.pd, g) * 4, 45, 99));
      if (pos === 'DE' && g > 6) set('prs', clamp(ovr - 2 + (per(s.sack, g) - 0.4) * 12, 45, 99));
      if (pos === 'K' && s.fga > 10) set('kpw', clamp(78 + (s.fglong - 52) * 1.8, 65, 99));
      if (g > 6) set('dis', clamp(88 - per(s.pen, g) * 62 + Math.min(6, p.exp) + gauss(h, 0, 5), 25, 98));
      const games = per(s.g, 17);
      if (p.exp >= 2) set('inj', clamp(62 - games * 18 + gauss(h, 0, 9), 12, 92));
      const r = buildRatings(h, pos, arch, ovr, hints, p.age);
      const [, peakEnd] = POS[pos].age;
      const grow = Math.max(0, 27 - p.age);
      const prior = draftPrior(p.pick);
      const pot = p.age >= Math.min(29, peakEnd) ? ovr : clamp(Math.round(ovr + grow * 1.5 * (0.35 + rand(h) * 0.9) + Math.max(0, prior - ovr) * 0.5 * clamp(1.2 - p.exp * 0.3, 0, 1)), ovr, 99);
      const per0 = rollPersonality(h);
      if (p.exp >= 7) per0.work = clamp99(per0.work + 10);
      per0.lead = clamp99(per0.lead + Math.min(22, p.exp * 2) + (pos === 'QB' ? 10 : 0) + Math.min(8, p.pb * 2));
      per0.ego = clamp99(per0.ego + Math.min(14, (ovr - 78) * 0.6) + (pos === 'WR' || pos === 'CB' ? 6 : 0));
      out.set(p.key, { ovr, pot, arch, r, per: per0, q });
    });
  }
  return out;
}
