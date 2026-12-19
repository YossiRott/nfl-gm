/** Toasts, confirmation dialog, help sheet, error boundary. */
import { Component, type ReactNode } from 'react';
import { Check, Info, TriangleAlert, X } from 'lucide-react';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import { GLOSSARY } from '../glossary';
import { Button, IconBtn, Sheet, cx } from './base';

export function Toasts(): JSX.Element {
  const list = useApp((s) => s.toasts);
  const drop = useApp((s) => s.drop);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+58px)] z-[60] mx-auto flex max-w-[640px] flex-col gap-2 px-3">
      {list.map((x) => {
        const I = x.tone === 'ok' ? Check : x.tone === 'bad' ? TriangleAlert : Info;
        return (
          <div key={x.id} className={cx('pointer-events-auto flex min-h-[48px] items-center gap-2.5 rounded-lg border border-line border-s-4 bg-raised ps-3 text-sm font-medium shadow-lg shadow-black/30', x.tone === 'ok' ? 'border-s-good' : x.tone === 'bad' ? 'border-s-bad' : 'border-s-info')}>
            <I size={18} aria-hidden className={cx('shrink-0', x.tone === 'ok' ? 'text-good' : x.tone === 'bad' ? 'text-bad' : 'text-info')} />
            <span className="min-w-0 flex-1 py-2">{x.text}</span>
            {x.action && <Button small kind="main" onClick={() => { drop(x.id); x.action!.run(); }}>{x.action.label}</Button>}
            <IconBtn icon={X} size={16} label={t('Dismiss')} onClick={() => drop(x.id)} />
          </div>
        );
      })}
    </div>
  );
}
export function AskDialog(): JSX.Element {
  const a = useApp((s) => s.ask);
  return (
    <Sheet open={!!a} onClose={() => a?.done(false)} title={a?.title ?? ''} foot={a && <><Button full onClick={() => a.done(false)}>{a.no ?? t('Cancel')}</Button><Button full kind={a.danger ? 'danger' : 'main'} onClick={() => a.done(true)}>{a.yes}</Button></>}>
      {a?.text && <p className="whitespace-pre-line pb-2 text-[0.95rem] text-dim">{a.text}</p>}
    </Sheet>
  );
}
export function HelpSheet(): JSX.Element {
  const k = useApp((s) => s.help);
  const set = useApp((s) => s.setHelp);
  const g = k ? GLOSSARY[k] : undefined;
  return <Sheet open={!!g} onClose={() => set(null)} title={g ? t(g[0]) : ''}><p className="pb-3 text-[0.98rem] leading-relaxed text-dim">{g && t(g[1])}</p></Sheet>;
}
export class Boundary extends Component<{ children: ReactNode; k: string }, { err: Error | null; k: string }> {
  state = { err: null as Error | null, k: this.props.k };
  static getDerivedStateFromError(err: Error): { err: Error } {
    return { err };
  }
  static getDerivedStateFromProps(p: { k: string }, s: { err: Error | null; k: string }): { err: Error | null; k: string } | null {
    return p.k === s.k ? null : { err: null, k: p.k };
  }
  componentDidCatch(e: Error): void {
    console.error('screen crashed', e);
  }
  render(): ReactNode {
    if (!this.state.err) return this.props.children;
    return (
      <div className="px-5 py-10 text-center">
        <h2 className="text-2xl">{t('This screen has a problem')}</h2>
        <p className="mx-auto mb-5 mt-2 max-w-[36ch] text-sm text-dim">{t('Your career is saved and safe. Go back to Home, or reload the app if it happens again.')}</p>
        <div className="flex justify-center gap-2"><Button kind="main" onClick={() => { location.hash = '/'; this.setState({ err: null }); }}>{t('Return to Home')}</Button><Button onClick={() => location.reload()}>{t('Reload')}</Button></div>
      </div>
    );
  }
}
