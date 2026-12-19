/** Salary cap, contracts, negotiation table, free agency. */
import { useEffect, useState } from 'react';
import { FileSignature, Gavel, Handshake, UserPlus } from 'lucide-react';
import { t } from '@/i18n/en';
import { confirm, useApp } from '@/store/app';
import { act, useView } from '@/store/use';
import type { PRow } from '@/worker/views';
import { go } from '../router';
import { money } from '../format';
import { Button, Card, Chips, Empty, KV, Loading, Meter, Note, Pill, Row, Search, Select, Slider, Tabs, cx } from '../components/base';
import { Pay, PlayerRow, StatTable, VList } from '../components/sport';
import { AdvanceBar } from '../components/advance';
import { GROUPS } from './team';

export function Cap(): JSX.Element {
  const v = useView('cap');
  const [tab, setTab] = useState('now');
  if (!v) return <Loading />;
  const s = v.s;
  return (
    <>
      {!v.on && <Note>{t('The salary cap is turned off in this career. Numbers are for information only.')}</Note>}
      <Card title={t('{y} cap space', { y: v.season })}>
        <p className={cx('num font-head text-[2.600rem] font-extrabold leading-none', s.space < 0 && 'text-bad')}>{money(s.space)}</p>
        <div className="mt-3"><Meter v={s.used} max={s.cap + s.adj} tone={s.space < 0 ? 'bg-bad' : 'bg-fill'} label={t('{a} of {b} used', { a: money(s.used), b: money(s.cap + s.adj) })} text="" /></div>
        <div className="mt-2"><KV k={t('Players')} v={money(s.players)} /><KV k={t('Practice squad')} v={money(s.ps)} /><KV k={t('Dead money')} v={money(s.dead)} help="dead" /><KV k={t('Carried over')} v={money(s.adj)} /><KV k={t('Owner\'s cash for bonuses')} v={money(v.cash)} help="bonus" /></div>
      </Card>
      {v.on && s.space < 0 && <Card title={t('Over the cap')}><p className="mb-3 text-sm text-dim">{t('Restructure or cut players in the list below: the columns show what each move saves. Or let the staff do it.')}</p><Button full kind="main" onClick={() => void confirm({ title: t('Let the staff fix the cap?'), text: t('They restructure good players first, then cut overpaid ones.'), yes: t('Go ahead') }).then((y) => { if (y) void act('capFix').then((r) => r.ok && useApp.getState().toast(t('Cap space now: {m}', { m: money(r.data) }), r.data >= 0 ? 'ok' : 'bad')); })}>{t('Let the staff fix it')}</Button></Card>}
      <Tabs v={tab} on={setTab} opts={[{ v: 'now', label: t('Contracts') }, { v: 'out', label: t('Outlook') }, { v: 'exp', label: t('Expiring'), n: 0 }]} />
      {tab === 'now' && <Card flush><StatTable rows={v.rows} keyOf={(p) => p.id} sort="h" onRow={(p) => go(`player/${p.id}`)} cols={[{ k: 'n', label: t('Player'), v: (p) => <span className="block max-w-[38vw] truncate"><b>{p.short}</b>{' '}<span className="text-[0.75rem] text-dim">{p.pos}</span></span> }, { k: 'h', label: t('Cap hit'), v: (p) => money(p.hit), s: (p) => p.hit }, { k: 's', label: t('Cut saves'), v: (p) => <span className={p.save > 0 ? 'text-good' : 'text-dim'}>{money(p.save)}</span>, s: (p) => p.save }, { k: 'd', label: t('Dead'), v: (p) => money(p.dead), s: (p) => p.dead }, { k: 'g', label: t('Restr.'), title: t('Space gained by a restructure'), v: (p) => (p.gain ? money(p.gain) : '-'), s: (p) => p.gain }, { k: 'e', label: t('Until'), v: (p) => p.end, s: (p) => p.end }, { k: 'o', label: t('OVR'), v: (p) => p.ovr, s: (p) => p.ovr }]} /></Card>}
      {tab === 'out' && <Card flush><StatTable rows={v.out} keyOf={(x) => x.y} cols={[{ k: 'y', label: t('Year'), v: (x) => x.y }, { k: 'c', label: t('Cap'), v: (x) => money(x.cap) }, { k: 'u', label: t('Committed'), v: (x) => money(x.committed) }, { k: 'd', label: t('Dead'), v: (x) => money(x.dead) }, { k: 's', label: t('Space'), v: (x) => <b className={x.space < 0 ? 'text-bad' : 'text-good'}>{money(x.space)}</b> }, { k: 'n', label: t('Signed'), v: (x) => x.signed }]} /><p className="p-3 text-sm text-dim">{t('Future caps grow by about seven percent a year. Unused space carries over.')}</p></Card>}
      {tab === 'exp' && <Card flush>{v.exp.length ? v.exp.map((p) => <PlayerRow key={p.id} p={p} right={<Pay v={p.hit} />} />) : <Empty title={t('Nobody is in his last year')} />}</Card>}
    </>
  );
}
const openTalks = async (id: number): Promise<void> => {
  if ((await act('nego', id)).ok) go(`nego/${id}`);
};
export function Contracts(): JSX.Element {
  const v = useView('contracts');
  if (!v) return <Loading />;
  type D = (typeof v.last)[number];
  const row = (p: D): JSX.Element => <div key={p.id} className="flex items-center border-t border-line/60 first:border-0"><PlayerRow p={p} className="min-w-0 flex-1 !border-0" sub={t('Age {a}, about {m} a year', { a: p.age, m: money(p.market) })} right={p.keep ? <Pill tone="good">{t('Keep')}</Pill> : undefined} /><Button small className="me-2 shrink-0" disabled={p.dead} onClick={() => void openTalks(p.id)}>{p.dead ? t('Talks over') : p.talks ? t('Continue') : t('Talk')}</Button></div>;
  return (
    <>
      {v.win && <AdvanceBar />}
      <p className="num mb-3 text-sm text-dim">{t('Cap space: {m}.', { m: money(v.space) })}{' '}{v.mode === 'staff' && t('The staff re-signs players when the window closes.')}</p>
      {v.opts.length > 0 && <Card title={t('Fifth-year options')} help="option" flush>{v.opts.map((p) => <div key={p.id} className="border-t border-line/60 first:border-0"><PlayerRow p={p} className="!border-0" right={<Pay v={p.price} />} /><div className="flex gap-2 px-3 pb-3"><Button small full kind="main" disabled={!v.canOpt} onClick={() => void act('option5', p.id, true)}>{t('Take it')}</Button><Button small full disabled={!v.canOpt} onClick={() => void act('option5', p.id, false)}>{t('Decline')}</Button></div></div>)}</Card>}
      {v.win && <Card title={t('Contract is over: re-sign or lose them')} help="tag" flush>{v.expiring.length ? v.expiring.map(row) : <Empty icon={FileSignature} title={t('Everyone is under contract')} />}</Card>}
      {v.tagged.length > 0 && <Card title={t('Tagged')} flush>{v.tagged.map(row)}</Card>}
      <Card title={t('Last contract year')} flush>{v.last.length ? v.last.map(row) : <Empty icon={FileSignature} title={t('Nobody is in his last year')} />}</Card>
    </>
  );
}

/** Both sides of the table: the agent's ask on top, your offer below. */
export function NegoScreen({ a }: { a: string }): JSX.Element {
  const pid = Number(a);
  const v = useView('nego', pid);
  const n = v?.n;
  const [o, setO] = useState<{ yrs: number; apy: number; gtd: number; bonus: number; voidYrs: number } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (n && !o) setO({ yrs: n.ask.yrs, apy: Math.round((n.ask.apy * 0.9) / 50) * 50, gtd: n.ask.gtd, bonus: n.ask.bonus, voidYrs: 0 });
  }, [n, o]);
  const pv = useView('dealPreview', pid, o?.yrs ?? 1, o?.apy ?? 0, o?.gtd ?? 0, o?.bonus ?? 0, o?.voidYrs ?? 0);
  if (v === undefined) return <Loading />;
  if (!v || !n || !o) return <Card><Empty icon={Handshake} title={t('No talks are open')} text={t('Open the player and start negotiating.')} action={<Button onClick={() => go(v ? `player/${pid}` : 'contracts')}>{t('Back')}</Button>} /></Card>;
  const max = Math.round(Math.max(n.ask.apy * 1.5, v.market * 1.4, v.min * 3));
  const step = max > 20000 ? 250 : max > 6000 ? 100 : 25;
  const up = (x: Partial<typeof o>): void => setO({ ...o, ...x });
  const send = async (x: typeof o): Promise<void> => {
    setBusy(true);
    const r = await act('offer', pid, x);
    setBusy(false);
    if (r.ok && r.data === 'accept') useApp.getState().toast(t('{n} signs!', { n: v.row.name }), 'ok');
    else if (r.ok && r.data === 'walk') useApp.getState().toast(t('His agent walked out.'), 'bad');
  };
  const total = o.apy * o.yrs;
  const signed = v.done;
  return (
    <>
      <Card flush><PlayerRow p={v.row} sub={t('Market value {m} a year', { m: money(v.market) })} /></Card>
      <Card title={t('His agent')}>
        <p className="mb-3 rounded-md rounded-ss-none bg-raised p-3 text-[0.98rem]">{n.msg}</p>
        {!signed && <>
          <Meter label={t('Mood of the talks')} v={n.mood} />
          <div className="mt-2"><KV k={t('He asks for')} v={t('{y} years, {m} a year', { y: n.ask.yrs, m: money(n.ask.apy) })} /><KV k={t('Guaranteed')} v={`${Math.round(n.ask.gtd * 100)}%, ${money(n.ask.apy * n.ask.yrs * n.ask.gtd)}`} help="gtd" /><KV k={t('He cares about')} v={n.hints.join(', ')} />{v.interest > 0 && <KV k={t('Other bidders')} v={v.interest} tone="warn" />}</div>
        </>}
      </Card>
      {signed || n.dead ? <Button full kind="main" onClick={() => go(`player/${pid}`)}>{t('Back to his profile')}</Button> : (
        <>
          <Card title={t('Your offer')}>
            {v.bid && <p className="mb-2 text-sm text-info">{t('Your standing offer: {y} years, {m} a year.', { y: v.bid.yrs, m: money(v.bid.apy) })}</p>}
            <Slider label={t('Years')} v={o.yrs} min={1} max={6} on={(yrs) => up({ yrs })} />
            <Slider label={t('Average per year')} v={Math.max(v.min, o.apy)} min={v.min} max={max} step={step} show={money} on={(apy) => up({ apy })} />
            <Slider label={t('Guaranteed')} v={Math.round(o.gtd * 100)} step={5} show={(x) => `${x}%`} help="gtd" on={(x) => up({ gtd: x / 100 })} />
            <Slider label={t('Signing bonus')} v={Math.round(o.bonus * 100)} max={80} step={5} show={(x) => `${x}%, ${money((total * x) / 100)}`} help="bonus" on={(x) => up({ bonus: x / 100 })} />
            <Slider label={t('Void years')} v={o.voidYrs} max={Math.max(1, 5 - o.yrs)} help="voidy" on={(voidYrs) => up({ voidYrs })} />
            <p className="num mt-2 text-sm font-semibold">{t('Total: {a}, guaranteed {b}', { a: money(total), b: money(total * o.gtd) })}</p>
          </Card>
          {pv && pv.length > 0 && <Card title={t('Cap hit by year')}>{pv.map((x) => <KV key={x.y} k={x.y} v={money(x.hit)} />)}<KV k={t('Cap space now')} v={money(v.space)} tone={v.capOn && pv[0].hit - v.cur > v.space ? 'bad' : 'good'} /><KV k={t('Owner\'s cash')} v={money(v.cash)} tone={total * o.bonus > v.cash ? 'bad' : undefined} /></Card>}
          <div className="grid grid-cols-2 gap-2"><Button busy={busy} onClick={() => void send({ ...n.ask, voidYrs: o.voidYrs })}>{t('Accept his terms')}</Button><Button kind="main" icon={Gavel} busy={busy} onClick={() => void send({ ...o, voidYrs: Math.min(o.voidYrs, Math.max(0, 5 - o.yrs)) })}>{t('Make the offer')}</Button></div>
        </>
      )}
    </>
  );
}
type FaSort = 'ovr' | 'ask' | 'age' | 'need';
export function FreeAgents(): JSX.Element {
  const [pos, setPos] = useState('ALL');
  const [sort, setSort] = useState<FaSort>('ovr');
  const [q, setQ] = useState('');
  const v = useView('freeAgents', pos, sort, q);
  if (!v) return <Loading />;
  type R = (typeof v.rows)[number];
  const sub = (p: R): string => [t('Age {a}, {m}', { a: p.age, m: money(p.ask) }), p.rookie && t('undrafted rookie'), p.need && t('fills a need'), p.int > 0 && t('{n} bidding', { n: p.int })].filter(Boolean).join(', ');
  const quick = async (p: PRow): Promise<void> => {
    if (await confirm({ title: t('Sign {n}?', { n: p.name }), text: t('One year at the veteran minimum.'), yes: t('Sign') })) if ((await act('signMin', p.id)).ok) useApp.getState().toast(t('{n} signed', { n: p.name }), 'ok');
  };
  return (
    <>
      {(v.phase === 'FA' || v.phase === 'DRAFT') && <AdvanceBar />}
      <div className="num mb-3 rounded-lg bg-panel p-3 text-sm"><p><b>{t('Cap space {m}', { m: money(v.space) })}</b>{', '}{t('{n} of {l} roster spots used', { n: v.n, l: v.limit })}</p>{v.needs.length > 0 && <p className="text-dim">{t('Your needs: {l}', { l: v.needs.join(', ') })}</p>}{v.n < 53 && ['PRE', 'REG', 'PO'].includes(v.phase) && <Button small icon={UserPlus} className="mt-2" onClick={() => void act('fillRoster')}>{t('Let the staff fill the roster')}</Button>}</div>
      {v.bids.length > 0 && <Card title={t('Your offers on the table')} flush>{v.bids.map((b) => <Row key={b.pid} onClick={() => void openTalks(b.pid)} right={<Pay v={b.offer.apy} sub={t('{n} years', { n: b.offer.yrs })} />}><b className="text-sm">{`${b.p.pos} ${b.p.name}`}</b></Row>)}<p className="px-3.5 py-2 text-sm text-dim">{t('Players answer overnight, when you move to the next day.')}</p></Card>}
      <div className="flex gap-2"><div className="min-w-0 flex-1"><Search v={q} on={setQ} hint={t('Find a player')} /></div><Select label={t('Sort by')} v={sort} on={setSort} className="w-[32%]" opts={[{ v: 'ovr', label: t('Rating') }, { v: 'need', label: t('Need') }, { v: 'ask', label: t('Price') }, { v: 'age', label: t('Age') }]} /></div>
      <Chips label={t('Position')} v={pos} on={setPos} opts={GROUPS.map((x) => ({ v: x.v, label: t(x.label) }))} />
      <Card flush>{v.rows.length ? <VList items={v.rows} h={66} keyOf={(p) => p.id} render={(p) => <div className="flex h-full items-center border-t border-line/60"><PlayerRow p={p} className="min-w-0 flex-1 !border-0" sub={sub(p)} />{p.bid ? <span className="me-3"><Pill tone="info">{t('Offer out')}</Pill></span> : p.ask <= 1700 ? <Button small className="me-2" onClick={() => void quick(p)}>{t('Sign')}</Button> : <Button small className="me-2" onClick={() => void openTalks(p.id)}>{t('Offer')}</Button>}</div>} /> : <Empty icon={UserPlus} title={t('Nobody matches')} text={t('Try another position or clear the search.')} />}</Card>
      {v.total > v.rows.length && <p className="text-sm text-dim">{t('Showing the best {a} of {b}.', { a: v.rows.length, b: v.total })}</p>}
    </>
  );
}
