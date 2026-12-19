/** IndexedDB access. Two stores: small `meta` rows for the list, big `data` rows for the league itself. */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { League } from '../engine/types';
import { pack, sizeOf, unpack, type Packed } from './codec';
import { migrate } from './migrate';

export interface SaveMeta { key: string; lid: string; kind: 'auto' | 'manual'; name: string; tid: number; abbr: string; team: string; season: number; phase: string; week: number; rec: string; coach: string; at: number; size: number; titles: number }
interface DB extends DBSchema { meta: { key: string; value: SaveMeta }; data: { key: string; value: ArrayBuffer | string } }
let dbp: Promise<IDBPDatabase<DB>> | null = null;
const db = (): Promise<IDBPDatabase<DB>> => {
  dbp ??= openDB<DB>('nfl-gm', 1, {
    upgrade(d) {
      d.createObjectStore('meta', { keyPath: 'key' });
      d.createObjectStore('data');
    },
    terminated() {
      dbp = null;
    },
  });
  dbp.catch(() => (dbp = null));
  return dbp;
};
export function metaOf(lg: League, key: string, kind: 'auto' | 'manual', size: number, at: number, name?: string): SaveMeta {
  const tm = lg.teams[lg.user];
  return { key, lid: lg.id, kind, name: name ?? lg.name, tid: tm.tid, abbr: tm.abbr, team: `${tm.city} ${tm.name}`, season: lg.season, phase: lg.phase, week: lg.week, rec: `${tm.w}-${tm.l}${tm.t ? `-${tm.t}` : ''}`, coach: lg.coach.name, at, size, titles: lg.coach.titles };
}
export const listSaves = async (): Promise<SaveMeta[]> => (await (await db()).getAll('meta')).sort((a, b) => b.at - a.at);
/** Both rows are written in one transaction, so a crash can never leave half a save. */
export async function putSave(lg: League, key: string, kind: 'auto' | 'manual', name?: string): Promise<SaveMeta> {
  const p: Packed = await pack(lg);
  const meta = metaOf(lg, key, kind, sizeOf(p), Date.now(), name);
  // array buffers survive every WebKit version, blobs in IndexedDB do not
  const raw = typeof p === 'string' ? p : await p.arrayBuffer();
  const tx = (await db()).transaction(['meta', 'data'], 'readwrite');
  await Promise.all([tx.objectStore('data').put(raw, key), tx.objectStore('meta').put(meta), tx.done]);
  return meta;
}
export async function getSave(key: string): Promise<League | null> {
  const v = await (await db()).get('data', key);
  return v === undefined ? null : migrate(await unpack(v));
}
export async function delSave(key: string): Promise<void> {
  const tx = (await db()).transaction(['meta', 'data'], 'readwrite');
  await Promise.all([tx.objectStore('data').delete(key), tx.objectStore('meta').delete(key), tx.done]);
}
