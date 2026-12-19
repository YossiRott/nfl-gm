/**
 * Play-by-play simulator. `Sim` wraps a serialisable GameState; every call to step() resolves exactly one event
 * (kick-off, snap, try, half-time). The user may pass a call; otherwise the coordinators decide (see playcall.ts).
 */
import type { Attr, Game, League, Player, StatKey, Team } from '../types';
import { chance, gauss, hashSeed, pick, rand, randInt, weighted } from '../rng';
import { avg, clamp, curve } from '../util';
import { t } from '../../i18n/en';
import { EP, SIM, type DefCall, type OffCall, type Pkg, type PlayType } from './simConfig';
import { newBox, type GameState, type SideState } from './state';
import { CTX } from './context/contextConfig';
import {
  attendance, clutchLevel, clutchPts, crowdBase, crowdDefPts, crowdDrift, crowdHit, homeEdge, kickAdj, mindFx, momDecay, momHit, momPts, nextMind, noiseMult, noisePressure, bigLead,
  type MomEvent,
} from './context/context';
import { allOf, findP, modSum, perk, shortName } from '../league/core';
import { fitDelta } from '../players/fit';
import { inactivesFor } from '../league/depth';
import { hurtPenalty, rollInjury } from './injuries';
import { injuryFactor, motivation, staffVal } from '../staff/staff';
import { aiDef, aiFourth, aiOff } from './playcall';
import { makeWeather } from './weather';
import { isRival } from '../league/rivals';

export interface Input {
  off?: OffCall;
  def?: DefCall;
  pat?: 1 | 2;
  onside?: boolean;
}
export interface Lineup {
  qb: Player; rb: Player[]; fb: Player | null; wr: Player[]; te: Player[]; ol: Player[];
  dl: Player[]; lb: Player[]; cb: Player[]; nb: Player | null; db6: Player | null; fs: Player; ss: Player; gl: Player | null;
  k: Player; p: Player; kr: Player; pr: Player;
  pass: number; run: number; steady: number; // unit ratings
  rush: Record<Pkg, number>; stop: Record<Pkg, number>; tackle: number; front: number;
}
export interface SideCtx {
  tm: Team; by: Map<number, Player>; d: Record<number, number>; act: Player[]; lu: Lineup; prep: Record<string, number>; oc: number; dc: number; mot: number;
  mind: { ego: number; disc: number; comp: number; lead: number; cmp: number; age: number; mor: number };
}
interface Result {
  kind: 'run' | 'pass' | 'inc' | 'int' | 'sack' | 'scramble';
  type: PlayType; gain: number; by: Player | null; tgt: Player | null; def: Player | null; press: Player | null;
  fumble: boolean; drop: boolean; oob: boolean; retYds: number; pd: boolean; away: boolean; air: number;
}

const ctxCache = new WeakMap<GameState, Sim>();
export function simFor(lg: League, gs: GameState): Sim {
  let s = ctxCache.get(gs);
  if (!s || s.lg !== lg) {
    s = new Sim(lg, gs);
    ctxCache.set(gs, s);
  }
  return s;
}

export function newGame(lg: League, g: Game, user: 0 | 1 | -1, mode: GameState['mode']): GameState {
  const h = { rng: hashSeed(lg.seed, g.y, g.gid, lg.tick) };
  const home = lg.teams[g.h];
  const away = lg.teams[g.a];
  const wx = g.wx ?? makeWeather(h, home.stadium, g.wk);
  const playoff = g.wk >= 19;
  const prime = ['snf', 'mnf', 'tnf', 'hol'].includes(g.slot);
  const rival = isRival(home, away);
  const wp = (tm: Team): number => (tm.w + tm.l + tm.t ? (tm.w + tm.t / 2) / (tm.w + tm.l + tm.t) : 0.5);
  const pre = g.wk < 1;
  const att = Math.round(
    attendance({ cap: home.stadium.cap, hype: home.hype, winPct: wp(home), oppWinPct: wp(away), rival, playoff, price: home.ticket, basePrice: 110 + home.market * 15, wx, market: home.market, prime, stad: home.fac.stad, noise: gauss(h) }) * (pre ? 0.82 : 1),
  );
  const cb = crowdBase({ attPct: att / home.stadium.cap, passion: home.passion, rival, prime, playoff, dome: home.stadium.dome, neutral: !!g.neutral }) * (pre ? 0.75 : 1);
  const hadBye = (tid: number): boolean => g.wk > 1 && g.wk < 19 && !lg.games.some((x) => x.wk === g.wk - 1 && (x.h === tid || x.a === tid));
  const [eh, ea] = homeEdge({ home: home.stadium, away: away.stadium, neutral: !!g.neutral, slot: g.slot, homeBye: hadBye(g.h), awayBye: hadBye(g.a), wx });
  const side = (tm: Team): SideState => ({
    tid: tm.tid, score: 0, to: 3, mom: 0, mind: 'neutral', maxLead: 0, box: newBox(), lines: {}, fat: {}, out: {}, bench: [], qb: 0, uns: {}, ejected: [], plan: { ...tm.plan }, anger: 0, speech: 0, speechLeft: 0, praised: false, ch: 2, ds: 0, cockyDrives: 0, hurry: false, sum: { fpen: 0, fto: 0, fpts: 0 },
  });
  const firstRecv = chance(h, 0.5) ? 1 : 0;
  const psych = lg.set.arcade ? 1.4 : CTX.psychScale[lg.set.psych];
  return {
    rng: h.rng, gid: g.gid, wk: g.wk, q: 1, clock: SIM.quarter, ot: false, otPoss: [false, false], side: [side(away), side(home)], poss: firstRecv, ball: 30, down: 1, dist: 10, phase: 'kick', kicking: firstRecv ? 0 : 1, firstRecv, safetyKick: false,
    running: false, twoMin: false, snap: 0, wx, att, cap: home.stadium.cap, crowd: cb, crowdBase: cb, edge: [ea, eh], rival, prime, playoff, psych, neutral: !!g.neutral, log: [], scoring: [], wps: [0.5], inj: [], susp: [], fouls: [], notes: [],
    drive: { start: 30, plays: 0, yards: 0, secs: 0, q: 1, side: firstRecv }, drives: [], last: { text: '', gain: 0, kind: '', flag: '', ctx: '' }, chal: null, iced: false, lastScored: -1, user, mode, auto: { until: null, n: 0, side: 2, drives: 0 }, big4: [0, 0], logAll: user >= 0, keySeen: '', defCall: '',
  };
}

const FAT = 36;

export class Sim {
  c = [] as unknown as [SideCtx, SideCtx];
  private undo: [0 | 1, number, StatKey, number][] = [];
  private boxUndo: [0 | 1, 'ry' | 'ra' | 'py' | 'pa' | 'pc' | 'fd', number][] = [];
  constructor(public lg: League, public gs: GameState) {
    const now = gs.mark ? this.snapshot() : '';
    if (gs.mark) this.restore(gs.mark);
    this.build(0);
    this.build(1);
    if (now) this.restore(now);
    else this.remember();
  }
  /** Everything lineup() reads from the game state. */
  private snapshot(): string {
    const { q, clock, snap, side } = this.gs;
    return JSON.stringify({ q, clock, snap, side: side.map(({ fat, out, bench, ejected, qb, score, ds }) => ({ fat, out, bench, ejected, qb, score, ds })) });
  }
  private restore(s: string): void {
    const { side, ...g } = JSON.parse(s) as Pick<GameState, 'q' | 'clock' | 'snap' | 'side'>;
    Object.assign(this.gs, g);
    for (const i of [0, 1] as const) Object.assign(this.gs.side[i], side[i]);
  }
  private remember(): void {
    if (this.gs.logAll) this.gs.mark = this.snapshot();
  }

  // ------------------------------------------------------------------ setup
  private build(s: 0 | 1): void {
    const { lg, gs } = this;
    const tm = lg.teams[gs.side[s].tid];
    const sit = inactivesFor(lg, tm);
    const pre = gs.wk < 1;
    const act = allOf(lg, tm.tid).filter((p) => p.st === 'A' && (!sit.has(p.id) || (pre && !p.inj && !p.susp)));
    const d: Record<number, number> = {};
    const bias = lg.user === tm.tid ? [1.5, 0, -0.7, -1.5][lg.set.diff] : 0;
    const form = gauss({ rng: hashSeed(lg.seed, gs.gid, s) }, 0, 1.7);
    const chem = (tm.chem - 60) * 0.028;
    const mods = modSum(lg, `perf:${tm.tid}`) + (lg.user === tm.tid ? perk(lg, 'tactician') * 0.12 : 0);
    for (const p of act) {
      const ctr = p.ct && p.ct.yrs[p.ct.yrs.length - 1].y === lg.season && p.ct.kind !== 'ps' ? (p.per.ego > 70 && p.mor < 50 ? -0.8 : 0.5) : 0;
      d[p.id] = fitDelta(p, tm) + (p.mor - 70) * 0.032 - hurtPenalty(p.inj) + chem + bias + ctr + mods - p.fat * 0.02 + form + (gs.edge[s] ?? 0) + (gs.playoff && p.exp < 3 ? CTX.clutch.playoffNerves * gs.psych * 0.6 : 0);
    }
    const ctx: SideCtx = {
      tm, by: new Map(act.map((p) => [p.id, p])), d, act, lu: null as unknown as Lineup, prep: tm.prep, oc: staffVal(lg, tm.tid, 'OC', 'call'), dc: staffVal(lg, tm.tid, 'DC', 'call'), mot: motivation(lg, tm),
      mind: { ego: 50, disc: 72, comp: 72, lead: 58, cmp: 72, age: 26.5, mor: 70 },
    };
    this.c[s] = ctx;
    ctx.lu = this.lineup(s, ctx);
    const first = [...ctx.lu.wr, ...ctx.lu.ol, ...ctx.lu.dl, ...ctx.lu.lb, ...ctx.lu.cb, ctx.lu.qb, ctx.lu.rb[0], ctx.lu.fs, ctx.lu.ss];
    const captains = tm.captains.map((id) => ctx.by.get(id)).filter((p): p is Player => !!p);
    // fixed at kick-off and stored with the game, so a resumed game keeps the same team character
    ctx.mind = gs.side[s].base ??= {
      ego: avg(first.map((p) => p.per.ego)), disc: avg(first.map((p) => p.r.dis)), comp: avg(first.map((p) => p.per.comp)), cmp: avg(first.map((p) => p.r.cmp)), age: avg(first.map((p) => lg.season - p.born)), mor: avg(first.map((p) => p.mor)),
      lead: avg(first.map((p) => p.per.lead)) * 0.6 + (captains.length ? avg(captains.map((p) => p.per.lead)) : 50) * 0.4,
    };
  }
  avail(s: 0 | 1, id: number): boolean {
    const x = this.gs.side[s];
    return !(x.out[id] > this.gs.snap) && !x.bench.includes(id) && !x.ejected.includes(id);
  }
  /** rating incl. all static deltas and fatigue */
  r(s: 0 | 1, p: Player, a: Attr): number {
    const f = this.gs.side[s].fat[p.id] ?? 0;
    return p.r[a] + (this.c[s].d[p.id] ?? 0) - (f > FAT ? (f - FAT) * 0.14 : 0);
  }
  resting(s: 0 | 1): boolean {
    const { gs } = this;
    const m = gs.side[s].score - gs.side[1 - s].score;
    if (gs.wk < 1) return gs.q >= 2 || (gs.wk !== -2 && gs.q === 1 && gs.side[s].ds > 1);
    if (gs.q !== 4) return false;
    const pl = gs.side[s].plan;
    if (m >= 17 && pl.lead === 'clock' && gs.clock < 600) return true;
    if (m <= -17 && pl.trail === 'rest' && gs.clock < 600) return true;
    return (Math.abs(m) >= 25 && gs.clock < 480) || (m >= 21 && gs.clock < 240);
  }
  private lineup(s: 0 | 1, ctx: SideCtx): Lineup {
    const { gs } = this;
    const side = gs.side[s];
    const rest = this.resting(s);
    const get = (slot: keyof Team['depth'], skip = 0): Player[] => {
      const l = (ctx.tm.depth[slot] ?? []).map((id) => ctx.by.get(id)).filter((p): p is Player => !!p && this.avail(s, p.id));
      return rest && skip && l.length > skip ? [...l.slice(skip), ...l.slice(0, skip)] : l;
    };
    const used = new Set<number>();
    const take = (l: Player[], n: number, alt: () => Player[]): Player[] => {
      const o: Player[] = [];
      for (const p of l) if (o.length < n && !used.has(p.id)) {
        o.push(p);
        used.add(p.id);
      }
      if (o.length < n) for (const p of alt()) if (o.length < n && !used.has(p.id)) {
        o.push(p);
        used.add(p.id);
      }
      return o;
    };
    const anyone = (f: (p: Player) => number) => (): Player[] => ctx.act.filter((p) => this.avail(s, p.id)).sort((a, b) => f(b) - f(a));
    const heavy = anyone((p) => p.r.rbk + p.r.pbk);
    const fast = anyone((p) => p.r.cth + p.r.spd);
    const cover = anyone((p) => p.r.man + p.r.zon);
    const big = anyone((p) => p.r.shd + p.r.tck);
    let qbs = get('QB', 1);
    if (side.qb) qbs = [...qbs.filter((p) => p.id === side.qb), ...qbs.filter((p) => p.id !== side.qb)];
    const qb = take(qbs, 1, anyone((p) => p.r.sac + p.r.mac + p.r.thp))[0];
    const ol = (['LT', 'LG', 'C', 'RG', 'RT'] as const).map((x) => take(get(x, 1), 1, heavy)[0]);
    const rb = take(get('RB', 1), 3, () => []);
    if (!rb.length) rb.push(...take(get('FB'), 1, fast));
    const fb = take(get('FB'), 1, () => [])[0] ?? null;
    const wr = take(get('WR', 2), 5, fast);
    const te = take(get('TE', 1), 2, heavy);
    // defensive line rotates when tired
    const tired = (l: Player[], n: number): Player[] => {
      const a = [...l];
      const rot = side.plan.rot / 100;
      for (let i = 0; i < n && i + n < a.length; i++) {
        const gap = this.r(s, a[i], 'shd') + this.r(s, a[i], 'prs') - this.r(s, a[i + n], 'shd') - this.r(s, a[i + n], 'prs');
        if ((side.fat[a[i].id] ?? 0) > 44 - rot * 14 && (side.fat[a[i + n].id] ?? 0) < 34 && gap < 16 + rot * 22) [a[i], a[i + n]] = [a[i + n], a[i]];
      }
      return a;
    };
    const de = take(tired(get('DE', 2), 2), 2, big);
    const dt = take(tired(get('DT', 2), 2), 2, big);
    const lb = take(get('LB', 2), 3, big);
    const cb = take(get('CB', 1), 2, cover);
    const fs = take(get('FS', 1), 1, cover)[0];
    const ss = take(get('SS', 1), 1, cover)[0];
    const nb = take(get('NB'), 1, cover)[0] ?? null;
    const db6 = take(get('DB6'), 1, cover)[0] ?? null;
    const gl = take(get('GL'), 1, big)[0] ?? null;
    const first = (l: Player[], d: Player): Player => l[0] ?? d;
    const R = (p: Player, a: Attr): number => this.r(s, p, a);
    const pass = ol.reduce((x, p, i) => x + (R(p, 'pbk') * 0.8 + R(p, 'awr') * 0.1 + R(p, 'agi') * 0.1 + 2) * (i === 0 ? 1.25 : i === 4 ? 1.1 : 0.9), 0) / 5.05;
    const run = ol.reduce((x, p) => x + R(p, 'rbk') * 0.8 + R(p, 'str') * 0.2 - 2, 0) / 5 + (R(te[0], 'rbk') - 70) * 0.08;
    const rushOf = (l: Player[]): number => avg(l.map((p) => R(p, 'prs') * 0.78 + R(p, 'acc') * 0.12 + R(p, 'str') * 0.1));
    const stopOf = (l: Player[]): number => avg(l.map((p) => (/^(DE|DT)$/.test(p.pos) ? R(p, 'shd') * 0.5 + R(p, 'str') * 0.25 + R(p, 'tck') * 0.25 : R(p, 'tck') * 0.45 + R(p, 'pur') * 0.3 + R(p, 'rec') * 0.25)));
    const dl = [...de, ...dt];
    const rush = rushOf(dl);
    const stop = { base: stopOf([...dl, ...lb, ss]), nickel: stopOf([...dl, ...lb.slice(0, 2), ss]), dime: stopOf([...dl, lb[0], ss]), goal: stopOf([...dl, ...(gl ? [gl] : []), ...lb]) };
    return {
      qb, rb, fb, wr, te, ol, dl, lb, cb, nb, db6, fs, ss, gl, k: first(get('K'), anyone((p) => p.r.kac)()[0]), p: first(get('P'), anyone((p) => p.r.ppw)()[0]), kr: first(get('KR'), wr[0]), pr: first(get('PR'), wr[0]),
      pass, run, steady: avg([qb, ...ol].map((p) => p.r.cmp * 0.5 + p.r.awr * 0.5)), rush: { base: rush, nickel: rush + 0.6, dime: rush + 0.8, goal: rush - 2 }, stop, tackle: avg([...lb, ...cb, fs, ss].map((p) => R(p, 'tck'))), front: rush,
    };
  }
  refresh(): void {
    this.c[0].lu = this.lineup(0, this.c[0]);
    this.c[1].lu = this.lineup(1, this.c[1]);
    this.remember();
  }

  // ------------------------------------------------------------------ bookkeeping
  st(s: 0 | 1, p: Player | null | undefined, k: StatKey, n = 1): void {
    if (!p || !n) return;
    const l = (this.gs.side[s].lines[p.id] ??= {});
    if (k === 'plg' || k === 'rlg' || k === 'rclg' || k === 'fglg') l[k] = Math.max(l[k] ?? 0, n);
    else {
      l[k] = (l[k] ?? 0) + n;
      this.undo.push([s, p.id, k, n]);
    }
  }
  private bx(s: 0 | 1, k: 'ry' | 'ra' | 'py' | 'pa' | 'pc' | 'fd', n: number): void {
    this.gs.side[s].box[k] += n;
    this.boxUndo.push([s, k, n]);
  }
  secsLeft(): number {
    const { q, clock, ot } = this.gs;
    return ot ? clock : (4 - q) * SIM.quarter + clock;
  }
  margin(s: 0 | 1): number {
    return this.gs.side[s].score - this.gs.side[1 - s].score;
  }
  homeWp(): number {
    const { gs } = this;
    const sgn = gs.poss === 1 ? 1 : -1;
    const ep = gs.phase === 'play' ? curve(EP, gs.ball) * (gs.down === 4 ? 0.3 : gs.down === 3 ? 0.75 : 1) * sgn : 0;
    return winProb(this.margin(1), ep, this.secsLeft(), (gs.edge[1] - gs.edge[0]) * 1.6 + (this.lg.teams[gs.side[1].tid].elo - this.lg.teams[gs.side[0].tid].elo) / 42);
  }
  private say(text: string, kind: string, gain = 0, force = false): void {
    const { gs } = this;
    gs.last = { text, gain, kind, flag: gs.last.flag, ctx: gs.last.ctx };
    const scoring = ['td', 'fg', 'safety', 'pat'].includes(kind);
    if (!gs.logAll && !scoring && !force) return;
    const e = { q: gs.q, c: Math.round(gs.clock), o: gs.drive.side, d: gs.down, y: gs.dist, b: gs.ball, t: text, s: [gs.side[0].score, gs.side[1].score] as [number, number], k: kind, g: gain, wp: Math.round(this.homeWp() * 100) };
    if (gs.logAll) gs.log.push(e);
    if (scoring) gs.scoring.push(e);
  }
  private n(p: Player | null | undefined): string {
    return p ? shortName(p) : '';
  }
  private tmAbbr(s: 0 | 1): string {
    return this.c[s].tm.abbr;
  }
  private mom(s: 0 | 1, e: MomEvent): void {
    const { gs } = this;
    gs.side[s].mom = momHit(gs.side[s].mom, e, 1);
    gs.side[1 - s].mom = momHit(gs.side[1 - s].mom, e, -1);
    const home = s === 1;
    if (gs.neutral) return;
    if (e === 'td') gs.crowd = crowdHit(gs.crowd, home ? 'td' : 'awayTd');
    else if (e === 'turnover') gs.crowd = crowdHit(gs.crowd, home ? 'turnover' : 'awayBig');
    else if (e === 'sack' && home) gs.crowd = crowdHit(gs.crowd, 'sack');
    else if (e === 'fourthStop' && home) gs.crowd = crowdHit(gs.crowd, 'stop');
    else if (e === 'big' || e === 'special') gs.crowd = crowdHit(gs.crowd, home ? 'bigPlay' : 'awayBig');
  }

  // ------------------------------------------------------------------ public control
  /** What does the engine need from a human on `side` right now? */
  need(side: 0 | 1): 'off' | 'def' | 'fourth' | 'pat' | 'half' | 'kick' | null {
    const { gs } = this;
    if (gs.phase === 'over') return null;
    if (gs.phase === 'half') return 'half';
    if (gs.phase === 'pat') return gs.poss === side ? 'pat' : null;
    if (gs.phase === 'kick') return gs.kicking === side && this.margin(side) < 0 && gs.q === 4 && gs.clock < 300 ? 'kick' : null;
    return gs.poss === side ? (gs.down === 4 ? 'fourth' : 'off') : 'def';
  }
  timeout(s: 0 | 1, calm = false): boolean {
    const { gs } = this;
    const x = gs.side[s];
    if (x.to <= 0 || gs.phase === 'over') return false;
    x.to--;
    gs.running = false;
    const o = gs.side[1 - s];
    if (o.mom > 0) o.mom *= 1 - CTX.momentum.timeoutCalm * (calm ? 1 : 0.45);
    if (x.mom < 0) x.mom *= 1 - CTX.momentum.timeoutCalm * (calm ? 1 : 0.45);
    if (calm && x.mind === 'panic') x.mind = 'neutral';
    if (gs.poss !== s && gs.down === 4) gs.iced = true;
    this.say(calm ? t('{team} call a timeout to settle things down.', { team: this.tmAbbr(s) }) : t('Timeout, {team}.', { team: this.tmAbbr(s) }), 'to');
    return true;
  }
  substitute(s: 0 | 1, out: number, back = false): void {
    const x = this.gs.side[s];
    if (back) x.bench = x.bench.filter((i) => i !== out);
    else if (!x.bench.includes(out)) x.bench.push(out);
    this.refresh();
  }
  setQb(s: 0 | 1, pid: number): void {
    this.gs.side[s].qb = pid;
    this.gs.side[s].bench = this.gs.side[s].bench.filter((i) => i !== pid);
    this.refresh();
  }

  // ------------------------------------------------------------------ main step
  step(inp: Input = {}): void {
    const { gs } = this;
    if (gs.phase === 'over') return;
    gs.last = { text: '', gain: 0, kind: '', flag: '', ctx: '' };
    if (gs.phase !== 'half') gs.chal = null;
    this.undo = [];
    this.boxUndo = [];
    if (gs.phase === 'half') {
      gs.phase = 'kick';
      gs.q = 3;
      gs.clock = SIM.quarter;
      gs.kicking = gs.firstRecv;
      gs.side[0].to = gs.side[1].to = 3;
      for (const s of gs.side) for (const k in s.fat) s.fat[k] *= 0.45;
      return;
    }
    if (gs.phase === 'kick') return this.kickoff(inp.onside);
    if (gs.phase === 'pat') return this.tryPat(inp.pat);
    this.snap(inp);
  }

  private startDrive(s: 0 | 1, ball: number): void {
    const { gs } = this;
    this.closeDrive('');
    gs.poss = s;
    gs.ball = clamp(Math.round(ball), 1, 99);
    gs.down = 1;
    gs.dist = Math.min(10, 100 - gs.ball);
    gs.phase = 'play';
    gs.running = false;
    gs.drive = { start: gs.ball, plays: 0, yards: 0, secs: 0, q: gs.q, side: s };
    gs.side[s].ds++;
    if (gs.ot) gs.otPoss[s] = true;
    // resting units recover
    for (const k of [0, 1] as const) {
      const x = gs.side[k];
      for (const id in x.fat) x.fat[id] = Math.max(0, x.fat[id] - 17);
      this.mindset(k);
    }
    this.refresh();
  }
  private mindset(s: 0 | 1): void {
    const { gs } = this;
    const x = gs.side[s];
    const m = this.c[s].mind;
    const margin = this.margin(s);
    x.maxLead = Math.max(x.maxLead, margin);
    const prev = x.mind;
    x.mind = nextMind(gs, {
      cur: x.mind, margin, maxLead: x.maxLead, secs: this.secsLeft(), oppJustScored: gs.lastScored === 1 - s, ...m, chem: this.c[s].tm.chem, mot: this.c[s].mot, whenLead: x.plan.lead, whenTrail: x.plan.trail, praised: x.praised, psych: gs.psych,
    });
    if (x.mind === 'cocky') x.cockyDrives++;
    if (x.mind !== prev && gs.logAll && x.mind !== 'neutral') {
      const k = { killer: '{team} look locked in. No let-up.', cocky: '{team} are starting to showboat with this lead.', panic: '{team} look rattled as the lead melts away.', fight: '{team} refuse to go away.', quit: 'Heads are down on the {team} sideline.' }[x.mind];
      gs.last.ctx = t(k, { team: this.tmAbbr(s) });
    }
  }
  private closeDrive(res: string): void {
    const { gs } = this;
    const d = gs.drive;
    if (!d.plays && !res) return;
    if (d.plays) {
      const lo = this.c[d.side].lu;
      const ld = this.c[1 - d.side].lu;
      const os = d.side;
      const ds = (1 - d.side) as 0 | 1;
      const n = d.plays;
      const snaps = (s: 0 | 1, l: (Player | null | undefined)[], f: number): void => {
        for (const p of l) if (p) this.st(s, p, 'snp', Math.max(1, Math.round(n * f)));
      };
      snaps(os, [lo.qb, ...lo.ol], 1);
      snaps(os, lo.wr.slice(0, 2), 0.9);
      snaps(os, [lo.wr[2], lo.te[0]], 0.72);
      snaps(os, [lo.wr[3], lo.te[1], lo.fb], 0.2);
      snaps(os, [lo.rb[0]], 0.64);
      snaps(os, [lo.rb[1]], 0.32);
      snaps(ds, [...ld.cb, ld.fs, ld.ss, ld.lb[0], ld.lb[1]], 0.95);
      snaps(ds, ld.dl, 0.8);
      snaps(ds, [ld.nb], 0.62);
      snaps(ds, [ld.lb[2]], 0.35);
    }
    gs.drives.push({ side: d.side, start: d.start, end: gs.poss === d.side ? gs.ball : 100 - gs.ball, plays: d.plays, res });
    gs.side[d.side].box.top += d.secs;
    gs.drive = { ...d, plays: 0 };
  }

  // ------------------------------------------------------------------ clock
  private tick(sec: number): void {
    const { gs } = this;
    const before = gs.clock;
    gs.clock = Math.max(0, gs.clock - sec);
    gs.drive.secs += before - gs.clock;
    if ((gs.q === 2 || gs.q === 4) && before > 120 && gs.clock <= 120) {
      gs.clock = Math.min(120, Math.max(gs.clock, 112));
      gs.running = false;
    }
  }
  /** Returns true when the quarter ended (and possibly the half / game). */
  private quarterEnd(): boolean {
    const { gs } = this;
    if (gs.clock > 0 || gs.phase === 'over') return false;
    if (gs.phase === 'pat') return false;
    gs.running = false;
    if (gs.ot) {
      if (this.margin(0) !== 0 || !gs.playoff) this.finish();
      else {
        gs.clock = SIM.quarter;
        gs.q++;
      }
      return true;
    }
    if (gs.q === 1 || gs.q === 3) {
      gs.q++;
      gs.clock = SIM.quarter;
      return true;
    }
    if (gs.q === 2) {
      this.closeDrive('half');
      gs.phase = 'half';
      for (const s of gs.side) s.hurry = false;
      this.say(t('Half-time: {a} {x}, {h} {y}.', { a: this.tmAbbr(0), x: gs.side[0].score, h: this.tmAbbr(1), y: gs.side[1].score }), 'half');
      return true;
    }
    if (this.margin(0) === 0) {
      this.closeDrive('');
      gs.ot = true;
      gs.q = 5;
      gs.clock = gs.playoff ? SIM.quarter : 600;
      gs.phase = 'kick';
      gs.kicking = chance(gs, 0.5) ? 1 : 0;
      gs.side[0].to = gs.side[1].to = 2;
      this.say(t('We are going to overtime!'), 'ot', 0);
    } else this.finish();
    return true;
  }
  private finish(): void {
    const { gs } = this;
    this.closeDrive('end');
    gs.phase = 'over';
    gs.clock = 0;
    this.say(t('Final: {a} {x}, {h} {y}.', { a: this.tmAbbr(0), x: gs.side[0].score, h: this.tmAbbr(1), y: gs.side[1].score }), 'final');
  }
  private score(s: 0 | 1, pts: number): void {
    const { gs } = this;
    const x = gs.side[s];
    x.score += pts;
    while (x.box.q.length < gs.q) {
      gs.side[0].box.q.push(0);
      gs.side[1].box.q.push(0);
    }
    x.box.q[gs.q - 1] += pts;
    if (pts > 1) gs.lastScored = s;
    if (gs.side[1 - s].mind === 'cocky') gs.side[1 - s].sum.fpts += pts;
    if (gs.q === 4) for (const k of [0, 1] as const) gs.big4[k] = Math.max(gs.big4[k], this.margin(k));
  }
  /** Overtime ends once somebody leads and both teams have had the ball. */
  private otDone(): boolean {
    const { gs } = this;
    const m = this.margin(0);
    if (!gs.ot || m === 0) return false;
    if (!gs.otPoss[m > 0 ? 1 : 0]) return false;
    this.finish();
    return true;
  }

  // ------------------------------------------------------------------ kicks
  private kickoff(onside?: boolean): void {
    const { gs } = this;
    const s = gs.kicking;
    const r = (1 - s) as 0 | 1;
    gs.drive = { ...gs.drive, side: s, plays: 0 };
    const K = this.c[s].lu.k;
    const late = gs.q === 4 && this.margin(s) < 0 && (gs.clock < 130 || (this.margin(s) <= -9 && gs.clock < 260));
    const go = onside ?? ((s !== gs.user && late && gs.q === 4) || chance(gs, gs.side[s].plan.onside / 2500));
    if (go && !gs.safetyKick) {
      this.tick(3);
      if (chance(gs, SIM.kick.onside + (gs.side[s].plan.onside / 100) * 0.06)) {
        this.say(t('Onside kick... recovered by {team}!', { team: this.tmAbbr(s) }), 'kick', 0);
        this.mom(s, 'special');
        this.startDrive(s, 47);
      } else {
        this.say(t('Onside kick, recovered by {team}.', { team: this.tmAbbr(r) }), 'kick', 0);
        this.startDrive(r, 53);
      }
      if (this.quarterEnd()) return;
      return;
    }
    const kr = this.c[r].lu.kr;
    const agg = gs.side[r].plan.ret / 100;
    let spot: number;
    const tb = SIM.kick.touchback + (K.r.kpw - 78) * 0.008 - (agg - 0.5) * 0.25 - gs.wx.wind * 0.004;
    if (gs.safetyKick) {
      spot = clamp(gauss(gs, 38, 7), 20, 60);
      this.tick(5);
      this.say(t('Free kick returned to the {y}.', { y: yl(spot) }), 'kick');
    } else if (chance(gs, tb)) {
      spot = SIM.kick.tbSpot;
      this.say(t('Kickoff by {k}: touchback.', { k: this.n(K) }), 'kick');
    } else {
      const ret = gauss(gs, SIM.kick.retMean + (slotSpeed(kr) - 85) * 0.15 + (this.c[r].prep.st ?? 0) * 0.5 - (this.c[s].prep.st ?? 0) * 0.5, SIM.kick.retSd);
      this.st(r, kr, 'krn');
      this.tick(6);
      if (chance(gs, SIM.kick.retTd * (0.5 + agg) * (1 + (slotSpeed(kr) - 85) * 0.05))) {
        this.st(r, kr, 'kry', 99);
        this.st(r, kr, 'krtd');
        this.closeDrive('');
        gs.poss = r;
        gs.ball = 99;
        if (gs.ot) gs.otPoss[r] = true;
        this.touchdown(r, t('{p} takes the kickoff all the way back! Touchdown, {team}!', { p: this.n(kr), team: this.tmAbbr(r) }), 99);
        this.mom(r, 'special');
        return;
      }
      spot = clamp(ret + (chance(gs, 0.05) ? randInt(gs, 12, 35) : 0), 8, 80);
      this.st(r, kr, 'kry', Math.round(spot));
      if (chance(gs, 0.006 + agg * 0.005)) {
        this.st(r, kr, 'fum');
        this.st(r, kr, 'fl');
        gs.side[r].box.fl++;
        this.say(t('{p} fumbles the kickoff return! {team} recover.', { p: this.n(kr), team: this.tmAbbr(s) }), 'turnover');
        this.mom(s, 'special');
        this.startDrive(s, 100 - spot);
        this.quarterEnd();
        return;
      }
      this.say(t('{p} returns the kickoff to the {y}.', { p: this.n(kr), y: yl(spot) }), 'kick');
    }
    gs.safetyKick = false;
    this.startDrive(r, spot);
    this.quarterEnd();
  }
  fgProb(s: 0 | 1, dist: number): number {
    const { gs } = this;
    const k = this.c[s].lu.k;
    const lvl = clutchLevel(this.margin(s), gs.clock, gs.q, gs.playoff, gs.prime);
    const wx = gs.wx.wind * 0.18 + (gs.wx.cond === 'snow' ? 3.5 : gs.wx.cond === 'rain' ? 1.2 : 0) - (this.lg.teams[gs.side[1].tid].stadium.alt > 4000 ? 2.5 : 0);
    const p = 1 / (1 + Math.exp(-(SIM.fg.a + (k.r.kpw - 78) * SIM.fg.pt + (k.r.kac - 78) * 0.17 - wx - dist) / SIM.fg.b));
    return clamp(Math.min(0.99, p) + kickAdj(k.r.cmp, lvl, gs.iced, gs.crowd, s === 0 && !gs.neutral, gs.psych), 0.01, 0.99);
  }
  private tryPat(want?: 1 | 2): void {
    const { gs } = this;
    const s = gs.poss;
    const m = this.margin(s);
    const ai = ((): 1 | 2 => {
      if (gs.q === 4 && gs.clock < 600 && [-2, -5, -10, 1, 5].includes(m)) return 2;
      if (gs.q === 4 && [-8, -16].includes(m) && this.lg.teams[gs.side[s].tid].gm.type === 'analytics') return 2;
      return chance(gs, gs.side[s].plan.two / 900) ? 2 : 1;
    })();
    const two = (want ?? ai) === 2;
    gs.clock = Math.max(0, gs.clock);
    if (two) {
      const o = this.c[s].lu;
      const d = this.c[1 - s].lu;
      const p = clamp(SIM.fg.two + ((o.run + o.pass) / 2 - (d.stop.goal + d.front) / 2) * 0.006 + ((this.c[s].prep.rz ?? 0) - (this.c[1 - s].prep.rz ?? 0)) * 0.015, 0.25, 0.7);
      if (chance(gs, p)) {
        this.score(s, 2);
        this.say(t('Two-point try is good!'), 'pat');
      } else this.say(t('Two-point try fails.'), 'pat');
    } else {
      const k = this.c[s].lu.k;
      this.st(s, k, 'xpa');
      const p = clamp(SIM.fg.xp + (k.r.kac - 78) * 0.002 - gs.wx.wind * 0.001, 0.8, 0.995);
      if (chance(gs, p)) {
        this.st(s, k, 'xpm');
        this.score(s, 1);
        this.say(t('Extra point is good.'), 'pat');
      } else this.say(t('{k} misses the extra point!', { k: this.n(k) }), 'pat');
    }
    if (this.otDone()) return;
    gs.phase = 'kick';
    gs.kicking = s;
    this.quarterEnd();
  }
  private touchdown(s: 0 | 1, text: string, gain: number): void {
    const { gs } = this;
    this.score(s, 6);
    gs.drive.side = s;
    this.mom(s, 'td');
    this.say(text, 'td', gain);
    this.closeDrive('td');
    gs.poss = s;
    gs.phase = 'pat';
    gs.running = false;
    if (gs.ot && gs.otPoss[1 - s] && this.margin(s) > 0) this.finish();
    else if (gs.q === 4 && !gs.ot && gs.clock <= 0 && Math.abs(this.margin(s)) > 2) this.finish();
  }

  private specialPlay(k: OffCall['type']): boolean {
    const { gs } = this;
    const s = gs.poss;
    const d = (1 - s) as 0 | 1;
    const o = this.c[s].lu;
    if (k === 'kneel') {
      this.tick(2);
      this.st(s, o.qb, 'ra');
      this.st(s, o.qb, 'ry', -1);
      this.bx(s, 'ra', 1);
      this.bx(s, 'ry', -1);
      gs.ball = Math.max(1, gs.ball - 1);
      gs.dist++;
      gs.down++;
      gs.running = true;
      gs.drive.plays++;
      gs.side[s].box.plays++;
      this.say(t('{q} takes a knee.', { q: this.n(o.qb) }), 'kneel', -1);
      if (gs.down > 4) {
        this.tick(38);
        if (!this.quarterEnd()) this.turnoverOnDowns(s, d);
      } else this.quarterEnd();
      return true;
    }
    if (k === 'spike') {
      this.tick(2);
      this.st(s, o.qb, 'pa');
      this.bx(s, 'pa', 1);
      gs.side[s].box.plays++;
      gs.drive.plays++;
      gs.running = false;
      gs.down++;
      this.say(t('{q} spikes the ball to stop the clock.', { q: this.n(o.qb) }), 'spike');
      if (gs.down > 4) this.turnoverOnDowns(s, d);
      this.quarterEnd();
      return true;
    }
    if (k === 'punt') {
      const P = o.p;
      const dd = this.c[d];
      this.st(s, P, 'pn');
      gs.side[s].box.punts++;
      this.tick(randInt(gs, 8, 12));
      if (chance(gs, SIM.punt.block)) {
        this.say(t('The punt is blocked!'), 'turnover');
        this.mom(d, 'special');
        if (chance(gs, 0.25)) {
          gs.poss = d;
          this.touchdown(d, t('{team} scoop up the blocked punt and score!', { team: this.tmAbbr(d) }), 0);
        } else this.startDrive(d, clamp(100 - gs.ball + 8, 5, 95));
        this.quarterEnd();
        return true;
      }
      const room = 100 - gs.ball;
      let dist = gauss(gs, SIM.punt.mean + (P.r.ppw - 78) * SIM.punt.pt - gs.wx.wind * 0.12, SIM.punt.sd);
      let land = room - dist; // opponent's yard line
      if (land < 4) land = chance(gs, clamp(0.42 + (P.r.pac - 78) * 0.012, 0.15, 0.8)) ? randInt(gs, 3, 11) : 20;
      dist = room - land;
      const pr = dd.lu.pr;
      const agg = gs.side[d].plan.ret / 100;
      let ret = 0;
      if (land > 8 && land !== 20 && chance(gs, SIM.punt.ret * (0.6 + agg * 0.8))) {
        ret = Math.max(0, Math.round(gauss(gs, SIM.punt.retMean + (slotSpeed(pr) - 85) * 0.12 + (dd.prep.st ?? 0) * 0.5, 7)));
        this.st(d, pr, 'prn');
        if (chance(gs, SIM.punt.retTd * (0.5 + agg) * (1 + (slotSpeed(pr) - 85) * 0.05))) {
          this.st(s, P, 'pny', Math.round(dist));
          this.st(d, pr, 'pry', Math.round(100 - land));
          this.st(d, pr, 'prtd');
          this.closeDrive('punt');
          gs.poss = d;
          this.touchdown(d, t('{p} returns the punt {y} yards for a touchdown!', { p: this.n(pr), y: Math.round(100 - land) }), Math.round(100 - land));
          this.mom(d, 'special');
          return true;
        }
        this.st(d, pr, 'pry', ret);
        if (chance(gs, 0.012 + agg * 0.012)) {
          this.st(d, pr, 'fum');
          this.st(d, pr, 'fl');
          gs.side[d].box.fl++;
          this.say(t('{p} muffs the punt! {team} recover.', { p: this.n(pr), team: this.tmAbbr(s) }), 'turnover');
          this.mom(s, 'special');
          this.startDrive(s, clamp(100 - land, 5, 98));
          this.quarterEnd();
          return true;
        }
      }
      this.st(s, P, 'pny', Math.round(dist));
      const spot = clamp(land + ret, 1, 95);
      if (spot <= 20 && land !== 20) this.st(s, P, 'pin');
      if (gs.drive.plays <= 3) this.mom(d, 'threeOut');
      this.say(ret ? t('{k} punts {y} yards, {p} returns it {r}.', { k: this.n(P), y: Math.round(dist), p: this.n(pr), r: ret }) : t('{k} punts {y} yards to the {z}.', { k: this.n(P), y: Math.round(dist), z: yl(spot) }), 'punt');
      this.closeDrive('punt');
      if (this.otAfter(s)) return true;
      this.startDrive(d, spot);
      this.quarterEnd();
      return true;
    }
    if (k === 'fg') {
      const K = o.k;
      const dist = 100 - gs.ball + 17;
      this.st(s, K, 'fga');
      gs.side[s].box.fga++;
      this.tick(5);
      const p = this.fgProb(s, dist);
      const blocked = chance(gs, SIM.fg.block);
      const iced = gs.iced;
      gs.iced = false;
      if (!blocked && chance(gs, p)) {
        this.st(s, K, 'fgm');
        this.st(s, K, 'fglg', dist);
        gs.side[s].box.fgm++;
        this.score(s, 3);
        this.mom(s, 'fg');
        this.say(t('{k} hits the {d}-yard field goal.', { k: this.n(K), d: dist }), 'fg');
        this.closeDrive('fg');
        if (this.otDone()) return true;
        gs.phase = 'kick';
        gs.kicking = s;
      } else {
        this.say(blocked ? t('{k}\'s {d}-yard try is BLOCKED!', { k: this.n(K), d: dist }) : iced ? t('Iced! {k} misses from {d} yards.', { k: this.n(K), d: dist }) : t('{k} misses from {d} yards.', { k: this.n(K), d: dist }), 'miss');
        this.mom(d, blocked ? 'special' : 'threeOut');
        this.closeDrive('miss');
        if (this.otAfter(s)) return true;
        this.startDrive(d, clamp(100 - gs.ball + 7, 20, 93));
      }
      this.quarterEnd();
      return true;
    }
    return false;
  }
  /** Overtime check after a possession ended without points. */
  private otAfter(s: 0 | 1): boolean {
    const { gs } = this;
    if (!gs.ot || this.margin(0) === 0) return false;
    if (gs.otPoss[0] && gs.otPoss[1] && this.margin(s) < 0) {
      this.finish();
      return true;
    }
    return false;
  }
  private turnoverOnDowns(s: 0 | 1, d: 0 | 1): void {
    const { gs } = this;
    this.mom(d, 'fourthStop');
    this.closeDrive('downs');
    if (this.otAfter(s)) return;
    if (gs.q === 4 && this.margin(d) > 0 && gs.clock <= 0) return;
    this.startDrive(d, 100 - gs.ball);
  }

  // ------------------------------------------------------------------ scrimmage
  private snap(inp: Input): void {
    const { gs } = this;
    const s = gs.poss;
    const d = (1 - s) as 0 | 1;
    const so = gs.side[s];
    const sd = gs.side[d];
    gs.snap++;
    // returning "shaken up" players
    for (const x of gs.side) for (const id in x.out) if (x.out[id] === gs.snap) {
      delete x.out[id];
      this.refresh();
    }
    const ms = this.margin(s);
    const secs = this.secsLeft();
    const half = gs.q === 2 || gs.q === 4 || gs.ot;
    const behind = ms < 0;
    const hurry = inp.off?.hurry || so.hurry || (half && gs.clock < 130 && (behind || gs.q === 2) && gs.ball > 12) || (gs.q === 4 && ms <= -9 && gs.clock < 420) || (gs.q === 4 && ms <= -17);
    const kill = gs.q === 4 && ms > 0 && (gs.clock < 300 || (bigLead(ms, secs) && so.plan.lead === 'clock') || ms >= 17) && !hurry;

    if (gs.running) {
      // trailing defences burn their timeouts
      if (half && gs.q === 4 && sd.to > 0 && this.margin(d) < 0 && this.margin(d) >= -16 && gs.clock < 150 && gs.clock > 8 && d !== gs.user) this.timeout(d);
      else if (half && behind && so.to > 0 && gs.clock < 45 && s !== gs.user) this.timeout(s);
      else if (gs.q === 2 && so.to > 0 && gs.clock < 35 && gs.ball > 45 && s !== gs.user) this.timeout(s);
      gs.last.text = '';
    }
    if (gs.running) {
      const tempo = so.plan.tempo === 2 ? -9 : so.plan.tempo === 0 ? 4 : 0;
      const run = (hurry ? SIM.clock.hurry : kill ? SIM.clock.kill : SIM.clock.run + tempo) + randInt(gs, -SIM.clock.jitter, SIM.clock.jitter);
      this.tick(Math.min(run, Math.max(0, gs.clock)));
      if (gs.clock <= 0 && this.quarterEnd()) return;
    }
    const homeM = this.margin(1);
    gs.crowd = crowdDrift(gs.crowd, gs.crowdBase, homeM, secs);
    so.mom = momDecay(so.mom);
    sd.mom = momDecay(sd.mom);
    if (so.anger) so.anger--;
    if (sd.anger) sd.anger--;
    if (so.speechLeft) so.speechLeft--;
    if (sd.speechLeft) sd.speechLeft--;

    // ---- calls
    let off = inp.off;
    if (gs.down === 4 && (!off || !['punt', 'fg', 'kneel', 'spike', 'fakepunt', 'fakefg', 'inside', 'outside', 'qbrun', 'screen', 'quick', 'short', 'deep', 'pa', 'trick'].includes(off.type))) off = undefined;
    if (!off) {
      if (gs.down === 4) {
        const f = aiFourth(this, s);
        off = f === 'go' ? aiOff(this, s) : { type: f, form: 'under' };
      } else off = aiOff(this, s);
    }
    const lo = this.c[s].lu;
    const ld = this.c[d].lu;

    // ---- pre-snap fouls
    const noise = noiseMult(gs.crowd, s === 0 && !gs.neutral, lo.steady, (this.c[s].prep.noise ?? 0) / 3, gs.psych);
    const fxo = mindFx(so.mind, gs.psych);
    const fxd = mindFx(sd.mind, gs.psych);
    const P = SIM.pen;
    const tired = avg(lo.ol.map((p) => so.fat[p.id] ?? 0));
    const pmul = this.lg.mods.reduce((a, m) => (m.k === 'pen' ? a + m.v : a), 1);
    if (off.type !== 'kneel' && off.type !== 'spike') {
      const u = rand(gs);
      const discO = clamp(1.9 - this.c[s].mind.disc / 80, 0.45, 1.7);
      const a = P.falseStart * noise * discO * fxo.pen * (1 + Math.max(0, tired - 40) * 0.01) * pmul;
      const b = a + P.delay * noise * fxo.pen * pmul;
      const c = b + P.illegalForm * pmul;
      const e = c + P.offside * clamp(1.9 - this.c[d].mind.disc / 80, 0.45, 1.7) * fxd.pen * pmul;
      const f = e + P.tooMany * pmul;
      if (u < f) {
        const offence = u < c;
        const name = u < a ? 'False start' : u < b ? 'Delay of game' : u < c ? 'Illegal formation' : u < e ? (chance(gs, 0.6) ? 'Offside' : 'Encroachment') : 'Too many men on the field';
        const who = u < a ? weighted(gs, [...lo.ol, lo.te[0], lo.wr[0]], (p) => 115 - p.r.dis) : u < b ? lo.qb : u < c ? pick(gs, lo.wr) : weighted(gs, ld.dl, (p) => 115 - p.r.dis);
        this.foul(offence ? s : d, who, 5, name);
        if (u < a) gs.side[s].box.fs++;
        const loud = u < b && s === 0 && gs.crowd > 72 && !gs.neutral;
        if (loud) gs.last.ctx = t('The crowd is deafening in here.');
        if (offence) {
          gs.ball = Math.max(1, gs.ball - 5);
          gs.dist += 5;
        } else {
          gs.ball = Math.min(99, gs.ball + 5);
          gs.dist -= 5;
          if (gs.dist <= 0) this.firstDown();
        }
        this.say(t('{f}, {team} ({p}). 5 yards.', { f: t(name), team: this.tmAbbr(offence ? s : d), p: this.n(who) }), 'pen', offence ? -5 : 5);
        return;
      }
    }
    gs.drive.side = s;
    if (off.type === 'kneel' || off.type === 'spike' || off.type === 'punt' || off.type === 'fg') {
      if (this.specialPlay(off.type)) return;
    }
    let type = off.type as PlayType;
    let trick = false;
    if (off.type === 'fakepunt' || off.type === 'fakefg') {
      type = chance(gs, 0.5) ? 'outside' : 'short';
      trick = true;
    }
    const def = inp.def ?? aiDef(this, d, off);
    gs.defCall = `${def.pkg}|${def.shell}|${def.man ? 1 : 0}|${def.blitz ? 1 : 0}|${def.focus}`;

    // ---- resolve
    this.tick(randInt(gs, SIM.clock.play[0], SIM.clock.play[1]));
    const lvl = clutchLevel(ms, gs.clock, gs.q, gs.playoff, gs.prime);
    const po = momPts(so.mom, gs.psych) + fxo.off + (so.anger ? CTX.anger.effort : 0) + (so.speechLeft ? so.speech : 0) + (gs.rival ? CTX.rivalry.effort * 0.5 : 0) + (this.c[s].oc - 66) * 0.035 + (trick ? 5 : 0);
    const pd = momPts(sd.mom, gs.psych) + fxd.def + (sd.anger ? CTX.anger.effort : 0) + (sd.speechLeft ? sd.speech : 0) + crowdDefPts(gs.crowd, d === 1 && !gs.neutral, gs.psych) + (this.c[d].dc - 66) * 0.035 + (trick ? -3 : 0);
    const edge = po - pd;
    const R = type === 'inside' || type === 'outside' || type === 'qbrun' ? this.runPlay(type, off, def, edge) : this.passPlay(type, off, def, edge, lvl, fxo, hurry);
    this.drain(s, d, hurry);

    // ---- penalties on the play
    if (this.livePenalty(R, s, d, fxo, fxd, pmul)) {
      this.postSnap();
      return;
    }
    this.commit(R, s, d, off, def, hurry);
    this.postSnap();
  }

  private runPlay(type: 'inside' | 'outside' | 'qbrun', off: OffCall, def: DefCall, edge: number): Result {
    const { gs } = this;
    const C = SIM.run;
    const s = gs.poss;
    const d = (1 - s) as 0 | 1;
    const o = this.c[s].lu;
    const l = this.c[d].lu;
    const rot = gs.side[s].plan.rot / 100;
    const qbk = type === 'qbrun' && chance(gs, 0.55);
    const rb = qbk ? o.qb : weighted(gs, o.rb, (p, i) => [0.72 - rot * 0.22, 0.24 + rot * 0.14, 0.04 + rot * 0.06][i] * (1 - Math.max(0, (gs.side[s].fat[p.id] ?? 0) - 45) * 0.018) * (gs.side[s].plan.feature === p.id ? 1.6 : 1));
    const R = (p: Player, a: Attr): number => this.r(s, p, a);
    const carrier = type === 'inside' ? R(rb, 'vis') * 0.4 + R(rb, 'btk') * 0.35 + R(rb, 'elu') * 0.15 + R(rb, 'acc') * 0.1 : R(rb, 'vis') * 0.25 + R(rb, 'elu') * 0.3 + R(rb, 'spd') * 0.3 + R(rb, 'acc') * 0.15;
    const heavy = off.form === 'heavy';
    const block = o.run + (heavy ? (o.fb ? 1.5 : 0.8) : 0) + (off.form === 'under' ? 0.6 : off.form === 'empty' ? -2.5 : 0);
    const prep = (this.c[s].prep.runO ?? 0) - (this.c[d].prep.runD ?? 0) + (gs.ball > 80 ? (this.c[s].prep.rz ?? 0) - (this.c[d].prep.rz ?? 0) : 0) + (this.c[s].prep.opp ?? 0) - (this.c[d].prep.opp ?? 0);
    const focus = (gs.side[d].plan.focus - 50) / 50; // + = rush the passer, - = stop the run
    const diff = (block - l.stop[def.pkg]) * 0.62 + (carrier - 78) * 0.38 + edge + prep - (qbk ? 2 : 0);
    const D = SIM.def;
    let mean = C.mean[type] + diff * C.perPt + D.shell[def.shell][2] + D.pkgRun[def.pkg] + D.focusRun[def.focus] + (def.blitz ? D.blitzRun : 0) + focus * 0.22;
    if (heavy && def.pkg !== 'goal' && def.pkg !== 'base') mean += 0.35;
    if (type === 'qbrun' && gs.side[d].plan.spy) mean -= 0.7;
    if (gs.wx.cond === 'snow') mean -= 0.25;
    const room = 100 - gs.ball;
    if (room <= 10) mean -= room <= 5 ? 1.7 : 0.6;
    let gain: number;
    if (chance(gs, clamp(C.stuff - diff * 0.004 + (def.blitz ? 0.03 : 0) + (type === 'outside' ? 0.02 : 0), 0.02, 0.28))) gain = C.stuffYds - rand(gs) * 2.4;
    else {
      gain = gauss(gs, mean, C.sd[type]);
      if (gain < -1) gain = -rand(gs) * 2;
      if (gain > 2.5 && chance(gs, clamp(C.burst + diff * C.burstPt + (def.blitz ? D.blitzBurst : 0) + (type === 'inside' ? 0 : 0.03), 0.02, 0.4))) {
        gain += -Math.log(1 - rand(gs)) * C.burstMean;
        if (chance(gs, clamp(C.longP + (R(rb, 'spd') - 88) * 0.008 - (l.tackle - 76) * 0.004, 0.01, 0.35))) gain += -Math.log(1 - rand(gs)) * C.longMean;
      }
    }
    gain = Math.round(clamp(gain, -8, room));
    const wet = gs.wx.cond === 'rain' ? 1.35 : gs.wx.cond === 'snow' ? 1.25 : 1;
    const fumble = gain < room && chance(gs, C.fumble * clamp(1 - (R(rb, 'car') - 78) * 0.03, 0.35, 2.4) * wet);
    const deep = gain > 12;
    const tk = weighted(gs, [...l.dl, ...l.lb, ...(def.pkg === 'base' || def.pkg === 'goal' ? [] : [l.nb!]), ...l.cb, l.fs, l.ss].filter(Boolean), (p) => (deep ? (/^(CB|FS|SS)$/.test(p.pos) ? 4 : 1) : p.pos === 'LB' ? 4.2 : /^(DE|DT)$/.test(p.pos) ? (gain <= 1 ? 2.6 : 1.5) : p.pos === 'SS' ? 2 : 0.9) * Math.max(5, p.r.tck + p.r.pur - 90));
    return { kind: 'run', type, gain, by: rb, tgt: null, def: tk, press: null, fumble, drop: false, oob: type !== 'inside' && chance(gs, 0.2), retYds: 0, pd: false, away: false, air: 0 };
  }

  private passPlay(type: PlayType, off: OffCall, def: DefCall, edge: number, lvl: number, fx: ReturnType<typeof mindFx>, hurry: boolean): Result {
    const { gs } = this;
    const C = SIM.pass;
    const s = gs.poss;
    const d = (1 - s) as 0 | 1;
    const so = gs.side[s];
    const o = this.c[s].lu;
    const l = this.c[d].lu;
    const D = SIM.def;
    const qb = o.qb;
    const R = (p: Player, a: Attr): number => this.r(s, p, a);
    const RD = (p: Player, a: Attr): number => this.r(d, p, a);
    const clutch = clutchPts(qb.r.cmp + fx.cmp, lvl, gs.psych) + (lvl > 0 && this.c[s].tm.tid === this.lg.user ? perk(this.lg, 'clock') * 0.5 : 0) + modSum(this.lg, 'rule:pass');
    const two = gs.clock < 130 && (gs.q === 2 || gs.q === 4) ? (this.c[s].prep.two ?? 0) - (this.c[d].prep.two ?? 0) : 0;
    const prep = (this.c[s].prep.passO ?? 0) - (this.c[d].prep.passD ?? 0) + (this.c[s].prep.opp ?? 0) - (this.c[d].prep.opp ?? 0) + two + (gs.ball > 80 ? (this.c[s].prep.rz ?? 0) - (this.c[d].prep.rz ?? 0) : 0);
    const t0 = type as keyof typeof C.press;
    const protect = so.plan.protect / 100;
    const focus = (gs.side[d].plan.focus - 50) / 50;
    const room = 100 - gs.ball;
    const none: Result = { kind: 'inc', type, gain: 0, by: qb, tgt: null, def: null, press: null, fumble: false, drop: false, oob: false, retYds: 0, pd: false, away: false, air: 0 };

    // pressure
    const blitzers = def.blitz ? C.blitzPress * (type === 'screen' || type === 'quick' ? 0.5 : 1) : 0;
    let pp = C.press[t0] + (l.rush[def.pkg] - o.pass) * C.pressPt - edge * 0.005 + blitzers + C.protPress * (protect - 0.35) + focus * 0.03 + D.shell[def.shell][3];
    pp += noisePressure(gs.crowd, s === 0 && !gs.neutral, o.steady, (this.c[s].prep.noise ?? 0) / 3, gs.psych) + (off.form === 'empty' ? 0.04 : off.form === 'shotgun' ? -0.015 : off.form === 'heavy' ? -0.03 : 0.01);
    const press = chance(gs, clamp(pp, 0.04, 0.75));
    let presser: Player | null = null;
    if (press) {
      const rushers = def.blitz ? [...l.dl, l.lb[0], l.lb[1], ...(chance(gs, 0.3) ? [l.ss] : [])] : [...l.dl, l.lb[0], l.lb[1]];
      presser = weighted(gs, rushers.filter(Boolean), (p) => (def.blitz || /^(DE|DT)$/.test(p.pos) ? 1 : 0.22) * Math.pow(Math.max(8, RD(p, 'prs') - 38 + (p.pos === 'DE' ? 16 : p.pos === 'DT' ? 0 : 14)), 1.25));
      const mob = (R(qb, 'pkt') - 78) * C.sackPt + (R(qb, 'spd') - 76) * 0.002;
      if (chance(gs, clamp(C.sack + (type === 'deep' ? 0.05 : type === 'quick' || type === 'screen' ? -0.07 : 0) - mob + (RD(presser, 'prs') - 80) * 0.002, 0.04, 0.5))) {
        const fumble = chance(gs, C.sackFumble * clamp(1 - (R(qb, 'car') - 66) * 0.015, 0.5, 1.6));
        return { ...none, kind: 'sack', gain: -Math.min(gs.ball, randInt(gs, 3, 10)), press: presser, def: presser, fumble };
      }
      if (chance(gs, clamp(C.scram + (R(qb, 'spd') - 76) * C.scramPt + (R(qb, 'elu') - 55) * 0.002, 0.02, 0.42) * (gs.side[d].plan.spy ? 0.55 : 1))) {
        const g = Math.round(clamp(gauss(gs, 5.2 + (R(qb, 'spd') - 76) * 0.12, 4.5) + (chance(gs, 0.08) ? -Math.log(1 - rand(gs)) * 12 : 0), -2, room));
        return { ...none, kind: 'scramble', gain: g, fumble: chance(gs, 0.011), def: pick(gs, [...l.lb, l.ss]), oob: chance(gs, 0.35) };
      }
      if (chance(gs, C.throwaway)) return { ...none, away: true, press: presser };
    }

    // target and matchup
    const dbs = [l.cb[0], l.cb[1], l.nb ?? l.ss];
    const T: { p: Player; w: number; cov: Player }[] = [];
    const shadow = gs.side[d].plan.shadow;
    const add = (p: Player | undefined | null, w: number, cov: Player): void => {
      if (p) T.push({ p, w: w * (so.plan.feature === p.id ? 1.35 : 1) * Math.pow(Math.max(0.3, (R(p, 'rte') + R(p, 'cth') - 100) / 60), 0.3), cov });
    };
    const deepish = type === 'deep' || type === 'trick';
    if (type === 'screen') {
      add(weighted(gs, o.rb, (_, i) => [0.6, 0.35, 0.05][i]), 60, l.lb[0]);
      add(o.wr[2], 22, dbs[2]);
      add(o.wr[0], 12, dbs[0]);
      add(o.te[0], 12, l.lb[1] ?? l.ss);
    } else {
      const best = l.cb[0].r.man >= l.cb[1].r.man ? 0 : 1;
      add(o.wr[0], deepish ? 30 : 26, shadow ? l.cb[best] : pick(gs, dbs));
      add(o.wr[1], deepish ? 29 : 21, shadow ? l.cb[1 - best] : pick(gs, dbs));
      add(o.wr[2], deepish ? 18 : 18, dbs[2]);
      add(o.te[0], deepish ? 14 : 21, chance(gs, 0.5) ? l.ss : l.lb[1] ?? l.lb[0]);
      add(weighted(gs, o.rb, (_, i) => [0.58, 0.36, 0.06][i]), type === 'quick' ? 20 : deepish ? 3 : 17, l.lb[0]);
      add(o.te[1], 7, l.ss);
      add(o.wr[3], 8, l.db6 ?? l.fs);
    }
    const tg = weighted(gs, T, (x) => x.w);
    const p = tg.p;
    const cv = tg.cov;
    const air = Math.round(clamp(gauss(gs, C.air[type][0] + fx.deep * 10, C.air[type][1]), type === 'screen' ? -6 : 1, room + 5));
    const acc = air >= 18 ? R(qb, 'dac') * 0.75 + R(qb, 'thp') * 0.25 : air >= 9 ? R(qb, 'mac') : R(qb, 'sac');
    const open = R(p, 'rte') * 0.4 + R(p, 'spd') * (deepish ? 0.35 : 0.2) + R(p, 'rel') * 0.15 + R(p, 'cth') * 0.25 - (deepish ? 4 : 0);
    const cover = (def.man ? RD(cv, 'man') * 0.55 + RD(cv, 'pre') * 0.1 : RD(cv, 'zon') * 0.45 + RD(cv, 'rec') * 0.2) + RD(cv, 'spd') * (deepish ? 0.25 : 0.12) + RD(cv, 'awr') * (deepish ? 0.1 : 0.2) + (shadow && cv === l.cb[0] ? 1.5 : 0);
    const sep = open - cover + (cv.pos === 'LB' && p.pos !== 'RB' ? -1 : 0);
    const wind = air > 10 ? gs.wx.wind * 0.0022 * (air / 18) : gs.wx.wind * 0.0004;
    const wet = gs.wx.cond === 'rain' ? 0.025 : gs.wx.cond === 'snow' ? 0.04 : 0;
    const shell = D.shell[def.shell];
    let cp = C.comp[t0] + (acc + clutch - 79) * C.accPt + (sep + prep) * C.sepPt + edge * 0.005 + (press ? C.pressComp * clamp(1.15 - (R(qb, 'pkt') + R(qb, 'cmp') - 150) * 0.012, 0.6, 1.5) : 0) + (deepish ? shell[0] : shell[1]) + D.pkgPass[def.pkg] + D.focusPass[def.focus] + (def.focus === 'prevent' && deepish ? D.preventDeep : 0) - wind - wet;
    if (def.blitz) cp += D.blitzComp[t0];
    cp += (off.form === 'empty' ? 0.02 : 0) - (protect - 0.35) * 0.05;
    if (type === 'pa') cp += (so.plan.run - 45) * 0.0007 + (off.form === 'under' ? 0.015 : 0) - (gs.down === 3 && gs.dist > 7 ? 0.06 : 0);
    if (room <= 20) cp -= room <= 10 ? 0.165 : 0.075;
    if (hurry) cp -= 0.01;
    cp = clamp(cp, 0.08, 0.95);
    const dropP = C.drop * clamp(1 - (R(p, 'cth') - 78) * 0.035, 0.3, 2.5) * fx.drop * (wet ? 1.3 : 1);

    if (chance(gs, cp)) {
      if (chance(gs, dropP)) return { ...none, tgt: p, drop: true, press: presser, air };
      const yac = -Math.log(1 - rand(gs)) * C.yac[t0] * clamp(1 + (R(p, 'elu') * 0.5 + R(p, 'spd') * 0.3 + R(p, 'btk') * 0.2 - 76) * C.yacPt * 0.5 - (l.tackle - 76) * C.yacPt * 0.4, 0.45, 1.8) * (def.focus === 'prevent' ? 0.7 : 1) * (fx.off < -3 ? 0.95 : 1);
      let gain = air + yac;
      if (chance(gs, clamp(C.yacLong + (R(p, 'spd') - 88) * 0.003, 0.01, 0.12))) gain += -Math.log(1 - rand(gs)) * 16;
      if (air > room) gain = room; // end-zone catch
      gain = Math.round(clamp(gain, -7, room));
      const tackler = gain < room ? (chance(gs, 0.55) ? cv : pick(gs, [l.fs, l.ss, ...l.lb])) : null;
      return { ...none, kind: 'pass', gain, tgt: p, def: tackler, press: presser, fumble: gain < room && chance(gs, C.fumble * clamp(1 - (R(p, 'car') - 66) * 0.02, 0.4, 2)), oob: chance(gs, 0.2), air };
    }
    const ipt = clamp(1 + (RD(cv, 'bsk') - 76) * 0.02 + (cover - open - 6) * 0.008 - (acc + clutch - 79) * 0.024 - (R(qb, 'awr') - 78) * 0.016 + (so.plan.aggr - 50) * 0.004, 0.5, 3);
    const ip = (C.int[t0] * ipt * (press ? C.pressInt : 0.92) * fx.int * (def.shell === 0 ? 0.8 : 1) * (hurry ? 1.12 : 1)) / clamp(1 - cp, 0.15, 1);
    if (chance(gs, clamp(ip * 0.92, 0.002, 0.45))) {
      const picker = chance(gs, 0.62) ? cv : pick(gs, [l.fs, l.ss, ...l.lb.slice(0, 2)]);
      return { ...none, kind: 'int', tgt: p, def: picker, press: presser, air: Math.min(air, room), retYds: Math.max(0, Math.round(-Math.log(1 - rand(gs)) * 12 + (chance(gs, 0.045) ? 60 : 0))) };
    }
    return { ...none, tgt: p, def: cv, press: presser, pd: chance(gs, clamp(0.3 + (RD(cv, 'bsk') - 76) * 0.008, 0.1, 0.6)), air };
  }

  // ------------------------------------------------------------------ flags
  private foul(s: 0 | 1, p: Player | null, yds: number, name: string): void {
    const { gs } = this;
    const x = gs.side[s];
    x.box.pen++;
    x.box.peny += yds;
    if (x.mind === 'cocky') x.sum.fpen++;
    this.st(s, p, 'pen');
    this.st(s, p, 'peny', yds);
    gs.last.flag = name;
  }
  private livePenalty(R: Result, s: 0 | 1, d: 0 | 1, fo: ReturnType<typeof mindFx>, fd: ReturnType<typeof mindFx>, pm: number): boolean {
    const { gs } = this;
    const P = SIM.pen;
    const so = gs.side[s];
    const sd = gs.side[d];
    const o = this.c[s].lu;
    const l = this.c[d].lu;
    const pass = R.kind !== 'run';
    const dO = clamp(1.9 - this.c[s].mind.disc / 80, 0.45, 1.7) * fo.pen * (so.anger ? CTX.anger.pen : 1) * pm;
    const dD = clamp(1.9 - this.c[d].mind.disc / 80, 0.45, 1.7) * fd.pen * (sd.anger ? CTX.anger.pen : 1) * pm;
    const u0 = rand(gs);
    const blow = Math.abs(this.margin(0)) >= 21 ? 1.25 : 1;
    const hot = (gs.rival ? CTX.rivalry.foul : 1) * blow * (1 + modSum(this.lg, `foul:${gs.gid}`));
    const deep = R.type === 'deep' || R.type === 'trick' || R.air > 17;
    const list: [string, number, 0 | 1, number, boolean][] = [
      // name, probability, guilty side, yards, personal foul
      ['Offensive holding', P.offHold * dO * (1 + Math.max(0, l.front - o.pass) * 0.03), s, 10, false],
      ['Pass interference', pass ? P.dpi * dD * (deep ? 2.6 : 0.85) : 0, d, 0, false],
      ['Illegal contact', pass ? P.illContact * dD : 0, d, 5, false],
      ['Defensive holding', pass ? P.defHold * dD : 0, d, 5, false],
      ['Offensive pass interference', pass ? P.opi * dO : 0, s, 10, false],
      ['Intentional grounding', R.away ? P.grounding * 2 : 0, s, 10, false],
      ['Roughing the passer', pass && R.kind !== 'sack' ? P.roughPasser * dD * hot : 0, d, 15, true],
      ['Unnecessary roughness', P.unnec * (dO + dD) * 0.5 * hot, chance(gs, 0.66) ? d : s, 15, true],
      ['Face mask', P.facemask * dD, d, 15, false],
      ['Unsportsmanlike conduct', P.unsport * hot * (fo.taunt + fd.taunt) * 0.5, chance(gs, fo.taunt / (fo.taunt + fd.taunt)) ? s : d, 15, true],
      ['Taunting', P.taunt * hot * (fo.taunt + fd.taunt) * 0.5, chance(gs, fo.taunt / (fo.taunt + fd.taunt)) ? s : d, 15, true],
    ];
    let u = u0;
    for (const [name, p, g, y, pf] of list) {
      u -= p;
      if (u >= 0) continue;
      const pool = g === s ? (name.includes('holding') ? [...o.ol, o.te[0]] : name.includes('pass') ? o.wr.slice(0, 3) : name.includes('ground') ? [o.qb] : [...o.ol, ...o.wr.slice(0, 3), o.rb[0]]) : /interference|contact|holding/.test(name) ? [...l.cb, l.nb ?? l.ss, l.ss] : name.includes('Rough') ? l.dl : [...l.dl, ...l.lb, ...l.cb, l.ss, l.fs];
      const conduct = name === 'Unsportsmanlike conduct' || name === 'Taunting';
      const who = weighted(gs, pool.filter(Boolean), (q) => Math.pow(Math.max(6, 108 - q.r.dis), pf ? 2 : 1) * (conduct ? 0.4 + q.per.ego / 60 : 1));
      const room = 100 - gs.ball;
      if (conduct || (pf && R.gain >= 15 && g === d)) {
        // dead-ball foul: the play stands, yards are added afterwards
        this.personal(g, who, name);
        this.foul(g, who, 15, name);
        const extra = g === s ? -15 : 15;
        this.commit(R, s, d, { type: R.type, form: 'shotgun' }, null, false);
        const now = this.gs;
        if (now.phase === 'play') {
          const sign = now.poss === s ? 1 : -1;
          now.ball = Math.round(clamp(now.ball + extra * sign, 1, 99));
          if (extra * sign > 0 && now.poss === s) this.firstDown();
        }
        const main = now.last.text;
        this.say(`${main} ${t('Flag: {f}, {team} ({p}), 15 yards.', { f: t(name), team: this.tmAbbr(g), p: this.n(who) })}`, now.last.kind === 'td' ? 'pen' : 'pen', R.gain);
        return true;
      }
      if (g === s) {
        const bad = R.kind === 'int' || R.kind === 'sack' || R.gain < 0 || (R.kind === 'inc' && gs.down === 4) || R.fumble;
        if (bad && name !== 'Intentional grounding') return false; // declined
        this.foul(s, who, Math.min(y, Math.floor(gs.ball / 2) || 1), name);
        if (pf) this.personal(s, who, name);
        const back = Math.min(y, Math.floor(gs.ball / 2) || 1);
        gs.ball -= back;
        gs.dist += back;
        if (name === 'Intentional grounding') gs.down++;
        gs.running = name !== 'Intentional grounding';
        this.say(R.gain > 8 ? t('{p} gains {y}, but it comes back: {f}, {team} ({w}).', { p: this.n(R.kind === 'pass' ? R.tgt : R.by), y: R.gain, f: t(name), team: this.tmAbbr(s), w: this.n(who) }) : t('{f}, {team} ({p}). {y} yards.', { f: t(name), team: this.tmAbbr(s), p: this.n(who), y: back }), 'pen', -back);
        if (gs.down > 4) this.turnoverOnDowns(s, d);
        return true;
      }
      // defensive foul: is the play better for the offence?
      const yds = name === 'Pass interference' ? clamp(R.air || 8, 3, room - 1) : Math.min(y, Math.max(1, Math.floor(room / 2)));
      const first = name !== 'Face mask' || true;
      if (R.kind !== 'int' && !R.fumble && (R.gain >= room || (R.gain >= yds && R.gain >= gs.dist))) return false;
      if (name === 'Pass interference' && R.kind !== 'inc' && R.kind !== 'int') return false;
      this.foul(d, who, yds, name);
      if (pf) this.personal(d, who, name);
      const base = pf && R.kind === 'pass' ? R.gain : 0;
      if (base) this.commitYards(R, s, d);
      gs.ball = Math.round(Math.min(99, gs.ball + base + yds));
      if (first) this.firstDown();
      gs.running = false;
      this.bx(s, 'fd', 1);
      this.say(t('{f}, {team} ({p}). {y} yards and a first down.', { f: t(name), team: this.tmAbbr(d), p: this.n(who), y: base + yds }), 'pen', base + yds);
      // the call was controversial from time to time
      if (chance(gs, 0.07)) {
        sd.anger = CTX.anger.plays;
        if (d === 1) gs.crowd = crowdHit(gs.crowd, 'badCall');
        gs.last.ctx = t('{team} are furious about that call.', { team: this.tmAbbr(d) });
      }
      return true;
    }
    return false;
  }
  private commitYards(R: Result, s: 0 | 1, d: 0 | 1): void {
    this.st(s, R.by, 'pa');
    this.st(s, R.by, 'pc');
    this.st(s, R.by, 'py', R.gain);
    this.st(s, R.tgt, 'tg');
    this.st(s, R.tgt, 'rec');
    this.st(s, R.tgt, 'rcy', R.gain);
    this.st(d, R.def, 'tk');
    this.bx(s, 'pa', 1);
    this.bx(s, 'pc', 1);
    this.bx(s, 'py', R.gain);
  }
  /** Personal fouls feed the discipline system: second conduct foul = ejection, flagrant hits can bring suspensions. */
  private personal(s: 0 | 1, p: Player, name: string): void {
    const { gs } = this;
    const x = gs.side[s];
    gs.fouls.push({ pid: p.id, t: name });
    const conduct = name === 'Unsportsmanlike conduct' || name === 'Taunting';
    if (conduct) x.uns[p.id] = (x.uns[p.id] ?? 0) + 1;
    const flagrant = !conduct && chance(gs, clamp((62 - p.r.dis) * 0.003, 0.005, 0.12));
    if (x.uns[p.id] >= 2 || flagrant) {
      x.ejected.push(p.id);
      x.out[p.id] = 9999;
      const prior = p.log.filter((e) => e.kind === 'ejection' || e.kind === 'suspension').length;
      if (flagrant || prior > 0) gs.susp.push({ pid: p.id, games: clamp(1 + prior, 1, 3), why: name });
      gs.notes.push(t('{p} was ejected.', { p: this.n(p) }));
      gs.last.ctx = t('{p} has been EJECTED!', { p: this.n(p) });
      this.refresh();
    }
  }
  private firstDown(): void {
    const { gs } = this;
    gs.down = 1;
    gs.dist = Math.min(10, 100 - gs.ball);
  }

  // ------------------------------------------------------------------ applying a result
  private commit(R: Result, s: 0 | 1, d: 0 | 1, off: OffCall, def: DefCall | null, hurry: boolean): void {
    const { gs } = this;
    const so = gs.side[s];
    const bo = so.box;
    const room = 100 - gs.ball;
    const down = gs.down;
    const before = { ball: gs.ball, down, dist: gs.dist };
    bo.plays++;
    gs.drive.plays++;
    if (gs.ball >= 80 && gs.drive.plays && !(gs.drive as { rz?: boolean }).rz) {
      (gs.drive as { rz?: boolean }).rz = true;
      bo.rz[1]++;
    }
    if (down === 3) bo.td3[1]++;
    if (down === 4) bo.td4[1]++;
    const qb = this.c[s].lu.qb;
    let text = '';
    let stop = false;
    switch (R.kind) {
      case 'run':
      case 'scramble': {
        this.st(s, R.by, 'ra');
        this.st(s, R.by, 'ry', R.gain);
        this.st(s, R.by, 'rlg', R.gain);
        this.bx(s, 'ra', 1);
        this.bx(s, 'ry', R.gain);
        if (R.gain < room) {
          this.st(d, R.def, 'tk');
          if (R.gain < 0) this.st(d, R.def, 'tfl');
        }
        text = R.kind === 'scramble' ? t('{p} escapes and scrambles for {y}.', { p: this.n(R.by), y: R.gain }) : this.runText(R);
        stop = R.oob;
        break;
      }
      case 'sack': {
        this.st(s, qb, 'sk');
        this.st(s, qb, 'sky', -R.gain);
        bo.sk++;
        bo.sky += -R.gain;
        this.bx(s, 'py', R.gain);
        this.st(d, R.press, 'sack');
        this.st(d, R.press, 'tk');
        this.st(d, R.press, 'tfl');
        this.st(d, R.press, 'qbh');
        const line = this.c[s].lu.ol;
        this.st(s, weighted(gs, line, (p) => Math.max(5, 120 - p.r.pbk)), 'ska');
        this.mom(d, 'sack');
        text = t('{d} sacks {q} for a loss of {y}!', { d: this.n(R.press), q: this.n(qb), y: -R.gain });
        break;
      }
      case 'pass': {
        this.st(s, qb, 'pa');
        this.st(s, qb, 'pc');
        this.st(s, qb, 'py', R.gain);
        this.st(s, qb, 'plg', R.gain);
        this.st(s, R.tgt, 'tg');
        this.st(s, R.tgt, 'rec');
        this.st(s, R.tgt, 'rcy', R.gain);
        this.st(s, R.tgt, 'rclg', R.gain);
        this.bx(s, 'pa', 1);
        this.bx(s, 'pc', 1);
        this.bx(s, 'py', R.gain);
        if (R.gain < room) this.st(d, R.def, 'tk');
        text = this.passText(R, qb);
        stop = R.oob;
        break;
      }
      case 'inc': {
        this.st(s, qb, 'pa');
        this.bx(s, 'pa', 1);
        if (R.tgt) this.st(s, R.tgt, 'tg');
        if (R.drop) this.st(s, R.tgt, 'drp');
        if (R.pd) this.st(d, R.def, 'pd');
        if (R.press) this.st(d, R.press, 'qbh', chance(gs, 0.4) ? 1 : 0);
        text = R.away ? t('{q} is under pressure and throws it away.', { q: this.n(qb) }) : R.drop ? t('{p} drops it! Incomplete.', { p: this.n(R.tgt) }) : R.pd ? t('{d} breaks up the pass to {p}.', { d: this.n(R.def), p: this.n(R.tgt) }) : t('{q} misses {p}. Incomplete.', { q: this.n(qb), p: this.n(R.tgt) });
        stop = true;
        break;
      }
      case 'int': {
        this.st(s, qb, 'pa');
        this.st(s, qb, 'int');
        this.bx(s, 'pa', 1);
        bo.int++;
        if (so.mind === 'cocky') so.sum.fto++;
        this.st(s, R.tgt, 'tg');
        this.st(d, R.def, 'di');
        this.st(d, R.def, 'pd');
        const spot = clamp(gs.ball + R.air, 1, 99);
        const own = 100 - spot;
        const ret = Math.min(R.retYds, 100 - own);
        this.st(d, R.def, 'diy', ret);
        this.mom(d, 'turnover');
        if (own + ret >= 100) {
          this.st(d, R.def, 'dtd');
          this.closeDrive('int');
          gs.poss = d;
          this.touchdown(d, t('INTERCEPTED by {d}... and he takes it {y} yards for a pick-six!', { d: this.n(R.def), y: ret }), ret);
          return;
        }
        this.say(t('INTERCEPTED! {d} picks off {q}.', { d: this.n(R.def), q: this.n(qb) }), 'turnover', 0);
        this.closeDrive('int');
        if (this.otAfter(s)) return;
        this.startDrive(d, clamp(own + ret, 1, 99) === own && own < 3 ? 20 : own + ret);
        this.quarterEnd();
        return;
      }
    }
    // fumbles
    if (R.fumble) {
      const loser = R.kind === 'pass' ? R.tgt : R.kind === 'sack' ? qb : R.by;
      this.st(s, loser, 'fum');
      const lost = chance(gs, SIM.fumLost);
      const wrong = chance(gs, 0.12);
      if (lost) {
        this.st(s, loser, 'fl');
        bo.fl++;
        if (so.mind === 'cocky') so.sum.fto++;
        this.st(d, R.def, 'ff');
        const rec = pick(gs, [...this.c[d].lu.lb, ...this.c[d].lu.dl]);
        this.st(d, rec, 'fr');
        const at = clamp(gs.ball + R.gain, 1, 99);
        const ret = chance(gs, 0.09) ? randInt(gs, 25, 90) : randInt(gs, 0, 6);
        this.mom(d, 'turnover');
        const alt = { ball: clamp(before.ball + R.gain, 1, 99), down: before.down + 1, dist: before.dist - R.gain, poss: s };
        if (100 - at + ret >= 100) {
          this.st(d, rec, 'dtd');
          this.closeDrive('fum');
          gs.poss = d;
          this.touchdown(d, t('{p} fumbles! {d} scoops it up and runs it in for a touchdown!', { p: this.n(loser), d: this.n(rec) }), ret);
          return;
        }
        this.say(`${text} ${t('FUMBLE! Recovered by {team}.', { team: this.tmAbbr(d) })}`, 'turnover', R.gain);
        this.closeDrive('fum');
        if (this.otAfter(s)) return;
        this.startDrive(d, 100 - at + ret);
        if (R.gain < before.dist && before.down < 4) this.challenge({ side: s, wrong, kind: 'fumble', alt, text: t('Was he down before the ball came out?'), pts: false });
        this.quarterEnd();
        return;
      }
      text += ` ${t('He fumbles but {team} keep it.', { team: this.tmAbbr(s) })}`;
    }
    // touchdowns / safety
    if (R.gain >= room && (R.kind === 'run' || R.kind === 'scramble' || R.kind === 'pass')) {
      if (R.kind === 'pass') {
        this.st(s, qb, 'ptd');
        this.st(s, R.tgt, 'rctd');
      } else this.st(s, R.by, 'rtd');
      if (before.ball >= 80) bo.rz[0]++;
      this.bx(s, 'fd', 1);
      if (down === 3) bo.td3[0]++;
      if (down === 4) bo.td4[0]++;
      gs.drive.yards += R.gain;
      gs.ball = 99;
      const line = R.kind === 'pass' ? t('TOUCHDOWN! {q} finds {p} for {y} yards.', { q: this.n(qb), p: this.n(R.tgt), y: R.gain }) : t('TOUCHDOWN! {p} runs it in from {y} out.', { p: this.n(R.by), y: R.gain });
      this.touchdown(s, line, R.gain);
      return;
    }
    if (gs.ball + R.gain <= 0) {
      this.score(d, 2);
      this.mom(d, 'safety');
      this.say(`${text} ${t('SAFETY!')}`, 'safety', R.gain);
      this.closeDrive('safety');
      if (gs.ot) return this.finish();
      gs.phase = 'kick';
      gs.kicking = s;
      gs.safetyKick = true;
      this.quarterEnd();
      return;
    }
    gs.ball = clamp(gs.ball + R.gain, 1, 99);
    gs.drive.yards += R.gain;
    gs.dist -= R.gain;
    const late = (gs.q === 2 && gs.clock < 120) || (gs.q === 4 && gs.clock < 300);
    gs.running = !(R.kind === 'inc' || (stop && late));
    if (R.kind !== 'inc' && stop && !late) this.tick(6);
    if (R.gain >= 20 || (R.kind === 'run' && R.gain >= 15)) this.mom(s, 'big');
    const made = gs.dist <= 0;
    if (made) {
      this.bx(s, 'fd', 1);
      if (down === 3) bo.td3[0]++;
      if (down === 4) {
        bo.td4[0]++;
        this.mom(s, 'fourthConv');
      }
      this.firstDown();
    } else gs.down++;
    // stuffed on third down: the home crowd loves it
    if (!made && down === 3 && d === 1 && !gs.neutral) gs.crowd = crowdHit(gs.crowd, 'stop');
    this.say(text, R.kind === 'inc' ? 'inc' : R.kind === 'sack' ? 'sack' : R.gain >= 20 ? 'big' : R.kind, R.gain);
    // reviewable plays
    if (R.kind === 'inc' && R.tgt && R.air > 8 && !R.drop && chance(gs, 0.09)) {
      const b = clamp(before.ball + R.air, 1, 98);
      const left = before.dist - R.air;
      this.challenge({ side: s, wrong: chance(gs, 0.45), kind: 'catch', alt: { ball: b, down: left <= 0 ? 1 : before.down + 1, dist: left <= 0 ? Math.min(10, 100 - b) : left, poss: s }, text: t('Did {p} get both feet in?', { p: this.n(R.tgt) }), pts: false });
    } else if (R.kind === 'pass' && R.air > 8 && before.down < 4 && chance(gs, 0.05)) {
      this.challenge({ side: d, wrong: chance(gs, 0.4), kind: 'catch', alt: { ball: before.ball, down: before.down + 1, dist: before.dist, poss: s }, text: t('Did {p} really control the ball?', { p: this.n(R.tgt) }), pts: false });
    } else if (down >= 3 && Math.abs(gs.dist) <= 1 && !made && chance(gs, 0.12)) {
      this.challenge({ side: s, wrong: chance(gs, 0.3), kind: 'spot', alt: { ball: before.ball + before.dist, down: 1, dist: Math.min(10, 100 - before.ball - before.dist), poss: s }, text: t('Was that a good spot?'), pts: false });
    }
    if (gs.down > 4) {
      gs.running = false;
      this.say(t('Turnover on downs!'), 'downs', 0);
      this.turnoverOnDowns(s, d);
    }
    void off;
    void def;
    void hurry;
    this.quarterEnd();
  }
  private challenge(c: NonNullable<GameState['chal']>): void {
    const { gs } = this;
    if (gs.side[c.side].ch <= 0 || gs.side[c.side].to <= 0) return;
    gs.chal = c;
    // AI coaches throw the flag when the replay is clear
    if (c.side !== gs.user && c.wrong && chance(gs, 0.55)) this.review();
  }
  /** Resolves a coach's challenge. Returns true when the call is overturned. */
  review(): boolean {
    const { gs } = this;
    const c = gs.chal;
    if (!c) return false;
    const x = gs.side[c.side];
    gs.chal = null;
    x.ch--;
    if (!c.wrong) {
      x.to--;
      this.say(t('{team} challenge... the call stands. They lose a timeout.', { team: this.tmAbbr(c.side) }), 'chal');
      return false;
    }
    if (c.kind !== 'spot') {
      for (const [s, id, k, n] of this.undo) {
        const l = gs.side[s].lines[id];
        if (l && k !== 'snp') l[k] = (l[k] ?? 0) - n;
      }
      for (const [s, k, n] of this.boxUndo) gs.side[s].box[k] -= n;
      if (c.kind === 'fumble') gs.side[c.alt.poss].box.fl--;
    }
    this.undo = [];
    this.boxUndo = [];
    gs.poss = c.alt.poss;
    gs.ball = c.alt.ball;
    gs.down = c.alt.down;
    gs.dist = Math.max(1, c.alt.dist);
    gs.phase = 'play';
    gs.running = false;
    gs.drive.side = c.alt.poss;
    gs.side[c.side].mom = momHit(gs.side[c.side].mom, 'fourthConv', 1);
    if (c.side === 1) gs.crowd = crowdHit(gs.crowd, 'bigPlay');
    this.refresh();
    this.say(t('{team} challenge... and the call is OVERTURNED! Ball at the {y}.', { team: this.tmAbbr(c.side), y: yl(gs.ball) }), 'chal');
    if (gs.down > 4) this.turnoverOnDowns(gs.poss, (1 - gs.poss) as 0 | 1);
    return true;
  }

  private runText(R: Result): string {
    const p = this.n(R.by);
    const dn = this.n(R.def);
    if (R.gain <= 0) return pick(this.gs, [t('{p} is stuffed by {d} for {y}.', { p, d: dn, y: R.gain || t('no gain') }), t('Nowhere to go: {d} drops {p} ({y}).', { p, d: dn, y: R.gain })]);
    if (R.gain >= 20) return pick(this.gs, [t('{p} breaks loose for {y} yards!', { p, y: R.gain }), t('{p} finds a seam and is gone for {y}!', { p, y: R.gain })]);
    return R.type === 'outside' ? t('{p} bounces outside for {y}. Tackle by {d}.', { p, y: R.gain, d: dn }) : R.type === 'qbrun' ? t('{p} keeps it on the option for {y}.', { p, y: R.gain }) : t('{p} up the middle for {y}. Tackle by {d}.', { p, y: R.gain, d: dn });
  }
  private passText(R: Result, qb: Player): string {
    const q = this.n(qb);
    const p = this.n(R.tgt);
    const y = R.gain;
    if (R.type === 'screen') return t('Screen to {p} for {y}.', { p, y });
    if (y >= 25) return pick(this.gs, [t('{q} goes deep to {p} for {y} yards!', { q, p, y }), t('{p} gets behind the defense: {y} yards from {q}!', { q, p, y })]);
    if (R.type === 'pa') return t('Play-action: {q} hits {p} for {y}.', { q, p, y });
    if (R.type === 'trick') return t('Trick play! {p} comes down with it for {y}.', { p, y });
    return R.press ? t('{q} stands in and finds {p} for {y}.', { q, p, y }) : t('{q} to {p} for {y}.', { q, p, y });
  }

  // ------------------------------------------------------------------ fatigue & injuries
  private drain(s: 0 | 1, d: 0 | 1, hurry: boolean): void {
    const { gs } = this;
    const heat = gs.wx.cond === 'heat' ? 1.25 : 1;
    const alt = this.lg.teams[gs.side[1].tid].stadium.alt > 4000 ? CTX.home.altitudeFatigue : 1;
    const go = (k: 0 | 1, l: (Player | null | undefined)[], base: number): void => {
      const f = gs.side[k].fat;
      const m = base * heat * (k === 0 ? alt : 1) * (hurry ? 1.3 : 1);
      for (const p of l) if (p) f[p.id] = Math.min(100, (f[p.id] ?? 0) + m * (1.75 - p.r.sta / 110));
    };
    const o = this.c[s].lu;
    const l = this.c[d].lu;
    go(s, o.ol, 1.0);
    go(s, [o.wr[0], o.wr[1], o.wr[2], o.te[0]], 1.45);
    go(s, [o.rb[0]], 1.7);
    go(s, [o.qb], 0.7);
    go(d, l.dl, 2.2);
    go(d, l.lb, 1.4);
    go(d, [...l.cb, l.fs, l.ss, l.nb], 1.2);
  }
  private postSnap(): void {
    const { gs, lg } = this;
    gs.wps.push(Math.round(this.homeWp() * 1000) / 1000);
    if (lg.set.injFreq > 0) {
      for (const s of [0, 1] as const) {
        const tm = this.c[s].tm;
        const turf = this.lg.teams[gs.side[1].tid].stadium.turf ? 1.07 : 1;
        if (!chance(gs, SIM.inj * lg.set.injFreq * injuryFactor(lg, tm) * turf)) continue;
        const lu = this.c[s].lu;
        const on = gs.drive.side === s ? [lu.qb, lu.rb[0], ...lu.wr.slice(0, 3), lu.te[0], ...lu.ol] : [...lu.dl, ...lu.lb, ...lu.cb, lu.fs, lu.ss];
        const w: Record<string, number> = { QB: 0.55, RB: 2, WR: 1.25, TE: 1.2, DE: 1, DT: 1, LB: 1.25, CB: 1.15, FS: 1.1, SS: 1.15 };
        const p = weighted(gs, on.filter(Boolean), (x) => (w[x.pos] ?? 0.85) * (0.4 + x.r.inj / 60) * (1.4 - x.r.tou / 190) * (1 + Math.max(0, (gs.side[s].fat[x.id] ?? 0) - 40) * 0.01) * (x.inj?.plan === 'play' ? 3 : 1) * (1 + x.fat * 0.006));
        this.hurt(s, p);
      }
    }
    if (gs.q >= 4) for (const k of [0, 1] as const) gs.big4[k] = Math.max(gs.big4[k], this.margin(k));
  }
  hurt(s: 0 | 1, p: Player): void {
    const { gs, lg } = this;
    const i = rollInjury(gs, lg.season, gs.wk, p.r.tou > 85 ? 0.8 : 1);
    if (i.tier === 1) {
      gs.side[s].out[p.id] = gs.snap + randInt(gs, 8, 20);
      gs.inj.push({ pid: p.id, side: s, inj: null, t: t('Shaken up'), w: 0 });
      gs.last.ctx = t('{p} is shaken up and heads to the sideline.', { p: this.n(p) });
    } else {
      gs.side[s].out[p.id] = 9999;
      gs.inj.push({ pid: p.id, side: s, inj: i, t: i.type, w: i.wks });
      gs.last.ctx = t('{p} is down on the field. {i}. He will not return.', { p: this.n(p), i: t(i.type) });
    }
    if (gs.logAll) gs.log.push({ q: gs.q, c: Math.round(gs.clock), o: gs.drive.side, d: gs.down, y: gs.dist, b: gs.ball, t: gs.last.ctx, s: [gs.side[0].score, gs.side[1].score], k: 'inj', g: 0, wp: 50 });
    this.refresh();
  }
  player(id: number): Player | undefined {
    return findP(this.lg, id);
  }
}

const slotSpeed = (p: Player): number => p.r.spd * 0.55 + p.r.elu * 0.45 + 3;
/** Yard-line label from the offence's point of view, e.g. 30 -> "own 30", 64 -> "opp 36". */
export const yl = (b: number): string => (b === 50 ? '50' : b < 50 ? t('own {y}', { y: Math.round(b) }) : t('opp {y}', { y: Math.round(100 - b) }));

/** Home win probability from margin, expected points of the current possession, seconds left and pre-game edge (points). */
export function winProb(margin: number, ep: number, secs: number, pre: number): number {
  const f = clamp(secs / 3600, 0, 1);
  const sd = 13.4 * Math.sqrt(f) + 0.35;
  const z = (margin + ep * Math.min(1, 0.25 + f * 4) + pre * f) / sd;
  const x = Math.abs(z);
  const k = 1 / (1 + 0.2316419 * x);
  const n = 1 - 0.39894228 * Math.exp((-x * x) / 2) * k * (0.31938153 + k * (-0.356563782 + k * (1.781477937 + k * (-1.821255978 + k * 1.330274429))));
  return clamp(z >= 0 ? n : 1 - n, 0.001, 0.999);
}
