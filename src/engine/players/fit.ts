/** Scheme fit: how well an archetype suits a scheme (40-100%) and what it is worth in rating points. */
import type { DefScheme, OffScheme, Player, Pos, Team } from '../types';
import { clamp } from '../util';
import { OFFENSE, DEFENSE, calcOvr } from './positions';

const OFF_GOOD: Record<OffScheme, string[]> = {
  'West Coast': ['Field General', 'Pocket Passer', 'Possession', 'Slot', 'Receiving Back', 'Receiving TE', 'Agile', 'H-Back', 'Balanced'],
  Spread: ['Scrambler', 'Gunslinger', 'Slot', 'Deep Threat', 'Elusive Back', 'Receiving Back', 'Receiving TE', 'Pass Protector', 'Agile'],
  'Power Run': ['Pocket Passer', 'Field General', 'Possession', 'Power Back', 'Blocking TE', 'Balanced', 'Road Grader', 'Lead Blocker'],
  'Zone Run': ['Scrambler', 'Field General', 'Possession', 'Deep Threat', 'Elusive Back', 'Balanced', 'Blocking TE', 'Agile', 'Lead Blocker'],
  Vertical: ['Gunslinger', 'Pocket Passer', 'Deep Threat', 'Possession', 'Power Back', 'Receiving TE', 'Pass Protector', 'H-Back'],
};
const OFF_BAD: Record<OffScheme, string[]> = {
  'West Coast': ['Gunslinger', 'Deep Threat', 'Road Grader', 'Blocking TE', 'Lead Blocker'],
  Spread: ['Power Back', 'Blocking TE', 'Road Grader', 'Lead Blocker'],
  'Power Run': ['Scrambler', 'Slot', 'Receiving Back', 'Receiving TE', 'Pass Protector', 'Agile'],
  'Zone Run': ['Gunslinger', 'Road Grader', 'Power Back'],
  Vertical: ['Field General', 'Slot', 'Elusive Back', 'Blocking TE'],
};
const DEF_GOOD: Record<DefScheme, string[]> = {
  '4-3': ['Speed Rusher', 'Power Rusher', 'Interior Rusher', 'Balanced', 'Field General', 'Zone Corner', 'Center Fielder', 'Box Safety'],
  '3-4': ['Speed Rusher', 'Run Stopper', 'Nose Tackle', 'Balanced', 'Run Thumper', 'Field General', 'Man Corner', 'Hybrid'],
  Nickel: ['Speed Rusher', 'Interior Rusher', 'Coverage LB', 'Slot Corner', 'Zone Corner', 'Hybrid', 'Coverage Safety', 'Ball Hawk'],
  'Cover 2': ['Speed Rusher', 'Power Rusher', 'Interior Rusher', 'Coverage LB', 'Zone Corner', 'Center Fielder', 'Coverage Safety'],
  Blitz: ['Power Rusher', 'Speed Rusher', 'Nose Tackle', 'Run Thumper', 'Man Corner', 'Slot Corner', 'Box Safety', 'Ball Hawk'],
};
const DEF_BAD: Record<DefScheme, string[]> = {
  '4-3': ['Nose Tackle', 'Run Stopper', 'Man Corner'],
  '3-4': ['Interior Rusher', 'Coverage LB', 'Center Fielder'],
  Nickel: ['Nose Tackle', 'Run Thumper', 'Run Stopper', 'Box Safety'],
  'Cover 2': ['Man Corner', 'Nose Tackle', 'Run Thumper', 'Box Safety'],
  Blitz: ['Zone Corner', 'Coverage LB', 'Center Fielder', 'Coverage Safety'],
};

export function schemeFit(p: { pos: Pos; arch: string }, tm: { off: OffScheme; def: DefScheme }): number {
  const off = OFFENSE.includes(p.pos);
  if (!off && !DEFENSE.includes(p.pos)) return 85;
  const good = off ? OFF_GOOD[tm.off] : DEF_GOOD[tm.def];
  const bad = off ? OFF_BAD[tm.off] : DEF_BAD[tm.def];
  return good.includes(p.arch) ? 95 : bad.includes(p.arch) ? 58 : 78;
}
/** Rating points gained/lost from archetype fit and scheme familiarity; about -4 .. +2. */
export const fitDelta = (p: Player, tm: Team): number => clamp((schemeFit(p, tm) - 80) * 0.06 + (p.fit - 70) * 0.045, -4.5, 2.2);

/** Overall a player would have at another position (learning penalty included). */
export function ovrAt(p: Player, pos: Pos): number {
  if (p.pos === pos) return p.ovr;
  return Math.max(20, calcOvr(pos, p.r) - 3);
}
