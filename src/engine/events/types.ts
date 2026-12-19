/** Vocabulary of the event system. Events are plain data: trigger + weight + text + choices with effects. */
import type { League, Phase, Player } from '../types';

export type Fx =
  | ['mor', number] // morale of the player
  | ['mor2', number] // morale of the second player
  | ['team', number] // morale of the whole team
  | ['friends', number] // morale of the player's friends
  | ['chem', number]
  | ['trust', number] // owner trust
  | ['hype', number]
  | ['rep', number] // coach reputation
  | ['prep', number] // player reputation
  | ['susp', number, number] // league suspension, min-max games
  | ['bench', number] // team suspension in games
  | ['inj', string, number, number] // injury name, min-max weeks
  | ['leave', number] // misses n games for personal reasons
  | ['ovr', number] // real skill change
  | ['ovr2', number]
  | ['pot', number]
  | ['attr', keyof Player['r'], number]
  | ['per', keyof Player['per'], number]
  | ['cash', number] // owner budget, thousands
  | ['dead', number] // cap charge this season, share of cap
  | ['mod', string, number, number] // key, value, weeks ('perf' applies to the user's team)
  | ['foul', number] // personal-foul risk in the next game
  | ['chain', string, number, number] // event id, delay in weeks, probability
  | ['req', 0 | 1] // trade request on/off
  | ['hold', 0 | 1]
  | ['raise', number] // salary bump this and next years, share
  | ['deal'] // opens extension talks
  | ['promise', 'play' | 'contract', number]
  | ['ment'] // player2 mentors player
  | ['feud', 0 | 1]
  | ['fat', number]
  | ['fit', number]
  | ['sick', number] // flu: n players limited
  | ['sell']
  | ['ultimatum']
  | ['block'] // put on the trade block
  | ['cut']
  | ['retire']
  | ['newpos']
  | ['staff', number] // motivation/performance of the coordinator
  | ['staffout'] // coordinator leaves
  | ['pts', number] // scouting points
  | ['pick', number] // extra pick in round n next draft
  | ['losepick', number]
  | ['neutral'] // next home game moves to a neutral site
  | ['stadium', number] // stadium level
  | ['budget', number] // staff budget share
  | ['qbswap'] // player2 becomes the starting QB
  | ['captain', 0 | 1]
  | ['note', string];

export interface Outcome { w: number; text: string; fx: Fx[] }
export interface Choice { label: string; hint: string; fx?: Fx[]; res?: string; out?: Outcome[] }
export interface Pair { p: Player; p2?: Player }
export type Cat = 'offfield' | 'contract' | 'locker' | 'football' | 'office' | 'league';
export interface EventDef {
  id: string;
  cat: Cat;
  title: string;
  text: string;
  /** weeks before the same event may come back */
  cool: number;
  ph: Phase[] | 'season' | 'any';
  /** relative weight; may depend on the league state. 0 disables. */
  w: number | ((lg: League) => number);
  /** picks the involved players; null = event impossible right now */
  who?: (lg: League, roster: Player[]) => Pair | null;
  when?: (lg: League) => boolean;
  vars?: (lg: League, x: Pair | null) => Record<string, string | number>;
  choices: Choice[];
  /** only reachable as a follow-up */
  chainOnly?: boolean;
}
