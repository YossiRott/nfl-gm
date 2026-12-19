import { CloudDownload, ShieldCheck, TriangleAlert } from 'lucide-react';
import { t } from '@/i18n/en';
import { downloadAll, usePwa } from '../pwa';
import { Button } from './base';

/** "Ready for offline" indicator used on the start screen and in Settings. */
export function OfflineBadge({ full }: { full?: boolean }): JSX.Element {
  const p = usePwa();
  if (p.off === 'ready') return <p data-testid="offline-ready" className="flex items-center gap-2 text-sm font-semibold text-good"><ShieldCheck size={18} aria-hidden />{t('Ready for offline')}{full && <span className="num font-normal text-dim">{t('{n} files stored', { n: p.total })}</span>}</p>;
  if (p.off === 'checking' || p.off === 'loading') return <p className="flex items-center gap-2 text-sm text-dim"><CloudDownload size={18} aria-hidden />{p.total ? t('Downloading for offline use: {a} of {b}', { a: p.have, b: p.total }) : t('Preparing offline use')}</p>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium text-warn"><TriangleAlert size={18} aria-hidden className="shrink-0" />{p.off === 'unsupported' ? t('This browser cannot store the game for offline use. Open it in Safari over HTTPS.') : t('Not ready for offline yet')}</p>
      {p.off === 'missing' && <Button small onClick={() => void downloadAll()}>{t('Download everything now')}</Button>}
    </div>
  );
}
