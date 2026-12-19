/** Integrity audit and season runner shared by the soak script and the unit tests. */
import type { League } from './types';
import { allOf, inSeason, nameOf, onRoster } from './league/core';
import { capSheet, contractEnd } from './contracts/cap';
import { PS_LIMIT } from './league/roster';
import { depthProblems } from './league/depth';
import { advance } from './league/calendar';
import { teamStrength } from './league/create';
import { ATTRS } from './players/positions';

/** Returns human-readable rule violations (empty = healthy league). */
export function audit(lg: League, skipUser = false): string[] {
  const out: string[] = [];
  const ids = new Set<number>();
  for (const p of lg.players) {
    if (ids.has(p.id)) out.push(`duplicate player ${p.id}`);
    ids.add(p.id);
    if (!Number.isFinite(p.ovr) || p.ovr < 20 || p.ovr > 99) out.push(`${nameOf(p)} ovr ${p.ovr}`);
    for (const a of ATTRS) if (!Number.isFinite(p.r[a]) || p.r[a] < 0 || p.r[a] > 99) out.push(`${nameOf(p)} ${a} ${p.r[a]}`);
    if (!Number.isFinite(p.mor) || p.mor < 0 || p.mor > 100) out.push(`${nameOf(p)} morale ${p.mor}`);
    if (p.tid >= 0 && !p.ct) out.push(`${nameOf(p)} (${lg.teams[p.tid].abbr}) has no contract`);
    if (p.tid >= 0 && p.ct?.yrs.some((y) => !Number.isFinite(y.base + y.sb + y.rb) || y.base < 0 || y.sb < -1)) out.push(`${nameOf(p)} broken contract`);
    if (p.tid >= 0 && inSeason(lg) && p.ct && contractEnd(p.ct) < lg.season) out.push(`${nameOf(p)} plays on an expired contract`);
  }
  const season = inSeason(lg);
  for (const tm of lg.teams) {
    if (skipUser && tm.tid === lg.user) continue;
    const l = allOf(lg, tm.tid);
    const n = l.filter(onRoster).length;
    if (n > (season ? 53 : 90)) out.push(`${tm.abbr} has ${n} active players`);
    if (season && n < 46) out.push(`${tm.abbr} has only ${n} active players`);
    if (l.filter((p) => p.st === 'P').length > PS_LIMIT) out.push(`${tm.abbr} practice squad too big`);
    if (season) {
      const s = capSheet(lg, tm.tid).space;
      if (s < 0) out.push(`${tm.abbr} is ${-s} over the cap`);
      const bad = depthProblems(lg, tm);
      if (bad.length) out.push(`${tm.abbr} cannot fill ${bad.join(',')}`);
    }
    for (const s in tm.depth) for (const id of tm.depth[s as 'QB']) if (!ids.has(id)) out.push(`${tm.abbr} depth ${s} has ghost ${id}`);
    if (!Number.isFinite(tm.elo) || !Number.isFinite(tm.chem) || !Number.isFinite(tm.cash)) out.push(`${tm.abbr} broken numbers`);
  }
  return out;
}

export interface SeasonMetrics {
  y: number; champ: string; pts: number; topOvr: number; lowOvr: number; spread: number; sbElo: string; bestW: string; worstW: string; trades: number; inj: number; susp: number; blown: number; cocky: number; minSpace: number; players: number; bytes: number;
  n90: number; n95: number; starter: number; sdW: number; home: number; playoff: string[];
}
/** Plays from the current point until the next league year has begun, auditing on the way. */
export function runSeason(lg: League, check: (lg: League, where: string) => void): SeasonMetrics {
  const y = lg.season;
  let m: SeasonMetrics | null = null;
  let minSpace = Infinity;
  for (let i = 0; i < 80 && !(m && lg.phase === 'RESIGN'); i++) {
    const before = lg.phase;
    advance(lg);
    if (inSeason(lg)) for (const tm of lg.teams) minSpace = Math.min(minSpace, capSheet(lg, tm.tid).space);
    check(lg, `${lg.phase} ${lg.week}/${lg.day}`);
    if (lg.phase === 'END' && before !== 'END') m = metrics(lg, minSpace);
  }
  if (!m) throw new Error(`season ${y} did not finish, stuck in ${lg.phase}`);
  return m;
}
function metrics(lg: League, minSpace: number): SeasonMetrics {
  const r1 = (x: number): number => Math.round(x * 10) / 10;
  const str = lg.teams.map((x) => teamStrength(lg, x)).sort((a, b) => b - a);
  const g = lg.games.filter((x) => x.res && x.wk >= 1);
  const reg = g.filter((x) => x.wk <= 18);
  const w = lg.teams.map((x) => ({ a: x.abbr, w: x.hist[0].w, l: x.hist[0].l })).sort((a, b) => b.w - a.w);
  const mean = 8.5;
  const starters = lg.teams.flatMap((tm) => ['QB', 'RB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT', 'DE', 'DT', 'LB', 'CB', 'FS', 'SS'].map((s) => lg.players.find((p) => p.id === tm.depth[s as 'QB'][0])?.ovr ?? 60));
  return {
    y: lg.season, champ: lg.teams[lg.hist.seasons[0].champ].abbr, pts: r1(reg.reduce((s, x) => s + x.res!.s[0] + x.res!.s[1], 0) / reg.length / 2), topOvr: r1(str[0]), lowOvr: r1(str[31]), spread: r1(str[0] - str[31]),
    sbElo: `${lg.teams[lg.hist.seasons[0].champ].elo.toFixed(0)}`, bestW: `${w[0].a} ${w[0].w}-${w[0].l}`, worstW: `${w[31].a} ${w[31].w}-${w[31].l}`, trades: lg.tx.filter((x) => x.kind === 'trade' && x.y === lg.season).length / 2,
    inj: lg.players.reduce((s, p) => s + p.injHist.filter((i) => i.y === lg.season && i.w >= 4).length, 0), susp: lg.players.reduce((s, p) => s + p.log.filter((e) => e.kind === 'suspension' && e.y === lg.season).length, 0), blown: g.filter((x) => (x.res!.blown ?? 0) >= 17).length,
    cocky: Math.round((g.reduce((s, x) => s + (x.res!.mind?.[0] ?? 0) + (x.res!.mind?.[1] ?? 0), 0) / g.length) * 100) / 100, minSpace, players: lg.players.length, bytes: JSON.stringify(lg).length,
    n90: lg.players.filter((p) => p.ovr >= 90).length, n95: lg.players.filter((p) => p.ovr >= 95).length, starter: starters.reduce((a, b) => a + b, 0) / starters.length, sdW: Math.sqrt(w.reduce((s, x) => s + (x.w - mean) ** 2, 0) / 32),
    home: reg.filter((x) => x.res!.s[1] > x.res!.s[0]).length / reg.length, playoff: [...new Set(g.filter((x) => x.wk === 19 || x.wk === 20).flatMap((x) => [x.h, x.a]))].map((x) => lg.teams[x].abbr),
  };
}
