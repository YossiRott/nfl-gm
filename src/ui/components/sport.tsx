/** Football specific building blocks: team badges, player rows, tables, virtual lists. */
import { type CSSProperties, type ReactNode, memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Ban, Cross, Tag, TrendingDown, UserX } from 'lucide-react';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import type { PRow, TLite } from '@/worker/views';
import { go } from '../router';
import { lum, onColor, rgb, slabColor } from '../theme';
import { STATUS, money, useTeams } from '../format';
import { tap } from '../sound';
import { Rating, cx } from './base';

const missing = new Set<string>();
/** Logo with a clean abbreviation badge when the file is missing. */
export const TeamBadge = memo(function TeamBadge({ t: tm, size = 32, className }: { t: TLite | undefined; size?: number; className?: string }) {
  const [bad, setBad] = useState(() => !tm || missing.has(tm.abbr));
  if (!tm) return <span style={{ width: size, height: size }} className={cx('inline-grid shrink-0 place-items-center rounded-full bg-raised text-[0.6rem] text-dim', className)}>{'–'}</span>;
  if (bad || missing.has(tm.abbr)) return <span role="img" aria-label={`${tm.city} ${tm.name}`} style={{ width: size, height: size, background: tm.c1, color: onColor(tm.c1), boxShadow: `inset 0 0 0 2px ${tm.c2}`, fontSize: size * 0.34 }} className={cx('inline-grid shrink-0 place-items-center rounded-full font-head font-extrabold', className)}>{tm.abbr}</span>;
  return <img src={`./logos/${tm.abbr}.png`} alt={`${tm.city} ${tm.name}`} width={size} height={size} loading="lazy" draggable={false} onError={() => { missing.add(tm.abbr); setBad(true); }} className={cx('shrink-0 object-contain', lum(rgb(tm.c1)) < 0.1 && 'rim', className)} style={{ width: size, height: size }} />;
});
export const useTeam = (tid: number): TLite | undefined => useTeams()[tid];
export const TeamName = ({ tid, size = 22, long, className }: { tid: number; size?: number; long?: boolean; className?: string }): JSX.Element => {
  const tm = useTeam(tid);
  return <span className={cx('inline-flex min-w-0 items-center gap-1.5', className)}><TeamBadge t={tm} size={size} /><span className="truncate">{tm ? (long ? `${tm.city} ${tm.name}` : tm.abbr) : t('Free agent')}</span></span>;
};
export const useSlab = (tm: TLite | undefined): CSSProperties => {
  const light = useApp((s) => s.prefs.theme === 'light');
  if (!tm) return {};
  const c = slabColor(tm.c1, tm.c2, light);
  return { background: c, color: onColor(c) };
};

/** Neutral silhouette in the team colour. The optional photo only ever loads while online and fails silently. */
export const Avatar = memo(function Avatar({ tid, hs, size = 44, no }: { tid: number; hs?: string | null; size?: number; no?: number }) {
  const tm = useTeam(tid);
  const [pic, setPic] = useState(false);
  const c1 = tm?.c1 ?? '#4a5568';
  const c2 = tm?.c2 ?? '#a0aec0';
  return (
    <span className="relative block shrink-0 overflow-hidden rounded-md bg-raised" style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 48 48" width={size} height={size}>
        <path d="M5 48c1-9 8-13 19-13s18 4 19 13z" fill={c1} /><path d="M17 36l7 7 7-7" stroke={c2} strokeWidth="2.5" fill="none" />
        <circle cx="24" cy="20" r="10" fill="#8a96a8" /><path d="M19 28h10v7a5 5 0 0 1-10 0z" fill="#7b8799" />
      </svg>
      {hs && navigator.onLine && <img src={`https://static.www.nfl.com/image/upload/f_auto,q_auto/league/${hs}`} alt="" loading="lazy" onLoad={() => setPic(true)} onError={(e) => { e.currentTarget.style.display = 'none'; }} className={cx('absolute inset-0 h-full w-full object-cover object-top', !pic && 'opacity-0')} />}
      {no !== undefined && no > 0 && !pic && <span className="absolute inset-x-0 bottom-0 text-center font-head text-[0.8rem] font-bold leading-tight" style={{ color: onColor(c1) }}>{no}</span>}
    </span>
  );
});

export function Flags({ p }: { p: PRow }): JSX.Element | null {
  const f: JSX.Element[] = [];
  if (p.inj) f.push(<span key="i" className="inline-flex items-center gap-0.5 text-bad"><Cross size={11} aria-hidden />{p.inj}{p.wks > 0 && ` ${p.wks >= 40 ? t('(season)') : t('{n} wk', { n: p.wks })}`}</span>);
  if (p.susp) f.push(<span key="s" className="inline-flex items-center gap-0.5 text-bad"><Ban size={11} aria-hidden />{t('Suspended {n}', { n: p.susp })}</span>);
  if (p.hold) f.push(<span key="h" className="inline-flex items-center gap-0.5 text-bad"><UserX size={11} aria-hidden />{t('Holdout')}</span>);
  if (p.req) f.push(<span key="r" className="inline-flex items-center gap-0.5 text-warn"><TrendingDown size={11} aria-hidden />{t('Wants a trade')}</span>);
  if (p.block) f.push(<span key="b" className="inline-flex items-center gap-0.5 text-info"><Tag size={11} aria-hidden />{t('On the block')}</span>);
  if (p.elev) f.push(<span key="e" className="text-info">{t('Called up')}</span>);
  if (p.st !== 'A' && p.st !== 'S') f.push(<span key="st" className="text-dim">{t(STATUS[p.st])}</span>);
  return f.length ? <span className="flex flex-wrap gap-x-2 text-[0.78rem] font-medium">{f}</span> : null;
}
/** The standard player line. Tap opens the profile unless `onClick` is given. */
export function PlayerRow({ p, right, sub, onClick, team, className, rating }: { p: PRow; right?: ReactNode; sub?: ReactNode; onClick?: () => void; team?: boolean; className?: string; rating?: ReactNode }): JSX.Element {
  return (
    <button type="button" data-pid={p.id} onClick={() => { tap(); if (onClick) onClick(); else go(`player/${p.id}`); }} className={cx('press flex min-h-[56px] w-full items-center gap-2.5 border-t border-line/60 px-3 py-1.5 text-start first:border-t-0', className)}>
      {rating ?? <Rating v={p.ovr} />}
      <span className="w-8 shrink-0 text-center font-head text-[1rem] font-bold text-dim">{p.pos}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5"><span className="truncate text-[0.95rem] font-semibold">{p.name}</span>{team && <TeamMini tid={p.tid} />}</span>
        <span className="block truncate text-[0.8rem] text-dim">{sub ?? t('Age {a}, potential {p}', { a: p.age, p: p.pot })}</span>
        <Flags p={p} />
      </span>
      {right}
    </button>
  );
}
const TeamMini = ({ tid }: { tid: number }): JSX.Element | null => {
  const tm = useTeam(tid);
  return tm ? <TeamBadge t={tm} size={18} /> : null;
};
export const Pay = ({ v, sub }: { v: number; sub?: string }): JSX.Element => <span className="num shrink-0 text-end text-sm font-semibold">{money(v)}{sub && <span className="block text-[0.74rem] font-normal text-dim">{sub}</span>}</span>;

/** Windowed list: only visible rows are in the DOM. Rows must have the same height. */
export function VList<T>({ items, h, render, keyOf }: { items: T[]; h: number; render: (x: T, i: number) => ReactNode; keyOf: (x: T) => string | number }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const [win, setWin] = useState<[number, number]>([0, 20]);
  const scale = useApp((s) => s.prefs.scale);
  const rh = Math.round(h * scale);
  useLayoutEffect(() => {
    const sc = document.getElementById('scroll');
    const el = ref.current;
    if (!sc || !el) return;
    let raf = 0;
    const calc = (): void => {
      raf = 0;
      const top = sc.getBoundingClientRect().top - el.getBoundingClientRect().top;
      const a = Math.max(0, Math.floor(top / rh) - 8);
      const b = Math.min(items.length, Math.ceil((top + sc.clientHeight) / rh) + 8);
      setWin((w) => (w[0] === a && w[1] === b ? w : [a, b]));
    };
    const on = (): void => void (raf ||= requestAnimationFrame(calc));
    calc();
    sc.addEventListener('scroll', on, { passive: true });
    addEventListener('resize', on);
    return () => {
      sc.removeEventListener('scroll', on);
      removeEventListener('resize', on);
      cancelAnimationFrame(raf);
    };
  }, [items.length, rh]);
  return (
    <div ref={ref} style={{ height: items.length * rh, position: 'relative' }}>
      {items.slice(win[0], win[1]).map((x, i) => <div key={keyOf(x)} style={{ position: 'absolute', insetInline: 0, top: (win[0] + i) * rh, height: rh, overflow: 'hidden' }}>{render(x, win[0] + i)}</div>)}
    </div>
  );
}

export interface Col<T> { k: string; label: string; v: (x: T) => ReactNode; s?: (x: T) => number | string; wide?: boolean; title?: string }
/** Sortable data table with a sticky first column. */
export function StatTable<T>({ rows, cols, keyOf, onRow, sort, mark }: { rows: T[]; cols: Col<T>[]; keyOf: (x: T) => string | number; onRow?: (x: T) => void; sort?: string; mark?: (x: T) => boolean }): JSX.Element {
  const [by, setBy] = useState<{ k: string; up: boolean } | null>(sort ? { k: sort, up: false } : null);
  const c = cols.find((x) => x.k === by?.k);
  const list = c?.s ? [...rows].sort((a, b) => {
    const x = c.s!(a);
    const y = c.s!(b);
    return (x < y ? -1 : x > y ? 1 : 0) * (by!.up ? 1 : -1);
  }) : rows;
  return (
    <div className="hscroll" tabIndex={0} role="region" aria-label={t('Table')}>
      <table className="num w-full text-sm">
        <thead>
          <tr className="border-b border-line text-dim">
            {cols.map((x, i) => (
              <th key={x.k} scope="col" aria-sort={by?.k === x.k ? (by.up ? 'ascending' : 'descending') : undefined} className={cx('h-10 whitespace-nowrap px-2 text-[0.78rem] font-semibold', i === 0 ? 'sticky start-0 z-10 bg-panel ps-3 text-start' : 'text-end')}>
                {x.s ? <button type="button" title={x.title} className="inline-flex min-h-[44px] min-w-[28px] items-center justify-end gap-0.5" onClick={() => setBy((b) => ({ k: x.k, up: b?.k === x.k ? !b.up : false }))}>{x.label}{by?.k === x.k && (by.up ? <ArrowUp size={11} aria-hidden /> : <ArrowDown size={11} aria-hidden />)}</button> : x.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={keyOf(r)} onClick={onRow && (() => { tap(); onRow(r); })} className={cx('border-b border-line/50 last:border-0', onRow && 'press cursor-pointer', mark?.(r) && 'font-bold text-accent')}>
              {cols.map((x, i) => <td key={x.k} className={cx('h-11 whitespace-nowrap px-2', i === 0 ? 'sticky start-0 min-w-[84px] bg-panel ps-3 text-start' : 'text-end')}>{x.v(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
/** Restores the scroll position when coming back to a long screen. */
export function useScrollMemory(path: string, top: (p: string) => number, ready: boolean): void {
  const done = useRef('');
  useEffect(() => {
    if (!ready || done.current === path) return;
    done.current = path;
    const y = top(path);
    const sc = document.getElementById('scroll');
    if (sc) sc.scrollTop = y;
  }, [path, ready, top]);
}
