/** Which stat columns to show for a position. */
import type { Pos, StatKey, StatLine } from '@/worker/types';

export type SC = { k: string; label: string; title: string; f: (s: StatLine) => number; d?: number };
const c = (k: StatKey, label: string, title: string): SC => ({ k, label, title, f: (s) => s[k] ?? 0 });
const r = (k: string, label: string, title: string, f: (s: StatLine) => number): SC => ({ k, label, title, f: (s) => (Number.isFinite(f(s)) ? f(s) : 0), d: 1 });
/** Official passer rating. */
export const passer = (s: StatLine): number => {
  const a = s.pa ?? 0;
  if (!a) return 0;
  const cl = (x: number): number => Math.max(0, Math.min(2.375, x));
  return ((cl(((s.pc ?? 0) / a - 0.3) * 5) + cl(((s.py ?? 0) / a - 3) * 0.25) + cl(((s.ptd ?? 0) / a) * 20) + cl(2.375 - ((s.int ?? 0) / a) * 25)) / 6) * 100;
};
const GP = c('gp', 'G', 'Games');
const PASS = [c('pc', 'Cmp', 'Completions'), c('pa', 'Att', 'Attempts'), c('py', 'Yds', 'Passing yards'), c('ptd', 'TD', 'Touchdown passes'), c('int', 'Int', 'Interceptions'), r('rt', 'Rate', 'Passer rating', passer), c('sk', 'Sck', 'Sacks taken')];
const RUSH = [c('ra', 'Car', 'Carries'), c('ry', 'RuYd', 'Rushing yards'), r('ypc', 'Avg', 'Yards per carry', (s) => (s.ry ?? 0) / (s.ra || 1)), c('rtd', 'RuTD', 'Rushing touchdowns')];
const REC = [c('tg', 'Tgt', 'Targets'), c('rec', 'Rec', 'Receptions'), c('rcy', 'ReYd', 'Receiving yards'), r('ypr', 'Avg', 'Yards per catch', (s) => (s.rcy ?? 0) / (s.rec || 1)), c('rctd', 'ReTD', 'Receiving touchdowns'), c('drp', 'Drp', 'Drops')];
const DEF = [c('tk', 'Tkl', 'Tackles'), c('tfl', 'TFL', 'Tackles for loss'), c('sack', 'Sck', 'Sacks'), c('qbh', 'Hit', 'Quarterback hits'), c('di', 'Int', 'Interceptions'), c('pd', 'PD', 'Passes defended'), c('ff', 'FF', 'Forced fumbles')];
const KICK = [c('fgm', 'FGM', 'Field goals made'), c('fga', 'FGA', 'Field goals tried'), c('fglg', 'Lng', 'Longest field goal'), c('xpm', 'XPM', 'Extra points'), c('xpa', 'XPA', 'Extra points tried')];
const PUNT = [c('pn', 'Pnt', 'Punts'), r('pav', 'Avg', 'Yards per punt', (s) => (s.pny ?? 0) / (s.pn || 1)), c('pin', 'In20', 'Inside the 20')];
const OL = [c('gs', 'GS', 'Starts'), c('snp', 'Snaps', 'Snaps'), c('ska', 'SkA', 'Sacks allowed'), c('pen', 'Pen', 'Penalties')];
export const colsFor = (p: Pos): SC[] => [GP, ...(p === 'QB' ? [...PASS, c('ry', 'RuYd', 'Rushing yards'), c('rtd', 'RuTD', 'Rushing touchdowns')] : p === 'RB' || p === 'FB' ? [...RUSH, ...REC.slice(1, 3), REC[4]] : p === 'WR' || p === 'TE' ? REC : ['LT', 'LG', 'C', 'RG', 'RT', 'LS'].includes(p) ? OL : p === 'K' ? KICK : p === 'P' ? PUNT : DEF)];
export const BOX: { name: string; on: (s: StatLine) => boolean; by: StatKey; cols: SC[] }[] = [
  { name: 'Passing', on: (s) => !!s.pa, by: 'py', cols: PASS }, { name: 'Rushing', on: (s) => !!s.ra, by: 'ry', cols: RUSH }, { name: 'Receiving', on: (s) => !!s.tg, by: 'rcy', cols: REC },
  { name: 'Defense', on: (s) => !!(s.tk || s.sack || s.di || s.pd), by: 'tk', cols: DEF }, { name: 'Kicking', on: (s) => !!(s.fga || s.xpa), by: 'fgm', cols: KICK }, { name: 'Punting', on: (s) => !!s.pn, by: 'pn', cols: PUNT },
];
export const fmt = (x: SC, s: StatLine): string => (x.d ? x.f(s).toFixed(1) : String(Math.round(x.f(s) * 10) / 10));
