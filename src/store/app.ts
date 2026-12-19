/** Global UI state: the league summary, toasts, dialogs, preferences. */
import { create } from 'zustand';
import type { Head } from '../worker/views';

export interface Toast { id: number; text: string; tone: 'ok' | 'bad' | 'info'; action?: { label: string; run: () => void } }
export interface Prefs { theme: 'dark' | 'light'; scale: 1 | 1.1 | 1.2; battery: boolean; sound: boolean; speed: 0 | 1 | 2; clock: boolean; lastKey: string; backupAt: number; backupHide: number; installHide: boolean }
const DEF: Prefs = { theme: 'dark', scale: 1, battery: false, sound: false, speed: 1, clock: false, lastKey: '', backupAt: 0, backupHide: 0, installHide: false };
const KEY = 'nfl-gm-prefs';
const load = (): Prefs => {
  try {
    return { ...DEF, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>) };
  } catch {
    return DEF;
  }
};
export interface Ask { title: string; text?: string; yes: string; no?: string; danger?: boolean; done: (v: boolean) => void }
interface App {
  head: Head | null; ver: number; busy: string | null; sim: boolean; toasts: Toast[]; prefs: Prefs; ask: Ask | null; saved: number; help: string | null;
  setHead: (h: Head | null) => void; setBusy: (b: string | null, sim?: boolean) => void; progress: (t: string, h: Head) => void; noteSaved: (at: number) => void;
  toast: (text: string, tone?: Toast['tone'], action?: Toast['action']) => void; drop: (id: number) => void; pref: (p: Partial<Prefs>) => void; setAsk: (a: Ask | null) => void; setHelp: (k: string | null) => void;
}
let tid = 1;
export const useApp = create<App>((set, get) => ({
  head: null, ver: 0, busy: null, sim: false, toasts: [], prefs: load(), ask: null, saved: 0, help: null,
  setHead: (head) => set((s) => ({ head, ver: s.ver + 1 })),
  setBusy: (busy, sim = false) => set({ busy, sim }),
  progress: (busy, head) => set({ busy, head }),
  noteSaved: (at) => {
    set({ saved: at });
    if (!at) get().toast('Autosave failed. Free up storage, then export a backup in Saves.', 'bad');
  },
  toast: (text, tone = 'info', action) => {
    const id = tid++;
    set((s) => ({ toasts: [...s.toasts.filter((x) => x.text !== text).slice(-2), { id, text, tone, action }] }));
    if (!action) setTimeout(() => get().drop(id), 4200);
  },
  drop: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
  pref: (p) => set((s) => {
    const prefs = { ...s.prefs, ...p };
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch { /* private mode: preferences last for this visit only */ }
    return { prefs };
  }),
  setAsk: (ask) => set({ ask }),
  setHelp: (help) => set({ help }),
}));
/** Promise-based confirmation dialog. */
export const confirm = (a: Omit<Ask, 'done'>): Promise<boolean> => new Promise((r) => useApp.getState().setAsk({ ...a, done: (v) => { useApp.getState().setAsk(null); r(v); } }));
