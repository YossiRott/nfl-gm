import type { Team } from '../types';

/** Classic non-division rivalries on top of division games. */
const EXTRA: [string, string][] = [['DAL', 'SF'], ['PIT', 'LV'], ['NE', 'IND'], ['KC', 'BUF'], ['GB', 'SF'], ['NE', 'NYG'], ['PHI', 'KC'], ['LA', 'LAC'], ['NYG', 'NYJ'], ['BAL', 'TEN']];
export const isRival = (a: Team, b: Team): boolean => (a.conf === b.conf && a.div === b.div) || EXTRA.some(([x, y]) => (x === a.abbr && y === b.abbr) || (x === b.abbr && y === a.abbr));
