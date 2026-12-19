/** Screen registry. Every screen is its own chunk; all chunks are precached. */
import { type ComponentType, type LazyExoticComponent, lazy } from 'react';

export type Tab = 'home' | 'team' | 'game' | 'league' | 'office';
export interface ScreenProps { a: string; b: string }
interface Route { tab: Tab; title: string; c: LazyExoticComponent<ComponentType<ScreenProps>>; root?: boolean; help?: string; bare?: boolean }
type Mod = Record<string, ComponentType<ScreenProps>>;
const load = (f: () => Promise<unknown>, k: string): LazyExoticComponent<ComponentType<ScreenProps>> => lazy(async () => ({ default: ((await f()) as Mod)[k] }));
const home = (k: string) => load(() => import('./screens/home'), k);
const team = (k: string) => load(() => import('./screens/team'), k);
const player = (k: string) => load(() => import('./screens/player'), k);
const depth = (k: string) => load(() => import('./screens/depth'), k);
const game = (k: string) => load(() => import('./screens/game'), k);
const live = (k: string) => load(() => import('./screens/live'), k);
const result = (k: string) => load(() => import('./screens/result'), k);
const league = (k: string) => load(() => import('./screens/league'), k);
const hist = (k: string) => load(() => import('./screens/history'), k);
const money = (k: string) => load(() => import('./screens/money'), k);
const trade = (k: string) => load(() => import('./screens/trades'), k);
const draft = (k: string) => load(() => import('./screens/draft'), k);
const office = (k: string) => load(() => import('./screens/office'), k);
const system = (k: string) => load(() => import('./screens/system'), k);

export const ROUTES: Record<string, Route> = {
  '': { tab: 'home', title: 'Home', c: home('Home'), root: true },
  inbox: { tab: 'home', title: 'Inbox', c: home('Inbox') },
  events: { tab: 'home', title: 'Decisions', c: home('Events') },
  stories: { tab: 'home', title: 'Storylines', c: home('Stories') },
  guide: { tab: 'home', title: 'First season guide', c: home('Guide') },
  team: { tab: 'team', title: 'Team', c: team('TeamHub'), root: true },
  roster: { tab: 'team', title: 'Roster', c: team('Roster'), help: 'ovr' },
  injuries: { tab: 'team', title: 'Injuries', c: team('Injuries'), help: 'ir' },
  'practice-squad': { tab: 'team', title: 'Practice squad', c: team('PracticeSquad'), help: 'ps' },
  captains: { tab: 'team', title: 'Captains', c: team('Captains'), help: 'captains' },
  chemistry: { tab: 'team', title: 'Chemistry', c: team('Chemistry'), help: 'chemistry' },
  inactives: { tab: 'team', title: 'Inactives', c: team('Inactives'), help: 'inactives' },
  cuts: { tab: 'team', title: 'Roster cuts', c: team('Cuts'), help: 'dead' },
  camp: { tab: 'team', title: 'Camp and OTAs', c: team('Camp'), help: 'battles' },
  trends: { tab: 'team', title: 'Season trends', c: team('Trends'), help: 'trend' },
  player: { tab: 'team', title: 'Player', c: player('PlayerScreen'), help: 'ovr' },
  compare: { tab: 'team', title: 'Compare players', c: player('Compare') },
  depth: { tab: 'team', title: 'Depth chart', c: depth('DepthChart'), help: 'depth' },
  game: { tab: 'game', title: 'Game', c: game('GameHub'), root: true },
  scouting: { tab: 'game', title: 'Scouting report', c: game('Scouting') },
  practice: { tab: 'game', title: 'Practice plan', c: game('Practice'), help: 'practice' },
  plan: { tab: 'game', title: 'Game plan', c: game('PlanScreen'), help: 'plan' },
  press: { tab: 'game', title: 'Press conference', c: game('Press') },
  live: { tab: 'game', title: 'Live game', c: live('Live'), bare: true },
  result: { tab: 'game', title: 'Game report', c: result('Result') },
  league: { tab: 'league', title: 'League', c: league('LeagueHub'), root: true },
  standings: { tab: 'league', title: 'Standings', c: league('Standings'), help: 'seeds' },
  schedule: { tab: 'league', title: 'Schedule', c: league('Schedule') },
  leaders: { tab: 'league', title: 'Stat leaders', c: league('Leaders') },
  'team-stats': { tab: 'league', title: 'Team stats', c: league('TeamStats') },
  power: { tab: 'league', title: 'Power rankings', c: league('Power'), help: 'power' },
  teams: { tab: 'league', title: 'Teams', c: league('Teams') },
  club: { tab: 'league', title: 'Team profile', c: league('Club'), help: 'strat' },
  news: { tab: 'league', title: 'News', c: league('NewsScreen') },
  transactions: { tab: 'league', title: 'Transactions', c: league('Transactions') },
  history: { tab: 'league', title: 'History', c: hist('History') },
  records: { tab: 'league', title: 'Record book', c: hist('Records') },
  awards: { tab: 'league', title: 'Awards', c: hist('Awards') },
  hof: { tab: 'league', title: 'Hall of Fame', c: hist('Hof') },
  legacy: { tab: 'league', title: 'Franchise legacy', c: hist('Legacy') },
  office: { tab: 'office', title: 'Office', c: office('OfficeHub'), root: true },
  cap: { tab: 'office', title: 'Salary cap', c: money('Cap'), help: 'cap' },
  contracts: { tab: 'office', title: 'Contracts', c: money('Contracts'), help: 'tag' },
  nego: { tab: 'office', title: 'Negotiation', c: money('NegoScreen'), help: 'gtd' },
  'free-agents': { tab: 'office', title: 'Free agents', c: money('FreeAgents') },
  trades: { tab: 'office', title: 'Trade center', c: trade('TradeCenter'), help: 'trades' },
  'trade-offers': { tab: 'office', title: 'Trade offers', c: trade('Offers'), help: 'trades' },
  finder: { tab: 'office', title: 'Trade finder', c: trade('Finder'), help: 'trades' },
  draft: { tab: 'office', title: 'Draft', c: draft('Draft'), help: 'scouting' },
  fantasy: { tab: 'office', title: 'Fantasy draft', c: draft('Fantasy') },
  staff: { tab: 'office', title: 'Staff', c: office('StaffScreen'), help: 'staff' },
  owner: { tab: 'office', title: 'Owner', c: office('OwnerScreen'), help: 'trust' },
  business: { tab: 'office', title: 'Business', c: office('Business'), help: 'facilities' },
  coach: { tab: 'office', title: 'Coach profile', c: office('CoachScreen'), help: 'perks' },
  achievements: { tab: 'office', title: 'Achievements', c: office('Achievements') },
  'season-review': { tab: 'office', title: 'Season review', c: office('Review') },
  'career-end': { tab: 'office', title: 'Your next step', c: office('CareerEnd') },
  delegation: { tab: 'office', title: 'Delegation', c: system('Delegation'), help: 'deleg' },
  saves: { tab: 'office', title: 'Saves', c: system('Saves') },
  settings: { tab: 'office', title: 'Settings', c: system('SettingsScreen') },
};
/** Screens that work without an open career. */
export const OPEN = new Set(['saves', 'settings']);
