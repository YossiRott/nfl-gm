import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { migrate } from '../../src/db/migrate';
import { pack, unpack } from '../../src/db/codec';
import { delSave, getSave, listSaves, putSave } from '../../src/db/saves';
import { simUntil } from '../../src/engine/league/calendar';
import { audit } from '../../src/engine/soak';
import { quickSim } from '../../src/engine/sim/run';
import { clone, make } from './helpers';

const week = (lg: ReturnType<typeof make>): void => { lg.set.autoPlay = true; for (let i = 0; i < 3; i++) simUntil(lg, 'step'); };
test('a save survives packing and unpacking byte for byte, and plays on identically', async () => {
  const a = make({ seed: 31 });
  week(a);
  const b = migrate(await unpack(await pack(a)));
  expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  week(a);
  week(b);
  expect(b.games.filter((g) => g.res).map((g) => g.res!.s.join('-'))).toEqual(a.games.filter((g) => g.res).map((g) => g.res!.s.join('-')));
  expect(audit(b)).toEqual([]);
});
test('autosave and manual slots in IndexedDB', async () => {
  const a = make({ seed: 32 });
  await putSave(a, a.id, 'auto');
  await putSave(a, `${a.id}:1`, 'manual', 'Before the draft');
  const l = await listSaves();
  expect(l.map((x) => x.kind).sort()).toEqual(['auto', 'manual']);
  expect(l.find((x) => x.kind === 'manual')!.name).toBe('Before the draft');
  const back = await getSave(a.id);
  expect(JSON.stringify(back)).toBe(JSON.stringify(a));
  await delSave(a.id);
  expect((await listSaves()).length).toBe(1);
  expect(await getSave(a.id)).toBeNull();
});
test('old saves are upgraded, foreign and newer files are refused', () => {
  const a = make({ seed: 33 });
  const old = clone(a) as unknown as Record<string, unknown>;
  old.v = 0;
  delete old.tut;
  const up = migrate(old);
  expect(up.v).toBe(a.v);
  expect(up.tut).toEqual({});
  expect(() => quickSim(up, up.games[0])).not.toThrow();
  expect(() => migrate({ hello: 1 })).toThrow(/not an NFL GM save/);
  expect(() => migrate({ ...clone(a), v: 999 })).toThrow(/newer version/);
});
