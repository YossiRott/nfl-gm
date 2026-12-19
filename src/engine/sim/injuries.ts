/** Injury model: types per body part, severity tiers, healing, play-through risk, surgery. */
import type { Injury, League, Player } from '../types';
import { chance, gauss, rand, weighted, type RngHost } from '../rng';
import { clamp, clamp99 } from '../util';
import { mail, nameOf, note, teamName } from '../league/core';
import { recoveryFactor, staffVal } from '../staff/staff';
import { t } from '../../i18n/en';
import { hashSeed } from '../rng';

interface Kind { type: string; w: number; wks: [number, number]; tier: number; conc?: boolean; surg?: boolean; skill?: number }
export const INJURIES: Kind[] = [
  { type: 'Stinger', w: 12, wks: [0, 0], tier: 1 }, { type: 'Bruised ribs', w: 7, wks: [1, 2], tier: 2 }, { type: 'Ankle sprain', w: 17, wks: [1, 3], tier: 2 }, { type: 'Hamstring strain', w: 16, wks: [1, 4], tier: 2 },
  { type: 'Concussion', w: 10, wks: [1, 2], tier: 2, conc: true }, { type: 'Groin strain', w: 7, wks: [1, 3], tier: 2 }, { type: 'Knee sprain', w: 8, wks: [2, 5], tier: 2 }, { type: 'Calf strain', w: 6, wks: [1, 3], tier: 2 },
  { type: 'Back spasms', w: 4, wks: [1, 2], tier: 2 }, { type: 'Sprained shoulder', w: 6, wks: [1, 4], tier: 2 }, { type: 'High ankle sprain', w: 6, wks: [4, 7], tier: 3 }, { type: 'Broken hand', w: 4, wks: [3, 6], tier: 3, surg: true },
  { type: 'MCL tear', w: 4.5, wks: [4, 8], tier: 3 }, { type: 'Dislocated shoulder', w: 2.5, wks: [4, 9], tier: 3, surg: true }, { type: 'Torn meniscus', w: 2.5, wks: [4, 8], tier: 3, surg: true }, { type: 'Foot fracture', w: 2, wks: [7, 11], tier: 3, surg: true },
  { type: 'Torn pectoral', w: 1.4, wks: [16, 24], tier: 4, surg: true, skill: 1 }, { type: 'ACL tear', w: 2.4, wks: [34, 46], tier: 4, surg: true, skill: 2 }, { type: 'Achilles rupture', w: 1.1, wks: [38, 52], tier: 4, surg: true, skill: 3 },
  { type: 'Broken leg', w: 0.9, wks: [22, 34], tier: 4, surg: true, skill: 1 }, { type: 'Multi-ligament knee injury', w: 0.2, wks: [50, 70], tier: 5, surg: true, skill: 7 }, { type: 'Spinal injury', w: 0.12, wks: [40, 80], tier: 5, skill: 8 },
];
export function rollInjury(h: RngHost, y: number, w: number, hard = 1): Injury {
  const k = weighted(h, INJURIES, (x) => x.w * (x.tier >= 4 ? hard : 1));
  const wks = k.wks[0] + Math.floor(rand(h) * (k.wks[1] - k.wks[0] + 1));
  return { type: k.type, wks, total: wks, tier: k.tier, plan: 'rest', surgery: k.surg ? null : undefined, conc: k.conc, y, w };
}
export const kindOf = (type: string): Kind | undefined => INJURIES.find((k) => k.type === type);
/** Can he try to play through it? Concussion protocol and long injuries never allow it. */
export const canPlayThrough = (i: Injury): boolean => !i.conc && i.tier <= 3 && i.wks <= 3 && i.wks > 0;
/** Rating points lost while playing hurt. */
export const hurtPenalty = (i: Injury | null): number => (i && i.plan === 'play' ? 2 + i.wks * 2 : 0);
/** Medical director's estimate in weeks; a weak staff is less precise. */
export function estimate(lg: League, p: Player): [number, number] {
  const i = p.inj;
  if (!i) return [0, 0];
  const q = staffVal(lg, Math.max(0, p.tid), 'MD', 'med');
  const spread = clamp(Math.round((i.total * (95 - q)) / 110), 0, 8);
  const bias = (hashSeed(p.id, i.y, i.w) % 3) - 1;
  return [Math.max(1, i.wks - spread + (spread > 1 ? bias : 0)), Math.max(1, i.wks + spread)];
}

export function applyInjury(lg: League, p: Player, inj: Injury): void {
  if (inj.tier === 1) return;
  p.inj = inj;
  p.injHist.unshift({ y: inj.y, t: inj.type, w: inj.total });
  if (p.injHist.length > 12) p.injHist.length = 12;
  note(lg, p, 'injury', '{t}: out about {w} weeks', { t: inj.type, w: inj.total });
  const loss = kindOf(inj.type)?.skill ?? 0;
  if (loss) {
    // serious injuries leave a mark on athleticism (smaller for young players)
    const f = clamp((lg.season - p.born - 20) / 9, 0.4, 1.6);
    for (const a of ['spd', 'acc', 'agi', 'jmp'] as const) p.r[a] = clamp99(p.r[a] - loss * f * (0.6 + rand(lg) * 0.6));
    p.r.inj = clamp99(p.r.inj + 5 + loss);
  } else p.r.inj = clamp99(p.r.inj + 1);
}

/** Weekly healing. Returns players who are healthy again. */
export function healWeek(lg: League): Player[] {
  const back: Player[] = [];
  for (const p of lg.players) {
    p.fat = Math.max(0, p.fat - 34);
    if (!p.inj) continue;
    const i = p.inj;
    const rec = p.tid >= 0 ? recoveryFactor(lg, lg.teams[p.tid]) : 1;
    let step = rec > 1 && chance(lg, rec - 1) ? 2 : rec < 1 && chance(lg, 1 - rec) ? 0 : 1;
    if (i.surgery === 'later' && i.total > 6 && chance(lg, 0.25)) step = 0;
    if (i.plan === 'play' && chance(lg, 0.5)) step = 0;
    i.wks -= step;
    if (i.wks <= 0) {
      p.inj = null;
      back.push(p);
      if (p.tid === lg.user && p.st !== 'P') mail(lg, t('Medical staff'), 'medical', t('{name} is healthy', { name: nameOf(p) }), t('{name} ({pos}) has recovered from his {inj} and is cleared to play.', { name: nameOf(p), pos: p.pos, inj: i.type.toLowerCase() }) + (p.st === 'I' ? ` ${t('He can come off injured reserve.')}` : ''), { link: `player/${p.id}` });
    }
  }
  return back;
}

/** Surgery now = a little longer today, safer later. Surgery later = back sooner but with setbacks and higher re-injury risk. */
export function decideSurgery(p: Player, when: 'now' | 'later'): void {
  if (!p.inj) return;
  p.inj.surgery = when;
  p.inj.needs = false;
  if (when === 'now') {
    p.inj.wks += p.inj.tier >= 4 ? 0 : 2;
    p.inj.total += p.inj.tier >= 4 ? 0 : 2;
    p.r.inj = clamp99(p.r.inj - 4);
  } else {
    p.inj.wks = Math.max(1, Math.round(p.inj.wks * 0.75));
    p.r.inj = clamp99(p.r.inj + 9);
  }
}
/** Should the medical staff let him play? Used by AI teams and delegated decisions. */
export function staffMedical(lg: League, p: Player): void {
  if (!p.inj) return;
  if (p.inj.surgery === null) decideSurgery(p, 'now');
  p.inj.needs = false;
  p.inj.plan = canPlayThrough(p.inj) && p.inj.wks <= 1 && p.ovr >= 80 && p.r.tou + gauss(lg, 0, 10) > 78 ? 'play' : 'rest';
}
export const injLine = (lg: League, p: Player): string => t('{name} ({pos}, {team}): {inj}', { name: nameOf(p), pos: p.pos, team: p.tid >= 0 ? teamName(lg.teams[p.tid]) : '-', inj: p.inj?.type ?? '' });
