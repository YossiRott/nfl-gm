/** Storylines and weekly power rankings: what people talk about right now. */
import type { League, Storyline, Team } from '../types';
import { clamp, round } from '../util';
import { allOf, careerStats, findP, nameOf, news, staffOf, statsIn, teamName, userTeam } from './core';
import { table } from './standings';
import { teamStrength } from './create';
import { isRival } from './rivals';
import { nextOpponent } from './week';
import { contractEnd } from '../contracts/cap';
import { REC_KEYS, STAT_NAMES, leaders } from '../history/records';
import { t } from '../../i18n/en';

export function powerRankings(lg: League): void {
  const prev = new Map(lg.power.map((p, i) => [p.tid, i + 1]));
  const gp = (x: Team): number => Math.max(1, x.w + x.l + x.t);
  lg.power = lg.teams
    .map((x) => ({ tid: x.tid, prev: prev.get(x.tid) ?? 0, score: round((x.elo - 1500) / 12 + (teamStrength(lg, x) - 76) * 1.4 + ((x.pf - x.pa) / gp(x)) * 0.6 + (x.w / gp(x)) * 6 + 50, 1) }))
    .sort((a, b) => b.score - a.score);
}

/** Rebuilds the list of active storylines. New ones also make the news. */
export function updateStories(lg: League): void {
  const old = new Map(lg.stories.map((s) => [s.id, s]));
  const out: Storyline[] = [];
  const add = (id: string, kind: string, title: string, text: string, heat: number, x: { pid?: number; tid?: number } = {}): void => {
    const o = old.get(id);
    out.push({ id, kind, title, text, heat: Math.round(heat), y: o?.y ?? lg.season, w: o?.w ?? lg.week, ...x });
    if (!o && heat >= 45) news(lg, 'story', title, {}, { ...x });
  };
  const me = userTeam(lg);
  const mine = allOf(lg, me.tid).filter((p) => p.st !== 'P');
  const gp = me.w + me.l + me.t;
  if (lg.phase === 'REG' || lg.phase === 'PO') {
    if (Math.abs(me.streak) >= 3) add(`streak${Math.sign(me.streak)}`, 'streak', me.streak > 0 ? t('{n} wins in a row', { n: me.streak }) : t('{n} straight losses', { n: -me.streak }), me.streak > 0 ? t('Confidence is growing. Keep an eye on complacency.') : t('The mood is tense. Players and fans want answers.'), 40 + Math.abs(me.streak) * 6, { tid: me.tid });
    const qb = me.depth.QB?.map((id) => findP(lg, id)).filter((p) => p && !p.inj) ?? [];
    if (gp >= 4 && me.l > me.w && qb.length > 1 && qb[0]!.ovr - qb[1]!.ovr < 9) add('qb', 'qb', t('Quarterback controversy'), t('Fans want to see {b} instead of {a}.', { a: nameOf(qb[0]!), b: nameOf(qb[1]!) }), 60, { pid: qb[0]!.id });
    if (lg.week >= 5) {
      const r = lg.players.filter((p) => p.exp === 0 && p.tid >= 0 && (statsIn(p, lg.season).gp ?? 0) >= 3).map((p) => {
        const s = statsIn(p, lg.season);
        return { p, v: (s.py ?? 0) * 0.5 + (s.ry ?? 0) + (s.rcy ?? 0) + ((s.rtd ?? 0) + (s.rctd ?? 0)) * 30 + (s.sack ?? 0) * 70 + (s.di ?? 0) * 80 };
      }).sort((a, b) => b.v - a.v).slice(0, 3);
      const m = r.findIndex((x) => x.p.tid === me.tid);
      if (m >= 0) add(`roy${r[m].p.id}`, 'roy', t('{n} chases Rookie of the Year', { n: nameOf(r[m].p) }), m === 0 ? t('He leads the rookie race right now.') : t('He is in the top three of the rookie race.'), 52, { pid: r[m].p.id });
    }
    for (const k of REC_KEYS) {
      const recd = lg.hist.rec.find((x) => x.k === k && x.scope === 'season');
      if (!recd || lg.week < 8 || lg.week > 18) continue;
      const top = leaders(lg, k, 1)[0];
      if (!top) continue;
      const g = statsIn(top.p, lg.season).gp ?? 1;
      const pace = top.v + (top.v / g) * Math.min(19 - lg.week, Math.max(0, 17 - g));
      if (top.v < recd.v && pace >= recd.v * 0.98) add(`rec${k}`, 'record', t('{n} chases a record', { n: nameOf(top.p) }), t('He needs {x} more {k} to break the NFL season record of {v} ({h}).', { x: round(recd.v - top.v + 1), k: t(STAT_NAMES[k]!), v: recd.v, h: recd.name }), 70, { pid: top.p.id, tid: top.p.tid });
    }
    if (lg.week >= 10) for (const r of lg.hist.frec[me.tid] ?? []) if (r.scope === 'season') for (const p of mine) {
      const v = statsIn(p, lg.season)[r.k as 'py'] ?? 0;
      if (v > r.v * 0.86 && v < r.v && r.pid !== p.id) add(`frec${r.k}${p.id}`, 'record', t('{n} nears a franchise record', { n: nameOf(p) }), t('He needs {x} more {k} to pass {h}.', { x: round(r.v - v + 1), k: t(STAT_NAMES[r.k as 'py']!), h: r.name }), 55, { pid: p.id });
    }
    const o = nextOpponent(lg, me.tid);
    if (o && isRival(o, me)) add(`rival${o.tid}`, 'rivalry', t('Rivalry week: {t}', { t: teamName(o) }), t('More noise, more emotion, more personal fouls. The fans remember these games.'), 48, { tid: o.tid });
    for (const p of mine) if (!p.inj && p.ovr >= 78 && lg.week <= 10 && p.injHist.some((i) => i.w >= 20 && i.y >= lg.season - 1) && (statsIn(p, lg.season).gp ?? 0) >= 1) add(`back${p.id}`, 'comeback', t('{n} is back', { n: nameOf(p) }), t('After {w} weeks out he is playing again. Teammates look up to him.', { w: p.injHist.find((i) => i.w >= 20)!.w }), 46, { pid: p.id });
    if (lg.phase === 'REG' && lg.week >= 12) {
      const s = table(lg).seeds(me.conf).indexOf(me.tid) + 1;
      if (s >= 5 && s <= 10) add('race', 'race', t('Playoff race'), s <= 7 ? t('You hold the number {s} seed. Every game counts.', { s }) : t('You are {n} place(s) out of the playoffs.', { n: s - 7 }), 62, { tid: me.tid });
      else if (s === 1) add('top', 'race', t('Top seed in sight'), t('Win out and the road to the Super Bowl goes through your stadium.'), 58, { tid: me.tid });
    }
    const seat = lg.teams.filter((x) => x.tid !== me.tid && gp >= 6 && x.l - x.w >= 4).sort((a, b) => b.l - b.w - (a.l - a.w) || a.elo - b.elo)[0];
    const hc = seat && staffOf(lg, seat.tid, 'HC');
    if (seat && hc) add(`seat${seat.tid}`, 'hotseat', t('{n} on the hot seat', { n: hc.name }), t('The {t} are {r}. Patience is running out.', { t: teamName(seat), r: `${seat.w}-${seat.l}` }), 35, { tid: seat.tid });
  }
  const cy = mine.filter((p) => contractEnd(p.ct) === lg.season && p.ovr >= 82 && lg.phase !== 'RESIGN').sort((a, b) => b.ovr - a.ovr)[0];
  if (cy) add(`cy${cy.id}`, 'contract', t('Contract year: {n}', { n: nameOf(cy) }), cy.per.ego > 68 && cy.mor < 55 ? t('He is unhappy and it shows. Decide soon.') : t('He plays for his next deal, and he knows it.'), 44, { pid: cy.id });
  if (me.owner.trust < 32) add('myseat', 'hotseat', t('Your job is in danger'), t('{o} is losing faith. Results have to come soon.', { o: me.owner.name }), 80, { tid: me.tid });
  const tr = mine.find((p) => p.tradeReq);
  if (tr) add(`tr${tr.id}`, 'trade', t('{n} wants a trade', { n: nameOf(tr) }), t('Every week it stays open costs chemistry.'), 57, { pid: tr.id });
  const ol = mine.find((p) => lg.season - p.born >= 36 && p.ovr >= 78);
  if (ol) add(`last${ol.id}`, 'farewell', t('Last dance for {n}?', { n: nameOf(ol) }), t('{a} years old with {g} career games. How long can he go?', { a: lg.season - ol.born, g: careerStats(ol).gp ?? 0 }), 36, { pid: ol.id });
  lg.stories = out.sort((a, b) => b.heat - a.heat).slice(0, 8);
  if (lg.stories.some((s) => s.kind === 'qb')) me.chem = clamp(me.chem - 0.6, 1, 99);
}
