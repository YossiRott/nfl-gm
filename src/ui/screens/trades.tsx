/** Trade center, trade finder, offers inbox. */
import { useState } from 'react';
import { ArrowLeftRight, Inbox, Plus, Search as Find, X } from 'lucide-react';
import { t } from '@/i18n/en';
import { confirm, useApp } from '@/store/app';
import { act, useView } from '@/store/use';
import type { ActArgs } from '@/store/client';
import type { PRow, PickV } from '@/worker/views';
import type { TradeSide } from '@/worker/types';
import { go } from '../router';
import { money } from '../format';
import { Button, Card, Empty, IconBtn, KV, Loading, Note, Pill, Rating, Row, Search, Select, Sheet, Tabs, cx } from '../components/base';
import { Pay, PlayerRow, TeamBadge, useTeam } from '../components/sport';

const none = (): TradeSide => ({ players: [], picks: [] });
/** A deal prepared elsewhere (finder, counter-offer) and opened in the trade center. */
let draft: { tid: number; give: TradeSide; get: TradeSide } | null = null;
export const prepareTrade = (tid: number, give: TradeSide, get: TradeSide): void => {
  draft = { tid, give, get };
  go(`trades/${tid}`);
};
export function TradeCenter({ a }: { a: string }): JSX.Element {
  const h = useApp((s) => s.head)!;
  const start = a === '' ? (h.user ? 0 : 1) : Number(a);
  return <Center key={start} tid={start} />;
}
function Center({ tid }: { tid: number }): JSX.Element {
  const h = useApp((s) => s.head)!;
  const [give, setGive] = useState<TradeSide>(() => (draft?.tid === tid ? draft.give : none()));
  const [get, setGet] = useState<TradeSide>(() => (draft?.tid === tid ? draft.get : none()));
  const [pick, setPick] = useState<'give' | 'get' | null>(null);
  const v = useView('tradeAssets', tid);
  const e = useView('tradeEval', tid, give, get);
  const [busy, setBusy] = useState(false);
  const opp = useTeam(tid);
  const me = useTeam(h.user);
  if (!v || !opp || !me) return <Loading />;
  const filled = (s: TradeSide): boolean => s.players.length + s.picks.length > 0;
  const submit = async (): Promise<void> => {
    if (!(await confirm({ title: t('Make this trade?'), text: t('Trades are final.'), yes: t('Trade') }))) return;
    setBusy(true);
    const r = await act('trade', tid, give, get);
    setBusy(false);
    if (r.ok) {
      draft = null;
      setGive(none());
      setGet(none());
      useApp.getState().toast(t('Trade completed'), 'ok');
    }
  };
  const list = (who: 'give' | 'get'): JSX.Element => {
    const s = who === 'give' ? give : get;
    const src = who === 'give' ? v.me : v.them;
    const set = who === 'give' ? setGive : setGet;
    return (
      <Card flush title={<span className="flex items-center gap-2"><TeamBadge t={who === 'give' ? me : opp} size={24} />{who === 'give' ? t('You send') : t('You get')}</span>} right={<Button small kind="ghost" icon={Plus} data-testid={`add-${who}`} onClick={() => setPick(who)}>{t('Add')}</Button>}>
        {!filled(s) && <p className="px-3.5 pb-3.5 text-sm text-dim">{t('Nothing yet.')}</p>}
        {s.players.map((id) => src.players.find((p) => p.id === id)).filter((p) => !!p).map((p) => <div key={p.id} className="flex items-center border-t border-line/60"><PlayerRow p={p} className="min-w-0 flex-1 !border-0" right={<Pay v={p.hit} sub={t('until {y}', { y: p.end })} />} /><IconBtn icon={X} size={17} label={t('Remove {n}', { n: p.name })} onClick={() => set({ ...s, players: s.players.filter((x) => x !== p.id) })} /></div>)}
        {s.picks.map((id) => src.picks.find((p) => p.id === id)).filter((p) => !!p).map((p) => <div key={p.id} className="flex min-h-[48px] items-center border-t border-line/60 ps-3.5 text-sm"><b className="num flex-1">{p.name}</b><IconBtn icon={X} size={17} label={t('Remove {n}', { n: p.name })} onClick={() => set({ ...s, picks: s.picks.filter((x) => x !== p.id) })} /></div>)}
      </Card>
    );
  };
  return (
    <>
      <Tabs v="c" on={(x) => x === 'o' && go('trade-offers')} opts={[{ v: 'c', label: t('Make a trade') }, { v: 'o', label: t('Offers for you'), n: h.offers }]} />
      {!v.open && <Note tone="warn">{t('Trades are closed. They open again after the season.')}</Note>}
      <Select label={t('Trade partner')} v={tid} className="mb-3 w-full" on={(x) => { draft = null; go(`trades/${x}`, true); }} opts={h.teams.filter((x) => x.tid !== h.user).map((x) => ({ v: x.tid, label: `${x.city} ${x.name} (${x.w}-${x.l})` }))} />
      <Card><KV k={t('General manager')} v={`${v.gm}, ${t(v.type)}`} /><KV k={t('Direction')} v={v.strat === 'win' ? t('Win now') : v.strat === 'rebuild' ? t('Rebuilding') : t('Balanced')} help="strat" /><KV k={t('Looking for')} v={v.needs.join(', ') || t('Nothing special')} /><KV k={t('Cap space')} v={t('you {a}, they {b}', { a: money(v.me.space), b: money(v.them.space) })} /></Card>
      {list('give')}{list('get')}
      {e && (
        <Card title={t('What he thinks')} help="trades">
          <div className="relative h-3 rounded-sm bg-raised" role="meter" aria-valuenow={Math.round(e.ratio * 50)} aria-valuemin={0} aria-valuemax={100} aria-label={t('Interest')}><div className={cx('h-full rounded-sm', e.ok ? 'bg-good' : e.ratio > 0.85 ? 'bg-warn' : 'bg-bad')} style={{ width: `${Math.min(100, e.ratio * 50)}%` }} /><span className="absolute inset-y-[-4px] start-1/2 w-0.5 bg-ink" /></div>
          <p className="mt-2.5 text-[0.95rem]">{e.msg}</p>
        </Card>
      )}
      <Button full kind="main" icon={ArrowLeftRight} busy={busy} disabled={!v.open || !e?.ok} onClick={() => void submit()}>{e?.ok ? t('Make the trade') : t('He has to like it first')}</Button>
      <Picker open={pick !== null} close={() => setPick(null)} title={pick === 'give' ? t('Your assets') : t('Their assets')} src={pick === 'give' ? v.me : v.them} s={pick === 'give' ? give : get} set={pick === 'give' ? setGive : setGet} />
    </>
  );
}
function Picker({ open, close, title, src, s, set }: { open: boolean; close: () => void; title: string; src: { players: PRow[]; picks: PickV[] }; s: TradeSide; set: (s: TradeSide) => void }): JSX.Element {
  const [tab, setTab] = useState('pl');
  const [q, setQ] = useState('');
  const tog = (l: number[], id: number): number[] => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]);
  return (
    <Sheet open={open} onClose={close} title={title} tall foot={<Button full kind="main" onClick={close}>{t('Done')}</Button>}>
      <Tabs v={tab} on={setTab} opts={[{ v: 'pl', label: t('Players') }, { v: 'pk', label: t('Draft picks') }]} />
      {tab === 'pl' ? <><Search v={q} on={setQ} hint={t('Name or position')} /><div className="-mx-4">{src.players.filter((p) => !q || `${p.name} ${p.pos}`.toLowerCase().includes(q.toLowerCase())).map((p) => <PlayerRow key={p.id} p={p} onClick={() => set({ ...s, players: tog(s.players, p.id) })} className={cx(s.players.includes(p.id) && 'bg-raised')} right={s.players.includes(p.id) ? <Pill solid>{t('In')}</Pill> : <Pay v={p.hit} />} />)}</div></>
        : <div className="-mx-4">{src.picks.map((k) => <Row key={k.id} chev={false} onClick={() => set({ ...s, picks: tog(s.picks, k.id) })} className={cx(s.picks.includes(k.id) && 'bg-raised')} right={s.picks.includes(k.id) ? <Pill solid>{t('In')}</Pill> : <span className="num text-sm text-dim">{t('value {n}', { n: k.v })}</span>}><b className="num text-sm">{k.name}</b></Row>)}</div>}
    </Sheet>
  );
}
type Side = { players: PRow[]; picks: PickV[] };
export const SideBox = ({ title, s }: { title: string; s: Side }): JSX.Element => (
  <div className="min-w-0 flex-1 rounded-md bg-raised p-2.5 text-sm"><p className="mb-1 text-[0.8rem] text-dim">{title}</p>{s.players.map((p) => <button key={p.id} type="button" onClick={() => go(`player/${p.id}`)} className="press flex min-h-[36px] w-full items-center gap-1.5 text-start"><Rating v={p.ovr} size="sm" /><span className="min-w-0 truncate"><b>{p.short}</b>{' '}<span className="text-dim">{p.pos}</span></span></button>)}{s.picks.map((k) => <p key={k.id} className="num min-h-[26px] font-semibold">{k.name}</p>)}</div>
);
type OfferV = { id: number; from: number; give: TradeSide; get: TradeSide; giveV?: Side; getV: Side; msg: string; value: { get: number; give: number }; gm?: string };
export function OfferCard({ o }: { o: OfferV }): JSX.Element {
  const x = useTeam(o.from);
  const r = o.value.get / Math.max(1, o.value.give);
  return (
    <Card title={<span className="flex items-center gap-2"><TeamBadge t={x} size={26} />{x?.name}</span>}>
      <p className="mb-2.5 text-sm">{o.gm ? `${o.gm}: ` : ''}{o.msg}</p>
      <div className="mb-2.5 flex gap-2">{o.giveV && <SideBox title={t('You send')} s={o.giveV} />}<SideBox title={t('You get')} s={o.getV} /></div>
      <p className="mb-2.5 text-sm text-dim">{t('Your front office: {x}', { x: r > 1.12 ? t('good value for us') : r > 0.92 ? t('a fair deal') : t('we would give up too much') })}</p>
      <div className="grid grid-cols-3 gap-2"><Button small kind="main" onClick={() => void confirm({ title: t('Accept the trade?'), yes: t('Accept') }).then((y) => { if (y) void act('offerAnswer', o.id, true).then((z) => z.ok && useApp.getState().toast(t('Trade completed'), 'ok')); })}>{t('Accept')}</Button><Button small onClick={() => prepareTrade(o.from, o.give, o.get)}>{t('Counter')}</Button><Button small kind="line" onClick={() => void act('offerAnswer', o.id, false)}>{t('Decline')}</Button></div>
    </Card>
  );
}
export function Offers(): JSX.Element {
  const v = useView('tradeOffers');
  if (!v) return <Loading />;
  return (
    <>
      <Tabs v="o" on={(x) => x === 'c' && go('trades')} opts={[{ v: 'c', label: t('Make a trade') }, { v: 'o', label: t('Offers for you'), n: v.list.length }]} />
      {v.list.map((o) => <OfferCard key={o.id} o={o} />)}
      {!v.list.length && <Card><Empty icon={Inbox} title={t('No offers right now')} text={v.open ? t('Put players on the trade block to get more calls.') : t('The deadline has passed.')} /></Card>}
      <Card title={t('Your trade block')} flush>{v.block.length ? v.block.map((p) => <Row key={p.id} onClick={() => go(`finder/${p.id}`)} right={<Rating v={p.ovr} />}><b className="text-sm">{`${p.pos} ${p.name}`}</b><span className="block text-sm text-dim">{t('Shop him around the league')}</span></Row>) : <p className="px-3.5 pb-3.5 text-sm text-dim">{t('Empty. Use "More" on a player profile to add him.')}</p>}</Card>
    </>
  );
}
type Shop = { tid: number; get: TradeSide; text: string; v: Side };
/** Own player: who wants him and what do they pay. Other player: what would it take. */
export function Finder({ a }: { a: string }): JSX.Element {
  const id = Number(a);
  const p = useView('player', id);
  const h = useApp((s) => s.head)!;
  const [res, setRes] = useState<Shop[] | null>(null);
  const [price, setPrice] = useState<{ side: TradeSide; v: Side } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  if (p === undefined) return <Loading />;
  if (!p || p.kind !== 'player' || p.row.tid < 0) return <Card><Empty icon={Find} title={t('Pick a player first')} action={<Button onClick={() => go('roster')}>{t('Go to roster')}</Button>} /></Card>;
  const ask = async (): Promise<void> => {
    setBusy(true);
    const x: ActArgs<'shop'> = [id];
    if (p.mine) {
      const r = await act('shop', ...x);
      if (r.ok) setRes(r.data);
    } else {
      const r = await act('price', id);
      if (r.ok) setPrice(r.data);
    }
    setBusy(false);
  };
  return (
    <>
      <Card flush><PlayerRow p={p.row} team /></Card>
      {!h.trades && <Note tone="warn">{t('Trades are closed. They open again after the season.')}</Note>}
      <div className="mb-3 flex gap-2"><Button full kind="main" icon={Find} busy={busy} disabled={!h.trades} onClick={() => void ask()}>{p.mine ? t('Shop him around the league') : t('Ask for their price')}</Button><Button full disabled={!h.trades} onClick={() => prepareTrade(p.mine ? (h.user ? 0 : 1) : p.row.tid, p.mine ? { players: [id], picks: [] } : none(), p.mine ? none() : { players: [id], picks: [] })}>{t('Build my own offer')}</Button></div>
      {res && !res.length && <Card><Empty title={t('No takers')} text={t('His contract, age or position makes him hard to move right now.')} /></Card>}
      {res?.map((o) => <ShopRow key={o.tid} o={o} pid={id} />)}
      {price === null && <Card><Empty title={t('He is not for sale')} text={t('You do not have what they want, or they will not move him at all.')} /></Card>}
      {price && <Card title={t('Their price')}><SideBox title={t('You send')} s={price.v} /><Button full className="mt-3" kind="main" onClick={() => prepareTrade(p.row.tid, price.side, { players: [id], picks: [] })}>{t('Open in trade center')}</Button></Card>}
    </>
  );
}
function ShopRow({ o, pid }: { o: Shop; pid: number }): JSX.Element {
  const x = useTeam(o.tid);
  return <Card title={<span className="flex items-center gap-2"><TeamBadge t={x} size={26} />{x?.name}</span>}><SideBox title={t('They offer')} s={o.v} /><Button full small className="mt-2.5" onClick={() => prepareTrade(o.tid, { players: [pid], picks: [] }, o.get)}>{t('Open in trade center')}</Button></Card>;
}
