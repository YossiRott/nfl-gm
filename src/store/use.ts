/** Hooks used by the screens: useView (cached read models) and act (user decisions). */
import { useEffect, useRef, useState } from 'react';
import type { ActionName, Actions } from '../worker/actions';
import type { Views } from '../worker/views';
import type { SimTarget } from '../engine/league/calendar';
import { t } from '../i18n/en';
import { Rule, cancelSim, getView, send, type ActArgs, type ViewArgs, type ViewData } from './client';
import { useApp } from './app';
import { go } from '../ui/router';

const cache = new Map<string, { ver: number; data: unknown }>();
export const clearCache = (): void => cache.clear();
/** Returns undefined while the first load is running; afterwards old data stays on screen until fresh data arrives. */
export function useView<K extends keyof Views>(name: K, ...args: ViewArgs<K>): ViewData<K> | undefined {
  const ver = useApp((s) => s.ver);
  const lid = useApp((s) => s.head?.id);
  const key = `${lid}|${name}|${JSON.stringify(args)}`;
  const [, bump] = useState(0);
  const last = useRef<{ base: string; data: ViewData<K> }>();
  const hit = cache.get(key);
  useEffect(() => {
    if (!lid || cache.get(key)?.ver === ver) return;
    let on = true;
    getView(name, ...args).then((data) => {
      if (cache.size > 80) cache.delete(cache.keys().next().value!);
      cache.delete(key);
      cache.set(key, { ver, data });
      if (on) bump((x) => x + 1);
    }).catch((e: Error) => on && useApp.getState().toast(e.message, 'bad'));
    return () => void (on = false);
  }, [key, ver]);
  // keep showing the previous result while only a filter changed
  if (hit) last.current = { base: `${lid}|${name}`, data: hit.data as ViewData<K> };
  return last.current?.base === `${lid}|${name}` ? last.current.data : undefined;
}
export async function act<K extends ActionName>(name: K, ...args: ActArgs<K>): Promise<{ ok: true; data: ReturnType<Actions[K]> } | { ok: false; err: string }> {
  try {
    const r = await send({ op: 'act', name, args });
    return { ok: true, data: r.data as ReturnType<Actions[K]> };
  } catch (e) {
    const err = e instanceof Error ? e.message : String(e);
    useApp.getState().toast(e instanceof Rule ? err : t('Something went wrong. Nothing was lost, try again.'), 'bad');
    if (!(e instanceof Rule)) console.warn(name, err);
    return { ok: false, err };
  }
}
export async function simTo(target: SimTarget): Promise<void> {
  const app = useApp.getState();
  if (app.busy) return;
  app.setBusy(t('Simulating'), true);
  try {
    await send({ op: 'sim', target });
    const h = useApp.getState().head;
    if (h?.stop) useApp.getState().toast(h.stop, 'info');
    if (h?.cards) go('events');
    else if (h?.fired) go('career-end');
    else if (h?.draftTurn && h.deleg.draft !== 'staff') go('draft/room');
    else if (h?.blockers.length) go(h.blockers[0].link);
    else if (h?.phase === 'END' && target !== 'decision') go('season-review');
  } catch (e) {
    useApp.getState().toast(e instanceof Error ? e.message : String(e), 'bad');
  } finally {
    useApp.getState().setBusy(null);
  }
}
export { cancelSim };
