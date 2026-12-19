/**
 * Simple i18n layer. English strings are the keys (gettext style): t('Sign {name}', { name }).
 * To add a language, create e.g. src/i18n/he.ts exporting Record<english, translated> and call setLocale(dict, 'rtl').
 * `npx tsx scripts/extract-strings.ts` lists every key used in the code base.
 */
export type Vars = Record<string, string | number | undefined>;
let dict: Record<string, string> = {};
let direction: 'ltr' | 'rtl' = 'ltr';

export function setLocale(d: Record<string, string>, dir: 'ltr' | 'rtl' = 'ltr'): void {
  dict = d;
  direction = dir;
}
export const dir = (): 'ltr' | 'rtl' => direction;

export function t(key: string, vars?: Vars): string {
  const s = dict[key] ?? key;
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] === undefined ? m : String(vars[k])));
}
