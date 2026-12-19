/** Depth charts: automatic ordering, syncing after roster moves, validation, game-day inactives. */
import type { Depth, DepthSlot, League, Player, Pos, Team } from '../types';
import { SIMILAR, POSITIONS } from '../players/positions';
import { fitDelta, ovrAt } from '../players/fit';
import { activeRoster, canPlay, findP } from './core';

export const SLOTS: DepthSlot[] = [...POSITIONS, 'NB', 'DB6', 'GL', 'KR', 'PR'];
export const SLOT_NAMES: Record<DepthSlot, string> = {
  QB: 'Quarterback', RB: 'Running back', FB: 'Fullback', WR: 'Wide receiver', TE: 'Tight end', LT: 'Left tackle', LG: 'Left guard', C: 'Center', RG: 'Right guard', RT: 'Right tackle',
  DE: 'Edge rusher', DT: 'Defensive tackle', LB: 'Linebacker', CB: 'Cornerback', FS: 'Free safety', SS: 'Strong safety', K: 'Kicker', P: 'Punter', LS: 'Long snapper',
  NB: 'Nickel corner', DB6: 'Dime back', GL: 'Goal-line tackle', KR: 'Kick returner', PR: 'Punt returner',
};
export const PACKAGES: Record<string, DepthSlot[]> = {
  Offense: ['QB', 'RB', 'FB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT'],
  Base: ['DE', 'DT', 'LB', 'CB', 'FS', 'SS'],
  Nickel: ['NB'], Dime: ['DB6'], 'Goal line': ['GL'],
  Special: ['K', 'P', 'LS', 'KR', 'PR'],
};
/** How many players of a slot are on the field in the base look. */
export const SLOT_STARTERS: Partial<Record<DepthSlot, number>> = { WR: 3, DE: 2, DT: 2, LB: 3, CB: 2 };
export const startersAt = (s: DepthSlot): number => SLOT_STARTERS[s] ?? 1;

const eligible: Partial<Record<DepthSlot, Pos[]>> = { NB: ['CB', 'SS', 'FS'], DB6: ['CB', 'SS', 'FS'], GL: ['DT', 'DE'], KR: ['RB', 'WR', 'CB', 'FS', 'SS'], PR: ['WR', 'RB', 'CB', 'FS', 'SS'] };

/** Rating of a player in a depth slot. */
export function slotRating(p: Player, s: DepthSlot): number {
  switch (s) {
    case 'NB': return p.pos === 'CB' ? p.ovr + (p.arch === 'Slot Corner' ? 3 : 0) : ovrAt(p, 'CB') - 2;
    case 'DB6': return Math.max(ovrAt(p, 'CB'), ovrAt(p, 'FS'));
    case 'GL': return p.r.shd * 0.6 + p.r.str * 0.4;
    case 'KR': return p.r.spd * 0.5 + p.r.elu * 0.35 + p.r.car * 0.15 - Math.max(0, p.ovr - 82) * 1.2;
    case 'PR': return p.r.spd * 0.35 + p.r.elu * 0.45 + p.r.cth * 0.2 - Math.max(0, p.ovr - 82) * 1.2;
    default: return ovrAt(p, s as Pos);
  }
}
function candidates(list: Player[], s: DepthSlot): Player[] {
  const el = eligible[s];
  if (el) return list.filter((p) => el.includes(p.pos));
  const own = list.filter((p) => p.pos === s);
  const need = startersAt(s) + (s === 'K' || s === 'P' || s === 'LS' || s === 'FB' ? 0 : 1);
  if (own.length >= need) return own;
  const alt = list.filter((p) => SIMILAR[s as Pos].includes(p.pos)).sort((a, b) => ovrAt(b, s as Pos) - ovrAt(a, s as Pos));
  return [...own, ...alt.slice(0, 3)];
}
const usable = (p: Player): number => (canPlay(p) ? 0 : -60);

/** Best possible depth chart. `noise` (0..6) models a weaker staff ordering players. */
export function autoDepth(lg: League, tm: Team, noise: (p: Player) => number = () => 0): Depth {
  const list = activeRoster(lg, tm.tid);
  const d = {} as Depth;
  for (const s of SLOTS) {
    const score = (p: Player): number => slotRating(p, s) + fitDelta(p, tm) + (p.mor - 70) * 0.02 + noise(p) + usable(p) + (p.inj ? -4 : 0);
    d[s] = candidates(list, s).map((p) => [p, score(p)] as const).sort((a, b) => b[1] - a[1]).map(([p]) => p.id);
    if (s === 'KR' || s === 'PR') d[s] = d[s].slice(0, 4);
  }
  const base = d.CB.slice(0, 2);
  const nb = d.NB.filter((id) => !base.includes(id) && id !== d.FS[0] && id !== d.SS[0]);
  d.NB = nb.slice(0, 5);
  d.DB6 = d.DB6.filter((id) => !base.includes(id) && id !== d.FS[0] && id !== d.SS[0] && id !== nb[0]).slice(0, 5);
  const dt = d.DT.slice(0, 2);
  d.GL = d.GL.filter((id) => !dt.includes(id) && !d.DE.slice(0, 2).includes(id)).slice(0, 4);
  return d;
}

/** Keeps the user's order but drops departed players and slots in new ones. */
export function syncDepth(lg: League, tm: Team): void {
  const list = activeRoster(lg, tm.tid);
  const ok = new Set(list.map((p) => p.id));
  const auto = autoDepth(lg, tm);
  for (const s of SLOTS) {
    const cur = (tm.depth[s] ?? []).filter((id) => ok.has(id));
    const missing = auto[s].filter((id) => !cur.includes(id));
    if (!cur.length) tm.depth[s] = auto[s];
    else {
      for (const id of missing) {
        const p = findP(lg, id)!;
        const r = slotRating(p, s);
        let i = cur.length;
        // newcomers never jump ahead of the user's chosen starters
        while (i > startersAt(s) && slotRating(findP(lg, cur[i - 1])!, s) < r) i--;
        cur.splice(i, 0, id);
      }
      tm.depth[s] = cur;
    }
  }
}

/** Game-day actives: 46 (48 with 8 linemen; simplified to 46). Returns the ids that sit. */
export function autoInactives(lg: League, tm: Team): number[] {
  const list = activeRoster(lg, tm.tid);
  const out = list.filter((p) => !canPlay(p)).map((p) => p.id);
  const rank = new Map<number, number>();
  for (const s of SLOTS) {
    const n = startersAt(s);
    (tm.depth[s] ?? []).forEach((id, i) => {
      if (out.includes(id)) return;
      const v = i < n ? 100 : i < n * 2 ? 60 : i < n * 3 ? 30 : 10;
      rank.set(id, Math.max(rank.get(id) ?? 0, s === 'KR' || s === 'PR' ? (i === 0 ? 70 : 0) : v));
    });
  }
  const rest = list.filter((p) => !out.includes(p.id)).sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0) || a.ovr - b.ovr);
  while (list.length - out.length > 46 && rest.length) out.push(rest.shift()!.id);
  return out;
}
export function inactivesFor(lg: League, tm: Team): Set<number> {
  const auto = autoInactives(lg, tm);
  if (!tm.inactive) return new Set(auto);
  const set = new Set(tm.inactive.filter((id) => findP(lg, id)?.tid === tm.tid));
  for (const p of activeRoster(lg, tm.tid)) if (!canPlay(p)) set.add(p.id);
  const active = activeRoster(lg, tm.tid).length - set.size;
  if (active > 46) for (const id of auto) if (activeRoster(lg, tm.tid).length - set.size > 46) set.add(id);
  return set;
}

/** Problems that make a depth chart unusable for the next game. */
export function depthProblems(lg: League, tm: Team): DepthSlot[] {
  const bad: DepthSlot[] = [];
  for (const s of SLOTS) {
    if (s === 'FB' || s === 'NB' || s === 'DB6' || s === 'GL' || s === 'KR' || s === 'PR') continue;
    const ready = (tm.depth[s] ?? []).filter((id) => {
      const p = findP(lg, id);
      return p && p.tid === tm.tid && canPlay(p);
    });
    if (ready.length < startersAt(s) - (s === 'LB' || s === 'WR' ? 1 : 0)) bad.push(s);
  }
  return bad;
}
