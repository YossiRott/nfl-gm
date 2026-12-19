/** Start screen and new career wizard. */
import { useEffect, useState } from 'react';
import { ArrowLeft, FolderOpen, Play, Plus, Settings as Cog } from 'lucide-react';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import { create, listSaves, open, preview } from '@/store/careers';
import type { SaveMeta } from '@/db/saves';
import type { Settings } from '@/worker/types';
import type { teamsPreview, TLite } from '@/worker/views';
import raw from '@/data/teams.json';
import { go } from '../router';
import { OWNER_TYPE, MARKET, CONF, DIV, ago, money } from '../format';
import { Button, Card, Chips, IconBtn, KV, Loading, Meter, Rating, Seg, Sheet, cx } from '../components/base';
import { TeamBadge } from '../components/sport';
import { OfflineBadge } from '../components/offline';
import { GameSettings } from '../components/settings';
import { onColor, slabColor } from '../theme';
import { isInstalled } from '../pwa';

type Prev = ReturnType<typeof teamsPreview>;
const TEAMS: TLite[] = raw.teams.map((x, i) => ({ tid: i, abbr: x.abbr, city: x.city, name: x.name, conf: x.conf as 0 | 1, div: x.div, c1: x.c1, c2: x.c2, w: 0, l: 0, t: 0 }));
const COACHES = ['#b4824f', '#8a5a34', '#e0b48c', '#5c3b24', '#c99a6c', '#f0cfae'];
export function CoachFace({ i, size = 56 }: { i: number; size?: number }): JSX.Element {
  const skin = COACHES[i % 6];
  const cap = ['#1f6feb', '#c0392b', '#1e8449', '#6c3483', '#b9770e', '#34495e'][(i * 5) % 6];
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className="shrink-0 rounded-md bg-raised">
      <path d="M6 48c1-9 8-12 18-12s17 3 18 12z" fill="#2c3646" /><rect x="20" y="29" width="8" height="9" rx="3" fill={skin} /><circle cx="24" cy="22" r="10" fill={skin} />
      {i % 2 ? <path d="M13 19c0-8 5-11 11-11s11 3 11 11h5v2H13z" fill={cap} /> : <path d="M13 21c-1-9 4-13 11-13s12 4 11 13c-2-5-4-6-11-6s-9 1-11 6z" fill={i > 3 ? '#777' : '#2a1c12'} />}
      <path d="M13 22c0-9 22-9 22 0" stroke="#dfe7f1" strokeWidth="1.600" fill="none" /><rect x="11.500" y="20" width="4" height="7" rx="2" fill="#dfe7f1" /><path d="M14 27c1 4 4 5 7 5" stroke="#dfe7f1" strokeWidth="1.600" fill="none" />
    </svg>
  );
}

export function Start(): JSX.Element {
  const [wiz, setWiz] = useState(false);
  const [saves, setSaves] = useState<SaveMeta[] | null>(null);
  const last = useApp((s) => s.prefs.lastKey);
  const busy = useApp((s) => s.busy);
  const hide = useApp((s) => s.prefs.installHide);
  const pref = useApp((s) => s.pref);
  useEffect(() => void listSaves().then(setSaves).catch(() => setSaves([])), []);
  if (wiz) return <Wizard close={() => setWiz(false)} />;
  const cur = saves?.find((s) => s.key === last) ?? saves?.[0];
  return (
    <div className="scroll flex h-full flex-col px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-[calc(env(safe-area-inset-top)+28px)]">
      <h1 className="text-[4.600rem] font-extrabold leading-[0.82] tracking-tight">{t('NFL GM')}</h1>
      <p className="mt-3 max-w-[30ch] text-[1.02rem] text-dim">{t('Coach the team. Run the front office. All 32 teams, no internet needed.')}</p>
      <Yard />
      <div className="mt-6 space-y-2.5">
        {cur && <Continue s={cur} busy={!!busy} />}
        <Button full kind={cur ? 'soft' : 'main'} icon={Plus} onClick={() => setWiz(true)}>{t('New career')}</Button>
        {!!saves?.length && <Button full icon={FolderOpen} onClick={() => go('saves')}>{t('Load career')}</Button>}
        <Button full kind="line" icon={Cog} onClick={() => go('settings')}>{t('Settings')}</Button>
        {saves && !saves.length && <button type="button" className="press min-h-[44px] w-full text-sm font-semibold text-dim underline" onClick={() => go('saves')}>{t('Import a save file')}</button>}
      </div>
      <div className="mt-auto space-y-3 pt-8">
        {!isInstalled() && !hide && <div className="rounded-lg bg-panel p-3 text-sm text-dim"><b className="text-ink">{t('Play on planes')}</b><p>{t('In Safari tap Share, then "Add to Home Screen". Open the game once from the icon while you are online.')}</p><button type="button" className="press min-h-[44px] font-semibold text-ink underline" onClick={() => pref({ installHide: true })}>{t('Hide this')}</button></div>}
        <OfflineBadge />
        <p className="text-[0.75rem] text-faint">{t('Unofficial fan project. Not affiliated with the NFL or NFLPA.')}</p>
      </div>
    </div>
  );
}
/** Yard-line strip: the one decorative element of the start screen. */
const Yard = (): JSX.Element => (
  <div aria-hidden className="mt-5 flex h-11 items-end justify-between overflow-hidden rounded bg-[#1d6b3c] px-1">
    {[10, 20, 30, 40, 50, 40, 30, 20, 10].map((n, i) => <span key={i} className="flex h-full flex-1 items-center justify-center border-e-2 border-white/60 font-head text-lg font-bold text-white/90 last:border-0">{n}</span>)}
  </div>
);
function Continue({ s, busy }: { s: SaveMeta; busy: boolean }): JSX.Element {
  const tm = TEAMS.find((x) => x.abbr === s.abbr)!;
  const c = slabColor(tm.c1, tm.c2, false);
  return (
    <button type="button" data-save disabled={busy} onClick={() => void open(s.key)} style={{ background: c, color: onColor(c) }} className="press flex min-h-[76px] w-full items-center gap-3 rounded-lg px-4 text-start">
      <TeamBadge t={tm} size={50} className="on-slab" />
      <span className="min-w-0 flex-1 leading-tight"><span className="flex items-center gap-1.5 font-head text-[1.4rem] font-bold"><Play size={18} fill="currentColor" aria-hidden />{t('Continue')}</span><span className="block truncate text-sm">{t('{c}, {t}', { c: s.coach, t: s.team })}</span><span className="num block text-[0.8rem] opacity-90">{t('{y} season, {r}. Saved {a}', { y: s.season, r: s.rec, a: ago(s.at) })}</span></span>
    </button>
  );
}

const HARD = ['', 'Very easy', 'Easy', 'Medium', 'Hard', 'Very hard'];
function Wizard({ close }: { close: () => void }): JSX.Element {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [face, setFace] = useState(0);
  const [tid, setTid] = useState<number | null>(null);
  const [scen, setScen] = useState('real');
  const [from, setFrom] = useState<'REG' | 'CAMP'>('REG');
  const [deleg, setDeleg] = useState<'recommended' | 'all' | 'none'>('recommended');
  const [set, setSet] = useState<Settings>({ diff: 1, injFreq: 1, evFreq: 1, fog: true, arcade: false, tradeDiff: 1, capOn: true, psych: 1, advisor: true, autoPlay: false });
  const [prev, setPrev] = useState<Prev | null>(null);
  const [conf, setConf] = useState(0);
  const [show, setShow] = useState<number | null>(null);
  const busy = useApp((s) => s.busy);
  useEffect(() => void preview().then(setPrev).catch((e: Error) => useApp.getState().toast(e.message, 'bad')), []);
  const titles = [t('Who are you?'), t('Choose your team'), t('How do you want to play?')];
  const info = show === null ? null : prev?.rows[show];
  const tm = show === null ? null : TEAMS[show];
  const start = (): void => void create({ user: tid!, coach: name.trim() || t('Coach'), avatar: face, set, scenario: scen, start: scen === 'fantasy' ? 'CAMP' : from, deleg, name: `${TEAMS[tid!].city} ${TEAMS[tid!].name}` });
  return (
    <div className="flex h-full flex-col">
      <header className="shrink-0 bg-panel pt-safe">
        <div className="flex h-[52px] items-center"><IconBtn icon={ArrowLeft} label={t('Back')} className="rtl:rotate-180" onClick={() => (step ? setStep(step - 1) : close())} /><h1 className="flex-1 text-[1.4rem]">{titles[step]}</h1><span className="num pe-4 text-sm text-dim">{t('Step {a} of {b}', { a: step + 1, b: 3 })}</span></div>
      </header>
      <div id="scroll" className="scroll min-h-0 flex-1 px-4 py-4" key={step}>
        {step === 0 && (
          <>
            <label htmlFor="cname" className="text-sm font-semibold">{t('Your name')}</label>
            <input id="cname" value={name} maxLength={28} onChange={(e) => setName(e.target.value)} placeholder={t('Coach')} autoComplete="off" autoCorrect="off" className="mb-5 mt-1.5 h-12 w-full rounded-md border border-line bg-panel px-3 text-ink placeholder:text-faint" />
            <p className="mb-2 text-sm font-semibold">{t('Your look')}</p>
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={t('Your look')}>
              {Array.from({ length: 12 }, (_, i) => <button key={i} type="button" role="radio" aria-checked={face === i} aria-label={t('Coach {n}', { n: i + 1 })} onClick={() => setFace(i)} className={cx('press grid place-items-center rounded-lg border-2 p-1.5', face === i ? 'border-accent bg-raised' : 'border-transparent bg-panel')}><CoachFace i={i} size={58} /></button>)}
            </div>
            <p className="mb-2 mt-5 text-sm font-semibold">{t('Starting point')}</p>
            <div className="space-y-2" role="radiogroup" aria-label={t('Starting point')}>
              {!prev ? <Loading rows={2} /> : prev.scenarios.map((s) => <button key={s.id} type="button" role="radio" aria-checked={scen === s.id} onClick={() => setScen(s.id)} className={cx('press block w-full rounded-lg border-2 bg-panel p-3 text-start', scen === s.id ? 'border-accent' : 'border-transparent')}><b className="block">{t(s.name)}</b><span className="text-sm text-dim">{t(s.desc)}</span></button>)}
            </div>
          </>
        )}
        {step === 1 && (
          !prev ? <Loading /> : (
            <>
              <Chips label={t('Conference')} v={conf} on={setConf} opts={CONF.map((x, i) => ({ v: i, label: x }))} />
              {DIV.map((d, di) => (
                <Card key={d} title={`${CONF[conf]} ${t(d)}`} flush>
                  {TEAMS.filter((x) => x.conf === conf && x.div === di).map((x) => {
                    const r = prev.rows[x.tid];
                    return (
                      <button key={x.tid} type="button" data-team={x.abbr} onClick={() => setShow(x.tid)} className={cx('press flex min-h-[62px] w-full items-center gap-3 border-t border-line/60 px-3 text-start', tid === x.tid && 'bg-raised')}>
                        <TeamBadge t={x} size={40} /><span className="min-w-0 flex-1"><b className="block truncate">{`${x.city} ${x.name}`}</b><span className="text-[0.82rem] text-dim">{t('{d}. Owner: {o}', { d: t(HARD[r.hard]), o: t(OWNER_TYPE[r.owner]).toLowerCase() })}</span></span><Rating v={r.ovr} />
                      </button>
                    );
                  })}
                </Card>
              ))}
            </>
          )
        )}
        {step === 2 && tid !== null && (
          <>
            <Card title={t('Your week')} help="deleg">
              <Seg label={t('Delegation')} v={deleg} on={setDeleg} opts={[{ v: 'recommended', label: t('Balanced') }, { v: 'all', label: t('Staff does it') }, { v: 'none', label: t('I do it all') }]} />
              <p className="pt-2 text-sm text-dim">{deleg === 'recommended' ? t('The staff prepares the routine work and you approve or change it. Best for most players.') : deleg === 'all' ? t('Coaches handle everything. You play games, sign players and make the big calls. Fastest.') : t('Every depth chart, practice and cut is yours. Deepest.')}</p>
            </Card>
            {scen !== 'fantasy' && <Card title={t('Start in')}><Seg label={t('Start in')} v={from} on={setFrom} opts={[{ v: 'REG', label: t('Week 1') }, { v: 'CAMP', label: t('Training camp') }]} /></Card>}
            <Card title={t('Rules')}><GameSettings s={set} set={(x) => setSet((o) => ({ ...o, ...x }))} /><p className="pt-2 text-sm text-dim">{t('You can change all of this later, except on Legend.')}</p></Card>
          </>
        )}
      </div>
      <div className="shrink-0 border-t border-line bg-panel px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3">
        {step < 2 ? <Button full kind="main" disabled={step === 1 && tid === null} onClick={() => setStep(step + 1)}>{step === 1 && tid === null ? t('Pick a team') : t('Next')}</Button> : <Button full kind="main" busy={!!busy} onClick={start}>{t('Start career')}</Button>}
      </div>
      <Sheet open={!!info} onClose={() => setShow(null)} title={tm ? `${tm.city} ${tm.name}` : ''} foot={<Button full kind="main" onClick={() => { setTid(show); setShow(null); setStep(2); }}>{t('Coach this team')}</Button>}>
        {info && tm && (
          <div className="space-y-2 pb-2">
            <div className="flex items-center gap-4"><TeamBadge t={tm} size={72} /><div className="flex-1"><Meter label={t('Difficulty')} v={info.hard} max={5} text={t(HARD[info.hard])} tone="bg-fill" /></div></div>
            <KV k={t('Roster strength')} v={t('{o} overall, number {r} of 32', { o: info.ovr, r: info.rank })} />
            <KV k={t('Cap space')} v={money(info.space)} tone={info.space < 8000 ? 'bad' : undefined} />
            <KV k={t('Owner')} v={t(OWNER_TYPE[info.owner])} />
            <KV k={t('Market')} v={t(MARKET[info.market])} />
            <KV k={t('Best player')} v={info.star} />
            <KV k={t('Schemes')} v={t('{a} offense, {b} defense', { a: info.off, b: info.def })} />
          </div>
        )}
      </Sheet>
    </div>
  );
}
