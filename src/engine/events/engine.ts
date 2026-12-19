/** Runs the drama engine: rolls events, queues cards, applies consequences, follows chains. */
import type { EventCard, League, PendingChain, Player } from '../types';
import { chance, rand, randInt, shuffle, weighted } from '../rng';
import { clamp, clamp99 } from '../util';
import { t } from '../../i18n/en';
import { absWeek, activeRoster, addMod, allOf, findP, hype, inSeason, mail, morale, nameOf, news, note, staffOf, teamMorale, teamName, trust, userTeam } from '../league/core';
import { EVENTS, NEW_POS, baseVars, leadership } from './defs';
import type { EventDef, Fx, Outcome, Pair } from './types';
import { grow, refreshOvr } from '../players/progress';
import { applyInjury } from '../sim/injuries';
import { suspend } from '../sim/postgame';
import { cutPlayer } from '../league/roster';
import { retire } from '../history/awards';
import { ownerSells } from '../owner/owner';
import { startNego } from '../contracts/negotiate';
import { calcOvr } from '../players/positions';
import { syncDepth } from '../league/depth';

const byId = new Map(EVENTS.map((e) => [e.id, e]));
export const eventDef = (id: string): EventDef | undefined => byId.get(id);

const phaseOk = (lg: League, e: EventDef): boolean => (e.ph === 'any' ? lg.phase !== 'END' : e.ph === 'season' ? inSeason(lg) : e.ph.includes(lg.phase));
/** Can this event happen now? Returns the chosen players (or {} without players). Used by the roller and by tests. */
export function eligible(lg: League, e: EventDef): Pair | null | false {
  if (!phaseOk(lg, e) || e.chainOnly) return false;
  const now = absWeek(lg);
  if (now - (lg.evLog[e.id] ?? -999) < e.cool) return false;
  if (e.when && !e.when(lg)) return false;
  if (!e.who) return null;
  // nobody gets two cards in a short window
  const roster = allOf(lg, lg.user).filter((p) => p.st === 'A' && now - (lg.evLog[`p${p.id}`] ?? -999) >= 8);
  const x = e.who(lg, roster);
  return x ?? false;
}
/** Weekly roll. Frequency follows the setting; good leadership calms the locker room. */
export function rollEvents(lg: League, base = 0.42): void {
  runChains(lg);
  const tm = userTeam(lg);
  const f = lg.set.evFreq * (lg.set.arcade ? 1.3 : 1);
  if (!chance(lg, clamp(base * f, 0, 0.95)) || lg.cards.length >= 2) return;
  const calm = clamp(1.25 - leadership(lg) / 240 - tm.chem / 400, 0.6, 1.3);
  const pool = EVENTS.map((e) => ({ e, w: (typeof e.w === 'function' ? e.w(lg) : e.w) * (e.cat === 'offfield' || e.cat === 'locker' ? calm : 1) })).filter((x) => x.w > 0 && !x.e.chainOnly && phaseOk(lg, x.e));
  for (let i = 0; i < 12 && pool.length; i++) {
    const c = weighted(lg, pool, (x) => x.w);
    const x = eligible(lg, c.e);
    if (x !== false) {
      pushCard(lg, c.e, x);
      return;
    }
    pool.splice(pool.indexOf(c), 1);
  }
}
export function pushCard(lg: League, e: EventDef, x: Pair | null): EventCard {
  const v = { ...baseVars(lg, x), ...(e.vars?.(lg, x) ?? {}) };
  const card: EventCard = {
    id: lg.nextId++, def: e.id, y: lg.season, w: lg.week, pid: x?.p.id, pid2: x?.p2?.id, tid: lg.user, v, cat: e.cat, title: t(e.title, v), text: t(e.text, v),
    opts: e.choices.map((c) => ({ label: t(c.label, v), hint: t(c.hint, v) })),
  };
  lg.cards.push(card);
  lg.evLog[e.id] = absWeek(lg);
  if (x) lg.evLog[`p${x.p.id}`] = absWeek(lg);
  if (x?.p2) lg.evLog[`p${x.p2.id}`] = absWeek(lg);
  const from = e.cat === 'office' ? userTeam(lg).owner.name : e.cat === 'league' ? t('League office') : e.cat === 'contract' && x ? t('Agent of {n}', { n: nameOf(x.p) }) : x ? nameOf(x.p) : t('Assistant coach');
  mail(lg, from, e.cat === 'office' ? 'owner' : e.cat === 'league' ? 'league' : e.cat === 'contract' ? 'agent' : 'player', card.title, card.text, { card: card.id, link: 'events' });
  return card;
}
function runChains(lg: League): void {
  const now = absWeek(lg);
  const due = lg.chains.filter((c) => c.at <= now);
  lg.chains = lg.chains.filter((c) => c.at > now);
  for (const c of due) {
    const e = byId.get(c.def);
    const p = findP(lg, c.pid);
    if (!e || (c.pid !== undefined && (!p || p.tid !== lg.user))) continue;
    pushCard(lg, e, p ? { p, p2: findP(lg, c.pid2) } : null);
  }
}

/** The user (or the AI in autoplay) picks an option. Returns the result text. */
export function resolveCard(lg: League, cardId: number, opt: number): string {
  const card = lg.cards.find((c) => c.id === cardId);
  if (!card) return '';
  lg.cards = lg.cards.filter((c) => c !== card);
  const e = byId.get(card.def);
  const ch = e?.choices[opt];
  if (!e || !ch) return '';
  const p = findP(lg, card.pid);
  const p2 = findP(lg, card.pid2);
  let text = ch.res ?? '';
  let fx: Fx[] = ch.fx ?? [];
  if (ch.out) {
    const o = pickOutcome(lg, ch.out, p, e);
    text = o.text;
    fx = o.fx;
  }
  if (!p || p.tid === lg.user) applyFx(lg, fx, p, p2, card);
  const res = t(text, card.v);
  lg.flags.events = (lg.flags.events ?? 0) + 1;
  const m = lg.inbox.find((x) => x.card === card.id);
  if (m) {
    m.card = undefined;
    m.read = true;
    m.body = `${card.text}\n\n${t('You chose: {c}', { c: card.opts[opt].label })}\n${res}`;
  }
  news(lg, 'event', p ? '{h} ({n}): {r}' : '{h}: {r}', { h: card.title, r: res, n: p ? nameOf(p) : '' }, { pid: card.pid, tid: lg.user });
  if (p && ['offfield'].includes(e.cat)) note(lg, p, ['charity', 'newborn', 'family', 'robbed', 'crash', 'podcast'].includes(e.id) ? 'praise' : 'incident', card.title);
  return res;
}
/** Good outcomes are listed first: coachable players, leaders and a diplomatic coach tilt the odds. */
function pickOutcome(lg: League, out: Outcome[], p: Player | undefined, e: EventDef): Outcome {
  const tilt = (p ? (p.per.coach - 55) / 260 : 0) + (e.cat === 'locker' ? (leadership(lg) - 62) / 160 : 0) + (lg.coach.perks.diplomat ?? 0) * 0.05;
  return weighted(lg, out, (o) => Math.max(0.05, o.w + (o === out[0] ? tilt : -tilt / Math.max(1, out.length - 1))));
}

export function applyFx(lg: League, fx: Fx[], p: Player | undefined, p2: Player | undefined, card?: EventCard): void {
  const tm = userTeam(lg);
  for (const f of fx) {
    switch (f[0]) {
      case 'mor': if (p) morale(p, f[1]); break;
      case 'mor2': if (p2) morale(p2, f[1]); break;
      case 'team': teamMorale(lg, tm.tid, f[1]); break;
      case 'friends': for (const id of p?.friends ?? []) { const x = findP(lg, id); if (x?.tid === tm.tid) morale(x, f[1]); } break;
      case 'chem': tm.chem = clamp(tm.chem + f[1], 1, 99); break;
      case 'trust': trust(lg, f[1]); break;
      case 'hype': hype(tm, f[1]); break;
      case 'rep': lg.coach.rep = clamp(lg.coach.rep + f[1], 0, 100); break;
      case 'prep': if (p) p.rep = clamp(p.rep + f[1], 0, 100); break;
      case 'susp': if (p) suspend(lg, p, randInt(lg, f[1], f[2]), t('violating league policy')); break;
      case 'bench': if (p && inSeason(lg)) { p.susp += f[1]; note(lg, p, 'suspension', 'Suspended by the team for {g} game(s)', { g: f[1] }); } break;
      case 'inj': if (p && !p.inj) { const w = randInt(lg, f[2], f[3]); applyInjury(lg, p, { type: f[1], wks: w, total: w, tier: w >= 4 ? 3 : 2, plan: 'rest', y: lg.season, w: lg.week }); } break;
      case 'leave': if (p && !p.inj) p.inj = { type: 'Personal leave', wks: f[1], total: f[1], tier: 2, plan: 'rest', conc: true, y: lg.season, w: lg.week }; break;
      case 'ovr': if (p) { grow(lg, p, f[1]); refreshOvr(p); } break;
      case 'ovr2': if (p2) { grow(lg, p2, f[1]); refreshOvr(p2); } break;
      case 'pot': if (p) p.pot = clamp(p.pot + f[1], p.ovr, 99); break;
      case 'attr': if (p) { p.r[f[1]] = clamp99(p.r[f[1]] + f[2]); refreshOvr(p); } break;
      case 'per': if (p) p.per[f[1]] = clamp99(p.per[f[1]] + f[2]); break;
      case 'cash': tm.cash = Math.max(0, tm.cash + f[1]); break;
      case 'dead': tm.dead[lg.season] = (tm.dead[lg.season] ?? 0) + Math.round(lg.cap * f[1]); break;
      case 'mod': addMod(lg, f[1] === 'perf' ? `perf:${tm.tid}` : f[1], f[2], f[3] - 1); break;
      case 'foul': { const g = lg.games.find((x) => x.wk === lg.week && (x.h === tm.tid || x.a === tm.tid)); if (g) addMod(lg, `foul:${g.gid}`, f[1], 1); break; }
      case 'chain': if (chance(lg, f[3])) lg.chains.push({ def: f[1], at: absWeek(lg) + f[2], pid: p?.id, pid2: p2?.id } satisfies PendingChain); break;
      case 'req': if (p) p.tradeReq = f[1] ? true : undefined; break;
      case 'hold': if (p) p.holdout = f[1] ? true : undefined; break;
      case 'raise': if (p?.ct) { const y = p.ct.yrs.find((x) => x.y === lg.season) ?? p.ct.yrs[0]; y.base = Math.max(800, Math.round(y.base * (1 + f[1]) + (f[1] > 0 ? 1500 : 0))); } break;
      case 'deal': if (p && p.ct && p.ct.yrs[p.ct.yrs.length - 1].y >= lg.season) startNego(lg, p, 'extend'); break;
      case 'promise': if (p) p.promise = { kind: f[1], y: lg.season, w: Math.max(lg.week, 0) + f[2] }; break;
      case 'ment': if (p && p2) p.ment = p2.id; break;
      case 'feud': if (p && p2) { if (f[1]) { p.foe = p2.id; p2.foe = p.id; } else if (p.foe === p2.id) { p.foe = undefined; p2.foe = undefined; } } break;
      case 'fat': for (const x of activeRoster(lg, tm.tid)) x.fat = clamp(x.fat + f[1], 0, 100); break;
      case 'fit': if (p) p.fit = clamp(p.fit + f[1], 0, 100); break;
      case 'sick': for (const x of shuffle(lg, activeRoster(lg, tm.tid).filter((q) => !q.inj)).slice(0, f[1])) x.fat = clamp(x.fat + 22 + rand(lg) * 20, 0, 100); break;
      case 'sell': { const o = ownerSells(lg); news(lg, 'owner', '{n} buys the {t}', { n: o.name, t: teamName(tm) }, { tid: tm.tid, big: true }); break; }
      case 'ultimatum': lg.flags.ultimatum = lg.season; break;
      case 'block': if (p) p.block = true; break;
      case 'cut': if (p) cutPlayer(lg, p); break;
      case 'retire': if (p) { retire(lg, p); lg.players = lg.players.filter((x) => x.tid !== -3); syncDepth(lg, tm); } break;
      case 'newpos': if (p && NEW_POS[p.pos]) { p.pos = NEW_POS[p.pos]!; p.ovr = Math.max(40, calcOvr(p.pos, p.r)); p.pot = Math.max(p.ovr, p.pot - 1); syncDepth(lg, tm); } break;
      case 'staff': { const s = staffOf(lg, tm.tid, 'OC'); if (s) { s.mot = clamp99(s.mot + f[1] * 2); s.call = clamp99(s.call + Math.sign(f[1])); } break; }
      case 'staffout': { const s = staffOf(lg, tm.tid, 'OC'); if (s) { lg.staff = lg.staff.filter((x) => x !== s); news(lg, 'coach', '{n} leaves the {t}', { n: s.name, t: teamName(tm) }, { tid: tm.tid }); } break; }
      case 'pts': if (lg.draft) lg.draft.pts += f[1]; break;
      case 'pick': { const y = lg.draft && !lg.draft.done ? lg.draft.y : lg.season + 1; const n = lg.picks.filter((k) => k.y === y && k.r === f[1]).length; lg.picks.push({ id: lg.nextId++, y, r: f[1], orig: tm.tid, own: tm.tid, comp: true, ...(lg.draft?.order.length && lg.draft.y === y ? { n: undefined } : {}) }); if (lg.draft?.order.length && lg.draft.y === y && lg.phase !== 'DRAFT') renumber(lg, y); void n; break; }
      case 'losepick': { const k = lg.picks.filter((x) => x.own === tm.tid && !x.pid && x.r >= f[1]).sort((a, b) => a.y - b.y || a.r - b.r)[0]; if (k) { lg.picks = lg.picks.filter((x) => x !== k); if (lg.draft) lg.draft.order = lg.draft.order.filter((id) => id !== k.id); } break; }
      case 'neutral': { const g = lg.games.find((x) => x.wk === lg.week && x.h === tm.tid && !x.res); if (g) g.neutral = true; break; }
      case 'stadium': tm.fac.stad = Math.min(5, tm.fac.stad + f[1]); break;
      case 'budget': tm.owner.staffBudget = Math.round(tm.owner.staffBudget * (1 + f[1])); break;
      case 'qbswap': if (p2) tm.depth.QB = [p2.id, ...tm.depth.QB.filter((id) => id !== p2.id)]; break;
      case 'captain': if (p) tm.captains = f[1] ? [...new Set([p.id, ...tm.captains])].slice(0, 6) : tm.captains.filter((x) => x !== p.id); break;
      case 'note': if (p) note(lg, p, 'praise', f[1], card?.v); break;
    }
  }
}
function renumber(lg: League, y: number): void {
  const d = lg.draft!;
  const all = lg.picks.filter((k) => k.y === y && !k.pid).sort((a, b) => a.r - b.r || Number(!!a.comp) - Number(!!b.comp) || (a.n ?? 999) - (b.n ?? 999));
  all.forEach((k, i) => (k.n = i + 1));
  d.order = all.map((k) => k.id);
}
/** Autoplay: the staff picks a sensible answer. */
export function autoCards(lg: League): void {
  for (const c of [...lg.cards]) resolveCard(lg, c.id, chance(lg, 0.7) ? Math.min(1, c.opts.length - 1) : 0);
}
