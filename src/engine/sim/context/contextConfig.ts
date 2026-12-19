/**
 * Every constant of the game-context & psychology layer (spec 9.6). "pts" are rating points added to a unit's
 * effective ratings; multipliers apply to probabilities. The psych setting scales all of it (Off 0, Realistic 1, Dramatic 1.8).
 */
export const CTX = {
  psychScale: [0, 1, 1.8],

  home: {
    edge: 0.45, // pts for the home team on both sides of the ball
    travelPer1000mi: 0.16,
    tz: 0.14, // per time zone crossed
    shortWeek: 0.5, // extra for the visitor on Thursday
    bye: 0.5, // rested team
    altitudeFatigue: 1.35, // visitor fatigue multiplier above 4000 ft
    climate: 0.6, // warm/dome team in snow or cold wind
  },

  attendance: { base: 0.79, hype: 0.0021, win: 0.1, opp: 0.03, rival: 0.03, playoff: 0.09, price: -0.0011, weather: -0.045, market: 0.012, prime: 0.015, stad: 0.008, min: 0.45 },

  crowd: {
    start: 0.62, // share of passion*attendance used as resting level
    importance: { normal: 1, rival: 1.08, prime: 1.06, playoff: 1.16 },
    dome: 1.08,
    decay: 0.1, // pull to the resting level per play
    bigPlay: 9, stop: 11, turnover: 16, td: 14, sack: 7, badCall: 8, awayBig: -7, awayTd: -13, lateClose: 12,
    blowoutQuiet: -22, blowoutMargin: 17,
    falseStart: 1.5, // extra false-start multiplier at intensity 100 relative to 50
    pressure: 0.045, // extra pressure probability vs. the visiting offence at intensity 100
    homeDef: 1.0, // pts at intensity 100 relative to 50
    leaveEarly: 0.16, // share of fans who leave in a late blowout
  },

  momentum: { decay: 0.955, cap: 100, pts: 1.6, big: 12, td: 20, fg: 6, sack: 7, turnover: 26, fourthStop: 22, fourthConv: 12, special: 26, safety: 22, threeOut: 5, timeoutCalm: 0.45 },

  mind: {
    minLead: 14, // points, scaled by time left
    stick: 0.55,
    killer: { base: 0.2, comp: 0.012, lead: 0.007, disc: 0.004, mot: 0.006, attack: 0.12, clock: -0.06 },
    cocky: { base: 0.15, ego: 0.011, disc: 0.011, cmp: 0.004, young: 0.025, lead: 0.007, chem: 0.004, early: 0.08, attack: -0.05, clock: 0.05, praise: 0.25 },
    wake: 0.45, panicShrink: 0.45, panic: 0.35,
    fight: { base: 0.34, comp: 0.011, lead: 0.006, mor: 0.005, aggr: 0.1 },
    quit: { base: 0.1, mor: 0.008, chem: 0.007, late: 0.22, rest: 0.1 },
    fx: {
      neutral: { off: 0, def: 0, pen: 1, taunt: 1, drop: 1, cmp: 0, int: 1, deep: 0 },
      killer: { off: 1.5, def: 1.3, pen: 0.92, taunt: 0.8, drop: 0.95, cmp: 2, int: 0.95, deep: 0 },
      cocky: { off: -3.2, def: -3.6, pen: 1.45, taunt: 3.2, drop: 1.35, cmp: -3, int: 1.15, deep: 0.02 },
      panic: { off: -2.2, def: -1.6, pen: 1.2, taunt: 1, drop: 1.2, cmp: -8, int: 1.15, deep: -0.03 },
      fight: { off: 1.1, def: 1.0, pen: 1.08, taunt: 1.1, drop: 1, cmp: 1, int: 1.22, deep: 0.07 },
      quit: { off: -3.4, def: -3.6, pen: 1.12, taunt: 1.3, drop: 1.2, cmp: -3, int: 1.1, deep: 0 },
    },
  },

  clutch: { perPoint: 0.075, playoffNerves: -0.9, prime: 0.02 }, // pts per composure point away from 75
  kicker: { ice: 0.0016, crowd: 0.03, clutch: 0.0022 },
  rivalry: { effort: 0.35, foul: 1.25, revenge: 1.5 },
  anger: { plays: 12, effort: 0.8, pen: 1.4 },
  speech: { pts: 1.5, backfire: -1.6, snaps: 45 },
} as const;

export type Mind = keyof typeof CTX.mind.fx;
