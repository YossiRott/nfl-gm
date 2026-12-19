/** Prints league-wide simulation averages. Usage: npx tsx scripts/calib.ts [games] */
import { createLeague } from '../src/engine/league/create';
import { quickSim } from '../src/engine/sim/run';

const N = Number(process.argv[2] ?? 1000);
const t0 = performance.now();
const lg = createLeague({ user: 0, coach: 'Test', seed: 7 });
console.log('create ms', Math.round(performance.now() - t0));
lg.user = -1;
const a: Record<string, number> = {};
const add = (k: string, v: number): void => void (a[k] = (a[k] ?? 0) + v);
const t1 = performance.now();
let big = 0, blown = 0, strong = 0, strongW = 0, ties = 0;
const scores: number[] = [];
for (let i = 0; i < N; i++) {
  const g = { ...lg.games[i % lg.games.length], gid: 10000 + i };
  const gs = quickSim(lg, g);
  const eh = lg.teams[g.h].elo, ea = lg.teams[g.a].elo;
  const [x, y] = [gs.side[0].score, gs.side[1].score];
  scores.push(x, y);
  if (x === y) ties++;
  add('homeW', y > x ? 1 : y === x ? 0.5 : 0);
  if (Math.abs(eh - ea) > 170) { strong++; if ((eh > ea) === (y > x)) strongW++; }
  for (const s of [0, 1] as const) {
    const b = gs.side[s].box;
    for (const k of ['plays', 'ry', 'ra', 'py', 'pa', 'pc', 'sk', 'int', 'fl', 'pen', 'peny', 'fd', 'fga', 'fgm', 'punts', 'fs'] as const) add(k, b[k]);
    add('pts', gs.side[s].score); add('td3c', b.td3[0]); add('td3a', b.td3[1]); add('td4a', b.td4[1]); add('td4c', b.td4[0]); add('rztd', b.rz[0]); add('rza', b.rz[1]); add('sky', b.sky); add('top', b.top);
    add('fs' + s, b.fs); add('cocky', gs.side[s].cockyDrives); add('ds', gs.side[s].ds);
    if (gs.big4[s] >= 17) { big++; if (gs.side[s].score < gs.side[1 - s].score) blown++; }
    for (const id in gs.side[s].lines) { const l = gs.side[s].lines[id]; add('drp', l.drp ?? 0); add('pd', l.pd ?? 0); if ((l.ra ?? 0) > 0 && lg.players.find((p) => p.id === +id)?.pos === 'QB') add('qbry', l.ry ?? 0); }
  }
  add('inj', gs.inj.filter((q) => q.w > 0).length); add('ej', gs.side[0].ejected.length + gs.side[1].ejected.length); add('susp', gs.susp.length);
}
const ms = performance.now() - t1;
const T = 2 * N;
const f = (x: number, d = 2): string => x.toFixed(d);
console.log(`${f(ms / N)} ms/game`);
console.log(`pts ${f(a.pts / T)} plays ${f(a.plays / T)} comp% ${f((100 * a.pc) / a.pa)} ypa ${f((a.py + a.sky) / a.pa)} ypc ${f(a.ry / a.ra)} att ${f(a.pa / T)} car ${f(a.ra / T)} sacks ${f(a.sk / T)} int ${f(a.int / T)} fl ${f(a.fl / T)}`);
console.log(`pen ${f(a.pen / T)} (${f(a.peny / T)}y) fg% ${f((100 * a.fgm) / a.fga)} fga ${f(a.fga / T)} punts ${f(a.punts / T)} fd ${f(a.fd / T)} 3rd ${f((100 * a.td3c) / a.td3a)} 4th ${f((100 * a.td4c) / a.td4a)} att4 ${f(a.td4a / T)} rz ${f((100 * a.rztd) / a.rza)} top ${f(a.top / T / 60)}`);
console.log(`home% ${f((100 * a.homeW) / N)} ties ${ties} strong% ${f((100 * strongW) / strong)} (${strong}) fs away ${f(a.fs0 / N)} home ${f(a.fs1 / N)} cocky/g ${f(a.cocky / N)} drives ${f(a.ds / T)} inj/g ${f(a.inj / N)} ej ${a.ej} susp ${a.susp} blown17 ${f((100 * blown) / big)}% of ${big}  drops ${f(a.drp / T)} pd ${f(a.pd / T)} qb rush ${f(a.qbry / T)}`);
scores.sort((p, q) => p - q);
console.log('score pctiles', [0.05, 0.25, 0.5, 0.75, 0.95, 0.99].map((q) => scores[Math.floor(q * scores.length)]).join(' '));
