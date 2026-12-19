/** User decisions that are not covered by another module: staff market, weekly elevations, honours, position changes. */
import type { League, Player, Pos, StaffRole } from '../types';
import { t } from '../../i18n/en';
import { clamp, clamp99, money } from '../util';
import { activeRoster, findP, inSeason, morale, nameOf, news, staffOf, teamMorale, teamName, tx, userTeam } from './core';
import { RuleError } from './roster';
import { syncDepth } from './depth';
import { applySchemes, refillStaffPool, staffPayroll } from '../staff/staff';
import { ATTRS, MOVES, calcOvr } from '../players/positions';

const COORD: StaffRole[] = ['OC', 'DC', 'ST'];
export function fireStaff(lg: League, id: number): void {
  const s = lg.staff.find((x) => x.id === id);
  if (!s || s.tid !== lg.user) throw new RuleError(t('He does not work for you.'));
  const season = inSeason(lg);
  if (season && !COORD.includes(s.role)) throw new RuleError(t('Position coaches can only be changed in the offseason.'));
  const tm = userTeam(lg);
  const cost = Math.round(s.sal * 0.5);
  tm.cash = Math.max(0, tm.cash - cost);
  s.tid = -1;
  if (season) {
    teamMorale(lg, tm.tid, -3);
    tm.chem = clamp(tm.chem - 4, 1, 99);
  }
  news(lg, 'coach', 'The {t} part ways with {n}', { t: teamName(tm), n: s.name }, { tid: tm.tid });
}
export function hireStaffer(lg: League, id: number): void {
  const s = lg.staff.find((x) => x.id === id);
  const tm = userTeam(lg);
  if (!s || s.tid !== -1) throw new RuleError(t('He is no longer available.'));
  if (staffOf(lg, tm.tid, s.role)) throw new RuleError(t('That job is taken. Let the current coach go first.'));
  const room = tm.owner.staffBudget - staffPayroll(lg, tm.tid);
  if (s.sal > room) throw new RuleError(t('He costs {a} a year, your staff budget has {b} left.', { a: money(s.sal), b: money(Math.max(0, room)) }));
  s.tid = tm.tid;
  s.since = lg.season;
  const changed = applySchemes(lg, tm);
  refillStaffPool(lg);
  syncDepth(lg, tm);
  news(lg, 'coach', changed ? 'The {t} hire {n}, who brings a new scheme' : 'The {t} hire {n}', { t: teamName(tm), n: s.name }, { tid: tm.tid });
}

export const ELEV_WEEK = 2;
export const ELEV_SEASON = 3;
/** Practice-squad player joins the game-day roster for one week and returns automatically. */
export function elevateWeek(lg: League, p: Player): void {
  const tm = userTeam(lg);
  if (p.tid !== tm.tid || p.st !== 'P') throw new RuleError(t('{name} is not on the practice squad.', { name: nameOf(p) }));
  if (!inSeason(lg)) throw new RuleError(t('Weekly call-ups start in week 1.'));
  if (activeRoster(lg, tm.tid).filter((x) => x.elev).length >= ELEV_WEEK) throw new RuleError(t('Only {n} call-ups per week.', { n: ELEV_WEEK }));
  if ((p.elevN ?? 0) >= ELEV_SEASON) throw new RuleError(t('{name} has been called up {n} times already. Sign him to the active roster.', { name: nameOf(p), n: ELEV_SEASON }));
  p.st = 'A';
  p.elev = 1;
  p.elevN = (p.elevN ?? 0) + 1;
  morale(p, 4);
  syncDepth(lg, tm);
  tx(lg, tm.tid, 'ps', '{team} called up {pos} {name} for this week', { team: tm.abbr, pos: p.pos, name: nameOf(p) }, p.id);
}

export function changePos(lg: League, p: Player, pos: Pos): void {
  if (p.tid !== lg.user) throw new RuleError(t('He is not on your team.'));
  if (!MOVES[p.pos]?.includes(pos)) throw new RuleError(t('He cannot play there.'));
  const room = Math.max(0, p.pot - p.ovr);
  p.pos = pos;
  p.ovr = Math.max(40, calcOvr(pos, p.r));
  p.pot = clamp99(Math.max(p.ovr, p.ovr + room * 0.8));
  p.fit = clamp99(p.fit * 0.6);
  morale(p, p.per.ego > 60 ? -6 : -1);
  syncDepth(lg, userTeam(lg));
  tx(lg, p.tid, 'pos', '{n} moves to {p}', { n: nameOf(p), p: pos }, p.id);
}
export function toggleCaptain(lg: League, id: number): void {
  const tm = userTeam(lg);
  const p = findP(lg, id);
  if (!p || p.tid !== tm.tid) return;
  if (tm.captains.includes(id)) {
    tm.captains = tm.captains.filter((x) => x !== id);
    morale(p, -9);
  } else {
    if (tm.captains.length >= 6) throw new RuleError(t('You already have six captains.'));
    tm.captains.push(id);
    morale(p, 7);
  }
}
export function ringOfHonor(lg: League, id: number): void {
  const tm = userTeam(lg);
  const r = lg.hist.retired.find((x) => x.id === id);
  if (!r || tm.ring.includes(id)) throw new RuleError(t('He cannot be added.'));
  if (lg.flags.ringY === lg.season) throw new RuleError(t('One ceremony per season.'));
  lg.flags.ringY = lg.season;
  tm.ring.push(id);
  tm.hype = clamp(tm.hype + 3, 5, 100);
  news(lg, 'hof', '{n} enters the ring of honor of the {t}', { n: r.name, t: teamName(tm) }, { tid: tm.tid, big: true });
}
export function retireNumber(lg: League, id: number): void {
  const tm = userTeam(lg);
  const r = lg.hist.retired.find((x) => x.id === id);
  if (!r || !r.no || tm.retNo.some((x) => x.pid === id || x.no === r.no)) throw new RuleError(t('That number cannot be retired.'));
  if (!tm.ring.includes(id)) throw new RuleError(t('Add him to the ring of honor first.'));
  tm.retNo.push({ no: r.no, pid: id, name: r.name });
  news(lg, 'hof', 'The {t} retire number {n} in honor of {p}', { t: teamName(tm), n: r.no, p: r.name }, { tid: tm.tid });
}
/** Snapshot of the user's ratings at the start of a season, used for the change arrows. */
export function snapRatings(lg: League): void {
  for (const p of lg.players) p.r0 = p.tid === lg.user ? ATTRS.map((a) => p.r[a]) : undefined;
}
