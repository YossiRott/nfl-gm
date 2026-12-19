/** Coach Mode and Key Moments. One screen: score bug, field, last play, decision. */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BarChart3, ClipboardList, Flag, HandMetal, ListOrdered, Pause, RefreshCcw, Timer, Users, Volume2, Wand2, Wind, type LucideIcon } from 'lucide-react';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import { act, useView } from '@/store/use';
import type { ViewData } from '@/store/client';
import type { DefCall, Formation, OffCall, PlayType, Pkg } from '@/worker/types';
import { go } from '../router';
import { COND, clockStr, int, pct, temp } from '../format';
import { Button, Card, Empty, Help, KV, Loading, Meter, Pill, Row, Seg, Sheet, Toggle, cx } from '../components/base';
import { TeamBadge, useSlab, useTeam } from '../components/sport';
import { Field } from '../components/field';
import { cheer, groan, tap, whistle } from '../sound';
import { PlanForm } from './game';

type LV = NonNullable<ViewData<'live'>>;
const CARD: Record<PlayType, [string, string]> = { inside: ['Inside run', 'Between the tackles'], outside: ['Outside run', 'Speed to the edge'], qbrun: ['QB run', 'Option or draw'], screen: ['Screen', 'Beats the blitz'], quick: ['Quick pass', 'Out in two seconds'], short: ['Short pass', 'Move the chains'], deep: ['Deep shot', 'Big play or nothing'], pa: ['Play-action', 'Fake, then throw'], trick: ['Trick play', 'Once a game'] };
const FORM: Record<Formation, string> = { shotgun: 'Shotgun', under: 'Under center', empty: 'Empty', heavy: 'Heavy' };
const PKG: Record<Pkg, string> = { base: 'Base', nickel: 'Nickel', dime: 'Dime', goal: 'Goal line' };
const ord = (n: number): string => [t('1st'), t('2nd'), t('3rd'), t('4th')][n - 1] ?? '';
const qtr = (v: { q: number; ot: boolean }): string => (v.ot ? t('OT') : ord(v.q));

export function Live(): JSX.Element {
  const v = useView('live');
  const h = useApp((s) => s.head);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<'auto' | 'subs' | 'plan' | 'stats' | 'log' | null>(null);
  const prev = useRef<{ n: number; me: number; them: number } | null>(null);
  const sc = v ? [v.side[v.me].score, v.side[1 - v.me].score] : null;
  useEffect(() => {
    if (!v || !sc) return;
    const p = prev.current;
    if (p && p.n !== v.n) {
      if (sc[0] > p.me) cheer();
      else if (sc[1] > p.them) groan();
      else if (v.last.flag) whistle();
    }
    prev.current = { n: v.n, me: sc[0], them: sc[1] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v?.n]);
  if (v === undefined) return <div className="p-3 pt-safe"><Loading /></div>;
  if (!v) return <div className="pt-safe"><Empty title={t('No game is running')} text={t('Start one from the Game tab.')} action={<Button kind="main" onClick={() => go('game', true)}>{t('Go to the Game tab')}</Button>} /></div>;
  const run = async (f: () => Promise<unknown>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    await f();
    setBusy(false);
  };
  const off = (o: OffCall): void => void run(() => act('liveStep', { off: o }));
  const step = (): void => void run(() => act('liveStep', {}));
  const auto = (u: 'n' | 'drive' | 'half' | 'game', n?: number): void => {
    setSheet(null);
    void run(() => act('liveAuto', u, n));
  };
  const finish = (): void => void run(async () => {
    const r = await act('liveFinish');
    if (r.ok) go(`result/${h!.season}/${r.data}`, true);
  });
  const over = v.phase === 'over';
  const mine = v.side[v.me];
  return (
    <div className="flex min-h-full flex-col pb-[calc(env(safe-area-inset-bottom)+12px)]">
      <ScoreBug v={v} />
      <div className="px-3">
        <Commentary v={v} />
        {v.phase !== 'over' && <WinBar v={v} />}
        {over ? <Over v={v} finish={finish} busy={busy} /> : (
          <div className={cx('transition-opacity', busy && 'pointer-events-none opacity-60')}>
            {v.chal && (
              <Card title={t('Throw the challenge flag?')}><p className="mb-3 text-sm">{v.chal.text}{' '}<span className="text-dim">{t('{n} challenges left. A lost one costs a timeout.', { n: v.chal.left })}</span></p>
                <div className="grid grid-cols-2 gap-2"><Button icon={Flag} kind="main" disabled={v.chal.left <= 0 || !v.chal.hint} onClick={() => void run(async () => { const r = await act('liveChallenge'); if (r.ok) useApp.getState().toast(r.data ? t('The call is overturned!') : t('The call stands.'), r.data ? 'ok' : 'bad'); })}>{t('Challenge')}</Button><Button data-next onClick={step}>{t('Accept the call')}</Button></div></Card>
            )}
            {!v.chal && v.phase === 'half' && <HalfTime v={v} cont={step} plan={() => setSheet('plan')} />}
            {!v.chal && v.phase !== 'half' && (v.need === 'off' || v.need === 'fourth') && <Offense v={v} off={off} />}
            {!v.chal && v.phase !== 'half' && v.need === 'def' && <Defense v={v} go={(d) => void run(() => act('liveStep', { def: d }))} coord={step} />}
            {!v.chal && v.phase !== 'half' && v.need === 'pat' && <Card title={t('After the touchdown')}>{v.two && <p className="mb-3 text-sm text-dim">{v.two}</p>}<div className="grid grid-cols-2 gap-2"><Button kind="main" data-next onClick={() => void run(() => act('liveStep', { pat: 1 }))}>{t('Kick the extra point')}</Button><Button onClick={() => void run(() => act('liveStep', { pat: 2 }))}>{t('Go for two')}</Button></div></Card>}
            {!v.chal && v.phase !== 'half' && v.need === 'kick' && <Card title={t('Kick-off')}><div className="grid grid-cols-2 gap-2"><Button kind="main" data-next onClick={() => void run(() => act('liveStep', { onside: false }))}>{t('Kick deep')}</Button><Button onClick={() => void run(() => act('liveStep', { onside: true }))}>{t('Onside kick')}</Button></div></Card>}
            {!v.chal && v.phase !== 'half' && !v.need && <Button full kind="main" data-next className="mb-3" onClick={step}>{t('Next play')}</Button>}
            {v.phase !== 'half' && <div className="mb-3 grid grid-cols-4 gap-1.5">
              <Tool icon={Timer} label={t('Timeout')} off={!mine.to} on={() => void run(() => act('liveTimeout', false))} />
              <Tool icon={HandMetal} label={t('Calm them')} off={!mine.to} on={() => void run(() => act('liveTimeout', true))} />
              <Tool icon={Wand2} label={t('Coordinator')} on={() => setSheet('auto')} />
              <Tool icon={Users} label={t('Players')} on={() => setSheet('subs')} />
              <Tool icon={ClipboardList} label={t('Plan')} on={() => setSheet('plan')} />
              <Tool icon={BarChart3} label={t('Stats')} on={() => setSheet('stats')} />
              <Tool icon={ListOrdered} label={t('Plays')} on={() => setSheet('log')} />
              <Tool icon={ArrowLeft} label={t('Leave')} on={() => go('game')} />
            </div>}
          </div>
        )}
        <Mood v={v} />
      </div>
      <Sheet open={sheet === 'auto'} onClose={() => setSheet(null)} title={t('Coordinator calls plays')}><div className="-mx-4 pb-2"><Row onClick={() => auto('n', 5)}>{t('For the next 5 plays')}</Row><Row onClick={() => auto('drive')}>{t('Until this drive ends')}</Row><Row onClick={() => auto('half')}>{v.q <= 2 ? t('Until half-time') : t('Until the end')}</Row><Row onClick={() => auto('game')}>{t('For the rest of the game')}</Row></div></Sheet>
      <Sheet open={sheet === 'plan'} onClose={() => setSheet(null)} title={t('Adjust the plan')} tall><PlanForm live /></Sheet>
      <Sheet open={sheet === 'subs'} onClose={() => setSheet(null)} title={t('Your players')} tall><Subs v={v} /></Sheet>
      <Sheet open={sheet === 'stats'} onClose={() => setSheet(null)} title={t('Box score')} tall><LiveStats v={v} /></Sheet>
      <Sheet open={sheet === 'log'} onClose={() => setSheet(null)} title={t('Play by play')} tall><ol className="pb-3">{[...v.log].reverse().map((x, i) => <li key={i} className="border-t border-line/60 py-2 text-sm first:border-0"><span className="num block text-[0.76rem] text-faint">{`${ord(x.q) || t('OT')} ${clockStr(x.c)}`}</span>{x.t}</li>)}</ol></Sheet>
    </div>
  );
}
const Tool = ({ icon: I, label, on, off }: { icon: LucideIcon; label: string; on: () => void; off?: boolean }): JSX.Element => <button type="button" disabled={off} onClick={() => { tap(); on(); }} className="press flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-md bg-panel text-[0.74rem] font-semibold text-dim disabled:opacity-40"><I size={19} aria-hidden />{label}</button>;

function ScoreBug({ v }: { v: LV }): JSX.Element {
  const a = useTeam(v.side[0].tid);
  const b = useTeam(v.side[1].tid);
  const sa = useSlab(a);
  const sb = useSlab(b);
  const play = v.phase === 'play';
  if (!a || !b) return <Loading />;
  const half = (i: 0 | 1, x: typeof a, s: React.CSSProperties): JSX.Element => (
    <div style={s} className={cx('flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5', i && 'flex-row-reverse')}>
      <TeamBadge t={x} size={36} className="on-slab" />
      <div className={cx('min-w-0 leading-none', i && 'text-right')}><span className="flex items-center gap-1 font-head text-[1.1rem] font-extrabold">{x.abbr}{v.poss === i && play && <span role="img" aria-label={t('has the ball')} className="inline-block h-2 w-3 rounded-full bg-current" />}</span><span role="img" className={cx('mt-1 flex gap-[3px]', i && 'justify-end')} aria-label={t('{n} timeouts', { n: v.side[i].to })}>{[0, 1, 2].map((n) => <span key={n} className={cx('h-[4px] w-2.5 bg-current', n >= v.side[i].to && 'opacity-25')} />)}</span></div>
      <span data-testid={`score${i}`} className={cx('num font-head text-[clamp(1.8rem,10vw,2.700rem)] font-extrabold leading-none', i ? 'me-auto' : 'ms-auto')}>{v.side[i].score}</span>
    </div>
  );
  return (
    <header className="sticky top-0 z-20 bg-bg pt-safe" dir="ltr">
      <div className="flex items-stretch">{half(0, a, sa)}<div className="num grid w-[68px] shrink-0 place-content-center bg-panel text-center leading-tight"><b className="font-head text-[1.1rem]">{v.phase === 'over' ? t('Final') : v.phase === 'half' ? t('Half') : qtr(v)}</b>{v.phase !== 'over' && v.phase !== 'half' && <span className="font-head text-[1.25rem] font-bold">{clockStr(v.clock)}</span>}</div>{half(1, b, sb)}</div>
      <Field ball={v.ball} dist={v.dist} down={v.down} poss={v.poss} start={v.drive.start} away={a} home={b} play={play} />
      <p className="num flex min-h-[32px] items-center justify-between bg-panel px-3 text-sm"><b className={cx('font-head text-[1.1rem]', v.down === 4 && play && 'text-warn')}>{play ? t('{d} & {y} at {p}', { d: ord(v.down), y: v.ball + v.dist >= 100 ? t('goal') : v.dist, p: v.yl }) : v.phase === 'pat' ? t('Extra point try') : v.phase === 'kick' ? t('Kick-off') : ''}</b><span className="text-dim">{play && t('{n} plays, {y} yards', { n: v.drive.plays, y: Math.round(v.drive.yards) })}</span></p>
    </header>
  );
}
function Commentary({ v }: { v: LV }): JSX.Element {
  const good = v.last.gain > 0 === (v.poss === v.me);
  return (
    <div aria-live="polite" className="flex min-h-[72px] flex-col justify-center py-2.5">
      {v.last.flag && <p className="flex items-center gap-1.5 text-sm font-semibold text-warn"><Flag size={14} aria-hidden />{v.last.flag}</p>}
      <p key={v.n} className={cx('font-head text-[1.26rem] font-bold leading-[1.15]', v.last.gain >= 15 && (good ? 'text-good' : 'text-bad'))}>{v.last.text || t('Ready for the snap.')}</p>
      {v.last.ctx && <p className="mt-0.5 text-sm text-dim">{v.last.ctx}</p>}
    </div>
  );
}
function WinBar({ v }: { v: LV }): JSX.Element {
  const pts = v.wps.length > 1 ? v.wps.map((y, i) => `${(i / (v.wps.length - 1)) * 100},${30 - y * 30}`).join(' ') : '';
  return (
    <div className="mb-3 flex items-center gap-3 rounded-md bg-panel px-3 py-1.5 text-sm">
      <span className="flex items-center"><b data-testid="wp" className="num font-head text-[1.3rem]">{pct(v.wp)}</b><span className="ms-1.5 text-dim">{t('to win')}</span><Help k="wp" className="-my-2" /></span>
      <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-8 min-w-0 flex-1" aria-hidden><line x1="0" x2="100" y1="15" y2="15" stroke="rgb(var(--line))" vectorEffect="non-scaling-stroke" /><polyline points={pts} fill="none" stroke="rgb(var(--accent))" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>
    </div>
  );
}
function Offense({ v, off }: { v: LV; off: (o: OffCall) => void }): JSX.Element {
  const [form, setForm] = useState<Formation | 'auto'>('auto');
  const best: Record<PlayType, Formation> = { inside: 'under', outside: 'shotgun', qbrun: 'shotgun', screen: 'shotgun', quick: 'shotgun', short: 'shotgun', deep: 'shotgun', pa: 'under', trick: 'shotgun' };
  const call = (type: PlayType): void => off({ type, form: form === 'auto' ? best[type] : form, hurry: v.hurry });
  const lead = v.q === 4 && v.margin > 0;
  const a = v.advice;
  return (
    <>
      {v.need === 'fourth' && (
        <Card title={t('Fourth down')} help="advisor">
          {a && <p className="mb-2 text-sm"><b>{t('Advisor: {x}.', { x: a.text })}</b>{' '}<span className="num text-dim">{[t('go {p} to win, {c} to convert', { p: pct(a.go), c: pct(a.conv) }), a.fg !== null && t('kick {p}, {c} to make it', { p: pct(a.fg), c: pct(a.fgP) }), a.punt !== null && t('punt {p}', { p: pct(a.punt) })].filter(Boolean).join('; ')}</span></p>}
          <div className="grid grid-cols-2 gap-2">
            {v.fgDist <= 70 && <Button kind={a?.best === 'fg' ? 'main' : 'soft'} onClick={() => off({ type: 'fg', form: 'shotgun' })}>{t('{n}-yard field goal', { n: v.fgDist })}</Button>}
            <Button kind={a?.best === 'punt' ? 'main' : 'soft'} onClick={() => off({ type: 'punt', form: 'shotgun' })}>{t('Punt')}</Button>
            <Button small onClick={() => off({ type: v.fgDist <= 60 ? 'fakefg' : 'fakepunt', form: 'shotgun' })}>{t('Fake it')}</Button>
          </div>
          <p className="mt-2.5 text-sm text-dim">{t('Or go for it with a play below.')}</p>
        </Card>
      )}
      <div className="mb-2 flex items-center gap-1"><div className="min-w-0 flex-1"><Seg label={t('Formation')} v={form} on={setForm} opts={[{ v: 'auto', label: t('Auto') }, ...(Object.keys(FORM) as Formation[]).map((f) => ({ v: f, label: t(FORM[f]) }))]} /></div><Help k="odds" /></div>
      <div className="mb-2 grid grid-cols-3 gap-1.5">
        {v.cards.map((c) => (
          <button key={c.type} type="button" data-play={c.type} onClick={() => { tap(); call(c.type); }} className={cx('press relative flex min-h-[78px] flex-col justify-between rounded-md border-2 bg-panel p-2 text-start', v.pick === c.type ? 'border-accent' : 'border-transparent')}>
            <span><span className="block font-head text-[1.06rem] font-bold leading-none">{t(CARD[c.type][0])}</span><span className="mt-0.5 block text-[0.7rem] leading-tight text-dim">{t(CARD[c.type][1])}</span></span>
            <span className="num flex items-center gap-1.5 text-[0.8rem] font-bold"><span className="h-1.5 flex-1 overflow-hidden rounded-sm bg-raised"><span className={cx('block h-full', c.odds > 0.5 ? 'bg-good' : c.odds > 0.3 ? 'bg-warn' : 'bg-bad')} style={{ width: pct(c.odds) }} /></span>{pct(c.odds)}</span>
          </button>
        ))}
      </div>
      <div className="mb-3 flex gap-1.5">
        <Button small aria-pressed={v.hurry} kind={v.hurry ? 'main' : 'soft'} className="flex-1" onClick={() => void act('liveHurry', !v.hurry)}>{t('Hurry-up')}</Button>
        <Button small className="flex-1" onClick={() => off({ type: 'spike', form: 'shotgun' })}>{t('Spike')}</Button>
        <Button small className="flex-1" kind={lead ? 'line' : 'soft'} onClick={() => off({ type: 'kneel', form: 'under' })}>{t('Kneel')}</Button>
      </div>
    </>
  );
}
function Defense({ v, go: call, coord }: { v: LV; go: (d: DefCall) => void; coord: () => void }): JSX.Element {
  const sug: DefCall = v.defPick ?? { pkg: 'nickel', shell: 3, man: false, blitz: false, focus: 'normal' };
  const [d, setD] = useState<DefCall>(sug);
  useEffect(() => {
    if (v.defPick) setD(v.defPick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.n]);
  const up = (x: Partial<DefCall>): void => setD((o) => ({ ...o, ...x }));
  return (
    <div className="mb-2">
      <div className="mb-2 grid grid-cols-2 gap-2"><Button kind="main" data-testid="defend" onClick={() => call(d)}>{t('Snap the ball')}</Button><Button onClick={coord}>{t('Coordinator calls')}</Button></div>
      <div className="space-y-2 rounded-lg bg-panel p-2.5">
        <Seg label={t('Package')} v={d.pkg} on={(pkg) => up({ pkg })} opts={(Object.keys(PKG) as Pkg[]).map((k) => ({ v: k, label: t(PKG[k]) }))} />
        <Seg label={t('Coverage')} v={d.shell} on={(shell) => up({ shell: shell as DefCall['shell'] })} opts={[0, 1, 2, 3, 4].map((x) => ({ v: x, label: t('Cover {n}', { n: x }) }))} />
        <Seg label={t('Focus')} v={d.focus} on={(focus) => up({ focus })} opts={[{ v: 'run', label: t('Stop the run') }, { v: 'normal', label: t('Normal') }, { v: 'prevent', label: t('No big play') }]} />
        <div className="grid grid-cols-[2fr_3fr] gap-4 px-1"><Toggle label={t('Blitz')} on={d.blitz} set={(blitz) => up({ blitz })} /><Toggle label={t('Man cover')} on={d.man} set={(man) => up({ man })} /></div>
      </div>
    </div>
  );
}
const SPEECH = [['calm', 'Stay calm', 'Settles nerves, for a team that is rattled'], ['fire', 'Fire them up', 'Good when behind or flat'], ['challenge', 'Challenge them', 'Wakes up a cocky team, can backfire'], ['praise', 'Praise them', 'Feels good, risky with a big lead']] as const;
function HalfTime({ v, cont, plan }: { v: LV; cont: () => void; plan: () => void }): JSX.Element {
  const [res, setRes] = useState<{ text: string; good: boolean } | null>(null);
  return (
    <Card title={t('Half-time')}>
      {!v.spoke ? (
        <><p className="mb-3 text-sm text-dim">{t('The team looks {m}. What do you tell them?', { m: v.side[v.me].mood.toLowerCase() })}</p>
          <div className="space-y-2">{SPEECH.map(([k, l, s]) => <button key={k} type="button" data-speech={k} onClick={() => void act('liveSpeech', k).then((r) => r.ok && setRes(r.data))} className="press flex min-h-[52px] w-full flex-col justify-center rounded-md bg-raised px-3.5 text-start"><b className="text-[0.95rem]">{t(l)}</b><span className="text-[0.8rem] text-dim">{t(s)}</span></button>)}</div></>
      ) : <p className={cx('mb-1 font-medium', res && (res.good ? 'text-good' : 'text-bad'))}>{res?.text ?? t('You have spoken to the team.')}</p>}
      <div className="mt-3 grid grid-cols-2 gap-2"><Button icon={ClipboardList} onClick={plan}>{t('Adjust the plan')}</Button><Button kind="main" data-next onClick={cont}>{t('Second half')}</Button></div>
    </Card>
  );
}
function Mood({ v }: { v: LV }): JSX.Element {
  const a = useTeam(v.side[0].tid);
  const b = useTeam(v.side[1].tid);
  return (
    <Card title={t('On the sideline')} help="mood">
      <div className="space-y-2 text-sm">
        {([0, 1] as const).map((i) => <div key={i} className="grid grid-cols-[44px_1fr_auto] items-center gap-2"><b>{(i ? b : a)?.abbr}</b><Meter label={undefined} v={50 + v.side[i].mom / 2} tone="bg-fill" /><Pill tone={['cocky', 'panic', 'quit'].includes(v.side[i].mind) ? 'warn' : ['killer', 'fight'].includes(v.side[i].mind) ? 'good' : 'dim'}>{v.side[i].mood}</Pill></div>)}
        <div className="flex items-center gap-2"><Volume2 size={16} aria-hidden className="text-dim" /><div className="flex-1"><Meter label={t('Crowd noise, {n} in the stands', { n: int(v.att) })} v={v.crowd} tone="bg-accent2" help="crowd" /></div></div>
        <p className="flex items-center gap-2 text-dim"><Wind size={16} aria-hidden />{v.wx.cond === 'dome' ? t('Indoors') : t('{c}, {t}, wind {w} mph', { c: t(COND[v.wx.cond]), t: temp(v.wx.temp), w: Math.round(v.wx.wind) })}</p>
        {v.inj.length > 0 && <ul className="text-bad">{v.inj.map((x, i) => <li key={i}>{t('{n} ({t}): {i}', { n: x.name, t: (x.side ? b : a)?.abbr, i: x.t })}</li>)}</ul>}
      </div>
    </Card>
  );
}
function Subs({ v }: { v: LV }): JSX.Element {
  return (
    <>
      <h3 className="pb-1 text-lg">{t('Quarterback')}</h3>
      {v.qbs.map((q) => <div key={q.id} className="flex min-h-[52px] items-center gap-2 border-t border-line/60 text-sm"><span className="min-w-0 flex-1"><b className="block">{q.name}</b><span className="text-dim">{q.line || t('{n} overall', { n: q.ovr })}</span></span>{q.on ? <Pill tone="good">{t('Playing')}</Pill> : <Button small icon={RefreshCcw} onClick={() => void act('liveQb', q.id)}>{t('Put him in')}</Button>}</div>)}
      <h3 className="pb-1 pt-4 text-lg">{t('On the field')}</h3>
      {v.subs.map((p, i) => <div key={`${p.id}-${i}`} className="grid min-h-[52px] grid-cols-[34px_1fr_72px_auto] items-center gap-2 border-t border-line/60 text-sm"><b className="text-dim">{p.pos}</b><span className="min-w-0"><b className="block truncate">{p.name}</b><span className="block truncate text-[0.78rem] text-dim">{p.line}</span></span><Meter v={100 - p.fat} thin /><Button small icon={Pause} aria-label={t('Bench {n}', { n: p.name })} onClick={() => void act('liveSub', p.id, false)}>{t('Rest')}</Button></div>)}
      {v.benched.length > 0 && <h3 className="pb-1 pt-4 text-lg">{t('Resting')}</h3>}
      {v.benched.map((p) => <div key={p.id} className="flex min-h-[52px] items-center gap-2 border-t border-line/60 text-sm"><span className="flex-1"><b>{p.name}</b>{' '}<span className="text-dim">{p.pos}</span></span><Button small onClick={() => void act('liveSub', p.id, true)}>{t('Send him back')}</Button></div>)}
    </>
  );
}
function LiveStats({ v }: { v: LV }): JSX.Element {
  const a = useTeam(v.side[0].tid);
  const b = useTeam(v.side[1].tid);
  const x = v.side[0].box;
  const y = v.side[1].box;
  const l = (n: string, f: (b: typeof x) => string | number): JSX.Element => <div key={n} className="num grid grid-cols-[1fr_46%_1fr] border-t border-line/60 py-1.5 text-center text-sm"><b>{f(x)}</b><span className="text-dim">{n}</span><b>{f(y)}</b></div>;
  return (
    <>
      <div className="flex justify-between pb-2 font-head text-lg font-bold"><span>{a?.abbr}</span><span>{b?.abbr}</span></div>
      {l(t('Total yards'), (s) => s.py + s.ry)}{l(t('Passing'), (s) => `${s.pc}/${s.pa}, ${s.py}`)}{l(t('Rushing'), (s) => `${s.ra}, ${s.ry}`)}{l(t('First downs'), (s) => s.fd)}{l(t('Third downs'), (s) => `${s.td3[0]}/${s.td3[1]}`)}{l(t('Turnovers'), (s) => s.int + s.fl)}{l(t('Sacks taken'), (s) => s.sk)}{l(t('Penalties'), (s) => `${s.pen}, ${s.peny}`)}{l(t('Possession'), (s) => clockStr(s.top))}
      {([0, 1] as const).map((i) => <div key={i} className="pt-4"><h3 className="pb-1 text-lg">{(i ? b : a)?.name}</h3>{v.lines[i].map((p) => <p key={p.id} className="border-t border-line/60 py-2 text-sm"><b>{p.name}</b>{' '}<span className="text-dim">{p.pos}</span><span className="block">{p.line}</span></p>)}</div>)}
      {v.drives.length > 0 && <><h3 className="pb-1 pt-4 text-lg">{t('Recent drives')}</h3>{[...v.drives].reverse().map((d, i) => <KV key={i} k={t('{t}, {n} plays', { t: (d.side ? b : a)?.abbr, n: d.plays })} v={t(d.res)} />)}</>}
    </>
  );
}
const Over = ({ v, finish, busy }: { v: LV; finish: () => void; busy: boolean }): JSX.Element => (
  <Card><div className="py-4 text-center"><h2 className="text-[2.500rem] font-extrabold">{v.margin > 0 ? t('You win!') : v.margin < 0 ? t('You lose.') : t('It is a tie.')}</h2><p className="mb-4 text-dim">{v.margin > 0 ? t('The locker room is loud tonight.') : t('There will be questions tomorrow.')}</p><Button kind="main" data-next full busy={busy} onClick={finish}>{t('Game report')}</Button></div></Card>
);
