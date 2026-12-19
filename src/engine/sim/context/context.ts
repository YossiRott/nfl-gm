/**
 * Context layer: pure functions that turn the situation (crowd, momentum, score, personalities) into modifiers.
 * The play resolver only ever asks this module for numbers, so every psychological effect lives here.
 */
import type { Stadium, Weather } from '../../types';
import { rand, type RngHost } from '../../rng';
import { clamp } from '../../util';
import { CTX, type Mind } from './contextConfig';

// ---------- pre-game ----------
export interface EdgeIn { home: Stadium; away: Stadium; neutral: boolean; slot: string; homeBye: boolean; awayBye: boolean; wx: Weather }
export function miles(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 3959;
}
/** Rating-point edge for the home side [home pts, away pts]. */
export function homeEdge(i: EdgeIn): [number, number] {
  const c = CTX.home;
  let h = i.neutral ? 0 : c.edge;
  let a = 0;
  if (!i.neutral) {
    a -= Math.min(0.5, (miles(i.home, i.away) / 1000) * c.travelPer1000mi);
    a -= Math.min(0.4, Math.abs(i.home.tz - i.away.tz) * c.tz);
    if (i.slot === 'tnf' || i.slot === 'hol') a -= c.shortWeek;
  }
  if (i.homeBye) h += c.bye;
  if (i.awayBye) a += c.bye;
  const rough = i.wx.cond === 'snow' || (i.wx.cond === 'wind' && i.wx.temp < 40) || i.wx.temp < 22;
  const soft = (s: Stadium): boolean => s.dome || s.zone === 'warm';
  if (rough && soft(i.away) && !soft(i.home)) a -= c.climate;
  if (i.wx.cond === 'heat' && i.away.zone === 'cold' && i.home.zone !== 'cold') a -= c.climate * 0.7;
  return [h, a];
}

export interface AttIn { cap: number; hype: number; winPct: number; oppWinPct: number; rival: boolean; playoff: boolean; price: number; basePrice: number; wx: Weather; market: number; prime: boolean; stad: number; noise: number }
export function attendance(i: AttIn): number {
  const c = CTX.attendance;
  let p = c.base + i.hype * c.hype + (i.winPct - 0.4) * c.win + (i.oppWinPct - 0.5) * c.opp + (i.market - 2) * c.market + i.stad * c.stad;
  if (i.rival) p += c.rival;
  if (i.playoff) p += c.playoff;
  if (i.prime) p += c.prime;
  p += (i.price - i.basePrice) * c.price;
  if (i.wx.cond === 'rain' || i.wx.cond === 'snow' || i.wx.temp < 20) p += c.weather;
  p += i.noise * 0.02;
  return Math.round(i.cap * clamp(p, c.min, 1));
}

// ---------- crowd ----------
export interface CrowdIn { attPct: number; passion: number; rival: boolean; prime: boolean; playoff: boolean; dome: boolean; neutral: boolean }
export function crowdBase(i: CrowdIn): number {
  const c = CTX.crowd;
  const imp = (i.rival ? c.importance.rival : 1) * (i.prime ? c.importance.prime : 1) * (i.playoff ? c.importance.playoff : 1);
  const v = c.start * (i.attPct * 100) * (0.55 + (i.passion / 100) * 0.5) * imp * (i.dome ? c.dome : 1);
  return clamp(i.neutral ? v * 0.75 : v, 15, 92);
}
export type CrowdEvent = 'bigPlay' | 'stop' | 'turnover' | 'td' | 'sack' | 'badCall' | 'awayBig' | 'awayTd';
export const crowdHit = (cur: number, e: CrowdEvent): number => clamp(cur + CTX.crowd[e], 5, 100);
/** Moves the crowd toward its resting level; homeMargin < 0 means the home team trails. */
export function crowdDrift(cur: number, base: number, homeMargin: number, secs: number): number {
  const c = CTX.crowd;
  let rest = base;
  if (homeMargin <= -c.blowoutMargin) rest += c.blowoutQuiet * clamp((-homeMargin - 10) / 14, 0.5, 1.6);
  else if (Math.abs(homeMargin) <= 8 && secs < 420) rest += c.lateClose;
  else if (homeMargin >= 24 && secs < 900) rest -= 8;
  return clamp(cur + (clamp(rest, 5, 100) - cur) * c.decay, 5, 100);
}
/** Shrinking attendance once a game is decided. */
export const fansLeft = (att: number, homeMargin: number, secs: number): number =>
  secs < 720 && Math.abs(homeMargin) >= 20 ? Math.round(att * (1 - CTX.crowd.leaveEarly * clamp((Math.abs(homeMargin) - 14) / 14, 0.4, 1.6) * (1 - secs / 900))) : att;

/** False-start / delay multiplier for the offence. `steady` = average composure & awareness of QB and line, `prep` 0..1 noise practice. */
export function noiseMult(crowd: number, isAway: boolean, steady: number, prep: number, psych: number): number {
  if (!isAway) return 0.85;
  const x = ((crowd - 50) / 50) * CTX.crowd.falseStart * psych * (1 - prep * 0.5) * clamp(1.3 - (steady - 65) * 0.02, 0.6, 1.5);
  return clamp(1.12 + x, 0.7, 3);
}
export const noisePressure = (crowd: number, isAway: boolean, steady: number, prep: number, psych: number): number =>
  isAway ? Math.max(0, ((crowd - 50) / 50) * CTX.crowd.pressure * psych * (1 - prep * 0.5) * clamp(1.3 - (steady - 65) * 0.02, 0.6, 1.5)) : 0;
export const crowdDefPts = (crowd: number, defIsHome: boolean, psych: number): number => (defIsHome ? ((crowd - 50) / 50) * CTX.crowd.homeDef * psych : 0);

// ---------- momentum ----------
export type MomEvent = 'big' | 'td' | 'fg' | 'sack' | 'turnover' | 'fourthStop' | 'fourthConv' | 'special' | 'safety' | 'threeOut';
export const momHit = (m: number, e: MomEvent, sign: 1 | -1): number => clamp(m + sign * CTX.momentum[e], -CTX.momentum.cap, CTX.momentum.cap);
export const momDecay = (m: number): number => m * CTX.momentum.decay;
export const momPts = (m: number, psych: number): number => (m / 100) * CTX.momentum.pts * psych;

// ---------- mindset ----------
export interface MindIn {
  cur: Mind; margin: number; maxLead: number; secs: number; oppJustScored: boolean;
  ego: number; disc: number; comp: number; lead: number; cmp: number; age: number; chem: number; mor: number; mot: number;
  whenLead: 'attack' | 'balanced' | 'clock'; whenTrail: 'patient' | 'aggr' | 'rest'; praised: boolean; psych: number;
}
/** A lead feels "big" with fewer points when little time is left. */
export const bigLead = (margin: number, secs: number): boolean => margin >= Math.max(10, CTX.mind.minLead * clamp(0.75 + secs / 5400, 0.75, 1.25));
/** Probabilities of each mindset before the roll; exported for tests and the advisor. */
export function mindOdds(i: MindIn): Partial<Record<Mind, number>> {
  const m = CTX.mind;
  if (i.psych === 0) return { neutral: 1 };
  if (bigLead(i.margin, i.secs)) {
    const k = m.killer;
    const c = m.cocky;
    const killer = k.base + (i.comp - 72) * k.comp + (i.lead - 58) * k.lead + (i.disc - 72) * k.disc + (i.mot - 66) * k.mot + (i.whenLead === 'attack' ? k.attack : i.whenLead === 'clock' ? k.clock : 0);
    const cocky = c.base + (i.ego - 50) * c.ego + (72 - i.disc) * c.disc + (72 - i.cmp) * c.cmp + (26.5 - i.age) * c.young + (58 - i.lead) * c.lead + (62 - i.chem) * c.chem +
      (i.secs > 1800 ? c.early : 0) + (i.whenLead === 'attack' ? c.attack : i.whenLead === 'clock' ? c.clock : 0) + (i.praised ? c.praise : 0);
    const K = clamp(killer, 0.04, 0.7) ;
    const C = clamp(cocky, 0.02, 0.7);
    const s = Math.max(1, K + C + 0.15);
    return { killer: K / s, cocky: C / s, neutral: 1 - (K + C) / s };
  }
  if (i.margin > 0 && i.maxLead >= 14 && i.margin <= i.maxLead * m.panicShrink) {
    const p = clamp(m.panic + (70 - i.cmp) * 0.015, 0.05, 0.75);
    return { panic: p, neutral: 1 - p };
  }
  if (bigLead(-i.margin, i.secs)) {
    const f = m.fight;
    const q = m.quit;
    const F = clamp(f.base + (i.comp - 72) * f.comp + (i.lead - 58) * f.lead + (i.mor - 68) * f.mor + (i.whenTrail === 'aggr' ? f.aggr : 0), 0.05, 0.8);
    const Q = clamp(q.base + (65 - i.mor) * q.mor + (60 - i.chem) * q.chem + (i.secs < 900 && i.margin <= -21 ? q.late : 0) + (i.whenTrail === 'rest' ? q.rest : 0), 0.02, 0.7);
    const s = Math.max(1, F + Q + 0.1);
    return { fight: F / s, quit: Q / s, neutral: 1 - (F + Q) / s };
  }
  return { neutral: 1 };
}
/** Rolled once per drive. Sticky; an opponent's score can wake up a complacent leader. */
export function nextMind(h: RngHost, i: MindIn): Mind {
  const odds = mindOdds(i);
  if (odds.neutral === 1) return 'neutral';
  if (i.cur === 'cocky' && i.oppJustScored && rand(h) < CTX.mind.wake) return rand(h) < 0.5 ? 'killer' : 'neutral';
  if (odds[i.cur] !== undefined && i.cur !== 'neutral' && rand(h) < CTX.mind.stick) return i.cur;
  let r = rand(h);
  for (const k of Object.keys(odds) as Mind[]) {
    r -= odds[k]!;
    if (r < 0) return k;
  }
  return 'neutral';
}
export function mindFx(m: Mind, psych: number): { off: number; def: number; pen: number; taunt: number; drop: number; cmp: number; int: number; deep: number } {
  const f = CTX.mind.fx[m];
  const mul = (x: number): number => 1 + (x - 1) * psych;
  return { off: f.off * psych, def: f.def * psych, pen: mul(f.pen), taunt: mul(f.taunt), drop: mul(f.drop), cmp: f.cmp * psych, int: mul(f.int), deep: f.deep * psych };
}

// ---------- clutch & kicks ----------
/** 0..1: how much the moment weighs. */
export function clutchLevel(margin: number, secs: number, q: number, playoff: boolean, prime: boolean): number {
  let c = 0;
  if (Math.abs(margin) <= 8 && q >= 4) c = secs <= 120 ? 1 : secs <= 420 ? 0.5 : 0.15;
  if (playoff) c += 0.25;
  if (prime) c += 0.1;
  return clamp(c, 0, 1.25);
}
export const clutchPts = (cmp: number, level: number, psych: number): number => (cmp - 75) * CTX.clutch.perPoint * level * psych;
export function kickAdj(cmp: number, level: number, iced: boolean, crowd: number, isAway: boolean, psych: number): number {
  let a = (cmp - 76) * CTX.kicker.clutch * level;
  if (iced) a -= Math.max(0, 88 - cmp) * CTX.kicker.ice;
  if (isAway) a -= Math.max(0, (crowd - 55) / 45) * CTX.kicker.crowd;
  return a * psych;
}

// ---------- halftime speech ----------
export type Speech = 'calm' | 'fire' | 'challenge' | 'praise';
/** Returns [effect -1..1, message key]. Motivation makes a good fit better and a bad fit less harmful. */
export function speechEffect(h: RngHost, s: Speech, margin: number, mind: Mind, mot: number): number {
  let fit = 0;
  if (s === 'calm') fit = mind === 'panic' ? 1 : margin < 0 && margin > -11 ? 0.5 : margin > 10 ? -0.1 : 0.3;
  if (s === 'fire') fit = margin <= -7 ? 0.8 : margin >= 14 ? -0.3 : 0.35;
  if (s === 'challenge') fit = mind === 'cocky' ? 1 : margin >= 10 ? 0.6 : margin <= -17 ? -0.5 : 0.2;
  if (s === 'praise') fit = mind === 'cocky' ? -1 : margin >= 14 ? -0.4 : margin >= 0 ? 0.5 : margin > -8 ? 0.4 : -0.2;
  return clamp(fit + (mot - 66) * 0.01 + (rand(h) - 0.5) * 0.5, -1, 1);
}
export const MOOD_LABEL: Record<Mind, string> = { neutral: 'Steady', killer: 'Locked in', cocky: 'Cocky', panic: 'Rattled', fight: 'Fired up', quit: 'Deflated' };
