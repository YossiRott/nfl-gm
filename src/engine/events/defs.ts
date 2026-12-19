/** Event catalogue (70+ events). Pure data; effects are executed by engine.ts. */
import type { League, Player } from '../types';
import { weighted } from '../rng';
import { clamp } from '../util';
import { findP, nameOf, staffOf, statsIn, teamName, userTeam } from '../league/core';
import { apyOf, contractEnd, marketApy } from '../contracts/cap';
import { money } from '../util';
import { nextOpponent } from '../league/week';
import { isRival } from '../league/rivals';
import { POS } from '../players/positions';
import type { Choice, EventDef, Pair } from './types';

const act = (r: Player[]): Player[] => r.filter((p) => p.st === 'A');
const choose = (lg: League, l: Player[], w: (p: Player) => number): Pair | null => {
  const c = l.filter((p) => w(p) > 0);
  return c.length ? { p: weighted(lg, c, w) } : null;
};
/** Low discipline makes trouble many times more likely. */
const wild = (p: Player): number => Math.pow(clamp(92 - p.r.dis, 2, 70) / 25, 2.2) * (p.r.dis > 78 ? 0.2 : 1);
const troubled = (lg: League, r: Player[]): Pair | null => choose(lg, act(r), wild);
const star = (min: number) => (lg: League, r: Player[]): Pair | null => choose(lg, act(r), (p) => (p.ovr >= min ? p.ovr - min + 1 : 0));
const starter = (lg: League): Set<number> => new Set(Object.entries(userTeam(lg).depth).flatMap(([s, l]) => l.slice(0, s === 'WR' || s === 'LB' ? 3 : ['DE', 'DT', 'CB'].includes(s) ? 2 : 1)));
const pair = (lg: League, l: Player[], w: (p: Player) => number, w2: (a: Player, b: Player) => number): Pair | null => {
  const a = choose(lg, l, w);
  if (!a) return null;
  const b = choose(lg, l.filter((x) => x !== a.p), (x) => w2(a.p, x));
  return b ? { p: a.p, p2: b.p } : null;
};
const lead = (lg: League): number => {
  const c = userTeam(lg).captains.map((id) => findP(lg, id)).filter((p): p is Player => !!p);
  return c.length ? c.reduce((s, p) => s + p.per.lead, 0) / c.length : 40;
};
const rec = (lg: League): string => `${userTeam(lg).w}-${userTeam(lg).l}${userTeam(lg).t ? `-${userTeam(lg).t}` : ''}`;
const games = (lg: League): number => userTeam(lg).w + userTeam(lg).l + userTeam(lg).t;
const losing = (lg: League): boolean => games(lg) >= 4 && userTeam(lg).l > userTeam(lg).w + 1;
const winning = (lg: League): boolean => games(lg) >= 4 && userTeam(lg).w > userTeam(lg).l + 1;
const underpaid = (lg: League, p: Player): number => (p.ct && p.ct.kind !== 'ps' ? marketApy(lg, p) / Math.max(800, apyOf(p.ct)) : 0);
const homeNext = (lg: League): boolean => lg.games.some((g) => g.wk === lg.week && g.h === lg.user && !g.res && !g.neutral);
const opp = (lg: League): string => {
  const o = nextOpponent(lg, lg.user);
  return o ? teamName(o) : 'opponent';
};

const DISCIPLINE: Choice[] = [
  { label: 'Suspend him for a game', hint: 'Sends a message, he will be angry', res: 'You sit him down for a game. The veterans nod in approval.', fx: [['bench', 1], ['mor', -10], ['per', 'coach', 1], ['attr', 'dis', 3], ['chem', 2], ['trust', 1]] },
  { label: 'Fine him and move on', hint: 'Balanced', res: 'He pays the fine and apologises to the team.', fx: [['mor', -5], ['attr', 'dis', 1]] },
  { label: 'Handle it privately', hint: 'Keeps him happy, some will call it weak', out: [
    { w: 0.6, text: 'He appreciates the trust and promises to change.', fx: [['mor', 5], ['attr', 'dis', 2]] },
    { w: 0.4, text: 'Word gets out. Some teammates feel he gets special treatment.', fx: [['mor', 4], ['chem', -3], ['trust', -1]] },
  ] },
];

export const EVENTS: EventDef[] = [
  // ------------------------------------------------------------- off the field
  {
    id: 'arrest', cat: 'offfield', cool: 30, ph: 'any', w: 0.55, title: '{n} arrested', text: '{p} {n} was arrested overnight after an incident outside a bar. The league office has opened an investigation.', who: troubled,
    choices: [
      { label: 'Stand by him', hint: 'He will remember it, the owner may not like it', res: 'You back your player in public while the lawyers do their work.', fx: [['mor', 10], ['trust', -4], ['hype', -3], ['prep', -10], ['chain', 'league_ruling', 2, 0.8]] },
      { label: 'Suspend him until the facts are clear', hint: 'Safe choice for the club', res: 'He is sent home. The owner thanks you for acting quickly.', fx: [['bench', 2], ['mor', -14], ['trust', 2], ['prep', -10], ['chain', 'league_ruling', 2, 0.6]] },
      { label: 'Release him', hint: 'Dead money counts, the message is clear', res: 'He is gone by noon.', fx: [['cut'], ['trust', 1], ['chem', -2]] },
    ],
  },
  {
    id: 'league_ruling', cat: 'league', cool: 10, ph: 'any', w: 0, chainOnly: true, title: 'League ruling on {n}', text: 'The league has finished its investigation of {n}. The commissioner asks whether the club will make a statement.',
    choices: [
      { label: 'Accept the ruling', hint: 'The suspension stands', out: [{ w: 0.7, text: 'He is suspended for violating the conduct policy.', fx: [['susp', 2, 6], ['mor', -6]] }, { w: 0.3, text: 'No charges were filed. He is cleared with a warning.', fx: [['mor', 6]] }] },
      { label: 'Support an appeal', hint: 'May shorten the ban, costs some goodwill', out: [{ w: 0.45, text: 'The appeal works: the ban is reduced.', fx: [['susp', 1, 2], ['mor', 8]] }, { w: 0.35, text: 'The appeal fails and the league is annoyed.', fx: [['susp', 4, 7], ['trust', -2]] }, { w: 0.2, text: 'He is cleared on appeal.', fx: [['mor', 12]] }] },
    ],
  },
  { id: 'nightclub', cat: 'offfield', cool: 12, ph: 'any', w: 1.1, title: 'Late night before practice', text: 'Photos of {n} in a nightclub at 3 a.m. are all over social media. Practice started at 8.', who: troubled, choices: DISCIPLINE },
  {
    id: 'rant', cat: 'offfield', cool: 14, ph: 'any', w: 1, title: 'Social-media rant', text: '{n} went online after midnight and complained about how the team is run. "Some people here have no clue," he wrote.', who: (lg, r) => choose(lg, act(r), (p) => Math.max(0, p.per.ego - 48) * (p.mor < 65 ? 2.2 : 0.6) * (p.per.media < 55 ? 1.5 : 0.7)),
    choices: [
      { label: 'Call him in for a talk', hint: 'Works better with coachable players', out: [{ w: 0.65, text: 'He deletes the post and apologises.', fx: [['mor', 2], ['chem', 1]] }, { w: 0.35, text: 'The talk turns into an argument.', fx: [['mor', -6], ['chem', -2]] }] },
      { label: 'Fine him', hint: 'Order first', res: 'He takes the post down, but he is not happy.', fx: [['mor', -8], ['trust', 1], ['attr', 'dis', 1]] },
      { label: 'Laugh it off in public', hint: 'The fans may enjoy it', res: 'You joke about it at the podium. The story dies in a day.', fx: [['hype', 2], ['mor', 3], ['chem', -2]] },
    ],
  },
  {
    id: 'ped', cat: 'offfield', cool: 40, ph: 'any', w: 0.35, title: 'Positive test: {n}', text: '{n} tested positive for a banned substance. The suspension is automatic.', who: (lg, r) => choose(lg, act(r), (p) => wild(p) + 0.3),
    choices: [
      { label: 'Publicly condemn it', hint: 'Protects the club', res: 'The statement is short and cold.', fx: [['susp', 4, 6], ['mor', -12], ['prep', -14], ['trust', 1]] },
      { label: 'Call it an honest mistake', hint: 'Protects the player', res: 'You tell reporters that a supplement was contaminated. Few believe it.', fx: [['susp', 4, 6], ['mor', 4], ['prep', -8], ['hype', -2], ['rep', -1]] },
    ],
  },
  { id: 'curfew', cat: 'offfield', cool: 10, ph: 'season', w: 1.1, title: '{n} missed the team meeting', text: '{n} did not show up for this morning\'s meeting. He says his phone died.', who: troubled, choices: DISCIPLINE },
  {
    id: 'crash', cat: 'offfield', cool: 60, ph: 'any', w: 0.18, title: 'Car accident', text: '{n} was in a car accident on the way home. He is awake and stable, but doctors want to keep him for tests.', who: (lg, r) => choose(lg, act(r), () => 1),
    choices: [
      { label: 'Visit him in hospital', hint: 'Players notice who shows up', res: 'You sit with his family until midnight. He will be out for a while but he will recover.', fx: [['inj', 'Bruised ribs', 3, 7], ['mor', 10], ['team', 1], ['chem', 2]] },
      { label: 'Send the medical staff', hint: 'Best possible care', res: 'The doctors shorten his recovery.', fx: [['inj', 'Bruised ribs', 2, 5], ['mor', 2]] },
    ],
  },
  {
    id: 'family', cat: 'offfield', cool: 16, ph: 'season', w: 0.6, title: 'Family emergency', text: '{n} asks to leave the team for a family emergency. He could miss this week\'s game.', who: star(70),
    choices: [
      { label: 'Go home, family first', hint: 'Misses the next game', res: 'He thanks you with tears in his eyes.', fx: [['leave', 1], ['mor', 14], ['team', 1], ['per', 'loy', 5]] },
      { label: 'Ask him to play and leave after', hint: 'You keep him for Sunday', res: 'He plays, but his mind is elsewhere and the room noticed.', fx: [['mor', -14], ['chem', -3], ['rep', -1]] },
    ],
  },
  {
    id: 'charity', cat: 'offfield', cool: 14, ph: 'any', w: 0.9, title: '{n} gives back', text: '{n} opened a youth center in his neighbourhood with his own money.', who: (lg, r) => choose(lg, act(r), (p) => Math.max(0, p.rep - 45)),
    choices: [
      { label: 'Bring the whole team to the opening', hint: 'Chemistry up, a little less rest', res: 'A great afternoon. The kids will talk about it for years.', fx: [['mor', 6], ['chem', 3], ['hype', 3], ['prep', 6], ['fat', 2]] },
      { label: 'Donate from the club budget', hint: 'Costs money, the owner likes the headlines', res: 'The club doubles his donation.', fx: [['cash', -1500], ['mor', 5], ['hype', 4], ['trust', 1], ['prep', 5]] },
      { label: 'Congratulate him', hint: 'Simple and kind', res: 'He appreciates the note.', fx: [['mor', 3], ['hype', 1], ['prep', 4]] },
    ],
  },
  {
    id: 'gambling', cat: 'offfield', cool: 60, ph: 'any', w: 0.14, title: 'Gambling probe', text: 'The league believes that {n} placed bets from the team facility. Not on football, but it is still forbidden.', who: troubled,
    choices: [
      { label: 'Cooperate fully', hint: 'Shorter ban likely', res: 'The league credits the club for being open.', fx: [['susp', 2, 4], ['mor', -8], ['prep', -8], ['trust', 1]] },
      { label: 'Let his agent handle it', hint: 'Stay out of it', out: [{ w: 0.5, text: 'The case collapses for lack of evidence.', fx: [['prep', -3]] }, { w: 0.5, text: 'The league makes an example of him.', fx: [['susp', 5, 8], ['prep', -10]] }] },
    ],
  },
  {
    id: 'podcast', cat: 'offfield', cool: 16, ph: 'any', w: 0.7, title: 'Podcast trouble', text: '{n} told a funny but embarrassing story about you on a podcast.', who: (lg, r) => choose(lg, act(r), (p) => Math.max(0, 70 - p.per.media)),
    choices: [
      { label: 'Go on the show yourself', hint: 'Fans love it', res: 'The clip of you laughing about it gets millions of views.', fx: [['hype', 5], ['mor', 4], ['chem', 2]] },
      { label: 'Ask him to keep things inside', hint: 'Quiet and firm', res: 'He understands.', fx: [['mor', -2], ['attr', 'dis', 1]] },
    ],
  },
  {
    id: 'newborn', cat: 'offfield', cool: 20, ph: 'season', w: 0.5, title: 'A baby is on the way', text: 'The wife of {n} could give birth on game day. He asks what to do.', who: star(68),
    choices: [
      { label: 'Be there for the birth', hint: 'He may miss the game', out: [{ w: 0.5, text: 'The baby arrives on Friday. He plays on Sunday with a huge smile.', fx: [['mor', 15]] }, { w: 0.5, text: 'He misses the game and returns a proud father.', fx: [['leave', 1], ['mor', 14]] }] },
      { label: 'The team needs you', hint: 'He plays', res: 'He plays, and misses the moment.', fx: [['mor', -16], ['friends', -4]] },
    ],
  },
  {
    id: 'robbed', cat: 'offfield', cool: 40, ph: 'any', w: 0.25, title: 'Burglary', text: 'The house of {n} was broken into during practice. Nobody was hurt, but his family is shaken.', who: star(76),
    choices: [
      { label: 'Pay for security', hint: 'Costs a little', res: 'His family feels safe again.', fx: [['cash', -400], ['mor', 8], ['per', 'loy', 3]] },
      { label: 'Give him two days off', hint: 'Less practice', res: 'He returns with a clear head.', fx: [['mor', 5], ['fit', -1]] },
    ],
  },
  // ------------------------------------------------------------- contracts & ego
  {
    id: 'holdout', cat: 'contract', cool: 40, ph: ['OTA', 'CAMP'], w: 1.8, title: '{n} will not report', text: '{p} {n} is holding out. He earns {apy} a year and believes he is worth {mkt}.', who: (lg, r) => choose(lg, act(r), (p) => (p.ovr >= 80 && underpaid(lg, p) > 1.5 && p.exp >= 2 && !p.holdout ? (p.per.ego / 50) * underpaid(lg, p) : 0)),
    choices: [
      { label: 'Open contract talks', hint: 'He comes in and expects an extension soon', res: 'He reports the next morning. Now deliver.', fx: [['mor', 6], ['promise', 'contract', 8], ['deal']] },
      { label: 'Give him a raise for this season', hint: 'Cap hit now', res: 'A bigger check settles it for now.', fx: [['raise', 0.35], ['mor', 10]] },
      { label: 'Fine him every day', hint: 'A test of nerves', out: [{ w: 0.5, text: 'After ten days he gives in and reports.', fx: [['mor', -12]] }, { w: 0.5, text: 'He stays away and demands a trade.', fx: [['hold', 1], ['mor', -18], ['req', 1], ['chain', 'holdout_end', 4, 1]] }] },
    ],
  },
  {
    id: 'holdout_end', cat: 'contract', cool: 5, ph: 'any', w: 0, chainOnly: true, title: '{n} is ready to talk', text: 'Missed paychecks hurt. The agent of {n} calls and offers a compromise.',
    choices: [
      { label: 'Accept: a modest raise', hint: 'He plays this week', res: 'He is back in the building.', fx: [['hold', 0], ['raise', 0.2], ['mor', 10], ['req', 0]] },
      { label: 'No deal, come back or stay home', hint: 'He comes back angry', res: 'He returns without a word.', fx: [['hold', 0], ['mor', -8]] },
    ],
  },
  {
    id: 'holdin', cat: 'contract', cool: 40, ph: ['CAMP'], w: 1.2, title: 'Hold-in', text: '{n} is at camp but will not practice until his contract is sorted out.', who: (lg, r) => choose(lg, act(r), (p) => (p.ovr >= 77 && underpaid(lg, p) > 1.3 ? p.per.ego / 50 : 0)),
    choices: [
      { label: 'Promise talks before mid-season', hint: 'You must keep the promise', res: 'He puts his helmet on.', fx: [['promise', 'contract', 10], ['mor', 5], ['deal']] },
      { label: 'Let him watch', hint: 'He loses rhythm', res: 'He watches for two weeks and then joins practice.', fx: [['fit', -6], ['mor', -5]] },
    ],
  },
  {
    id: 'trade_request', cat: 'contract', cool: 24, ph: 'any', w: 1.3, title: '{n} wants out', text: '{n} has asked for a trade. "I need a fresh start," his agent says.', who: (lg, r) => choose(lg, act(r), (p) => (p.ovr >= 74 && p.mor < 48 && !p.tradeReq ? (60 - p.mor) * (p.per.ego / 50) * (1.4 - p.per.loy / 100) : 0)),
    choices: [
      { label: 'Promise him a bigger role', hint: 'You must start him within 3 weeks', res: 'He agrees to wait and see.', fx: [['promise', 'play', 3], ['mor', 12]] },
      { label: 'Put him on the trade block', hint: 'Offers will come', res: 'He thanks you for being honest.', fx: [['req', 1], ['block'], ['mor', 6]] },
      { label: 'Refuse', hint: 'He stays, unhappy', res: 'He storms out of the office.', fx: [['req', 1], ['mor', -10], ['chem', -2]] },
    ],
  },
  {
    id: 'top_pay', cat: 'contract', cool: 30, ph: 'any', w: 0.9, title: '{n} wants top money', text: '{n} tells a TV crew that he should be the best-paid {p} in the league.', who: (lg, r) => choose(lg, act(r), (p) => (p.ovr >= 86 && underpaid(lg, p) > 1.1 ? p.per.ego : 0)),
    choices: [
      { label: 'Agree in public, talk soon', hint: 'Raises the bar for negotiations', res: 'He smiles. His agent is already typing.', fx: [['mor', 8], ['promise', 'contract', 12], ['deal']] },
      { label: 'Say that pay follows titles', hint: 'The room respects it, he does not', res: 'Teammates chuckle. He does not.', fx: [['mor', -7], ['chem', 2], ['trust', 1]] },
      { label: 'No comment', hint: 'Neutral', res: 'The story fades.', fx: [['mor', -2]] },
    ],
  },
  {
    id: 'role', cat: 'contract', cool: 14, ph: 'season', w: 1.4, title: '{n} wants to play more', text: '{n} knocks on your door. "I did not come here to watch," he says.', who: (lg, r) => { const s = starter(lg); return choose(lg, act(r), (p) => (!s.has(p.id) && !p.inj && !p.susp && p.ovr >= 72 ? (p.ovr - 70) * (p.per.ego / 45) : 0)); },
    choices: [
      { label: 'Promise him a starting spot', hint: 'Keep it within 2 weeks or lose him', res: 'He leaves with a bounce in his step.', fx: [['promise', 'play', 2], ['mor', 12]] },
      { label: 'Tell him to earn it in practice', hint: 'Depends on his work ethic', out: [{ w: 0.55, text: 'He answers with the best week of practice in his life.', fx: [['ovr', 0.6], ['mor', 2]] }, { w: 0.45, text: 'He sulks.', fx: [['mor', -8]] }] },
      { label: 'Be honest: not this year', hint: 'Clear, but it hurts', res: 'He nods. At least he knows.', fx: [['mor', -6], ['per', 'coach', 1]] },
    ],
  },
  {
    id: 'leak', cat: 'contract', cool: 20, ph: 'any', w: 0.7, title: 'Contract talks leaked', text: 'The agent of {n} has leaked your last offer to the press. Fans call it an insult.', who: (lg, r) => choose(lg, act(r), (p) => (p.ovr >= 78 && contractEnd(p.ct) <= lg.season + 1 ? p.ovr - 70 : 0)),
    choices: [
      { label: 'Stay calm and keep talking', hint: 'Professional', res: 'The noise passes.', fx: [['hype', -2], ['rep', 1]] },
      { label: 'Leak your side of the story', hint: 'Win the news cycle, lose trust', res: 'The fans side with you. The agent does not.', fx: [['hype', 2], ['mor', -9]] },
    ],
  },
  {
    id: 'paycut_refuse', cat: 'contract', cool: 30, ph: ['RESIGN', 'COMBINE', 'FA', 'DRAFT', 'OTA'], w: 0.8, title: 'Veteran under pressure', text: 'The front office asked {n} to take less money. He feels disrespected after {x} years in the league.', who: (lg, r) => choose(lg, act(r), (p) => (p.exp >= 7 && apyOf(p.ct) > 8000 && underpaid(lg, p) < 0.8 ? 1 : 0)),
    choices: [
      { label: 'Apologise and keep his deal', hint: 'Morale first', res: 'He appreciates the respect.', fx: [['mor', 8], ['chem', 2]] },
      { label: 'Insist', hint: 'He may accept or ask to leave', out: [{ w: 0.5, text: 'He accepts a smaller check to stay with his friends.', fx: [['raise', -0.25], ['mor', -8]] }, { w: 0.5, text: 'He wants a trade.', fx: [['req', 1], ['mor', -14]] }] },
    ],
  },
  {
    id: 'rookie_raise', cat: 'contract', cool: 30, ph: ['RESIGN', 'COMBINE', 'FA', 'DRAFT', 'OTA', 'CAMP'], w: 0.9, title: 'Breakout wants a raise', text: '{n} outplayed his rookie contract. His agent wants to renegotiate early.', who: (lg, r) => choose(lg, act(r), (p) => (p.ct?.kind === 'rookie' && p.ovr >= 80 && p.exp >= 1 ? p.ovr - 78 : 0)),
    choices: [
      { label: 'Add a bonus for next season', hint: 'Cap cost now, loyalty later', res: 'He will remember that you paid early.', fx: [['raise', 0.5], ['mor', 12], ['per', 'loy', 6]] },
      { label: 'Not before year three', hint: 'The rules are the rules', res: 'He understands, his agent does not.', fx: [['mor', -5]] },
    ],
  },
  {
    id: 'endorsement', cat: 'contract', cool: 20, ph: 'any', w: 0.6, title: 'Big endorsement', text: '{n} got a huge shoe deal. The shoot would take two days this week.', who: star(82),
    choices: [
      { label: 'Let him go', hint: 'Hype up, a bit less preparation', res: 'The commercial is everywhere.', fx: [['mor', 6], ['hype', 4], ['fit', -2]] },
      { label: 'After the season', hint: 'Football first', res: 'He grumbles but shows up to every meeting.', fx: [['mor', -4], ['chem', 1]] },
    ],
  },
  {
    id: 'agent_change', cat: 'contract', cool: 30, ph: 'any', w: 0.4, title: 'New agent', text: '{n} fired his agent and hired the toughest negotiator in the business.', who: (lg, r) => choose(lg, act(r), (p) => (p.ovr >= 76 && contractEnd(p.ct) <= lg.season + 1 ? 1 : 0)),
    choices: [
      { label: 'Invite both to dinner', hint: 'Build a relationship', res: 'Dinner goes well. Talks will be fair.', fx: [['mor', 5], ['cash', -50]] },
      { label: 'Wait for their call', hint: 'Business as usual', res: 'His price just went up a little.', fx: [['per', 'ego', 4]] },
    ],
  },
  // ------------------------------------------------------------- locker room
  {
    id: 'fight', cat: 'locker', cool: 10, ph: ['CAMP', 'PRE', 'REG'], w: 1.3, title: 'Fight at practice', text: 'Punches were thrown: {n} and {n2} had to be separated by six teammates.', who: (lg, r) => pair(lg, act(r), (p) => wild(p) + 0.2, (a, b) => wild(b) + (a.foe === b.id ? 30 : 0.2)),
    choices: [
      { label: 'Make them run together', hint: 'Old school', out: [{ w: 0.65, text: 'After an hour of sprints they are laughing about it.', fx: [['chem', 3], ['mor', 1], ['mor2', 1], ['feud', 0]] }, { w: 0.35, text: 'They run. They do not speak.', fx: [['feud', 1], ['chem', -2]] }] },
      { label: 'Fine both', hint: 'Fair and dry', res: 'Case closed, at least on paper.', fx: [['mor', -5], ['mor2', -5], ['attr', 'dis', 1]] },
      { label: 'Let the captains solve it', hint: 'Needs strong leaders', out: [{ w: 0.5, text: 'The captains settle it in ten minutes.', fx: [['chem', 4], ['feud', 0]] }, { w: 0.5, text: 'Nobody steps up and the tension stays.', fx: [['chem', -4], ['feud', 1]] }] },
    ],
  },
  {
    id: 'captains', cat: 'locker', cool: 24, ph: 'season', w: 0.6, title: 'Captains clash', text: 'Captains {n} and {n2} disagree about how hard the team should practice.', who: (lg, r) => { const c = act(r).filter((p) => userTeam(lg).captains.includes(p.id)); return c.length < 2 ? null : pair(lg, c, () => 1, () => 1); },
    choices: [
      { label: 'Side with {n}: push harder', hint: 'Skill up, legs heavy', res: 'Practice gets louder and longer.', fx: [['mor', 5], ['mor2', -6], ['fat', 6], ['mod', 'perf', 0.5, 1]] },
      { label: 'Side with {n2}: rest more', hint: 'Fresh legs', res: 'A lighter week it is.', fx: [['mor', -6], ['mor2', 5], ['fat', -8]] },
      { label: 'Put it to a team vote', hint: 'Shared ownership', res: 'The vote is close but everyone accepts it.', fx: [['chem', 3]] },
    ],
  },
  {
    id: 'mentor', cat: 'locker', cool: 12, ph: 'any', w: 1.1, title: 'A veteran steps up', text: '{n2} offers to work with rookie {n} after every practice.', who: (lg, r) => { const y = act(r).filter((p) => p.exp <= 1 && p.pot - p.ovr >= 4 && !p.ment); const a = choose(lg, y, (p) => p.pot - p.ovr); if (!a) return null; const b = choose(lg, act(r), (p) => (p.exp >= 6 && p.pos === a.p.pos ? p.per.lead : 0)); return b ? { p: a.p, p2: b.p } : null; },
    choices: [
      { label: 'Set it up', hint: 'Faster development', res: 'They are the last two on the field every day.', fx: [['ment'], ['mor', 6], ['mor2', 4], ['ovr', 0.5], ['chem', 2]] },
      { label: 'Let the kid find his own way', hint: 'No change', res: 'You thank the veteran for the offer.', fx: [['mor2', -2]] },
    ],
  },
  {
    id: 'qb_controversy', cat: 'locker', cool: 16, ph: 'season', w: 1.6, title: 'Quarterback controversy', text: 'After a {rec} start the stadium chants for {n2}. Starter {n} looks at you.', when: losing, who: (lg, r) => { const l = userTeam(lg).depth.QB.map((id) => r.find((p) => p.id === id)).filter((p): p is Player => !!p && p.st === 'A' && !p.inj); return l.length >= 2 && l[0].ovr - l[1].ovr < 14 ? { p: l[0], p2: l[1] } : null; },
    choices: [
      { label: 'Back the starter in public', hint: 'He gains confidence, fans grumble', res: 'You end the debate at the podium.', fx: [['mor', 9], ['mor2', -5], ['hype', -2], ['attr', 'cmp', 1]] },
      { label: 'Go to the backup', hint: 'Changes your depth chart', res: 'A new starter this week.', fx: [['qbswap'], ['mor', -18], ['mor2', 14], ['hype', 5]] },
      { label: 'Open competition in practice', hint: 'Both must prove it', res: 'Both throw until dark.', fx: [['mor', -4], ['mor2', 5], ['ovr', 0.3], ['ovr2', 0.6], ['chem', -2]] },
    ],
  },
  {
    id: 'coord_star', cat: 'locker', cool: 24, ph: 'season', w: 0.8, title: 'Star against coordinator', text: '{n} and coordinator {coord} shouted at each other during film study.', who: (lg, r) => choose(lg, act(r), (p) => (p.ovr >= 82 ? p.per.ego * (100 - p.per.coach) : 0)), when: (lg) => !!staffOf(lg, lg.user, 'OC'),
    choices: [
      { label: 'Support the coordinator', hint: 'Order and structure', res: 'The message is clear: coaches coach.', fx: [['mor', -9], ['staff', 2], ['chem', 1]] },
      { label: 'Support the star', hint: 'Talent wins games', res: 'The coordinator swallows hard.', fx: [['mor', 8], ['staff', -4]] },
      { label: 'Sit them down together', hint: 'Takes time, may heal it', out: [{ w: 0.6, text: 'They draw up a new play together.', fx: [['mor', 5], ['staff', 1], ['mod', 'perf', 0.4, 3]] }, { w: 0.4, text: 'Nobody gives an inch.', fx: [['mor', -4], ['staff', -2]] }] },
    ],
  },
  {
    id: 'criticize', cat: 'locker', cool: 12, ph: 'season', w: 1.2, title: 'Public criticism', text: '"We have the players, we do not have the plays," {n} said after practice.', when: (lg) => games(lg) >= 3 && userTeam(lg).l > 1, who: (lg, r) => choose(lg, act(r), (p) => (['WR', 'RB', 'TE', 'QB'].includes(p.pos) && p.ovr >= 74 ? Math.max(0, p.per.ego - 40) : 0)),
    choices: [
      { label: 'Ask for his ideas', hint: 'Disarms him', res: 'He brings three plays. Two are good.', fx: [['mor', 7], ['mod', 'perf', 0.3, 2]] },
      { label: 'Bench him for the first quarter', hint: 'Authority', res: 'He watches the first drives with arms folded.', fx: [['mor', -12], ['chem', 1], ['attr', 'dis', 2]] },
      { label: 'Ignore it', hint: 'It may happen again', res: 'Nobody asks about it after Sunday.', fx: [['chem', -1]] },
    ],
  },
  {
    id: 'prank', cat: 'locker', cool: 16, ph: ['CAMP', 'PRE', 'REG'], w: 0.8, title: 'Rookie prank', text: 'Veterans filled the car of {n} with popcorn. He is not laughing.', who: (lg, r) => choose(lg, act(r), (p) => (p.exp === 0 ? 1 : 0)),
    choices: [
      { label: 'Join the fun', hint: 'Chemistry', res: 'You arrive with a broom and a camera.', fx: [['chem', 3], ['mor', 1]] },
      { label: 'Stop the pranks', hint: 'Protects the rookies', res: 'The rookies relax. The veterans roll their eyes.', fx: [['mor', 6], ['chem', -1]] },
    ],
  },
  {
    id: 'players_meeting', cat: 'locker', cool: 12, ph: 'season', w: 1.5, title: 'Players-only meeting', text: 'After a rough stretch the captains asked the coaches to leave the room.', when: losing,
    choices: [
      { label: 'Give them the room', hint: 'Depends on your leaders', out: [{ w: 0.6, text: 'It gets loud, then honest. They leave as a team.', fx: [['chem', 8], ['team', 3], ['mod', 'perf', 0.6, 2]] }, { w: 0.4, text: 'It turns into finger-pointing.', fx: [['chem', -6], ['team', -2]] }] },
      { label: 'Walk in and take the blame', hint: 'Costs you, helps them', res: '"This is on me," you say. They respect it.', fx: [['team', 4], ['trust', -2], ['chem', 3]] },
    ],
  },
  {
    id: 'music', cat: 'locker', cool: 20, ph: 'season', w: 0.5, title: 'Music war', text: 'Offense and defense fight over the locker-room speaker.',
    choices: [
      { label: 'Winner of practice picks', hint: 'Competition', res: 'Practice has never been this intense.', fx: [['chem', 2], ['fat', 2], ['mod', 'perf', 0.2, 1]] },
      { label: 'Only silence before games', hint: 'Focus', res: 'Focused, or bored. Hard to tell.', fx: [['chem', -1], ['team', -1]] },
    ],
  },
  {
    id: 'leader_gone', cat: 'locker', cool: 30, ph: 'season', w: 0.5, title: 'Who leads?', text: 'A young player asks who he should follow in this locker room. It is a fair question.', when: (lg) => lead(lg) < 58, who: (lg, r) => choose(lg, act(r), (p) => (p.ovr >= 80 ? p.per.lead : 0)),
    choices: [
      { label: 'Ask {n} to step up', hint: 'He grows into the role', res: 'He speaks up the next day. People listen.', fx: [['per', 'lead', 8], ['captain', 1], ['chem', 3], ['mor', 4]] },
      { label: 'Say leadership is earned', hint: 'Wait for someone', res: 'The question hangs in the air.', fx: [['chem', -1]] },
    ],
  },
  {
    id: 'homesick', cat: 'locker', cool: 20, ph: 'any', w: 0.6, title: 'Homesick rookie', text: '{n} has never lived away from home. He looks lost.', who: (lg, r) => choose(lg, act(r), (p) => (p.exp === 0 && p.mor < 80 ? 1 : 0)),
    choices: [
      { label: 'Find him a host family', hint: 'Small cost', res: 'Home cooking does wonders.', fx: [['mor', 12], ['cash', -30], ['per', 'loy', 5]] },
      { label: 'Tell him to toughen up', hint: 'Risky', out: [{ w: 0.5, text: 'He does.', fx: [['attr', 'tou', 3], ['attr', 'cmp', 2]] }, { w: 0.5, text: 'He closes up.', fx: [['mor', -10]] }] },
    ],
  },
  // ------------------------------------------------------------- football
  {
    id: 'breakout', cat: 'football', cool: 20, ph: ['CAMP'], w: 2.2, title: 'Camp sensation', text: 'Nobody can stop {n} in camp. Coaches say he is a different player this year.', who: (lg, r) => choose(lg, act(r), (p) => (lg.season - p.born <= 25 && p.pot - p.ovr >= 3 && p.ovr < 82 ? p.per.work : 0)),
    choices: [
      { label: 'Give him first-team reps', hint: 'Bigger jump, veterans may complain', res: 'He makes the most of it.', fx: [['ovr', 2.5], ['mor', 10], ['chem', -1]] },
      { label: 'Keep him hungry', hint: 'Slower but safe', res: 'You praise him once and then go quiet.', fx: [['ovr', 1.4], ['per', 'work', 3]] },
    ],
  },
  {
    id: 'position', cat: 'football', cool: 30, ph: ['OTA', 'CAMP'], w: 0.7, title: 'New position?', text: '{n} believes he would be better at {np}.', who: (lg, r) => choose(lg, act(r), (p) => (p.ovr < 80 && ['CB', 'FS', 'SS', 'LT', 'LG', 'RG', 'RT', 'C', 'DE', 'DT'].includes(p.pos) ? 1 : 0)), vars: (_lg, x) => ({ np: NEW_POS[x!.p.pos] ?? x!.p.pos }),
    choices: [
      { label: 'Let him try', hint: 'He changes position', res: 'He starts over with a new playbook.', fx: [['newpos'], ['mor', 8], ['fit', -10]] },
      { label: 'Keep him where he is', hint: 'Stability', res: 'He accepts it.', fx: [['mor', -5]] },
    ],
  },
  {
    id: 'freak', cat: 'football', cool: 24, ph: ['CAMP', 'PRE', 'REG'], w: 0.5, title: 'Freak injury', text: '{n} slipped on a wet locker-room floor and hurt his hand.', who: (lg, r) => choose(lg, act(r), (p) => (p.inj ? 0 : 1)),
    choices: [
      { label: 'Rest him', hint: 'Out 2-4 weeks', res: 'The doctors tape it up and send him home.', fx: [['inj', 'Broken hand', 2, 4]] },
      { label: 'Second opinion', hint: 'Costs money, could be shorter', out: [{ w: 0.5, text: 'Only a sprain. He is out for a week.', fx: [['cash', -100], ['inj', 'Broken hand', 1, 1]] }, { w: 0.5, text: 'The first doctor was right.', fx: [['cash', -100], ['inj', 'Broken hand', 3, 4]] }] },
    ],
  },
  {
    id: 'flu', cat: 'football', cool: 24, ph: 'season', w: 0.8, title: 'Flu in the building', text: 'Half the locker room is coughing and the game against the {opp} is close.',
    choices: [
      { label: 'Hold meetings online', hint: 'Less preparation, fewer sick players', res: 'It stays under control.', fx: [['sick', 4], ['mod', 'perf', -0.4, 1]] },
      { label: 'Business as usual', hint: 'A gamble', out: [{ w: 0.45, text: 'It passes quickly.', fx: [['sick', 4]] }, { w: 0.55, text: 'It spreads through the team.', fx: [['sick', 14], ['mod', 'perf', -1.2, 1]] }] },
    ],
  },
  {
    id: 'storm', cat: 'football', cool: 30, ph: 'season', w: 0.6, title: 'Storm warning', text: 'A severe storm is expected on game day against the {opp}.', when: homeNext,
    choices: [
      { label: 'Practice with wet balls', hint: 'Prepares the team', res: 'Nobody enjoys it. Everybody is ready.', fx: [['mod', 'perf', 0.6, 1], ['fat', 3], ['team', -1]] },
      { label: 'Ask the league to move kickoff', hint: 'Better crowd', res: 'Kickoff is moved by three hours. The fans are grateful.', fx: [['hype', 1], ['mod', 'perf', 0.1, 1]] },
    ],
  },
  {
    id: 'stadium_issue', cat: 'football', cool: 60, ph: 'season', w: 0.25, title: 'Stadium problem', text: 'A power failure closed your stadium. The home game against the {opp} is in danger.', when: homeNext,
    choices: [
      { label: 'Move the game to a neutral site', hint: 'No home crowd', res: 'The game moves to a neutral stadium.', fx: [['neutral'], ['hype', -2]] },
      { label: 'Pay for emergency repairs', hint: 'Costs 4M, keeps home field', res: 'Crews work through the night and the lights come on.', fx: [['cash', -4000], ['trust', -1], ['hype', 1]] },
    ],
  },
  {
    id: 'referee', cat: 'football', cool: 14, ph: 'season', w: 0.9, title: 'Referee controversy', text: 'The league admits a wrong call hurt you last week. Reporters want your reaction.', when: (lg) => games(lg) >= 1 && userTeam(lg).streak < 0,
    choices: [
      { label: 'Blast the officials', hint: 'Fans and players love it, the league does not', res: 'You are fined, and the locker room adores you for it.', fx: [['cash', -100], ['team', 3], ['hype', 3], ['trust', -1]] },
      { label: 'Say we should have won anyway', hint: 'Accountability', res: 'Mature words. The owner approves.', fx: [['trust', 2], ['rep', 1]] },
    ],
  },
  {
    id: 'trash', cat: 'football', cool: 8, ph: 'season', w: 1.4, title: 'Rivalry heats up', text: 'A star of the {opp} called your defense "soft" this week. {n} wants to answer.', when: (lg) => { const o = nextOpponent(lg, lg.user); return !!o && isRival(o, userTeam(lg)); }, who: (lg, r) => choose(lg, act(r), (p) => (p.ovr >= 78 ? p.per.ego : 0)),
    choices: [
      { label: 'Let him talk', hint: 'Energy up, penalty risk up', res: 'His reply is brutal and goes viral.', fx: [['mod', 'perf', 0.7, 1], ['foul', 0.9], ['hype', 3], ['mor', 4]] },
      { label: 'Answer on the field', hint: 'Cool heads', res: 'You pin the quote on the wall and say nothing.', fx: [['mod', 'perf', 0.4, 1], ['foul', -0.2]] },
    ],
  },
  {
    id: 'film', cat: 'football', cool: 20, ph: 'season', w: 0.6, title: 'An envelope arrives', text: 'Someone sends you what looks like the play sheet of the {opp}.',
    choices: [
      { label: 'Burn it and report it', hint: 'Integrity', res: 'The league thanks you. Word gets around.', fx: [['rep', 3], ['trust', 2], ['chem', 1]] },
      { label: 'Take a look', hint: 'Big edge, big risk', out: [{ w: 0.6, text: 'It is real. Your defense knows what is coming.', fx: [['mod', 'perf', 1.8, 1], ['rep', -1]] }, { w: 0.4, text: 'The league finds out: a fine and a lost draft pick.', fx: [['cash', -500], ['losepick', 5], ['rep', -8], ['trust', -8], ['hype', -4]] }] },
    ],
  },
  {
    id: 'trick', cat: 'football', cool: 20, ph: 'season', w: 0.7, title: 'Secret play', text: 'Your coordinator has drawn up a wild new package for the {opp}.',
    choices: [
      { label: 'Install it', hint: 'More meetings, some surprise', res: 'The players grin when they see it.', fx: [['mod', 'perf', 0.7, 1], ['fat', 2], ['team', 1]] },
      { label: 'Keep it simple', hint: 'Fewer mistakes', res: 'Basics win games.', fx: [['mod', 'perf', 0.2, 2]] },
    ],
  },
  {
    id: 'playthrough', cat: 'football', cool: 10, ph: 'season', w: 0.9, title: '{n} hides an injury', text: 'A trainer tells you that {n} is playing through pain and did not report it.', who: (lg, r) => { const s = starter(lg); return choose(lg, act(r), (p) => (s.has(p.id) && !p.inj ? p.r.tou : 0)); },
    choices: [
      { label: 'Force him to rest', hint: 'One or two weeks out', res: 'He is furious today and grateful later.', fx: [['inj', 'Hamstring strain', 1, 2], ['mor', -3]] },
      { label: 'Let him play', hint: 'Risk of something worse', out: [{ w: 0.6, text: 'He gets through it.', fx: [['mor', 4]] }, { w: 0.4, text: 'It gets worse.', fx: [['inj', 'High ankle sprain', 4, 7]] }] },
    ],
  },
  {
    id: 'kicker', cat: 'football', cool: 20, ph: 'season', w: 0.7, title: 'The kicker has the yips', text: '{n} cannot hit anything in practice this week.', who: (lg, r) => choose(lg, act(r), (p) => (p.pos === 'K' ? 1 : 0)),
    choices: [
      { label: 'Bring in a sports psychologist', hint: 'Costs a little', res: 'He finds his rhythm again.', fx: [['cash', -60], ['attr', 'cmp', 3], ['mor', 5]] },
      { label: 'Invite competition', hint: 'Pressure can go both ways', out: [{ w: 0.5, text: 'He hits 20 in a row to keep his job.', fx: [['attr', 'kac', 1], ['mor', -2]] }, { w: 0.5, text: 'His confidence is gone.', fx: [['attr', 'cmp', -4], ['mor', -8]] }] },
    ],
  },
  {
    id: 'doc', cat: 'football', cool: 60, ph: ['OTA', 'CAMP'], w: 0.6, title: 'TV crew at camp', text: 'A documentary crew wants full access to your training camp.', when: (lg) => lg.phase === 'OTA' || lg.phase === 'CAMP',
    choices: [
      { label: 'Open the doors', hint: 'Hype and money, some distraction', res: 'The first episode is a hit.', fx: [['hype', 8], ['cash', 5000], ['chem', -3], ['trust', 2]] },
      { label: 'No cameras', hint: 'Focus', res: 'The league finds another team.', fx: [['chem', 2], ['hype', -1]] },
    ],
  },
  {
    id: 'complacent', cat: 'football', cool: 10, ph: 'season', w: 1.2, title: 'Too comfortable?', text: 'At {rec} the team jokes through practice. An assistant is worried.', when: winning,
    choices: [
      { label: 'Run the hardest practice of the year', hint: 'Sharp but tired', res: 'Nobody is joking now.', fx: [['fat', 8], ['mod', 'perf', 0.8, 1], ['team', -2]] },
      { label: 'Show film of old collapses', hint: 'Leadership matters', res: 'The room goes quiet. Message received.', fx: [['mod', 'perf', 0.4, 1], ['chem', 1]] },
      { label: 'Let them enjoy it', hint: 'Happy players, maybe sloppy', out: [{ w: 0.5, text: 'Confidence grows.', fx: [['team', 3], ['chem', 2]] }, { w: 0.5, text: 'The edge is gone.', fx: [['team', 2], ['mod', 'perf', -0.8, 1]] }] },
    ],
  },
  {
    id: 'slump', cat: 'football', cool: 14, ph: 'season', w: 0.9, title: '{n} in a slump', text: '{n} has lost his confidence. He asks to sit out a few drills.', who: (lg, r) => { const s = starter(lg); return choose(lg, act(r), (p) => (s.has(p.id) && p.mor < 62 ? 70 - p.r.cmp / 2 : 0)); },
    choices: [
      { label: 'Extra work after practice', hint: 'You work with him yourself', res: 'Slowly it comes back.', fx: [['mor', 8], ['attr', 'cmp', 1], ['fat', 1]] },
      { label: 'Give him a week off from drills', hint: 'Rest the mind', res: 'He returns fresh.', fx: [['mor', 6], ['fit', -1]] },
    ],
  },
  // ------------------------------------------------------------- front office & owner
  {
    id: 'owner_star', cat: 'office', cool: 60, ph: ['FA', 'RESIGN'], w: 1.1, title: 'The owner wants a star', text: 'Owner {owner} wants a big name this spring. "Fans do not buy jerseys of role players."', when: (lg) => ['flashy', 'meddling', 'win-now'].includes(userTeam(lg).owner.type),
    choices: [
      { label: 'Agree, with extra budget', hint: 'More cash, higher expectations', res: 'The check is signed. Now find him.', fx: [['cash', 25000], ['trust', 2]] },
      { label: 'Explain your plan', hint: 'Depends on trust', out: [{ w: 0.5, text: 'The owner listens and lets you work.', fx: [['trust', 1]] }, { w: 0.5, text: 'The owner is not impressed.', fx: [['trust', -5]] }] },
    ],
  },
  {
    id: 'owner_draft', cat: 'office', cool: 60, ph: ['DRAFT', 'COMBINE'], w: 1, title: 'The owner fell in love', text: '{owner} watched one highlight video and wants you to draft that player.', when: (lg) => userTeam(lg).owner.type === 'meddling' || userTeam(lg).owner.type === 'flashy',
    choices: [
      { label: 'Promise to consider it', hint: 'Buys time', res: 'You add the name to the board, far down.', fx: [['trust', 2]] },
      { label: 'The board decides', hint: 'Scouts are grateful', res: 'Your scouts work twice as hard.', fx: [['trust', -3], ['pts', 12]] },
    ],
  },
  {
    id: 'budget_cut', cat: 'office', cool: 80, ph: 'any', w: 0.5, title: 'Budget cut', text: '{owner} has to save money. The staff budget will shrink.', when: (lg) => userTeam(lg).owner.type === 'frugal' || userTeam(lg).market === 1,
    choices: [
      { label: 'Accept it', hint: 'Staff budget down 8%', res: 'You promise to do more with less.', fx: [['budget', -0.08], ['trust', 4]] },
      { label: 'Fight for every dollar', hint: 'Keeps the budget, costs trust', res: 'You win the argument, not the friendship.', fx: [['trust', -5]] },
    ],
  },
  {
    id: 'ultimatum', cat: 'office', cool: 80, ph: 'season', w: 1.6, title: 'Ultimatum', text: '{owner} calls you upstairs. "Make the playoffs this season or we are done."', when: (lg) => userTeam(lg).owner.trust < 34 && lg.week >= 4 && lg.week <= 12 && lg.flags.ultimatum !== lg.season,
    choices: [
      { label: 'Accept the challenge', hint: 'Playoffs or you are fired', res: 'You shake hands. The clock is ticking.', fx: [['ultimatum'], ['trust', 10], ['team', 2]] },
      { label: 'Ask for patience', hint: 'Depends on the owner', out: [{ w: 0.4, text: 'You get until the end of the season to show progress.', fx: [['trust', 2]] }, { w: 0.6, text: '"I have run out of patience."', fx: [['ultimatum'], ['trust', -4]] }] },
    ],
  },
  {
    id: 'stadium_deal', cat: 'office', cool: 200, ph: ['RESIGN', 'COMBINE', 'FA', 'DRAFT', 'OTA'], w: 0.5, title: 'New stadium deal', text: 'The city offers to pay half of a major stadium renovation.',
    choices: [
      { label: 'Sign it', hint: 'Costs 15M, stadium level up', res: 'Cranes arrive within weeks.', fx: [['cash', -15000], ['stadium', 1], ['hype', 8], ['trust', 2]] },
      { label: 'Spend on football instead', hint: 'Keep the money', res: 'The mayor is disappointed, the fans even more.', fx: [['hype', -4], ['cash', 3000]] },
    ],
  },
  {
    id: 'sale', cat: 'office', cool: 400, ph: 'any', w: 0.14, title: 'The club is for sale', text: '{owner} is selling the team. The buyer asks for a meeting.',
    choices: [
      { label: 'Present a long-term plan', hint: 'A new owner with a new personality', res: 'The sale goes through. A new era begins.', fx: [['sell'], ['trust', 4]] },
      { label: 'Promise a quick title', hint: 'More money, more pressure', res: 'The sale goes through. The new owner loves your confidence.', fx: [['sell'], ['cash', 30000], ['trust', -4]] },
    ],
  },
  {
    id: 'bonus', cat: 'office', cool: 30, ph: 'season', w: 1, title: 'The owner is happy', text: '{owner} loves the {rec} start and offers the team a bonus.', when: winning,
    choices: [
      { label: 'A party for the players', hint: 'Morale', res: 'A night to remember, home by eleven.', fx: [['team', 5], ['chem', 3], ['fat', 2]] },
      { label: 'Invest it in the facility', hint: 'Cash for projects', res: 'You add it to the building fund.', fx: [['cash', 6000], ['trust', 1]] },
    ],
  },
  {
    id: 'ticket_protest', cat: 'office', cool: 40, ph: 'season', w: 1.2, title: 'Fans protest', text: 'Fans hold up signs about ticket prices.', when: (lg) => userTeam(lg).ticket > 150 + userTeam(lg).market * 18,
    choices: [
      { label: 'Announce a family day', hint: 'Less income, more love', res: 'Families fill the upper deck.', fx: [['cash', -1500], ['hype', 6]] },
      { label: 'Quality costs money', hint: 'The owner agrees', res: 'The signs get bigger.', fx: [['hype', -6], ['trust', 2]] },
    ],
  },
  {
    id: 'jersey', cat: 'office', cool: 100, ph: 'any', w: 0.4, title: 'Throwback uniforms', text: 'Marketing wants to bring back the classic jerseys for one game.',
    choices: [
      { label: 'Do it', hint: 'Fans love it', res: 'They sell out in an hour.', fx: [['hype', 5], ['cash', 2500], ['team', 1]] },
      { label: 'Stick to our colors', hint: 'Tradition', res: 'The purists approve.', fx: [['trust', 1]] },
    ],
  },
  {
    id: 'statue', cat: 'office', cool: 150, ph: 'any', w: 0.3, title: 'Legends day', text: 'Former players want to visit practice and talk to the team.',
    choices: [
      { label: 'Invite them all', hint: 'Inspiration', res: 'The stories last for three hours.', fx: [['chem', 4], ['team', 2], ['hype', 2]] },
      { label: 'After the season', hint: 'No distractions', res: 'They understand.', fx: [['hype', -1]] },
    ],
  },
  // ------------------------------------------------------------- league
  {
    id: 'rule_change', cat: 'league', cool: 100, ph: ['RESIGN', 'COMBINE', 'OTA'], w: 0.9, title: 'Rule change vote', text: 'The league votes on stricter contact rules for defensive backs. Your vote could decide it.',
    choices: [
      { label: 'Vote yes', hint: 'Passing gets easier for everyone this season', res: 'The rule passes by one vote.', fx: [['mod', 'rule:pass', 1.2, 52], ['hype', 1]] },
      { label: 'Vote no', hint: 'Defense keeps its edge', res: 'The proposal fails. Defenders around the league thank you.', fx: [['mod', 'rule:pass', -0.6, 52], ['rep', 1]] },
    ],
  },
  {
    id: 'league_fine', cat: 'league', cool: 40, ph: 'season', w: 0.7, title: 'Injury report fine', text: 'The league fines the club because a player was missing from the injury report.',
    choices: [
      { label: 'Pay and apologise', hint: '250K', res: 'Paid and forgotten.', fx: [['cash', -250]] },
      { label: 'Appeal', hint: 'Might work', out: [{ w: 0.35, text: 'The fine is cancelled.', fx: [['rep', 1]] }, { w: 0.65, text: 'The fine doubles.', fx: [['cash', -500], ['trust', -1]] }] },
    ],
  },
  {
    id: 'extra_pick', cat: 'league', cool: 120, ph: ['RESIGN', 'COMBINE', 'FA'], w: 0.35, title: 'League correction', text: 'The league found a mistake in the compensatory pick formula. You are owed something.',
    choices: [
      { label: 'Take an extra round 5 pick', hint: 'A lottery ticket', res: 'Your scouts are already arguing about it.', fx: [['pick', 5]] },
      { label: 'Take scouting data instead', hint: '+25 scouting points', res: 'A hard drive arrives by courier.', fx: [['pts', 25]] },
    ],
  },
  {
    id: 'poach', cat: 'league', cool: 60, ph: 'season', w: 0.5, title: 'A rival wants your coordinator', text: 'A college program offers {coord} a head coaching job right now.', when: (lg) => winning(lg) && !!staffOf(lg, lg.user, 'OC'),
    choices: [
      { label: 'Give him a raise to stay', hint: '1.5M from the budget', res: 'He stays and works even harder.', fx: [['cash', -1500], ['staff', 3]] },
      { label: 'Wish him luck', hint: 'He leaves now', res: 'He packs his office the same day.', fx: [['staffout'], ['rep', 2], ['chem', -3]] },
      { label: 'Ask him to wait until January', hint: 'Trust his loyalty', out: [{ w: 0.6, text: 'He finishes what he started.', fx: [['staff', 1]] }, { w: 0.4, text: 'He takes the job.', fx: [['staffout'], ['chem', -2]] }] },
    ],
  },
  {
    id: 'retire_star', cat: 'league', cool: 40, ph: ['RESIGN', 'OTA'], w: 0.9, title: '{n} thinks about retiring', text: '{n}, {age} years old, is not sure he has another season in him.', who: (lg, r) => choose(lg, act(r), (p) => (lg.season - p.born >= 33 && p.ovr >= 74 ? 1 : 0)),
    choices: [
      { label: 'Convince him to stay', hint: 'One last ride', out: [{ w: 0.65, text: '"One more year, coach."', fx: [['mor', 10], ['chem', 3]] }, { w: 0.35, text: 'He has made up his mind.', fx: [['retire'], ['hype', -2]] }] },
      { label: 'Thank him and let him go', hint: 'He retires a hero', res: 'A standing ovation at the press conference.', fx: [['retire'], ['hype', 3], ['chem', 1]] },
    ],
  },
  {
    id: 'draft_tip', cat: 'league', cool: 60, ph: ['COMBINE', 'FA', 'DRAFT'], w: 0.8, title: 'A college coach calls', text: 'An old friend offers honest opinions about his players in this draft.',
    choices: [
      { label: 'Listen for an hour', hint: '+15 scouting points', res: 'You fill two notebooks.', fx: [['pts', 15]] },
      { label: 'Invite him to consult', hint: 'Costs 300K, +30 points', res: 'He brings boxes of film.', fx: [['pts', 30], ['cash', -300]] },
    ],
  },
  {
    id: 'international', cat: 'league', cool: 100, ph: ['OTA'], w: 0.6, title: 'A game abroad', text: 'The league asks whether you want to join its international marketing tour this summer.',
    choices: [
      { label: 'Go on tour', hint: 'Hype and money, tired legs', res: 'New fans on another continent.', fx: [['hype', 5], ['cash', 4000], ['fat', 8]] },
      { label: 'Stay home', hint: 'Rest', res: 'A quiet summer.', fx: [['team', 1]] },
    ],
  },
  {
    id: 'mvp_talk', cat: 'football', cool: 30, ph: 'season', w: 1.1, title: 'MVP talk', text: 'Analysts name {n} an MVP candidate. The microphones are waiting.', when: (lg) => winning(lg) && lg.week >= 8, who: (lg, r) => choose(lg, act(r), (p) => ((p.pos === 'QB' && p.ovr >= 86) || p.ovr >= 93 ? p.ovr : 0)),
    choices: [
      { label: 'Campaign for him', hint: 'He loves it', res: '"He is the best I have ever coached."', fx: [['mor', 10], ['hype', 4], ['per', 'ego', 3]] },
      { label: 'Talk about the team', hint: 'The room loves it', res: '"It takes 53."', fx: [['chem', 3], ['mor', -1]] },
    ],
  },
  {
    id: 'comeback_story', cat: 'football', cool: 30, ph: 'season', w: 0.7, title: 'Comeback story', text: '{n} worked for months to come back from his injury. He asks to lead the team out of the tunnel.', who: (lg, r) => choose(lg, act(r), (p) => (!p.inj && p.injHist.some((i) => i.w >= 12 && i.y >= lg.season - 1) ? 1 : 0)),
    choices: [
      { label: 'Of course', hint: 'A lift for everyone', res: 'The stadium shakes.', fx: [['mor', 12], ['team', 2], ['hype', 3]] },
      { label: 'Keep the routine', hint: 'No fuss', res: 'He nods and puts his helmet on.', fx: [['mor', -3]] },
    ],
  },
  {
    id: 'stat_chase', cat: 'football', cool: 20, ph: 'season', w: 0.9, title: 'Close to a milestone', text: '{n} needs a few more yards for 1,000. He asks for the ball.', when: (lg) => lg.week >= 13, who: (lg, r) => choose(lg, act(r), (p) => { const s = statsIn(p, lg.season); const v = Math.max(s.ry ?? 0, s.rcy ?? 0); return v >= 820 && v < 1000 ? 1 : 0; }),
    choices: [
      { label: 'Feature him this week', hint: 'Predictable offense, happy star', res: 'The first five plays are his.', fx: [['mor', 10], ['mod', 'perf', -0.2, 1]] },
      { label: 'The plan comes first', hint: 'Team over stats', res: 'He says the right things to the press.', fx: [['mor', -4], ['chem', 1]] },
    ],
  },
  {
    id: 'sleep', cat: 'football', cool: 30, ph: 'season', w: 0.5, title: 'Sleep study', text: 'The conditioning coach wants to start practice two hours later.',
    choices: [
      { label: 'Try it', hint: 'Fresher team', res: 'The players love you for it.', fx: [['fat', -10], ['team', 2]] },
      { label: 'Early birds win', hint: 'Keep the schedule', res: 'Six a.m. it stays.', fx: [['mod', 'perf', 0.1, 2]] },
    ],
  },
  {
    id: 'twitter_qb', cat: 'office', cool: 24, ph: ['RESIGN', 'COMBINE', 'FA'], w: 0.6, title: 'Trade rumors', text: 'A reporter claims that you are shopping {n}.', who: star(82),
    choices: [
      { label: 'Call him first', hint: 'Trust', res: 'He laughs: "I knew it was nonsense."', fx: [['mor', 5], ['per', 'loy', 2]] },
      { label: 'We listen to every offer', hint: 'Leverage, but he hears it', res: 'The phone rings. He does not call back.', fx: [['mor', -10], ['block']] },
      { label: 'Deny it publicly', hint: 'Standard', res: 'Denied. Nobody fully believes it.', fx: [['mor', 1]] },
    ],
  },
  {
    id: 'weight', cat: 'football', cool: 40, ph: ['CAMP'], w: 1, title: '{n} reports overweight', text: '{n} shows up to camp 20 pounds too heavy.', who: (lg, r) => choose(lg, act(r), (p) => Math.max(0, 65 - p.per.work) * (p.wt > 240 ? 2 : 0.5)),
    choices: [
      { label: 'Put him on a strict program', hint: 'He will hate it', res: 'Salad and stairs until September.', fx: [['mor', -6], ['attr', 'sta', 2], ['per', 'work', 3]] },
      { label: 'He will play himself into shape', hint: 'Risky', out: [{ w: 0.5, text: 'By September he looks fine.', fx: [['mor', 3]] }, { w: 0.5, text: 'He never gets there.', fx: [['ovr', -1.2], ['attr', 'sta', -4]] }] },
    ],
  },
];
export const NEW_POS: Partial<Record<Player['pos'], Player['pos']>> = { CB: 'FS', FS: 'SS', SS: 'LB', LT: 'LG', RT: 'RG', LG: 'C', RG: 'RT', C: 'LG', DE: 'DT', DT: 'DE' };
export const baseVars = (lg: League, x: Pair | null): Record<string, string | number> => {
  const tm = userTeam(lg);
  return {
    rec: rec(lg), opp: opp(lg), owner: tm.owner.name, coord: staffOf(lg, tm.tid, 'OC')?.name ?? '', t: teamName(tm),
    ...(x ? { n: nameOf(x.p), p: x.p.pos, age: lg.season - x.p.born, x: x.p.exp, apy: money(apyOf(x.p.ct)), mkt: money(marketApy(lg, x.p)), pos: POS[x.p.pos].starters } : {}),
    ...(x?.p2 ? { n2: nameOf(x.p2) } : {}),
  };
};
export const leadership = lead;
