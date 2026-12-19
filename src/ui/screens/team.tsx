/** Team tab. */
import { useMemo, useState } from 'react';
import { Activity, ArrowDownUp, BedSingle, Crown, HeartPulse, Scissors, Shirt, Stethoscope, Sun, TrendingUp, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { t } from '@/i18n/en';
import { confirm, useApp } from '@/store/app';
import { act, useView } from '@/store/use';
import type { PRow } from '@/worker/views';
import type { Pos } from '@/worker/types';
import { go } from '../router';
import { STATUS, money, moraleWord } from '../format';
import { Button, Card, Chips, Delta, Empty, KV, Loading, Meter, Note, Pill, Row, Search, Seg, Select, Tabs, cx } from '../components/base';
import { PlayerRow, Pay, VList } from '../components/sport';

export interface TileDef { to: string; icon: LucideIcon; label: string; sub?: string; tone?: 'bad' | 'warn' }
export const Tiles = ({ l }: { l: TileDef[] }): JSX.Element => (
  <div className="mb-3 grid grid-cols-2 gap-2">
    {l.map((x) => (
      <button key={x.to} type="button" onClick={() => go(x.to)} className="press flex min-h-[60px] items-center gap-2.5 rounded-lg bg-panel px-3 py-2 text-start">
        <x.icon size={20} aria-hidden className="shrink-0 text-accent" /><span className="min-w-0"><span className="block font-head text-[1.08rem] font-bold leading-tight">{x.label}</span>{x.sub && <span className={cx('num block truncate text-[0.78rem]', x.tone === 'bad' ? 'text-bad' : x.tone === 'warn' ? 'text-warn' : 'text-dim')}>{x.sub}</span>}</span>
      </button>
    ))}
  </div>
);
export const GROUPS: { v: string; label: string; p: Pos[] }[] = [
  { v: 'ALL', label: 'All', p: [] }, { v: 'QB', label: 'QB', p: ['QB'] }, { v: 'RB', label: 'RB', p: ['RB', 'FB'] }, { v: 'WR', label: 'WR', p: ['WR'] }, { v: 'TE', label: 'TE', p: ['TE'] }, { v: 'OL', label: 'OL', p: ['LT', 'LG', 'C', 'RG', 'RT'] },
  { v: 'DL', label: 'DL', p: ['DE', 'DT'] }, { v: 'LB', label: 'LB', p: ['LB'] }, { v: 'CB', label: 'CB', p: ['CB'] }, { v: 'S', label: 'S', p: ['FS', 'SS'] }, { v: 'ST', label: 'ST', p: ['K', 'P', 'LS'] },
];
const ORDER: Pos[] = ['QB', 'RB', 'FB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT', 'DE', 'DT', 'LB', 'CB', 'FS', 'SS', 'K', 'P', 'LS'];
const POT = ['F', 'D', 'C', 'C+', 'B', 'B+', 'A', 'A+'];
type SortKey = 'ovr' | 'pos' | 'age' | 'hit' | 'mor' | 'pot' | 'fit' | 'd';
const SORTS: { v: SortKey; label: string }[] = [{ v: 'ovr', label: 'Rating' }, { v: 'pos', label: 'Position' }, { v: 'pot', label: 'Potential' }, { v: 'age', label: 'Age' }, { v: 'hit', label: 'Cap hit' }, { v: 'mor', label: 'Morale' }, { v: 'fit', label: 'Scheme fit' }, { v: 'd', label: 'Change' }];
export const sortRows = (l: PRow[], k: SortKey): PRow[] => [...l].sort((a, b) => (k === 'pos' ? ORDER.indexOf(a.pos) - ORDER.indexOf(b.pos) : k === 'age' ? a.age - b.age : k === 'mor' ? a.mor - b.mor : k === 'pot' ? POT.indexOf(b.pot) - POT.indexOf(a.pot) : k === 'hit' ? b.hit - a.hit : k === 'fit' ? b.fit - a.fit : k === 'd' ? b.d - a.d : 0) || b.ovr - a.ovr);
const showVal = (p: PRow, k: SortKey): JSX.Element => (k === 'mor' ? <span className="text-end text-sm font-semibold">{moraleWord(p.mor)}</span> : k === 'fit' ? <span className="num text-sm font-semibold">{p.fit}</span> : k === 'age' ? <span className="num text-sm font-semibold">{p.age}</span> : k === 'pot' ? <span className="font-head text-lg font-bold">{p.pot}</span> : <Pay v={p.hit} />);

/** Filterable list used for the own roster and for every other team. */
export function RosterList({ rows }: { rows: PRow[] }): JSX.Element {
  const [g, setG] = useState('ALL');
  const [s, setS] = useState<SortKey>('ovr');
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const grp = GROUPS.find((x) => x.v === g)!;
    return sortRows(rows.filter((p) => (g === 'ALL' || grp.p.includes(p.pos)) && (!q || p.name.toLowerCase().includes(q.toLowerCase()))), s);
  }, [rows, g, s, q]);
  return (
    <>
      <div className="flex gap-2"><div className="min-w-0 flex-1"><Search v={q} on={setQ} hint={t('Find a player')} /></div><Select label={t('Sort by')} v={s} on={setS} opts={SORTS.map((x) => ({ ...x, label: t(x.label) }))} className="w-[34%]" /></div>
      <Chips label={t('Position')} v={g} on={setG} opts={GROUPS.map((x) => ({ v: x.v, label: t(x.label) }))} />
      <Card flush>
        {list.length ? <VList items={list} h={74} keyOf={(p) => p.id} render={(p) => <PlayerRow p={p} className="h-full !border-t" right={showVal(p, s)} sub={<>{t('Age {a}, potential {p}', { a: p.age, p: p.pot })}{' '}<Delta d={p.d} /></>} />} /> : <Empty icon={Users} title={t('Nobody matches')} text={t('Change the filter or the search.')} />}
      </Card>
    </>
  );
}
export function TeamHub(): JSX.Element {
  const h = useApp((s) => s.head)!;
  const v = useView('roster', h.user);
  const inj = useView('injuries');
  const pre = ['OTA', 'CAMP'].includes(h.phase);
  if (!v) return <Loading />;
  const needs = inj?.rows.filter((x) => x.needs).length ?? 0;
  const over = v.active - 53;
  return (
    <>
      <Tiles l={[
        { to: 'depth', icon: ArrowDownUp, label: t('Depth chart'), sub: t('{o} / {d}', { o: v.off, d: v.def }) },
        { to: 'roster', icon: Users, label: t('Roster'), sub: t('{n} of {m} players', { n: v.active, m: v.limit }) },
        { to: 'injuries', icon: HeartPulse, label: t('Injuries'), sub: needs ? t('{n} to decide', { n: needs }) : t('{n} hurt', { n: inj?.rows.length ?? 0 }), tone: needs ? 'bad' : undefined },
        { to: 'practice-squad', icon: Shirt, label: t('Practice squad'), sub: t('{n} of 16', { n: v.ps }) },
        { to: 'chemistry', icon: Activity, label: t('Chemistry'), sub: t('Mood, mentors, feuds') },
        { to: 'captains', icon: Crown, label: t('Captains') },
        { to: 'inactives', icon: BedSingle, label: t('Inactives'), sub: t('Who sits on game day') },
        { to: 'trends', icon: TrendingUp, label: t('Season trends') },
        ...(pre || h.phase === 'PRE' ? [{ to: 'camp', icon: Sun, label: t('Camp and OTAs') }] : []),
        ...(over > 0 && ['CAMP', 'PRE'].includes(h.phase) ? [{ to: 'cuts', icon: Scissors, label: t('Roster cuts'), sub: t('{n} over 53', { n: over }), tone: 'warn' as const }] : []),
      ]} />
      <Card title={t('Best players')} flush right={<Button small kind="ghost" onClick={() => go('roster')}>{t('Full roster')}</Button>}>
        {sortRows(v.rows.filter((p) => p.st !== 'P'), 'ovr').slice(0, 10).map((p) => <PlayerRow key={p.id} p={p} right={<Delta d={p.d} />} />)}
      </Card>
    </>
  );
}
export function Roster(): JSX.Element {
  const h = useApp((s) => s.head)!;
  const v = useView('roster', h.user);
  if (!v) return <Loading />;
  return (
    <>
      <p className="num mb-3 text-sm text-dim">{t('{a} active of {l}, {p} practice squad, {i} injured reserve.', { a: v.active, l: v.limit, p: v.ps, i: v.ir })}</p>
      {v.active > v.limit && <Note tone="bad">{t('{n} players too many. Cut or trade before you continue.', { n: v.active - v.limit })}{' '}<button type="button" className="press font-semibold underline" onClick={() => go('cuts')}>{t('Go to cuts')}</button></Note>}
      <RosterList rows={v.rows} />
    </>
  );
}
const TIER = ['', 'Minor', 'Moderate', 'Serious', 'Severe', 'Career-threatening'];
export function Injuries(): JSX.Element {
  const v = useView('injuries');
  if (!v) return <Loading />;
  const range = (e: [number, number]): string => (e[1] >= 40 ? t('out for the season') : e[0] === e[1] ? (e[0] <= 1 ? t('about a week') : t('about {n} weeks', { n: e[0] })) : t('{a} to {b} weeks', { a: e[0], b: e[1] }));
  return (
    <>
      <p className="mb-3 text-sm text-dim">{v.md ? t('{n} runs the medical staff (rating {r}). Estimates get better with a better doctor.', { n: v.md, r: v.mdQ }) : t('You have no head of medical. Estimates are rough.')}{v.season && ` ${t('Injured reserve returns used: {a} of {b}.', { a: v.irUsed, b: v.irMax })}`}</p>
      {v.rows.some((x) => x.needs) && <Button full icon={Stethoscope} className="mb-3" onClick={() => void act('medStaff')}>{t('Let the medical staff decide')}</Button>}
      {!v.rows.length && <Card><Empty icon={HeartPulse} title={t('Everyone is healthy')} text={t('Enjoy it while it lasts.')} /></Card>}
      {v.rows.map((p) => (
        <Card key={p.id} flush>
          <PlayerRow p={p} sub={p.tier ? t('{t}, {r}', { t: t(TIER[p.tier]), r: range(p.est) }) : t(STATUS[p.st])} right={p.needs ? <Pill tone="bad">{t('Decide')}</Pill> : undefined} />
          <div className="space-y-2.5 border-t border-line/60 p-3">
            {p.conc && <p className="text-sm text-warn">{t('Concussion protocol: he cannot play until the doctors clear him.')}</p>}
            {p.surgery === null && p.tier > 0 && (
              <div><p className="mb-1.5 text-sm">{t('Surgery now is safer but takes longer. Waiting brings him back sooner, with a higher risk of getting hurt again.')}</p>
                <div className="grid grid-cols-2 gap-2"><Button small onClick={() => void act('surgery', p.id, 'now')}>{t('Surgery now')}</Button><Button small onClick={() => void act('surgery', p.id, 'later')}>{t('Play through it')}</Button></div></div>
            )}
            {p.can && p.st === 'A' && <Seg label={t('Plan for this week')} v={p.plan} on={(x) => void act('medPlan', p.id, x)} opts={[{ v: 'rest', label: t('Rest him') }, { v: 'play', label: t('Play hurt') }]} />}
            <div className="flex flex-wrap gap-2">
              {p.st === 'A' && v.season && p.wks >= 3 && <Button small onClick={() => void act('ir', p.id)}>{t('Place on injured reserve')}</Button>}
              {p.st === 'A' && v.camp && p.wks >= 3 && <Button small onClick={() => void act('pup', p.id)}>{t('Place on PUP list')}</Button>}
              {p.st === 'I' && <Button small disabled={p.irLeft > 0 || p.wks > 1} onClick={() => void act('irBack', p.id)}>{p.irLeft > 0 ? t('Can return in {n} weeks', { n: p.irLeft }) : p.wks > 1 ? t('Not healthy yet') : t('Activate from IR')}</Button>}
              {(p.st === 'U' || p.st === 'N') && p.wks === 0 && <Button small onClick={() => void act('pupBack', p.id)}>{t('Activate')}</Button>}
            </div>
          </div>
        </Card>
      ))}
      {v.league.length > 0 && <Card title={t('Stars out around the league')} flush>{v.league.map((p) => <PlayerRow key={p.id} p={p} team sub={t('{n} weeks', { n: p.wks >= 40 ? t('Many') : p.wks })} />)}</Card>}
    </>
  );
}
export function PracticeSquad(): JSX.Element {
  const v = useView('practiceSquad');
  const [tab, setTab] = useState('squad');
  if (!v) return <Loading />;
  return (
    <>
      <Tabs v={tab} on={setTab} opts={[{ v: 'squad', label: t('Squad ({n} of {m})', { n: v.ps.length, m: v.limit }) }, { v: 'pool', label: t('Available') }]} />
      {tab === 'squad' ? (
        <>
          {v.ps.length < v.limit && <Button full className="mb-3" icon={UserPlus} onClick={() => void act('fillPS')}>{t('Let the staff fill the squad')}</Button>}
          {!v.ps.length && <Card><Empty icon={Shirt} title={t('The squad is empty')} text={t('Sign young players you want to develop.')} /></Card>}
          {v.ps.map((p) => (
            <Card key={p.id} flush><PlayerRow p={p} /><div className="flex flex-wrap gap-2 border-t border-line/60 p-2.5">
              {v.season && <Button small onClick={() => void act('callUp', p.id)}>{t('Call up this week ({n} of 3)', { n: p.elevN })}</Button>}
              <Button small onClick={() => void act('promote', p.id)}>{t('Sign to active roster')}</Button><Button small kind="line" onClick={() => void act('releasePS', p.id)}>{t('Release')}</Button></div></Card>
          ))}
        </>
      ) : <Card flush>{v.pool.map((p) => <div key={p.id} className="flex items-center border-t border-line/60 first:border-0"><PlayerRow p={p} className="flex-1" /><Button small className="me-2" onClick={() => void act('toPS', p.id)}>{t('Sign')}</Button></div>)}</Card>}
    </>
  );
}
export function Captains(): JSX.Element {
  const v = useView('captains');
  if (!v) return <Loading />;
  return (
    <>
      <p className="mb-3 text-sm text-dim">{t('{n} of 6 captains. Leaders calm the team when a game gets tight.', { n: v.ids.length })}</p>
      <Card flush>{v.rows.map((p) => {
        const on = v.ids.includes(p.id);
        return <div key={p.id} className="flex items-center border-t border-line/60 first:border-0"><PlayerRow p={p} className="min-w-0 flex-1 !border-0" sub={t('Leadership: {l}', { l: p.leadName })} /><Button small kind={on ? 'main' : 'soft'} icon={on ? Crown : undefined} aria-pressed={on} className="me-2" onClick={() => void act('captain', p.id)}>{on ? t('Captain') : t('Choose')}</Button></div>;
      })}</Card>
    </>
  );
}
export function Chemistry(): JSX.Element {
  const v = useView('chemistry');
  if (!v) return <Loading />;
  return (
    <>
      <Card title={t('Team chemistry')}>
        <Meter v={v.chem} label={t('Right now')} />
        <div className="mt-3">{v.parts.map((p) => <KV key={p.label} k={p.label} v={`${p.v > 0 ? '+' : ''}${p.v}`} tone={p.v > 0 ? 'good' : p.v < 0 ? 'bad' : undefined} />)}</div>
      </Card>
      <Card title={t('Least happy')} help="morale" flush>{v.sad.map((p) => <PlayerRow key={p.id} p={p} sub={moraleWord(p.mor)} right={<span className="w-16"><Meter v={p.mor} thin /></span>} />)}</Card>
      <Card title={t('Happiest')} flush>{v.happy.map((p) => <PlayerRow key={p.id} p={p} sub={moraleWord(p.mor)} right={<span className="w-16"><Meter v={p.mor} thin /></span>} />)}</Card>
      <Card title={t('Feuds')} flush>{v.feuds.length ? v.feuds.map(([a, b]) => <Row key={a.id} to={`player/${a.id}`}><span className="text-sm">{t('{a} ({p}) and {b} ({q}) do not get along.', { a: a.name, p: a.pos, b: b.name, q: b.pos })}</span></Row>) : <p className="px-3.5 pb-3.5 text-sm text-dim">{t('No open conflicts.')}</p>}</Card>
      <Card title={t('Mentors')} help="mentor" flush>{v.mentors.length ? v.mentors.map(([a, b]) => <Row key={b.id} to={`player/${b.id}`}><span className="text-sm">{t('{a} mentors {b} ({p}).', { a: a.name, b: b.name, p: b.pos })}</span></Row>) : <p className="px-3.5 pb-3.5 text-sm text-dim">{t('Nobody is mentoring a young player yet. Sign a veteran leader.')}</p>}</Card>
    </>
  );
}
export function Inactives(): JSX.Element {
  const v = useView('inactives');
  if (!v) return <Loading />;
  return (
    <>
      <p className="num mb-3 text-sm text-dim">{t('{n} of 48 dress for the game.', { n: v.up })}{' '}{v.auto ? t('The staff picks the list.') : t('You picked this list.')}</p>
      <Button full className="mb-3" onClick={() => void act('autoInactive')}>{t('Use the staff list')}</Button>
      <Card flush>{v.rows.map((p) => <div key={p.id} className={cx('flex items-center border-t border-line/60 first:border-0', p.sit && 'bg-raised/60')}><PlayerRow p={p} className="min-w-0 flex-1 !border-0" /><Button small kind={p.sit ? 'line' : 'soft'} aria-pressed={p.sit} disabled={!p.can} className="me-2 min-w-[84px]" onClick={() => void act('inactive', p.id)}>{!p.can ? t('Out') : p.sit ? t('Sits') : t('Dresses')}</Button></div>)}</Card>
    </>
  );
}
export function Cuts(): JSX.Element {
  const v = useView('cuts');
  const [cut, setCut] = useState<number[] | null>(null);
  const [ps, setPs] = useState<number[]>([]);
  if (!v) return <Loading />;
  const sel = cut ?? v.rows.filter((r) => r.sug).map((r) => r.id);
  const tog = (id: number): void => {
    setCut(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
    setPs(ps.filter((x) => x !== id));
  };
  const rest = v.n - sel.length;
  const dead = v.rows.filter((r) => sel.includes(r.id)).reduce((s, r) => s + r.dead, 0);
  return (
    <>
      <Note tone={rest > v.lim ? 'warn' : 'good'}>{t('{n} players now, {r} after these cuts. The limit is {l}.', { n: v.n, r: rest, l: v.lim })}{' '}{t('Dead money: {m}.', { m: money(dead) })}</Note>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <Button onClick={() => void confirm({ title: t('Let the staff decide?'), text: t('The staff cuts down to 53 and fills the practice squad.'), yes: t('Go ahead') }).then((y) => { if (y) void act('autoCuts'); })}>{t('Staff decides')}</Button>
        <Button kind="danger" disabled={!sel.length} onClick={() => void confirm({ title: t('Cut {n} players?', { n: sel.length }), text: t('{n} of them join the practice squad if nobody claims them.', { n: ps.length }), yes: t('Cut'), danger: true }).then(async (y) => { if (y && (await act('cutMany', sel.filter((x) => !ps.includes(x)), ps)).ok) { setCut([]); setPs([]); useApp.getState().toast(t('Roster updated'), 'ok'); } })}>{t('Cut {n}', { n: sel.length })}</Button>
      </div>
      <p className="mb-2 text-sm text-dim">{t('Weakest first. The staff suggestion is already selected.')}</p>
      <Card flush>{v.rows.map((p) => {
        const on = sel.includes(p.id);
        return <div key={p.id} className={cx('border-t border-line/60 first:border-0', on && 'bg-raised/70')}><PlayerRow p={p} className="!border-0" onClick={() => tog(p.id)} sub={t('Age {a}, potential {p}, {m} dead', { a: p.age, p: p.pot, m: money(p.dead) })} right={<Pill tone={on ? 'bad' : 'good'}>{on ? t('Cut') : t('Keep')}</Pill>} />
          {on && p.psOk && <div className="px-3 pb-2"><Button small kind={ps.includes(p.id) ? 'main' : 'line'} aria-pressed={ps.includes(p.id)} onClick={() => setPs(ps.includes(p.id) ? ps.filter((x) => x !== p.id) : [...ps, p.id])}>{ps.includes(p.id) ? t('Goes to the practice squad') : t('Offer a practice squad spot')}</Button></div>}</div>;
      })}</Card>
    </>
  );
}
export function Camp(): JSX.Element {
  const v = useView('camp');
  if (!v) return <Loading />;
  return (
    <>
      {v.phase === 'OTA' && <Card title={t('Focus of the spring program')}><div className="space-y-2" role="radiogroup" aria-label={t('Focus of the spring program')}>{v.focus.map((f) => <button key={f.i} type="button" role="radio" aria-checked={v.set && v.chosen === f.i} onClick={() => void act('ota', f.i)} className={cx('press block w-full rounded-md border-2 bg-raised p-3 text-start', v.set && v.chosen === f.i ? 'border-accent' : 'border-transparent')}><b className="block">{f.name}</b><span className="text-sm text-dim">{f.desc}</span></button>)}</div></Card>}
      {v.phase === 'CAMP' && <p className="num mb-3 text-sm text-dim">{t('Camp day {n} of {m}. Open battles are settled by the coordinators at the end.', { n: v.day + 1, m: v.days })}</p>}
      {!v.battles.length && v.phase !== 'OTA' && <Card><Empty icon={Sun} title={t('No open competitions')} text={t('Close battles for starting jobs appear here in training camp.')} /></Card>}
      {v.battles.map((b) => b.a && b.b && (
        <Card key={b.i} title={b.slot} flush>
          {[b.a, b.b].map((p, i) => <div key={p.id} className="flex items-center border-t border-line/60"><PlayerRow p={p} className="min-w-0 flex-1 !border-0" right={<span className="num font-head text-xl font-bold">{i ? b.sb : b.sa}</span>} />{b.winner === null ? <Button small className="me-2" onClick={() => void act('battle', b.i, p.id)}>{t('Name starter')}</Button> : b.winner === p.id ? <span className="me-3"><Pill tone="good">{t('Starter')}</Pill></span> : null}</div>)}
          <div className="px-3 pb-3 pt-2"><div className="flex h-2 overflow-hidden rounded-sm"><span className="bg-fill" style={{ width: `${b.sa}%` }} /><span className="flex-1 bg-accent2" /></div>{b.log.length > 0 && <ul className="mt-2.5 space-y-1 text-sm text-dim">{b.log.slice(-4).reverse().map((x, i) => <li key={i}>{x}</li>)}</ul>}</div>
        </Card>
      ))}
    </>
  );
}
const AXIS = { stroke: 'rgb(var(--faint))', fontSize: 12, tickLine: false, axisLine: false } as const;
function Chart({ title, data, lines }: { title: string; data: object[]; lines: { k: string; name: string; c: string; dash?: string }[] }): JSX.Element {
  const bat = useApp((s) => s.prefs.battery);
  return (
    <Card title={title}>
      <div className="mb-1 flex gap-4 text-sm">{lines.map((l) => <span key={l.k} className="flex items-center gap-1.5 text-dim"><svg width="20" height="6" aria-hidden><line x1="0" x2="20" y1="3" y2="3" stroke={l.c} strokeWidth="3" strokeDasharray={l.dash} /></svg>{l.name}</span>)}</div>
      <div className="h-44" dir="ltr"><ResponsiveContainer><LineChart data={data} margin={{ top: 6, right: 8, left: -22, bottom: 0 }}><XAxis dataKey="w" {...AXIS} /><YAxis {...AXIS} width={48} /><Tooltip contentStyle={{ background: 'rgb(var(--raised))', border: 0, borderRadius: 6, color: 'rgb(var(--ink))', fontSize: 13 }} labelFormatter={(w) => t('Week {n}', { n: Number(w) })} />{lines.map((l) => <Line key={l.k} dataKey={l.k} name={l.name} stroke={l.c} strokeDasharray={l.dash} strokeWidth={2.5} dot={false} isAnimationActive={!bat} animationDuration={300} />)}</LineChart></ResponsiveContainer></div>
    </Card>
  );
}
export function Trends(): JSX.Element {
  const v = useView('trends');
  if (!v) return <Loading />;
  if (v.trend.length < 2) return <Card><Empty icon={TrendingUp} title={t('Not enough games yet')} text={t('The charts fill up after two games.')} /></Card>;
  const a = 'rgb(var(--accent))';
  const b = 'rgb(var(--accent2))';
  return (
    <>
      <Chart title={t('Points')} data={v.trend} lines={[{ k: 'pf', name: t('Scored'), c: a }, { k: 'pa', name: t('Allowed'), c: b, dash: '5 3' }]} />
      <Chart title={t('Locker room')} data={v.trend} lines={[{ k: 'mor', name: t('Morale'), c: a }, { k: 'chem', name: t('Chemistry'), c: b, dash: '5 3' }]} />
      <Chart title={t('Injured players')} data={v.trend} lines={[{ k: 'inj', name: t('Players'), c: a }]} />
    </>
  );
}
