/** Achievements. `ok` is evaluated after every week and at season end. */
import type { League } from '../types';
import { allOf, findP, mail, statsIn, userTeam } from './core';
import { capSheet } from '../contracts/cap';
import { table } from './standings';
import { t } from '../../i18n/en';
import { teamStrength } from './create';

export interface Ach { id: string; name: string; desc: string; tier: 1 | 2 | 3; ok: (lg: League) => boolean }
const me = (lg: League): ReturnType<typeof userTeam> => userTeam(lg);
const lastGame = (lg: League): { us: number; them: number; mode: string; blown: number; snow: boolean } | null => {
  const g = lg.games.find((x) => x.gid === lg.lastGid && x.res && x.wk >= 1 && x.y === lg.season);
  if (!g?.res) return null;
  const s = g.h === lg.user ? 1 : 0;
  return { us: g.res.s[s], them: g.res.s[1 - s], mode: g.res.mode, blown: g.res.blown ?? 0, snow: g.res.wx.cond === 'snow' };
};
const won = (lg: League, f: (g: NonNullable<ReturnType<typeof lastGame>>) => boolean = () => true): boolean => {
  const g = lastGame(lg);
  return !!g && g.us > g.them && f(g);
};
const end = (lg: League): boolean => lg.phase === 'END';
const reached = (lg: League, ...n: string[]): boolean => end(lg) && lg.coach.hist[0]?.y === lg.season && n.includes(lg.coach.hist[0].po);
const champ = (lg: League): boolean => reached(lg, 'Champions');
const PO = ['Wild Card', 'Divisional', 'Conference final', 'Lost Super Bowl', 'Champions'];
const payrollRank = (lg: League): number => lg.teams.map((x) => ({ t: x.tid, u: capSheet(lg, x.tid).players })).sort((a, b) => a.u - b.u).findIndex((x) => x.t === lg.user) + 1;
const anyStat = (lg: League, k: 'py' | 'ry' | 'rcy' | 'sack' | 'ptd' | 'di', v: number): boolean => allOf(lg, lg.user).some((p) => (statsIn(p, lg.season)[k] ?? 0) >= v);

export const ACHIEVEMENTS: Ach[] = [
  { id: 'first', name: 'First of many', desc: 'Win your first game', tier: 1, ok: (lg) => won(lg) },
  { id: 'coach', name: 'Headset on', desc: 'Win a game in Coach Mode', tier: 1, ok: (lg) => won(lg, (g) => g.mode === 'coach') },
  { id: 'key', name: 'Big decisions', desc: 'Win a game in Key Moments mode', tier: 1, ok: (lg) => won(lg, (g) => g.mode === 'key') },
  { id: 'blowout', name: 'No mercy', desc: 'Win by 30 or more', tier: 1, ok: (lg) => won(lg, (g) => g.us - g.them >= 30) },
  { id: 'shutout', name: 'Nothing for them', desc: 'Win without allowing a point', tier: 2, ok: (lg) => won(lg, (g) => g.them === 0) },
  { id: 'fifty', name: 'Half a hundred', desc: 'Score 50 points in a game', tier: 2, ok: (lg) => (lastGame(lg)?.us ?? 0) >= 50 },
  { id: 'comeback', name: 'Never out of it', desc: 'Win after trailing by 14 or more in the fourth quarter', tier: 2, ok: (lg) => won(lg, (g) => g.blown >= 14) },
  { id: 'one', name: 'Nail-biter', desc: 'Win by a single point', tier: 1, ok: (lg) => won(lg, (g) => g.us - g.them === 1) },
  { id: 'snow', name: 'Snow globe', desc: 'Win in the snow', tier: 1, ok: (lg) => won(lg, (g) => g.snow) },
  { id: 'five', name: 'Rolling', desc: 'Win five in a row', tier: 1, ok: (lg) => me(lg).streak >= 5 },
  { id: 'ten', name: 'Unstoppable', desc: 'Win ten in a row', tier: 3, ok: (lg) => me(lg).streak >= 10 },
  { id: 'winning', name: 'Above water', desc: 'Finish a season with a winning record', tier: 1, ok: (lg) => end(lg) && me(lg).w > me(lg).l },
  { id: 'thirteen', name: 'Elite company', desc: 'Win 13 games in a season', tier: 2, ok: (lg) => me(lg).w >= 13 },
  { id: 'perfect', name: 'Perfect regular season', desc: 'Go 17-0', tier: 3, ok: (lg) => me(lg).w === 17 },
  { id: 'playoffs', name: 'January football', desc: 'Reach the playoffs', tier: 1, ok: (lg) => reached(lg, ...PO) },
  { id: 'division', name: 'Kings of the division', desc: 'Win your division', tier: 1, ok: (lg) => end(lg) && table(lg).division(me(lg).conf, me(lg).div)[0] === lg.user },
  { id: 'seed1', name: 'Home cooking', desc: 'Earn the number one seed', tier: 2, ok: (lg) => end(lg) && table(lg).seeds(me(lg).conf)[0] === lg.user },
  { id: 'final', name: 'The big stage', desc: 'Reach the Super Bowl', tier: 2, ok: (lg) => reached(lg, 'Lost Super Bowl', 'Champions') },
  { id: 'title', name: 'World champions', desc: 'Win the Super Bowl', tier: 2, ok: champ },
  { id: 'fast', name: 'Fast track', desc: 'Win a title within your first three seasons', tier: 3, ok: (lg) => champ(lg) && lg.season - lg.start < 3 },
  { id: 'repeat', name: 'Back to back', desc: 'Win two titles in a row', tier: 3, ok: (lg) => champ(lg) && lg.coach.hist[1]?.po === 'Champions' },
  { id: 'dynasty', name: 'Dynasty', desc: 'Win four titles', tier: 3, ok: (lg) => lg.coach.titles >= 4 },
  { id: 'worst', name: 'From worst to first', desc: 'Win the division after finishing last', tier: 2, ok: (lg) => end(lg) && me(lg).lastFinish === 1 && me(lg).hist[1]?.fin === 4 },
  { id: 'turn', name: 'Turnaround artist', desc: 'Reach the playoffs the year after winning four games or fewer', tier: 3, ok: (lg) => reached(lg, ...PO) && (me(lg).hist[1]?.w ?? 17) <= 4 },
  { id: 'cheap', name: 'Moneyball', desc: 'Reach the playoffs with a bottom-five payroll', tier: 3, ok: (lg) => reached(lg, ...PO) && payrollRank(lg) <= 5 },
  { id: 'cheaptitle', name: 'Budget champions', desc: 'Win the title with a bottom-ten payroll', tier: 3, ok: (lg) => champ(lg) && payrollRank(lg) <= 10 },
  { id: 'mvp', name: 'Star maker', desc: 'Coach an MVP', tier: 2, ok: (lg) => (lg.flags.userMvp ?? 0) > 0 },
  { id: 'steal', name: 'Draft steal', desc: 'A player you drafted after round 1 becomes MVP or All-Pro', tier: 3, ok: (lg) => lg.coach.picks.some((k) => k.r > 1 && findP(lg, k.pid)?.aw.some((a) => a.a === 'MVP' || a.a === 'All-Pro')) },
  { id: 'gem', name: 'Late gem', desc: 'A player you drafted in round 5 or later reaches 80 overall', tier: 2, ok: (lg) => lg.coach.picks.some((k) => k.r >= 5 && (findP(lg, k.pid)?.ovr ?? 0) >= 80) },
  { id: 'class', name: 'Grade A class', desc: 'Receive an A for your draft', tier: 1, ok: (lg) => lg.draft?.grades[lg.user] === 'A' },
  { id: 'trader', name: 'Wheeler dealer', desc: 'Complete ten trades', tier: 1, ok: (lg) => (lg.flags.trades ?? 0) >= 10 },
  { id: 'robbery', name: 'Highway robbery', desc: 'Win a trade by a wide margin', tier: 2, ok: (lg) => lg.coach.trades.some((x) => x.net >= 250) },
  { id: 'p5000', name: 'Air show', desc: 'Your quarterback throws for 5,000 yards', tier: 2, ok: (lg) => anyStat(lg, 'py', 5000) },
  { id: 'r1500', name: 'Ground and pound', desc: 'A back rushes for 1,500 yards', tier: 2, ok: (lg) => anyStat(lg, 'ry', 1500) },
  { id: 'c1500', name: 'Go-to guy', desc: 'A receiver gains 1,500 yards', tier: 2, ok: (lg) => anyStat(lg, 'rcy', 1500) },
  { id: 's15', name: 'Sack master', desc: 'A defender records 15 sacks', tier: 2, ok: (lg) => anyStat(lg, 'sack', 15) },
  { id: 'record', name: 'Record breaker', desc: 'One of your players breaks an NFL record', tier: 3, ok: (lg) => (lg.flags.recBroken ?? 0) > 0 },
  { id: 'chem', name: 'Band of brothers', desc: 'Reach 90 team chemistry', tier: 2, ok: (lg) => me(lg).chem >= 90 },
  { id: 'trust', name: 'Job for life', desc: 'Reach 95 owner trust', tier: 2, ok: (lg) => me(lg).owner.trust >= 95 },
  { id: 'hype', name: 'Talk of the town', desc: 'Reach 95 fan hype', tier: 2, ok: (lg) => me(lg).hype >= 95 },
  { id: 'facility', name: 'State of the art', desc: 'Upgrade any facility to level 5', tier: 2, ok: (lg) => Object.values(me(lg).fac).some((x) => x >= 5) },
  { id: 'coy', name: 'Coach of the Year', desc: 'Win the Coach of the Year award', tier: 2, ok: (lg) => lg.coach.coy > 0 },
  { id: 'hundred', name: 'Century club', desc: 'Win 100 regular-season games', tier: 3, ok: (lg) => lg.coach.rec.w >= 100 },
  { id: 'ten_seasons', name: 'Lifer', desc: 'Coach ten seasons', tier: 2, ok: (lg) => lg.coach.hist.length >= 10 },
  { id: 'hof', name: 'Bronze bust', desc: 'One of your former players enters the Hall of Fame', tier: 2, ok: (lg) => (lg.flags.hof ?? 0) > 0 },
  { id: 'second', name: 'Second chance', desc: 'Get fired, then win a playoff game with another team', tier: 3, ok: (lg) => (lg.flags.firedOnce ?? 0) > 0 && reached(lg, 'Divisional', 'Conference final', 'Lost Super Bowl', 'Champions') },
  { id: 'underdog', name: 'Giant killers', desc: 'Win the Super Bowl with a roster outside the top ten', tier: 3, ok: (lg) => champ(lg) && [...lg.teams].sort((a, b) => teamStrength(lg, b) - teamStrength(lg, a)).findIndex((x) => x.tid === lg.user) >= 10 },
  { id: 'drama', name: 'Crisis manager', desc: 'Resolve 25 events', tier: 1, ok: (lg) => (lg.flags.events ?? 0) >= 25 },
];
export function checkAchievements(lg: League): string[] {
  const got: string[] = [];
  for (const a of ACHIEVEMENTS) {
    if (lg.ach[a.id] || !a.ok(lg)) continue;
    lg.ach[a.id] = lg.season;
    got.push(a.id);
    mail(lg, t('Trophy room'), 'media', t('Achievement: {n}', { n: t(a.name) }), t(a.desc), { link: 'achievements' });
  }
  return got;
}
