import { createLeague, type CreateOpts } from '../../src/engine/league/create';
import { kickoff } from '../../src/engine/league/calendar';
import type { League } from '../../src/engine/types';

export const make = (o: Partial<CreateOpts> = {}): League => {
  const lg = createLeague({ user: 0, coach: 'Test Coach', seed: 7, ...o });
  kickoff(lg);
  return lg;
};
export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
