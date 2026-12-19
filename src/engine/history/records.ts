/** Records book, milestones and statistical leaders. */
import type { Game, GameResult, League, Player, RecordEntry, StatKey, StatLine } from '../types';
import { careerStats, findP, getP, mail, morale, nameOf, news, note, statsIn } from '../league/core';
import { t } from '../../i18n/en';

export const REC_KEYS: StatKey[] = ['py', 'ptd', 'ry', 'rtd', 'rcy', 'rec', 'rctd', 'sack', 'di', 'fgm'];
export const STAT_NAMES: Partial<Record<StatKey, string>> = {
  py: 'passing yards', ptd: 'passing touchdowns', ry: 'rushing yards', rtd: 'rushing touchdowns', rcy: 'receiving yards', rec: 'receptions', rctd: 'receiving touchdowns', sack: 'sacks', di: 'interceptions', fgm: 'field goals made', fglg: 'longest field goal', tk: 'tackles',
};
/** The league book keeps the top entry; a franchise book keeps the best values set since the save began. */
function beat(list: RecordEntry[], e: RecordEntry, max = 1): boolean {
  const same = list.filter((r) => r.k === e.k && r.scope === e.scope).sort((a, b) => b.v - a.v);
  const mine = same.find((r) => r.pid === e.pid && e.pid !== undefined && (e.scope === 'career' || r.y === e.y));
  if (mine) {
    if (e.v <= mine.v) return false;
    const wasTop = same[0] === mine;
    const top = same[0].v;
    Object.assign(mine, e);
    return !wasTop && e.v > top;
  }
  if (same.length < max) {
    list.push(e);
    return false;
  }
  if (e.v <= same[same.length - 1].v) return false;
  const isTop = e.v > same[0].v;
  list.splice(list.indexOf(same[same.length - 1]), 1);
  list.push(e);
  return isTop;
}
function announce(lg: League, p: Player, e: RecordEntry, franchise: boolean): void {
  const what = t(STAT_NAMES[e.k as StatKey] ?? e.k);
  news(lg, 'record', franchise ? '{n} sets a new {tm} {s} record: {v} {k}' : '{n} breaks the NFL {s} record: {v} {k}', { n: nameOf(p), tm: lg.teams[e.tid!]?.name ?? '', s: t({ game: 'single-game', season: 'single-season', career: 'career' }[e.scope]), v: e.v, k: what }, { pid: p.id, tid: p.tid, big: !franchise });
  if (!franchise) {
    note(lg, p, 'milestone', 'Broke the NFL {s} record: {v} {k}', { s: e.scope, v: e.v, k: what });
    if (p.tid === lg.user) lg.flags.recBroken = (lg.flags.recBroken ?? 0) + 1;
  }
}
export function gameRecords(lg: League, g: Game, res: GameResult): void {
  if (!res.lines) return;
  for (const s of [0, 1] as const) {
    const tid = s ? g.h : g.a;
    for (const id in res.lines[s]) {
      const l = res.lines[s][id];
      for (const k of [...REC_KEYS, 'fglg'] as StatKey[]) {
        const v = l[k];
        if (!v || v < MIN_GAME[k]!) continue;
        const p = getP(lg, Number(id));
        const e: RecordEntry = { k, scope: 'game', v, name: nameOf(p), pid: p.id, tid, y: lg.season };
        if (beat(lg.hist.rec, { ...e })) announce(lg, p, e, false);
        beat((lg.hist.frec[tid] ??= []), { ...e });
      }
    }
  }
}
const MIN_GAME: Partial<Record<StatKey, number>> = { py: 250, ptd: 3, ry: 90, rtd: 2, rcy: 100, rec: 8, rctd: 2, sack: 2, di: 2, fgm: 4, fglg: 48 };

/** Called once a season is complete (season and career books). */
export function seasonRecords(lg: League): void {
  for (const p of lg.players) {
    const st = statsIn(p, lg.season);
    if (!st.gp) continue;
    const car = careerStats(p);
    const tid = p.tid >= 0 ? p.tid : (p.prevTid ?? 0);
    for (const k of REC_KEYS) {
      if (st[k]) {
        const e: RecordEntry = { k, scope: 'season', v: round1(st[k]!), name: nameOf(p), pid: p.id, tid, y: lg.season };
        if (beat(lg.hist.rec, { ...e })) announce(lg, p, e, false);
        const own = p.stats.filter((r) => r.tid === tid && r.y === lg.season).reduce((a, r) => a + (r[k] ?? 0), 0);
        if (own && beat((lg.hist.frec[tid] ??= []), { ...e, v: round1(own) }) && tid === lg.user) announce(lg, p, { ...e, v: round1(own) }, true);
      }
      if (car[k]) {
        const e: RecordEntry = { k, scope: 'career', v: round1(car[k]!), name: nameOf(p), pid: p.id, tid, y: lg.season };
        if (beat(lg.hist.rec, { ...e })) announce(lg, p, e, false);
        const own = p.stats.filter((r) => r.tid === tid).reduce((a, r) => a + (r[k] ?? 0), 0);
        if (own) beat((lg.hist.frec[tid] ??= []), { ...e, v: round1(own) });
      }
    }
  }
}
const round1 = (x: number): number => Math.round(x * 10) / 10;

const STEPS: [StatKey, 'season' | 'career', number[]][] = [
  ['py', 'season', [4000, 5000]], ['ry', 'season', [1000, 1500, 2000]], ['rcy', 'season', [1000, 1500]], ['sack', 'season', [10, 15, 20]], ['ptd', 'season', [30, 40, 50]], ['di', 'season', [8]],
  ['py', 'career', [10000, 20000, 30000, 40000, 50000, 60000]], ['ptd', 'career', [100, 200, 300, 400, 500]], ['ry', 'career', [5000, 8000, 10000, 12000]], ['rcy', 'career', [5000, 8000, 10000, 12000, 15000]], ['rec', 'career', [500, 800, 1000]],
  ['sack', 'career', [50, 100, 150]], ['di', 'career', [25, 50]], ['tk', 'career', [500, 1000]],
];
/** News and a small morale boost when a player crosses a round number. */
export function milestones(lg: League, g: Game): void {
  if (!g.res?.lines || g.wk > 18) return;
  for (const s of [0, 1] as const)
    for (const id in g.res.lines[s]) {
      const l: StatLine = g.res.lines[s][id];
      if (!l.py && !l.ry && !l.rcy && !l.sack && !l.di && !l.tk) continue;
      const p = findP(lg, Number(id));
      if (!p) continue;
      let se: StatLine | null = null;
      let ca: StatLine | null = null;
      for (const [k, scope, steps] of STEPS) {
        const d = l[k];
        if (!d) continue;
        const now = (scope === 'season' ? (se ??= statsIn(p, lg.season)) : (ca ??= careerStats(p)))[k] ?? 0;
        for (const x of steps) {
          if (now >= x && now - d < x) {
            const v = { n: nameOf(p), x: x.toLocaleString('en-US'), k: t(STAT_NAMES[k]!), s: t(scope) };
            morale(p, 3);
            note(lg, p, 'milestone', 'Reached {x} {k} ({s})', v);
            if (scope === 'career' || p.tid === lg.user || x >= 1500) news(lg, 'milestone', scope === 'career' ? '{n} reaches {x} career {k}' : '{n} passes {x} {k} this season', v, { pid: p.id, tid: p.tid });
            if (p.tid === lg.user) mail(lg, t('Media relations'), 'media', t('Milestone: {n}', { n: nameOf(p) }), t('{n} has reached {x} {k} ({s}). The locker room celebrated him today.', v), { link: `player/${p.id}` });
          }
        }
      }
    }
}

export interface LeaderRow { p: Player; v: number }
export function leaders(lg: League, k: StatKey, n = 10, y = lg.season): LeaderRow[] {
  return lg.players.map((p) => ({ p, v: statsIn(p, y)[k] ?? 0 })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, n);
}
