/** Draft: class, big board, mock draft, draft room, and the fantasy draft. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowUp, ClipboardList, FastForward, GripVertical, Search as Find, Star, Wand2 } from 'lucide-react';
import { t } from '@/i18n/en';
import { confirm, useApp } from '@/store/app';
import { act, useView } from '@/store/use';
import type { ViewData } from '@/store/client';
import type { ProRow } from '@/worker/views';
import type { TradeSide } from '@/worker/types';
import { go } from '../router';
import { clockStr } from '../format';
import { Button, Card, Chips, Empty, IconBtn, KV, Loading, Note, Pill, Rating, Row, Search, Select, Sheet, Tabs, cx } from '../components/base';
import { PlayerRow, TeamBadge, TeamName, VList, useSlab, useTeam } from '../components/sport';
import { GROUPS } from './team';
import { OfferCard, SideBox } from './trades';

type DV = NonNullable<ViewData<'draftHub'>>;
const inGroup = (g: string, pos: string): boolean => g === 'ALL' || !!GROUPS.find((x) => x.v === g)?.p.includes(pos as 'QB');
export function Draft({ a }: { a: string }): JSX.Element {
  const v = useView('draftHub');
  if (v === undefined) return <Loading />;
  if (!v) return <Card><Empty icon={ClipboardList} title={t('The draft class is not ready yet')} text={t('It appears once the season is under way.')} /></Card>;
  const tab = a || (v.phase === 'DRAFT' ? 'room' : 'class');
  return (
    <>
      <Tabs v={tab} on={(x) => go(`draft/${x}`, true)} opts={[{ v: 'class', label: t('{y} class', { y: v.y }) }, { v: 'board', label: t('My board'), n: 0 }, { v: 'mock', label: t('Mock draft') }, { v: 'room', label: t('Draft room') }]} />
      {tab === 'class' && <Class v={v} />}
      {tab === 'board' && <Board v={v} />}
      {tab === 'mock' && <Mock v={v} />}
      {tab === 'room' && <Room v={v} />}
    </>
  );
}
function ProLine({ p, right, onClick }: { p: ProRow; right?: JSX.Element; onClick?: () => void }): JSX.Element {
  return (
    <div className="flex h-full items-center border-t border-line/60">
      <button type="button" data-pro={p.id} onClick={onClick ?? (() => go(`player/${p.id}`))} className="press flex min-h-[60px] min-w-0 flex-1 items-center gap-2.5 ps-3 text-start">
        <span className="num w-7 shrink-0 text-end text-sm text-dim">{p.rank}</span><Rating v={p.lo === p.hi ? p.lo : `${p.lo}-${p.hi}`} />
        <span className="min-w-0 flex-1 leading-tight"><span className="flex items-center gap-1.5"><b className="truncate text-[0.94rem]">{p.name}</b>{p.need && <Pill tone="info">{t('Need')}</Pill>}{p.med && <Pill tone="bad">{t('Medical')}</Pill>}</span><span className="block truncate text-[0.8rem] text-dim">{[p.pos, p.col, t('upside {g}', { g: p.g }), p.forty && t('{n} s', { n: p.forty.toFixed(2) })].filter(Boolean).join(', ')}</span><span className="block text-[0.76rem] text-faint">{p.lvl ? t('{n} of 3 reports, {p}', { n: p.lvl, p: p.proj }) : p.proj}</span></span>
      </button>
      {right}
    </div>
  );
}
const StarBtn = ({ p }: { p: ProRow }): JSX.Element => <button type="button" aria-pressed={p.board > 0} aria-label={t('Put {n} on my board', { n: p.name })} onClick={() => void act('boardToggle', p.id)} className="press grid h-12 w-12 shrink-0 place-items-center"><Star size={21} aria-hidden className={p.board ? 'fill-accent2 text-accent2' : 'text-faint'} /></button>;
function Class({ v }: { v: DV }): JSX.Element {
  const [g, setG] = useState('ALL');
  const [q, setQ] = useState('');
  const [reg, setReg] = useState(false);
  const l = useMemo(() => v.rows.filter((p) => inGroup(g, p.pos) && (!q || `${p.name} ${p.col}`.toLowerCase().includes(q.toLowerCase()))), [v.rows, g, q]);
  const regions = [...new Set(v.rows.map((r) => r.region))].sort();
  return (
    <>
      <Card title={t('Scouting')} help="scouting">
        <KV k={t('Points left')} v={t('{a} of {b}', { a: v.pts, b: v.budget })} /><KV k={t('Head scout')} v={v.scout ?? t('Vacant')} /><KV k={t('Interviews left')} v={v.iv} /><KV k={t('Your needs')} v={v.needs.join(', ') || t('None')} />
        <div className="mt-2.5 grid grid-cols-2 gap-2"><Button small icon={Wand2} disabled={v.pts < v.cost.report[0]} onClick={() => void act('autoScout')}>{t('Let scouts decide')}</Button><Button small icon={Find} onClick={() => setReg(true)}>{t('Scout a region')}</Button></div>
      </Card>
      <Search v={q} on={setQ} hint={t('Name or college')} />
      <Chips label={t('Position')} v={g} on={setG} opts={GROUPS.map((x) => ({ v: x.v, label: t(x.label) }))} />
      <Card flush>{l.length ? <VList items={l} h={72} keyOf={(p) => p.id} render={(p) => <ProLine p={p} right={<StarBtn p={p} />} />} /> : <Empty icon={Find} title={t('Nobody matches')} />}</Card>
      <Sheet open={reg} onClose={() => setReg(false)} title={t('Scout a region')}><p className="mb-2 text-sm text-dim">{t('One report on every prospect from the region that has none. Costs {n} points.', { n: v.cost.region })}</p><div className="-mx-4 pb-2">{regions.map((r) => <Row key={r} onClick={() => { setReg(false); void act('scoutRegion', r).then((x) => x.ok && useApp.getState().toast(t('New reports: {n}', { n: x.data }), 'ok')); }} right={<span className="num text-sm text-dim">{v.rows.filter((x) => x.region === r).length}</span>}>{t(r)}</Row>)}</div></Sheet>
    </>
  );
}
function Board({ v }: { v: DV }): JSX.Element {
  const [tmp, setTmp] = useState<{ from: number[]; ids: number[] } | null>(null);
  const sensors = useSensors(useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }), useSensor(MouseSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  // keep the dropped order on screen until the worker answers
  const ids = tmp && tmp.from === v.board ? tmp.ids : v.board;
  const l = ids.map((id) => v.rows.find((r) => r.id === id)).filter((x): x is ProRow => !!x);
  const save = (next: number[]): void => {
    setTmp({ from: v.board, ids: next });
    void act('board', next);
  };
  const end = ({ active, over }: DragEndEvent): void => {
    if (over && active.id !== over.id) save(arrayMove(ids, ids.indexOf(Number(active.id)), ids.indexOf(Number(over.id))));
  };
  return (
    <>
      <p className="mb-3 text-sm text-dim">{t('The staff follows this order whenever it picks for you. Hold the grip to drag, or use the arrow.')}</p>
      <div className="mb-3 grid grid-cols-2 gap-2"><Button icon={Wand2} onClick={() => void act('boardAuto')}>{t('Fill from reports')}</Button><Button disabled={!l.length} onClick={() => void act('board', [])}>{t('Clear')}</Button></div>
      <Card flush>{l.length ? <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end}><SortableContext items={l.map((p) => p.id)} strategy={verticalListSortingStrategy}>{l.map((p, i) => <BoardRow key={p.id} p={p} i={i} up={() => save(arrayMove(ids, i, i - 1))} />)}</SortableContext></DndContext> : <Empty icon={Star} title={t('Your board is empty')} text={t('Tap the star next to a prospect, or fill it from the scouting reports.')} />}</Card>
    </>
  );
}
function BoardRow({ p, i, up }: { p: ProRow; i: number; up: () => void }): JSX.Element {
  const s = useSortable({ id: p.id });
  return (
    <div ref={s.setNodeRef} style={{ transform: CSS.Transform.toString(s.transform), transition: s.transition }} className={cx('flex items-center bg-panel', s.isDragging && 'relative z-10 bg-raised shadow-lg shadow-black/40')}>
      <div className="min-w-0 flex-1"><ProLine p={{ ...p, rank: i + 1 }} /></div>
      <IconBtn icon={ArrowUp} size={18} label={t('Move {n} up', { n: p.name })} className={cx(!i && 'invisible')} onClick={up} />
      <button type="button" aria-label={t('Drag {n}', { n: p.name })} {...s.attributes} {...s.listeners} className="grid h-12 w-11 touch-none place-items-center text-faint"><GripVertical size={20} aria-hidden /></button>
    </div>
  );
}
function Mock({ v }: { v: DV }): JSX.Element {
  const me = useApp((s) => s.head)!.user;
  return <><p className="mb-3 text-sm text-dim">{t('What the experts expect for round one. Updated as the draft gets closer.')}</p><Card flush>{v.mock.length ? v.mock.map((m) => m.p && <Row key={m.n} to={`player/${m.pid}`} className={cx(m.tid === me && 'bg-raised')}><span className="flex items-center gap-2.5 text-sm"><span className="num w-6 text-end text-dim">{m.n}</span><TeamName tid={m.tid} size={24} className="w-16" /><b className="truncate">{m.p.name}</b><span className="text-dim">{m.p.pos}</span></span></Row>) : <Empty icon={ClipboardList} title={t('No mock drafts yet')} text={t('The first one comes out at the combine.')} />}</Card></>;
}
const gradeTone = (g: string): 'good' | 'warn' | 'bad' => (g[0] === 'A' || g[0] === 'B' ? 'good' : g[0] === 'C' ? 'warn' : 'bad');
function Room({ v }: { v: DV }): JSX.Element {
  const [g, setG] = useState('ALL');
  const [sel, setSel] = useState<ProRow | null>(null);
  const [up, setUp] = useState<{ n: number; from: number; id: number; r: { side: TradeSide; v: ViewData<'sideLabel'>['v'] } | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const me = useApp((s) => s.head)!.user;
  const clock = useApp((s) => s.prefs.clock);
  const club = useTeam(v.clock?.tid ?? -1);
  const slab = useSlab(club);
  const mine = !!v.clock?.mine;
  const toast = useApp((s) => s.toast);
  const pick = async (id: number): Promise<void> => {
    setSel(null);
    setBusy(true);
    const r = await act('draftPick', id);
    setBusy(false);
    if (r.ok) toast(t('{n}: grade {g}, {w}', { n: r.data.name, g: r.data.grade, w: r.data.note }), 'ok');
  };
  const sim = async (how: 'user' | 'all'): Promise<void> => {
    setBusy(true);
    await act('draftSim', how);
    setBusy(false);
  };
  if (v.phase !== 'DRAFT') return (
    <>
      <Card title={t('Your picks in {y}', { y: v.y })} flush>{v.myPicks.length ? v.myPicks.map((k) => <Row key={k.id}><b className="num text-sm">{k.name}</b></Row>) : <p className="px-3.5 pb-3.5 text-sm text-dim">{t('You have traded all of your picks.')}</p>}</Card>
      <Note>{t('The draft room opens after free agency.')}</Note>
    </>
  );
  if (v.done) return (
    <>
      <Card title={t('Draft complete')}><p className="text-[0.95rem]">{t('Your class grades out as {g}.', { g: v.grades[me] ?? '-' })}{' '}{v.udfa && t('Undrafted rookies can be signed until you move on.')}</p>{v.udfa && <Button full kind="main" className="mt-3" onClick={() => go('free-agents')}>{t('Sign undrafted rookies')}</Button>}</Card>
      <Log l={v.mineLog} title={t('Your class')} />
      <Log l={v.log} title={t('Latest picks')} />
    </>
  );
  const rows = v.rows.filter((p) => inGroup(g, p.pos));
  return (
    <>
      <section className="mb-3 overflow-hidden rounded-lg bg-panel">
        <div style={slab} className="flex items-center gap-3 px-3.5 py-3"><TeamBadge t={club} size={54} className="on-slab" /><div className="leading-tight"><p className="font-head text-[1.5rem] font-extrabold">{mine ? t('You are on the clock') : t('{t} are on the clock', { t: club?.name })}</p><p className="num text-sm">{t('Round {r}, pick {n} of {m}', { r: v.clock?.r, n: v.clock?.n, m: v.total })}</p></div>{mine && clock && <Countdown key={v.clock!.id} done={() => void pick(0)} />}</div>
        <div className="hscroll flex gap-1.5 p-2">{v.next.map((k) => <button key={k.id} type="button" disabled={k.tid === me} aria-label={t('Pick {n}', { n: k.n })} onClick={() => void act('tradeUp', k.id).then((r) => setUp({ n: k.n, from: k.tid, id: k.id, r: r.ok ? r.data : null }))} className={cx('press flex min-w-[50px] flex-col items-center rounded-md py-1 text-[0.74rem]', k.tid === me ? 'bg-fill text-onfill' : 'bg-raised')}><TeamName tid={k.tid} size={22} className="[&>span]:hidden" /><span className="num font-semibold">{k.n}</span></button>)}</div>
      </section>
      <div className="mb-3 grid grid-cols-2 gap-2">
        {mine ? <><Button busy={busy} icon={Wand2} onClick={() => void pick(0)}>{t('Staff picks')}</Button><Button busy={busy} kind="main" disabled={!v.sug} onClick={() => setSel(v.rows.find((r) => r.id === v.sug!.id) ?? null)}>{v.sug ? t('Suggested: {p} {n}', { p: v.sug.pos, n: v.sug.name.split(' ').slice(-1)[0] }) : ''}</Button></> : <Button busy={busy} kind="main" icon={FastForward} className="col-span-2" onClick={() => void sim('user')}>{t('Go to my next pick')}</Button>}
        <Button small className="col-span-2" kind="line" busy={busy} onClick={() => void confirm({ title: t('Let the staff finish the draft?'), text: t('Every remaining pick follows your board and the team needs.'), yes: t('Finish the draft') }).then((y) => { if (y) void sim('all'); })}>{t('Staff finishes the draft')}</Button>
      </div>
      {mine && v.offers.map((o) => <OfferCard key={o.id} o={o} />)}
      <Chips label={t('Position')} v={g} on={setG} opts={GROUPS.map((x) => ({ v: x.v, label: t(x.label) }))} />
      <Card title={t('Best available')} flush right={<span className="pe-2 text-sm text-dim">{t('Needs: {l}', { l: v.needs.slice(0, 4).join(', ') })}</span>}><VList items={rows} h={72} keyOf={(p) => p.id} render={(p) => <ProLine p={p} onClick={() => (mine ? setSel(p) : go(`player/${p.id}`))} right={<StarBtn p={p} />} />} /></Card>
      <Log l={v.log} title={t('Latest picks')} />
      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel?.name ?? ''} foot={<><Button full onClick={() => { go(`player/${sel!.id}`); setSel(null); }}>{t('Full report')}</Button><Button full kind="main" busy={busy} onClick={() => void pick(sel!.id)}>{t('Draft him')}</Button></>}>
        {sel && <><KV k={t('Position')} v={sel.pos} /><KV k={t('College')} v={sel.col} /><KV k={t('Rating now')} v={sel.lo === sel.hi ? sel.lo : `${sel.lo}-${sel.hi}`} /><KV k={t('Upside')} v={sel.g} /><KV k={t('Consensus rank left')} v={sel.rank} /><KV k={t('Fills a need')} v={sel.need ? t('Yes') : t('No')} />{sel.med && <KV k={t('Medical')} v={t('Red flag')} tone="bad" />}</>}
      </Sheet>
      <Sheet open={!!up} onClose={() => setUp(null)} title={t('Move up to pick {n}', { n: up?.n })} foot={up?.r ? <><Button full onClick={() => setUp(null)}>{t('No')}</Button><Button full kind="main" onClick={() => { const u = up!; setUp(null); void act('trade', u.from, u.r!.side, { players: [], picks: [u.id] }).then((r) => r.ok && toast(t('Trade completed'), 'ok')); }}>{t('Make the trade')}</Button></> : undefined}>{up?.r ? <SideBox title={t('They want')} s={up.r.v} /> : <p className="pb-4 text-sm text-dim">{t('They do not want to move down for what you have.')}</p>}</Sheet>
    </>
  );
}
function Countdown({ done }: { done: () => void }): JSX.Element {
  const [s, setS] = useState(120);
  const f = useRef(done);
  f.current = done;
  useEffect(() => {
    const id = setInterval(() => setS((x) => x - 1), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (s === 0) f.current();
  }, [s]);
  return <span role="timer" className="num ms-auto font-head text-[1.8rem] font-extrabold">{clockStr(Math.max(0, s))}</span>;
}
const Log = ({ l, title }: { l: DV['log']; title: string }): JSX.Element | null => (l.length ? <Card title={title} flush>{l.slice(0, 40).map((x) => x.p && <Row key={x.n} to={`player/${x.pid}`} right={<Pill tone={gradeTone(x.grade)}>{x.grade}</Pill>}><span className="flex items-center gap-2.5 text-sm"><span className="num w-7 text-end text-dim">{x.n}</span><TeamName tid={x.tid} size={22} className="w-14" /><span className="min-w-0 truncate"><b>{x.p.name}</b>{' '}<span className="text-dim">{x.p.pos}</span></span></span></Row>)}</Card> : null);

export function Fantasy(): JSX.Element {
  const [pos, setPos] = useState('ALL');
  const v = useView('fantasy', pos);
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    await f();
    setBusy(false);
  };
  if (v === undefined) return <Loading />;
  if (!v) return <Card><Empty icon={ClipboardList} title={t('The fantasy draft is over')} text={t('Your new team is ready for training camp.')} action={<Button kind="main" onClick={() => go('', true)}>{t('Go to Home')}</Button>} /></Card>;
  return (
    <>
      <Card title={t('Round {r} of 53', { r: v.round })}><p className="num mb-3 text-sm text-dim">{t('Pick {a} of {b}. Order reverses every round.', { a: v.at + 1, b: v.total })}</p>
        {v.mineTurn ? <div className="grid grid-cols-2 gap-2"><Button busy={busy} icon={Wand2} onClick={() => void run(() => act('fantasyPick', 0))}>{v.sug ? t('Staff: {p} {n}', { p: v.sug.pos, n: v.sug.name.split(' ').slice(-1)[0] }) : t('Staff picks')}</Button><Button busy={busy} icon={FastForward} onClick={() => void confirm({ title: t('Let the staff draft the rest?'), text: t('They fill every position. This takes a few seconds.'), yes: t('Finish the draft') }).then((y) => { if (y) void run(() => act('fantasySim', true)); })}>{t('Staff drafts the rest')}</Button></div> : <Button full kind="main" busy={busy} onClick={() => void run(() => act('fantasySim', false))}>{t('Go to my next pick')}</Button>}
      </Card>
      <Card title={t('Your roster ({n})', { n: v.mine.length })}><p className="num text-sm">{Object.entries(v.counts).map(([k, n]) => `${k} ${n}`).join(', ') || t('Nobody yet.')}</p></Card>
      <Select label={t('Position')} className="mb-3 w-full" v={pos} on={setPos} opts={[{ v: 'ALL', label: t('All positions') }, ...['QB', 'RB', 'FB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT', 'DE', 'DT', 'LB', 'CB', 'FS', 'SS', 'K', 'P', 'LS'].map((x) => ({ v: x, label: x }))]} />
      <Card title={t('Best available')} flush>{v.rows.map((p) => <PlayerRow key={p.id} p={p} onClick={() => v.mineTurn && !busy && void run(() => act('fantasyPick', p.id))} sub={t('Age {a}, potential {p}', { a: p.age, p: p.pot })} right={v.mineTurn ? <Pill solid>{t('Draft')}</Pill> : undefined} />)}</Card>
      {v.log.length > 0 && <Card title={t('Latest picks')} flush>{v.log.map((x) => <Row key={x.n}><span className="flex items-center gap-2.5 text-sm"><span className="num w-9 text-end text-dim">{x.n}</span><TeamName tid={x.tid} size={22} className="w-14" /><b className="flex-1">{x.p.name}</b><span className="text-dim">{x.p.pos}</span></span></Row>)}</Card>}
    </>
  );
}
