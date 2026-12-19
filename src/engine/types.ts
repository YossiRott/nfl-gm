/** All domain types. Plain JSON-serialisable data only. Money = thousands of dollars. */

export type Pos = 'QB' | 'RB' | 'FB' | 'WR' | 'TE' | 'LT' | 'LG' | 'C' | 'RG' | 'RT' | 'DE' | 'DT' | 'LB' | 'CB' | 'FS' | 'SS' | 'K' | 'P' | 'LS';
export type Attr =
  | 'spd' | 'acc' | 'agi' | 'str' | 'jmp' | 'sta' | 'inj' | 'tou'
  | 'awr' | 'rec' | 'cmp' | 'dis' | 'iq'
  | 'thp' | 'sac' | 'mac' | 'dac' | 'tor' | 'pkt'
  | 'car' | 'elu' | 'btk' | 'vis'
  | 'cth' | 'rte' | 'rel' | 'cit'
  | 'rbk' | 'pbk' | 'prs' | 'shd' | 'tck' | 'pur' | 'hit'
  | 'man' | 'zon' | 'pre' | 'bsk'
  | 'kpw' | 'kac' | 'ppw' | 'pac';
export type Ratings = Record<Attr, number>;

export interface Personality {
  work: number; ego: number; lead: number; loy: number; comp: number; coach: number; media: number;
}

export type StatKey =
  | 'gp' | 'gs' | 'snp'
  | 'pa' | 'pc' | 'py' | 'ptd' | 'int' | 'sk' | 'sky' | 'plg'
  | 'ra' | 'ry' | 'rtd' | 'rlg' | 'fum' | 'fl'
  | 'tg' | 'rec' | 'rcy' | 'rctd' | 'rclg' | 'drp'
  | 'tk' | 'tfl' | 'sack' | 'qbh' | 'ff' | 'fr' | 'di' | 'diy' | 'dtd' | 'pd'
  | 'fgm' | 'fga' | 'fglg' | 'xpm' | 'xpa' | 'pn' | 'pny' | 'pin'
  | 'krn' | 'kry' | 'krtd' | 'prn' | 'pry' | 'prtd'
  | 'pen' | 'peny' | 'ska';
export type StatLine = Partial<Record<StatKey, number>>;
export interface SeasonStats extends StatLine {
  y: number;
  tid: number;
  po?: StatLine;
}

/** One league year of a contract: base salary, prorated signing bonus, roster bonus, guaranteed part of base+rb, incentives. */
export interface ContractYear { y: number; base: number; sb: number; rb: number; g: number; inc: number }
export type ContractKind = 'rookie' | 'vet' | 'tag' | 'ttag' | 'min' | 'ps';
export interface Contract {
  yrs: ContractYear[];
  kind: ContractKind;
  signed: number;
  opt5?: 'open' | 'taken' | 'declined';
  /** last N entries of yrs are void years (only prorated bonus, no player control) */
  voidYrs?: number;
}

export interface Injury {
  type: string;
  wks: number;
  total: number;
  tier: number; // 1 minor .. 5 career-threatening
  plan: 'rest' | 'play';
  surgery?: 'now' | 'later' | null;
  needs?: boolean; // waiting for a user decision
  conc?: boolean;
  y: number;
  w: number;
}
export interface CharEvent {
  y: number; w: number;
  kind: 'foul' | 'ejection' | 'fine' | 'suspension' | 'incident' | 'praise' | 'milestone' | 'injury' | 'award';
  text: string;
}
/** A active, P practice squad, I injured reserve, S suspended, U PUP, N NFI */
export type RosterStatus = 'A' | 'P' | 'I' | 'S' | 'U' | 'N';

export interface Combine { forty: number; bench: number; vert: number; broad: number; cone: number; shuttle: number }
export interface ScoutInfo {
  lvl: number; // 0..3 scouting level
  errO: number; errP: number; // hidden scouting error in rating points
  combine: Combine | null;
  interviewed: boolean;
  proDay: boolean;
  med: string | null;
  boom: number; // hidden development variance
  cls: number; // draft class year
  region: string;
  ai: number; // consensus noise used by AI teams and mocks
}

export interface Player {
  id: number; fn: string; ln: string; pos: Pos; born: number; ht: number; wt: number; col: string; exp: number;
  dr: { y: number; r: number; p: number; tid: number } | null;
  tid: number; // -1 free agent, -2 prospect, -3 retired
  no: number; arch: string;
  r: Ratings; ovr: number; prev: number; pot: number; per: Personality;
  mor: number; rep: number;
  st: RosterStatus; ct: Contract | null; inj: Injury | null;
  injHist: { y: number; t: string; w: number }[];
  susp: number; // games left
  fit: number; // scheme familiarity 0-100
  fat: number; // carry-over fatigue 0-100
  stats: SeasonStats[];
  log: CharEvent[];
  aw: { y: number; a: string }[];
  ment?: number; friends?: number[]; foe?: number;
  promise?: { kind: 'play' | 'contract'; y: number; w: number };
  tradeReq?: boolean; holdout?: boolean; tagged?: number; block?: boolean; untouch?: boolean;
  gen?: boolean; // generated, not a real player
  pb?: number; ap?: number; // real Pro Bowls / All-Pros before the save started
  sc?: ScoutInfo;
  hs?: string; // headshot url
  prevTid?: number;
  ask?: number; // free agent asking APY
  irWk?: number;
  prog?: number[];
  r0?: number[]; // ratings at the start of the season (user's team only)
  dev?: number; // in-season micro progression accumulator
  since?: number; // season he joined the team
  elev?: number; // elevated from the practice squad for this week
  elevN?: number; // elevations used this season
  yrsFA?: number; // seasons spent as a free agent
}

export type Focus = 'runO' | 'passO' | 'runD' | 'passD' | 'rz' | 'two' | 'st' | 'opp' | 'rook' | 'cond' | 'noise';
export interface PracticePlan { days: { int: 0 | 1 | 2; focus: Focus }[]; backups: 0 | 1 | 2 }
export interface GamePlan {
  run: number; aggr: number; tempo: number; feature: number | null; pa: number; protect: number; go4: number; two: number;
  blitz: number; man: number; shell: number; shadow: boolean; spy: boolean; focus: number;
  onside: number; ret: number; fake: number; rot: number;
  lead: 'attack' | 'balanced' | 'clock';
  trail: 'patient' | 'aggr' | 'rest';
}
export type OffScheme = 'West Coast' | 'Spread' | 'Power Run' | 'Zone Run' | 'Vertical';
export type DefScheme = '4-3' | '3-4' | 'Nickel' | 'Cover 2' | 'Blitz';
export type DepthSlot = Pos | 'NB' | 'DB6' | 'GL' | 'KR' | 'PR';
export type Depth = Record<DepthSlot, number[]>;
export type OwnerType = 'patient' | 'win-now' | 'frugal' | 'meddling' | 'flashy';
export type GmType = 'aggressive' | 'conservative' | 'analytics' | 'old-school';
export interface OwnerGoal { id: string; text: string; vars: Record<string, number | string>; target: number; done: boolean | null; w: number }
export interface Owner { name: string; type: OwnerType; trust: number; goals: OwnerGoal[]; staffBudget: number }

export interface Stadium {
  name: string; cap: number; dome: boolean; turf: boolean; zone: 'cold' | 'mild' | 'warm';
  alt: number; tz: number; lat: number; lon: number;
}
export interface Facilities { train: number; med: number; anal: number; stad: number }
export interface TeamSeason { y: number; w: number; l: number; t: number; pf: number; pa: number; fin: number; po: string; coach: string }
export interface TrendPoint { w: number; pf: number; pa: number; mor: number; inj: number; chem: number }

export interface Team {
  tid: number; abbr: string; city: string; name: string; conf: 0 | 1; div: 0 | 1 | 2 | 3;
  c1: string; c2: string; stadium: Stadium; market: 1 | 2 | 3;
  hype: number; loyalty: number; passion: number; owner: Owner;
  off: OffScheme; def: DefScheme; strat: 'win' | 'balanced' | 'rebuild';
  depth: Depth; inactive: number[] | null; captains: number[]; chem: number;
  dead: Record<number, number>; roll: number; adj: number;
  ticket: number; fac: Facilities; build: { key: keyof Facilities; done: number } | null; rev: number; cash: number;
  plan: GamePlan; prac: PracticePlan; prep: Record<string, number>;
  gm: { name: string; type: GmType; shrewd: number; mem: number; hot: number };
  irUsed: number; w: number; l: number; t: number; pf: number; pa: number; streak: number; elo: number;
  lastFinish: number;
  hist: TeamSeason[]; ring: number[]; retNo: { no: number; pid: number; name: string }[];
  titles: number[];
  lostFA: { pid: number; apy: number; y: number }[];
  gotFA: { pid: number; apy: number; y: number }[];
  trend: TrendPoint[];
}

export type StaffRole = 'HC' | 'OC' | 'DC' | 'ST' | 'QB' | 'OL' | 'DL' | 'DB' | 'SC' | 'HS' | 'MD';
export interface Staff {
  id: number; name: string; role: StaffRole; tid: number; age: number;
  dev: number; call: number; sch: number; mot: number; evl: number; med: number;
  off?: OffScheme; def?: DefScheme; sal: number; since: number; pers: GmType; rep: number; real?: boolean;
}

export interface TeamBox {
  q: number[]; plays: number; ry: number; ra: number; py: number; pa: number; pc: number; sk: number; sky: number;
  int: number; fl: number; pen: number; peny: number; fd: number; td3: [number, number]; td4: [number, number]; top: number; rz: [number, number];
  fga: number; fgm: number; punts: number; fs: number; // fs = false starts
}
export interface PlayLog {
  q: number; c: number; o: 0 | 1; // offence side
  d: number; y: number; b: number; // down, distance, ball (yards from own goal of offence)
  t: string; s: [number, number]; k: string; g: number; wp: number; // text, score, kind, yards gained, home win prob
}
export interface Weather { temp: number; wind: number; cond: 'dome' | 'clear' | 'rain' | 'snow' | 'heat' | 'wind' }
export interface GameResult {
  s: [number, number]; // away, home
  ot: boolean; att: number; wx: Weather;
  box: [TeamBox, TeamBox];
  lines?: [Record<number, StatLine>, Record<number, StatLine>];
  potg?: number;
  notes: string[];
  scoring?: PlayLog[];
  log?: PlayLog[];
  inj?: { pid: number; t: string; w: number }[];
  mode: 'sim' | 'coach' | 'key';
  mind?: [number, number]; // complacent drives per side
  blown?: number; // biggest 4th-quarter lead lost by the loser
}
export type GameSlot = 'early' | 'late' | 'snf' | 'mnf' | 'tnf' | 'hol' | 'intl';
export interface Game {
  gid: number; y: number;
  wk: number; // -3..-1 preseason, 1..18 regular season, 19..22 playoffs
  h: number; a: number; slot: GameSlot; day: string; neutral?: boolean;
  wx: Weather | null; res: GameResult | null;
}

export interface DraftPick { id: number; y: number; r: number; orig: number; own: number; n?: number; pid?: number; comp?: boolean }
export interface DraftState {
  y: number;
  order: number[]; // pick ids in order
  at: number; done: boolean; board: number[];
  log: { pk: number; n: number; r: number; pid: number; tid: number; grade: string; note: string }[];
  offers: TradeOffer[];
  mock: { n: number; pid: number; tid: number }[];
  grades: Record<number, string>;
  udfa: boolean;
  auto?: boolean;
  pts: number; // scouting points left
  interviews: number;
}

export interface TradeSide { players: number[]; picks: number[] }
/** From the user's point of view: `give` leaves the user's team, `get` arrives. */
export interface TradeOffer { id: number; from: number; give: TradeSide; get: TradeSide; y: number; w: number; msg: string; until: number }

export interface News { id: number; y: number; w: number; ph: Phase; t: string; pid?: number; tid?: number; gid?: number; kind: string; big?: boolean }
export interface Tx { y: number; w: number; ph: Phase; tid: number; t: string; pid?: number; kind: string }
export interface Msg { id: number; y: number; w: number; from: string; role: string; subj: string; body: string; read: boolean; link?: string; card?: number }

export interface EventCard {
  id: number; def: string; y: number; w: number; pid?: number; pid2?: number; tid?: number;
  v: Record<string, string | number>;
  opts: { label: string; hint: string }[]; title: string; text: string; cat: string; res?: string;
}
export interface PendingChain { def: string; at: number; pid?: number; pid2?: number; v?: Record<string, string | number> }

/** gtd and bonus are fractions (0..1) of the total value. */
export interface Offer { yrs: number; apy: number; gtd: number; bonus: number; voidYrs?: number }
export interface Nego {
  pid: number; kind: 'resign' | 'extend' | 'fa' | 'udfa'; mood: number; rounds: number; ask: Offer; last: Offer | null;
  dead?: boolean; hints: string[]; y: number; msg: string;
}
export interface FaBid { pid: number; tid: number; offer: Offer; day: number }

export interface Storyline { id: string; kind: string; title: string; text: string; pid?: number; tid?: number; y: number; w: number; heat: number }
export interface Battle { pos: DepthSlot; a: number; b: number; sa: number; sb: number; log: string[]; winner?: number }

export interface Coach {
  name: string; avatar: number; rep: number; sp: number; perks: Record<string, number>; mot: number; age: number;
  rec: { w: number; l: number; t: number; pw: number; pl: number };
  titles: number; coy: number; legacy: number;
  hist: { y: number; tid: number; w: number; l: number; t: number; po: string; legacy: number }[];
  picks: { y: number; pid: number; name: string; r: number; n: number }[];
  trades: { y: number; w: number; t: string; net: number }[];
  timeline: { y: number; t: string }[];
}
export interface JobOffer { tid: number; note: string }

export type DelegKey = 'depth' | 'practice' | 'plan' | 'calls' | 'medical' | 'resign' | 'ps' | 'inactives' | 'scouting' | 'draft' | 'cuts';
export type DelegMode = 'me' | 'ask' | 'staff';

export interface Settings {
  diff: 0 | 1 | 2 | 3;
  injFreq: number; evFreq: number; // multipliers: 0, 0.5, 1, 1.5
  fog: boolean; arcade: boolean; tradeDiff: 0 | 1 | 2; capOn: boolean;
  psych: 0 | 1 | 2;
  advisor: boolean; autoPlay: boolean;
}

export type Phase = 'RESIGN' | 'COMBINE' | 'FA' | 'DRAFT' | 'OTA' | 'CAMP' | 'PRE' | 'REG' | 'PO' | 'END';

export interface Award { y: number; a: string; pid?: number; name: string; tid: number; note?: string }
export interface RecordEntry { k: string; scope: 'game' | 'season' | 'career'; v: number; name: string; pid?: number; tid?: number; y: number }
export interface Champion { y: number; w: string; l: string; score: string; mvp?: string }
export interface RetiredPlayer {
  id: number; name: string; pos: Pos; last: number; tid: number; peak: number; st: StatLine; aw: { y: number; a: string }[];
  score: number; hof?: number; col: string; dr: Player['dr']; seasons: number; no: number;
}
export interface DraftClassLog {
  y: number;
  picks: { n: number; r: number; tid: number; pid: number; name: string; pos: Pos; col: string; g: string }[];
  grades: Record<number, string>;
}
export interface History {
  champs: Champion[]; awards: Award[]; rec: RecordEntry[]; frec: Record<number, RecordEntry[]>; retired: RetiredPlayer[];
  drafts: DraftClassLog[];
  seasons: { y: number; champ: number; runner: number; mvp: string; avgPts: number; best: number }[];
  games: Game[]; // the user's games from the last seasons, with box scores
  allPro: { y: number; first: { pid: number; name: string; pos: Pos; tid: number }[]; bowl: { pid: number; name: string; pos: Pos; tid: number }[] }[];
  standings: { y: number; rows: { tid: number; w: number; l: number; t: number; pf: number; pa: number; seed: number }[] }[];
}

export interface PressState { when: 'pre' | 'post'; qs: { q: string; opts: { label: string; tone: string }[] }[]; at: number; res: string[] }
export interface SeasonReview { y: number; lines: string[]; goals: OwnerGoal[]; trust: number; verdict: string; points: number }

export interface League {
  v: number; id: string; name: string; created: number; seed: number; rng: number; tick: number;
  season: number; start: number; phase: Phase;
  week: number; // same scale as Game.wk during PRE/REG/PO
  day: number; // sub-step inside offseason phases
  user: number; fired: boolean; retired: boolean; jobs: JobOffer[];
  nextId: number; cap: number;
  players: Player[]; teams: Team[]; staff: Staff[]; games: Game[]; picks: DraftPick[];
  draft: DraftState | null;
  live: import('./sim/state').GameState | null;
  news: News[]; tx: Tx[]; inbox: Msg[]; cards: EventCard[]; evLog: Record<string, number>; chains: PendingChain[];
  mods: { k: string; v: number; until: number }[]; // temporary league/team modifiers from events (until = tick)
  offers: TradeOffer[]; nego: Record<number, Nego>; bids: FaBid[];
  stories: Storyline[]; battles: Battle[]; power: { tid: number; prev: number; score: number }[];
  hist: History; coach: Coach; set: Settings; deleg: Record<DelegKey, DelegMode>;
  ach: Record<string, number>; tut: Record<string, boolean>; scenario: string;
  flags: Record<string, number>;
  press: PressState | null; lastGid: number | null;
  review: SeasonReview | null;
  stop: string | null; // why the last simulation paused
}
