/** Tiny hash router. The hash is the screen path, so the app works from any folder and fully offline. */
import { useSyncExternalStore } from 'react';
import { useApp } from '@/store/app';

const read = (): string => decodeURI(location.hash.replace(/^#\/?/, ''));
const sub = (f: () => void): (() => void) => {
  addEventListener('hashchange', f);
  return () => removeEventListener('hashchange', f);
};
/** Changing the screen always closes help and confirmation sheets. */
addEventListener('hashchange', () => {
  const a = useApp.getState();
  if (a.help) a.setHelp(null);
  a.ask?.done(false);
});
export const usePath = (): string => useSyncExternalStore(sub, read);
let depth = 0;
const tops = new Map<string, number>();
export function go(path: string, replace = false): void {
  if (read() === path) return;
  tops.set(read(), document.getElementById('scroll')?.scrollTop ?? 0);
  if (replace) {
    history.replaceState(null, '', `#/${path}`);
    dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    depth++;
    location.hash = `/${path}`;
  }
}
export function back(fallback: string): void {
  if (depth > 0) {
    depth--;
    tops.delete(read());
    history.back();
  } else go(fallback, true);
}
export const topOf = (path: string): number => tops.get(path) ?? 0;
export const forgetTops = (): void => tops.clear();
