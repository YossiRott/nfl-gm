/** Opening, creating, exporting and importing careers. */
import type { CreateOpts } from '../engine/league/create';
import type { SaveMeta } from '../db/saves';
import type { teamsPreview } from '../worker/views';
import { t } from '../i18n/en';
import { send } from './client';
import { useApp } from './app';
import { clearCache } from './use';
import { go, forgetTops } from '../ui/router';

const app = useApp.getState;
const opened = (): void => {
  clearCache();
  forgetTops();
  const h = app().head;
  if (h) app().pref({ lastKey: h.id });
};
async function guard<T>(label: string, f: () => Promise<T>): Promise<T | null> {
  app().setBusy(label);
  try {
    return await f();
  } catch (e) {
    app().toast(e instanceof Error ? e.message : String(e), 'bad');
    return null;
  } finally {
    app().setBusy(null);
  }
}
export const create = (o: CreateOpts): Promise<unknown> => guard(t('Building your league'), async () => {
  await send({ op: 'create', o });
  opened();
  go(app().head?.fantasy ? 'fantasy' : '', true);
});
export const open = (key: string): Promise<unknown> => guard(t('Opening your career'), async () => {
  await send({ op: 'load', key });
  opened();
  go('', true);
  return true;
});
export const listSaves = async (): Promise<SaveMeta[]> => (await send({ op: 'list' })).data as SaveMeta[];
export const preview = async (): Promise<ReturnType<typeof teamsPreview>> => (await send({ op: 'teams' })).data as ReturnType<typeof teamsPreview>;
export const saveAs = (name: string): Promise<unknown> => guard(t('Saving'), async () => {
  await send({ op: 'save', name });
  app().toast(t('Saved'), 'ok');
});
export const remove = async (key: string): Promise<SaveMeta[]> => {
  const l = (await send({ op: 'del', key })).data as SaveMeta[];
  if (app().head?.id === key) await leave(false);
  return l;
};
export async function leave(close = true): Promise<void> {
  if (close) await send({ op: 'close' });
  app().setHead(null);
  clearCache();
  go('', true);
}
/** Hands a file to the iOS share sheet, or downloads it where sharing files is not possible. */
export async function share(file: File): Promise<void> {
  if (navigator.canShare?.({ files: [file] }) && /iPhone|iPad|Android|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const u = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = u;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 20000);
}
let ready: File | null = null;
export const exportSave = (key?: string): Promise<unknown> => guard(t('Preparing the file'), async () => {
  const d = (await send({ op: 'export', key })).data as { name: string; text: string };
  ready = new File([d.text], d.name, { type: 'application/json' });
  app().pref({ backupAt: Date.now() });
  try {
    await share(ready);
  } catch {
    // iOS only allows sharing right after a tap: offer the finished file once more
    app().toast(t('The backup is ready'), 'ok', { label: t('Share'), run: () => ready && void share(ready) });
  }
});
export const importSave = (f: File): Promise<unknown> => guard(t('Reading the save'), async () => {
  let text: string;
  try {
    text = await f.text();
    JSON.parse(text);
  } catch {
    throw new Error(t('This file is not an NFL GM save.'));
  }
  await send({ op: 'import', text });
  opened();
  go('', true);
  app().toast(t('Career imported'), 'ok');
});
