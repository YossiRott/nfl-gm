/** Typed promise API over the league worker. */
import type { Progress, Reply, Req, SaveNote } from '../worker/host';
import type { ActionName, Actions } from '../worker/actions';
import type { Views } from '../worker/views';
import { useApp } from './app';

type Tail<F> = F extends (lg: never, ...a: infer A) => unknown ? A : never;
export type ActArgs<K extends ActionName> = Tail<Actions[K]>;
export type ViewArgs<K extends keyof Views> = Tail<Views[K]>;
export type ViewData<K extends keyof Views> = ReturnType<Views[K]>;

let w: Worker | null = null;
let seq = 1;
const wait = new Map<number, { ok: (r: Reply) => void; bad: (e: Error) => void }>();
export class Rule extends Error {}

function boot(): Worker {
  if (w) return w;
  w = new Worker(new URL('../worker/league.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (e: MessageEvent<Reply | Progress | SaveNote>) => {
    const m = e.data;
    if ('progress' in m) return useApp.getState().progress(m.progress, m.head);
    if ('saved' in m) return useApp.getState().noteSaved(m.saved);
    const p = wait.get(m.id);
    wait.delete(m.id);
    if (m.head) useApp.getState().setHead(m.head);
    if (m.ok) p?.ok(m);
    else p?.bad(m.rule ? new Rule(m.err) : new Error(m.err));
  };
  w.onerror = (e) => {
    e.preventDefault();
    const err = new Error(e.message || 'worker failed');
    for (const p of wait.values()) p.bad(err);
    wait.clear();
    w?.terminate();
    w = null;
    void recover();
  };
  return w;
}
/** The worker died (out of memory, for example): start a new one from the last autosave. */
async function recover(): Promise<void> {
  const h = useApp.getState().head;
  if (h) await send({ op: 'load', key: h.id }).catch(() => undefined);
}
export function send(req: Req): Promise<Reply> {
  return new Promise((ok, bad) => {
    const id = seq++;
    wait.set(id, { ok, bad });
    boot().postMessage({ id, req });
  });
}
export const cancelSim = (): void => boot().postMessage({ cancel: true });
export const getView = async <K extends keyof Views>(name: K, ...args: ViewArgs<K>): Promise<ViewData<K>> => (await send({ op: 'view', name, args })).data as ViewData<K>;
