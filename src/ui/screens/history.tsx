/** History, record book, awards, Hall of Fame, franchise legacy. */
import { useState } from 'react';
import { Award, BookMarked, Crown, Landmark, Trophy } from 'lucide-react';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import { act, useView } from '@/store/use';
import { go } from '../router';
import { Button, Card, Chips, Empty, KV, Loading, Pill, Row, Seg, Select } from '../components/base';
import { TeamName, StatTable } from '../components/sport';

export function History(): JSX.Element {
  const v = useView('history');
  if (!v) return <Loading />;
  return (
    <>
      <Card title={t('Champions')} flush>{v.champs.map((c, i) => <Row key={`${c.y}${i}`}><span className="flex gap-3 text-sm"><b className="num w-10">{c.y}</b><span className="min-w-0 flex-1"><b>{c.w}</b><span className="block text-dim">{t('beat {l} {s}', { l: c.l, s: c.score })}{c.mvp && t('. MVP: {m}', { m: c.mvp })}</span></span></span></Row>)}</Card>
      <Card title={t('Your drafts')} flush>{v.drafts.length ? v.drafts.map((d) => <details key={d.y} className="border-t border-line/60 px-3.5 first:border-0"><summary className="flex min-h-[48px] cursor-pointer items-center gap-3 text-sm"><b className="num">{d.y}</b><span className="flex-1 text-dim">{t('Draft class')}</span><Pill>{t('Grade {g}', { g: d.g })}</Pill></summary><div className="pb-3">{d.picks.slice(0, 32).map((p) => <button key={p.n} type="button" onClick={() => go(`player/${p.pid}`)} className="press flex min-h-[44px] w-full items-center gap-2 text-start text-sm"><span className="num w-7 text-dim">{p.n}</span><TeamName tid={p.tid} size={18} className="w-14" /><span className="min-w-0 flex-1 truncate">{`${p.pos} ${p.name}`}</span></button>)}</div></details>) : <p className="px-3.5 pb-3.5 text-sm text-dim">{t('Your first draft is still ahead.')}</p>}</Card>
    </>
  );
}
export function Records(): JSX.Element {
  const [scope, setScope] = useState<'game' | 'season' | 'career'>('season');
  const me = useApp((s) => s.head)!.user;
  const [own, setOwn] = useState(0);
  const v = useView('records', scope, own ? me : -1);
  if (!v) return <Loading />;
  return (
    <>
      <div className="mb-3 space-y-2"><Seg label={t('Whose records')} v={own} on={setOwn} opts={[{ v: 0, label: t('League') }, { v: 1, label: t('Franchise') }]} /><Seg label={t('Span')} v={scope} on={setScope} opts={[{ v: 'game', label: t('Game') }, { v: 'season', label: t('Season') }, { v: 'career', label: t('Career') }]} /></div>
      <Card flush>{v.length ? v.map((r, i) => <Row key={i} to={r.now && r.pid ? `player/${r.pid}` : undefined} right={<span className="num font-head text-[1.4rem] font-extrabold">{r.v.toLocaleString('en-US')}</span>}><span className="block text-sm text-dim first-letter:uppercase">{r.what}</span><b className="block text-[0.95rem] leading-tight">{r.name}</b><span className="num text-[0.78rem] text-faint">{r.y}</span></Row>) : <Empty icon={BookMarked} title={t('No records yet')} text={t('Play some games to fill the book.')} />}</Card>
    </>
  );
}
export function Awards(): JSX.Element {
  const [y, setY] = useState(0);
  const v = useView('awards', y);
  if (!v) return <Loading />;
  if (!v.years.length) return <Card><Empty icon={Award} title={t('No awards yet')} text={t('They are handed out when the season ends.')} /></Card>;
  const me = v.all;
  return (
    <>
      <Chips label={t('Season')} v={v.y} on={setY} opts={v.years.map((x) => ({ v: x, label: String(x) }))} />
      <Card title={t('Awards')} flush>{v.list.map((a, i) => <Row key={i} to={a.pid ? `player/${a.pid}` : undefined}><span className="text-sm text-dim">{t(a.a)}</span><b className="flex items-center gap-2 text-[0.98rem]">{a.name}<TeamName tid={a.tid} size={20} className="text-sm font-normal text-dim" /></b>{a.note && <span className="block text-sm text-dim">{a.note}</span>}</Row>)}</Card>
      {me && ([[me.first, t('All-Pro team')], [me.bowl, t('Pro Bowl')]] as const).map(([l, n]) => l.length > 0 && <Card key={n} title={n} flush>{l.map((p) => <Row key={p.pid} to={`player/${p.pid}`}><span className="flex items-center gap-2.5 text-sm"><b className="w-8 text-dim">{p.pos}</b><b className="flex-1">{p.name}</b><TeamName tid={p.tid} size={20} /></span></Row>)}</Card>)}
    </>
  );
}
export function Hof(): JSX.Element {
  const v = useView('hof');
  if (!v) return <Loading />;
  return (
    <>
      <Card title={t('Hall of Fame')} flush>{v.in.length ? v.in.map((r) => <Row key={r.id} to={`player/${r.id}`} right={<Pill tone="warn">{t('Class of {y}', { y: r.hof })}</Pill>}><b className="block">{r.name}</b><span className="text-sm text-dim">{t('{p}, {n} seasons', { p: r.pos, n: r.seasons })}</span></Row>) : <Empty icon={Landmark} title={t('The doors are still closed')} text={t('Great players are inducted a few years after they retire.')} />}</Card>
      {v.next.length > 0 && <Card title={t('Candidates')} flush>{v.next.map((r) => <Row key={r.id} to={`player/${r.id}`}><b className="block text-sm">{r.name}</b><span className="text-sm text-dim">{t('{p}, retired in {y}', { p: r.pos, y: r.last })}</span></Row>)}</Card>}
    </>
  );
}
export function Legacy(): JSX.Element {
  const v = useView('legacy');
  const [sel, setSel] = useState(0);
  if (!v) return <Loading />;
  const done = (id: number): boolean => v.ring.some((r) => r.id === id);
  return (
    <>
      <Card title={t('Titles')}>{v.titles.length ? <p className="flex flex-wrap gap-2">{v.titles.map((y) => <Pill key={y} tone="warn"><Trophy size={12} aria-hidden />{y}</Pill>)}</p> : <p className="text-sm text-dim">{t('No title since 1999. Time to change that.')}</p>}</Card>
      <Card title={t('Ring of honor')} flush>
        {v.ring.map((r) => {
          const no = v.retNo.find((x) => x.pid === r.id);
          return <div key={r.id} className="flex min-h-[54px] items-center gap-2 border-t border-line/60 px-3.5"><Crown size={18} aria-hidden className="text-accent2" /><button type="button" className="press min-h-[44px] flex-1 text-start text-sm" onClick={() => go(`player/${r.id}`)}><b>{r.name}</b>{' '}<span className="text-dim">{r.pos}</span></button>{no ? <Pill>{t('Number {n} retired', { n: no.no })}</Pill> : r.no > 0 && <Button small onClick={() => void act('retireNo', r.id)}>{t('Retire number {n}', { n: r.no })}</Button>}</div>;
        })}
        {!v.ring.length && <p className="px-3.5 pb-3 text-sm text-dim">{t('Honor the greats of the franchise after they retire. One per season.')}</p>}
        {v.cand.length > 0 && !v.used && <div className="flex gap-2 border-t border-line/60 p-3"><Select label={t('Player to honor')} v={sel} on={setSel} className="flex-1" opts={[{ v: 0, label: t('Choose a legend') }, ...v.cand.filter((c) => !done(c.id)).map((c) => ({ v: c.id, label: `${c.name}, ${c.pos}` }))]} /><Button disabled={!sel} onClick={() => void act('ring', sel).then(() => setSel(0))}>{t('Add')}</Button></div>}
      </Card>
      <Card title={t('Season by season')} flush>{v.hist.length ? <StatTable rows={[...v.hist].sort((a, b) => b.y - a.y)} keyOf={(x) => x.y} cols={[{ k: 'y', label: t('Season'), v: (x) => x.y }, { k: 'r', label: t('Record'), v: (x) => `${x.w}-${x.l}${x.t ? `-${x.t}` : ''}` }, { k: 'f', label: t('Div'), v: (x) => x.fin }, { k: 'd', label: t('Points'), v: (x) => `${x.pf}-${x.pa}` }, { k: 'p', label: t('Playoffs'), v: (x) => t(x.po || '-') }]} /> : <p className="px-3.5 pb-3.5 text-sm text-dim">{t('The first season is being written.')}</p>}</Card>
      <Card title={t('Your timeline')}>{v.coach.length ? v.coach.map((x, i) => <KV key={i} k={x.y} v={x.t} />) : <p className="text-sm text-dim">{t('Big moments of your career are collected here.')}</p>}</Card>
    </>
  );
}
