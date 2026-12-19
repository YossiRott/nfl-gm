import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronsRight, Mail, House, Landmark, ShieldHalf, Trophy, type LucideIcon } from 'lucide-react';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import { back, forgetTops, go, topOf, usePath } from './router';
import { OPEN, ROUTES, type Tab } from './routes';
import { applyTheme } from './theme';
import { money } from './format';
import { Badge, Help, IconBtn, Loading, cx } from './components/base';
import { AskDialog, Boundary, HelpSheet, Toasts } from './components/overlay';
import { BusyOverlay, SimSheet } from './components/advance';
import { TeamBadge, useSlab, useTeam } from './components/sport';
import { Tips } from './tips';
import { tap } from './sound';

const Start = lazy(async () => ({ default: (await import('./screens/start')).Start }));
const TABS: { k: Tab; path: string; label: string; icon: LucideIcon }[] = [
  { k: 'home', path: '', label: 'Home', icon: House }, { k: 'team', path: 'team', label: 'Team', icon: ShieldHalf }, { k: 'game', path: 'game', label: 'Game', icon: FootballIcon as unknown as LucideIcon },
  { k: 'league', path: 'league', label: 'League', icon: Trophy }, { k: 'office', path: 'office', label: 'Office', icon: Landmark },
];
function FootballIcon({ size = 24 }: { size?: number }): JSX.Element {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20.5 3.5C13 2.5 2.500 7 3.500 20.500 11 21.500 21.500 17 20.500 3.500z" /><path d="M9 15l6-6M10.500 10.500l3 3" /></svg>;
}

export function App(): JSX.Element {
  const path = usePath();
  const [seg, a = '', b = ''] = path.split('/');
  const head = useApp((s) => s.head);
  const prefs = useApp((s) => s.prefs);
  const me = head?.teams[head.user];
  useEffect(() => applyTheme(prefs.theme === 'light', me?.c1, me?.c2), [prefs.theme, me?.c1, me?.c2]);
  useEffect(() => {
    document.documentElement.style.setProperty('--scale', String(prefs.scale));
    document.documentElement.classList.toggle('battery', prefs.battery);
  }, [prefs.scale, prefs.battery]);
  const r = ROUTES[seg];
  const started = !!head;
  const show = started || OPEN.has(seg);
  useEffect(() => {
    if (show && !r) go('', true);
  }, [show, r]);
  return (
    <div className="mx-auto flex h-[100dvh] max-w-[640px] flex-col px-safe">
      {!show ? <Suspense fallback={<div className="p-4"><Loading /></div>}><Boundary k="start"><Start /></Boundary></Suspense> : r && (
        <>
          {!r.bare && <Top title={t(r.title)} root={!!r.root} help={r.help} tab={r.tab} started={started} />}
          <Body key={started ? 'on' : 'off'} path={path} bare={r.bare}>
            <Boundary k={path}>
              <Suspense fallback={<Loading />}><r.c a={a} b={b} /></Suspense>
            </Boundary>
          </Body>
          {started && <Tips path={seg} />}
          {started && !r.bare && <Nav tab={r.tab} />}
        </>
      )}
      <Toasts />
      <AskDialog />
      <HelpSheet />
      <BusyOverlay />
    </div>
  );
}
function Body({ path, children, bare }: { path: string; children: React.ReactNode; bare?: boolean }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  // restores the position when coming back; the content needs a moment to render
  useEffect(() => {
    const y = topOf(path);
    const el = ref.current;
    if (!el) return;
    el.scrollTop = y;
    if (!y) return;
    const id = setTimeout(() => (el.scrollTop = y), 120);
    return () => clearTimeout(id);
  }, [path]);
  return <main id="scroll" ref={ref} tabIndex={0} className={cx('scroll min-h-0 flex-1', bare ? '' : 'px-3 pb-6 pt-3')}>{children}</main>;
}
/** The header is a broadcast score bug: a team-coloured slab with logo and record, then the state of the season. */
function Top({ title, root, help, tab, started }: { title: string; root: boolean; help?: string; tab: Tab; started: boolean }): JSX.Element {
  const h = useApp((s) => s.head);
  const me = useTeam(h?.user ?? -1);
  const slab = useSlab(me);
  const [sim, setSim] = useState(false);
  if (!root || !h || !me) {
    return (
      <header className="shrink-0 border-b border-line bg-panel pt-safe">
        <div className="flex h-[52px] items-center">
          <IconBtn icon={ArrowLeft} label={t('Back')} className="rtl:rotate-180" onClick={() => (started ? back(TABS.find((x) => x.k === tab)!.path) : go(''))} />
          <h1 className="min-w-0 flex-1 truncate text-[1.35rem]">{title}</h1>
          {help && <Help k={help} />}
        </div>
      </header>
    );
  }
  return (
    <header className="shrink-0 bg-panel pt-safe">
      <div className="flex h-[52px] items-stretch">
        <div style={slab} className="slab flex items-center gap-2 pe-6 ps-3">
          <TeamBadge t={me} size={34} className="on-slab" />
          <span className="font-head leading-none"><span className="block text-[1.3rem] font-extrabold">{me.abbr}</span><span className="num text-[0.95rem] font-bold">{h.rec}</span></span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center px-2 leading-tight">
          <h1 className="sr-only">{title}</h1>
          <span className="truncate font-head text-[1.08rem] font-bold">{h.sub || h.phaseName}</span>
          <span className="num truncate text-[0.78rem] text-dim">{h.capOn ? t('{y}, cap space {m}', { y: h.season, m: money(h.space) }) : t('{y} season', { y: h.season })}</span>
        </div>
        {!h.live && <IconBtn icon={ChevronsRight} label={t('Advance')} onClick={() => setSim(true)} size={24} />}
        <IconBtn icon={Mail} label={t('Inbox')} badge={h.unread} onClick={() => go('inbox')} size={23} />
      </div>
      <SimSheet open={sim} close={() => setSim(false)} />
    </header>
  );
}
function Nav({ tab }: { tab: Tab }): JSX.Element {
  const h = useApp((s) => s.head);
  const n: Partial<Record<Tab, number>> = { home: (h?.todo ?? 0) || (h?.unread ?? 0), office: h?.offers ?? 0 };
  return (
    <nav aria-label={t('Main')} className="shrink-0 border-t border-line bg-panel pb-safe">
      <div className="flex h-[54px]">
        {TABS.map((x) => {
          const on = x.k === tab;
          return (
            <button key={x.k} type="button" aria-current={on ? 'page' : undefined} onClick={() => { tap(); forgetTops(); go(x.path); document.getElementById('scroll')?.scrollTo({ top: 0 }); }} className={cx('press relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-semibold', on ? 'text-accent' : 'text-dim')}>
              {on && <span className="absolute inset-x-3 top-0 h-[3px] bg-fill" />}
              <x.icon size={23} aria-hidden />
              {t(x.label)}
              {!!n[x.k] && <Badge n={n[x.k]!} className="absolute end-[calc(50%-24px)] top-1" />}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
