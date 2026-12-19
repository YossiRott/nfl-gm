/** Game report: score, why it happened, player of the game, box score, plays. */
import { useState } from 'react';
import { Mic, Share2, Star } from 'lucide-react';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import { useView } from '@/store/use';
import type { ViewData } from '@/store/client';
import type { PlayLog, TeamBox } from '@/worker/types';
import { go } from '../router';
import { COND, clockStr, int, temp } from '../format';
import { Button, Card, Empty, Loading, Rating, Row, Tabs, cx } from '../components/base';
import { StatTable, TeamBadge, useSlab, useTeam } from '../components/sport';
import { AdvanceBar } from '../components/advance';
import { BOX, fmt } from '../stats';
import { footer, shareCard } from '../share';

type RV = NonNullable<ViewData<'result'>>;
const Q = [t('1st'), t('2nd'), t('3rd'), t('4th')];
export function Result({ a, b }: { a: string; b: string }): JSX.Element {
  const v = useView('result', Number(b), Number(a));
  const [tab, setTab] = useState('sum');
  const h = useApp((s) => s.head)!;
  if (v === undefined) return <Loading />;
  if (!v) return <Card><Empty title={t('This report was not kept')} text={t('Only the scores of older games between other teams are stored.')} action={<Button onClick={() => go('schedule')}>{t('Schedule')}</Button>} /></Card>;
  const my = v.mine ? (v.h === h.user ? 1 : 0) : -1;
  const card = (): void => {
    if (my < 0) return;
    const us = my as 0 | 1;
    const me = h.teams[h.user];
    const opp = h.teams[my ? v.a : v.h];
    const s = v.res.s;
    void shareCard({ title: `${v.week}, ${v.y}`, big: `${s[us]} - ${s[1 - us]}`, sub: s[us] > s[1 - us] ? t('{a} beat the {b}', { a: `${me.city} ${me.name}`, b: opp.name }) : t('{a} fall to the {b}', { a: `${me.city} ${me.name}`, b: opp.name }), lines: [v.potg ? `${v.potg.name}: ${v.potg.line}` : '', t('{n} fans at {s}', { n: int(v.res.att), s: v.stadium })].filter(Boolean), team: me, opp, foot: footer(h.coach) });
  };
  return (
    <>
      <Final v={v} />
      {my >= 0 && (
        <div className="mb-3 flex gap-2">{v.canPress && <Button full icon={Mic} onClick={() => go('press')}>{t('Talk to the press')}</Button>}<Button full icon={Share2} onClick={card}>{t('Share')}</Button></div>
      )}
      {v.thisWeek && !h.gameDue && <AdvanceBar />}
      <Tabs v={tab} on={setTab} opts={[{ v: 'sum', label: t('Summary') }, { v: 'team', label: t('Team stats') }, { v: 'pl', label: t('Players') }, ...(v.res.log.length ? [{ v: 'log', label: t('All plays') }] : [])]} />
      {tab === 'sum' && <Summary v={v} />}
      {tab === 'team' && <Card><Compare v={v} /></Card>}
      {tab === 'pl' && <Players v={v} />}
      {tab === 'log' && <Plays l={v.res.log} />}
    </>
  );
}
function Final({ v }: { v: RV }): JSX.Element {
  const a = useTeam(v.a);
  const b = useTeam(v.h);
  const sa = useSlab(a);
  const sb = useSlab(b);
  const s = v.res.s;
  const ot = v.res.box[0].q.length > 4 || v.ot;
  return (
    <section className="mb-3 overflow-hidden rounded-lg bg-panel" dir="ltr">
      {[{ x: a, st: sa, i: 0 as const }, { x: b, st: sb, i: 1 as const }].map(({ x, st, i }) => (
        <button key={i} type="button" onClick={() => x && go(`club/${x.tid}`)} style={st} className={cx('press flex w-full items-center gap-3 px-3 py-2 text-left', s[i] < s[1 - i] && 'opacity-75')}>
          <TeamBadge t={x} size={42} className="on-slab" /><span className="min-w-0 flex-1 truncate font-head text-[1.5rem] font-extrabold">{x?.name}</span>
          <span className="num hidden gap-3 text-sm opacity-90 min-[360px]:flex">{v.res.box[i].q.map((n, k) => <span key={k} className="w-4 text-center">{n}</span>)}</span>
          <span className="num w-12 text-right font-head text-[2.200rem] font-extrabold leading-none">{s[i]}</span>
        </button>
      ))}
      <p className="px-3 py-2 text-sm text-dim">{[ot ? t('Final after overtime') : t('Final'), v.week, `${v.stadium}`, t('{n} of {c} seats filled ({p}%)', { n: int(v.res.att), c: int(v.cap), p: Math.round((v.res.att / v.cap) * 100) }), v.res.wx.cond === 'dome' ? t('indoors') : `${t(COND[v.res.wx.cond]).toLowerCase()}, ${temp(v.res.wx.temp)}`].join(', ')}</p>
    </section>
  );
}
function Summary({ v }: { v: RV }): JSX.Element {
  return (
    <>
      {v.potg && <Card title={t('Player of the game')} flush><Row to={`player/${v.potg.id}`} right={<Rating v={v.potg.ovr} />}><span className="flex items-center gap-2.5"><Star size={20} aria-hidden className="text-accent2" /><span><b className="block">{`${v.potg.name}, ${v.potg.pos}`}</b><span className="text-sm text-dim">{v.potg.line}</span></span></span></Row></Card>}
      {v.res.notes.length > 0 && <Card title={t('Why it went this way')}><ul className="list-disc space-y-1.5 ps-5 text-[0.95rem] leading-snug">{v.res.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></Card>}
      {v.res.scoring.length > 0 && <Card title={t('Scoring')} flush><Plays l={v.res.scoring} bare /></Card>}
      {v.res.inj.length > 0 && <Card title={t('Injuries')} flush>{v.res.inj.map((i) => <Row key={i.pid} to={`player/${i.pid}`}><span className="text-sm"><b>{i.name}</b>{': '}{t(i.t)}{i.w > 0 && t(', {n} weeks', { n: i.w })}</span></Row>)}</Card>}
    </>
  );
}
function Compare({ v }: { v: RV }): JSX.Element {
  const [x, y] = v.res.box;
  const a = useTeam(v.a);
  const b = useTeam(v.h);
  const l = (n: string, f: (s: TeamBox) => number, show?: (s: TeamBox) => string): JSX.Element => {
    const p = f(x);
    const q = f(y);
    const w = p + q ? (p / (p + q)) * 100 : 50;
    return <div key={n} className="py-1.5" dir="ltr"><div className="num flex justify-between text-sm"><b>{show ? show(x) : p}</b><span className="text-dim">{n}</span><b>{show ? show(y) : q}</b></div><div className="mt-1 flex h-1.5 gap-0.5"><span className="bg-fill" style={{ width: `${w}%` }} /><span className="flex-1 bg-faint/50" /></div></div>;
  };
  return (
    <>
      <div className="flex justify-between font-head text-lg font-bold"><span>{a?.abbr}</span><span>{b?.abbr}</span></div>
      {l(t('Total yards'), (s) => s.py + s.ry)}{l(t('Passing yards'), (s) => s.py)}{l(t('Rushing yards'), (s) => s.ry)}{l(t('First downs'), (s) => s.fd)}{l(t('Plays'), (s) => s.plays)}
      {l(t('Third downs'), (s) => s.td3[0], (s) => `${s.td3[0]}/${s.td3[1]}`)}{l(t('Fourth downs'), (s) => s.td4[0], (s) => `${s.td4[0]}/${s.td4[1]}`)}{l(t('Red zone touchdowns'), (s) => s.rz[0], (s) => `${s.rz[0]}/${s.rz[1]}`)}
      {l(t('Turnovers'), (s) => s.int + s.fl)}{l(t('Sacks taken'), (s) => s.sk)}{l(t('Penalty yards'), (s) => s.peny, (s) => `${s.pen}, ${s.peny}`)}{l(t('Field goals'), (s) => s.fgm, (s) => `${s.fgm}/${s.fga}`)}{l(t('Possession'), (s) => s.top, (s) => clockStr(s.top))}
    </>
  );
}
function Players({ v }: { v: RV }): JSX.Element {
  const a = useTeam(v.a);
  const b = useTeam(v.h);
  const [i, setI] = useState<0 | 1>(0);
  if (!v.pl[0].length) return <Card><Empty title={t('Player stats were not kept')} /></Card>;
  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-2">{([0, 1] as const).map((k) => <Button key={k} small kind={i === k ? 'main' : 'soft'} aria-pressed={i === k} onClick={() => setI(k)}>{(k ? b : a)?.name}</Button>)}</div>
      {BOX.map((g) => {
        const rows = v.pl[i].filter((p) => g.on(p.l)).sort((m, n) => (n.l[g.by] ?? 0) - (m.l[g.by] ?? 0)).slice(0, 14);
        return rows.length ? <Card key={g.name} title={t(g.name)} flush><StatTable rows={rows} keyOf={(p) => p.id} onRow={(p) => go(`player/${p.id}`)} cols={[{ k: 'n', label: t('Player'), v: (p) => <span><b>{p.name}</b>{' '}<span className="text-[0.75rem] text-dim">{p.pos}</span></span> }, ...g.cols.map((c) => ({ k: c.k, label: c.label, title: c.title, v: (p: (typeof rows)[number]) => fmt(c, p.l), s: (p: (typeof rows)[number]) => c.f(p.l) }))]} /></Card> : null;
      })}
    </>
  );
}
function Plays({ l, bare }: { l: PlayLog[]; bare?: boolean }): JSX.Element {
  const list = <ol>{l.map((x, i) => <li key={i} className="flex gap-3 border-t border-line/60 px-3.5 py-2 text-sm first:border-0"><span className="num w-12 shrink-0 text-[0.78rem] text-faint">{Q[x.q - 1] ?? t('OT')}<br />{clockStr(x.c)}</span><span className="min-w-0 flex-1">{x.t}</span><span className="num shrink-0 font-semibold text-dim">{`${x.s[0]}-${x.s[1]}`}</span></li>)}</ol>;
  return bare ? list : <Card flush>{list}</Card>;
}
