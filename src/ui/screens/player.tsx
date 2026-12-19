/** Player profile with every action, and the comparison tool. */
import { useState } from 'react';
import { ArrowLeftRight, Ban, Cross, FileSignature, GitCompareArrows, Handshake, MessageCircle, MoreHorizontal, Scissors, Star, UserRound, type LucideIcon } from 'lucide-react';
import { t } from '@/i18n/en';
import { confirm, useApp } from '@/store/app';
import { act, useView } from '@/store/use';
import type { ViewData } from '@/store/client';
import type { Attr, Pos } from '@/worker/types';
import { go } from '../router';
import { inch, money, moraleWord } from '../format';
import { Button, Card, Delta, Empty, KV, Loading, Meter, Pill, Rating, Row, Select, Sheet, Tabs, cx } from '../components/base';
import { Avatar, Flags, PlayerRow, StatTable, TeamBadge, TeamName, useTeam } from '../components/sport';
import { colsFor, fmt } from '../stats';

type PV = NonNullable<ViewData<'player'>>;
type Live = Extract<PV, { kind: 'player' }>;
type Gone = Extract<PV, { kind: 'retired' }>;
export function PlayerScreen({ a }: { a: string }): JSX.Element {
  const v = useView('player', Number(a));
  const [tab, setTab] = useState('rate');
  if (v === undefined) return <Loading />;
  if (!v) return <Empty icon={UserRound} title={t('This player is gone')} text={t('He retired long ago.')} action={<Button onClick={() => go('roster')}>{t('Go to roster')}</Button>} />;
  if (v.kind === 'retired') return <Retired v={v} />;
  if (v.row.id !== Number(a)) return <Loading />;
  const tabs = v.pro ? [{ v: 'rate', label: t('Ratings') }, { v: 'scout', label: t('Scouting') }, { v: 'person', label: t('Character') }] : [{ v: 'rate', label: t('Ratings') }, { v: 'contract', label: t('Contract') }, { v: 'stats', label: t('Stats') }, { v: 'person', label: t('Character') }, { v: 'story', label: t('History') }];
  const cur = tabs.some((x) => x.v === tab) ? tab : 'rate';
  return (
    <>
      <Head v={v} />
      <ActionsBar v={v} />
      <Tabs v={cur} on={setTab} opts={tabs} />
      {cur === 'rate' && <Ratings v={v} />}
      {cur === 'contract' && <ContractTab v={v} />}
      {cur === 'stats' && <Stats v={v} />}
      {cur === 'person' && <Person v={v} />}
      {cur === 'story' && <Story v={v} />}
      {cur === 'scout' && <Scout v={v} />}
    </>
  );
}
function Head({ v }: { v: Live }): JSX.Element {
  const p = v.row;
  const tm = useTeam(p.tid);
  return (
    <section className="mb-3 rounded-lg bg-panel p-3.5" style={{ borderTop: `5px solid ${tm?.c1 ?? 'rgb(var(--line))'}` }}>
      <div className="flex items-start gap-3">
        <Avatar key={p.id} tid={p.tid} hs={v.hs} size={76} no={p.no} />
        <div className="min-w-0 flex-1">
          <h2 className="text-[1.6rem] font-extrabold leading-[1.02]">{p.name}</h2>
          <p className="mt-1 text-sm text-dim">{t('{p}, age {a}, {h}, {w} lb', { p: p.pos, a: p.age, h: inch(v.bio.ht), w: v.bio.wt })}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm">{tm ? <button type="button" className="press -my-2.5 min-h-[44px]" onClick={() => go(`club/${p.tid}`)}><TeamName tid={p.tid} long size={20} /></button> : v.pro ? t('Draft prospect') : t('Free agent')}</p>
          <Flags p={p} />
        </div>
        <div className="flex flex-col items-center gap-1"><Rating v={v.sc && !v.sc.exact ? `${v.sc.lo}-${v.sc.hi}` : p.ovr} size={v.sc && !v.sc.exact ? 'md' : 'lg'} />{!v.pro && <Delta d={p.d} />}</div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-md bg-raised py-1.5"><span className="block text-[0.76rem] text-dim">{t('Potential')}</span><b className="font-head text-xl leading-tight">{v.sc ? (v.sc.gLo === v.sc.gHi ? v.sc.gLo : `${v.sc.gLo}-${v.sc.gHi}`) : p.pot}</b></div>
        <div className="rounded-md bg-raised py-1.5"><span className="block text-[0.76rem] text-dim">{t('Scheme fit')}</span><b className="num font-head text-xl leading-tight">{v.fit.scheme}</b></div>
        <div className="rounded-md bg-raised py-1.5"><span className="block text-[0.76rem] text-dim">{v.pro ? t('Rank') : t('Morale')}</span><b className="font-head text-xl leading-tight">{v.pro ? v.sc?.rank : moraleWord(p.mor)}</b></div>
      </div>
      <p className="mt-2.5 text-sm text-dim">{[p.arch && t(p.arch), v.bio.col, v.bio.dr ? t('drafted {y}, round {r}, pick {p}', { y: v.bio.dr.y, r: v.bio.dr.r, p: v.bio.dr.p }) : !v.pro && t('undrafted'), v.pb ? (v.pb === 1 ? t('1 Pro Bowl') : t('{n} Pro Bowls', { n: v.pb })) : '', v.ap ? t('{n} All-Pro', { n: v.ap }) : ''].filter(Boolean).join(', ')}</p>
      {v.gen && <p className="mt-1 text-[0.78rem] text-faint">{t('Generated player')}</p>}
      {v.captain && <div className="mt-2"><Pill tone="info">{t('Team captain')}</Pill></div>}
    </section>
  );
}
const TALKS: [('praise' | 'motivate' | 'warn' | 'promise' | 'contract'), string, string][] = [['praise', 'Praise him', 'Small, safe morale boost'], ['motivate', 'Challenge him', 'Works better with coachable players'], ['warn', 'Give a warning', 'Only when he gave you a reason'], ['promise', 'Promise a starting spot', 'Big boost, but you must keep it within three weeks'], ['contract', 'Talk about his contract', 'Opens negotiations']];
function ActionsBar({ v }: { v: Live }): JSX.Element {
  const [sheet, setSheet] = useState<'talk' | 'more' | 'pos' | 'disc' | null>(null);
  const toast = useApp((s) => s.toast);
  const p = v.row;
  const id = p.id;
  const B = ({ icon, label, on, off }: { icon: LucideIcon; label: string; on: () => void; off?: boolean }): JSX.Element => <Button small icon={icon} disabled={off} onClick={on} className="min-w-[46%] flex-1">{label}</Button>;
  const cut = async (j1 = false): Promise<void> => {
    const d = v.ct ? (j1 ? v.ct.cutJ : v.ct.cut) : { now: 0, next: 0, save: 0 };
    setSheet(null);
    if (await confirm({ title: t('Cut {n}?', { n: p.name }), text: p.st === 'P' ? t('He leaves the practice squad.') : t('You save {s} now. Dead money: {a} this year, {b} next year.', { s: money(d.save), a: money(d.now), b: money(d.next) }), yes: t('Cut'), danger: true })) {
      const r = await act(p.st === 'P' ? 'releasePS' : 'cut', id, j1);
      if (r.ok) toast(t('{n} was released', { n: p.name }), 'ok');
    }
  };
  const talk = async (k: (typeof TALKS)[number][0]): Promise<void> => {
    setSheet(null);
    const r = await act('talk', id, k);
    if (!r.ok) return;
    toast(t('{q} Morale {d}', { q: r.data.text, d: r.data.d >= 0 ? `+${Math.round(r.data.d)}` : String(Math.round(r.data.d)) }), r.data.d >= 0 ? 'ok' : 'bad');
    if (k === 'contract') go(`nego/${id}`);
  };
  const nego = async (): Promise<void> => {
    if ((await act('nego', id)).ok) go(`nego/${id}`);
  };
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        {v.mine && <>
          <B icon={MessageCircle} label={v.talked ? t('Talked this week') : t('Talk')} off={v.talked} on={() => setSheet('talk')} />
          {p.st !== 'P' && <B icon={FileSignature} label={v.ct && v.ct.end < v.season ? t('Re-sign') : t('Extend')} on={() => void nego()} />}
          {p.st !== 'P' && <B icon={ArrowLeftRight} label={t('Trade')} off={!v.elig.trades} on={() => go(`finder/${id}`)} />}
          <B icon={MoreHorizontal} label={t('More')} on={() => setSheet('more')} />
        </>}
        {v.fa && <B icon={Handshake} label={t('Negotiate')} on={() => void nego()} />}
        {v.fa && <B icon={FileSignature} label={t('Sign for the minimum')} on={() => void act('signMin', id).then((r) => r.ok && toast(t('{n} signed', { n: p.name }), 'ok'))} />}
        {!v.mine && p.tid >= 0 && <B icon={ArrowLeftRight} label={t('Ask about a trade')} off={!v.elig.trades} on={() => go(`finder/${id}`)} />}
        {v.sc && <B icon={Star} label={v.sc.onBoard ? t('On your board') : t('Add to board')} on={() => void act('boardToggle', id)} />}
        {!v.pro && <B icon={GitCompareArrows} label={t('Compare')} on={() => go(`compare/${id}`)} />}
      </div>
      {v.eject && <Card title={t('He was ejected. What now?')}><p className="mb-3 text-sm text-dim">{t('The locker room is watching how you react.')}</p><div className="grid grid-cols-2 gap-2">{([['fine', 'Team fine'], ['bench', 'Bench him'], ['talk', 'Private talk'], ['support', 'Back him publicly']] as const).map(([k, l]) => <Button key={k} small onClick={() => void act('discipline', id, k).then((r) => r.ok && toast(r.data))}>{t(l)}</Button>)}</div></Card>}
      <Sheet open={sheet === 'talk'} onClose={() => setSheet(null)} title={t('Talk to {n}', { n: p.name })}><div className="-mx-4 pb-2">{TALKS.map(([k, l, s]) => <Row key={k} onClick={() => void talk(k)}><b className="block text-[0.95rem]">{t(l)}</b><span className="text-sm text-dim">{t(s)}</span></Row>)}</div></Sheet>
      <Sheet open={sheet === 'more'} onClose={() => setSheet(null)} title={p.name}>
        <div className="-mx-4 pb-2">
          {v.ct && v.ct.re.gain > 0 && <Row onClick={() => { setSheet(null); void act('restructure', id).then((r) => r.ok && toast(t('Cap space gained: {m}', { m: money(r.data) }), 'ok')); }}><b>{t('Restructure contract')}</b><span className="block text-sm text-dim">{t('Gains {m} this year, costs the same later', { m: money(v.ct.re.gain) })}</span></Row>}
          {v.ct && p.st !== 'P' && v.ct.end >= v.season && <Row onClick={() => { setSheet(null); void act('payCut', id, 0.2).then((r) => r.ok && toast(r.data ? t('He agrees to a pay cut') : t('He refuses, and he is not happy about it'), r.data ? 'ok' : 'bad')); }}><b>{t('Ask for a 20% pay cut')}</b><span className="block text-sm text-dim">{t('Once per season. Stars take it badly.')}</span></Row>}
          {v.moves.length > 0 && <Row onClick={() => setSheet('pos')}><b>{t('Change position')}</b></Row>}
          <Row onClick={() => { setSheet(null); void act('captain', id); }}><b>{v.captain ? t('Take the captaincy away') : t('Make him a captain')}</b></Row>
          <Row onClick={() => { setSheet(null); void act('flag', id, 'block'); }}><b>{p.block ? t('Take off the trade block') : t('Put on the trade block')}</b><span className="block text-sm text-dim">{t('Other teams call more often')}</span></Row>
          <Row onClick={() => { setSheet(null); void act('flag', id, 'untouch'); }}><b>{v.untouch ? t('Listen to trade offers again') : t('Mark as untouchable')}</b></Row>
          {v.inj && <Row to="injuries"><b>{t('Medical decisions')}</b></Row>}
          {v.elig.ps && <Row onClick={() => { setSheet(null); void confirm({ title: t('Move to the practice squad?'), text: t('He is waived first. Another team may claim him.'), yes: t('Move') }).then((y) => { if (y) void act('toPS', id); }); }}><b>{t('Move to the practice squad')}</b></Row>}
          {p.st === 'P' && <Row onClick={() => { setSheet(null); void act('promote', id); }}><b>{t('Sign to active roster')}</b></Row>}
          <Row onClick={() => void cut()}><span className="flex items-center gap-2 font-bold text-bad"><Scissors size={17} aria-hidden />{t('Cut')}</span>{v.ct && p.st !== 'P' && <span className="block text-sm text-dim">{t('Saves {s}, dead money {d}', { s: money(v.ct.cut.save), d: money(v.ct.cut.now) })}</span>}</Row>
          {v.ct && !v.ct.j1 && v.ct.cut.next === 0 && v.ct.cutJ.next > 0 && <Row onClick={() => void cut(true)}><b className="text-bad">{t('Cut after June 1')}</b><span className="block text-sm text-dim">{t('Saves {s}, {a} dead now and {b} next year', { s: money(v.ct.cutJ.save), a: money(v.ct.cutJ.now), b: money(v.ct.cutJ.next) })}</span></Row>}
        </div>
      </Sheet>
      <Sheet open={sheet === 'pos'} onClose={() => setSheet(null)} title={t('Change position')}><p className="mb-2 text-sm text-dim">{t('He has to learn the new role. High-ego players do not like it.')}</p><div className="-mx-4 pb-2">{v.moves.map((m) => <Row key={m.pos} onClick={() => { setSheet(null); void act('changePos', id, m.pos as Pos); }} right={<Rating v={Math.round(m.ovr)} />}><b>{m.pos}</b></Row>)}</div></Sheet>
    </>
  );
}
const Attrs = ({ title, l, help }: { title: string; l: Live['skill']; help?: string }): JSX.Element => (
  <Card title={title} help={help}>
    <div className="space-y-2">{l.map((x) => {
      const mid = x.v === null ? 0 : typeof x.v === 'number' ? x.v : (x.v[0] + x.v[1]) / 2;
      return (
        <div key={x.k} className="grid grid-cols-[40%_1fr_52px] items-center gap-2 text-sm">
          <span className={cx('truncate', x.w ? 'font-semibold' : 'text-dim')}>{x.name}</span>
          <span className="h-2 overflow-hidden rounded-sm bg-raised"><span className={cx('block h-full', x.low ? (mid > 60 ? 'bg-bad' : 'bg-info') : mid >= 85 ? 'bg-good' : mid >= 70 ? 'bg-info' : mid >= 55 ? 'bg-warn' : 'bg-bad')} style={{ width: `${mid}%` }} /></span>
          <span className="num text-end font-bold">{x.v === null ? '?' : typeof x.v === 'number' ? x.v : `${x.v[0]}-${x.v[1]}`}{' '}<Delta d={x.d} inv={x.low} /></span>
        </div>
      );
    })}</div>
  </Card>
);
const Ratings = ({ v }: { v: Live }): JSX.Element => (
  <>
    <Attrs title={t('Skills')} l={v.skill} help="ovr" />
    <Attrs title={t('Mental')} l={v.mental} />
    <Attrs title={t('Physical')} l={v.phys} />
    {!v.pro && <Card title={t('Fit in the {o} / {d}', { o: v.fit.off, d: v.fit.def })} help="fit"><Meter label={t('Skills for the scheme')} v={v.fit.scheme} /><div className="h-2" /><Meter label={t('Knows the playbook')} v={v.fit.fam} /><div className="h-2" /><Meter label={t('Freshness')} v={100 - v.row.fat} help="fatigue" /></Card>}
    {v.prog.length > 1 && <Card title={t('Rating by season')}><div className="flex items-end gap-1.5">{v.prog.map((x, i) => <span key={i} className="flex flex-1 flex-col items-center text-[0.78rem]"><b className="num">{x}</b><span className="w-full rounded-t bg-fill" style={{ height: Math.max(4, (x - 40) * 1.3) }} /></span>)}</div></Card>}
  </>
);
function ContractTab({ v }: { v: Live }): JSX.Element {
  const c = v.ct;
  return (
    <>
      <Card title={t('Contract')} help="cap">
        {!c ? <p className="text-sm text-dim">{v.ask ? t('No contract. He asks for about {m} a year.', { m: money(v.ask) }) : t('No contract.')}{v.interest > 0 && ` ${t('{n} teams are bidding.', { n: v.interest })}`}</p> : (
          <>
            <KV k={t('Runs until')} v={c.end} /><KV k={t('Average per year')} v={money(c.apy)} /><KV k={t('Guaranteed left')} v={money(c.gtd)} help="gtd" /><KV k={t('Market value')} v={t('{m} a year', { m: money(v.market) })} tone={v.market > c.apy * 1.3 ? 'warn' : undefined} />
            {v.mine && c.end >= v.season && <><KV k={t('Cap saved if cut')} v={money(c.cut.save)} tone={c.cut.save >= 0 ? 'good' : 'bad'} /><KV k={t('Dead money if cut')} v={money(c.cut.now + c.cut.next)} help="dead" /></>}
            {c.opt5 && c.opt5 !== 'open' && <KV k={t('Fifth-year option')} v={c.opt5 === 'taken' ? t('Taken') : t('Declined')} />}
            {c.hits.length > 0 && <div className="-mx-3.5 mt-2 border-t border-line"><StatTable rows={c.hits} keyOf={(x) => x.y} cols={[{ k: 'y', label: t('Year'), v: (x) => (x.void ? t('{y} void', { y: x.y }) : x.y) }, { k: 'b', label: t('Salary'), v: (x) => money(x.base) }, { k: 's', label: t('Bonus'), v: (x) => money(x.sb + x.rb) }, { k: 'h', label: t('Cap hit'), v: (x) => <b>{money(x.hit)}</b> }, { k: 'g', label: t('Guar.'), v: (x) => money(x.g) }]} /></div>}
          </>
        )}
      </Card>
      {v.tag && <Card title={t('Franchise tag')} help="tag"><div className="grid grid-cols-2 gap-2"><Button small onClick={() => void act('tag', v.row.id, 'tag')}>{t('Tag: {m}', { m: money(v.tag.tag) })}</Button><Button small onClick={() => void act('tag', v.row.id, 'ttag')}>{t('Transition: {m}', { m: money(v.tag.ttag) })}</Button></div></Card>}
      {v.option !== null && <Card title={t('Fifth-year option')} help="option"><p className="mb-3 text-sm">{t('Keep him for {y} at {m}, fully guaranteed.', { y: v.season + 1, m: money(v.option) })}</p><div className="grid grid-cols-2 gap-2"><Button small kind="main" onClick={() => void act('option5', v.row.id, true)}>{t('Take it')}</Button><Button small onClick={() => void act('option5', v.row.id, false)}>{t('Decline')}</Button></div></Card>}
      <Card title={t('What he wants')}><p className="text-sm">{v.prio.join(', ')}</p>{v.nego?.dead && <p className="mt-1.5 text-sm text-bad">{t('His agent has broken off talks for this year.')}</p>}</Card>
    </>
  );
}
function Stats({ v }: { v: Live }): JSX.Element {
  const cols = colsFor(v.row.pos);
  const [log, setLog] = useState(false);
  if (!v.seasons.length) return <Card><Empty title={t('No games yet')} text={t('His numbers appear here after his first snap.')} /></Card>;
  const rows = [...v.seasons.map((s) => ({ ...s, key: `${s.y}-${s.tid}` })), { ...v.career, y: 0, tid: -9, key: 'c' }];
  const po = v.seasons.filter((s) => s.po && s.po.gp).map((s) => ({ ...s.po!, y: s.y, tid: s.tid, key: `${s.y}p` }));
  const year = { k: 'y', label: t('Season'), v: (x: (typeof rows)[number]) => (x.y ? <span className="flex items-center gap-1.5">{x.y}<TeamName tid={x.tid} size={18} className="text-[0.8rem] text-dim" /></span> : <b>{t('Career')}</b>) };
  const sc = cols.map((c) => ({ k: c.k, label: c.label, title: c.title, v: (x: (typeof rows)[number]) => fmt(c, x) }));
  return (
    <>
      <Card title={t('Regular season')} flush><StatTable rows={rows} keyOf={(x) => x.key} cols={[year, ...sc]} /></Card>
      {po.length > 0 && <Card title={t('Playoffs')} flush><StatTable rows={po} keyOf={(x) => x.key} cols={[year, ...sc]} /></Card>}
      {v.games.length > 0 && <Card title={t('Game by game')} flush>{(log ? v.games : v.games.slice(0, 6)).map((g) => <GameLine key={`${g.y}${g.gid}`} g={g} />)}{v.games.length > 6 && !log && <Button full kind="ghost" onClick={() => setLog(true)}>{t('Show all {n}', { n: v.games.length })}</Button>}</Card>}
      <p className="px-1 text-[0.8rem] text-faint">{cols.map((c) => `${c.label}: ${t(c.title)}`).join(', ')}</p>
    </>
  );
}
function GameLine({ g }: { g: Live['games'][number] }): JSX.Element {
  const tm = useTeam(g.opp);
  return <Row to={`result/${g.y}/${g.gid}`}><span className="flex items-center gap-2 text-sm"><TeamBadge t={tm} size={22} /><span className="min-w-0 flex-1"><span className="num block font-semibold">{t('{w}, {a} {o}, {r}', { w: g.wk, a: g.home ? t('vs') : t('at'), o: tm?.abbr ?? '', r: g.res })}</span><span className="block text-dim">{g.line || t('No stats')}</span></span></span></Row>;
}
function Person({ v }: { v: Live }): JSX.Element {
  return (
    <>
      {!v.pro && <Card title={t('Mood')} help="morale"><Meter v={v.row.mor} text={moraleWord(v.row.mor)} label={t('Morale')} />{v.reasons.length > 0 && <ul className="mt-2 list-disc ps-5 text-sm text-dim">{v.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}{v.promise && <p className="mt-2 text-sm text-warn">{t('You promised him a starting spot by week {w}.', { w: v.promise.w })}</p>}</Card>}
      <Card title={t('Personality')} help="persona">{v.per.map((p) => <KV key={p.k} k={p.name} v={p.v === null ? t('Unknown') : p.label} />)}{v.pro && v.per.some((p) => p.v === null) && <p className="mt-1 text-sm text-dim">{t('Interview him or order two scouting reports to learn more.')}</p>}</Card>
      {!v.pro && (
        <Card title={t('People')} help="mentor" flush>
          {v.mentor && <Row to={`player/${v.mentor.id}`}><span className="text-sm">{t('Mentored by {n}', { n: v.mentor.name })}</span></Row>}
          {v.mentees.map((m) => <Row key={m.id} to={`player/${m.id}`}><span className="text-sm">{t('Mentors {n} ({p})', { n: m.name, p: m.pos })}</span></Row>)}
          {v.friends.map((m) => <Row key={m.id} to={`player/${m.id}`}><span className="text-sm">{t('Friends with {n} ({p})', { n: m.name, p: m.pos })}</span></Row>)}
          {v.foe && <Row to={`player/${v.foe.id}`}><span className="text-sm text-bad">{t('Does not get along with {n}', { n: v.foe.name })}</span></Row>}
          {!v.mentor && !v.mentees.length && !v.friends.length && !v.foe && <p className="px-3.5 pb-3.5 text-sm text-dim">{t('No close ties in this locker room yet.')}</p>}
        </Card>
      )}
    </>
  );
}
function Story({ v }: { v: Live }): JSX.Element {
  return (
    <>
      {v.aw.length > 0 && <Card title={t('Awards')}>{v.aw.map((a, i) => <KV key={i} k={a.y} v={a.a} />)}</Card>}
      <Card title={t('Conduct and milestones')} flush>{v.log.length ? v.log.map((e, i) => <Row key={i}><span className="flex gap-2 text-sm">{['foul', 'ejection', 'fine', 'suspension', 'incident'].includes(e.kind) ? <Ban size={16} aria-hidden className="mt-0.5 shrink-0 text-bad" /> : <Star size={16} aria-hidden className="mt-0.5 shrink-0 text-accent2" />}<span>{e.text}<span className="num block text-[0.78rem] text-faint">{e.when}</span></span></span></Row>) : <p className="px-3.5 pb-3.5 text-sm text-dim">{t('Nothing on file.')}</p>}</Card>
      <Card title={t('Injury history')} flush>{v.injHist.length ? v.injHist.map((e, i) => <Row key={i} right={<span className="num text-sm text-dim">{t('{n} weeks', { n: e.w })}</span>}><span className="flex items-center gap-2 text-sm"><Cross size={15} aria-hidden className="text-bad" />{`${t(e.t)}, ${e.y}`}</span></Row>) : <p className="px-3.5 pb-3.5 text-sm text-dim">{t('No injuries on record.')}</p>}</Card>
    </>
  );
}
function Scout({ v }: { v: Live }): JSX.Element {
  const s = v.sc!;
  const id = v.row.id;
  return (
    <>
      <Card title={t('Reports')} help="scouting">
        <KV k={t('Reports ordered')} v={t('{n} of 3', { n: s.lvl })} /><KV k={t('Medical')} v={s.med ?? t('Two reports needed')} tone={s.med && s.med !== t('No concerns') ? 'bad' : undefined} /><KV k={t('Region')} v={s.region} /><KV k={t('Points left')} v={s.pts} />
        {s.mock && <p className="mt-1 text-sm text-dim">{t('Mock drafts have him at pick {n}.', { n: s.mock.n })}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button small kind="main" disabled={s.lvl >= 3 || s.pts < s.cost} onClick={() => void act('scout', id)}>{s.lvl >= 3 ? t('Fully scouted') : t('Scout ({n} points)', { n: s.cost })}</Button>
          <Button small disabled={s.interviewed || !s.canIv || s.iv <= 0} onClick={() => void act('interview', id)}>{s.interviewed ? t('Interviewed') : !s.canIv ? t('Interviews open at the combine') : t('Interview ({n} left)', { n: s.iv })}</Button>
          {!s.proDay && s.canIv && <Button small onClick={() => void act('proDay', id)}>{t('Visit his pro day')}</Button>}
        </div>
      </Card>
      <Card title={t('Combine')}>{s.combine ? <><KV k={t('40-yard dash')} v={t('{n} s', { n: s.combine.forty.toFixed(2) })} /><KV k={t('Bench press')} v={t('{n} reps', { n: s.combine.bench })} /><KV k={t('Vertical jump')} v={`${s.combine.vert}"`} /><KV k={t('Broad jump')} v={inch(s.combine.broad)} /><KV k={t('3-cone drill')} v={t('{n} s', { n: s.combine.cone.toFixed(2) })} /><KV k={t('Shuttle')} v={t('{n} s', { n: s.combine.shuttle.toFixed(2) })} /></> : <p className="text-sm text-dim">{t('The combine takes place after the season.')}</p>}</Card>
    </>
  );
}
function Retired({ v }: { v: Gone }): JSX.Element {
  const cols = colsFor(v.pos).filter((c) => v.st[c.k as 'gp'] !== undefined || c.d);
  return (
    <>
      <Card title={v.name}><p className="text-sm text-dim">{t('{p}, retired after {y}, {n} seasons, best rating {r}', { p: v.pos, y: v.last, n: v.seasons, r: v.peak })}</p>{v.hof && <div className="mt-2"><Pill tone="warn">{t('Hall of Fame, class of {y}', { y: v.hof })}</Pill></div>}<p className="mt-3"><TeamName tid={v.tid} long /></p></Card>
      <Card title={t('Career')}>{cols.map((c) => <KV key={c.k} k={t(c.title)} v={fmt(c, v.st)} />)}</Card>
      {v.aw.length > 0 && <Card title={t('Awards')}>{v.aw.map((a, i) => <KV key={i} k={a.y} v={a.a} />)}</Card>}
    </>
  );
}
export function Compare({ a, b }: { a: string; b: string }): JSX.Element {
  const v = useView('compare', Number(a), Number(b) || 0);
  if (!v) return <Loading />;
  if (!v.a) return <Empty title={t('Pick a player first')} action={<Button onClick={() => go('roster')}>{t('Go to roster')}</Button>} />;
  const A = v.a;
  const B = v.b;
  const opts = [{ v: 0, label: t('Choose the second player') }, ...v.options.filter((o) => o.id !== A.row.id).map((o) => ({ v: o.id, label: `${o.pos} ${o.name} (${o.ovr})` }))];
  const line = (k: string, name: string, x: number, y: number, f: (n: number) => string = String, low = false): JSX.Element => {
    const d = x === y ? 0 : x > y !== low ? 1 : -1;
    return <div key={k} className="grid grid-cols-[1fr_44%_1fr] items-center border-t border-line/60 py-2 text-center text-sm"><span className={cx('num', d > 0 ? 'font-bold text-good' : 'text-dim')}>{f(x)}{d > 0 && ' ◂'}</span><span className="text-dim">{name}</span><span className={cx('num', d < 0 ? 'font-bold text-good' : 'text-dim')}>{d < 0 && '▸ '}{f(y)}</span></div>;
  };
  return (
    <>
      <Select label={t('Second player')} v={Number(b) || 0} on={(x) => go(`compare/${a}/${x}`, true)} opts={opts} className="mb-3 w-full" />
      <Card flush><PlayerRow p={A.row} team />{B && <PlayerRow p={B.row} team />}</Card>
      {B && <Card title={t('Side by side')}>{line('o', t('Overall'), A.row.ovr, B.row.ovr)}{line('a', t('Age'), A.row.age, B.row.age, String, true)}{line('f', t('Scheme fit'), A.row.fit, B.row.fit)}{v.keys.map((k) => line(k.k, k.name, Math.round(A.r[k.k as Attr]), Math.round(B.r[k.k as Attr])))}{line('p', t('Pay per year'), A.apy, B.apy, money, true)}{line('m', t('Market value'), A.market, B.market, money)}</Card>}
      {B && <Card title={t('Last season played')}>{colsFor(A.row.pos).map((c) => line(c.k, t(c.title), Number(fmt(c, A.st)), Number(fmt(c, B.st)), String, ['int', 'sk', 'drp', 'ska', 'pen'].includes(c.k)))}</Card>}
    </>
  );
}
