/** Turns a finished GameState into league history: results, stats, injuries, discipline, morale, explanations. */
import type { Game, GameResult, League, Player, StatLine } from '../types';
import type { GameState } from './state';
import { t } from '../../i18n/en';
import { clamp, round } from '../util';
import { addStats, findP, getP, hype, mail, morale, nameOf, news, note, seasonRow, shortName, teamName, trust, userTeam } from '../league/core';
import { applyInjury, canPlayThrough } from './injuries';
import { gameRecords, milestones } from '../history/records';
import { fansLeft } from './context/context';
import { isRival } from '../league/rivals';
import { rand } from '../rng';
import { simFor } from './game';

/** Fantasy-like score used for player of the game and weekly headlines. */
export function gameScore(l: StatLine): number {
  return (
    (l.py ?? 0) * 0.045 + (l.ptd ?? 0) * 4.5 - (l.int ?? 0) * 3 + (l.ry ?? 0) * 0.1 + (l.rtd ?? 0) * 6 + (l.rcy ?? 0) * 0.1 + (l.rec ?? 0) * 0.4 + (l.rctd ?? 0) * 6 - (l.fl ?? 0) * 3 +
    (l.tk ?? 0) * 0.7 + (l.sack ?? 0) * 5 + (l.tfl ?? 0) * 1.2 + (l.di ?? 0) * 7 + (l.pd ?? 0) * 1.6 + (l.ff ?? 0) * 3 + (l.dtd ?? 0) * 8 + (l.fgm ?? 0) * 2.2 + (l.krtd ?? 0) * 8 + (l.prtd ?? 0) * 8
  );
}

export function finishGame(lg: League, gs: GameState): GameResult {
  const g = lg.games.find((x) => x.gid === gs.gid && x.y === lg.season) as Game;
  const home = lg.teams[g.h];
  const away = lg.teams[g.a];
  const [as, hs] = [gs.side[0].score, gs.side[1].score];
  const mine = g.h === lg.user || g.a === lg.user;
  const sim = simFor(lg, gs);
  const lines: [Record<number, StatLine>, Record<number, StatLine>] = [{}, {}];
  let potg = 0;
  let best = -99;
  for (const s of [0, 1] as const) {
    const tid = gs.side[s].tid;
    const plays = Math.max(40, gs.side[0].box.plays + gs.side[1].box.plays) / 2;
    for (const key in gs.side[s].lines) {
      const id = Number(key);
      const l = gs.side[s].lines[id];
      for (const k in l) if (!l[k as keyof StatLine]) delete l[k as keyof StatLine];
      const p = findP(lg, id);
      if (!p) continue;
      const started = (l.snp ?? 0) > plays * 0.45 || p.pos === 'K' || p.pos === 'P';
      const full: StatLine = { ...l, gp: 1, ...(started ? { gs: 1 } : {}) };
      if (g.wk >= 1) {
        const row = seasonRow(p, lg.season, tid);
        if (g.wk > 18) addStats((row.po ??= {}), full);
        else addStats(row, full);
        p.fat = clamp(p.fat + Math.min(1, (l.snp ?? 0) / 62) * 30 * (1.35 - p.r.sta / 200), 0, 100);
      }
      const keep = Object.keys(l).some((k) => k !== 'snp' && k !== 'pen' && k !== 'peny' && k !== 'ska');
      if (keep || mine) lines[s][id] = l;
      const sc = gameScore(l) + ((s === 1 ? hs - as : as - hs) > 0 ? 4 : 0);
      if (sc > best) {
        best = sc;
        potg = id;
      }
    }
  }
  const win = hs === as ? null : hs > as ? home : away;
  const lose = win ? (win === home ? away : home) : null;

  // biggest blown lead
  let blown = 0;
  if (lose) blown = gs.big4[lose === home ? 1 : 0];

  const res: GameResult = {
    s: [as, hs], ot: gs.ot, att: g.neutral && g.wk === 22 ? gs.cap : gs.att, wx: gs.wx, box: [gs.side[0].box, gs.side[1].box], lines, potg, notes: [], scoring: gs.scoring, mode: gs.mode, mind: [gs.side[0].cockyDrives, gs.side[1].cockyDrives], blown,
    inj: gs.inj.filter((i) => i.inj).map((i) => ({ pid: i.pid, t: i.t, w: i.w })),
    ...(mine && gs.logAll ? { log: gs.log } : {}),
  };
  const late = fansLeft(gs.att, hs - as, 0);
  if (late < gs.att && mine) res.notes.push(t('Fans headed for the exits early: about {n} were left at the end.', { n: late.toLocaleString('en-US') }));
  g.res = res;
  g.wx = gs.wx;

  // ---- injuries, ejections, fouls (preseason injuries count too)
  for (const i of gs.inj) {
    const p = findP(lg, i.pid);
    if (!p || !i.inj) continue;
    applyInjury(lg, p, i.inj);
    if (p.tid === lg.user && p.inj) {
      p.inj.needs = lg.deleg.medical !== 'staff' && (p.inj.surgery === null || canPlayThrough(p.inj) || p.inj.wks >= 4);
      mail(lg, t('Medical staff'), 'medical', t('{n}: {i}', { n: nameOf(p), i: t(p.inj.type) }), t('{n} ({p}) suffered an injury: {i}. Our first estimate is about {w} weeks.', { n: nameOf(p), p: p.pos, i: t(p.inj.type).toLowerCase(), w: p.inj.wks }), { link: 'injuries' });
    }
    if (p.ovr >= 84 && p.inj && p.inj.wks >= 4) news(lg, 'injury', '{n} ({t}) out about {w} weeks: {i}', { n: nameOf(p), t: lg.teams[p.tid]?.abbr ?? '', w: p.inj.wks, i: t(p.inj.type).toLowerCase() }, { pid: p.id, tid: p.tid, big: p.ovr >= 90 });
  }
  if (g.wk >= 1) discipline(lg, gs);

  if (g.wk >= 1) {
    const reg = g.wk <= 18;
    if (reg) {
      for (const [tm, f, a] of [[home, hs, as], [away, as, hs]] as const) {
        tm.pf += f;
        tm.pa += a;
        if (f > a) tm.w++;
        else if (f < a) tm.l++;
        else tm.t++;
        tm.streak = f > a ? Math.max(1, tm.streak + 1) : f < a ? Math.min(-1, tm.streak - 1) : 0;
      }
    }
    // elo
    const exp = 1 / (1 + Math.pow(10, (away.elo - home.elo - (g.neutral ? 0 : 35)) / 400));
    const act = hs > as ? 1 : hs < as ? 0 : 0.5;
    const k = 22 * Math.log(Math.abs(hs - as) + 1.8);
    const upset = win && (win === home ? exp : 1 - exp) < 0.25;
    home.elo += k * (act - exp);
    away.elo -= k * (act - exp);
    const big = g.wk > 18 ? 2 : isRival(home, away) ? 1.4 : 1;
    for (const [tm, f, a] of [[home, hs, as], [away, as, hs]] as const) {
      const d = f > a ? 2.2 : f < a ? -2 : 0;
      hype(tm, d * big * (['snf', 'mnf', 'tnf', 'hol'].includes(g.slot) ? 1.25 : 1));
      tm.rev += tm === home ? Math.round((res.att * tm.ticket) / 1000) : 0;
    }
    moraleAfter(lg, g, res);
    gameRecords(lg, g, res);
    milestones(lg, g);
    if (upset && win && lose && (mine || k > 50)) news(lg, 'upset', 'Upset! {w} stun the {l}, {a}-{b}', { w: teamName(win), l: teamName(lose), a: Math.max(hs, as), b: Math.min(hs, as) }, { gid: g.gid, tid: win.tid, big: true });
    if (blown >= 17 && win && lose) news(lg, 'comeback', '{w} erase a {n}-point deficit to beat the {l}', { w: teamName(win), n: blown, l: teamName(lose) }, { gid: g.gid, tid: win.tid, big: true });
  }
  res.notes.push(...contextNotes(lg, gs, sim.homeWp()));
  if (mine) {
    const us = g.h === lg.user ? 1 : 0;
    res.notes.push(...whyNotes(lg, gs, us));
    const d = us === 1 ? hs - as : as - hs;
    if (g.wk >= 1) {
      const c = lg.coach;
      if (g.wk <= 18) {
        if (d > 0) c.rec.w++;
        else if (d < 0) c.rec.l++;
        else c.rec.t++;
      } else if (d > 0) c.rec.pw++;
      else c.rec.pl++;
      const opp = us === 1 ? away : home;
      const expW = 1 / (1 + Math.pow(10, (opp.elo - userTeam(lg).elo) / 400));
      const prime = ['snf', 'mnf', 'tnf', 'hol'].includes(g.slot) ? 1.3 : 1;
      trust(lg, (d > 0 ? (1 - expW) * 4.2 : d < 0 ? -expW * 4.2 : 0) * prime * ([0.75, 1, 1.15, 1.35][lg.set.diff] > 1 && d < 0 ? [0.75, 1, 1.15, 1.35][lg.set.diff] : 1));
      if (d > 0 && isRival(home, away)) trust(lg, 0.6);
      const { w, l, t: ti } = userTeam(lg);
      news(lg, 'game', d > 0 ? '{u} beat the {o} {a}-{b} ({r})' : d < 0 ? '{u} fall to the {o} {a}-{b} ({r})' : '{u} and {o} play to a {a}-{b} tie ({r})', { u: teamName(userTeam(lg)), o: teamName(opp), a: us ? hs : as, b: us ? as : hs, r: `${w}-${l}${ti ? `-${ti}` : ''}` }, { gid: g.gid, tid: lg.user });
    }
    lg.lastGid = g.gid;
  }
  return res;
}

/** Fines, warnings and suspensions from on-field conduct. */
function discipline(lg: League, gs: GameState): void {
  for (const f of gs.fouls) {
    const p = getP(lg, f.pid);
    note(lg, p, 'foul', '{f} in week {w}', { f: t(f.t), w: gs.wk });
    p.rep = clamp(p.rep - 1.5, 0, 100);
    const season = p.log.filter((e) => e.kind === 'foul' && e.y === lg.season).length;
    if (season >= 3 && rand(lg) < 0.4 + season * 0.08) {
      note(lg, p, 'fine', 'Fined by the league for repeated personal fouls');
      morale(p, -3);
      p.rep = clamp(p.rep - 3, 0, 100);
      if (p.tid === lg.user) mail(lg, t('League office'), 'league', t('Fine: {n}', { n: nameOf(p) }), t('{n} was fined after his personal foul number {k} of the season. The next one could mean a suspension.', { n: nameOf(p), k: season }), { link: `player/${p.id}` });
      if (season >= 5 && p.susp === 0 && rand(lg) < 0.35) suspend(lg, p, 1, t('repeated personal fouls'));
    }
  }
  for (const s of gs.side) for (const id of s.ejected) {
    const p = getP(lg, id);
    note(lg, p, 'ejection', 'Ejected in week {w}', { w: gs.wk });
    p.rep = clamp(p.rep - 6, 0, 100);
    if (p.tid === lg.user) lg.evLog[`eject:${p.id}`] = lg.season * 100 + gs.wk;
  }
  for (const x of gs.susp) suspend(lg, getP(lg, x.pid), x.games, t(x.why).toLowerCase());
}
export function suspend(lg: League, p: Player, games: number, why: string): void {
  p.susp += games;
  note(lg, p, 'suspension', 'Suspended {g} game(s): {w}', { g: games, w: why });
  p.rep = clamp(p.rep - 8, 0, 100);
  news(lg, 'suspension', '{n} ({t}) suspended {g} game(s) for {w}', { n: nameOf(p), t: lg.teams[p.tid]?.abbr ?? '', g: games, w: why }, { pid: p.id, tid: p.tid, big: p.ovr >= 82 });
  if (p.tid === lg.user) mail(lg, t('League office'), 'league', t('Suspension: {n}', { n: nameOf(p) }), t('{n} has been suspended for {g} game(s): {w}. He cannot play during that time.', { n: nameOf(p), g: games, w: why }), { link: `player/${p.id}` });
}

function moraleAfter(lg: League, g: Game, res: GameResult): void {
  for (const [tid, f, a, s] of [[g.h, res.s[1], res.s[0], 1], [g.a, res.s[0], res.s[1], 0]] as const) {
    const d = f > a ? 1.3 : f < a ? -1.2 : 0;
    const lines = res.lines![s as 0 | 1];
    for (const p of lg.players) {
      if (p.tid !== tid || p.st === 'P') continue;
      const played = (lines[p.id]?.snp ?? 0) > 5 || !!lines[p.id];
      let x = d * (0.6 + p.per.comp / 160);
      if (!played && p.st === 'A' && !p.inj && !p.susp && p.ovr >= 74) x -= (p.ovr - 70) * 0.07 * (0.6 + p.per.ego / 100);
      if (lines[p.id] && gameScore(lines[p.id]) > 18) x += 1.2;
      // morale drifts back toward a personal baseline
      x += (66 + (p.per.loy - 50) * 0.08 - p.mor) * 0.035;
      p.mor = clamp(p.mor + x, 1, 99);
    }
  }
}

/** Context highlights that apply to either team (complacency, crowd, comebacks). */
function contextNotes(lg: League, gs: GameState, wp: number): string[] {
  const out: string[] = [];
  void wp;
  for (const s of [0, 1] as const) {
    const x = gs.side[s];
    const tm = lg.teams[x.tid];
    if (x.cockyDrives >= 2 || (x.cockyDrives === 1 && x.sum.fpen + x.sum.fto >= 2)) out.push(t('The {t} got complacent after building a {n}-point lead: {p} penalties, {o} turnovers and {a} points allowed while coasting.', { t: tm.name, n: x.maxLead, p: x.sum.fpen, o: x.sum.fto, a: x.sum.fpts }));
  }
  if (!gs.neutral && gs.side[0].box.fs >= 3) out.push(t('Noise was a factor: the {t} were flagged for {n} false starts in front of {a} fans.', { t: lg.teams[gs.side[0].tid].name, n: gs.side[0].box.fs, a: gs.att.toLocaleString('en-US') }));
  if (gs.wx.cond === 'snow') out.push(t('Snow made footing and ball security a problem all day.'));
  if (gs.wx.wind >= 18) out.push(t('Wind gusting to {w} mph kept the deep game and long kicks in check.', { w: gs.wx.wind }));
  out.push(...gs.notes);
  return out;
}

export interface UnitEdge { label: string; us: number; them: number }
/** "Why did we win / lose?" in plain language, tied to the user's decisions. */
function whyNotes(lg: League, gs: GameState, us: 0 | 1): string[] {
  const them = (1 - us) as 0 | 1;
  const a = gs.side[us];
  const b = gs.side[them];
  const won = a.score > b.score;
  const tm = lg.teams[a.tid];
  const c: [number, string][] = [];
  const add = (w: number, s: string): void => void c.push([w, s]);
  const toA = a.box.int + a.box.fl;
  const toB = b.box.int + b.box.fl;
  if (toA !== toB) add((toB - toA) * 4, toB > toA ? t('We won the turnover battle {a}-{b}.', { a: toB, b: toA }) : t('We lost the turnover battle {a}-{b}.', { a: toB, b: toA }));
  const yp = (x: typeof a.box): number => (x.pa + x.sk ? x.py / (x.pa + x.sk) : 0);
  const d = yp(a.box) - yp(b.box);
  if (Math.abs(d) > 1) add(d * 2.6, d > 0 ? t('Our passing game was more efficient: {a} net yards per dropback against {b}.', { a: round(yp(a.box), 1), b: round(yp(b.box), 1) }) : t('They threw it better: {b} net yards per dropback against our {a}.', { a: round(yp(a.box), 1), b: round(yp(b.box), 1) }));
  const r = (a.box.ry - b.box.ry) / 22;
  if (Math.abs(r) > 2) add(r, r > 0 ? t('We controlled the ground game, {a} rushing yards to {b}.', { a: a.box.ry, b: b.box.ry }) : t('We were outrushed {b} to {a}.', { a: a.box.ry, b: b.box.ry }));
  const sk = b.box.sk - a.box.sk;
  if (Math.abs(sk) >= 2) add(sk * 1.5, sk > 0 ? t('The pass rush won the day: {a} sacks, {b} allowed.', { a: b.box.sk, b: a.box.sk }) : t('Protection broke down: {b} sacks allowed.', { b: a.box.sk }) + (a.plan.protect < 40 ? ` ${t('Your plan kept few extra blockers in.')}` : ''));
  const pen = b.box.peny - a.box.peny;
  if (Math.abs(pen) >= 35) add(pen / 14, pen > 0 ? t('They hurt themselves with {n} penalties for {y} yards.', { n: b.box.pen, y: b.box.peny }) : t('Penalties cost us: {n} for {y} yards.', { n: a.box.pen, y: a.box.peny }));
  const rz = (a.box.rz[1] ? a.box.rz[0] / a.box.rz[1] : 0.55) - (b.box.rz[1] ? b.box.rz[0] / b.box.rz[1] : 0.55);
  if (Math.abs(rz) > 0.35 && a.box.rz[1] + b.box.rz[1] > 3) add(rz * 6, rz > 0 ? t('Red-zone efficiency was the difference: {a}/{b} for touchdowns.', { a: a.box.rz[0], b: a.box.rz[1] }) : t('We settled too often in the red zone: {a}/{b}.', { a: a.box.rz[0], b: a.box.rz[1] }));
  const best = Object.entries(tm.prep).filter(([, v]) => v >= 1.6).sort((x, y) => y[1] - x[1])[0];
  if (best && won) add(2.2, t('This week\'s practice focus paid off ({f}).', { f: t(FOCUS_NAMES[best[0]] ?? best[0]).toLowerCase() }));
  const tired = tm.prac.days.filter((x) => x.int === 2).length;
  if (tired >= 2 && !won) add(-2, t('Two or more hard practices left the team with heavy legs.'));
  if (gs.edge[us] - gs.edge[them] < -0.8) add(-1.2, t('Travel and a short or hostile week worked against us.'));
  if (tm.chem < 45) add(-1.8, t('Poor locker-room chemistry showed on the field.'));
  if (tm.chem > 78 && won) add(1.6, t('A tight locker room gave us an edge.'));
  const hurt = gs.inj.filter((i) => i.side === us && i.inj && (findP(lg, i.pid)?.ovr ?? 0) >= 80);
  if (hurt.length && !won) add(-2.5, t('Losing {p} to injury hurt.', { p: shortName(getP(lg, hurt[0].pid)) }));
  c.sort((x, y) => (won ? y[0] - x[0] : x[0] - y[0]));
  const main = c.slice(0, 3).map((x) => x[1]);
  if (!main.length) main.push(won ? t('A tight game decided by a handful of plays in our favour.') : t('A tight game decided by a handful of plays against us.'));
  return main;
}
export const FOCUS_NAMES: Record<string, string> = {
  runO: 'Run offense', passO: 'Pass offense', runD: 'Run defense', passD: 'Pass defense', rz: 'Red zone', two: 'Two-minute drill', st: 'Special teams', opp: 'Opponent prep', rook: 'Rookie development', cond: 'Conditioning', noise: 'Crowd noise',
};
