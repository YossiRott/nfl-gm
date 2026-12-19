/** Facts nflverse does not carry: capacity, coordinates, climate, market size, fan passion, owner style, schemes, badge colours. */
import type { DefScheme, OffScheme, OwnerType } from '../src/engine/types';

interface S {
  cap: number; dome: boolean; zone: 'cold' | 'mild' | 'warm'; alt?: number; tz: number; lat: number; lon: number;
  market: 1 | 2 | 3; passion: number; owner: OwnerType; ownerName: string; stadium: string; c1?: string; c2?: string;
}
const s = (stadium: string, cap: number, dome: boolean, zone: S['zone'], tz: number, lat: number, lon: number, market: S['market'], passion: number, owner: OwnerType, ownerName: string, x: Partial<S> = {}): S => ({
  stadium, cap, dome, zone, tz, lat, lon, market, passion, owner, ownerName, ...x,
});

export const TEAM_STATIC: Record<string, S> = {
  BUF: s('Highmark Stadium', 62000, false, 'cold', 0, 42.77, -78.79, 1, 96, 'win-now', 'Terry Pegula'),
  MIA: s('Hard Rock Stadium', 65326, false, 'warm', 0, 25.96, -80.24, 3, 68, 'flashy', 'Stephen Ross'),
  NE: s('Gillette Stadium', 64628, false, 'cold', 0, 42.09, -71.26, 3, 84, 'win-now', 'Robert Kraft', { c1: '#002244', c2: '#C60C30' }),
  NYJ: s('MetLife Stadium', 82500, false, 'cold', 0, 40.81, -74.07, 3, 76, 'meddling', 'Woody Johnson', { c1: '#125740', c2: '#FFFFFF' }),
  BAL: s('M&T Bank Stadium', 70745, false, 'mild', 0, 39.28, -76.62, 2, 86, 'patient', 'Steve Bisciotti', { c1: '#241773', c2: '#9E7C0C' }),
  CIN: s('Paycor Stadium', 65515, false, 'cold', 0, 39.1, -84.52, 1, 74, 'frugal', 'Mike Brown'),
  CLE: s('Huntington Bank Field', 67431, false, 'cold', 0, 41.51, -81.7, 2, 88, 'meddling', 'Jimmy Haslam', { c1: '#FF3C00', c2: '#311D00' }),
  PIT: s('Acrisure Stadium', 68400, false, 'cold', 0, 40.45, -80.02, 2, 94, 'patient', 'Art Rooney II', { c1: '#FFB612', c2: '#101820' }),
  HOU: s('Reliant Stadium', 72220, true, 'warm', -1, 29.68, -95.41, 3, 76, 'win-now', 'Cal McNair'),
  IND: s('Lucas Oil Stadium', 67000, true, 'mild', 0, 39.76, -86.16, 1, 73, 'meddling', 'Carlie Irsay-Gordon'),
  JAX: s('EverBank Stadium', 67814, false, 'warm', 0, 30.32, -81.64, 1, 62, 'flashy', 'Shad Khan', { c1: '#006778', c2: '#D7A22A' }),
  TEN: s('Nissan Stadium', 69143, false, 'mild', -1, 36.17, -86.77, 2, 70, 'win-now', 'Amy Adams Strunk', { c1: '#4B92DB', c2: '#0C2340' }),
  DEN: s('Empower Field at Mile High', 76125, false, 'cold', -2, 39.74, -105.02, 2, 89, 'win-now', 'Greg Penner', { alt: 5280, c1: '#FB4F14', c2: '#002244' }),
  KC: s('GEHA Field at Arrowhead Stadium', 76416, false, 'cold', -1, 39.05, -94.48, 2, 95, 'patient', 'Clark Hunt'),
  LAC: s('SoFi Stadium', 70240, true, 'warm', -3, 33.95, -118.34, 3, 55, 'frugal', 'Dean Spanos'),
  LV: s('Allegiant Stadium', 65000, true, 'warm', -3, 36.09, -115.18, 2, 72, 'meddling', 'Mark Davis', { c1: '#A5ACAF', c2: '#000000' }),
  DAL: s('AT&T Stadium', 80000, true, 'warm', -1, 32.75, -97.09, 3, 88, 'meddling', 'Jerry Jones', { c1: '#003594', c2: '#869397' }),
  NYG: s('MetLife Stadium', 82500, false, 'cold', 0, 40.81, -74.07, 3, 79, 'patient', 'John Mara'),
  PHI: s('Lincoln Financial Field', 67594, false, 'cold', 0, 39.9, -75.17, 3, 96, 'win-now', 'Jeffrey Lurie', { c1: '#004C54', c2: '#A5ACAF' }),
  WAS: s('Northwest Stadium', 64000, false, 'mild', 0, 38.91, -76.86, 3, 78, 'win-now', 'Josh Harris'),
  CHI: s('Soldier Field', 61500, false, 'cold', -1, 41.86, -87.62, 3, 87, 'patient', 'George McCaskey', { c1: '#C83803', c2: '#0B162A' }),
  DET: s('Ford Field', 65000, true, 'cold', 0, 42.34, -83.05, 2, 90, 'patient', 'Sheila Ford Hamp'),
  GB: s('Lambeau Field', 81441, false, 'cold', -1, 44.5, -88.06, 1, 96, 'patient', 'Ed Policy'),
  MIN: s('U.S. Bank Stadium', 66860, true, 'cold', -1, 44.97, -93.26, 2, 86, 'win-now', 'Zygi Wilf'),
  ATL: s('Mercedes-Benz Stadium', 71000, true, 'warm', 0, 33.76, -84.4, 3, 66, 'flashy', 'Arthur Blank', { c1: '#A71930', c2: '#000000' }),
  CAR: s('Bank of America Stadium', 74867, false, 'mild', 0, 35.23, -80.85, 2, 65, 'meddling', 'David Tepper'),
  NO: s('Caesars Superdome', 73208, true, 'warm', -1, 29.95, -90.08, 1, 90, 'patient', 'Gayle Benson', { c1: '#D3BC8D', c2: '#101820' }),
  TB: s('Raymond James Stadium', 65618, false, 'warm', 0, 27.98, -82.5, 2, 70, 'win-now', 'Joel Glazer', { c1: '#D50A0A', c2: '#34302B' }),
  ARI: s('State Farm Stadium', 63400, true, 'warm', -2, 33.53, -112.26, 2, 63, 'frugal', 'Michael Bidwill'),
  LA: s('SoFi Stadium', 70240, true, 'warm', -3, 33.95, -118.34, 3, 70, 'flashy', 'Stan Kroenke', { c1: '#003594', c2: '#FFA300' }),
  SF: s("Levi's Stadium", 68500, false, 'mild', -3, 37.4, -121.97, 3, 84, 'win-now', 'Jed York', { c1: '#AA0000', c2: '#B3995D' }),
  SEA: s('Lumen Field', 68740, false, 'mild', -3, 47.6, -122.33, 2, 94, 'patient', 'Jody Allen', { c1: '#69BE28', c2: '#002244' }),
};

/** Approximate schemes of the current coaching staffs. */
export const SCHEMES: Record<string, [OffScheme, DefScheme]> = {
  BUF: ['Spread', '3-4'], MIA: ['Zone Run', 'Nickel'], NE: ['Vertical', '4-3'], NYJ: ['West Coast', '4-3'], BAL: ['Power Run', 'Nickel'], CIN: ['Spread', '4-3'], CLE: ['Vertical', '4-3'], PIT: ['West Coast', '3-4'],
  HOU: ['West Coast', '4-3'], IND: ['Spread', '4-3'], JAX: ['Zone Run', 'Nickel'], TEN: ['Spread', '4-3'], DEN: ['West Coast', 'Blitz'], KC: ['West Coast', 'Blitz'], LAC: ['Power Run', 'Nickel'], LV: ['Zone Run', '3-4'],
  DAL: ['West Coast', 'Nickel'], NYG: ['Power Run', '3-4'], PHI: ['Vertical', 'Cover 2'], WAS: ['Spread', 'Blitz'], CHI: ['Zone Run', '4-3'], DET: ['Zone Run', '4-3'], GB: ['Zone Run', 'Nickel'], MIN: ['West Coast', 'Blitz'],
  ATL: ['Zone Run', '4-3'], CAR: ['West Coast', '3-4'], NO: ['Spread', '3-4'], TB: ['Zone Run', 'Blitz'], ARI: ['Zone Run', '3-4'], LA: ['Zone Run', '3-4'], SF: ['Zone Run', '4-3'], SEA: ['Zone Run', 'Nickel'],
};
