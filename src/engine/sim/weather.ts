import type { Stadium, Weather } from '../types';
import { chance, gauss, rand, type RngHost } from '../rng';
import { clamp } from '../util';

/** Game weather by climate zone and week (week 1 = early September, 22 = February). */
export function makeWeather(h: RngHost, st: Stadium, wk: number): Weather {
  if (st.dome) return { temp: 70, wind: 0, cond: 'dome' };
  const w = clamp(wk, -3, 22);
  const base = { cold: 74 - w * 2.6, mild: 80 - w * 2.05, warm: 88 - w * 1.35 }[st.zone];
  const temp = Math.round(gauss(h, base, 8));
  const wind = Math.max(0, Math.round(gauss(h, st.zone === 'cold' ? 9 : 7, 5)));
  const wet = chance(h, st.zone === 'warm' ? 0.17 : 0.2);
  const cond = wet ? (temp <= 33 ? 'snow' : 'rain') : temp >= 88 ? 'heat' : wind >= 17 ? 'wind' : 'clear';
  return { temp, wind: cond === 'snow' ? wind + Math.round(rand(h) * 5) : wind, cond };
}
export const WX_NAMES: Record<Weather['cond'], string> = { dome: 'Indoors', clear: 'Clear', rain: 'Rain', snow: 'Snow', heat: 'Heat', wind: 'Windy' };
