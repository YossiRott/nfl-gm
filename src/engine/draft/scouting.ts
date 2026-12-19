/** User scouting actions: reports on single prospects, regions, interviews and pro days. */
import type { League, Player } from '../types';
import { getP } from '../league/core';
import { RuleError } from '../league/roster';
import { t } from '../../i18n/en';
import { consensus, runCombine, scoutView } from './prospects';
import { draftPool } from './draft';
import { needs } from '../ai/roster';
import { POS } from '../players/positions';

export const COST = { report: [4, 6, 9], region: 18, proDay: 3 };
const pay = (lg: League, n: number): void => {
  const d = lg.draft!;
  if (d.pts < n) throw new RuleError(t('Not enough scouting points: this costs {n}, you have {h}.', { n, h: d.pts }));
  d.pts -= n;
};
export function scoutPlayer(lg: League, pid: number): void {
  const p = getP(lg, pid);
  if (!p.sc || p.sc.lvl >= 3) throw new RuleError(t('He is already fully scouted.'));
  pay(lg, COST.report[p.sc.lvl]);
  p.sc.lvl++;
}
export function scoutRegion(lg: League, region: string): number {
  pay(lg, COST.region);
  const l = draftPool(lg).filter((p) => p.sc!.region === region && p.sc!.lvl < 1);
  for (const p of l) p.sc!.lvl = 1;
  return l.length;
}
export function proDay(lg: League, pid: number): void {
  const p = getP(lg, pid);
  if (!p.sc || p.sc.proDay) throw new RuleError(t('You already attended his pro day.'));
  pay(lg, COST.proDay);
  p.sc.proDay = true;
  runCombine(lg, p);
}
export function interview(lg: League, pid: number): void {
  const p = getP(lg, pid);
  const d = lg.draft!;
  if (!p.sc || p.sc.interviewed) throw new RuleError(t('You already interviewed him.'));
  if (!['COMBINE', 'FA', 'DRAFT'].includes(lg.phase)) throw new RuleError(t('Interviews start at the scouting combine.'));
  if (d.interviews <= 0) throw new RuleError(t('No interviews left.'));
  d.interviews--;
  p.sc.interviewed = true;
}
/** Head scout spends the remaining budget on players who fit needs and draft position. */
export function autoScout(lg: League, share = 1): void {
  const d = lg.draft!;
  const keep = Math.round(d.pts * (1 - share));
  const need = needs(lg, lg.user);
  const l = draftPool(lg).slice(0, 130).map((p) => ({ p, s: consensus(p) + need[p.pos] * 3 })).sort((a, b) => b.s - a.s).map((x) => x.p);
  for (let lvl = 0; lvl < 3; lvl++) for (const p of l.slice(0, lvl ? 14 : 40)) if (p.sc!.lvl === lvl && d.pts - COST.report[lvl] >= keep) {
    d.pts -= COST.report[lvl];
    p.sc!.lvl++;
  }
  if (['COMBINE', 'FA', 'DRAFT'].includes(lg.phase)) for (const p of l) if (d.interviews > 0 && !p.sc!.interviewed) {
    d.interviews--;
    p.sc!.interviewed = true;
  }
}
/** Personality is visible after an interview or a level-2 report, medical flags after level 2. */
export const knowsPer = (p: Player): boolean => !p.sc || p.tid !== -2 || p.sc.interviewed || p.sc.lvl >= 2;
export const knowsMed = (p: Player): boolean => !p.sc || p.tid !== -2 || p.sc.lvl >= 2;
/** Suggested board order from the reports the user has. */
export function boardOrder(lg: League): number[] {
  return draftPool(lg)
    .map((p) => {
      const v = scoutView(lg, p);
      return { id: p.id, s: (v.mid * 0.42 + ((v.potLo + v.potHi) / 2) * 0.58 - 50) * Math.pow(POS[p.pos].value, 0.42) + consensus(p) * 0.35 };
    })
    .sort((a, b) => b.s - a.s)
    .map((x) => x.id);
}
