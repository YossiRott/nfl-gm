/** Every decision the user can make. Each action mutates the league; broken rules throw a RuleError with readable text. */
import type { ContractKind, DelegKey, DelegMode, DepthSlot, Facilities, GamePlan, League, Offer, Player, PlayType, Pos, PracticePlan, Settings, TradeSide } from './types';
import { t } from '../i18n/en';
import { absWeek, allOf, findP, getP, inSeason, nameOf, rosterLimit, tx, userTeam } from '../engine/league/core';
import { RuleError, activateIR, cutPlayer, elevate, placeIR, psEligible, signMinimum, toPracticeSquad } from '../engine/league/roster';
import { advance, kickoff, playUserGame, simUntil } from '../engine/league/calendar';
import { autoDepth, autoInactives, depthProblems, syncDepth } from '../engine/league/depth';
import { staffDepth, staffPlan, staffPractice } from '../engine/league/week';
import { decideBattle, leavePup, placePup } from '../engine/league/camp';
import { changePos, elevateWeek, fireStaff, hireStaffer, retireNumber, ringOfHonor, toggleCaptain } from '../engine/league/manage';
import { capSheet, contractEnd, restructure, vetMin } from '../engine/contracts/cap';
import { askPayCut, makeOffer, startNego } from '../engine/contracts/negotiate';
import { applyTag, decideOption } from '../engine/ai/freeagency';
import { cutDown, emergency, ensureCap, fillPracticeSquad, fillRoster } from '../engine/ai/roster';
import { executeTrade, priceFor, shopPlayer } from '../engine/ai/trades';
import { autoChoice, fantasyAuto, fantasyPick, fantasySim, fantasyTurn, makePick, myTurn, simDraft, simToUser, tradeUpPrice } from '../engine/draft/draft';
import { autoScout, boardOrder, interview, proDay, scoutPlayer, scoutRegion } from '../engine/draft/scouting';
import { resolveCard } from '../engine/events/engine';
import { answerPress, disciplinePlayer, openPress, talkTo, type Talk } from '../engine/events/press';
import { buildFacility, buyPerk, setTicket, takeJob } from '../engine/owner/owner';
import { decideSurgery, staffMedical } from '../engine/sim/injuries';
import { finishLive, liveAuto, liveChallenge, livePlan, liveSide, liveSim, liveSpeech, liveStep, liveTimeout, startLive } from '../engine/sim/live';
import type { Input } from '../engine/sim/game';
import type { Speech } from '../engine/sim/context/context';
import { delegPreset } from '../engine/league/create';
import { clamp } from '../engine/util';
import { sideLabel } from './views';

const mine = (lg: League, id: number): Player => {
  const p = getP(lg, id);
  if (p.tid !== lg.user) throw new RuleError(t('He is not on your team.'));
  return p;
};
const ok = (lg: League, k: DelegKey): void => void (lg.flags[`ok:${k}`] = absWeek(lg));
const num = (v: number, lo: number, hi: number): number => clamp(Number.isFinite(v) ? v : lo, lo, hi);
const LOCKED: (keyof Settings)[] = ['diff', 'fog', 'tradeDiff', 'capOn'];
export const negoKind = (lg: League, p: Player): 'resign' | 'extend' | 'fa' | 'udfa' => (p.tid === lg.user ? (contractEnd(p.ct) < lg.season ? 'resign' : 'extend') : p.exp === 0 && p.sc && !p.dr ? 'udfa' : 'fa');
/** After a trade on draft night the clock may have moved to somebody else. */
const reclock = (lg: League): void => {
  if (lg.phase === 'DRAFT' && lg.draft && !lg.draft.done && !myTurn(lg)) simToUser(lg);
};
const fantasyDone = (lg: League): void => {
  if (!lg.flags.fantasy && lg.draft?.done) kickoff(lg);
};

export const ACTIONS = {
  // ---- calendar
  advance: (lg: League) => {
    advance(lg);
  },
  step: (lg: League, target: Parameters<typeof simUntil>[1]) => {
    simUntil(lg, target, 1);
  },
  playMine: (lg: League) => playUserGame(lg)?.gid ?? null,

  // ---- roster
  cut: (lg: League, id: number, june1 = false) => cutPlayer(lg, mine(lg, id), { june1 }),
  cutMany: (lg: League, cut: number[], ps: number[]) => {
    for (const id of [...cut, ...ps]) cutPlayer(lg, mine(lg, id));
    // waived young players sign to the practice squad unless somebody claims them
    for (const id of ps) {
      const p = findP(lg, id);
      if (p && p.tid === -1 && psEligible(p) && allOf(lg, lg.user).filter((x) => x.st === 'P').length < 16) toPracticeSquad(lg, p, lg.user);
    }
  },
  autoCuts: (lg: League) => {
    const tm = userTeam(lg);
    cutDown(lg, tm, inSeason(lg) || lg.phase === 'PRE' ? 53 : rosterLimit(lg));
    if (lg.set.capOn) ensureCap(lg, tm, 0);
    syncDepth(lg, tm);
    fillPracticeSquad(lg, tm);
  },
  /** Signs minimum players for every position without a healthy starter. */
  signNeeds: (lg: League) => {
    const tm = userTeam(lg);
    emergency(lg, tm);
    fillRoster(lg, tm, 46);
    syncDepth(lg, tm);
    if (depthProblems(lg, tm).length) tm.depth = autoDepth(lg, tm);
    if (depthProblems(lg, tm).length) throw new RuleError(t('Nobody on the market can help right now. Move a player to that position on his profile.'));
  },
  /** The staff gets the team under the cap: restructures first, then cuts. Returns the new space. */
  capFix: (lg: League) => {
    const tm = userTeam(lg);
    ensureCap(lg, tm, 0);
    syncDepth(lg, tm);
    return capSheet(lg, tm.tid).space;
  },
  fillRoster: (lg: League) => {
    fillRoster(lg, userTeam(lg), inSeason(lg) ? 53 : 70);
    syncDepth(lg, userTeam(lg));
  },
  signMin: (lg: League, id: number) => {
    const p = getP(lg, id);
    if (p.tid !== -1) throw new RuleError(t('He is no longer available.'));
    if ((p.ask ?? 0) > vetMin(p.exp, lg.cap) * 1.15) throw new RuleError(t('He wants more than the minimum. Negotiate with him.'));
    signMinimum(lg, p, lg.user);
    syncDepth(lg, userTeam(lg));
  },
  toPS: (lg: League, id: number) => {
    const p = getP(lg, id);
    if (p.tid === lg.user) cutPlayer(lg, p);
    if (p.tid !== -1) throw new RuleError(t('Another team claimed him.'));
    toPracticeSquad(lg, p, lg.user);
  },
  fillPS: (lg: League) => fillPracticeSquad(lg, userTeam(lg)),
  promote: (lg: League, id: number) => {
    elevate(lg, mine(lg, id));
    syncDepth(lg, userTeam(lg));
  },
  callUp: (lg: League, id: number) => elevateWeek(lg, mine(lg, id)),
  releasePS: (lg: League, id: number) => cutPlayer(lg, mine(lg, id)),
  changePos: (lg: League, id: number, pos: Pos) => changePos(lg, mine(lg, id), pos),
  captain: (lg: League, id: number) => toggleCaptain(lg, id),
  flag: (lg: League, id: number, k: 'block' | 'untouch') => {
    const p = mine(lg, id);
    p[k] = !p[k];
    if (p[k]) p[k === 'block' ? 'untouch' : 'block'] = false;
  },
  talk: (lg: League, id: number, k: Talk) => talkTo(lg, mine(lg, id), k),
  discipline: (lg: League, id: number, how: 'fine' | 'bench' | 'talk' | 'support') => disciplinePlayer(lg, mine(lg, id), how),

  // ---- depth, practice, plan
  depth: (lg: League, slot: DepthSlot, ids: number[]) => {
    const tm = userTeam(lg);
    const own = ids.filter((id) => findP(lg, id)?.tid === tm.tid);
    tm.depth[slot] = [...own, ...tm.depth[slot].filter((x) => !own.includes(x))];
    syncDepth(lg, tm);
    ok(lg, 'depth');
  },
  autoDepth: (lg: League) => {
    const tm = userTeam(lg);
    if (lg.deleg.depth === 'me') tm.depth = autoDepth(lg, tm);
    else staffDepth(lg, tm);
    syncDepth(lg, tm);
    ok(lg, 'depth');
  },
  approve: (lg: League, k: DelegKey) => {
    const tm = userTeam(lg);
    if (k === 'practice') tm.prac = staffPractice(lg, tm);
    if (k === 'plan') tm.plan = staffPlan(lg, tm, tm.plan);
    if (k === 'depth') tm.depth = autoDepth(lg, tm);
    if (k === 'inactives') tm.inactive = null;
    ok(lg, k);
  },
  confirm: (lg: League, k: DelegKey) => ok(lg, k),
  practice: (lg: League, p: PracticePlan) => {
    userTeam(lg).prac = { days: p.days.slice(0, 3).map((d) => ({ int: num(d.int, 0, 2) as 0 | 1 | 2, focus: d.focus })), backups: num(p.backups, 0, 2) as 0 | 1 | 2 };
    ok(lg, 'practice');
  },
  plan: (lg: League, p: Partial<GamePlan>, live = false) => {
    if (live && lg.live) livePlan(lg, p);
    else {
      Object.assign(userTeam(lg).plan, p);
      ok(lg, 'plan');
    }
  },
  inactive: (lg: League, id: number) => {
    const tm = userTeam(lg);
    const l = new Set(tm.inactive ?? autoInactives(lg, tm));
    if (l.has(id)) l.delete(id);
    else l.add(id);
    tm.inactive = [...l];
    ok(lg, 'inactives');
  },
  autoInactive: (lg: League) => {
    userTeam(lg).inactive = null;
    ok(lg, 'inactives');
  },

  // ---- medical
  medPlan: (lg: League, id: number, plan: 'rest' | 'play') => {
    const p = mine(lg, id);
    if (!p.inj) return;
    p.inj.plan = plan;
    p.inj.needs = p.inj.surgery === null;
    syncDepth(lg, userTeam(lg));
  },
  surgery: (lg: League, id: number, when: 'now' | 'later') => decideSurgery(mine(lg, id), when),
  medStaff: (lg: League) => {
    for (const p of allOf(lg, lg.user)) if (p.inj?.needs) staffMedical(lg, p);
    syncDepth(lg, userTeam(lg));
  },
  ir: (lg: League, id: number) => placeIR(lg, mine(lg, id)),
  irBack: (lg: League, id: number) => activateIR(lg, mine(lg, id)),
  pup: (lg: League, id: number) => placePup(lg, mine(lg, id)),
  pupBack: (lg: League, id: number) => leavePup(lg, mine(lg, id)),

  // ---- game day
  live: (lg: League, mode: 'coach' | 'key') => startLive(lg, mode),
  liveStep: (lg: League, inp: Input) => liveStep(lg, inp),
  liveAuto: (lg: League, until: 'n' | 'drive' | 'half' | 'game', n?: number) => liveAuto(lg, until, n),
  liveTimeout: (lg: League, calm: boolean) => liveTimeout(lg, calm),
  liveChallenge: (lg: League) => liveChallenge(lg),
  liveSpeech: (lg: League, k: Speech) => liveSpeech(lg, k),
  liveSub: (lg: League, id: number, back: boolean) => {
    liveSim(lg).substitute(liveSide(lg), id, back);
  },
  liveQb: (lg: League, id: number) => {
    liveSim(lg).setQb(liveSide(lg), id);
  },
  liveHurry: (lg: League, on: boolean) => {
    liveSim(lg).gs.side[liveSide(lg)].hurry = on;
  },
  liveFinish: (lg: League) => {
    const gid = lg.live?.gid ?? lg.lastGid;
    if (lg.live) finishLive(lg);
    return gid;
  },
  pressOpen: (lg: League, when: 'pre' | 'post') => {
    openPress(lg, when);
  },
  pressAnswer: (lg: League, i: number) => answerPress(lg, i),
  pressClose: (lg: League) => {
    lg.press = null;
  },

  // ---- messages & events
  resolve: (lg: League, card: number, opt: number) => {
    const r = resolveCard(lg, card, opt);
    for (const m of lg.inbox) if (m.card === card) m.read = true;
    return r;
  },
  read: (lg: League, id: number) => {
    const m = lg.inbox.find((x) => x.id === id);
    if (m) m.read = true;
  },
  readAll: (lg: League) => {
    for (const m of lg.inbox) m.read = true;
  },

  // ---- contracts
  nego: (lg: League, id: number) => {
    const p = getP(lg, id);
    if (p.tid !== lg.user && p.tid !== -1) throw new RuleError(t('He is under contract with another team.'));
    const kind = negoKind(lg, p);
    if (kind === 'extend' && yearsLeftOf(lg, p) > 2) throw new RuleError(t('His contract still runs for {n} years. Agents talk about extensions in the last two.', { n: yearsLeftOf(lg, p) }));
    startNego(lg, p, kind);
  },
  offer: (lg: League, id: number, o: Offer) => {
    const r = makeOffer(lg, getP(lg, id), o);
    syncDepth(lg, userTeam(lg));
    return r;
  },
  withdraw: (lg: League, id: number) => {
    lg.bids = lg.bids.filter((b) => !(b.pid === id && b.tid === lg.user));
  },
  restructure: (lg: League, id: number) => {
    const p = mine(lg, id);
    if (!p.ct) throw new RuleError(t('He has no contract.'));
    const g = restructure(p.ct, lg.season, vetMin(p.exp, lg.cap));
    if (g <= 0) throw new RuleError(t('There is nothing left to restructure.'));
    tx(lg, lg.user, 'contract', '{t} restructured the contract of {n}', { t: userTeam(lg).abbr, n: nameOf(p) }, p.id);
    return g;
  },
  payCut: (lg: League, id: number, share: number) => {
    const p = mine(lg, id);
    if (lg.flags[`pc${id}`] === lg.season) throw new RuleError(t('You already asked him this season.'));
    lg.flags[`pc${id}`] = lg.season;
    return askPayCut(lg, p, share);
  },
  tag: (lg: League, id: number, kind: Extract<ContractKind, 'tag' | 'ttag'>) => applyTag(lg, mine(lg, id), kind),
  option5: (lg: League, id: number, take: boolean) => decideOption(lg, mine(lg, id), take),

  // ---- trades
  trade: (lg: League, ai: number, give: TradeSide, get: TradeSide) => {
    executeTrade(lg, ai, give, get);
    lg.offers = lg.offers.filter((o) => ![...o.give.players, ...o.get.players].some((x) => give.players.includes(x) || get.players.includes(x)));
    syncDepth(lg, userTeam(lg));
    syncDepth(lg, lg.teams[ai]);
    reclock(lg);
  },
  offerAnswer: (lg: League, id: number, yes: boolean) => {
    const list = lg.offers.some((o) => o.id === id) ? lg.offers : (lg.draft?.offers ?? []);
    const o = list.find((x) => x.id === id);
    if (!o) throw new RuleError(t('That offer is gone.'));
    if (yes) {
      executeTrade(lg, o.from, o.give, o.get);
      syncDepth(lg, userTeam(lg));
      syncDepth(lg, lg.teams[o.from]);
    }
    lg.offers = lg.offers.filter((x) => x.id !== id && !(yes && [...x.give.players, ...x.get.players].some((y) => [...o.give.players, ...o.get.players].includes(y))));
    if (lg.draft) lg.draft.offers = lg.draft.offers.filter((x) => x.id !== id && !yes);
    if (yes) reclock(lg);
  },
  shop: (lg: League, id: number) => shopPlayer(lg, id).map((o) => ({ ...o, ...sideLabel(lg, o.get) })),
  price: (lg: League, id: number) => {
    const s = priceFor(lg, id);
    return s ? { side: s, ...sideLabel(lg, s) } : null;
  },
  tradeUp: (lg: League, pick: number) => {
    const s = tradeUpPrice(lg, pick);
    return s ? { side: s, ...sideLabel(lg, s) } : null;
  },

  // ---- draft
  scout: (lg: League, id: number) => scoutPlayer(lg, id),
  scoutRegion: (lg: League, r: string) => scoutRegion(lg, r),
  proDay: (lg: League, id: number) => proDay(lg, id),
  interview: (lg: League, id: number) => interview(lg, id),
  autoScout: (lg: League) => autoScout(lg, 1),
  board: (lg: League, ids: number[]) => {
    if (lg.draft) lg.draft.board = ids;
  },
  boardToggle: (lg: League, id: number) => {
    const d = lg.draft;
    if (d) d.board = d.board.includes(id) ? d.board.filter((x) => x !== id) : [...d.board, id];
  },
  boardAuto: (lg: League) => {
    if (lg.draft) lg.draft.board = boardOrder(lg).slice(0, 60);
  },
  draftSim: (lg: League, how: 'user' | 'all') => {
    if (how === 'all') simDraft(lg);
    else simToUser(lg);
  },
  draftPick: (lg: League, id: number) => {
    if (!myTurn(lg)) throw new RuleError(t('It is not your pick.'));
    const pid = id || autoChoice(lg).id;
    if (getP(lg, pid).tid !== -2) throw new RuleError(t('He is already gone.'));
    makePick(lg, pid);
    const l = lg.draft!.log[lg.draft!.log.length - 1];
    return { grade: l.grade, note: l.note, name: nameOf(getP(lg, pid)) };
  },
  fantasyPick: (lg: League, id: number) => {
    if (fantasyTurn(lg) !== lg.user) throw new RuleError(t('It is not your pick.'));
    fantasyPick(lg, id || fantasyAuto(lg).id);
    if (lg.flags.fantasy) fantasySim(lg, true);
    fantasyDone(lg);
  },
  fantasySim: (lg: League, all: boolean) => {
    fantasySim(lg, !all);
    fantasyDone(lg);
  },

  // ---- camp
  ota: (lg: League, i: number) => {
    lg.flags.ota = num(i, 0, 5);
    lg.flags.otaY = lg.season;
  },
  battle: (lg: League, i: number, pid: number) => decideBattle(lg, i, pid),

  // ---- office
  hire: (lg: League, id: number) => hireStaffer(lg, id),
  fire: (lg: League, id: number) => fireStaff(lg, id),
  build: (lg: League, k: keyof Facilities) => buildFacility(lg, k),
  ticket: (lg: League, v: number) => setTicket(lg, v),
  perk: (lg: League, k: string) => buyPerk(lg, k),
  job: (lg: League, tid: number) => takeJob(lg, tid),
  retire: (lg: League) => {
    lg.retired = true;
    lg.live = null;
  },
  unretire: (lg: League) => {
    lg.retired = false;
  },
  ring: (lg: League, id: number) => ringOfHonor(lg, id),
  retireNo: (lg: League, id: number) => retireNumber(lg, id),

  // ---- settings
  settings: (lg: League, s: Partial<Settings>) => {
    const legend = lg.set.diff === 3;
    for (const k of LOCKED) if (legend && k in s && s[k] !== lg.set[k]) throw new RuleError(t('This setting is locked on Legend.'));
    Object.assign(lg.set, s);
  },
  deleg: (lg: League, k: DelegKey, m: DelegMode) => {
    lg.deleg[k] = m;
  },
  delegPreset: (lg: League, p: 'recommended' | 'all' | 'none') => {
    lg.deleg = delegPreset(p);
  },
  tut: (lg: League, k: string, v = true) => {
    lg.tut[k] = v;
  },
  rename: (lg: League, name: string) => {
    lg.name = name.slice(0, 40);
  },
};
const yearsLeftOf = (lg: League, p: Player): number => Math.max(0, contractEnd(p.ct) - lg.season + 1);
export type Actions = typeof ACTIONS;
export type ActionName = keyof Actions;
export type { PlayType };
