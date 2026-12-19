/** Serialisable state of a running game. Can be saved in the middle of a drive and resumed. */
import type { GamePlan, Injury, PlayLog, StatLine, TeamBox, Weather } from '../types';
import type { Mind } from './context/contextConfig';

export interface SideState {
  /** team character at kick-off (averages of the starters) */
  base?: { ego: number; disc: number; comp: number; lead: number; cmp: number; age: number; mor: number };
  tid: number; score: number; to: number; mom: number; mind: Mind; maxLead: number;
  box: TeamBox; lines: Record<number, StatLine>;
  fat: Record<number, number>;
  /** pid -> snap number when he may return; 9999 = out for the game */
  out: Record<number, number>;
  bench: number[]; // benched by the coach
  qb: number; // forced quarterback (0 = depth chart)
  uns: Record<number, number>; // unsportsmanlike fouls
  ejected: number[];
  plan: GamePlan;
  anger: number; // plays left of an emotional swing after a bad call
  speech: number; speechLeft: number; praised: boolean;
  ch: number; // challenges left
  ds: number; // drives
  cockyDrives: number;
  hurry: boolean;
  sum: { fpen: number; fto: number; fpts: number }; // things that happened while complacent
}
export interface ChallengeInfo { side: 0 | 1; wrong: boolean; kind: 'catch' | 'fumble' | 'spot'; alt: { ball: number; down: number; dist: number; poss: 0 | 1 }; text: string; pts: boolean }

export interface GameState {
  rng: number; gid: number; wk: number; q: number; clock: number; ot: boolean; otPoss: [boolean, boolean];
  side: [SideState, SideState]; // 0 away, 1 home
  poss: 0 | 1; ball: number; down: number; dist: number; // ball = yards from the offence's own goal
  phase: 'kick' | 'play' | 'pat' | 'half' | 'over';
  kicking: 0 | 1; firstRecv: 0 | 1; safetyKick: boolean;
  running: boolean; // game clock running between plays
  twoMin: boolean; snap: number;
  wx: Weather; att: number; cap: number; crowd: number; crowdBase: number; edge: [number, number];
  rival: boolean; prime: boolean; playoff: boolean; psych: number; neutral: boolean;
  log: PlayLog[]; scoring: PlayLog[]; wps: number[];
  inj: { pid: number; side: 0 | 1; inj: Injury | null; t: string; w: number }[];
  susp: { pid: number; games: number; why: string }[];
  fouls: { pid: number; t: string }[];
  notes: string[];
  drive: { start: number; plays: number; yards: number; secs: number; q: number; side: 0 | 1 };
  drives: { side: 0 | 1; start: number; end: number; plays: number; res: string }[];
  last: { text: string; gain: number; kind: string; flag: string; ctx: string };
  chal: ChallengeInfo | null; iced: boolean; lastScored: 0 | 1 | -1;
  user: 0 | 1 | -1; mode: 'sim' | 'coach' | 'key';
  auto: { until: 'n' | 'drive' | 'half' | 'game' | null; n: number; side: number; drives: number };
  big4: [number, number]; // biggest lead of each side in the 4th quarter
  logAll: boolean;
  keySeen: string;
  defCall: string;
  /** what the line-ups were built from, so a game saved in mid-drive resumes identically */
  mark?: string;
}

export const newBox = (): TeamBox => ({ q: [0, 0, 0, 0], plays: 0, ry: 0, ra: 0, py: 0, pa: 0, pc: 0, sk: 0, sky: 0, int: 0, fl: 0, pen: 0, peny: 0, fd: 0, td3: [0, 0], td4: [0, 0], top: 0, rz: [0, 0], fga: 0, fgm: 0, punts: 0, fs: 0 });
