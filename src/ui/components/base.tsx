/** Design system: buttons, cards, tabs, meters, sheets, badges, states. Everything else is composed from these. */
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight, CircleHelp, X, type LucideIcon } from 'lucide-react';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import { go } from '../router';
import { tap } from '../sound';

export const cx = (...a: (string | number | false | null | undefined)[]): string => a.filter(Boolean).join(' ');

type Kind = 'main' | 'soft' | 'line' | 'danger' | 'ghost';
const KIND: Record<Kind, string> = {
  main: 'bg-fill text-onfill', soft: 'bg-raised text-ink', line: 'border border-line text-ink', danger: 'border border-bad text-bad', ghost: 'text-accent',
};
export interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> { kind?: Kind; icon?: LucideIcon; full?: boolean; small?: boolean; busy?: boolean }
export function Button({ kind = 'soft', icon: Icon, full, small, busy, className, children, onClick, disabled, ...p }: BtnProps): JSX.Element {
  return (
    <button type="button" {...p} disabled={disabled || busy} onClick={(e) => { tap(); onClick?.(e); }}
      className={cx('press inline-flex items-center justify-center gap-2 rounded-md text-center font-semibold leading-tight disabled:opacity-45', small ? 'min-h-[44px] px-3 text-sm' : 'min-h-[48px] px-4 text-[0.95rem]', full && 'w-full', KIND[kind], className)}>
      {Icon && <Icon size={small ? 16 : 18} aria-hidden className="shrink-0" />}
      {children}
    </button>
  );
}
export function IconBtn({ icon: Icon, label, onClick, className, badge, size = 20 }: { icon: LucideIcon; label: string; onClick: () => void; className?: string; badge?: number; size?: number }): JSX.Element {
  return (
    <button type="button" aria-label={label} onClick={() => { tap(); onClick(); }} className={cx('press relative grid h-11 w-11 shrink-0 place-items-center rounded-md', className)}>
      <Icon size={size} aria-hidden />
      {!!badge && <Badge n={badge} className="absolute end-0.5 top-0.5" />}
    </button>
  );
}
export const Badge = ({ n, className }: { n: number; className?: string }): JSX.Element => (
  <span className={cx('num grid h-[18px] min-w-[18px] place-items-center rounded-full bg-bad px-1 text-[0.68rem] font-bold leading-none text-bg', className)}>{n > 99 ? '99+' : n}</span>
);

/** Section with a heading. `flush` removes the inner padding for lists. */
export function Card({ title, right, help, children, flush, className, id }: { title?: ReactNode; right?: ReactNode; help?: string; children: ReactNode; flush?: boolean; className?: string; id?: string }): JSX.Element {
  return (
    <section id={id} className={cx('mb-3 overflow-hidden rounded-lg bg-panel', className)}>
      {(title || right) && (
        <header className="flex min-h-[44px] items-center gap-1 pe-2 ps-3.5">
          <h2 className="min-w-0 flex-1 text-[1.16rem] leading-tight">{title}</h2>
          {help && <Help k={help} />}
          {right}
        </header>
      )}
      <div className={cx(!flush && 'px-3.5 pb-3.5', !title && !right && !flush && 'pt-3.5')}>{children}</div>
    </section>
  );
}
/** "?" button that opens an explanation from the glossary. */
export const Help = ({ k, className }: { k: string; className?: string }): JSX.Element => (
  <button type="button" aria-label={t('What is this?')} onClick={(e) => { e.stopPropagation(); useApp.getState().setHelp(k); }} className={cx('press grid h-[44px] w-[44px] shrink-0 place-items-center text-faint', className)}>
    <CircleHelp size={17} aria-hidden />
  </button>
);

/** Full-width list row that leads somewhere. */
export function Row({ onClick, to, children, right, className, chev = true }: { onClick?: () => void; to?: string; children: ReactNode; right?: ReactNode; className?: string; chev?: boolean }): JSX.Element {
  const f = onClick ?? (to !== undefined ? () => go(to) : undefined);
  const cls = cx('flex min-h-[52px] w-full items-center gap-3 border-t border-line/60 px-3.5 py-2 text-start first:border-t-0', f && 'press', className);
  const body = (
    <>
      <div className="min-w-0 flex-1">{children}</div>
      {right}
      {f && chev && <ChevronRight size={17} aria-hidden className="shrink-0 text-faint rtl:rotate-180" />}
    </>
  );
  return f ? <button type="button" onClick={() => { tap(); f(); }} className={cls}>{body}</button> : <div className={cls}>{body}</div>;
}
export const KV = ({ k, v, help, tone }: { k: ReactNode; v: ReactNode; help?: string; tone?: Tone }): JSX.Element => (
  <div className="flex min-h-[34px] items-center justify-between gap-3 text-sm">
    <span className="flex items-center text-dim">{k}{help && <Help k={help} className="-my-2" />}</span>
    <span className={cx('num text-end font-semibold', tone && TONE[tone])}>{v}</span>
  </div>
);
export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'dim';
export const TONE: Record<Tone, string> = { good: 'text-good', warn: 'text-warn', bad: 'text-bad', info: 'text-info', dim: 'text-dim' };
export const Pill = ({ children, tone = 'dim', solid }: { children: ReactNode; tone?: Tone; solid?: boolean }): JSX.Element => (
  <span className={cx('inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[0.72rem] font-semibold leading-tight', solid ? 'bg-fill text-onfill' : cx('bg-raised', TONE[tone]))}>{children}</span>
);

export interface Opt<T extends string | number> { v: T; label: string; n?: number }
/** Horizontal tabs; scrolls when there are many. */
export function Tabs<T extends string | number>({ opts, v, on, className, label }: { opts: Opt<T>[]; v: T; on: (v: T) => void; className?: string; label?: string }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-selected=true]');
    if (el && ref.current) ref.current.scrollLeft = el.offsetLeft - ref.current.clientWidth / 2 + el.clientWidth / 2;
  }, [v]);
  return (
    <div ref={ref} role="tablist" aria-label={label ?? t('Views')} className={cx('hscroll relative mb-3 flex gap-1 border-b border-line', className)}>
      {opts.map((o) => (
        <button key={o.v} type="button" role="tab" aria-selected={o.v === v} onClick={() => { tap(); on(o.v); }}
          className={cx('press flex min-h-[44px] shrink-0 items-center gap-1.5 border-b-[3px] px-3 font-head text-[1.06rem] font-bold', o.v === v ? 'border-accent text-ink' : 'border-transparent text-dim')}>
          {o.label}
          {!!o.n && <Badge n={o.n} />}
        </button>
      ))}
    </div>
  );
}
/** Segmented choice for settings and filters. */
export function Seg<T extends string | number>({ opts, v, on, label, wrap }: { opts: Opt<T>[]; v: T; on: (v: T) => void; label?: string; wrap?: boolean }): JSX.Element {
  return (
    <div role="radiogroup" aria-label={label} className={cx('flex gap-1 rounded-md bg-raised p-1', (wrap || opts.length > 4) && 'flex-wrap')}>
      {opts.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={o.v === v} onClick={() => { tap(); on(o.v); }}
          className={cx('press min-h-[44px] flex-1 rounded px-2 text-sm font-semibold leading-tight', o.v === v ? 'bg-fill text-onfill' : 'text-dim')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
/** Brings the selected chip into view once, when the row appears. */
const seen = (e: HTMLElement | null): void => {
  const box = e?.parentElement;
  if (e && box && !box.dataset.seen) {
    box.dataset.seen = '1';
    box.scrollLeft = e.offsetLeft - (box.clientWidth - e.clientWidth) / 2;
  }
};
export function Chips<T extends string | number>({ opts, v, on, label }: { opts: Opt<T>[]; v: T; on: (v: T) => void; label?: string }): JSX.Element {
  return (
    <div role="radiogroup" aria-label={label} className="hscroll -mx-3 mb-3 flex gap-1.5 px-3">
      {opts.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={o.v === v} onClick={() => { tap(); on(o.v); }}
          ref={o.v === v ? seen : undefined} className={cx('press min-h-[44px] min-w-[44px] shrink-0 rounded-md px-3 text-sm font-semibold', o.v === v ? 'bg-fill text-onfill' : 'bg-panel text-dim')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
export function Toggle({ on, set, label, sub, help, disabled }: { on: boolean; set: (v: boolean) => void; label: string; sub?: string; help?: string; disabled?: boolean }): JSX.Element {
  return (
    <div className="flex items-center">
      <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => { tap(); set(!on); }} className="press flex min-h-[48px] min-w-0 flex-1 items-center gap-3 text-start disabled:opacity-50">
        <span className="min-w-0 flex-1 break-words"><span className="block text-[0.95rem] font-medium">{label}</span>{sub && <span className="block text-[0.82rem] text-dim">{sub}</span>}</span>
        <span className={cx('relative h-7 w-12 shrink-0 rounded-full border transition-colors', on ? 'border-accent bg-fill' : 'border-faint bg-raised')}>
          <span className={cx('absolute top-[3px] h-5 w-5 rounded-full transition-all', on ? 'start-[23px] bg-onfill' : 'start-[3px] bg-faint')} />
        </span>
      </button>
      {help && <Help k={help} />}
    </div>
  );
}
/** Slider with a live value label. `on` fires when the finger lifts. */
export function Slider({ label, v, min = 0, max = 100, step = 1, show, on, help, ends }: { label: string; v: number; min?: number; max?: number; step?: number; show?: (v: number) => string; on: (v: number) => void; help?: string; ends?: [string, string] }): JSX.Element {
  const [x, setX] = useState(v);
  const id = useId();
  useEffect(() => setX(v), [v]);
  const done = (): void => {
    if (x !== v) on(x);
  };
  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between"><label htmlFor={id} className="flex items-center text-sm font-medium">{label}{help && <Help k={help} className="-my-2" />}</label><output className="num text-sm font-bold">{show ? show(x) : x}</output></div>
      <input id={id} type="range" min={min} max={max} step={step} value={x} onChange={(e) => setX(Number(e.target.value))} onPointerUp={done} onTouchEnd={done} onKeyUp={done} onBlur={done} className="h-11 w-full" style={{ accentColor: 'rgb(var(--accent))' }} />
      {ends && <div className="-mt-1.5 flex justify-between text-[0.75rem] text-faint"><span>{ends[0]}</span><span>{ends[1]}</span></div>}
    </div>
  );
}

const meterTone = (v: number): string => (v >= 65 ? 'bg-good' : v >= 38 ? 'bg-warn' : 'bg-bad');
export function Meter({ label, v, max = 100, text, help, tone, thin }: { label?: ReactNode; v: number; max?: number; text?: string; help?: string; tone?: string; thin?: boolean }): JSX.Element {
  const pct = Math.max(0, Math.min(100, (v / max) * 100));
  return (
    <div>
      {label !== undefined && (
        <div className="flex min-h-[24px] items-center justify-between gap-2 text-sm"><span className="flex items-center text-dim">{label}{help && <Help k={help} className="-my-2" />}</span><span className="num font-bold">{text ?? Math.round(v)}</span></div>
      )}
      <div role="meter" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={max} aria-label={typeof label === 'string' ? label : t('Level')} className={cx('overflow-hidden rounded-sm bg-raised', thin ? 'h-1.5' : 'h-2')}>
        <div className={cx('h-full', tone ?? meterTone(pct))} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
/** OVR badge, coloured by tier. The number is always there, so colour is never the only signal. */
export function Rating({ v, size = 'md', hidden }: { v: number | string; size?: 'sm' | 'md' | 'lg'; hidden?: boolean }): JSX.Element {
  const n = typeof v === 'number' ? v : parseInt(v, 10);
  const c = n >= 90 ? 'bg-[#f2c230] text-[#1c1400]' : n >= 82 ? 'bg-[#2f9e62] text-[#03150b]' : n >= 74 ? 'bg-[#4c8fd6] text-[#04101e]' : n >= 66 ? 'bg-[#8b97a9] text-[#0c1118]' : 'bg-[#a9896f] text-[#170e07]';
  return <span aria-hidden={hidden} className={cx('num grid shrink-0 place-items-center rounded font-head font-bold leading-none', c, size === 'lg' ? 'h-14 min-w-[56px] px-1 text-[2rem]' : size === 'sm' ? 'h-6 min-w-[28px] px-1 text-[0.95rem]' : 'h-8 min-w-[36px] px-1 text-[1.2rem]')}>{v}</span>;
}
export const Delta = ({ d, inv }: { d: number; inv?: boolean }): JSX.Element | null => (d ? <span className={cx('num text-[0.78rem] font-bold', d > 0 !== !!inv ? 'text-good' : 'text-bad')}>{d > 0 ? `▲${d}` : `▼${-d}`}</span> : null);

/** Bottom sheet. Closes on backdrop tap, Escape, the X button or a swipe down. */
export function Sheet({ open, onClose, title, children, foot, tall }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; foot?: ReactNode; tall?: boolean }): JSX.Element {
  const battery = useApp((s) => s.prefs.battery);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const k = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    addEventListener('keydown', k);
    box.current?.focus();
    return () => {
      removeEventListener('keydown', k);
      prev?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const tr = { duration: battery ? 0 : 0.2, ease: [0.2, 0.8, 0.3, 1] as const };
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={tr} className="absolute inset-0 bg-black/60" onClick={onClose} />
          <motion.div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={tr}
            className={cx('relative mx-auto flex w-full max-w-[640px] flex-col rounded-t-xl border-t border-line bg-panel outline-none', tall ? 'h-[88dvh]' : 'max-h-[88dvh]')}>
            <motion.div drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, i) => { if (i.offset.y > 70 || i.velocity.y > 500) onClose(); }} className="flex shrink-0 touch-none items-center gap-2 pe-1.5 ps-4 pt-1.5">
              <h2 className="min-w-0 flex-1 py-2 text-[1.3rem] leading-tight">{title}</h2>
              <IconBtn icon={X} label={t('Close')} onClick={onClose} />
            </motion.div>
            <div className={cx('scroll min-h-0 flex-1 px-4 pt-1', foot ? 'pb-3' : 'pb-[calc(env(safe-area-inset-bottom)+20px)]')}>{children}</div>
            {foot && <div className="flex shrink-0 gap-2 border-t border-line px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3">{foot}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>, document.body);
}
export function Empty({ icon: Icon, title, text, action }: { icon?: LucideIcon; title: string; text?: string; action?: ReactNode }): JSX.Element {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
      {Icon && <Icon size={30} aria-hidden className="text-faint" />}
      <p className="font-head text-[1.2rem] font-bold leading-tight">{title}</p>
      {text && <p className="max-w-[36ch] text-sm text-dim">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
export const Loading = ({ rows = 5 }: { rows?: number }): JSX.Element => (
  <div role="status" aria-label={t('Loading')} className="space-y-3">
    <div className="skel h-28 rounded-lg" />
    {Array.from({ length: rows }, (_, i) => <div key={i} className="skel h-12 rounded-lg" />)}
  </div>
);
export const Note = ({ children, tone = 'info' }: { children: ReactNode; tone?: Tone }): JSX.Element => (
  <p className={cx('mb-3 rounded-md border-s-4 bg-panel px-3 py-2.5 text-sm leading-snug', tone === 'bad' ? 'border-bad' : tone === 'warn' ? 'border-warn' : tone === 'good' ? 'border-good' : 'border-info')}>{children}</p>
);
/** Filter field for lists. */
export const Search = ({ v, on, hint }: { v: string; on: (v: string) => void; hint: string }): JSX.Element => (
  <input type="search" value={v} onChange={(e) => on(e.target.value)} placeholder={hint} aria-label={hint} autoComplete="off" autoCorrect="off" enterKeyHint="search" className="mb-3 h-12 w-full rounded-md border border-line bg-panel px-3 text-ink placeholder:text-faint" />
);
export const Select = <T extends string | number>({ v, on, opts, label, className }: { v: T; on: (v: T) => void; opts: Opt<T>[]; label: string; className?: string }): JSX.Element => (
  <select aria-label={label} value={v} onChange={(e) => on((typeof v === 'number' ? Number(e.target.value) : e.target.value) as T)} className={cx('pick h-12 min-w-0 rounded-md border border-line bg-panel ps-3 pe-8 font-medium text-ink', className)}>
    {opts.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
  </select>
);
/** Level shown as filled steps. */
export const StatLineBar = ({ n, max }: { n: number; max: number }): JSX.Element => (
  <span role="img" aria-label={t('Level {a} of {b}', { a: n, b: max })} className="mt-1.5 flex gap-1">{Array.from({ length: max }, (_, i) => <span key={i} className={cx('h-1.5 w-6 rounded-sm', i < n ? 'bg-fill' : 'bg-raised')} />)}</span>
);
