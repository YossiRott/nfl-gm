/** Setting controls shared by the new-career wizard and the Settings screen. */
import type { Settings } from '@/worker/types';
import { t } from '@/i18n/en';
import { Help, Seg, Toggle } from './base';

export const DIFFS = ['Rookie', 'Pro', 'All-Pro', 'Legend'];
const FREQ = [{ v: 0, label: 'Off' }, { v: 0.5, label: 'Low' }, { v: 1, label: 'Normal' }, { v: 1.5, label: 'High' }];
const Line = ({ label, help, children }: { label: string; help?: string; children: React.ReactNode }): JSX.Element => (
  <div className="py-1.5"><div className="flex min-h-[32px] items-center text-sm font-medium">{label}{help && <Help k={help} className="-my-2" />}</div>{children}</div>
);
export function GameSettings({ s, set, locked }: { s: Settings; set: (x: Partial<Settings>) => void; locked?: boolean }): JSX.Element {
  const tr = (l: { v: number; label: string }[]): { v: number; label: string }[] => l.map((x) => ({ ...x, label: t(x.label) }));
  return (
    <fieldset className="min-w-0">
      {locked && <p className="pb-1 text-sm text-warn">{t('Difficulty, trades, cap and scouting are locked on Legend.')}</p>}
      <div className={locked ? 'pointer-events-none opacity-50' : undefined}>
        <Line label={t('Difficulty')} help="diff"><Seg label={t('Difficulty')} v={s.diff} on={(v) => set({ diff: v as Settings['diff'] })} opts={DIFFS.map((x, i) => ({ v: i, label: t(x) }))} /></Line>
        <Line label={t('Trade partners')} help="trades"><Seg label={t('Trade partners')} v={s.tradeDiff} on={(v) => set({ tradeDiff: v as Settings['tradeDiff'] })} opts={tr([{ v: 0, label: 'Easy' }, { v: 1, label: 'Fair' }, { v: 2, label: 'Tough' }])} /></Line>
        <Toggle label={t('Salary cap')} help="cap" on={s.capOn} set={(v) => set({ capOn: v })} />
        <Toggle label={t('Scouting uncertainty')} help="fog" on={s.fog} set={(v) => set({ fog: v })} />
      </div>
      <Line label={t('Injuries')}><Seg label={t('Injuries')} v={s.injFreq} on={(v) => set({ injFreq: v })} opts={tr(FREQ)} /></Line>
      <Line label={t('Events and drama')}><Seg label={t('Events and drama')} v={s.evFreq} on={(v) => set({ evFreq: v })} opts={tr(FREQ)} /></Line>
      <Line label={t('Game psychology')} help="psych"><Seg label={t('Game psychology')} v={s.psych} on={(v) => set({ psych: v as Settings['psych'] })} opts={tr([{ v: 0, label: 'Off' }, { v: 1, label: 'Realistic' }, { v: 2, label: 'Strong' }])} /></Line>
      <Line label={t('Results')} help="arcade"><Seg label={t('Results')} v={s.arcade ? 1 : 0} on={(v) => set({ arcade: !!v })} opts={tr([{ v: 0, label: 'Realistic' }, { v: 1, label: 'Arcade' }])} /></Line>
      <Toggle label={t('Analytics advisor')} help="advisor" on={s.advisor} set={(v) => set({ advisor: v })} />
    </fieldset>
  );
}
