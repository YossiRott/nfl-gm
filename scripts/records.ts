/** Real NFL records used as the initial records book (regular season), as publicly known when the project was built. */
import type { RecordEntry } from '../src/engine/types';

type R = [k: string, scope: RecordEntry['scope'], v: number, name: string, y: number];
const rows: R[] = [
  ['py', 'game', 554, 'Norm Van Brocklin', 1951], ['ptd', 'game', 7, 'Nick Foles', 2013], ['ry', 'game', 296, 'Adrian Peterson', 2007], ['rtd', 'game', 6, 'Alvin Kamara', 2020],
  ['rcy', 'game', 336, 'Flipper Anderson', 1989], ['rec', 'game', 21, 'Brandon Marshall', 2009], ['rctd', 'game', 5, 'Jerry Rice', 1990], ['sack', 'game', 7, 'Derrick Thomas', 1990], ['di', 'game', 4, 'DeAngelo Hall', 2010], ['fglg', 'game', 68, 'Cam Little', 2025],
  ['py', 'season', 5477, 'Peyton Manning', 2013], ['ptd', 'season', 55, 'Peyton Manning', 2013], ['ry', 'season', 2105, 'Eric Dickerson', 1984], ['rtd', 'season', 28, 'LaDainian Tomlinson', 2006],
  ['rcy', 'season', 1964, 'Calvin Johnson', 2012], ['rec', 'season', 149, 'Michael Thomas', 2019], ['rctd', 'season', 23, 'Randy Moss', 2007], ['sack', 'season', 23, 'Myles Garrett', 2025], ['di', 'season', 14, 'Night Train Lane', 1952], ['fgm', 'season', 44, 'David Akers', 2011],
  ['py', 'career', 89214, 'Tom Brady', 2022], ['ptd', 'career', 649, 'Tom Brady', 2022], ['ry', 'career', 18355, 'Emmitt Smith', 2004], ['rtd', 'career', 164, 'Emmitt Smith', 2004],
  ['rcy', 'career', 22895, 'Jerry Rice', 2004], ['rec', 'career', 1549, 'Jerry Rice', 2004], ['rctd', 'career', 197, 'Jerry Rice', 2004], ['sack', 'career', 200, 'Bruce Smith', 2003], ['di', 'career', 81, 'Paul Krause', 1979], ['fgm', 'career', 599, 'Adam Vinatieri', 2019],
];
export const REAL_RECORDS: RecordEntry[] = rows.map(([k, scope, v, name, y]) => ({ k, scope, v, name, y }));
