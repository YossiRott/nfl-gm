/** Game tab: week preparation, scouting, practice, plan, press. */
import { useState } from 'react';
import { ArrowDownUp, BedSingle, Binoculars, CalendarDays, CheckCheck, ClipboardList, Dumbbell, Gauge, Headset, Mic, Play, Sparkles, Zap } from 'lucide-react';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import { act, useView } from '@/store/use';
import type { GamePlan, PracticePlan, Focus } from '@/worker/types';
import { go } from '../router';
import { Button, Card, Empty, Help, KV, Loading, Meter, Note, Rating, Row, Seg, Select, Slider, Tabs, Toggle } from '../components/base';
import { PlayerRow, TeamName } from '../components/sport';
import { AdvanceBar } from '../components/advance';
import { Matchup } from './home';
import { Tiles } from './team';

export function GameHub(): JSX.Element {
  const v = useView('play');
  const h = useApp((s) => s.head)!;
  const [busy, setBusy] = useState(false);
  if (!v) return <Loading />;
  const start = async (m: 'coach' | 'key' | 'quick'): Promise<void> => {
    if (v.blockers.length) return go(v.blockers[0].link);
    setBusy(true);
    if (m === 'quick') {
      const r = await act('playMine');
      if (r.ok && r.data !== null) go(`result/${h.season}/${r.data}`);
    } else if ((await act('live', m)).ok) go('live');
    setBusy(false);
  };
  const prep = (
    <Tiles l={[
      { to: 'scouting', icon: Binoculars, label: t('Scouting report') }, { to: 'practice', icon: Dumbbell, label: t('Practice plan'), sub: v.prep.length ? v.prep.map((x) => x.name).slice(0, 2).join(', ') : t('No focus yet') },
      { to: 'plan', icon: ClipboardList, label: t('Game plan') }, { to: 'depth', icon: ArrowDownUp, label: t('Depth chart') },
      { to: 'inactives', icon: BedSingle, label: t('Inactives') }, { to: 'press', icon: Mic, label: t('Press conference') },
    ]} />
  );
  if (!v.g) return <><AdvanceBar /><Card><Empty icon={CalendarDays} title={h.bye ? t('No game this week') : t('No games right now')} text={h.bye ? t('Use the time to rest, scout and look at the trade market.') : t('The season starts in late summer. The Office is where the work is now.')} action={<Button onClick={() => go(`schedule/${h.user}`)}>{t('Full schedule')}</Button>} /></Card>{['PRE', 'REG', 'PO'].includes(h.phase) && prep}</>;
  const modes = [
    { k: 'coach' as const, icon: Headset, n: t('Coach Mode'), s: t('Call every play, 10 to 20 minutes') }, { k: 'key' as const, icon: Zap, n: t('Key Moments'), s: t('Only the big decisions, 3 to 5 minutes') }, { k: 'quick' as const, icon: Gauge, n: t('Quick Sim'), s: t('Straight to the result') },
  ];
  return (
    <>
      <Matchup g={v.g} />
      {v.live ? <Button kind="main" full icon={Play} className="mb-3" onClick={() => go('live')}>{t('Back to the game, {a}-{b}', { a: v.score?.[0], b: v.score?.[1] })}</Button>
        : v.done ? <><Button kind="main" full className="mb-3" onClick={() => go(`result/${h.season}/${h.lastGid}`)}>{t('Game report')}</Button><AdvanceBar /></>
          : (
            <Card title={t('Play the game')} flush>
              {v.blockers.map((b) => <div key={b.link} className="px-3.5 pb-2"><button type="button" className="press min-h-[44px] text-start text-sm font-semibold text-bad underline" onClick={() => go(b.link)}>{b.text}</button></div>)}
              {modes.map((m) => (
                <div key={m.k} className="flex items-center border-t border-line/60">
                  <button type="button" disabled={busy} data-mode={m.k} onClick={() => void start(m.k)} className="press flex min-h-[64px] flex-1 items-center gap-3 ps-3.5 text-start disabled:opacity-50"><m.icon size={26} aria-hidden className="text-accent" /><span><span className="block font-head text-[1.2rem] font-bold leading-tight">{m.n}</span><span className="text-sm text-dim">{m.s}</span></span></button><Help k={m.k} />
                </div>
              ))}
            </Card>
          )}
      {!v.done && v.todo.length > 0 && <Card title={t('Before kick-off')} flush>{v.todo.map((x) => <Row key={x.link} to={x.link}><span className="text-[0.94rem]">{x.text}</span></Row>)}</Card>}
      {prep}
      <Card title={t('Unit by unit')}><Units rows={v.units.map((u) => ({ name: u.name, a: u.v, b: u.them }))} opp={v.g.opp} /></Card>
      <Button full icon={CalendarDays} onClick={() => go(`schedule/${h.user}`)}>{t('Full schedule')}</Button>
    </>
  );
}
function Units({ rows, opp }: { rows: { name: string; a: number; b: number }[]; opp: number }): JSX.Element {
  const me = useApp((s) => s.head)!.user;
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm font-semibold"><TeamName tid={me} /><TeamName tid={opp} /></div>
      {rows.map((u) => <div key={u.name} className="grid grid-cols-[36px_1fr_36px] items-center gap-3 border-t border-line/60 py-1.5 text-center text-sm"><Rating v={u.a} /><span><span className="text-dim">{u.name}</span><span className="block text-[0.78rem] font-semibold">{u.a - u.b >= 3 ? t('Your edge') : u.b - u.a >= 3 ? t('Their edge') : t('Even')}</span></span><Rating v={u.b} /></div>)}
    </div>
  );
}
export function Scouting(): JSX.Element {
  const v = useView('scouting');
  if (v === undefined) return <Loading />;
  if (!v) return <Card><Empty icon={Binoculars} title={t('No opponent to scout')} text={t('The report is ready as soon as a game is scheduled.')} /></Card>;
  return (
    <>
      <Card title={t('How to beat them')}><ul className="list-disc space-y-1.5 ps-5 text-[0.95rem]">{v.tips.length ? v.tips.map((x) => <li key={x}>{x}</li>) : <li>{t('No clear weakness. Play your own game and win the turnover battle.')}</li>}</ul></Card>
      <Card title={t('Who they are')}><KV k={t('Team')} v={<TeamName tid={v.opp} long />} /><KV k={t('Head coach')} v={`${v.hc}, ${t(v.pers)}`} /><KV k={t('Offense')} v={v.off} /><KV k={t('Defense')} v={`${v.def}, ${v.shell}`} /><KV k={t('Points for and against')} v={t('{a} and {b} a game', { a: v.ppg, b: v.papg })} /></Card>
      <Card title={t('Matchups')}><Units rows={v.pairs.map((p) => ({ name: p.side === 'off' ? t('Your {n}', { n: p.name.toLowerCase() }) : t('Their {n}', { n: p.name.toLowerCase() }), a: p.us, b: p.them }))} opp={v.opp} /></Card>
      <Card title={t('Tendencies')} help="advisor">{v.tend.map((x) => <KV key={x.name} k={x.name} v={x.v} />)}<p className="mt-1 text-[0.8rem] text-faint">{t('Analytics level {n} of 5. A better department narrows these ranges.', { n: v.level })}</p></Card>
      <Card title={t('Units')}>{v.units.map((u) => <KV key={u.name} k={u.name} v={t('{v}, number {r}', { v: u.v, r: u.rank })} />)}</Card>
      <Card title={t('Players to watch')} flush>{v.key.map((p) => <PlayerRow key={p.id} p={p} />)}</Card>
      <Card title={t('Their injuries')} flush>{v.inj.length ? v.inj.map((p) => <PlayerRow key={p.id} p={p} />) : <p className="px-3.5 pb-3.5 text-sm text-dim">{t('Nobody important is hurt.')}</p>}</Card>
      {v.meet.length > 0 && <Card title={t('Recent meetings')} flush>{v.meet.map((g) => <Row key={`${g.y}${g.gid}`} to={`result/${g.y}/${g.gid}`}><span className="num text-sm">{t('{w} {y}: {a}-{b}', { w: g.week, y: g.y, a: g.s?.[0], b: g.s?.[1] })}</span></Row>)}</Card>}
    </>
  );
}
const DAYS = ['Wednesday', 'Thursday', 'Friday'];
export function Practice(): JSX.Element {
  const v = useView('practice');
  if (!v) return <Loading />;
  const p = v.plan;
  const save = (x: Partial<PracticePlan>): void => void act('practice', { ...p, ...x });
  const day = (i: number, x: Partial<PracticePlan['days'][number]>): void => save({ days: p.days.map((d, j) => (j === i ? { ...d, ...x } : d)) });
  return (
    <>
      {v.mode === 'staff' && <Note>{t('The staff runs practice. Your changes count until they set the next plan.')}</Note>}
      {v.done && <Note tone="warn">{t('This week\'s practices are over. Changes count from next week.')}</Note>}
      <Card title={t('Staff suggestion')}><p className="mb-3 text-sm text-dim">{v.sugText}</p><div className="flex gap-2"><Button full icon={Sparkles} kind={v.mode === 'ask' && !v.ok ? 'main' : 'soft'} onClick={() => void act('approve', 'practice')}>{t('Use it')}</Button>{!v.ok && <Button full icon={CheckCheck} onClick={() => void act('confirm', 'practice')}>{t('Keep mine')}</Button>}</div></Card>
      {p.days.map((d, i) => (
        <Card key={i} title={t(DAYS[i])}>
          <Select label={t('Focus on {d}', { d: t(DAYS[i]) })} v={d.focus} on={(f) => day(i, { focus: f as Focus })} opts={v.focus.map((f) => ({ v: f.k as Focus, label: f.name }))} className="mb-2 w-full" />
          <Seg label={t('Intensity')} v={d.int} on={(x) => day(i, { int: x as 0 | 1 | 2 })} opts={[{ v: 0, label: t('Light') }, { v: 1, label: t('Normal') }, { v: 2, label: t('Hard, full pads') }]} />
        </Card>
      ))}
      <Card title={t('Snaps for the backups')}><Seg label={t('Snaps for the backups')} v={p.backups} on={(x) => save({ backups: x as 0 | 1 | 2 })} opts={[{ v: 0, label: t('Few') }, { v: 1, label: t('Normal') }, { v: 2, label: t('Many') }]} /><p className="pt-2 text-sm text-dim">{t('More snaps develop young players, fewer prepare the starters.')}</p></Card>
      <Card title={t('Effect this week')}><Meter label={t('Team freshness')} help="fatigue" v={100 - v.fat} /><div className="mt-2">{v.prep.length ? v.prep.map((x) => <KV key={x.k} k={x.name} v={`+${x.v.toFixed(1)}`} tone="good" />) : <p className="text-sm text-dim">{t('Nothing yet.')}</p>}</div></Card>
    </>
  );
}
/** Also used in the sheet during a live game. */
export function PlanForm({ live, tab: first = 'off' }: { live?: boolean; tab?: string }): JSX.Element {
  const v = useView('plan', !!live);
  const [tab, setTab] = useState(first);
  if (!v) return <Loading />;
  const p = v.plan;
  const set = (x: Partial<GamePlan>): void => void act('plan', x, !!live);
  const sl = (k: keyof GamePlan, label: string, ends: [string, string], max = 100): JSX.Element => <Slider key={k} label={t(label)} v={p[k] as number} max={max} step={max > 10 ? 5 : 1} show={(x) => `${x}%`} on={(x) => set({ [k]: x })} ends={[t(ends[0]), t(ends[1])]} />;
  return (
    <>
      <Tabs v={tab} on={setTab} opts={[{ v: 'off', label: t('Offense') }, { v: 'def', label: t('Defense') }, { v: 'sit', label: t('Situations') }, { v: 'st', label: t('Special teams') }]} />
      <Card className={live ? '!bg-transparent [&>div]:!p-0' : undefined}>
        {tab === 'off' && <>
          {sl('run', 'Run share', ['Pass heavy', 'Run heavy'])}{sl('aggr', 'Deep passing', ['Short and safe', 'Take shots'])}{sl('pa', 'Play-action', ['Rarely', 'Often'])}{sl('protect', 'Extra blockers', ['Send everyone out', 'Protect the QB'])}
          <p className="pb-1.5 pt-2 text-sm font-medium">{t('Tempo')}</p><Seg label={t('Tempo')} v={p.tempo} on={(x) => set({ tempo: x })} opts={[{ v: 0, label: t('Slow') }, { v: 1, label: t('Normal') }, { v: 2, label: t('Fast') }]} />
          <p className="pb-1.5 pt-3 text-sm font-medium">{t('Feature player')}</p><Select label={t('Feature player')} className="w-full" v={p.feature ?? 0} on={(x) => set({ feature: x || null })} opts={[{ v: 0, label: t('Spread the ball') }, ...v.targets.map((x) => ({ v: x.id, label: `${x.pos} ${x.name} (${x.ovr})` }))]} />
        </>}
        {tab === 'def' && <>
          {sl('blitz', 'Blitz rate', ['Four rushers', 'Bring pressure'], 60)}{sl('man', 'Man coverage', ['Zone', 'Man'])}
          <p className="pb-1.5 pt-2 text-sm font-medium">{t('Coverage shell')}</p><Select label={t('Coverage shell')} className="w-full" v={p.shell} on={(x) => set({ shell: x })} opts={[{ v: 5, label: t('Mixed') }, ...[0, 1, 2, 3, 4].map((x) => ({ v: x, label: t('Cover {n}', { n: x }) }))]} />
          <Slider label={t('What the front looks for')} v={p.focus} step={5} show={(x) => (x < 42 ? t('Stop the run') : x > 58 ? t('Rush the passer') : t('Balanced'))} on={(x) => set({ focus: x })} ends={[t('Stop the run'), t('Rush the passer')]} />
          <Toggle label={t('Shadow their best receiver')} on={p.shadow} set={(x) => set({ shadow: x })} /><Toggle label={t('Spy a running quarterback')} on={p.spy} set={(x) => set({ spy: x })} />
        </>}
        {tab === 'sit' && <>
          <p className="pb-1.5 text-sm font-medium">{t('With a lead')}</p><Seg label={t('With a lead')} v={p.lead} on={(x) => set({ lead: x })} opts={[{ v: 'attack', label: t('Keep attacking') }, { v: 'balanced', label: t('Balanced') }, { v: 'clock', label: t('Run the clock') }]} />
          <p className="pb-1.5 pt-3 text-sm font-medium">{t('When behind')}</p><Seg label={t('When behind')} v={p.trail} on={(x) => set({ trail: x })} opts={[{ v: 'patient', label: t('Stay patient') }, { v: 'aggr', label: t('Take risks') }, { v: 'rest', label: t('Rest starters if lost') }]} />
          {sl('go4', 'Go for it on 4th down', ['Kick', 'Go for it'])}{sl('two', 'Two-point tries', ['Rarely', 'Often'])}{sl('rot', 'Rotation', ['Starters play', 'Keep legs fresh'])}
        </>}
        {tab === 'st' && <>{sl('ret', 'Returns', ['Fair catch', 'Return everything'])}{sl('fake', 'Fake kicks', ['Never', 'Sometimes'], 20)}{sl('onside', 'Surprise onside kicks', ['Never', 'Sometimes'], 20)}</>}
      </Card>
    </>
  );
}
export function PlanScreen(): JSX.Element {
  const v = useView('plan');
  if (!v) return <Loading />;
  return (
    <>
      {v.mode === 'staff' && <Note>{t('The staff writes the plan each week. Change that under Delegation to keep your own.')}</Note>}
      <div className="mb-3 flex gap-2"><Button full icon={Sparkles} kind={v.mode === 'ask' && !v.ok ? 'main' : 'soft'} onClick={() => void act('approve', 'plan')}>{t('Use the staff plan')}</Button>{!v.ok && <Button full icon={CheckCheck} onClick={() => void act('confirm', 'plan')}>{t('Keep mine')}</Button>}</div>
      <PlanForm />
    </>
  );
}
export function Press(): JSX.Element {
  const v = useView('press');
  if (!v) return <Loading />;
  const p = v.p;
  if (!p) {
    const when = v.played ? 'post' : 'pre';
    const open = v.can && !(when === 'pre' ? v.pre : v.post);
    return <Card><Empty icon={Mic} title={open ? (when === 'pre' ? t('The reporters are waiting') : t('Questions about the game')) : t('No press conference now')} text={open ? t('Three questions. Your words reach the players, the owner and the fans.') : t('You can speak once before and once after each game of the season.')} action={open ? <Button kind="main" onClick={() => void act('pressOpen', when)}>{t('Step to the podium')}</Button> : <Button onClick={() => go('game')}>{t('Back')}</Button>} /></Card>;
  }
  const q = p.qs[p.at];
  return (
    <>
      {p.res.map((r, i) => <div key={i} className="mb-2 rounded-lg bg-panel p-3 text-sm"><p className="text-dim">{p.qs[i].q}</p><p className="mt-1 font-medium">{r}</p></div>)}
      {q ? (
        <Card title={t('Question {a} of {b}', { a: p.at + 1, b: p.qs.length })}><p className="mb-4 font-head text-[1.4rem] font-bold leading-snug">{q.q}</p><div className="space-y-2">{q.opts.map((o, i) => <button key={i} type="button" data-opt={i} onClick={() => void act('pressAnswer', i)} className="press flex min-h-[54px] w-full flex-col justify-center rounded-md bg-raised px-3.5 py-2 text-start"><b className="text-[0.95rem]">{o.label}</b><span className="text-[0.8rem] text-dim">{o.tone}</span></button>)}</div></Card>
      ) : <Button kind="main" full onClick={() => void act('pressClose').then(() => go('game'))}>{t('Leave the podium')}</Button>}
    </>
  );
}
