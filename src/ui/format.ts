/** Text helpers shared by the screens. */
import { money } from '@/engine/util';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import type { TLite } from '@/worker/views';

export { money };
export const useTeams = (): TLite[] => useApp((s) => s.head?.teams) ?? [];
export const usePos = (): number => useApp((s) => s.head?.user ?? 0);
export const pct = (v: number): string => `${Math.round(v * 100)}%`;
export const int = (v: number): string => Math.round(v).toLocaleString('en-US');
export const clockStr = (s: number): string => `${Math.floor(s / 60)}:${String(Math.max(0, Math.round(s % 60))).padStart(2, '0')}`;
export const ago = (at: number): string => {
  const m = Math.round((Date.now() - at) / 60000);
  return m < 1 ? t('just now') : m < 60 ? t('{n} min ago', { n: m }) : m < 1440 ? t('{n} h ago', { n: Math.round(m / 60) }) : t('{n} d ago', { n: Math.round(m / 1440) });
};
export const mb = (b: number): string => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
export const temp = (f: number): string => `${Math.round(f)}°F`;
export const moraleWord = (m: number): string => (m >= 82 ? t('Happy') : m >= 62 ? t('Content') : m >= 42 ? t('Unsettled') : t('Unhappy'));
export const CONF = ['AFC', 'NFC'];
export const DIV = ['East', 'North', 'South', 'West'];
export const inch = (h: number): string => `${Math.floor(h / 12)}'${h % 12}"`;
export const STATUS: Record<string, string> = { A: 'Active', P: 'Practice squad', I: 'Injured reserve', S: 'Suspended', U: 'PUP list', N: 'NFI list' };
export const OWNER_TYPE: Record<string, string> = { patient: 'Patient', 'win-now': 'Win now', frugal: 'Frugal', meddling: 'Meddling', flashy: 'Flashy' };
export const MARKET = ['', 'Small market', 'Medium market', 'Big market'];
export const COND: Record<string, string> = { dome: 'Indoors', clear: 'Clear', rain: 'Rain', snow: 'Snow', heat: 'Hot', wind: 'Windy' };
