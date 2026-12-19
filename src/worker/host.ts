/** Worker side: owns the League object, answers requests one at a time and writes saves. */
import type { League } from '../engine/types';
import { createLeague, type CreateOpts } from '../engine/league/create';
import { SIM_TARGETS, arrived, blockers, kickoff, simUntil, type SimTarget } from '../engine/league/calendar';
import { fantasySim } from '../engine/draft/draft';
import { RuleError } from '../engine/league/roster';
import { delSave, getSave, listSaves, putSave } from '../db/saves';
import { migrate } from '../db/migrate';
import { ACTIONS, type ActionName } from './actions';
import { VIEWS, head, teamsPreview, weekName, type Head, type Views } from './views';

export type Req =
  | { op: 'create'; o: CreateOpts }
  | { op: 'load'; key: string }
  | { op: 'import'; text: string }
  | { op: 'export'; key?: string }
  | { op: 'list' } | { op: 'teams' } | { op: 'flush' } | { op: 'head' }
  | { op: 'save'; name: string }
  | { op: 'del'; key: string }
  | { op: 'view'; name: keyof Views; args: unknown[] }
  | { op: 'act'; name: ActionName; args: unknown[] }
  | { op: 'sim'; target: SimTarget }
  | { op: 'close' };
export interface Reply { id: number; ok: boolean; data?: unknown; head?: Head; err?: string; rule?: boolean }
export interface Progress { progress: string; head: Head }
export interface SaveNote { saved: number } // time of the last finished autosave, 0 = failed

let lg: League | null = null;
let cancelled = false;
let dirty = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let queue: Promise<unknown> = Promise.resolve();
type Post = (m: Reply | Progress | SaveNote) => void;

const need = (): League => {
  if (!lg) throw new RuleError('No career is open.');
  return lg;
};
async function flush(post: Post): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!dirty || !lg) return;
  dirty = false;
  try {
    const m = await putSave(lg, lg.id, 'auto');
    post({ saved: m.at });
  } catch (e) {
    dirty = true;
    console.warn('autosave failed', e);
    post({ saved: 0 });
  }
}
function touch(post: Post): void {
  dirty = true;
  if (!timer) timer = setTimeout(() => void enqueue(() => flush(post)), 900);
}
const enqueue = <T>(f: () => Promise<T> | T): Promise<T> => {
  const r = queue.then(f, f);
  queue = r.catch(() => undefined);
  return r;
};
async function run(q: Req, post: Post): Promise<{ data?: unknown; head?: Head }> {
  switch (q.op) {
    case 'create': {
      await flush(post);
      const n = createLeague({ ...q.o, now: Date.now(), id: `c${Date.now().toString(36)}` });
      kickoff(n);
      if (n.flags.fantasy) fantasySim(n, true);
      lg = n;
      dirty = true;
      await flush(post);
      return { head: head(n) };
    }
    case 'load': {
      await flush(post);
      const n = await getSave(q.key);
      if (!n) throw new RuleError('This save no longer exists.');
      lg = n;
      return { head: head(n) };
    }
    case 'import': {
      await flush(post);
      const n = migrate(JSON.parse(q.text));
      // an imported file becomes its own slot and never overwrites a running career
      if ((await listSaves()).some((s) => s.key === n.id)) n.id = `c${Date.now().toString(36)}`;
      lg = n;
      dirty = true;
      await flush(post);
      return { head: head(n) };
    }
    case 'export': {
      const n = q.key && q.key !== lg?.id ? await getSave(q.key) : lg;
      if (!n) throw new RuleError('This save no longer exists.');
      const tm = n.teams[n.user];
      return { data: { name: `nfl-gm-${tm.abbr}-${n.season}.json`, text: JSON.stringify(n) } };
    }
    case 'list': return { data: await listSaves() };
    case 'teams': return { data: teamsPreview() };
    case 'flush': await flush(post); return {};
    case 'head': return { head: head(need()) };
    case 'save': {
      const n = need();
      return { data: await putSave(n, `${n.id}:${Date.now().toString(36)}`, 'manual', q.name) };
    }
    case 'del': {
      if (lg && q.key === lg.id) {
        lg = null;
        dirty = false;
      }
      await delSave(q.key);
      return { data: await listSaves() };
    }
    case 'close': {
      await flush(post);
      lg = null;
      return {};
    }
    case 'view': {
      const f = VIEWS[q.name] as (l: League, ...a: unknown[]) => unknown;
      return { data: f(need(), ...q.args) };
    }
    case 'act': {
      const n = need();
      const f = ACTIONS[q.name] as (l: League, ...a: unknown[]) => unknown;
      const data = f(n, ...q.args);
      touch(post);
      return { data, head: head(n) };
    }
    case 'sim': {
      const n = need();
      cancelled = false;
      const name = SIM_TARGETS.find((x) => x.key === q.target)?.name;
      for (let i = 0; i < 80; i++) {
        simUntil(n, q.target, 1);
        dirty = true;
        if (n.stop || q.target === 'step' || arrived(n, q.target) || blockers(n).length) break;
        post({ progress: n.week ? weekName(n.week) : (name ?? ''), head: head(n) });
        if (i % 4 === 3) await flush(post);
        await new Promise((r) => setTimeout(r, 0)); // lets a cancel message through
        if (cancelled) break;
      }
      touch(post);
      return { head: head(n) };
    }
  }
}
export function handle(m: { id: number; req: Req } | { cancel: true }, post: Post): void {
  if ('cancel' in m) {
    cancelled = true;
    return;
  }
  void enqueue(async () => {
    try {
      const r = await run(m.req, post);
      post({ id: m.id, ok: true, ...r });
    } catch (e) {
      const rule = e instanceof RuleError;
      if (!rule) console.warn(e);
      // a failed action may have changed something before it threw: always send the current head
      post({ id: m.id, ok: false, rule, err: e instanceof Error ? e.message : String(e), head: lg && m.req.op === 'act' ? head(lg) : undefined });
    }
  });
}
