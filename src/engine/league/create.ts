/** League creation from the bundled real data, including scenario starts. */
import type { Contract, League, Phase, Player, Pos, Settings, StatKey, Team, GamePlan, PracticePlan, DelegKey, DelegMode, Attr, Depth } from '../types';
import { RAW_ATTRS, RAW_CONTRACTS, RAW_HISTORY, RAW_PLAYERS, RAW_SCHEDULE, RAW_STAFF, RAW_TEAMS, START_CAP, START_SEASON } from '../data';
import { gauss, pick, rand, randInt, shuffle } from '../rng';
import { clamp, clamp99 } from '../util';
import { POS, POSITIONS } from '../players/positions';
import { makePlayer } from '../players/make';
import { autoDepth } from './depth';
import { allOf, joinTeam, morale } from './core';
import { buildContract, capSheet, deadOnCut, marketApy, marketShare, minContract, psContract, vetMin, yearOf } from '../contracts/cap';
import { HIREABLE, PERS, makeStaff, refillStaffPool, staffSalary, staffScore } from '../staff/staff';
import { generateClass } from '../draft/prospects';
import { keepValue } from '../players/value';
import { preseason } from './schedule';
import { cutPlayer } from './roster';

export const SCHEMA = 1;
export const SCENARIOS: Record<string, { name: string; desc: string }> = {
  real: { name: 'Real teams, real situation', desc: 'The league exactly as it is. The default.' },
  worst: { name: 'Worst roster in the league', desc: 'Your six best players are gone. Patience is thin, draft picks are plenty.' },
  caphell: { name: 'Cap hell', desc: 'Years of restructures come due: heavy dead money for three seasons.' },
  aging: { name: 'Win now with an aging QB', desc: 'A star quarterback with one or two years left. The owner wants a title before he retires.' },
  fantasy: { name: 'Rebuild from scratch', desc: 'Every player goes into one pool and all 32 teams draft from zero.' },
};
export const defaultSettings = (): Settings => ({ diff: 1, injFreq: 1, evFreq: 1, fog: true, arcade: false, tradeDiff: 1, capOn: true, psych: 1, advisor: true, autoPlay: false });
export const DELEG_KEYS: DelegKey[] = ['depth', 'practice', 'plan', 'calls', 'medical', 'resign', 'ps', 'inactives', 'scouting', 'draft', 'cuts'];
export const delegPreset = (k: 'recommended' | 'all' | 'none'): Record<DelegKey, DelegMode> => {
  const o = {} as Record<DelegKey, DelegMode>;
  for (const d of DELEG_KEYS) o[d] = k === 'all' ? 'staff' : k === 'none' ? 'me' : ['ps', 'inactives', 'medical', 'cuts', 'practice'].includes(d) ? 'staff' : d === 'draft' || d === 'resign' ? 'me' : 'ask';
  return o;
};
export const defaultPlan = (): GamePlan => ({
  run: 45, aggr: 50, tempo: 1, feature: null, pa: 25, protect: 40, go4: 45, two: 30, blitz: 28, man: 45, shell: 5, shadow: false, spy: false, focus: 50, onside: 5, ret: 50, fake: 3, rot: 50, lead: 'balanced', trail: 'aggr',
});
export const defaultPractice = (): PracticePlan => ({ days: [{ int: 1, focus: 'passO' }, { int: 1, focus: 'runD' }, { int: 0, focus: 'opp' }], backups: 1 });

export interface CreateOpts {
  user: number; coach: string; avatar?: number; seed?: number; set?: Partial<Settings>; scenario?: string; start?: 'REG' | 'CAMP'; name?: string; deleg?: 'recommended' | 'all' | 'none'; id?: string; now?: number;
}

const emptyDepth = (): Depth => ({}) as Depth;

function realContract(id: number, season: number): Contract | null {
  const c = RAW_CONTRACTS[id];
  if (!c) return null;
  const yrs = c.y.map(([y, base, sb, rb, g]) => ({ y, base, sb, rb, g, inc: 0 }));
  // real deals often end in placeholder years with absurd salaries that never get paid: treat them as void years
  const fake = yrs.findIndex((x) => x.y > season && x.base + x.rb > START_CAP * 0.235);
  if (fake > 0) for (const x of yrs.slice(fake)) x.base = x.rb = x.g = 0;
  if (!yrs.length || yrs[0].y > season || yrs[0].base + yrs[0].rb <= 0) return null;
  let voidYrs = 0;
  for (let i = yrs.length - 1; i > 0 && yrs[i].base + yrs[i].rb <= 0; i--) voidYrs++;
  return { yrs, kind: c.r ? 'rookie' : 'vet', signed: c.s, ...(voidYrs ? { voidYrs } : {}) };
}

export function createLeague(o: CreateOpts): League {
  const season = START_SEASON;
  const seed = o.seed ?? 1;
  const scenario = o.scenario ?? 'real';
  const lg: League = {
    v: SCHEMA, id: o.id ?? `lg${seed}`, name: o.name ?? '', created: o.now ?? 0, seed, rng: seed >>> 0, tick: 0, season, start: season, phase: 'REG', week: 1, day: 0, user: o.user, fired: false, retired: false, jobs: [],
    nextId: 10000, cap: START_CAP, players: [], teams: [], staff: [], games: [], picks: [], draft: null, live: null, news: [], tx: [], inbox: [], cards: [], evLog: {}, chains: [], mods: [], offers: [], nego: {}, bids: [], stories: [], battles: [], power: [],
    hist: { champs: RAW_HISTORY.champs.map((c) => ({ ...c })), awards: [], rec: RAW_HISTORY.records.map((r) => ({ ...r })), frec: {}, retired: [], drafts: [], seasons: [], games: [], allPro: [], standings: [] },
    coach: { name: o.coach, avatar: o.avatar ?? 0, rep: 50, sp: 1, perks: {}, mot: 66, age: 45, rec: { w: 0, l: 0, t: 0, pw: 0, pl: 0 }, titles: 0, coy: 0, legacy: 0, hist: [], picks: [], trades: [], timeline: [{ y: season, t: `Hired by the ${RAW_TEAMS[o.user].city} ${RAW_TEAMS[o.user].name}` }] },
    set: { ...defaultSettings(), ...o.set }, deleg: delegPreset(o.deleg ?? 'recommended'), ach: {}, tut: {}, scenario, flags: {}, press: null, lastGid: null, review: null, stop: null,
  };

  // ---- teams ----
  lg.teams = RAW_TEAMS.map((r, tid): Team => {
    const winp = (r.rec[0] + r.rec[2] / 2) / 17;
    return {
      tid, abbr: r.abbr, city: r.city, name: r.name, conf: r.conf as 0 | 1, div: r.div as 0 | 1 | 2 | 3, c1: r.c1, c2: r.c2, stadium: r.stadium as Team['stadium'], market: r.market as 1 | 2 | 3,
      hype: Math.round(clamp(35 + winp * 45 + (r.passion - 78) * 0.4, 20, 95)), loyalty: r.passion, passion: r.passion,
      owner: { name: r.ownerName, type: r.owner, trust: r.owner === 'patient' ? 66 : r.owner === 'win-now' ? 54 : 60, goals: [], staffBudget: Math.round((15000 + r.market * 2500) * (r.owner === 'frugal' ? 0.85 : r.owner === 'flashy' ? 1.2 : 1)) },
      off: r.off, def: r.def, strat: 'balanced', depth: emptyDepth(), inactive: null, captains: [], chem: 60, dead: {}, roll: 0, adj: 0, ticket: 110 + r.market * 15, fac: { train: randInt(lg, 1, 3), med: randInt(lg, 1, 3), anal: randInt(lg, 1, 3), stad: randInt(lg, 1, 3) },
      build: null, rev: 0, cash: r.owner === 'frugal' ? 60000 : r.market * 30000 + 40000, plan: defaultPlan(), prac: defaultPractice(), prep: {}, gm: { name: '', type: pick(lg, PERS), shrewd: randInt(lg, 45, 90), mem: 0, hot: 0 },
      irUsed: 0, w: 0, l: 0, t: 0, pf: 0, pa: 0, streak: 0, elo: Math.round(1500 + (winp - 0.5) * 320), lastFinish: r.lastFinish, hist: [], ring: [], retNo: [], titles: [], lostFA: [], gotFA: [], trend: [],
    };
  });

  // ---- players ----
  for (const r of RAW_PLAYERS) {
    const ratings = {} as Player['r'];
    RAW_ATTRS.forEach((a: Attr, i) => (ratings[a] = r.r[i]));
    const [work, ego, lead, loy, comp, coach, media] = r.per;
    const age = season - r.b;
    lg.players.push({
      id: r.id, fn: r.fn, ln: r.ln, pos: r.pos, born: r.b, ht: r.ht, wt: r.wt, col: r.col, exp: r.x, dr: r.dr ? { y: r.dr[0], r: r.dr[1], p: r.dr[2], tid: r.dr[3] } : null, tid: r.t, no: r.no, arch: r.a, r: ratings, ovr: r.o, prev: r.o, pot: Math.max(r.p, r.o),
      per: { work, ego, lead, loy, comp, coach, media }, mor: randInt(lg, 62, 80), rep: clamp99(55 + (ratings.dis - 70) * 0.4 + r.pb * 3), st: 'A', ct: null, inj: null, injHist: [], susp: 0, fit: r.x === 0 ? randInt(lg, 42, 60) : randInt(lg, 68, 92), fat: 0,
      stats: r.s.map((s) => ({ ...(s as Partial<Record<StatKey, number>>), y: s.y, tid: s.tid })), log: [], aw: [], pb: r.pb, ap: r.ap, hs: r.hs, prog: [], since: Math.max(r.b + 22, season - Math.min(r.x, randInt(lg, 0, 4))),
    });
    const p = lg.players[lg.players.length - 1];
    if (p.tid >= 0) {
      const ct = realContract(r.id, season);
      const prev = p.stats.filter((s) => s.tid !== p.tid && s.y === season - 1);
      if (prev.length) p.prevTid = prev[0].tid;
      if (r.st === 'P') {
        p.st = 'P';
        p.ct = psContract(season, lg.cap);
      } else p.ct = ct ?? (p.ovr >= 72 && age < 33 ? buildContract({ yrs: 2, apy: marketApy(lg, p) * 0.7, gtd: 0.3, bonus: 0.2 }, season, 'vet', vetMin(p.exp, lg.cap), lg.cap) : minContract(p, season, lg.cap));
      if (p.ct.kind === 'rookie' && p.dr?.r === 1) {
        const c = p.ct;
        c.opt5 = c.yrs.some((x) => x.y === p.dr!.y + 4) ? 'taken' : season - p.dr.y >= 3 ? 'declined' : 'open';
      }
    }
  }

  // ---- staff ----
  for (const tm of lg.teams) {
    const s = RAW_STAFF[tm.abbr];
    const [w, l] = s.rec;
    const exp = clamp((w + l) / 160, 0, 1);
    const wp = w + l > 20 ? w / (w + l) : 0.47;
    const q = clamp(58 + wp * 24 + exp * 8, 55, 93);
    if (tm.tid !== o.user) lg.staff.push(makeStaff(lg, 'HC', tm.tid, q, { name: s.hc, real: true, off: tm.off, def: tm.def, age: randInt(lg, 41, 63), since: season - Math.min(8, Math.round((w + l) / 17)), rep: clamp99(q) }));
    const uq = tm.owner.staffBudget / 17500;
    lg.staff.push(makeStaff(lg, 'OC', tm.tid, 66 * uq ** 0.15, { name: s.oc, real: true, off: tm.off, since: s.ocs }));
    lg.staff.push(makeStaff(lg, 'DC', tm.tid, 66 * uq ** 0.15, { name: s.dc, real: true, def: tm.def, since: s.dcs }));
    lg.staff.push(makeStaff(lg, 'ST', tm.tid, 64, s.st ? { name: s.st, real: true } : {}));
    for (const role of HIREABLE.slice(3)) lg.staff.push(makeStaff(lg, role, tm.tid, clamp(gauss(lg, 64, 8), 48, 88)));
    for (const x of lg.staff) if (x.tid === tm.tid) x.sal = staffSalary(x.role, staffScore(x));
    const pay = lg.staff.filter((x) => x.tid === tm.tid && x.role !== 'HC').reduce((a, x) => a + x.sal, 0);
    tm.owner.staffBudget = Math.max(tm.owner.staffBudget, Math.round((pay * 1.05) / 100) * 100);
    const first = pick(lg, ['Alex', 'Chris', 'Pat', 'Sam', 'Jordan', 'Morgan', 'Taylor', 'Robin', 'Casey', 'Drew']);
    tm.gm.name = `${first} ${pick(lg, RAW_PLAYERS).ln.replace(/ (Jr\.|Sr\.|I+|IV)$/, '')}`;
  }
  refillStaffPool(lg);

  // ---- rosters: fill holes, balance, free-agent pool ----
  if (scenario === 'fantasy') {
    for (const p of lg.players) if (p.tid >= 0) {
      p.tid = -1;
      p.ct = null;
      p.st = 'A';
    }
  } else {
    for (const tm of lg.teams) fillRoster(lg, tm);
    // money not visible in the data (dead cap, rollover) is approximated so that cap space looks like real life
    for (const tm of lg.teams) {
      const sp = capSheet(lg, tm.tid).space;
      if (sp < 1500) tm.adj = 1500 - sp + randInt(lg, 0, 4000);
      else if (sp > 14000) tm.dead[season] = Math.round(Math.min(70000, (sp - 14000) * (0.55 + rand(lg) * 0.25)));
    }
  }
  for (const pos of POSITIONS) {
    const n = lg.players.filter((p) => p.tid === -1 && p.pos === pos).length;
    const want = Math.max(3, Math.round(POS[pos].need * 3));
    for (let i = n; i < want; i++) lg.players.push(makePlayer(lg, pos, clamp(gauss(lg, 59, 4), 48, 69), randInt(lg, 23, 30)));
  }
  relationships(lg);
  if (scenario !== 'fantasy') finishTeams(lg);

  // ---- picks & prospects ----
  for (let y = season + 1; y <= season + 3; y++) addPicks(lg, y);
  generateClass(lg, season + 1);

  // ---- schedule ----
  let gid = 1;
  lg.games = RAW_SCHEDULE.map((g) => ({ gid: gid++, y: season, wk: g.wk, h: g.h, a: g.a, slot: g.slot, day: g.day, wx: null, res: null, ...(g.n ? { neutral: true } : {}) }));
  if (o.start === 'CAMP') {
    lg.phase = 'CAMP' as Phase;
    lg.week = 0;
    lg.games = [...preseason(lg, lg.teams, season, 500), ...lg.games];
  }
  applyScenario(lg, scenario);
  return lg;
}

export function addPicks(lg: League, y: number): void {
  for (const tm of lg.teams) for (let r = 1; r <= 7; r++) lg.picks.push({ id: lg.nextId++, y, r, orig: tm.tid, own: tm.tid });
}

/** Makes sure a team can field every unit, then trims it to 53 + 16. */
function fillRoster(lg: League, tm: Team): void {
  const min: Partial<Record<Pos, number>> = { QB: 2, RB: 3, WR: 5, TE: 3, LT: 1, LG: 1, C: 1, RG: 1, RT: 1, DE: 4, DT: 4, LB: 5, CB: 5, FS: 2, SS: 2, K: 1, P: 1, LS: 1 };
  const list = (): Player[] => allOf(lg, tm.tid);
  for (const pos in min) {
    const have = list().filter((p) => p.pos === pos).length;
    for (let i = have; i < min[pos as Pos]!; i++) {
      const free = lg.players.filter((p) => p.tid === -1 && p.pos === pos).sort((a, b) => b.ovr - a.ovr)[0];
      const p = free ?? makePlayer(lg, pos as Pos, clamp(gauss(lg, 63, 3), 52, 72), randInt(lg, 23, 28));
      if (!free) lg.players.push(p);
      joinTeam(lg, p, tm.tid);
      p.ct = minContract(p, lg.season, lg.cap);
    }
  }
  // best healthy practice-squad player steps up where a position is thin
  for (const pos in min) {
    const act = list().filter((p) => p.pos === pos && p.st === 'A');
    const ps = list().filter((p) => p.pos === pos && p.st === 'P').sort((a, b) => b.ovr - a.ovr);
    while (act.length < min[pos as Pos]! && ps.length) {
      const p = ps.shift()!;
      p.st = 'A';
      p.ct = minContract(p, lg.season, lg.cap);
      act.push(p);
    }
  }
  trimTo53(lg, tm, min);
  for (const p of list().filter((x) => x.st === 'P').sort((a, b) => b.pot + b.ovr - a.pot - a.ovr).slice(16)) cutPlayer(lg, p, { silent: true, free: true });
  while (list().filter((p) => p.st === 'A').length < 53) {
    const best = [...list().filter((p) => p.st === 'P'), ...lg.players.filter((p) => p.tid === -1)].sort((a, b) => b.ovr - a.ovr)[0];
    if (!best) break;
    if (best.tid === -1) joinTeam(lg, best, tm.tid);
    best.st = 'A';
    best.ct = minContract(best, lg.season, lg.cap);
  }
}
function trimTo53(lg: League, tm: Team, min: Partial<Record<Pos, number>>): void {
  const act = allOf(lg, tm.tid).filter((p) => p.st === 'A');
  const value = (p: Player): number => {
    const save = p.ct ? deadOnCut(p.ct, lg.season, true).save : 0;
    return keepValue(lg, p) - (save > 2000 ? 1.5 : 0) + (p.ct && save < 0 ? 12 : 0) + (p.dr && lg.season - p.dr.y < 3 && p.dr.r <= 4 ? 8 - p.dr.r : 0);
  };
  act.sort((a, b) => value(a) - value(b));
  const cnt: Partial<Record<Pos, number>> = {};
  for (const p of act) cnt[p.pos] = (cnt[p.pos] ?? 0) + 1;
  let extra = act.length - 53;
  let ps = allOf(lg, tm.tid).filter((p) => p.st === 'P').length;
  for (const p of act) {
    if (extra <= 0) break;
    if (cnt[p.pos]! <= (min[p.pos] ?? 0)) continue;
    cnt[p.pos]!--;
    extra--;
    if (p.exp <= 2 && ps < 16) {
      p.st = 'P';
      p.ct = psContract(lg.season, lg.cap);
      ps++;
    } else cutPlayer(lg, p, { silent: true, free: true });
  }
}

/** Depth charts, captains, numbers, chemistry and strategies once rosters are known. */
export function finishTeams(lg: League): void {
  for (const tm of lg.teams) {
    tm.depth = autoDepth(lg, tm);
    tm.captains = pickCaptains(lg, tm);
  }
  const str = lg.teams.map((tm) => ({ tm, v: teamStrength(lg, tm) })).sort((a, b) => b.v - a.v);
  str.forEach(({ tm }, i) => {
    tm.strat = i < 11 ? 'win' : i < 23 ? 'balanced' : 'rebuild';
    tm.elo = Math.round(tm.elo * 0.45 + (1500 + (15.5 - i) * 14) * 0.55);
  });
}
export function pickCaptains(lg: League, tm: Team): number[] {
  return allOf(lg, tm.tid).filter((p) => p.st === 'A').sort((a, b) => b.per.lead + b.ovr * 0.5 + (b.pos === 'QB' ? 8 : 0) - (a.per.lead + a.ovr * 0.5 + (a.pos === 'QB' ? 8 : 0))).slice(0, 6).map((p) => p.id);
}
/** Weighted starter quality, used for strategy, power rankings and owner goals. */
export function teamStrength(lg: League, tm: Team): number {
  const W: [keyof Depth, number, number][] = [['QB', 1, 7], ['RB', 1, 1.2], ['WR', 3, 1.5], ['TE', 1, 1.2], ['LT', 1, 1.6], ['LG', 1, 1], ['C', 1, 1.1], ['RG', 1, 1], ['RT', 1, 1.4], ['DE', 2, 2], ['DT', 2, 1.3], ['LB', 2, 1.2], ['CB', 2, 1.6], ['NB', 1, 1], ['FS', 1, 1.2], ['SS', 1, 1.2], ['K', 1, 0.4]];
  const by = new Map(lg.players.filter((p) => p.tid === tm.tid).map((p) => [p.id, p]));
  let s = 0;
  let w = 0;
  for (const [slot, n, wt] of W)
    for (let i = 0; i < n; i++) {
      const p = by.get(tm.depth[slot]?.[i]);
      s += (p?.ovr ?? 50) * wt;
      w += wt;
    }
  return s / w;
}

/** Friendships, mentors and feuds. */
export function relationships(lg: League, only?: number): void {
  for (const tm of lg.teams) {
    if (only !== undefined && tm.tid !== only) continue;
    const list = allOf(lg, tm.tid);
    for (const p of list) {
      if (p.friends?.length) continue;
      const mates = list.filter((x) => x.id !== p.id && (x.pos === p.pos || x.col === p.col));
      if (mates.length) p.friends = shuffle(lg, mates).slice(0, randInt(lg, 1, 2)).map((x) => x.id);
    }
    const vets = list.filter((p) => p.exp >= 6 && p.per.lead >= 62);
    for (const r of list.filter((p) => p.exp <= 1 && !p.ment)) {
      const v = vets.find((x) => (x.pos === r.pos || POSG(x.pos) === POSG(r.pos)) && !list.some((y) => y.ment === x.id));
      if (v && rand(lg) < 0.5) r.ment = v.id;
    }
    const hot = list.filter((p) => p.per.ego > 68 || p.r.dis < 48);
    if (hot.length >= 2 && rand(lg) < 0.35) {
      const [a, b] = shuffle(lg, hot);
      if (a.foe === undefined && b.foe === undefined) {
        a.foe = b.id;
        b.foe = a.id;
      }
    }
  }
}
const POSG = (p: Pos): string => (/^(LT|LG|C|RG|RT)$/.test(p) ? 'OL' : /^(DE|DT)$/.test(p) ? 'DL' : /^(CB|FS|SS)$/.test(p) ? 'DB' : p);

function applyScenario(lg: League, sc: string): void {
  const tm = lg.teams[lg.user];
  const mine = (): Player[] => allOf(lg, lg.user).filter((p) => p.st === 'A');
  const swap = (a: Player, b: Player): void => {
    const [ta, tb] = [a.tid, b.tid];
    const [ca, cb] = [a.ct, b.ct];
    joinTeam(lg, a, tb);
    joinTeam(lg, b, ta);
    a.ct = ca;
    b.ct = cb;
  };
  if (sc === 'worst') {
    const best = mine().sort((a, b) => b.ovr - a.ovr).slice(0, 6);
    for (const p of best) {
      const other = lg.players.filter((x) => x.tid >= 0 && x.tid !== lg.user && x.st === 'A' && x.pos === p.pos && x.ovr <= 72 && x.ovr >= 64).sort((a, b) => b.ovr - a.ovr)[0];
      if (other) swap(p, other);
    }
    for (const r of [1, 2, 3]) {
      const donor = lg.picks.find((k) => k.y === lg.season + 1 && k.r === r && k.own !== lg.user && k.orig === k.own);
      if (donor) donor.own = lg.user;
    }
  } else if (sc === 'caphell') {
    for (const [i, share] of [0.12, 0.17, 0.1].entries()) tm.dead[lg.season + i] = Math.round((tm.dead[lg.season + i] ?? 0) + lg.cap * share);
    for (const p of mine().sort((a, b) => b.ovr - a.ovr).slice(0, 8)) {
      const y = yearOf(p.ct, lg.season + 1);
      if (y) y.sb += Math.round(marketShare(p.pos, p.ovr) * lg.cap * 0.2);
    }
    const sp = capSheet(lg, lg.user).space;
    if (sp < 0) tm.adj += 500 - sp;
  } else if (sc === 'aging') {
    const old = lg.players.filter((p) => p.pos === 'QB' && p.tid >= 0 && lg.season - p.born >= 33).sort((a, b) => b.ovr - a.ovr)[0];
    const cur = mine().filter((p) => p.pos === 'QB').sort((a, b) => b.ovr - a.ovr)[0];
    if (old && cur && old.tid !== lg.user) {
      swap(old, cur);
      old.mor = 88;
      morale(cur, -5);
    }
    tm.owner.type = 'win-now';
    tm.owner.trust = 50;
  }
  if (sc !== 'real' && sc !== 'fantasy') {
    for (const t of lg.teams) t.depth = autoDepth(lg, t);
    const sp = capSheet(lg, lg.user).space;
    if (sp < 0) tm.adj += 1000 - sp;
  }
}
