/** Service worker registration, offline check, update flow and persistent storage. */
import { create } from 'zustand';
import { useApp } from '@/store/app';
import { send } from '@/store/client';
import { t } from '@/i18n/en';

type Off = 'checking' | 'ready' | 'loading' | 'missing' | 'unsupported';
interface PwaState { off: Off; have: number; total: number; update: boolean; persisted: boolean | null; used: number; quota: number }
export const usePwa = create<PwaState>(() => ({ off: 'checking', have: 0, total: 0, update: false, persisted: null, used: 0, quota: 0 }));
let reg: ServiceWorkerRegistration | null = null;

/** The list of files every install must hold: written into the build as assets.json. */
async function manifest(): Promise<string[]> {
  const r = (await caches.match('assets.json', { ignoreSearch: true })) ?? (await fetch('./assets.json'));
  return (await r.json()) as string[];
}
async function cachedUrls(): Promise<Set<string>> {
  const s = new Set<string>();
  for (const n of await caches.keys()) for (const q of await (await caches.open(n)).keys()) s.add(new URL(q.url).pathname);
  return s;
}
const base = (): string => new URL('./', location.href.split('#')[0]).pathname;
export async function checkOffline(): Promise<boolean> {
  if (!('serviceWorker' in navigator) || !('caches' in window)) {
    usePwa.setState({ off: 'unsupported' });
    return false;
  }
  try {
    const files = await manifest();
    const have = await cachedUrls();
    const n = files.filter((f) => have.has(base() + encodeURI(f))).length;
    const r = reg ?? (await navigator.serviceWorker.getRegistration());
    const ok = !!r?.active && n === files.length;
    usePwa.setState({ have: n, total: files.length, off: ok ? 'ready' : r?.installing || !r ? 'loading' : 'missing' });
    return ok;
  } catch {
    usePwa.setState({ off: 'missing' });
    return false;
  }
}
/** Fetches whatever is missing and stores it next to the precache. */
export async function downloadAll(): Promise<boolean> {
  usePwa.setState({ off: 'loading' });
  try {
    if (!reg) await register();
    await reg?.update().catch(() => undefined);
    const files = await manifest();
    const have = await cachedUrls();
    const miss = files.filter((f) => !have.has(base() + encodeURI(f)));
    if (miss.length) {
      const name = (await caches.keys()).find((x) => x.includes('precache')) ?? 'nfl-gm-extra';
      const c = await caches.open(name);
      for (const f of miss) {
        await c.add(new Request(`./${f}`, { cache: 'reload' }));
        usePwa.setState((s) => ({ have: s.have + 1 }));
      }
    }
  } catch { /* offline or blocked: the check below reports it */ }
  return checkOffline();
}
async function register(): Promise<void> {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
  const offer = (): void => {
    if (!reg?.waiting || !navigator.serviceWorker.controller) return;
    usePwa.setState({ update: true });
    useApp.getState().toast(t('New version available'), 'info', { label: t('Update'), run: () => void applyUpdate() });
  };
  offer();
  reg.addEventListener('updatefound', () => {
    const w = reg!.installing;
    const first = !reg!.active; // the very first install is not an update
    w?.addEventListener('statechange', () => {
      if (w.state === 'installed' && !first) offer();
      if (w.state === 'activated' || w.state === 'installed') void checkOffline();
    });
  });
}
/** Saves first, then swaps to the new version. Only ever runs after a tap. */
export async function applyUpdate(): Promise<void> {
  await send({ op: 'flush' }).catch(() => undefined);
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  reg?.waiting?.postMessage({ type: 'SKIP_WAITING' });
}
export async function storageInfo(): Promise<void> {
  try {
    const e = await navigator.storage.estimate();
    usePwa.setState({ used: e.usage ?? 0, quota: e.quota ?? 0, persisted: await navigator.storage.persisted() });
  } catch { /* not available */ }
}
export async function startPwa(): Promise<void> {
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* not available */ }
  void storageInfo();
  try {
    await register();
    await navigator.serviceWorker?.ready;
  } catch { /* reported by the check */ }
  await checkOffline();
  // new versions are looked for when the app comes back to the foreground, never more than once an hour
  let last = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void send({ op: 'flush' }).catch(() => undefined);
    else if (navigator.onLine && Date.now() - last > 3600e3) {
      last = Date.now();
      void reg?.update().catch(() => undefined);
    }
  });
}
export const isInstalled = (): boolean => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
