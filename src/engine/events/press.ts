/** Press conferences and one-to-one player talks. */
import type { League, Player, PressState } from '../types';
import type { Fx } from './types';
import { chance, pick, shuffle } from '../rng';
import { clamp } from '../util';
import { absWeek, allOf, morale, nameOf, perk, teamName, userTeam } from '../league/core';
import { RuleError } from '../league/roster';
import { applyFx, eventDef, pushCard } from './engine';
import { contractEnd } from '../contracts/cap';
import { nextOpponent } from '../league/week';
import { t } from '../../i18n/en';
import { startNego } from '../contracts/negotiate';

interface QDef { id: string; when: 'pre' | 'post' | 'any'; ok?: (lg: League) => boolean; q: string; opts: { label: string; tone: string; fx: Fx[]; res: string }[] }
const lastMargin = (lg: League): number => {
  const g = lg.games.find((x) => x.gid === lg.lastGid);
  if (!g?.res) return 0;
  const s = g.h === lg.user ? 1 : 0;
  return g.res.s[s] - g.res.s[1 - s];
};
const QS: QDef[] = [
  { id: 'won', when: 'post', ok: (lg) => lastMargin(lg) > 0, q: 'Great win. What was the key?', opts: [
    { label: 'The players executed. Credit goes to them.', tone: 'Humble', fx: [['team', 2]], res: 'The players like hearing that.' },
    { label: 'Our game plan was perfect.', tone: 'Proud', fx: [['trust', 1], ['team', -1], ['hype', 1]], res: 'The owner smiles, a few players roll their eyes.' },
    { label: 'We left too many points out there.', tone: 'Demanding', fx: [['mod', 'perf', 0.3, 2], ['team', -1]], res: 'The message is clear: nobody relaxes.' }] },
  { id: 'lost', when: 'post', ok: (lg) => lastMargin(lg) < 0, q: 'A tough loss. Who is responsible?', opts: [
    { label: 'Me. I have to prepare them better.', tone: 'Accountable', fx: [['team', 3], ['trust', -1], ['chem', 1]], res: 'The locker room has your back.' },
    { label: 'We did not execute.', tone: 'Critical', fx: [['team', -3], ['trust', 1]], res: 'Some players take it personally.' },
    { label: 'Ask the officials.', tone: 'Angry', fx: [['hype', 2], ['cash', -50], ['team', 1]], res: 'Fans cheer. The league sends a fine.' }] },
  { id: 'blow', when: 'post', ok: (lg) => Math.abs(lastMargin(lg)) >= 21, q: 'That was one-sided. Did that surprise you?', opts: [
    { label: 'One game is one game.', tone: 'Calm', fx: [['chem', 1]], res: 'Nobody gets too high or too low.' },
    { label: 'It shows who we really are.', tone: 'Bold', fx: [['hype', 2], ['team', 1]], res: 'A headline for every newspaper.' }] },
  { id: 'qb', when: 'any', ok: (lg) => lg.stories.some((s) => s.kind === 'qb'), q: 'Is your quarterback still the starter?', opts: [
    { label: 'Yes. Next question.', tone: 'Firm', fx: [['chem', 2]], res: 'The topic is closed, for now.' },
    { label: 'We evaluate everything.', tone: 'Open', fx: [['chem', -2], ['hype', 2]], res: 'The talk shows have their topic.' }] },
  { id: 'streak', when: 'any', ok: (lg) => userTeam(lg).streak >= 3, q: 'Is this a Super Bowl team?', opts: [
    { label: 'That is the goal. Why hide it?', tone: 'Bold', fx: [['hype', 4], ['trust', 1], ['mod', 'perf', -0.2, 2]], res: 'The city starts to dream.' },
    { label: 'We have won nothing yet.', tone: 'Humble', fx: [['mod', 'perf', 0.2, 2]], res: 'The team stays grounded.' }] },
  { id: 'slide', when: 'any', ok: (lg) => userTeam(lg).streak <= -3, q: 'Are you worried about your job?', opts: [
    { label: 'I worry about third down, not my job.', tone: 'Witty', fx: [['team', 1], ['hype', 1]], res: 'Even the reporters laugh.' },
    { label: 'The owner and I talk every day.', tone: 'Calm', fx: [['trust', 2]], res: 'The owner appreciates the tone.' },
    { label: 'This roster needs time.', tone: 'Honest', fx: [['trust', -2], ['team', -2]], res: 'The players hear it too.' }] },
  { id: 'opp', when: 'pre', q: 'What do you think of the {opp}?', opts: [
    { label: 'A very good team. We respect them.', tone: 'Respectful', fx: [['rep', 1]], res: 'Nothing for their wall.' },
    { label: 'We will run them over.', tone: 'Provocative', fx: [['hype', 3], ['foul', 0.4], ['team', 1]], res: 'They print it out and hang it up.' },
    { label: 'We focus on ourselves.', tone: 'Neutral', fx: [], res: 'The reporters sigh and move on.' }] },
  { id: 'star', when: 'any', q: 'How important is {star} for this team?', opts: [
    { label: 'He is the heart of it.', tone: 'Warm', fx: [['mor', 6], ['per', 'ego', 1]], res: 'He sends you a text an hour later.' },
    { label: 'Nobody is bigger than the team.', tone: 'Strict', fx: [['mor', -3], ['chem', 2]], res: 'The role players nod.' },
    { label: 'He can still do more.', tone: 'Demanding', fx: [['mor', -4], ['attr', 'awr', 1]], res: 'He trains with anger this week.' }] },
  { id: 'youth', when: 'any', ok: (lg) => userTeam(lg).strat !== 'win', q: 'How long will this rebuild take?', opts: [
    { label: 'We do not use that word.', tone: 'Bold', fx: [['hype', 2], ['trust', 1]], res: 'The fans like your attitude.' },
    { label: 'We are building something that lasts.', tone: 'Patient', fx: [['trust', 1], ['chem', 1]], res: 'A long answer, but a good one.' }] },
  { id: 'prime', when: 'pre', ok: (lg) => lg.games.some((g) => g.wk === lg.week && (g.h === lg.user || g.a === lg.user) && ['snf', 'mnf', 'tnf', 'hol'].includes(g.slot)), q: 'The whole country will watch. Nervous?', opts: [
    { label: 'Big players love big lights.', tone: 'Bold', fx: [['mod', 'perf', 0.3, 1], ['hype', 2]], res: 'The team walks a little taller.' },
    { label: 'Same field, same rules.', tone: 'Calm', fx: [['mod', 'perf', 0.15, 1]], res: 'A calm answer before a loud night.' }] },
  { id: 'fans', when: 'any', q: 'What do you want to tell the fans?', opts: [
    { label: 'Be loud. We need you.', tone: 'Passionate', fx: [['hype', 3]], res: 'Ticket sales jump.' },
    { label: 'Judge us at the end.', tone: 'Patient', fx: [['trust', 1]], res: 'Fair enough.' }] },
  { id: 'injury', when: 'any', ok: (lg) => allOf(lg, lg.user).filter((p) => p.inj && p.ovr >= 78).length >= 2, q: 'How do you handle so many injuries?', opts: [
    { label: 'Next man up.', tone: 'Tough', fx: [['team', 1], ['mod', 'perf', 0.15, 2]], res: 'The backups hear their names.' },
    { label: 'It is hard, I will not lie.', tone: 'Honest', fx: [['trust', 1], ['hype', -1]], res: 'People respect the honesty.' }] },
];
const star = (lg: League): Player | undefined => allOf(lg, lg.user).filter((p) => p.st === 'A').sort((a, b) => b.ovr - a.ovr)[Math.abs(lg.week) % 3];
export const pressDone = (lg: League, when: 'pre' | 'post'): boolean => lg.flags[`press${when}`] === absWeek(lg);

export function openPress(lg: League, when: 'pre' | 'post'): PressState {
  if (pressDone(lg, when)) throw new RuleError(t('You already spoke to the press this week.'));
  const l = QS.filter((q) => (q.when === 'any' || q.when === when) && (!q.ok || q.ok(lg)));
  const qs = [...shuffle(lg, l.filter((q) => q.ok)), ...shuffle(lg, l.filter((q) => !q.ok))].slice(0, 3);
  const o = nextOpponent(lg, lg.user);
  const s = star(lg);
  const v = { opp: o ? teamName(o) : t('next opponent'), star: s ? nameOf(s) : '' };
  lg.press = { when, at: 0, res: [], qs: qs.map((q) => ({ q: t(q.q, v), opts: q.opts.map((x) => ({ label: t(x.label), tone: t(x.tone) })) })) };
  lg.flags[`press${when}`] = absWeek(lg);
  return lg.press;
}
export function answerPress(lg: League, i: number): void {
  const p = lg.press;
  if (!p || p.at >= p.qs.length) return;
  const label = p.qs[p.at].opts[i].label;
  const def = QS.flatMap((q) => q.opts).find((o) => t(o.label) === label)!;
  const k = perk(lg, 'diplomat');
  // a diplomatic coach softens the negative side of every answer
  const fx = def.fx.map((f) => (typeof f[1] === 'number' && f[1] < 0 && f.length === 2 ? ([f[0], Math.round(f[1] * (1 - k * 0.25))] as Fx) : f));
  applyFx(lg, fx, star(lg), undefined);
  p.res.push(t(def.res));
  p.at++;
  if (p.at >= p.qs.length && chance(lg, 0.06 * lg.set.evFreq) && !lg.cards.length) {
    const e = eventDef('criticize');
    const who = allOf(lg, lg.user).filter((x) => x.st === 'A' && x.per.ego > 60);
    if (e && who.length) pushCard(lg, e, { p: pick(lg, who) });
  }
}

export type Talk = 'praise' | 'motivate' | 'warn' | 'promise' | 'contract';
export const talkedThisWeek = (lg: League, p: Player): boolean => lg.evLog[`talk${p.id}`] === absWeek(lg);
/** One talk per player and week. Returns what he said and the morale change. */
export function talkTo(lg: League, p: Player, k: Talk): { text: string; d: number } {
  if (talkedThisWeek(lg, p)) throw new RuleError(t('You already talked to him this week.'));
  if (k === 'promise' && p.promise) throw new RuleError(t('You already made him a promise.'));
  lg.evLog[`talk${p.id}`] = absWeek(lg);
  const dip = perk(lg, 'diplomat') * 1.5;
  let d: number;
  let text: string;
  if (k === 'praise') {
    d = p.mor > 85 ? 1 : 5;
    if (p.per.ego > 70) p.per.ego = clamp(p.per.ego + 1, 1, 99);
    text = p.mor > 85 ? t('"Thanks, coach. I know."') : t('"That means a lot. I will not let you down."');
  } else if (k === 'motivate') {
    const ok = chance(lg, clamp(0.45 + p.per.coach / 250 + (lg.coach.mot - 60) / 150 + dip * 0.03, 0.2, 0.95));
    d = ok ? 4 : -3;
    if (ok) p.fat = clamp(p.fat - 4, 0, 100);
    text = ok ? t('"Let us go. I am ready."') : t('"I do not need speeches, coach."');
  } else if (k === 'warn') {
    const need = p.log.some((e) => ['foul', 'incident', 'ejection', 'fine'].includes(e.kind) && e.y === lg.season) || p.r.dis < 60;
    const ok = need && chance(lg, 0.35 + p.per.coach / 160);
    d = ok ? -2 : need ? -6 : -9;
    if (ok) p.r.dis = clamp(p.r.dis + 3, 1, 99);
    text = ok ? t('"You are right. I have to control myself."') : need ? t('"Everybody makes mistakes. Why me?"') : t('"What did I do? I have never had a problem here."');
  } else if (k === 'promise') {
    p.promise = { kind: 'play', y: lg.season, w: Math.max(1, lg.week) + 3 };
    d = 10;
    text = t('"A starting spot within three weeks? I will hold you to that."');
  } else {
    const n = startNego(lg, p, contractEnd(p.ct) < lg.season ? 'resign' : 'extend');
    d = 3;
    text = n.dead ? t('"Talk to my agent. Actually, do not."') : t('"My agent is waiting for your call."');
  }
  morale(p, d > 0 ? d + dip : d + dip * 0.5);
  return { text, d };
}

/** Answer to personal fouls and ejections (section 9.4). */
export function disciplinePlayer(lg: League, p: Player, how: 'fine' | 'bench' | 'talk' | 'support'): string {
  const me = userTeam(lg);
  const key = `disc${p.id}`;
  if (lg.evLog[key] === absWeek(lg)) throw new RuleError(t('You already dealt with this.'));
  delete lg.evLog[`eject:${p.id}`];
  lg.evLog[key] = absWeek(lg);
  const dis = (d: number): void => void (p.r.dis = clamp(p.r.dis + d, 1, 99));
  const chem = (d: number): void => void (me.chem = clamp(me.chem + d, 1, 99));
  if (how === 'fine') {
    morale(p, -5);
    dis(2);
    chem(0.5);
    return t('He pays without a word.');
  }
  if (how === 'bench') {
    morale(p, -11);
    p.susp += 1;
    dis(4);
    chem(1.5);
    return t('He will watch the next game in street clothes.');
  }
  if (how === 'talk') {
    const ok = chance(lg, 0.4 + p.per.coach / 200);
    morale(p, ok ? 2 : -3);
    if (ok) dis(3);
    return ok ? t('A good, honest conversation. He gets it.') : t('He nods, but he is not listening.');
  }
  morale(p, 8);
  dis(-2);
  chem(-1);
  return t('You defend him in public. He loves it, the league does not.');
}
