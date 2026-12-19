import { describe, expect, it } from 'vitest';
import { buildContract, capHit, capSheet, contractEnd, deadOnCut, deadOnTrade, marketApy, restructure, restructureGain, rookieContract, tagPrice, totalOf, vetMin, yearOf } from '../../src/engine/contracts/cap';
import { askPayCut, demand, makeOffer, offerUtility, startNego, validateOffer, extendContract } from '../../src/engine/contracts/negotiate';
import { applyTag } from '../../src/engine/ai/freeagency';
import { evalTrade, executeTrade, packageValue, pickValue, playerValue, priceFor, shopPlayer, validateTrade } from '../../src/engine/ai/trades';
import { cutPlayer, placeIR, activateIR, toPracticeSquad, PS_LIMIT } from '../../src/engine/league/roster';
import { allOf, activeRoster } from '../../src/engine/league/core';
import { make } from './helpers';

const CAP = 301200;
describe('contracts', () => {
  const c = buildContract({ yrs: 4, apy: 20000, gtd: 0.5, bonus: 0.25 }, 2026, 'vet', 1300, CAP);
  it('adds up and prorates the bonus', () => {
    expect(c.yrs).toHaveLength(4);
    expect(Math.abs(totalOf(c) - 80000)).toBeLessThan(10);
    for (const y of c.yrs) expect(y.sb).toBe(5000);
    expect(contractEnd(c)).toBe(2029);
  });
  it('never prorates over more than five years and supports void years', () => {
    const l = buildContract({ yrs: 7, apy: 10000, gtd: 0.3, bonus: 0.2 }, 2026, 'vet', 1300, CAP);
    expect(l.yrs.filter((y) => y.sb > 0)).toHaveLength(5);
    const v = buildContract({ yrs: 2, apy: 10000, gtd: 0.3, bonus: 0.3, voidYrs: 3 }, 2026, 'vet', 1300, CAP);
    expect(v.yrs).toHaveLength(5);
    expect(contractEnd(v)).toBe(2027);
    expect(v.yrs[0].sb).toBe(1200);
  });
  it('dead money: full acceleration before June 1, split after', () => {
    const pre = deadOnCut(c, 2027, false);
    const post = deadOnCut(c, 2027, true);
    expect(pre.now + pre.next).toBe(post.now + post.next);
    expect(pre.now - post.now).toBe(10000);
    expect(post.next).toBe(10000);
    expect(pre.save).toBe(capHit({ ct: c }, 2027) - pre.now);
    expect(deadOnTrade(c, 2027, false).now).toBe(15000);
  });
  it('restructure moves money to later years without changing the total', () => {
    const x = buildContract({ yrs: 4, apy: 20000, gtd: 0.5, bonus: 0.25 }, 2026, 'vet', 1300, CAP);
    const before = totalOf(x);
    const hit = capHit({ ct: x }, 2026);
    const g = restructureGain(x, 2026, 1300);
    const gain = restructure(x, 2026, 1300);
    expect(gain).toBe(g.gain);
    expect(Math.abs(totalOf(x) - before)).toBeLessThan(5);
    expect(hit - capHit({ ct: x }, 2026)).toBeGreaterThan(gain * 0.97);
  });
  it('rookie scale falls with the pick and gives round one an option', () => {
    let last = Infinity;
    for (const n of [1, 10, 32, 64, 150, 250]) {
      const r = rookieContract(n, Math.ceil(n / 32), 2027, CAP);
      expect(totalOf(r)).toBeLessThanOrEqual(last);
      last = totalOf(r);
      expect(r.yrs).toHaveLength(4);
      expect(!!r.opt5).toBe(n <= 32);
    }
  });
  it('extension keeps the old years and adds new ones', () => {
    const e = extendContract(c, { yrs: 3, apy: 25000, gtd: 0.4, bonus: 0.2 }, 2027, 1300, CAP);
    expect(contractEnd(e)).toBe(2032);
    expect(yearOf(e, 2027)!.sb).toBeGreaterThan(5000);
  });
});

describe('cap sheet, tags, cuts', () => {
  it('cutting moves dead money onto the books', () => {
    const lg = make();
    const p = activeRoster(lg, 0).filter((x) => deadOnCut(x.ct, lg.season, true).now > 1000)[0];
    const d = deadOnCut(p.ct, lg.season, true);
    const b = capSheet(lg, 0);
    cutPlayer(lg, p);
    const a = capSheet(lg, 0);
    expect(a.dead - b.dead).toBe(d.now);
    expect(a.space - b.space).toBeCloseTo(d.save, -1);
    expect(lg.teams[0].depth.QB).not.toContain(p.id);
  });
  it('tags cost more than the market average and upset the player', () => {
    const lg = make();
    const p = activeRoster(lg, 0).sort((a, b) => b.ovr - a.ovr)[0];
    expect(tagPrice(lg, p, 'tag')).toBeGreaterThanOrEqual(tagPrice(lg, p, 'ttag'));
    const m = p.mor;
    applyTag(lg, p, 'tag');
    expect(p.ct!.kind).toBe('tag');
    expect(p.ct!.yrs).toHaveLength(1);
    expect(p.mor).toBeLessThan(m);
  });
  it('roster moves respect limits', () => {
    const lg = make();
    const p = activeRoster(lg, 0)[0];
    expect(() => placeIR(lg, p)).toThrow();
    p.inj = { type: 'MCL tear', wks: 6, total: 6, tier: 3, plan: 'rest', y: 2026, w: 1 };
    placeIR(lg, p);
    expect(p.st).toBe('I');
    expect(() => activateIR(lg, p)).toThrow();
    expect(allOf(lg, 0).filter((x) => x.st === 'P').length).toBeLessThanOrEqual(PS_LIMIT);
    const fa = lg.players.filter((x) => x.tid === -1 && x.exp <= 2);
    expect(() => { for (const x of fa.slice(0, 20)) toPracticeSquad(lg, x, 0); }).toThrow(/full/);
  });
});

describe('negotiation', () => {
  it('accepts a fair offer, counters a weak one, walks from insults', () => {
    const lg = make();
    lg.teams[0].adj += 200000;
    lg.teams[0].cash = 500000;
    const p = activeRoster(lg, 0).filter((x) => contractEnd(x.ct) > lg.season && marketApy(lg, x) > 8000 && x.ct!.kind !== 'rookie')[0];
    const n = startNego(lg, p, 'extend');
    expect(makeOffer(lg, p, { ...n.ask, apy: Math.max(vetMin(p.exp, lg.cap), Math.round(n.ask.apy * 0.8)) })).toBe('counter');
    expect(makeOffer(lg, p, { ...lg.nego[p.id].ask })).toBe('accept');
    const q = activeRoster(lg, 0).filter((x) => x !== p && x.ovr >= 76 && marketApy(lg, x) > 8000)[0];
    startNego(lg, q, 'extend');
    let r = '';
    for (let i = 0; i < 8 && r !== 'walk'; i++) r = makeOffer(lg, q, { yrs: 1, apy: vetMin(q.exp, lg.cap), gtd: 0, bonus: 0 });
    expect(r).toBe('walk');
    expect(() => makeOffer(lg, q, { ...lg.nego[q.id].ask })).toThrow();
  });
  it('more money and guarantees always raise utility', () => {
    const lg = make();
    const p = activeRoster(lg, 3)[5];
    const ask = demand(lg, p, 0, 'fa');
    const u = (o: object): number => offerUtility(lg, p, { ...ask, ...o }, ask);
    expect(u({ apy: ask.apy * 1.2 })).toBeGreaterThan(u({}));
    expect(u({ gtd: Math.min(1, ask.gtd + 0.2) })).toBeGreaterThan(u({}));
  });
  it('rejects illegal offers', () => {
    const lg = make();
    const p = lg.players.find((x) => x.tid === -1)!;
    expect(() => validateOffer(lg, p, { yrs: 9, apy: 5000, gtd: 0, bonus: 0 }, 'fa')).toThrow();
    expect(() => validateOffer(lg, p, { yrs: 1, apy: 1, gtd: 0, bonus: 0 }, 'fa')).toThrow();
  });
  it('a pay cut lowers the salary or the mood', () => {
    const lg = make();
    const p = activeRoster(lg, 0).sort((a, b) => capHit(b, 2026) - capHit(a, 2026))[0];
    const h = capHit(p, 2026);
    const m = p.mor;
    const ok = askPayCut(lg, p, 0.3);
    if (ok) expect(capHit(p, 2026)).toBeLessThan(h);
    else expect(p.mor).toBeLessThan(m);
  });
});

describe('trades', () => {
  it('three bad players never buy a star', () => {
    const lg = make();
    const star = lg.players.filter((p) => p.tid === 5 && p.st === 'A').sort((a, b) => playerValue(lg, b, lg.teams[5], 'out') - playerValue(lg, a, lg.teams[5], 'out'))[0];
    const junk = activeRoster(lg, 0).filter((p) => p.ovr <= 70).slice(0, 3).map((p) => p.id);
    expect(evalTrade(lg, 5, { players: junk, picks: [] }, { players: [star.id], picks: [] }).ok).toBe(false);
  });
  it('earlier rounds are worth more and quantity has diminishing returns', () => {
    const lg = make();
    const pk = (r: number): number => pickValue(lg, lg.picks.find((k) => k.r === r && k.own === 3 && k.y === 2027)!);
    for (let r = 1; r < 7; r++) expect(pk(r)).toBeGreaterThan(pk(r + 1));
    expect(packageValue([100, 100, 100])).toBeLessThan(300);
  });
  it('shop and price tools return valid deals that can be executed', () => {
    const lg = make();
    const p = activeRoster(lg, 0).filter((x) => x.pos === 'WR' || x.pos === 'CB').sort((a, b) => b.ovr - a.ovr)[0];
    const o = shopPlayer(lg, p.id);
    for (const x of o) expect(() => validateTrade(lg, x.tid, { players: [p.id], picks: [] }, x.get)).not.toThrow();
    if (o.length) {
      executeTrade(lg, o[0].tid, { players: [p.id], picks: [] }, o[0].get);
      expect(p.tid).toBe(o[0].tid);
      for (const k of o[0].get.picks) expect(lg.picks.find((z) => z.id === k)!.own).toBe(0);
    }
    const t = activeRoster(lg, 8).filter((x) => x.ovr >= 74 && x.ovr <= 80)[0];
    const price = priceFor(lg, t.id);
    if (price) expect(evalTrade(lg, 8, price, { players: [t.id], picks: [] }).ok).toBe(true);
  });
  it('closes after the deadline', () => {
    const lg = make();
    lg.week = 12;
    expect(() => validateTrade(lg, 3, { players: [], picks: [lg.picks.find((k) => k.own === 0)!.id] }, { players: [], picks: [] })).toThrow(/deadline/);
  });
});
