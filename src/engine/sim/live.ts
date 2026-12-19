/** The user's running game: everything the Coach Mode and Key Moments screens can do. */
import type { GamePlan, GameResult, League } from '../types';
import { t } from '../../i18n/en';
import { prepareWeek, userGame } from '../league/calendar';
import { RuleError } from '../league/roster';
import { motivation } from '../staff/staff';
import { CTX } from './context/contextConfig';
import { speechEffect, type Speech } from './context/context';
import { newGame, simFor, type Input, type Sim } from './game';
import { finishGame } from './postgame';
import { keyMoment, runAuto, runUntilKey, simToEnd } from './run';

export const liveSide = (lg: League): 0 | 1 => (lg.live?.user === 1 ? 1 : 0);
export function liveSim(lg: League): Sim {
  if (!lg.live) throw new RuleError(t('No game is running.'));
  return simFor(lg, lg.live);
}
export function startLive(lg: League, mode: 'coach' | 'key'): void {
  if (lg.live) return;
  const g = userGame(lg);
  if (!g || g.res) throw new RuleError(t('There is no game to play this week.'));
  prepareWeek(lg);
  lg.live = newGame(lg, g, g.h === lg.user ? 1 : 0, mode);
  const sim = liveSim(lg);
  if (mode === 'key') runUntilKey(sim, liveSide(lg));
  else untilNeeded(sim, liveSide(lg));
}
/** Runs kick-offs and other automatic events until a human decision is due. */
function untilNeeded(sim: Sim, s: 0 | 1): void {
  for (let i = 0; i < 40 && sim.gs.phase !== 'over' && !sim.need(s); i++) sim.step();
}
/** One decision of the user. Without input the coordinator makes the call. */
export function liveStep(lg: League, inp: Input = {}): void {
  const sim = liveSim(lg);
  const s = liveSide(lg);
  const { gs } = sim;
  if (gs.phase === 'over') return;
  const qb = sim.c[s].lu.qb;
  const ints = gs.side[s].lines[qb.id]?.int ?? 0;
  if (ints >= 3 && !gs.keySeen.includes(`qb${ints}`)) gs.keySeen += `qb${ints};`;
  sim.step(inp);
  // a reviewable play waits for the coach before anything else happens
  if (gs.chal && gs.chal.side === s) return;
  if (gs.mode === 'key') {
    if (!keyMoment(sim, s)) runUntilKey(sim, s);
  } else untilNeeded(sim, s);
}
export function liveAuto(lg: League, until: 'n' | 'drive' | 'half' | 'game', n = 5): void {
  const sim = liveSim(lg);
  const s = liveSide(lg);
  if (until === 'game') simToEnd(sim);
  else {
    runAuto(sim, s, until, n);
    if (!(sim.gs.chal && sim.gs.chal.side === s)) untilNeeded(sim, s);
  }
}
export function liveTimeout(lg: League, calm: boolean): void {
  if (!liveSim(lg).timeout(liveSide(lg), calm)) throw new RuleError(t('No timeouts left.'));
}
/** Throws the challenge flag. */
export function liveChallenge(lg: League): boolean {
  const sim = liveSim(lg);
  const s = liveSide(lg);
  if (!sim.gs.chal || sim.gs.chal.side !== s) throw new RuleError(t('There is nothing to challenge.'));
  const ok = sim.review();
  untilNeeded(sim, s);
  return ok;
}
export function liveSpeech(lg: League, k: Speech): { text: string; good: boolean } {
  const sim = liveSim(lg);
  const { gs } = sim;
  const s = liveSide(lg);
  const me = gs.side[s];
  if (gs.phase !== 'half') throw new RuleError(t('Speeches are for half-time.'));
  if (gs.keySeen.includes('speech')) throw new RuleError(t('You already spoke to the team.'));
  gs.keySeen += 'speech;';
  const e = speechEffect(gs, k, sim.margin(s), me.mind, motivation(lg, sim.c[s].tm));
  me.speech = e >= 0 ? e * CTX.speech.pts : -e * CTX.speech.backfire;
  me.speechLeft = CTX.speech.snaps;
  me.praised = k === 'praise';
  if (k === 'challenge' && e > 0.2 && me.mind === 'cocky') me.mind = 'neutral';
  if (k === 'calm' && e > 0.2 && me.mind === 'panic') me.mind = 'neutral';
  const text = e > 0.45 ? t('You could hear a pin drop. They storm out of the tunnel.') : e > 0 ? t('Heads nod around the room. They are ready.') : e > -0.35 ? t('A few players look at the floor. It did not land.') : t('That backfired. The mood in the room is worse than before.');
  if (Math.abs(e) > 0.45) gs.notes.push(e > 0 ? t('Your half-time speech lifted the team.') : t('Your half-time speech did not land.'));
  return { text, good: e > 0 };
}
export function livePlan(lg: League, p: Partial<GamePlan>): void {
  const sim = liveSim(lg);
  Object.assign(sim.gs.side[liveSide(lg)].plan, p);
}
export function finishLive(lg: League): GameResult {
  const sim = liveSim(lg);
  if (sim.gs.phase !== 'over') simToEnd(sim);
  const r = finishGame(lg, sim.gs);
  lg.live = null;
  return r;
}
