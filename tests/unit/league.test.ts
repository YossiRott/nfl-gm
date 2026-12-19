import { describe, expect, it } from 'vitest';
import { advance, blockers, simUntil } from '../../src/engine/league/calendar';
import { audit, runSeason } from '../../src/engine/soak';
import { SCENARIOS } from '../../src/engine/league/create';
import { yearlyStep, retireChance } from '../../src/engine/players/progress';
import { draftPool, fantasySim, fantasyTurn, makePick, myTurn, onClock, rankFor, simToUser } from '../../src/engine/draft/draft';
import { consensus, scoutView } from '../../src/engine/draft/prospects';
import { boardOrder, interview, scoutPlayer } from '../../src/engine/draft/scouting';
import { EVENTS } from '../../src/engine/events/defs';
import { eligible, pushCard, resolveCard } from '../../src/engine/events/engine';
import { answerPress, openPress, talkTo } from '../../src/engine/events/press';
import { suspend } from '../../src/engine/sim/postgame';
import { applyInjury, canPlayThrough, decideSurgery, healWeek } from '../../src/engine/sim/injuries';
import { activeRoster, allOf, canPlay } from '../../src/engine/league/core';
import { expectedWins, jobOffers, fireUser, takeJob, buyPerk } from '../../src/engine/owner/owner';
import { ACHIEVEMENTS } from '../../src/engine/league/achievements';
import type { League } from '../../src/engine/types';
import { make } from './helpers';

/** Resolves everything a human would have to click, then advances. */
function human(lg: League, until: (lg: League) => boolean, max = 400): void {
  for (let i = 0; i < max && !until(lg); i++) {
    for (const c of [...lg.cards]) resolveCard(lg, c.id, 0);
    if (lg.fired) {
      takeJob(lg, lg.jobs[0].tid);
      continue;
    }
    if (myTurn(lg)) {
      makePick(lg, boardOrder(lg)[0]);
      continue;
    }
    const b = blockers(lg);
    if (b.length) {
      // fall back to staff for roster work
      for (const k of ['cuts', 'depth', 'medical', 'ps'] as const) lg.deleg[k] = 'staff';
      lg.set.autoPlay = true;
      advance(lg);
      lg.set.autoPlay = false;
      continue;
    }
    advance(lg);
  }
}

describe('players', () => {
  it('young players with room improve, old ones decline, on average', () => {
    const lg = make();
    const d = (f: (a: number, room: number) => boolean): number => {
      const l = lg.players.filter((p) => p.tid >= 0 && f(lg.season - p.born, p.pot - p.ovr)).map((p) => yearlyStep(lg, JSON.parse(JSON.stringify(p))));
      return l.reduce((a, b) => a + b, 0) / l.length;
    };
    expect(d((a, r) => a <= 23 && r >= 6)).toBeGreaterThan(1);
    expect(d((a) => a >= 33)).toBeLessThan(-0.8);
  });
  it('retirement risk grows with age', () => {
    const lg = make();
    const p = activeRoster(lg, 0)[0];
    p.pos = 'WR';
    p.ovr = 78;
    p.born = lg.season - 28;
    expect(retireChance(lg, p)).toBe(0);
    p.born = lg.season - 37;
    const a = retireChance(lg, p);
    p.born = lg.season - 40;
    expect(retireChance(lg, p)).toBeGreaterThan(a);
  });
  it('injuries and suspensions keep players out', () => {
    const lg = make();
    const p = activeRoster(lg, 0)[3];
    applyInjury(lg, p, { type: 'Concussion', wks: 1, total: 1, tier: 2, conc: true, plan: 'rest', y: 2026, w: 1 });
    expect(canPlayThrough(p.inj!)).toBe(false);
    expect(canPlay(p)).toBe(false);
    for (let i = 0; i < 6 && p.inj; i++) healWeek(lg);
    expect(canPlay(p)).toBe(true);
    applyInjury(lg, p, { type: 'Broken hand', wks: 5, total: 5, tier: 3, plan: 'rest', surgery: null, y: 2026, w: 1 });
    decideSurgery(p, 'later');
    expect(p.inj!.wks).toBeLessThan(5);
    p.inj = null;
    suspend(lg, p, 2, 'test');
    expect(canPlay(p)).toBe(false);
    lg.cards = [];
    advance(lg);
    expect(p.st).toBe('S');
  });
});

describe('events', () => {
  it('has at least 60 distinct events with 2-4 choices', () => {
    expect(new Set(EVENTS.map((e) => e.id)).size).toBe(EVENTS.length);
    expect(EVENTS.length).toBeGreaterThanOrEqual(60);
    for (const e of EVENTS) {
      expect(e.choices.length, e.id).toBeGreaterThanOrEqual(2);
      expect(e.choices.length, e.id).toBeLessThanOrEqual(4);
    }
  });
  it('every event and every choice can be applied without breaking the league', () => {
    const lg0 = make({ seed: 33 });
    const json = JSON.stringify(lg0);
    let shown = 0;
    for (const e of EVENTS) for (let c = 0; c < e.choices.length; c++) {
      const lg = JSON.parse(json) as League;
      lg.phase = e.ph === 'any' ? 'REG' : e.ph === 'season' ? 'REG' : e.ph[0];
      const x = eligible(lg, { ...e, when: undefined, chainOnly: false, ...(e.chainOnly && !e.who ? { who: (_l, r) => ({ p: r[4], p2: r[5] }) } : {}) });
      if (x === false && e.who) continue;
      pushCard(lg, e, x === false ? null : x);
      const card = lg.cards[lg.cards.length - 1];
      expect(card.title, e.id).not.toMatch(/\{\w+\}|undefined|NaN/);
      expect(card.text, e.id).not.toMatch(/\{\w+\}|undefined|NaN/);
      const r = resolveCard(lg, card.id, c);
      expect(r.length, `${e.id}/${c}`).toBeGreaterThan(3);
      expect(r, `${e.id}/${c}`).not.toMatch(/\{\w+\}|undefined|NaN/);
      expect(audit(lg).filter((m) => !/cannot fill|active players|over the cap/.test(m)), e.id).toEqual([]);
      shown++;
    }
    expect(shown).toBeGreaterThan(100);
  });
  it('trouble finds undisciplined players', () => {
    const lg = make();
    const e = EVENTS.find((x) => x.cat === 'offfield' && x.who)!;
    let low = 0;
    const mean = activeRoster(lg, 0).reduce((a, p) => a + p.r.dis, 0) / 53;
    for (let i = 0; i < 60; i++) {
      const x = e.who!(lg, activeRoster(lg, 0));
      if (x && x.p.r.dis < mean) low++;
    }
    expect(low).toBeGreaterThan(38);
  });
  it('press conferences and talks work once', () => {
    const lg = make();
    const p = openPress(lg, 'pre');
    expect(p.qs.length).toBeGreaterThanOrEqual(2);
    while (lg.press!.at < lg.press!.qs.length) answerPress(lg, 0);
    expect(() => openPress(lg, 'pre')).toThrow();
    const x = activeRoster(lg, 0)[0];
    talkTo(lg, x, 'praise');
    expect(() => talkTo(lg, x, 'praise')).toThrow();
  });
});

describe('career and draft', () => {
  it('a human career runs through a full year including the draft', () => {
    const lg = make({ seed: 5 });
    human(lg, (l) => l.phase === 'COMBINE');
    expect(lg.season).toBe(2027);
    expect(lg.hist.champs[0].y).toBe(2026);
    expect(lg.hist.awards.filter((a) => a.y === 2026).length).toBeGreaterThanOrEqual(8);
    expect(lg.coach.hist).toHaveLength(1);
    // scouting narrows the range
    const p = draftPool(lg)[3];
    const w = (): number => { const v = scoutView(lg, p); return v.hi - v.lo; };
    const before = w();
    lg.draft!.pts = 100;
    scoutPlayer(lg, p.id);
    expect(w()).toBeLessThanOrEqual(before);
    interview(lg, p.id);
    expect(p.sc!.interviewed).toBe(true);
    human(lg, (l) => l.phase === 'DRAFT');
    const d = lg.draft!;
    const nums = d.order.map((id) => lg.picks.find((k) => k.id === id)!.n);
    expect(nums).toEqual(nums.map((_, i) => i + 1));
    expect(d.order.length).toBeGreaterThanOrEqual(220);
    // the worst team picks first in round one unless traded
    const first = lg.picks.find((k) => k.id === d.order[0])!;
    expect(lg.teams[first.orig].hist[0].w).toBeLessThanOrEqual(6);
    simToUser(lg);
    if (myTurn(lg)) {
      const k = onClock(lg)!;
      const top = rankFor(lg, lg.teams[0], draftPool(lg))[0].p;
      makePick(lg, top.id);
      expect(top.tid).toBe(lg.user);
      expect(top.dr!.p).toBe(k.n);
      expect(top.ct!.kind).toBe('rookie');
    }
    human(lg, (l) => l.phase === 'REG');
    expect(audit(lg)).toEqual([]);
    const log = lg.hist.drafts[0].picks.filter((x) => x.r === 1);
    const order = draftPool(lg);
    expect(order.length).toBeGreaterThan(200);
    expect(log).toHaveLength(32);
    void consensus;
  });
  it('a fired coach always gets another job', () => {
    const lg = make();
    lg.phase = 'END';
    fireUser(lg);
    expect(lg.jobs.length).toBeGreaterThan(0);
    expect(jobOffers(lg, true).length).toBeGreaterThan(0);
    takeJob(lg, lg.jobs[0].tid);
    expect(lg.fired).toBe(false);
    expect(lg.user).not.toBe(0);
  });
  it('perks cost skill points and goals match the roster', () => {
    const lg = make();
    lg.coach.sp = 1;
    buyPerk(lg, 'scout');
    expect(() => buyPerk(lg, 'scout')).toThrow();
    expect(expectedWins(lg, lg.teams[0])).toBeGreaterThan(2);
    expect(lg.teams[0].owner.goals.length).toBe(3);
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(40);
  });
  it('every scenario starts legally', () => {
    for (const s of Object.keys(SCENARIOS)) {
      const lg = make({ scenario: s, seed: 3, user: 6 });
      if (s === 'fantasy') {
        expect(fantasyTurn(lg)).not.toBeNull();
        fantasySim(lg, true);
        expect(fantasyTurn(lg)).toBe(6);
        fantasySim(lg, false);
      }
      for (const tm of lg.teams) expect(allOf(lg, tm.tid).length).toBeGreaterThan(46);
      expect(audit(lg).filter((m) => !/over the cap/.test(m)), s).toEqual([]);
    }
  });
  it('the camp start plays preseason first and stops explain themselves', () => {
    const lg = make({ start: 'CAMP', seed: 9 });
    expect(lg.phase).toBe('CAMP');
    simUntil(lg, 'opener');
    expect(lg.stop !== null || lg.phase === 'REG').toBe(true);
    human(lg, (l) => l.phase === 'REG');
    expect(lg.week).toBe(1);
  });
});

it('three seasons with the AI in charge stay legal', () => {
  const lg = make({ user: 4, coach: 'AI', seed: 99, set: { autoPlay: true } });
  const bad: string[] = [];
  for (let i = 0; i < 3; i++) runSeason(lg, (l, w) => bad.push(...audit(l).map((x) => `${l.season} ${w}: ${x}`)));
  expect(bad).toEqual([]);
  expect(JSON.stringify(lg).length).toBeLessThan(12e6);
}, 120000);
