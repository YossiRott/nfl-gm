/** Season awards, All-Pro and Pro Bowl teams, retirement, Hall of Fame. */
import type { Award, League, Player, Pos, RetiredPlayer, StatLine } from '../types';
import { gauss } from '../rng';
import { careerStats, mail, nameOf, news, note, removeFromTeam, staffOf, statsIn, teamName, userTeam } from '../league/core';
import { gameScore } from '../sim/postgame';
import { teamStrength } from '../league/create';
import { t } from '../../i18n/en';
import { clamp } from '../util';

const OFF: Pos[] = ['QB', 'RB', 'FB', 'WR', 'TE'];
const DEF: Pos[] = ['DE', 'DT', 'LB', 'CB', 'FS', 'SS'];
export interface Cand { p: Player; st: StatLine; s: number; tid: number }

/** Production score for one season; linemen are judged by rating and playing time. */
export function seasonScore(lg: League, p: Player, y = lg.season): Cand | null {
  const st = statsIn(p, y);
  if ((st.gp ?? 0) < 8) return null;
  const tid = p.stats.filter((r) => r.y === y).sort((a, b) => (b.gp ?? 0) - (a.gp ?? 0))[0]?.tid ?? p.tid;
  const part = clamp((st.snp ?? 0) / 900, 0.2, 1.1);
  let s = gameScore(st);
  if (p.pos === 'QB') s = s * 0.62 + (p.ovr - 70) * 4 + ((st.py ?? 0) / Math.max(1, st.pa ?? 1) - 6.8) * 22;
  else if (p.pos === 'WR' || p.pos === 'TE') s = s * 0.95 + (p.ovr - 70) * 1.5;
  else if (p.pos === 'RB') s = s * 0.9 + (p.ovr - 70) * 1.5;
  else if (DEF.includes(p.pos)) s = s * (p.pos === 'CB' ? 1.15 : p.pos === 'LB' ? 0.72 : p.pos === 'DT' ? 1.25 : 1) + (p.ovr - 70) * 3 * part;
  else if (p.pos === 'K') s = s * 0.5 + ((st.fgm ?? 0) / Math.max(1, st.fga ?? 1) - 0.8) * 100;
  else s = (p.ovr - 60) * 5 * part - (st.ska ?? 0) * 2;
  return { p, st, s, tid };
}
export function giveAwards(lg: League): void {
  const c = lg.players.map((p) => seasonScore(lg, p)).filter((x): x is Cand => !!x);
  const y = lg.season;
  const winp = (tid: number): number => (lg.teams[tid].w + lg.teams[tid].t / 2) / 17;
  const give = (a: string, x: Cand | undefined, line: string): void => {
    if (!x) return;
    x.p.aw.push({ y, a });
    note(lg, x.p, 'award', 'Won {a}', { a });
    lg.hist.awards.push({ y, a, pid: x.p.id, name: nameOf(x.p), tid: x.tid, note: line });
    news(lg, 'award', '{n} ({t}) is named {a}', { n: nameOf(x.p), t: lg.teams[x.tid].abbr, a }, { pid: x.p.id, tid: x.tid, big: a === 'MVP' });
  };
  const top = (f: (x: Cand) => boolean, w: (x: Cand) => number): Cand | undefined => c.filter(f).map((x) => ({ x, v: w(x) })).sort((a, b) => b.v - a.v)[0]?.x;
  const mvp = top((x) => [...OFF, ...DEF].includes(x.p.pos), (x) => x.s * (x.p.pos === 'QB' ? 1.22 : 0.86) * (0.55 + winp(x.tid) * 0.75));
  give('MVP', mvp, statLine(mvp));
  const o = top((x) => OFF.includes(x.p.pos), (x) => x.s * (x.p.pos === 'QB' ? 0.8 : 1.18) * (x === mvp ? 0.92 : 1));
  give('Offensive Player of the Year', o, statLine(o));
  const d = top((x) => DEF.includes(x.p.pos), (x) => x.s);
  give('Defensive Player of the Year', d, statLine(d));
  const rook = (x: Cand): boolean => x.p.stats.length > 0 && Math.min(...x.p.stats.map((r) => r.y)) === y && x.p.exp === 0;
  const or = top((x) => rook(x) && OFF.includes(x.p.pos), (x) => x.s * (x.p.pos === 'QB' ? 1.05 : 1.1));
  give('Offensive Rookie of the Year', or, statLine(or));
  const dr = top((x) => rook(x) && DEF.includes(x.p.pos), (x) => x.s);
  give('Defensive Rookie of the Year', dr, statLine(dr));
  const cb = top((x) => x.p.injHist.some((i) => i.y === y - 1 && i.w >= 8) || (statsIn(x.p, y - 1).gp ?? 17) < 8 && x.p.exp > 1, (x) => x.s + gauss(lg, 0, 4));
  give('Comeback Player of the Year', cb, statLine(cb));

  // coach of the year: wins above what the roster promised
  const str = [...lg.teams].sort((a, b) => teamStrength(lg, b) - teamStrength(lg, a));
  const coy = [...lg.teams].map((tm) => ({ tm, v: winp(tm.tid) * 17 + str.indexOf(tm) * 0.24 })).sort((a, b) => b.v - a.v)[0].tm;
  const name = coy.tid === lg.user ? lg.coach.name : (staffOf(lg, coy.tid, 'HC')?.name ?? '');
  lg.hist.awards.push({ y, a: 'Coach of the Year', name, tid: coy.tid, note: `${coy.w}-${coy.l}${coy.t ? `-${coy.t}` : ''}` });
  news(lg, 'award', '{n} ({t}) is the Coach of the Year', { n: name, t: coy.abbr }, { tid: coy.tid });
  if (coy.tid === lg.user) {
    lg.coach.coy++;
    lg.coach.rep = clamp(lg.coach.rep + 8, 0, 100);
    lg.coach.timeline.unshift({ y, t: t('Coach of the Year') });
  }

  // All-Pro first team and Pro Bowl selections
  const N: [Pos[], number, number][] = [[['QB'], 1, 3], [['RB'], 1, 3], [['WR'], 3, 4], [['TE'], 1, 2], [['LT', 'RT'], 2, 3], [['LG', 'RG'], 2, 3], [['C'], 1, 2], [['DE'], 2, 4], [['DT'], 2, 3], [['LB'], 2, 4], [['CB'], 2, 4], [['FS', 'SS'], 2, 3], [['K'], 1, 1], [['P'], 1, 1]];
  const first: League['hist']['allPro'][number]['first'] = [];
  const bowl: typeof first = [];
  for (const [ps, ap, pb] of N) {
    const l = c.filter((x) => ps.includes(x.p.pos)).sort((a, b) => b.s - a.s);
    for (const x of l.slice(0, ap)) {
      x.p.aw.push({ y, a: 'All-Pro' });
      x.p.ap = (x.p.ap ?? 0) + 1;
      first.push({ pid: x.p.id, name: nameOf(x.p), pos: x.p.pos, tid: x.tid });
    }
    for (const conf of [0, 1]) for (const x of l.filter((z) => lg.teams[z.tid].conf === conf).slice(0, pb)) {
      x.p.aw.push({ y, a: 'Pro Bowl' });
      x.p.pb = (x.p.pb ?? 0) + 1;
      x.p.rep = clamp(x.p.rep + 2, 0, 100);
      bowl.push({ pid: x.p.id, name: nameOf(x.p), pos: x.p.pos, tid: x.tid });
    }
  }
  lg.hist.allPro.unshift({ y, first, bowl });
  if (lg.hist.allPro.length > 12) lg.hist.allPro.length = 12;
  if (mvp?.tid === lg.user) lg.flags.userMvp = (lg.flags.userMvp ?? 0) + 1;
}
export function statLine(x: { p: Player; st: StatLine } | undefined): string {
  if (!x) return '';
  const s = x.st;
  const f = (n?: number): string => Math.round((n ?? 0) * 10) / 10 === Math.round(n ?? 0) ? Math.round(n ?? 0).toLocaleString('en-US') : (n ?? 0).toFixed(1);
  if (x.p.pos === 'QB') return t('{a} yds, {b} TD, {c} INT', { a: f(s.py), b: f(s.ptd), c: f(s.int) });
  if (x.p.pos === 'RB' || x.p.pos === 'FB') return t('{a} rush yds, {b} TD', { a: f(s.ry), b: f((s.rtd ?? 0) + (s.rctd ?? 0)) });
  if (x.p.pos === 'WR' || x.p.pos === 'TE') return t('{a} rec, {b} yds, {c} TD', { a: f(s.rec), b: f(s.rcy), c: f(s.rctd) });
  if (x.p.pos === 'K') return t('{a}/{b} FG, long {c}', { a: f(s.fgm), b: f(s.fga), c: f(s.fglg) });
  if (x.p.pos === 'P') return t('{a} punts, {b} avg', { a: f(s.pn), b: s.pn ? (s.pny! / s.pn).toFixed(1) : '0' });
  if (DEF.includes(x.p.pos)) return t('{a} tackles, {b} sacks, {c} INT', { a: f(s.tk), b: f(s.sack), c: f(s.di) });
  return t('{a} games, {b} snaps', { a: f(s.gp), b: f(s.snp) });
}

/** Career value used for the Hall of Fame. Real accolades from before the save count too. */
export function careerValue(p: Player): number {
  const st = careerStats(p);
  const mvps = p.aw.filter((a) => a.a === 'MVP').length;
  const poys = p.aw.filter((a) => /Offensive Player|Defensive Player/.test(a.a)).length;
  const base = gameScore(st) * (p.pos === 'QB' ? 0.022 : DEF.includes(p.pos) ? 0.055 : 0.045);
  return Math.round((base + (p.ap ?? 0) * 11 + (p.pb ?? 0) * 4.5 + mvps * 16 + poys * 10 + Math.min(16, p.stats.length) * 0.8) * 10) / 10;
}
export function retire(lg: League, p: Player, big = false): void {
  const peak = Math.max(p.ovr, ...(p.prog ?? []), p.prev);
  const tid = p.tid >= 0 ? p.tid : (p.prevTid ?? -1);
  // the team where he spent most of his career
  const by = new Map<number, number>();
  for (const s of p.stats) by.set(s.tid, (by.get(s.tid) ?? 0) + (s.gp ?? 1));
  const home = [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? tid;
  const score = careerValue(p);
  if (score >= 14 || (home === lg.user && score >= 7)) {
    const st = careerStats(p);
    const r: RetiredPlayer = { id: p.id, name: nameOf(p), pos: p.pos, last: lg.season, tid: home, peak, st, aw: p.aw.slice(), score, col: p.col, dr: p.dr, seasons: new Set(p.stats.map((s) => s.y)).size, no: p.no };
    lg.hist.retired.push(r);
  }
  if (p.ovr >= 80 || score > 45 || (p.tid === lg.user && p.ovr >= 72)) news(lg, 'retire', big ? 'Shock retirement: {pos} {n} ({t}) walks away from the game' : '{pos} {n} ({t}) retires', { pos: p.pos, n: nameOf(p), t: tid >= 0 ? lg.teams[tid].abbr : 'FA' }, { pid: p.id, tid, big: score > 60 });
  if (p.tid === lg.user && p.st !== 'P') mail(lg, nameOf(p), 'player', t('Thank you, coach'), t('After a lot of thought I have decided to retire. It was an honour to play for the {t}.', { t: userTeam(lg).name }));
  if (p.tid >= 0) removeFromTeam(lg, p);
  p.tid = -3;
}
/** Up to six inductees a year, at least two seasons after retirement (shortened from five so careers reach it). */
export function hallOfFame(lg: League): Award[] {
  const c = lg.hist.retired.filter((r) => !r.hof && lg.season - r.last >= 2 && r.score >= 52).sort((a, b) => b.score - a.score).slice(0, 6);
  for (const r of c) {
    r.hof = lg.season;
    news(lg, 'hof', '{n} ({p}) is elected to the Hall of Fame', { n: r.name, p: r.pos }, { tid: r.tid, big: true });
    if (r.tid === lg.user) lg.flags.hof = (lg.flags.hof ?? 0) + 1;
  }
  // forget lesser players after a while to keep saves small
  lg.hist.retired = lg.hist.retired.filter((r) => r.hof || lg.teams.some((x) => x.ring.includes(r.id)) || lg.season - r.last < 12 || r.score >= 45);
  return c.map((r) => ({ y: lg.season, a: 'Hall of Fame', name: r.name, tid: r.tid }));
}

export const champName = (lg: League, tid: number): string => teamName(lg.teams[tid]);
