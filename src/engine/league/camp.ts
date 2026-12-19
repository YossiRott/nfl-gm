/** Spring and summer: OTA focus, training camp battles, PUP / NFI lists. */
import type { Battle, DepthSlot, League, Player, Team } from '../types';
import { chance, gauss, pick } from '../rng';
import { clamp } from '../util';
import { activeRoster, allOf, findP, getP, inSeason, mail, morale, nameOf, shortName, tx, userTeam } from './core';
import { SLOT_NAMES, slotRating, startersAt, syncDepth } from './depth';
import { RuleError } from './roster';
import { grow, refreshOvr } from '../players/progress';
import { applyInjury, rollInjury } from '../sim/injuries';
import { devFactor, injuryFactor, staffVal } from '../staff/staff';
import { t } from '../../i18n/en';

export const OTA_FOCUS: { key: string; name: string; desc: string }[] = [
  { key: 'balanced', name: 'Balanced program', desc: 'A little of everything' },
  { key: 'scheme', name: 'Scheme installation', desc: 'Scheme familiarity up for everyone' },
  { key: 'youth', name: 'Young player development', desc: 'Players with up to two years of experience improve faster' },
  { key: 'strength', name: 'Strength & conditioning', desc: 'Better strength and stamina, lower injury risk' },
  { key: 'mental', name: 'Discipline & composure', desc: 'Fewer penalties, calmer in the clutch' },
  { key: 'bond', name: 'Team building', desc: 'Chemistry and morale up' },
];
export function runOta(lg: League, tm: Team, focus: string): void {
  for (const p of activeRoster(lg, tm.tid)) {
    const dev = devFactor(lg, tm, p.pos);
    p.fit = clamp(p.fit + (focus === 'scheme' ? 14 : 6) + p.r.iq / 25, 0, 100);
    if (p.exp <= 2 && p.pot > p.ovr) grow(lg, p, Math.min(p.pot - p.ovr, focus === 'youth' ? 0.5 + dev * 0.7 : 0.3));
    if (focus === 'strength') {
      p.r.str = clamp(p.r.str + (chance(lg, 0.6) ? 1 : 0), 1, 99);
      p.r.sta = clamp(p.r.sta + 2, 1, 99);
      p.r.inj = clamp(p.r.inj - 2, 1, 99);
    }
    if (focus === 'mental') {
      p.r.dis = clamp(p.r.dis + (chance(lg, 0.7) ? 2 : 1), 1, 99);
      p.r.cmp = clamp(p.r.cmp + (chance(lg, 0.5) ? 1 : 0), 1, 99);
    }
    if (focus === 'bond') morale(p, 4);
    for (const k in p.r) p.r[k as 'spd'] = Math.round(p.r[k as 'spd']);
    refreshOvr(p);
  }
  if (focus === 'bond') tm.chem = clamp(tm.chem + 8, 1, 99);
}

/** Finds the closest competitions for a starting job. */
export function openBattles(lg: League): void {
  const tm = userTeam(lg);
  syncDepth(lg, tm);
  const c: { pos: DepthSlot; a: Player; b: Player; gap: number }[] = [];
  for (const s of ['QB', 'RB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT', 'DE', 'DT', 'LB', 'CB', 'NB', 'FS', 'SS', 'K'] as DepthSlot[]) {
    const n = startersAt(s);
    const a = findP(lg, tm.depth[s]?.[n - 1]);
    const b = findP(lg, tm.depth[s]?.[n]);
    if (!a || !b || a.inj || b.inj) continue;
    const gap = slotRating(a, s) - slotRating(b, s);
    if (gap <= 6) c.push({ pos: s, a, b, gap: Math.abs(gap) - (s === 'QB' ? 3 : 0) - (b.pot - b.ovr) * 0.1 });
  }
  c.sort((x, y) => x.gap - y.gap);
  const used = new Set<number>();
  lg.battles = [];
  for (const x of c) {
    if (lg.battles.length >= 4) break;
    if (used.has(x.a.id) || used.has(x.b.id)) continue;
    used.add(x.a.id).add(x.b.id);
    lg.battles.push({ pos: x.pos, a: x.a.id, b: x.b.id, sa: 50, sb: 50, log: [] });
  }
}
const GOOD = ['{n} was the best player on the field.', '{n} won almost every one-on-one.', '{n} made three big plays in team drills.', '{n} looked sharp and confident.'];
const BAD = ['{n} struggled with the tempo.', '{n} had a day to forget.', '{n} made two costly mistakes.'];
export function campDay(lg: League): void {
  for (const b of lg.battles) {
    if (b.winner) continue;
    const a = findP(lg, b.a);
    const c = findP(lg, b.b);
    if (!a || !c || a.tid !== lg.user || c.tid !== lg.user) {
      b.winner = a && a.tid === lg.user ? a.id : c && c.tid === lg.user ? c.id : b.a;
      continue;
    }
    const f = (p: Player): number => slotRating(p, b.pos) + (p.per.work - 60) * 0.05 + (p.mor - 60) * 0.03 + gauss(lg, 0, 5);
    const d = clamp((f(a) - f(c)) * 1.5, -14, 14);
    b.sa = Math.round(clamp(b.sa + d, 2, 98));
    b.sb = 100 - b.sa;
    const [win, lose] = d >= 0 ? [a, c] : [c, a];
    const day = b.log.length + 1;
    b.log.unshift(Math.abs(d) < 3 ? t('Day {d}: too close to call.', { d: day }) : t('Day {d}: {r}', { d: day, r: chance(lg, 0.65) ? t(pick(lg, GOOD), { n: shortName(win) }) : t(pick(lg, BAD), { n: shortName(lose) }) }));
    for (const p of [a, c]) if (p.pot > p.ovr && chance(lg, 0.3)) {
      grow(lg, p, 0.4);
      refreshOvr(p);
    }
  }
}
/** Names the starter. Choosing against the camp results costs trust in the room. */
export function decideBattle(lg: League, i: number, pid: number): void {
  const b: Battle | undefined = lg.battles[i];
  if (!b || b.winner) throw new RuleError(t('This competition is already decided.'));
  const tm = userTeam(lg);
  b.winner = pid;
  const win = getP(lg, pid);
  const lose = getP(lg, pid === b.a ? b.b : b.a);
  const score = pid === b.a ? b.sa : b.sb;
  morale(win, 8);
  morale(lose, -5 - lose.per.ego * 0.06 - (score < 42 ? 6 : 0));
  if (score < 42) tm.chem = clamp(tm.chem - 2, 1, 99);
  const n = startersAt(b.pos);
  const rest = tm.depth[b.pos].filter((x) => x !== win.id && x !== lose.id);
  rest.splice(Math.min(rest.length, n - 1), 0, win.id, lose.id);
  tm.depth[b.pos] = rest;
  mail(lg, t('Assistant coach'), 'staff', t('{s}: {n} wins the job', { s: t(SLOT_NAMES[b.pos]), n: nameOf(win) }), t('{n} took the news well. {m} will need a few days.', { n: nameOf(win), m: nameOf(lose) }), { link: 'depth' });
}
/** Coordinators decide open battles by camp results; weak evaluators sometimes get it wrong. */
export function staffBattles(lg: League): void {
  const q = staffVal(lg, lg.user, 'OC', 'evl');
  lg.battles.forEach((b, i) => {
    if (!b.winner && findP(lg, b.a)?.tid === lg.user && findP(lg, b.b)?.tid === lg.user) decideBattle(lg, i, b.sa + gauss(lg, 0, (95 - q) / 5) >= 50 ? b.a : b.b);
  });
}
/** Camp injuries for everyone. */
export function campInjuries(lg: League): void {
  for (const tm of lg.teams) {
    const f = injuryFactor(lg, tm) * lg.set.injFreq;
    for (const p of activeRoster(lg, tm.tid)) if (!p.inj && chance(lg, 0.006 * f * (0.5 + p.r.inj / 80))) {
      const i = rollInjury(lg, lg.season, lg.week, 1.1);
      if (i.tier < 2) continue;
      applyInjury(lg, p, i);
      if (tm.tid === lg.user) {
        p.inj!.needs = lg.deleg.medical !== 'staff' && i.wks >= 4;
        mail(lg, t('Medical staff'), 'medical', t('Camp injury: {n}', { n: nameOf(p) }), t('{n} ({p}): {i}, about {w} weeks.', { n: nameOf(p), p: p.pos, i: t(i.type), w: i.wks }), { link: 'injuries' });
      }
    }
  }
}
/** Physically-unable-to-perform and non-football-injury lists free a roster spot during camp. */
export function placePup(lg: League, p: Player): void {
  if (!p.inj) throw new RuleError(t('{name} is not injured.', { name: nameOf(p) }));
  if (inSeason(lg)) throw new RuleError(t('These lists are only open before the season. Use injured reserve.'));
  p.st = ['Personal leave', 'Broken hand', 'Bruised ribs'].includes(p.inj.type) ? 'N' : 'U';
  p.inj.needs = false;
  syncDepth(lg, lg.teams[p.tid]);
  tx(lg, p.tid, 'ir', '{n} placed on the {l} list', { n: nameOf(p), l: p.st === 'U' ? 'PUP' : 'NFI' }, p.id);
}
export function leavePup(lg: League, p: Player): void {
  if (p.st !== 'U' && p.st !== 'N') throw new RuleError(t('He is not on a camp list.'));
  p.st = 'A';
  syncDepth(lg, lg.teams[p.tid]);
}
/** Week 1: long-term cases move to injured reserve, the others return. */
export function closePup(lg: League): void {
  for (const tm of lg.teams) for (const p of allOf(lg, tm.tid)) if (p.st === 'U' || p.st === 'N') {
    if (p.inj && p.inj.wks > 2) {
      p.st = 'I';
      p.irWk = 1;
    } else p.st = 'A';
  }
}
