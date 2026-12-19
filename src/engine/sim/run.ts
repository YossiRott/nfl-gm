/** Drives a Sim: full quick sims, "until the next key moment", and coordinator-controlled stretches. */
import type { Game, League } from '../types';
import { newGame, simFor, type Sim } from './game';
import type { GameState } from './state';
import { bigLead } from './context/context';

export function simToEnd(sim: Sim): void {
  let guard = 0;
  while (sim.gs.phase !== 'over') {
    sim.step();
    if (++guard > 900) throw new Error(`game ${sim.gs.gid} did not finish`);
  }
}
/** Simulates a game from start to finish and returns its state. */
export function quickSim(lg: League, g: Game, user: 0 | 1 | -1 = -1): GameState {
  const gs = newGame(lg, g, user, 'sim');
  simToEnd(simFor(lg, gs));
  return gs;
}

export type KeyMoment = 'fourth' | 'two' | 'late' | 'half' | 'qb' | 'chal' | null;
/** Is the upcoming snap a moment the user wants to decide himself (Key Moments mode)? */
export function keyMoment(sim: Sim, side: 0 | 1): KeyMoment {
  const { gs } = sim;
  const need = sim.need(side);
  if (gs.phase === 'half') return 'half';
  if (gs.chal && gs.chal.side === side) return 'chal';
  if (!need) return null;
  const m = sim.margin(side);
  if (need === 'pat') return gs.q === 4 || (gs.q === 3 && Math.abs(m) > 8) ? 'two' : null;
  if (need === 'kick') return 'late';
  if (need === 'fourth') return gs.ball >= 50 || (gs.q === 4 && m < 0) ? 'fourth' : null;
  const close = Math.abs(m) <= 8;
  if ((gs.q === 4 || gs.q === 2 || gs.ot) && gs.clock <= 120 && close) return 'late';
  const qb = sim.c[side].lu.qb;
  const l = gs.side[side].lines[qb.id];
  if (need === 'off' && gs.down === 1 && gs.drive.plays === 0 && l && (l.int ?? 0) >= 3 && !gs.keySeen.includes(`qb${l.int}`)) return 'qb';
  return null;
}
/** Advances until the user is needed again. Returns the number of events simulated. */
export function runUntilKey(sim: Sim, side: 0 | 1, max = 900): number {
  let n = 0;
  do {
    sim.step();
    n++;
  } while (sim.gs.phase !== 'over' && n < max && !keyMoment(sim, side));
  return n;
}
/** Coordinator takes over for n plays / the drive / the half / the game. */
export function runAuto(sim: Sim, side: 0 | 1, until: 'n' | 'drive' | 'half' | 'game', n = 5): number {
  const { gs } = sim;
  const drives = gs.side[0].ds + gs.side[1].ds;
  const q = gs.q;
  let i = 0;
  do {
    sim.step();
    i++;
    if (gs.phase === 'half') break;
    if (gs.chal && gs.chal.side === side && until !== 'game') break;
    if (until === 'n' && i >= n) break;
    if (until === 'drive' && gs.side[0].ds + gs.side[1].ds !== drives) break;
    if (until === 'half' && q <= 2 && gs.q > 2) break;
  } while (gs.phase !== 'over' && i < 900);
  return i;
}
export const isBlowout = (sim: Sim): boolean => bigLead(Math.abs(sim.margin(0)), sim.secsLeft());
