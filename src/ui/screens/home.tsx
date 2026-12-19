/** Home tab: week hub, inbox, decisions, storylines, guide. */
import { useEffect, useState } from 'react';
import { Archive, ArrowRight, BookOpen, CheckCheck, CircleAlert, CircleCheck, Flame, Info, Mail, Newspaper, Target, X, type LucideIcon } from 'lucide-react';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import { act, useView } from '@/store/use';
import { exportSave } from '@/store/careers';
import type { ViewData } from '@/store/client';
import { go } from '../router';
import { COND, ago, moraleWord, int, temp } from '../format';
import { Badge, Button, Card, Empty, IconBtn, Loading, Meter, Pill, Row, Tabs, cx } from '../components/base';
import { PlayerRow, TeamBadge, useSlab, useTeam } from '../components/sport';
import { AdvanceBar } from '../components/advance';
import { TIPS } from '../tips';

type HomeV = ViewData<'home'>;
/** Two team slabs facing each other, like the graphic before kick-off. */
export function Matchup({ g, children }: { g: NonNullable<HomeV['next']>; children?: React.ReactNode }): JSX.Element {
  const a = useTeam(g.a);
  const h = useTeam(g.h);
  const sa = useSlab(a);
  const sh = useSlab(h);
  const rec = (x: typeof a): string => (x ? `${x.w}-${x.l}${x.t ? `-${x.t}` : ''}` : '');
  return (
    <section className="mb-3 overflow-hidden rounded-lg bg-panel">
      <div className="grid grid-cols-2" dir="ltr">
        {[{ x: a, s: sa }, { x: h, s: sh }].map(({ x, s }, i) => (
          <button key={i} type="button" onClick={() => x && go(`club/${x.tid}`)} style={s} className={cx('press flex items-center gap-2.5 px-3 py-3 leading-none', i ? 'flex-row-reverse text-right' : 'text-left')}>
            <TeamBadge t={x} size={54} className="on-slab" />
            <span className="min-w-0"><span className="block truncate font-head text-[1.4rem] font-extrabold">{x?.name}</span><span className="num mt-1 block text-sm font-semibold">{rec(x)}</span></span>
          </button>
        ))}
      </div>
      <div className="px-3.5 py-3 text-sm">
        <p className="font-semibold">{g.neutral ? t('{s}, neutral site', { s: g.slotName }) : t('{s} at {p}', { s: g.slotName, p: g.stadium })}{g.rival && <> <Pill tone="warn"><Flame size={11} aria-hidden />{t('Rivalry')}</Pill></>}</p>
        <p className="mt-0.5 text-dim">{[g.wx && (g.dome ? t('Indoors') : t('{c}, {t}, wind {w} mph', { c: t(COND[g.wx.cond]), t: temp(g.wx.temp), w: Math.round(g.wx.wind) })), g.spread === 0 ? t('even matchup') : g.spread > 0 ? t('you are favored by {n}', { n: g.spread }) : t('underdog by {n}', { n: -g.spread })].filter(Boolean).join(', ')}</p>
        <p className="num text-dim">{t('Expected crowd: {n} of {c} ({p}%)', { n: int(g.att), c: int(g.cap), p: Math.round((g.att / g.cap) * 100) })}</p>
        {children}
      </div>
    </section>
  );
}
function Backup(): JSX.Element | null {
  const p = useApp((s) => s.prefs);
  const pref = useApp((s) => s.pref);
  const h = useApp((s) => s.head);
  const [now] = useState(Date.now);
  useEffect(() => {
    if (!p.backupAt) pref({ backupAt: Date.now() });
  }, [p.backupAt, pref]);
  if (!h || !p.backupAt || now - Math.max(p.backupAt, p.backupHide) < 7 * 864e5) return null;
  return (
    <div className="mb-3 flex items-center gap-2 rounded-lg bg-panel py-1 pe-1 ps-3 text-sm"><Archive size={18} aria-hidden className="shrink-0 text-warn" /><span className="min-w-0 flex-1 py-1.5">{t('Last backup {a}. Export your save to be safe.', { a: ago(p.backupAt) })}</span><Button small onClick={() => void exportSave()}>{t('Export')}</Button><IconBtn icon={X} size={16} label={t('Remind me next week')} onClick={() => pref({ backupHide: Date.now() })} /></div>
  );
}
const TONE_ICON: Record<string, [LucideIcon, string]> = { bad: [CircleAlert, 'text-bad'], warn: [CircleAlert, 'text-warn'], info: [Info, 'text-info'] };
export function Home(): JSX.Element {
  const v = useView('home');
  const h = useApp((s) => s.head);
  if (!v || !h) return <Loading />;
  const last = v.last;
  const mine = last ? (last.h === h.user ? 1 : 0) : 0;
  return (
    <>
      <AdvanceBar />
      <Backup />
      {v.next && !v.next.s ? <Matchup g={v.next} /> : h.bye && h.phase === 'REG' ? <Card title={t('Bye week')}><p className="text-sm text-dim">{t('No game this week. Players recover and the rest of the league plays on.')}</p></Card> : null}
      {last?.s && (
        <button type="button" onClick={() => go(`result/${last.y}/${last.gid}`)} className="press mb-3 flex min-h-[52px] w-full items-center gap-3 rounded-lg bg-panel px-3.5 text-start text-sm">
          <span className={cx('grid h-8 w-8 place-items-center rounded font-head text-lg font-extrabold', last.s[mine] > last.s[1 - mine] ? 'bg-good text-bg' : 'bg-raised text-ink')}>{last.s[mine] > last.s[1 - mine] ? t('W') : last.s[mine] < last.s[1 - mine] ? t('L') : t('T')}</span>
          <span className="num min-w-0 flex-1 font-semibold">{t('{a}-{b} against the {o}', { a: last.s[mine], b: last.s[1 - mine], o: h.teams[mine ? last.a : last.h].name })}</span><span className="text-dim">{t('Report')}</span><ArrowRight size={16} aria-hidden className="text-faint rtl:rotate-180" />
        </button>
      )}
      <Card title={t('To do')} flush right={v.todos.length > 0 && <span className="num pe-2 text-sm text-dim">{v.todos.length}</span>}>
        {v.todos.length ? v.todos.map((x) => {
          const [I, c] = TONE_ICON[x.tone];
          return <Row key={x.link + x.text} to={x.link} right={x.n ? <Badge n={x.n} /> : undefined}><span className="flex items-center gap-2.5 text-[0.94rem]"><I size={18} aria-hidden className={cx('shrink-0', c)} />{x.text}</span></Row>;
        }) : <p className="flex items-center gap-2 px-3.5 pb-3.5 text-sm text-dim"><CircleCheck size={18} aria-hidden className="text-good" />{t('Nothing is waiting for you. Move on when you are ready.')}</p>}
      </Card>
      <Card title={t('Where you stand')}>
        <div className="space-y-2.5">
          <Meter label={t('Job security')} v={v.trust} help="trust" />
          <Meter label={t('Team chemistry')} v={v.chem} help="chemistry" />
          <Meter label={t('Locker room mood')} v={v.mor} text={moraleWord(v.mor)} help="morale" />
          <Meter label={t('Fan hype')} v={v.hype} help="hype" />
        </div>
        {h.phase === 'REG' || h.phase === 'PO' ? <p className="num mt-3 text-sm text-dim">{v.seed <= 7 ? t('Number {d} in the division, playoff seed {s}, power rank {p}.', { d: v.divRank, s: v.seed, p: v.power }) : t('Number {d} in the division, outside the playoffs, power rank {p}.', { d: v.divRank, p: v.power })}</p> : null}
      </Card>
      {v.goals.length > 0 && (
        <Card title={t('What {n} expects', { n: v.owner })} help="goals" flush>
          {v.goals.map((g) => <Row key={g.text} to="owner" chev={false}><span className="flex items-center gap-2.5 text-[0.94rem]">{g.met ? <CircleCheck size={18} className="shrink-0 text-good" aria-label={t('On track')} /> : <Target size={18} className="shrink-0 text-dim" aria-label={t('Open')} />}{g.text}</span></Row>)}
        </Card>
      )}
      {v.stories.length > 0 && <Card title={t('Storylines')} flush right={<Button small kind="ghost" onClick={() => go('stories')}>{t('All')}</Button>}>{v.stories.slice(0, 3).map((s) => <StoryRow key={s.id} s={s} />)}</Card>}
      <Card title={t('News')} flush right={<Button small kind="ghost" onClick={() => go('news')}>{t('All')}</Button>}>
        {v.news.length ? v.news.map((n) => <NewsRow key={n.id} n={n} />) : <Empty icon={Newspaper} title={t('A quiet week')} />}
      </Card>
      {h.season === h.start && !h.tut.off && <Button full icon={BookOpen} onClick={() => go('guide')}>{t('First season guide')}</Button>}
    </>
  );
}
const StoryRow = ({ s }: { s: HomeV['stories'][number] }): JSX.Element => (
  <Row to={s.pid ? `player/${s.pid}` : s.tid !== undefined && s.tid >= 0 ? `club/${s.tid}` : undefined}><b className="block text-[0.94rem] leading-tight">{s.title}</b><span className="mt-0.5 block text-sm text-dim">{s.text}</span></Row>
);
export function NewsRow({ n }: { n: HomeV['news'][number] }): JSX.Element {
  const to = n.pid ? `player/${n.pid}` : n.gid ? `result/${n.y}/${n.gid}` : n.tid !== undefined && n.tid >= 0 ? `club/${n.tid}` : undefined;
  const tm = useTeam(n.tid ?? -1);
  return <Row to={to} chev={false}><span className="flex items-start gap-2.5">{tm ? <TeamBadge t={tm} size={24} className="mt-0.5" /> : <Newspaper size={20} aria-hidden className="ms-0.5 mt-0.5 shrink-0 text-faint" />}<span><span className={cx('block text-[0.92rem] leading-snug', n.big && 'font-bold')}>{n.t}</span><span className="num text-[0.76rem] text-faint">{n.when}</span></span></span></Row>;
}
export function Stories(): JSX.Element {
  const v = useView('stories');
  if (!v) return <Loading />;
  return <Card flush>{v.length ? v.map((s) => <StoryRow key={s.id} s={s} />) : <Empty icon={Newspaper} title={t('No storylines yet')} text={t('They appear as the season unfolds: streaks, rookies, records and rivalries.')} />}</Card>;
}

const ROLE: Record<string, string> = { owner: 'Owner', staff: 'Staff', player: 'Player', agent: 'Agent', league: 'League', media: 'Media', gm: 'Other teams', medical: 'Medical' };
export function Inbox({ a }: { a: string }): JSX.Element {
  const v = useView('inbox');
  const [f, setF] = useState('all');
  if (!v) return <Loading />;
  if (a) {
    const m = v.find((x) => x.id === Number(a));
    return m ? <Message m={m} /> : <Empty icon={Mail} title={t('This message is gone')} />;
  }
  const l = v.filter((m) => f === 'all' || (f === 'new' ? !m.read : m.role === f));
  const roles = [...new Set(v.map((m) => m.role))];
  return (
    <>
      <Tabs v={f} on={setF} opts={[{ v: 'all', label: t('All') }, { v: 'new', label: t('Unread'), n: v.filter((m) => !m.read).length }, ...roles.map((r) => ({ v: r, label: t(ROLE[r] ?? 'Other') }))]} />
      {v.some((m) => !m.read) && <Button small icon={CheckCheck} className="mb-3" onClick={() => void act('readAll')}>{t('Mark all as read')}</Button>}
      <Card flush>
        {l.length ? l.slice(0, 120).map((m) => (
          <Row key={m.id} onClick={() => { if (!m.read) void act('read', m.id); go(`inbox/${m.id}`); }}>
            <span className="flex items-baseline justify-between gap-2 text-[0.8rem] text-dim"><span className="truncate">{m.from}</span><span className="num shrink-0">{m.when}</span></span>
            <span className={cx('flex items-center gap-2 text-[0.95rem] leading-tight', !m.read && 'font-bold')}>{!m.read && <span className="h-2 w-2 shrink-0 rounded-full bg-fill" aria-label={t('Unread')} />}{m.subj}</span>
            <span className="block truncate text-sm text-dim">{m.body}</span>
          </Row>
        )) : <Empty icon={Mail} title={t('No messages here')} text={t('Owner, players, agents and other teams write to you during the season.')} />}
      </Card>
    </>
  );
}
function Message({ m }: { m: ViewData<'inbox'>[number] }): JSX.Element {
  const ev = useView('events');
  const card = ev?.find((c) => c.id === m.card);
  return (
    <>
      <Card title={m.subj}><p className="text-sm text-dim">{t('{f}, {w}', { f: m.from, w: m.when })}</p><p className="mt-3 whitespace-pre-line leading-relaxed">{m.body}</p>{m.link && !card && <Button kind="main" className="mt-4" onClick={() => go(m.link!)}>{t('Open')}</Button>}</Card>
      {card && <EventCardView c={card} />}
    </>
  );
}
function EventCardView({ c, onDone }: { c: ViewData<'events'>[number]; onDone?: (r: string) => void }): JSX.Element {
  const [busy, setBusy] = useState(false);
  return (
    <Card title={c.title}>
      <p className="mb-3 leading-relaxed">{c.text}</p>
      {c.who && <div className="-mx-3.5 mb-3 border-y border-line"><PlayerRow p={c.who} /></div>}
      <div className="space-y-2">
        {c.opts.map((o, i) => <button key={i} type="button" disabled={busy} data-opt={i} onClick={() => { setBusy(true); void act('resolve', c.id, i).then((r) => { setBusy(false); if (r.ok) (onDone ?? ((x: string) => useApp.getState().toast(x)))(r.data); }); }} className="press flex min-h-[54px] w-full flex-col justify-center rounded-md bg-raised px-3.5 py-2 text-start disabled:opacity-50"><b className="text-[0.95rem]">{o.label}</b>{o.hint && <span className="text-[0.8rem] text-dim">{o.hint}</span>}</button>)}
      </div>
    </Card>
  );
}
export function Events(): JSX.Element {
  const v = useView('events');
  const [res, setRes] = useState<string | null>(null);
  if (!v) return <Loading />;
  return (
    <>
      {res && <Card title={t('What happened')}><p className="leading-relaxed">{res}</p>{!v.length && <Button kind="main" full className="mt-4" onClick={() => go('')}>{t('Back to Home')}</Button>}</Card>}
      {v.map((c) => <EventCardView key={c.id} c={c} onDone={setRes} />)}
      {!v.length && !res && <Empty icon={CircleCheck} title={t('No open decisions')} text={t('Things will come up. They always do.')} action={<Button onClick={() => go('')}>{t('Back to Home')}</Button>} />}
    </>
  );
}
const GUIDE: [string, string, string][] = [
  ['Set up the week', 'Check the to-do list, practice plan, game plan and depth chart. The staff has a suggestion for everything.', 'game'],
  ['Play your first game', 'Start with Key Moments to learn the flow, then try Coach Mode for a big game.', 'game'],
  ['Keep people happy', 'Talk to unhappy players on their profile and answer messages. Morale and chemistry decide close games.', 'chemistry'],
  ['Look ahead', 'Contracts that end this year are listed under Contracts. Extend the players you need before spring.', 'contracts'],
  ['Scout the draft class', 'Spend scouting points during the season. Narrow ranges mean fewer bad surprises.', 'draft'],
  ['The offseason', 'Re-sign, combine, free agency, draft, OTAs, camp. One step at a time, the advance button always shows what comes next.', 'office'],
  ['Too much?', 'Delegation hands any area to the staff. You can change it every day.', 'delegation'],
];
export function Guide(): JSX.Element {
  const off = useApp((s) => s.head?.tut.off);
  return (
    <>
      <p className="mb-3 text-dim">{t('You are head coach and general manager. This is how a first season goes.')}</p>
      <ol className="mb-4 overflow-hidden rounded-lg bg-panel">
        {GUIDE.map(([h, b, l], i) => <li key={h}><Row to={l}><span className="flex gap-3"><span className="num w-6 shrink-0 font-head text-2xl font-extrabold leading-none text-accent">{i + 1}</span><span><b className="block leading-tight">{t(h)}</b><span className="text-sm text-dim">{t(b)}</span></span></span></Row></li>)}
      </ol>
      <Button full onClick={() => { void act('tut', 'off', !off); if (off) for (const k of Object.keys(TIPS)) void act('tut', `t:${k}`, false); }}>{off ? t('Show tips on every screen') : t('Turn off tips')}</Button>
    </>
  );
}
