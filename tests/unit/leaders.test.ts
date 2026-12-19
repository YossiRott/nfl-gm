import { expect, test } from 'vitest';
import { runSeason } from '../../src/engine/soak';
import { statsIn } from '../../src/engine/league/core';
import { make } from './helpers';

test('season leaders post believable numbers', () => {
  const lg = make({ user: 0, seed: 9, set: { autoPlay: true } });
  runSeason(lg, () => undefined);
  const y = lg.hist.champs[0].y;
  const top = (k: string): number => Math.max(...lg.players.map((p) => Number((statsIn(p, y) as Record<string, unknown>)[k] ?? 0)));
  const within = (k: string, a: number, b: number): void => { expect(top(k), k).toBeGreaterThan(a); expect(top(k), k).toBeLessThan(b); };
  within('py', 4200, 6000);
  within('ptd', 32, 56);
  within('rcy', 1350, 2150);
  within('rec', 100, 180);
  within('ry', 1200, 2150);
  within('sack', 13, 25);
});
