/**
 * Build-time data pipeline (npm run data:build). The ONLY code in this project that touches the network.
 * Sources: nflverse-data releases on GitHub; head coaches from the nflverse schedule; coordinators from Wikipedia's
 * "List of current NFL ... coordinators" pages (nflverse has no coordinator data). Raw downloads are cached in .data-cache/.
 * Use `npm run data:build -- --fresh` to ignore the cache.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { asyncBufferFromFile, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import sharp from 'sharp';
import { deriveAll, emptyRaw, type RawPlayer, type RawStats } from '../src/engine/players/deriveRatings';
import { POS, POSITIONS, ATTRS } from '../src/engine/players/positions';
import type { Pos, StatKey } from '../src/engine/types';
import { TEAM_STATIC, SCHEMES } from './team-static';
import { REAL_RECORDS } from './records';

const BASE = 'https://github.com/nflverse/nflverse-data/releases/download';
const CACHE = '.data-cache';
const fresh = process.argv.includes('--fresh');
const UA = { 'User-Agent': 'nfl-gm-data-build/1.0' };
type Row = Record<string, string>;

async function download(url: string, file: string): Promise<string | null> {
  const path = `${CACHE}/${file}`;
  if (existsSync(path) && !fresh) return path;
  try {
    const res = await fetch(url, { headers: UA });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    let buf: Buffer = Buffer.from(await res.arrayBuffer());
    if (url.endsWith('.gz')) buf = gunzipSync(buf);
    writeFileSync(path, buf);
    return path;
  } catch (e) {
    console.warn(`! could not download ${url}: ${(e as Error).message}`);
    return existsSync(path) ? path : null;
  }
}

export function parseCsv(text: string): Row[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(cur);
      cur = '';
    } else if (c === '\n') {
      row.push(cur.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      cur = '';
    } else cur += c;
  }
  if (cur || row.length) {
    row.push(cur);
    rows.push(row);
  }
  const head = rows.shift()!;
  return rows.filter((r) => r.length >= head.length - 1).map((r) => Object.fromEntries(head.map((k, i) => [k, r[i] ?? ''])));
}
async function csv(rel: string): Promise<Row[]> {
  const name = rel.split('/').pop()!.replace(/\.gz$/, '');
  const p = await download(`${BASE}/${rel}`, name);
  return p ? parseCsv(readFileSync(p, 'utf8')) : [];
}
const num = (x: unknown): number => {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
};
const write = (f: string, o: unknown): void => {
  writeFileSync(`src/data/${f}`, JSON.stringify(o));
  console.log(`wrote src/data/${f} (${Math.round(JSON.stringify(o).length / 1024)} KB)`);
};

const FIX: Record<string, string> = { AZ: 'ARI', LAR: 'LA', JAC: 'JAX', GNB: 'GB', KAN: 'KC', NWE: 'NE', NOR: 'NO', SFO: 'SF', TAM: 'TB', LVR: 'LV', RAM: 'LA', BLT: 'BAL', CLV: 'CLE', HST: 'HOU' };
const fixTeam = (t: string): string => FIX[t] ?? t;

function mapPos(roster: Row, dc: string | undefined, otc: string | undefined): Pos {
  const d = roster.depth_chart_position || roster.position;
  if (['QB', 'RB', 'FB', 'WR', 'TE', 'C', 'K', 'P', 'LS', 'CB'].includes(d)) {
    if (d === 'RB' && otc === 'FB') return 'FB';
    if (d === 'C' && (dc === 'LG' || dc === 'RG')) return dc;
    return d as Pos;
  }
  if (d === 'T') return dc === 'LT' || dc === 'RT' ? dc : dc === 'LG' || dc === 'RG' ? dc : otc === 'LT' || otc === 'RT' ? otc : num(roster.jersey_number) % 2 ? 'RT' : 'LT';
  if (d === 'G' || d === 'OL') return dc === 'LG' || dc === 'RG' || dc === 'C' || dc === 'LT' || dc === 'RT' ? dc : otc === 'LG' || otc === 'RG' || otc === 'C' ? otc : num(roster.jersey_number) % 2 ? 'RG' : 'LG';
  if (d === 'FS' || d === 'SS') return dc === 'FS' || dc === 'SS' ? dc : (d as Pos);
  if (d === 'S' || d === 'DB') return dc === 'SS' ? 'SS' : dc && /CB|NB/.test(dc) ? 'CB' : 'FS';
  if (otc === 'ED') return 'DE';
  if (otc === 'IDL') return 'DT';
  if (otc === 'LB') return 'LB';
  if (d === 'DT' || d === 'NT') return 'DT';
  if (d === 'DE' || d === 'DL') return num(roster.weight) > 288 ? 'DT' : 'DE';
  if (d === 'OLB') return num(roster.weight) >= 242 ? 'DE' : 'LB';
  return 'LB';
}

async function wikiCoordinators(kind: string): Promise<Record<string, { name: string; since: number }>> {
  const p = await download(`https://en.wikipedia.org/w/index.php?title=List_of_current_NFL_${kind}&action=raw`, `wiki_${kind}.txt`);
  const out: Record<string, { name: string; since: number }> = {};
  if (!p) return out;
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const team = line.match(/^\|\s*\[\[([A-Z0-9][^\]|]+)\]\]\s*\|\|/)?.[1];
    if (!team) continue;
    const rest = line.slice(line.indexOf('||') + 2);
    const s = rest.match(/\{\{sortname\|([^|}]+)\|([^|}]+)/);
    const l = rest.match(/^\s*\[\[([^\]|]+?)(?: \([^)]*\))?(?:\|([^\]]+))?\]\]/);
    const name = s ? `${s[1].trim()} ${s[2].trim()}` : l ? (l[2] ?? l[1]) : null;
    const y = rest.match(/\[\[(\d{4}) [A-Z]/)?.[1];
    if (name && !out[team]) out[team] = { name, since: num(y) || 2026 };
  }
  return out;
}

async function main(): Promise<void> {
  mkdirSync(CACHE, { recursive: true });
  mkdirSync('src/data', { recursive: true });
  mkdirSync('public/logos', { recursive: true });

  const games = await csv('schedules/games.csv');
  const season = Math.max(...games.map((g) => num(g.season)));
  let rosters = await csv(`rosters/roster_${season}.csv`);
  if (!rosters.length) rosters = await csv(`rosters/roster_${season - 1}.csv`);
  if (!games.length || !rosters.length) {
    console.error('No network data available. Keeping the existing files in src/data/. Run `npm run data:build` again when online.');
    if (!existsSync('src/data/players.json')) process.exitCode = 1;
    return;
  }
  console.log(`Season ${season}, ${rosters.length} roster rows`);

  // ---------- teams & logos ----------
  const tRows = (await csv('teams/teams_colors_logos.csv')).filter((t) => TEAM_STATIC[t.team_abbr]);
  const homeGames = games.filter((g) => num(g.season) === season && g.location === 'Home');
  const DIVS = ['East', 'North', 'South', 'West'];
  const teams = tRows
    .map((t) => {
      const st = TEAM_STATIC[t.team_abbr];
      const hg = homeGames.filter((g) => g.home_team === t.team_abbr);
      const stadium = hg[hg.length - 1]?.stadium ?? st.stadium;
      const surf = hg.map((g) => g.surface).find((s) => s) ?? 'grass';
      const dome = st.dome;
      return {
        abbr: t.team_abbr, name: t.team_nick, city: t.team_name.slice(0, t.team_name.length - t.team_nick.length).trim(),
        conf: t.team_conf === 'AFC' ? 0 : 1, div: DIVS.indexOf(t.team_division.split(' ')[1]),
        c1: st.c1 ?? t.team_color, c2: st.c2 ?? t.team_color2,
        stadium: { name: stadium, cap: st.cap, dome, turf: surf !== 'grass', zone: st.zone, alt: st.alt ?? 0, tz: st.tz, lat: st.lat, lon: st.lon },
        market: st.market, passion: st.passion, owner: st.owner, ownerName: st.ownerName, off: SCHEMES[t.team_abbr][0], def: SCHEMES[t.team_abbr][1],
        hc: hg[hg.length - 1]?.home_coach ?? '', lastFinish: 2, rec: [0, 0, 0] as number[], logo: '',
      };
    })
    .sort((a, b) => a.conf - b.conf || a.div - b.div || a.abbr.localeCompare(b.abbr));
  for (const t of teams) {
    const file = `public/logos/${t.abbr}.png`;
    const row = tRows.find((r) => r.team_abbr === t.abbr)!;
    if (!existsSync(file) || fresh) {
      for (const url of [row.team_logo_espn, row.team_logo_wikipedia]) {
        try {
          const res = await fetch(url, { headers: UA });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          await sharp(Buffer.from(await res.arrayBuffer())).resize(160, 160, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ palette: true, quality: 90 }).toFile(file);
          break;
        } catch (e) {
          console.warn(`! logo ${t.abbr}: ${(e as Error).message}`);
        }
      }
    }
    t.logo = existsSync(file) ? `${t.abbr}.png` : '';
  }
  // last season's record & division finish (used by the schedule formula, team hype)
  const lastReg = games.filter((g) => num(g.season) === season - 1 && g.game_type === 'REG' && g.home_score !== '');
  for (const g of lastReg) {
    const h = teams.find((t) => t.abbr === fixTeam(g.home_team))!;
    const a = teams.find((t) => t.abbr === fixTeam(g.away_team))!;
    const d = num(g.home_score) - num(g.away_score);
    h.rec[d > 0 ? 0 : d < 0 ? 1 : 2]++;
    a.rec[d < 0 ? 0 : d > 0 ? 1 : 2]++;
  }
  for (const t of teams) {
    const div = teams.filter((x) => x.conf === t.conf && x.div === t.div).sort((x, y) => y.rec[0] + y.rec[2] / 2 - (x.rec[0] + x.rec[2] / 2));
    t.lastFinish = div.indexOf(t) + 1;
  }
  write('teams.json', { season, teams });

  // ---------- schedule ----------
  const slot = (g: Row): string => {
    if (g.gametime < '11:00') return 'intl';
    const hol = /-(11-2[2-8]|12-2[45]|12-25)$/.test(g.gameday) && g.weekday !== 'Sunday' && g.weekday !== 'Monday';
    if (hol) return 'hol';
    if (['Thursday', 'Wednesday', 'Friday'].includes(g.weekday)) return 'tnf';
    if (g.weekday === 'Monday') return 'mnf';
    if (g.gametime >= '19:00') return 'snf';
    return g.gametime >= '16:00' ? 'late' : 'early';
  };
  const idx = (a: string): number => teams.findIndex((t) => t.abbr === fixTeam(a));
  const sched = games
    .filter((g) => num(g.season) === season && g.game_type === 'REG')
    .map((g) => ({ wk: num(g.week), h: idx(g.home_team), a: idx(g.away_team), slot: slot(g), day: g.weekday.slice(0, 3), n: g.location === 'Neutral' ? 1 : 0 }));
  write('schedule.json', sched);

  // ---------- lookups ----------
  const master = new Map((await csv('players/players.csv')).map((p) => [p.gsis_id, p]));
  const combine = new Map((await csv('combine/combine.csv')).filter((c) => c.pfr_id).map((c) => [c.pfr_id, c]));
  const drafts = new Map((await csv('draft_picks/draft_picks.csv')).filter((d) => d.gsis_id).map((d) => [d.gsis_id, d]));
  const dcRows = await csv(`depth_charts/depth_charts_${season}.csv.gz`);
  const lastDt = dcRows.reduce((m, r) => (r.dt > m ? r.dt : m), '');
  const depth = new Map<string, { pos: string; rank: number }>();
  for (const r of dcRows) {
    if (r.dt !== lastDt || !r.gsis_id || /^(KR|PR|H|PK|P|LS)$/.test(r.pos_abb)) continue;
    const cur = depth.get(r.gsis_id);
    if (!cur || num(r.pos_rank) < cur.rank) depth.set(r.gsis_id, { pos: r.pos_abb, rank: num(r.pos_rank) });
  }
  interface SeasonHist { year: string; team: string; base_salary: number; prorated_bonus: number; roster_bonus: number; workout_bonus: number; per_game_roster_bonus: number; other_bonus: number; option_bonus: number; guaranteed_salary: number; cap_number: number }
  interface OtcRow { gsis_id: string; position: string; is_active: boolean; apy: number; years: number; year_signed: number; apy_cap_pct: number; value: number; guaranteed: number; season_history: SeasonHist[] | null }
  const otc = new Map<string, OtcRow>();
  const cp = await download(`${BASE}/contracts/historical_contracts.parquet`, 'historical_contracts.parquet');
  if (cp) {
    const rows = (await parquetReadObjects({ file: await asyncBufferFromFile(cp), compressors })) as unknown as OtcRow[];
    for (const r of rows) if (r.is_active && r.gsis_id) otc.set(r.gsis_id, r);
  }
  // snap shares
  const snapShare = async (y: number): Promise<Map<string, number>> => {
    const agg = new Map<string, [number, number]>();
    for (const r of await csv(`snap_counts/snap_counts_${y}.csv`)) {
      if (r.game_type !== 'REG') continue;
      const k = r.pfr_player_id;
      const a = agg.get(k) ?? [0, 0];
      a[0] += Math.max(num(r.offense_pct), num(r.defense_pct), ['K', 'P', 'LS'].includes(r.position) ? 0.9 : 0);
      a[1]++;
      agg.set(k, a);
    }
    const weeks = y === season ? 14 : 17;
    return new Map([...agg].map(([k, [s, n]]) => [k, (s / n) * Math.min(1, 0.55 + (0.45 * n) / weeks)]));
  };
  const [snapNow, snapPrev] = [await snapShare(season), await snapShare(season - 1)];

  // ---------- stats ----------
  const w: Record<number, number> = { [season]: 1, [season - 1]: 0.7, [season - 2]: 0.35 };
  const raw = new Map<string, RawStats>();
  const career = new Map<string, Record<string, number>[]>();
  const active = rosters.filter((r) => ['ACT', 'DEV', 'RES', 'INA', 'EXE', 'CUT'].includes(r.status) && r.gsis_id && r.birth_date);
  const ids = new Set(active.map((r) => r.gsis_id));
  const minY = Math.min(...active.map((r) => num(r.entry_year) || season));
  const KEYS: [StatKey, string][] = [
    ['gp', 'games'], ['pa', 'attempts'], ['pc', 'completions'], ['py', 'passing_yards'], ['ptd', 'passing_tds'], ['int', 'passing_interceptions'], ['sk', 'sacks_suffered'],
    ['ra', 'carries'], ['ry', 'rushing_yards'], ['rtd', 'rushing_tds'], ['fum', 'fumbles_total'], ['fl', 'fumbles_lost_total'], ['tg', 'targets'], ['rec', 'receptions'], ['rcy', 'receiving_yards'],
    ['rctd', 'receiving_tds'], ['tfl', 'def_tackles_for_loss'], ['sack', 'def_sacks'], ['qbh', 'def_qb_hits'], ['ff', 'def_fumbles_forced'], ['di', 'def_interceptions'], ['pd', 'def_pass_defended'],
    ['dtd', 'def_tds'], ['fgm', 'fg_made'], ['fga', 'fg_att'], ['xpm', 'pat_made'], ['xpa', 'pat_att'], ['pn', 'pt_att'], ['pny', 'pt_yards'], ['pin', 'pt_inside_20'], ['pen', 'penalties'],
    ['prn', 'punt_returns'], ['pry', 'punt_return_yards'], ['krn', 'kickoff_returns'], ['kry', 'kickoff_return_yards'],
  ];
  for (let y = Math.max(1999, minY); y <= season; y++) {
    for (const r of await csv(`stats_player/stats_player_reg_${y}.csv`)) {
      if (!ids.has(r.player_id)) continue;
      if (y < season) {
        const o: Record<string, number> = { y, tid: idx(r.recent_team) };
        for (const [k, c] of KEYS) if (num(r[c])) o[k] = num(r[c]);
        const tk = num(r.def_tackles_solo) + num(r.def_tackle_assists);
        if (tk) o.tk = tk;
        if (!career.has(r.player_id)) career.set(r.player_id, []);
        career.get(r.player_id)!.push(o);
      }
      const wt = w[y];
      if (!wt) continue;
      const s = raw.get(r.player_id) ?? emptyRaw();
      const add = (k: keyof RawStats, v: number): void => {
        s[k] += v * wt;
      };
      add('g', num(r.games)); add('att', num(r.attempts)); add('cmp', num(r.completions)); add('yds', num(r.passing_yards)); add('td', num(r.passing_tds)); add('int', num(r.passing_interceptions));
      add('sk', num(r.sacks_suffered)); add('epa', num(r.passing_epa)); add('cpoe', num(r.passing_cpoe) * num(r.attempts)); add('deep', num(r.passing_20));
      add('car', num(r.carries)); add('ry', num(r.rushing_yards)); add('rtd', num(r.rushing_tds)); add('repa', num(r.rushing_epa)); add('rfum', num(r.rushing_fumbles));
      add('tgt', num(r.targets)); add('rec', num(r.receptions)); add('rcy', num(r.receiving_yards)); add('rctd', num(r.receiving_tds)); add('cepa', num(r.receiving_epa)); add('yac', num(r.receiving_yards_after_catch));
      add('air', num(r.attempts) > 20 ? num(r.passing_air_yards) : num(r.receiving_air_yards));
      add('tk', num(r.def_tackles_solo) + num(r.def_tackle_assists) * 0.5); add('tfl', num(r.def_tackles_for_loss)); add('sack', num(r.def_sacks)); add('qbh', num(r.def_qb_hits)); add('pd', num(r.def_pass_defended));
      add('di', num(r.def_interceptions)); add('ff', num(r.def_fumbles_forced)); add('pen', num(r.penalties));
      const exp = [['0_19', 0.99], ['20_29', 0.97], ['30_39', 0.93], ['40_49', 0.8], ['50_59', 0.7], ['60_', 0.4]] as const;
      add('fga', num(r.fg_att)); add('fgm', num(r.fg_made)); s.fglong = Math.max(s.fglong, num(r.fg_long));
      add('fgx', exp.reduce((t, [b, p]) => t + p * (num(r[`fg_made_${b}`]) + num(r[`fg_missed_${b}`])), 0));
      add('punts', num(r.pt_att)); add('pnet', num(r.pt_net_yards) || num(r.pt_yards) * 0.9); add('pin', num(r.pt_inside_20));
      raw.set(r.player_id, s);
    }
  }
  const pfrToId = new Map(active.map((r) => [r.pfr_id || master.get(r.gsis_id)?.pfr_id || '', r.gsis_id]));
  for (const [kind, f] of [['def', 'def'], ['rush', 'rush'], ['rec', 'rec']] as const) {
    for (const r of await csv(`pfr_advstats/advstats_season_${f}.csv`)) {
      const wt = w[num(r.season)];
      const id = pfrToId.get(r.pfr_id);
      const s = id && raw.get(id);
      if (!wt || !s) continue;
      if (kind === 'def') {
        s.prss += num(r.prss) * wt;
        s.mtk += num(r.m_tkl) * wt;
        s.ratA += num(r.rat) * num(r.tgt) * wt;
        s.ratN += num(r.tgt) * wt;
      } else if (kind === 'rush') s.rbrk += num(r.brk_tkl) * wt;
      else s.drop += num(r.drop) * wt;
    }
  }
  const sbWinners = games.filter((g) => g.game_type === 'SB' && g.home_score !== '');

  // ---------- players ----------
  const CAP = 301200;
  const kept: { r: Row; pos: Pos; raw: RawPlayer }[] = [];
  const seen = new Set<string>();
  // current team members first, then recently cut players (they form the free-agent pool)
  active.sort((a, b) => Number(a.status === 'CUT') - Number(b.status === 'CUT'));
  for (const r of active) {
    if (seen.has(r.gsis_id)) continue;
    seen.add(r.gsis_id);
    const o = otc.get(r.gsis_id);
    const dc = depth.get(r.gsis_id);
    const m = master.get(r.gsis_id);
    const d = drafts.get(r.gsis_id);
    const pos = mapPos(r, dc?.pos, o?.position);
    const pfr = r.pfr_id || m?.pfr_id || '';
    const c = combine.get(pfr);
    const age = season - num(r.birth_date.slice(0, 4));
    const exp = Math.max(0, season - (num(r.rookie_year) || num(r.entry_year) || season));
    const pickNo = num(r.draft_number) || num(m?.draft_pick) || num(d?.pick) || 0;
    const yrsIn = o ? season - o.year_signed : 0;
    kept.push({
      r, pos,
      raw: {
        key: r.gsis_id, pos, age, exp, wt: num(r.weight), pick: pickNo || null,
        apyPct: o ? o.apy_cap_pct : 0.003, rookieDeal: exp <= 4 && !!o && o.year_signed === season - exp && yrsIn < 5 && (pickNo > 0 || o.apy < 1.5),
        snap: snapNow.get(pfr) ?? 0, snapLast: snapPrev.get(pfr) ?? 0, depth: dc?.rank ?? 9, pb: num(d?.probowls), ap: num(d?.allpro), s: raw.get(r.gsis_id) ?? emptyRaw(),
        combine: c ? { forty: num(c.forty) || undefined, bench: num(c.bench) || undefined, vert: num(c.vertical) || undefined, broad: num(c.broad_jump) || undefined, cone: num(c.cone) || undefined, shuttle: num(c.shuttle) || undefined } : null,
      },
    });
  }
  const derived = deriveAll(kept.map((k) => k.raw), season);
  const contracts: Record<string, unknown> = {};
  const round = (x: number): number => Math.round(x * 1000);
  const players = kept
    .filter((k) => k.r.status !== 'CUT' || derived.get(k.raw.key)!.ovr >= 60)
    .map((k, i) => {
      const { r, pos } = k;
      const d = derived.get(r.gsis_id)!;
      const m = master.get(r.gsis_id);
      const id = i + 1;
      const free = r.status === 'CUT';
      const o = otc.get(r.gsis_id);
      const yrs = (o?.season_history ?? [])
        .filter((s) => num(s.year) >= season && num(s.year) <= season + 7)
        .map((s) => {
          const rb = num(s.roster_bonus) + num(s.workout_bonus) + num(s.per_game_roster_bonus) + num(s.other_bonus);
          const base = num(s.base_salary);
          const sb = Math.max(0, num(s.prorated_bonus) + num(s.option_bonus) * 0);
          return [num(s.year), round(base), round(sb), round(rb), Math.min(round(base + rb), round(num(s.guaranteed_salary)))];
        });
      if (!free && yrs.length && r.status !== 'DEV') contracts[id] = { y: yrs, s: o!.year_signed, r: k.raw.rookieDeal && k.raw.pick ? 1 : 0 };
      const col = (r.college || m?.college_name || 'Unknown').split(';')[0].trim();
      const dr = k.raw.pick ? [num(r.entry_year) || season - k.raw.exp, num(m?.draft_round) || Math.ceil(k.raw.pick / 37), k.raw.pick, idx(r.draft_club || m?.draft_team || '')] : null;
      const hs = /image\/upload|image\/private/.test(r.headshot_url) ? r.headshot_url.split('/league/')[1] : undefined;
      return {
        id, g: r.gsis_id, fn: r.football_name || r.first_name, ln: r.full_name.replace(/^\S+\s+/, '') || r.last_name, pos, b: num(r.birth_date.slice(0, 4)), ht: num(r.height) || 73, wt: num(r.weight) || 220, col, x: k.raw.exp,
        t: free ? -1 : idx(r.team), st: r.status === 'DEV' ? 'P' : r.status === 'RES' ? 'I' : 'A', no: num(r.jersey_number), dr, a: d.arch, o: d.ovr, p: d.pot,
        r: ATTRS.map((a) => d.r[a]), per: [d.per.work, d.per.ego, d.per.lead, d.per.loy, d.per.comp, d.per.coach, d.per.media], pb: k.raw.pb, ap: k.raw.ap, hs, dc: k.raw.depth,
        s: career.get(r.gsis_id) ?? [],
      };
    });
  write('players.json', { season, cap: CAP, attrs: ATTRS, players });
  write('contracts.json', contracts);

  // ---------- staff ----------
  const [oc, dcs, stc] = [await wikiCoordinators('offensive_coordinators'), await wikiCoordinators('defensive_coordinators'), await wikiCoordinators('special_teams_coordinators')];
  const coachRec: Record<string, [number, number, number]> = {};
  for (const g of games) {
    if (g.home_score === '') continue;
    const d = num(g.home_score) - num(g.away_score);
    for (const [c, win] of [[g.home_coach, d], [g.away_coach, -d]] as const) {
      const r = (coachRec[c] ??= [0, 0, 0]);
      r[win > 0 ? 0 : win < 0 ? 1 : 2]++;
    }
  }
  const prevStaff = existsSync('src/data/staff.json') ? (JSON.parse(readFileSync('src/data/staff.json', 'utf8')) as { teams: Record<string, { hc: string; oc: string; dc: string; st: string }> }).teams : {};
  const staff = Object.fromEntries(
    teams.map((t) => {
      const full = `${t.city} ${t.name}`;
      const p = prevStaff[t.abbr];
      const o = oc[full]?.name ?? p?.oc ?? '';
      const d = dcs[full]?.name ?? p?.dc ?? '';
      if (!o || !d) console.warn(`! missing coordinator for ${full}`);
      return [t.abbr, { hc: t.hc, rec: coachRec[t.hc] ?? [0, 0, 0], oc: o, ocs: oc[full]?.since ?? season, dc: d, dcs: dcs[full]?.since ?? season, st: stc[full]?.name ?? p?.st ?? '' }];
    }),
  );
  write('staff.json', { season, teams: staff });

  // ---------- history ----------
  const champs = sbWinners.map((g) => {
    const hw = num(g.home_score) > num(g.away_score);
    const [wi, lo] = hw ? [g.home_team, g.away_team] : [g.away_team, g.home_team];
    const n = (a: string): string => {
      const t = tRows.find((x) => x.team_abbr === fixTeam(a));
      return t ? t.team_name : ({ STL: 'St. Louis Rams', OAK: 'Oakland Raiders', SD: 'San Diego Chargers' } as Record<string, string>)[a] ?? a;
    };
    return { y: num(g.season), w: n(wi), l: n(lo), score: `${Math.max(num(g.home_score), num(g.away_score))}-${Math.min(num(g.home_score), num(g.away_score))}` };
  });
  write('history.json', { champs: champs.reverse(), records: REAL_RECORDS });

  // ---------- summary ----------
  for (const pos of POSITIONS) {
    const l = players.filter((p) => p.pos === pos).sort((a, b) => b.o - a.o);
    console.log(`${pos.padEnd(3)} n=${String(l.length).padStart(3)} need=${POS[pos].need * 32}  ${l.slice(0, 7).map((p) => `${p.fn[0]}.${p.ln} ${p.o}`).join(', ')}`);
  }
  console.log('teams:', teams.map((t, i) => `${t.abbr}:${players.filter((p) => p.t === i).length}`).join(' '));
}

void main();
