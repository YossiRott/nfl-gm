/** League tab. */
import { useMemo, useState } from 'react';
import { Award, BarChart3, BookMarked, CalendarDays, ChartNoAxesColumn, Globe2, History as Hist, Landmark, ListOrdered, Newspaper, Repeat2, Sparkles, Trophy, Users } from 'lucide-react';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import { useView } from '@/store/use';
import type { GameLite } from '@/worker/views';
import type { StatKey } from '@/worker/types';
import { go } from '../router';
import { CONF, DIV, MARKET, OWNER_TYPE, int, money } from '../format';
import { Button, Card, Chips, Empty, KV, Loading, Meter, Pill, Rating, Row, Seg, Select, Tabs, cx } from '../components/base';
import { StatTable, TeamBadge, TeamName, VList, useTeam } from '../components/sport';
import { NewsRow } from './home';
import { RosterList, Tiles } from './team';

const STRAT: Record<string, string> = { win: 'Win now', balanced: 'Balanced', rebuild: 'Rebuilding' };
export function LeagueHub(): JSX.Element {
  const h = useApp((s) => s.head)!;
  const v = useView('standings', 0);
  const me = h.teams[h.user];
  const d = v?.div.find((x) => x.c === me.conf && x.d === me.div);
  return (
    <>
      <Tiles l={[
        { to: 'standings', icon: ListOrdered, label: t('Standings') }, { to: 'schedule', icon: CalendarDays, label: t('Schedule') },
        { to: 'leaders', icon: BarChart3, label: t('Stat leaders') }, { to: 'team-stats', icon: ChartNoAxesColumn, label: t('Team stats') },
        { to: 'power', icon: Sparkles, label: t('Power rankings') }, { to: 'teams', icon: Users, label: t('All teams') },
        { to: 'news', icon: Newspaper, label: t('News') }, { to: 'transactions', icon: Repeat2, label: t('Transactions') },
        { to: 'awards', icon: Award, label: t('Awards') }, { to: 'records', icon: BookMarked, label: t('Record book') },
        { to: 'history', icon: Hist, label: t('History') }, { to: 'hof', icon: Landmark, label: t('Hall of Fame') },
        { to: 'legacy', icon: Trophy, label: t('Franchise legacy') }, { to: 'standings/playoffs', icon: Globe2, label: t('Playoff picture') },
      ]} />
      {!v ? <Loading rows={2} /> : d && <Card title={`${CONF[me.conf]} ${t(DIV[me.div])}`} flush><Table tids={d.tids} rows={v.rows} me={h.user} /></Card>}
    </>
  );
}
type Rows = NonNullable<ReturnType<typeof useView<'standings'>>>['rows'];
function Table({ tids, rows, me, seeds }: { tids: number[]; rows: Rows; me: number; seeds?: boolean }): JSX.Element {
  const r = (x: number): Rows[number] => rows[x];
  return (
    <StatTable rows={tids} keyOf={(x) => x} onRow={(x) => go(`club/${x}`)} mark={(x) => x === me} cols={[
      { k: 't', label: t('Team'), v: (x) => <span className="flex items-center gap-2">{seeds && <span className="w-4 text-end text-dim">{tids.indexOf(x) + 1}</span>}<TeamName tid={x} size={24} /></span> },
      { k: 'w', label: 'W', v: (x) => r(x).w, title: t('Wins') }, { k: 'l', label: 'L', v: (x) => r(x).l, title: t('Losses') }, { k: 'i', label: 'T', v: (x) => r(x).t, title: t('Ties') },
      { k: 'pf', label: 'PF', v: (x) => r(x).pf, title: t('Points for') }, { k: 'pa', label: 'PA', v: (x) => r(x).pa, title: t('Points against') },
      { k: 'd', label: t('Div'), v: (x) => `${r(x).dw}-${r(x).dl}` }, { k: 's', label: t('Streak'), v: (x) => r(x).streak || '-' },
    ]} />
  );
}
export const Standings = ({ a }: { a: string }): JSX.Element => <StandingsTabs key={a} a={a} />;
function StandingsTabs({ a }: { a: string }): JSX.Element {
  const me = useApp((s) => s.head)!.user;
  const [tab, setTab] = useState(a === 'playoffs' ? 'po' : 'div');
  const [y, setY] = useState(0);
  const v = useView('standings', y);
  if (!v) return <Loading />;
  return (
    <>
      {v.years.length > 1 && <Select label={t('Season')} className="mb-3 w-full" v={v.y} on={setY} opts={v.years.map((x) => ({ v: x, label: String(x) }))} />}
      {v.past.length > 0 ? <Card flush><StatTable rows={v.past} keyOf={(x) => x.tid} sort="w" cols={[{ k: 't', label: t('Team'), v: (x) => <TeamName tid={x.tid} size={22} /> }, { k: 'w', label: 'W', v: (x) => x.w, s: (x) => x.w }, { k: 'l', label: 'L', v: (x) => x.l, s: (x) => x.l }, { k: 'i', label: 'T', v: (x) => x.t }, { k: 'pf', label: 'PF', v: (x) => x.pf, s: (x) => x.pf }, { k: 'pa', label: 'PA', v: (x) => x.pa, s: (x) => x.pa }]} /></Card> : (
        <>
          <Tabs v={tab} on={setTab} opts={[{ v: 'div', label: t('Division') }, { v: 'conf', label: t('Conference') }, { v: 'po', label: t('Playoffs') }]} />
          {tab === 'div' && v.div.map((d) => <Card key={`${d.c}${d.d}`} title={`${CONF[d.c]} ${t(DIV[d.d])}`} flush><Table tids={d.tids} rows={v.rows} me={me} /></Card>)}
          {tab === 'conf' && [0, 1].map((c) => <Card key={c} title={CONF[c]} flush><Table tids={v.seeds[c]} rows={v.rows} me={me} seeds /></Card>)}
          {tab === 'po' && (v.po.length ? <Bracket l={v.po} /> : <>
            <p className="mb-3 text-sm text-dim">{t('If the season ended today:')}</p>
            {[0, 1].map((c) => <Card key={c} title={CONF[c]} flush>{v.seeds[c].slice(0, 10).map((x, i) => <div key={x}><Row to={`club/${x}`} className={cx(x === me && 'bg-raised')} right={<span className="num text-sm">{`${v.rows[x].w}-${v.rows[x].l}${v.rows[x].t ? `-${v.rows[x].t}` : ''}`}</span>}><span className="flex items-center gap-2.5 text-sm"><b className="num w-5">{i + 1}</b><TeamName tid={x} long />{i === 0 && <Pill tone="good">{t('Bye')}</Pill>}{i > 6 && <Pill>{t('Out')}</Pill>}</span></Row>{i === 6 && <div className="h-1 bg-fill" role="separator" aria-label={t('Playoff line')} />}</div>)}</Card>)}
          </>)}
        </>
      )}
    </>
  );
}
const Bracket = ({ l }: { l: GameLite[] }): JSX.Element => <>{[...new Set(l.map((g) => g.wk))].sort((a, b) => b - a).map((w) => <Card key={w} title={l.find((g) => g.wk === w)!.week} flush>{l.filter((g) => g.wk === w).map((g) => <GameRow key={g.gid} g={g} />)}</Card>)}</>;
export function GameRow({ g, wk }: { g: GameLite; wk?: boolean }): JSX.Element {
  const a = useTeam(g.a);
  const b = useTeam(g.h);
  const me = useApp((s) => s.head)!.user;
  const side = (x: typeof a, i: 0 | 1): JSX.Element => <span className={cx('flex flex-1 items-center gap-2', i && 'flex-row-reverse')}><TeamBadge t={x} size={28} /><b className={cx('text-[0.95rem]', g.s && g.s[i] < g.s[1 - i] && 'font-medium text-dim', x?.tid === me && 'text-accent')}>{x?.abbr}</b></span>;
  return <Row to={g.s ? `result/${g.y}/${g.gid}` : undefined} chev={false}>{wk && <span className="num mb-0.5 block text-[0.76rem] text-faint">{g.week}</span>}<span className="flex items-center">{side(a, 0)}<span className="num w-[92px] text-center font-head text-[1.15rem] font-bold">{g.s ? `${g.s[0]} - ${g.s[1]}` : <span className="text-sm font-medium text-dim">{t('{d}, at', { d: t(g.day) })}</span>}{g.ot && <span className="text-[0.7rem]"> {t('OT')}</span>}</span>{side(b, 1)}</span></Row>;
}
export function Schedule({ a }: { a: string }): JSX.Element {
  const h = useApp((s) => s.head)!;
  const tid = a === '' ? -1 : Number(a);
  const [wk, setWk] = useState(h.week || 1);
  const v = useView('schedule', wk, tid);
  if (!v) return <Loading />;
  return (
    <>
      <Select label={t('Show')} className="mb-3 w-full" v={tid} on={(x) => go(x < 0 ? 'schedule' : `schedule/${x}`, true)} opts={[{ v: -1, label: t('By week') }, { v: h.user, label: t('My team') }, ...h.teams.filter((x) => x.tid !== h.user).map((x) => ({ v: x.tid, label: `${x.city} ${x.name}` }))]} />
      {tid < 0 && <Chips label={t('Week')} v={wk} on={setWk} opts={v.weeks.map((w) => ({ v: w.w, label: w.name }))} />}
      <Card flush>{v.games.length ? v.games.map((g) => <GameRow key={g.gid} g={g} wk={tid >= 0} />) : <Empty icon={CalendarDays} title={t('No games scheduled')} text={t('The schedule comes out after the draft.')} />}</Card>
      {v.bye && <p className="text-sm text-dim">{t('Bye: week {n}', { n: v.bye })}</p>}
    </>
  );
}
export function Leaders(): JSX.Element {
  const [k, setK] = useState<StatKey>('py');
  const [y, setY] = useState(0);
  const [po, setPo] = useState(0);
  const v = useView('leaders', k, y, !!po);
  if (!v) return <Loading />;
  return (
    <>
      <div className="mb-3 flex gap-2"><Select label={t('Statistic')} className="flex-1" v={k} on={setK} opts={v.keys.map((x) => ({ v: x.k, label: x.name }))} /><Select label={t('Season')} v={v.y} on={setY} opts={v.years.map((x) => ({ v: x, label: String(x) }))} /></div>
      <div className="mb-3"><Seg label={t('Part of the season')} v={po} on={setPo} opts={[{ v: 0, label: t('Regular season') }, { v: 1, label: t('Playoffs') }]} /></div>
      <Card flush>{v.rows.length ? v.rows.map((r, i) => <Row key={r.id} to={`player/${r.id}`} chev={false} right={<span className="num font-head text-[1.350rem] font-extrabold">{int(r.v)}</span>}><span className="flex items-center gap-2.5 text-sm"><span className="num w-6 text-end text-dim">{i + 1}</span><TeamName tid={r.tid} size={24} className="w-[64px] shrink-0 text-dim" /><span className="min-w-0 truncate"><b>{r.name}</b>{' '}<span className="text-dim">{r.pos}</span></span></span></Row>) : <Empty icon={BarChart3} title={t('No numbers yet')} text={t('Pick another season or come back after the next games.')} />}</Card>
    </>
  );
}
export function TeamStats(): JSX.Element {
  const v = useView('teamStats');
  const me = useApp((s) => s.head)!.user;
  if (!v) return <Loading />;
  type R = (typeof v)[number];
  const avg = (k: keyof R, label: string, title: string) => ({ k, label, title, v: (x: R) => (x[k] / (x.gp || 1)).toFixed(1), s: (x: R) => x[k] / (x.gp || 1) });
  return <><p className="mb-3 text-sm text-dim">{t('Per game. Tap a column to sort.')}</p><Card flush><StatTable rows={v} keyOf={(x) => x.tid} sort="pf" mark={(x) => x.tid === me} onRow={(x) => go(`club/${x.tid}`)} cols={[{ k: 't', label: t('Team'), v: (x) => <TeamName tid={x.tid} size={22} /> }, avg('pf', t('Pts'), t('Points')), avg('pa', t('Opp'), t('Points allowed')), avg('oy', t('Yds'), t('Yards')), avg('dy', t('YdsA'), t('Yards allowed')), avg('py', t('Pass'), t('Passing yards')), avg('ry', t('Rush'), t('Rushing yards')), { k: 'to', label: t('TO +/-'), v: (x) => x.to, s: (x) => x.to }, avg('sk', t('Sck'), t('Sacks made')), avg('pen', t('Pen'), t('Penalties'))]} /></Card></>;
}
export function Power(): JSX.Element {
  const v = useView('power');
  const h = useApp((s) => s.head)!;
  if (!v) return <Loading />;
  return <Card flush>{v.map((p) => { const x = h.teams[p.tid]; return <Row key={p.tid} to={`club/${p.tid}`} className={cx(p.tid === h.user && 'bg-raised')} right={<span className={cx('num w-10 text-end text-sm font-bold', p.d > 0 ? 'text-good' : p.d < 0 ? 'text-bad' : 'text-faint')}>{p.d > 0 ? `▲${p.d}` : p.d < 0 ? `▼${-p.d}` : '–'}</span>}><span className="flex items-center gap-3"><span className="num w-7 text-end font-head text-[1.4rem] font-extrabold">{p.rank}</span><TeamBadge t={x} size={30} /><span className="leading-tight"><b className="block text-[0.95rem]">{x.name}</b><span className="num text-sm text-dim">{`${x.w}-${x.l}${x.t ? `-${x.t}` : ''}`}</span></span></span></Row>; })}</Card>;
}
export function Teams(): JSX.Element {
  const v = useView('teamsList');
  const h = useApp((s) => s.head)!;
  if (!v) return <Loading />;
  return <>{[0, 1].flatMap((c) => DIV.map((d, di) => <Card key={`${c}${di}`} title={`${CONF[c]} ${t(d)}`} flush>{h.teams.filter((x) => x.conf === c && x.div === di).map((x) => <Row key={x.tid} to={`club/${x.tid}`} right={<Rating v={v[x.tid].ovr} />}><span className="flex items-center gap-3"><TeamBadge t={x} size={36} /><span className="min-w-0 leading-tight"><b className="block truncate text-[0.95rem]">{`${x.city} ${x.name}`}</b><span className="block truncate text-sm text-dim">{t('{c}, {s}', { c: v[x.tid].hc, s: t(STRAT[v[x.tid].strat]).toLowerCase() })}</span></span></span></Row>)}</Card>))}</>;
}
export function Club({ a }: { a: string }): JSX.Element {
  const v = useView('teamPage', Math.min(31, Math.max(0, Number(a) || 0)));
  const x = useTeam(v?.tid ?? -1);
  const trades = useApp((s) => s.head)!.trades;
  const [tab, setTab] = useState('team');
  if (!v || !x || v.tid !== Number(a)) return <Loading />;
  return (
    <>
      <section className="mb-3 rounded-lg bg-panel p-3.5" style={{ borderTop: `5px solid ${x.c1}` }}>
        <div className="flex items-center gap-3"><TeamBadge t={x} size={72} /><div className="min-w-0 flex-1"><h2 className="text-[1.600rem] font-extrabold leading-[1.05]">{`${x.city} ${x.name}`}</h2><p className="num mt-1 text-sm text-dim">{t('{r}, number {d} in the {c}, power rank {p}', { r: `${x.w}-${x.l}${x.t ? `-${x.t}` : ''}`, d: v.divRank, c: `${CONF[x.conf]} ${t(DIV[x.div])}`, p: v.power })}</p></div><Rating v={v.ovr} size="lg" /></div>
        <div className="mt-3 flex gap-2"><Button small full onClick={() => go(`schedule/${v.tid}`)}>{t('Schedule')}</Button>{!v.mine && <Button small full kind="main" disabled={!trades} onClick={() => go(`trades/${v.tid}`)}>{trades ? t('Propose a trade') : t('Trades closed')}</Button>}</div>
      </section>
      <Tabs v={tab} on={setTab} opts={[{ v: 'team', label: t('Overview') }, { v: 'roster', label: t('Roster') }, { v: 'staff', label: t('Staff') }, { v: 'hist', label: t('History') }]} />
      {tab === 'team' && <>
        <Card title={t('Front office')}><KV k={t('Direction')} v={t(STRAT[v.strat])} help="strat" /><KV k={t('General manager')} v={`${v.gm}, ${t(v.gmType)}`} /><KV k={t('Owner')} v={`${v.owner.name}, ${t(OWNER_TYPE[v.owner.type]).toLowerCase()}`} /><KV k={t('Cap space')} v={money(v.space)} tone={v.space < 0 ? 'bad' : undefined} /><KV k={t('Biggest needs')} v={v.needs.join(', ')} />{!v.mine && Math.abs(v.mem) >= 3 && <p className="mt-1 text-sm text-dim">{v.mem > 0 ? t('He likes doing business with you.') : t('He remembers past deals with you, and not fondly.')}</p>}</Card>
        <Card title={t('Units')}>{v.units.map((u) => <div key={u.name} className="py-1"><Meter label={u.name} v={u.v} max={99} text={t('{v}, number {r}', { v: u.v, r: u.rank })} /></div>)}</Card>
        <Card title={t('Stadium')}><KV k={t('Name')} v={v.stadium.name} /><KV k={t('Capacity')} v={int(v.stadium.cap)} /><KV k={t('Market')} v={t(MARKET[v.market])} /><KV k={t('Schemes')} v={`${v.off} / ${v.def}`} /></Card>
        <Card title={t('Draft picks')}><p className="num text-sm leading-relaxed">{v.picks.join(', ')}</p></Card>
      </>}
      {tab === 'roster' && <RosterList rows={v.rows} />}
      {tab === 'staff' && <Card flush>{v.staff.map((s) => <Row key={s.id} right={<Rating v={s.score} />}><b className="block text-[0.95rem]">{s.name}</b><span className="text-sm text-dim">{t('{r}, age {a}', { r: s.roleName, a: s.age })}</span></Row>)}</Card>}
      {tab === 'hist' && <Card title={t('Recent seasons')} flush>{v.hist.length ? <StatTable rows={[...v.hist].sort((m, n) => n.y - m.y)} keyOf={(r) => r.y} cols={[{ k: 'y', label: t('Season'), v: (r) => r.y }, { k: 'r', label: t('Record'), v: (r) => `${r.w}-${r.l}${r.t ? `-${r.t}` : ''}` }, { k: 'c', label: t('Coach'), v: (r) => r.coach }, { k: 'p', label: t('Playoffs'), v: (r) => t(r.po || '-') }]} /> : <p className="px-3.5 pb-3.5 text-sm text-dim">{t('No seasons on file yet.')}</p>}{v.titles.length > 0 && <p className="p-3.5 text-sm">{t('Titles: {l}', { l: v.titles.join(', ') })}</p>}</Card>}
    </>
  );
}
export function NewsScreen(): JSX.Element {
  const [k, setK] = useState('all');
  const v = useView('news', k);
  if (!v) return <Loading />;
  return <><Chips label={t('Topic')} v={k} on={setK} opts={[{ v: 'all', label: t('All') }, { v: 'mine', label: t('My team') }, { v: 'big', label: t('Headlines') }, { v: 'trade', label: t('Trades') }, { v: 'sign', label: t('Signings') }, { v: 'injury', label: t('Injuries') }, { v: 'coach', label: t('Coaches') }]} /><Card flush>{v.length ? v.slice(0, 150).map((n) => <NewsRow key={n.id} n={n} />) : <Empty icon={Newspaper} title={t('Nothing to report')} />}</Card></>;
}
export function Transactions(): JSX.Element {
  const h = useApp((s) => s.head)!;
  const [own, setOwn] = useState(0);
  const v = useView('transactions', own ? h.user : -1);
  const l = useMemo(() => v ?? [], [v]);
  if (!v) return <Loading />;
  return <><div className="mb-3"><Seg label={t('Show')} v={own} on={setOwn} opts={[{ v: 0, label: t('League') }, { v: 1, label: t('My team') }]} /></div><Card flush>{l.length ? <VList items={l} h={66} keyOf={(x) => x.id} render={(x) => <button type="button" disabled={!x.pid} onClick={() => go(`player/${x.pid}`)} className="press flex h-full w-full items-center gap-2.5 border-t border-line/60 px-3 text-start"><TeamBadge t={h.teams[x.tid]} size={24} /><span className="min-w-0"><span className="line-clamp-2 text-[0.86rem] leading-tight">{x.t}</span><span className="num text-[0.74rem] text-faint">{x.when}</span></span></button>} /> : <Empty icon={Repeat2} title={t('No moves yet')} />}</Card></>;
}
