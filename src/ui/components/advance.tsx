/** The big button: play, advance or simulate. */
import { useState } from 'react';
import { ChevronsRight, Play, TriangleAlert } from 'lucide-react';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import { act, cancelSim, simTo } from '@/store/use';
import { go } from '../router';
import { Button, Row, Sheet, cx } from './base';

export async function pressAdvance(): Promise<void> {
  const { head, busy } = useApp.getState();
  if (!head || busy) return;
  if (head.blockers.length) {
    go(head.blockers[0].link === 'draft' ? 'draft/room' : head.blockers[0].link);
    return;
  }
  if (head.phase === 'DRAFT' && head.deleg.draft !== 'staff') {
    useApp.getState().setBusy(t('Drafting'));
    await act('advance');
    useApp.getState().setBusy(null);
    if (useApp.getState().head?.phase === 'DRAFT') go('draft/room');
    return;
  }
  await simTo('step');
}
export function SimSheet({ open, close }: { open: boolean; close: () => void }): JSX.Element {
  const h = useApp((s) => s.head);
  return (
    <Sheet open={open} onClose={close} title={t('Advance')}>
      {h && (
        <div className="-mx-4 pb-2">
          {h.blockers.map((b) => <Row key={b.link} to={b.link} className="text-bad"><span className="flex items-center gap-2 text-sm font-medium"><TriangleAlert size={16} aria-hidden />{b.text}</span></Row>)}
          {!h.blockers.length && (
            <>
              {h.gameDue && <Row onClick={() => { close(); go('game'); }}><b>{t('Play this week\'s game')}</b><span className="block text-sm text-dim">{t('Coach Mode, Key Moments or Quick Sim')}</span></Row>}
              <Row onClick={() => { close(); void pressAdvance(); }}><b>{h.adv}</b><span className="block text-sm text-dim">{h.gameDue ? t('The staff plays your game and the week ends') : t('One step forward')}</span></Row>
              {h.targets.map((x) => <Row key={x.key} onClick={() => { close(); void simTo(x.key); }}><b>{t('Sim to: {n}', { n: x.name })}</b><span className="block text-sm text-dim">{x.key === 'decision' ? t('Stops as soon as something needs you') : t('Stops early for events, injuries and offers')}</span></Row>)}
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
export function AdvanceBar(): JSX.Element | null {
  const h = useApp((s) => s.head);
  const busy = useApp((s) => s.busy);
  const [open, setOpen] = useState(false);
  if (!h) return null;
  const b = h.blockers[0];
  return (
    <div className="mb-3">
      <div className="flex gap-2">
        {h.live ? <Button kind="main" full icon={Play} onClick={() => go('live')}>{t('Back to the game')}</Button>
          : b ? <Button kind="danger" full icon={TriangleAlert} onClick={() => go(b.link === 'draft' ? 'draft/room' : b.link)}>{b.link === 'career-end' ? t('Choose your next step') : b.text}</Button>
            : h.gameDue ? <Button kind="main" full icon={Play} onClick={() => go('game')}>{t('Go to the game')}</Button>
              : <Button kind="main" full icon={ChevronsRight} disabled={!!busy} onClick={() => void pressAdvance()}>{h.adv}</Button>}
        {!h.live && <Button icon={ChevronsRight} onClick={() => setOpen(true)} className="shrink-0">{t('Sim')}</Button>}
      </div>
      <SimSheet open={open} close={() => setOpen(false)} />
    </div>
  );
}
/** Covers the app while the worker simulates several weeks. */
export function BusyOverlay(): JSX.Element | null {
  const busy = useApp((s) => s.busy);
  const sim = useApp((s) => s.sim);
  const h = useApp((s) => s.head);
  if (!busy) return null;
  return (
    <div role="status" className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-raised pb-[calc(env(safe-area-inset-bottom)+8px)] pt-3">
      <div className="mx-auto flex max-w-[640px] items-center gap-3 px-4">
        <span className={cx('h-5 w-5 animate-spin rounded-full border-[3px] border-line border-t-accent')} aria-hidden />
        <span className="min-w-0 flex-1 text-sm"><b className="block">{busy}</b>{h && sim && <span className="num text-dim">{t('{y} season, record {r}', { y: h.season, r: h.rec })}</span>}</span>
        {sim && <Button small onClick={cancelSim}>{t('Stop')}</Button>}
      </div>
    </div>
  );
}
