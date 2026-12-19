/** Office tab: staff, owner, business, coach, achievements, reviews. */
import { useState } from 'react';
import { ArrowLeftRight, Award, Briefcase, Building2, CircleCheck, CircleX, FileSignature, GraduationCap, Landmark, Lock, PiggyBank, Save, Settings as Cog, Share2, SlidersHorizontal, Trophy, UserPlus, UserRound, Users, Target } from 'lucide-react';
import { t } from '@/i18n/en';
import { confirm, useApp } from '@/store/app';
import { act, useView } from '@/store/use';
import { leave } from '@/store/careers';
import type { StaffRow } from '@/worker/views';
import type { StaffRole } from '@/worker/types';
import { go } from '../router';
import { OWNER_TYPE, int, money } from '../format';
import { Button, Card, Empty, KV, Loading, Meter, Note, Pill, Rating, Row, Sheet, Slider, StatLineBar, cx } from '../components/base';
import { TeamBadge, useTeam } from '../components/sport';
import { AdvanceBar } from '../components/advance';
import { Tiles } from './team';
import { CoachFace } from './start';
import { footer, shareCard } from '../share';

export function OfficeHub(): JSX.Element {
  const h = useApp((s) => s.head)!;
  return (
    <Tiles l={[
      { to: 'cap', icon: PiggyBank, label: t('Salary cap'), sub: t('{m} free', { m: money(h.space) }), tone: h.space < 0 ? 'bad' : undefined }, { to: 'contracts', icon: FileSignature, label: t('Contracts') },
      { to: 'free-agents', icon: UserPlus, label: t('Free agents') }, { to: 'trades', icon: ArrowLeftRight, label: t('Trades'), sub: h.trades ? (h.offers ? t('{n} offers', { n: h.offers }) : t('Open')) : t('Closed'), tone: h.offers ? 'warn' : undefined },
      { to: 'draft', icon: GraduationCap, label: t('Draft and scouting') }, { to: 'staff', icon: Users, label: t('Staff') },
      { to: 'owner', icon: Landmark, label: t('Owner and goals') }, { to: 'business', icon: Building2, label: t('Business') },
      { to: 'coach', icon: UserRound, label: t('Coach profile'), sub: h.coach }, { to: 'achievements', icon: Award, label: t('Achievements') },
      { to: 'delegation', icon: SlidersHorizontal, label: t('Delegation'), sub: t('Who does what') }, { to: 'season-review', icon: Trophy, label: t('Season review') },
      { to: 'saves', icon: Save, label: t('Saves') }, { to: 'settings', icon: Cog, label: t('Settings') },
    ]} />
  );
}
const SKILL: [keyof StaffRow, string][] = [['dev', 'Development'], ['call', 'Play calling'], ['sch', 'Scheme'], ['mot', 'Motivation'], ['evl', 'Evaluation'], ['med', 'Medical']];
const KEY: Partial<Record<StaffRole, (keyof StaffRow)[]>> = { OC: ['call', 'sch', 'dev'], DC: ['call', 'sch', 'dev'], ST: ['call', 'dev'], QB: ['dev', 'sch'], OL: ['dev', 'sch'], DL: ['dev', 'sch'], DB: ['dev', 'sch'], SC: ['dev', 'mot'], HS: ['evl'], MD: ['med'] };
export function StaffScreen(): JSX.Element {
  const v = useView('staff');
  const [role, setRole] = useState<StaffRole | null>(null);
  if (!v) return <Loading />;
  const pool = v.pool.filter((s) => s.role === role);
  const line = (s: StaffRow): string => [...(KEY[s.role] ?? ['dev']).map((k) => `${t(SKILL.find((x) => x[0] === k)![1])} ${s[k]}`), s.off && t('{s} offense', { s: s.off }), s.def && t('{s} defense', { s: s.def })].filter(Boolean).join(', ');
  const fire = async (s: StaffRow): Promise<void> => {
    if (await confirm({ title: t('Let {n} go?', { n: s.name }), text: v.season ? t('Half of his salary is due. A change during the season unsettles the team.') : t('Half of his salary is due.'), yes: t('Let him go'), danger: true })) await act('fire', s.id);
  };
  return (
    <>
      <Card><Meter label={t('Staff payroll, {a} of {b}', { a: money(v.pay), b: money(v.budget) })} v={v.pay} max={v.budget} text="" tone="bg-fill" /><p className="mt-2 text-sm text-dim">{t('You play a {o} offense and a {d} defense. A new coordinator can bring a new scheme.', { o: v.off, d: v.def })}</p></Card>
      <Card flush>
        {v.jobs.map((j) => (
          <div key={j.role} className="border-t border-line/60 px-3.5 py-2.5 first:border-0"><p className="text-[0.8rem] text-dim">{j.name}</p>
            {j.s ? <div className="flex items-center gap-2.5"><Rating v={j.s.score} /><div className="min-w-0 flex-1 leading-tight"><b className="block">{j.s.name}</b><span className="text-[0.8rem] text-dim">{line(j.s)}</span><span className="num block text-[0.78rem] text-faint">{t('{m} a year, age {a}', { m: money(j.s.sal), a: j.s.age })}</span></div><Button small kind="line" onClick={() => void fire(j.s!)}>{t('Let go')}</Button></div>
              : <Button full small kind="main" className="mt-1" icon={Briefcase} onClick={() => setRole(j.role)}>{t('Hire')}</Button>}
          </div>
        ))}
      </Card>
      <Sheet open={!!role} onClose={() => setRole(null)} title={v.jobs.find((j) => j.role === role)?.name ?? ''} tall>
        <p className="num mb-2 text-sm text-dim">{t('{m} left in the budget.', { m: money(v.budget - v.pay) })}</p>
        {pool.length ? pool.map((s) => <div key={s.id} className="flex items-center gap-2.5 border-t border-line/60 py-2.5"><Rating v={s.score} /><div className="min-w-0 flex-1 leading-tight"><b className="block">{s.name}</b><span className="text-[0.8rem] text-dim">{line(s)}</span><span className="num block text-[0.78rem] text-faint">{t('{m} a year, age {a}', { m: money(s.sal), a: s.age })}</span></div><Button small kind="main" disabled={s.sal > v.budget - v.pay} onClick={() => void act('hire', s.id).then((r) => { if (r.ok) { setRole(null); useApp.getState().toast(t('{n} joins your staff', { n: s.name }), 'ok'); } })}>{t('Hire')}</Button></div>) : <Empty icon={Briefcase} title={t('Nobody is available')} text={t('New candidates appear every spring.')} />}
      </Sheet>
    </>
  );
}
export function OwnerScreen(): JSX.Element {
  const v = useView('owner');
  if (!v) return <Loading />;
  return (
    <>
      <Card title={v.name}><p className="mb-3 text-sm text-dim">{v.desc}</p><Meter label={t('Job security')} v={v.trust} help="trust" />{v.trust < 30 && <p className="mt-2 text-sm text-bad">{t('Your seat is hot. Win soon or reach his goals.')}</p>}{v.ult && <p className="mt-2 text-sm text-bad">{t('You accepted his ultimatum: playoffs or out.')}</p>}</Card>
      <Card title={t('Goals this season')} help="goals" flush>{v.goals.length ? v.goals.map((g) => <Row key={g.text}><span className="flex items-center gap-2.5 text-[0.95rem]">{g.met ? <CircleCheck size={19} className="shrink-0 text-good" aria-label={t('On track')} /> : <Target size={19} className="shrink-0 text-dim" aria-label={t('Open')} />}{g.text}</span></Row>) : <p className="px-3.5 pb-3.5 text-sm text-dim">{t('He sets new goals before the season.')}</p>}</Card>
      <Card title={t('Resources')}><KV k={t('Wins he expects')} v={v.exp} /><KV k={t('Cash')} v={money(v.cash)} /><KV k={t('Staff budget')} v={money(v.staffBudget)} /></Card>
    </>
  );
}
export function Business(): JSX.Element {
  const v = useView('business');
  if (!v) return <Loading />;
  const rows = Object.entries(v.f as unknown as Record<string, number>).filter(([, n]) => typeof n === 'number');
  const N: Record<string, string> = { tickets: 'Tickets', merch: 'Merchandise', tv: 'Television', playoffs: 'Playoffs', players: 'Players', staff: 'Staff', other: 'Operations', profit: 'Balance' };
  return (
    <>
      <Card title={t('Ticket price')} help="ticket">
        <Slider label={t('Average ticket')} v={v.ticket} min={Math.round(v.fair * 0.5)} max={Math.round(v.fair * 1.8)} show={(x) => `$${x}`} on={(x) => void act('ticket', x)} />
        <p className="text-sm text-dim">{v.ticket > v.fair * 1.12 ? t('Above the fair price of ${n}: some seats stay empty and it gets quieter.', { n: v.fair }) : v.ticket < v.fair * 0.88 ? t('Below the fair price of ${n}: full stands, less money.', { n: v.fair }) : t('Right around the fair price of ${n}.', { n: v.fair })}</p>
        {v.att > 0 && <KV k={t('Average attendance')} v={t('{a} of {b}', { a: int(v.att), b: int(v.cap) })} />}<Meter label={t('Fan hype')} v={v.hype} help="hype" /><div className="h-2" /><Meter label={t('Fan loyalty')} v={v.loyalty} />
      </Card>
      <Card title={t('Facilities')} help="facilities">
        {v.build && <Note>{t('{n} is being built and opens in {y}.', { n: v.build.name, y: v.build.done })}</Note>}
        {v.fac.map((f) => <div key={f.key} className="flex items-center gap-3 border-t border-line/60 py-2.5 first:border-0"><div className="min-w-0 flex-1"><b className="text-[0.95rem]">{f.name}</b><span className="block text-sm text-dim">{f.desc}</span><StatLineBar n={f.lvl} max={5} /></div><Button small disabled={!!v.build || f.lvl >= 5 || f.cost > v.cash} onClick={() => void confirm({ title: t('Build: {n}', { n: f.name }), text: t('Costs {m} and is ready next season.', { m: money(f.cost) }), yes: t('Build') }).then((y) => { if (y) void act('build', f.key); })}>{f.lvl >= 5 ? t('Top level') : money(f.cost)}</Button></div>)}
        <KV k={t('Cash')} v={money(v.cash)} />
      </Card>
      <Card title={t('This year\'s money')}>{rows.map(([k, n]) => <KV key={k} k={t(N[k] ?? k)} v={money(n)} tone={n < 0 ? 'bad' : undefined} />)}</Card>
    </>
  );
}
export function CoachScreen(): JSX.Element {
  const v = useView('coach');
  const h = useApp((s) => s.head)!;
  if (!v) return <Loading />;
  const c = v.c;
  return (
    <>
      <Card><div className="flex items-center gap-3.5"><CoachFace i={c.avatar} size={72} /><div><h2 className="text-[1.600rem] font-extrabold leading-none">{c.name}</h2><p className="num mt-1 text-sm text-dim">{t('Age {a}, {w}-{l}{t}', { a: c.age, w: c.rec.w, l: c.rec.l, t: c.rec.t ? `-${c.rec.t}` : '' })}</p></div></div>
        <div className="mt-3"><Meter label={t('Reputation')} v={c.rep} /><KV k={t('Playoff record')} v={`${c.rec.pw}-${c.rec.pl}`} /><KV k={t('Titles')} v={c.titles} /><KV k={t('Coach of the Year')} v={c.coy} /><KV k={t('Legacy score')} v={Math.round(c.legacy)} help="legacy" /></div></Card>
      <Card title={t('Perks, skill points: {n}', { n: c.sp })} help="perks">{v.perks.map((p) => <div key={p.key} className="flex items-center gap-3 border-t border-line/60 py-2.5 first:border-0"><div className="min-w-0 flex-1"><b className="text-[0.95rem]">{p.name}</b><span className="block text-sm text-dim">{p.desc}</span><StatLineBar n={p.lvl} max={p.max} /></div><Button small kind={c.sp >= p.cost && p.lvl < p.max ? 'main' : 'soft'} disabled={p.lvl >= p.max || c.sp < p.cost} onClick={() => void act('perk', p.key)}>{p.lvl >= p.max ? t('Complete') : p.cost === 1 ? t('1 point') : t('{n} points', { n: p.cost })}</Button></div>)}</Card>
      {v.jobs.length > 0 && <Jobs jobs={v.jobs} />}
      <Card title={t('Seasons')} flush>{c.hist.length ? c.hist.map((x) => <Row key={`${x.y}${x.tid}`} right={<span className="text-sm text-dim">{t(x.po || 'No playoffs')}</span>}><span className="flex items-center gap-2.5 text-sm"><b className="num">{x.y}</b><TeamBadge t={h.teams[x.tid]} size={24} /><span className="num">{`${x.w}-${x.l}${x.t ? `-${x.t}` : ''}`}</span></span></Row>) : <p className="px-3.5 pb-3.5 text-sm text-dim">{t('Your first season is under way.')}</p>}</Card>
      {c.picks.length > 0 && <Card title={t('Your draft picks')} flush>{c.picks.slice(-12).reverse().map((p) => <Row key={p.pid} to={`player/${p.pid}`}><span className="num text-sm"><b>{p.name}</b>{' '}<span className="text-dim">{t('{y}, round {r}, pick {n}', { y: p.y, r: p.r, n: p.n })}</span></span></Row>)}</Card>}
      {v.best.length > 0 && <Card title={t('Notable trades')} flush>{v.best.map((x, i) => <Row key={i}><span className="text-sm">{`${x.y}: ${x.t}`}</span></Row>)}</Card>}
      <Card title={t('Timeline')}>{c.timeline.length ? c.timeline.map((x, i) => <KV key={i} k={x.y} v={x.t} />) : <p className="text-sm text-dim">{t('Big moments of your career are collected here.')}</p>}</Card>
      <Button full kind="danger" onClick={() => void confirm({ title: t('Retire from coaching?'), text: t('Your career ends here and you see the summary. You can still take it back there.'), yes: t('Retire'), danger: true }).then((y) => { if (y) void act('retire').then(() => go('career-end')); })}>{t('Retire')}</Button>
    </>
  );
}
function Jobs({ jobs }: { jobs: { tid: number; note: string; ovr: number; space: number; owner: string }[] }): JSX.Element {
  const h = useApp((s) => s.head)!;
  return <Card title={t('Teams that want you')}>{jobs.map((j) => { const x = h.teams[j.tid]; return <div key={j.tid} className="border-t border-line/60 py-3 first:border-0 first:pt-0"><div className="flex items-center gap-3"><TeamBadge t={x} size={46} /><div className="min-w-0 flex-1"><b className="block">{`${x.city} ${x.name}`}</b><span className="text-sm text-dim">{j.note}</span></div><Rating v={j.ovr} /></div><p className="num my-2 text-sm text-dim">{t('Cap space {m}, owner: {o}', { m: money(j.space), o: t(OWNER_TYPE[j.owner]).toLowerCase() })}</p><Button full kind="main" onClick={() => void confirm({ title: t('Join the {n}?', { n: x.name }), text: t('You leave your current team for good.'), yes: t('Take the job') }).then((y) => { if (y) void act('job', j.tid).then((r) => { if (r.ok) go('', true); }); })}>{t('Take the job')}</Button></div>; })}</Card>;
}
export function Achievements(): JSX.Element {
  const v = useView('achievements');
  if (!v) return <Loading />;
  const n = v.filter((a) => a.y).length;
  const T = ['', t('Bronze'), t('Silver'), t('Gold')];
  return <><Card><Meter label={t('{a} of {b} unlocked', { a: n, b: v.length })} v={n} max={v.length} text="" tone="bg-fill" /></Card><Card flush>{[...v].sort((a, b) => Number(!!b.y) - Number(!!a.y)).map((a) => <Row key={a.id} right={<Pill tone={a.y ? 'good' : 'dim'}>{a.y ?? T[a.tier]}</Pill>}><span className="flex items-center gap-3">{a.y ? <Trophy size={21} aria-hidden className="shrink-0 text-accent2" /> : <Lock size={19} aria-hidden className="shrink-0 text-faint" />}<span><b className={cx('block text-[0.95rem] leading-tight', !a.y && 'text-dim')}>{a.name}</b><span className="text-sm text-dim">{a.desc}</span></span></span></Row>)}</Card></>;
}
export function Review(): JSX.Element {
  const v = useView('review');
  const h = useApp((s) => s.head)!;
  const me = useTeam(v?.h?.tid ?? h.user);
  if (!v) return <Loading />;
  if (!v.h || !me) return <Card><Empty icon={Trophy} title={t('No season finished yet')} text={t('After the Super Bowl you get the full review here.')} /></Card>;
  const x = v.h;
  const rec = `${x.w}-${x.l}${x.t ? `-${x.t}` : ''}`;
  return (
    <>
      {h.phase === 'END' && <AdvanceBar />}
      <section className="mb-3 overflow-hidden rounded-lg" style={{ background: me.c1 }}><div className="flex items-center gap-4 p-4 text-white"><TeamBadge t={me} size={76} className="on-slab" /><div><p className="font-head text-[1.2rem] font-bold">{t('{y} season', { y: x.y })}</p><p className="num font-head text-[3rem] font-extrabold leading-none">{rec}</p><p className="font-semibold">{t(x.po || 'Missed the playoffs')}</p></div></div></section>
      <Button full icon={Share2} className="mb-3" onClick={() => void shareCard({ title: `${me.city} ${me.name} ${x.y}`, big: rec, sub: t(x.po || 'Missed the playoffs'), lines: v.top.slice(0, 3).map((p) => `${p.name}: ${p.line}`), team: me, foot: footer(h.coach) })}>{t('Share the season')}</Button>
      {v.r && v.r.y === x.y && <Card title={t('The owner\'s verdict')}><p className="mb-2 font-medium">{v.r.verdict}</p><ul className="list-disc space-y-1.5 ps-5 text-sm">{v.r.lines.map((l) => <li key={l}>{l}</li>)}</ul><div className="mt-3">{v.r.goals.map((g) => <p key={g.text} className="flex items-center gap-2 py-1 text-sm">{g.done ? <CircleCheck size={17} className="text-good" aria-label={t('Reached')} /> : <CircleX size={17} className="text-bad" aria-label={t('Missed')} />}{g.text}</p>)}</div><p className="mt-2 text-sm text-dim">{t('Effect of this season on his trust: {n}.', { n: v.r.points > 0 ? `+${v.r.points}` : v.r.points })}</p></Card>}
      {v.awards.length > 0 && <Card title={t('Awards for your team')} flush>{v.awards.map((a, i) => <Row key={i} to={a.pid ? `player/${a.pid}` : undefined}><b className="text-sm">{a.name}</b><span className="block text-sm text-dim">{t(a.a)}</span></Row>)}</Card>}
      {v.top.length > 0 && <Card title={t('Best seasons')} flush>{v.top.map((p) => <Row key={p.id} to={`player/${p.id}`}><b className="text-sm">{`${p.name}, ${p.pos}`}</b><span className="block text-sm text-dim">{p.line}</span></Row>)}</Card>}
      {v.champ && <Card title={t('Champions')}><p className="text-sm">{t('{w} beat {l}, {s}.', { w: v.champ.w, l: v.champ.l, s: v.champ.score })}</p></Card>}
      <Button full onClick={() => go('trends')}>{t('Season trends')}</Button>
    </>
  );
}
export function CareerEnd(): JSX.Element {
  const v = useView('coach');
  if (!v) return <Loading />;
  const c = v.c;
  if (!v.fired && !v.retired) return <Card><Empty icon={Briefcase} title={t('You have a job')} text={t('Offers from other teams appear here if you lose it.')} action={<Button onClick={() => go('')}>{t('Back to Home')}</Button>} /></Card>;
  return (
    <>
      <Card title={v.retired ? t('A career to look back on') : t('You have been fired')}><p className="mb-3 text-[0.95rem] text-dim">{v.retired ? (c.hist.length > 1 ? t('{n} leaves the sideline after {y} seasons.', { n: c.name, y: c.hist.length }) : t('{n} leaves the sideline after one season.', { n: c.name })) : t('It happens to the best. These teams are ready to give you another chance.')}</p><KV k={t('Record')} v={`${c.rec.w}-${c.rec.l}${c.rec.t ? `-${c.rec.t}` : ''}`} /><KV k={t('Playoff record')} v={`${c.rec.pw}-${c.rec.pl}`} /><KV k={t('Titles')} v={c.titles} /><KV k={t('Legacy score')} v={Math.round(c.legacy)} /></Card>
      {v.fired && !v.retired && <Jobs jobs={v.jobs} />}
      {v.retired ? <div className="space-y-2"><Button full kind="main" onClick={() => void leave()}>{t('Start screen')}</Button><Button full onClick={() => void act('unretire').then(() => go('', true))}>{t('I changed my mind')}</Button></div> : <Button full kind="line" onClick={() => void act('retire')}>{t('Retire instead')}</Button>}
    </>
  );
}
