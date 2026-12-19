/** Delegation, saves and settings. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, FolderOpen, LogOut, Save, Trash2, Upload } from 'lucide-react';
import { t } from '@/i18n/en';
import { confirm, useApp, type Prefs } from '@/store/app';
import { act } from '@/store/use';
import { exportSave, importSave, leave, listSaves, open, remove, saveAs } from '@/store/careers';
import type { SaveMeta } from '@/db/saves';
import type { DelegKey, DelegMode } from '@/worker/types';
import { go } from '../router';
import { ago, mb } from '../format';
import { Button, Card, Empty, KV, Loading, Seg, Toggle } from '../components/base';
import { OfflineBadge } from '../components/offline';
import { GameSettings } from '../components/settings';
import { TeamBadge } from '../components/sport';
import { checkOffline, storageInfo, usePwa } from '../pwa';
import raw from '@/data/teams.json';

const AREAS: [DelegKey, string, string][] = [
  ['depth', 'Depth chart', 'Who starts, every week'], ['practice', 'Practice plan', 'Focus and intensity of each day'], ['plan', 'Game plan', 'Run share, blitzes, tempo'], ['calls', 'Play calling', 'Who calls plays when you open Coach Mode'],
  ['medical', 'Injuries', 'Surgery, playing hurt, injured reserve'], ['resign', 'Re-signing players', 'Contracts that end in spring'], ['ps', 'Practice squad', 'Filling the 16 spots'], ['inactives', 'Inactive list', 'Who sits on game day'],
  ['scouting', 'Scouting', 'Spending the scouting points'], ['draft', 'Draft picks', 'Who you select'], ['cuts', 'Roster cuts', 'Getting down to 53 and staying under the cap'],
];
export function Delegation(): JSX.Element {
  const d = useApp((s) => s.head?.deleg);
  if (!d) return <Loading />;
  return (
    <>
      <Card title={t('Presets')}>
        <div className="grid grid-cols-3 gap-2"><Button small onClick={() => void act('delegPreset', 'recommended')}>{t('Balanced')}</Button><Button small onClick={() => void act('delegPreset', 'all')}>{t('Staff does it')}</Button><Button small onClick={() => void act('delegPreset', 'none')}>{t('I do it all')}</Button></div>
      </Card>
      <Card>
        {AREAS.map(([k, n, s]) => (
          <div key={k} className="border-t border-line/60 py-3 first:border-0 first:pt-0"><b className="block text-[0.95rem]">{t(n)}</b><p className="mb-2 text-sm text-dim">{t(s)}</p>
            <Seg<DelegMode> label={t(n)} v={d[k]} on={(m) => void act('deleg', k, m)} opts={[{ v: 'me', label: t('I do it') }, { v: 'ask', label: t('Staff suggests') }, { v: 'staff', label: t('Staff decides') }]} /></div>
        ))}
      </Card>
    </>
  );
}

export function Saves(): JSX.Element {
  const [l, setL] = useState<SaveMeta[] | null>(null);
  const head = useApp((s) => s.head);
  const saved = useApp((s) => s.saved);
  const file = useRef<HTMLInputElement>(null);
  const load = useCallback(() => void listSaves().then(setL).catch(() => setL([])), []);
  useEffect(load, [load, saved]);
  const openIt = async (s: SaveMeta): Promise<void> => {
    if (head && s.key !== head.id && s.lid === head.id && !(await confirm({ title: t('Go back to this save?'), text: t('Your current progress in this career is replaced the next time the game saves.'), yes: t('Load') }))) return;
    await open(s.key);
  };
  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-2">
        {head && <Button kind="main" icon={Save} onClick={() => void saveAs(t('{t}, {y} {w}', { t: head.teams[head.user].name, y: head.season, w: head.sub || head.phaseName })).then(load)}>{t('Save a copy')}</Button>}
        {head && <Button icon={Download} onClick={() => void exportSave()}>{t('Export save')}</Button>}
        <Button icon={Upload} onClick={() => file.current?.click()} className={head ? 'col-span-2' : 'col-span-2'}>{t('Import save')}</Button>
        <input ref={file} type="file" accept=".json,application/json" className="hidden" data-testid="import" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importSave(f); }} />
      </div>
      <p className="mb-3 text-sm text-dim">{t('The game saves by itself after every decision. Export a file now and then: iOS can clear website data when storage runs low.')}</p>
      {!l ? <Loading rows={2} /> : !l.length ? <Empty icon={FolderOpen} title={t('No saved careers')} text={t('Start a new career or import a save file.')} /> : (
        <Card flush>
          {l.map((s) => (
            <div key={s.key} className="flex items-center gap-1 border-t border-line/60 pe-1 first:border-0">
              <button type="button" onClick={() => void openIt(s)} className="press flex min-h-[68px] min-w-0 flex-1 items-center gap-3 py-2 ps-3 text-start">
                <TeamBadge t={{ ...raw.teams.find((x) => x.abbr === s.abbr)!, tid: s.tid, conf: 0, w: 0, l: 0, t: 0 }} size={38} />
                <span className="min-w-0 flex-1 leading-tight"><b className="block truncate text-[0.95rem]">{s.kind === 'auto' ? s.team : s.name}</b><span className="block truncate text-sm text-dim">{t('{c}, {y}, {r}', { c: s.coach, y: s.season, r: s.rec })}</span><span className="num block text-[0.76rem] text-faint">{s.kind === 'auto' ? (s.key === head?.id ? t('Open now, saved {a}', { a: ago(s.at) }) : t('Autosave, {a}', { a: ago(s.at) })) : t('Copy, {a}', { a: ago(s.at) })}{`, ${mb(s.size)}`}</span></span>
              </button>
              <button type="button" aria-label={t('Export {n}', { n: s.team })} onClick={() => void exportSave(s.key)} className="press grid h-11 w-11 place-items-center text-dim"><Download size={18} aria-hidden /></button>
              <button type="button" aria-label={t('Delete {n}', { n: s.team })} onClick={() => void confirm({ title: t('Delete this save?'), text: t('{t}, {y}. This cannot be undone.', { t: s.team, y: s.season }), yes: t('Delete'), danger: true }).then((y) => { if (y) void remove(s.key).then(setL); })} className="press grid h-11 w-11 place-items-center text-dim"><Trash2 size={18} aria-hidden /></button>
            </div>
          ))}
        </Card>
      )}
      {head && <Button full icon={LogOut} onClick={() => void leave()}>{t('Exit to start screen')}</Button>}
    </>
  );
}

export function SettingsScreen(): JSX.Element {
  const p = useApp((s) => s.prefs);
  const pref = useApp((s) => s.pref);
  const head = useApp((s) => s.head);
  const pwa = usePwa();
  useEffect(() => {
    void storageInfo();
    void checkOffline();
  }, []);
  return (
    <>
      <Card title={t('Offline and storage')}>
        <OfflineBadge full />
        <div className="mt-2"><KV k={t('Storage used')} v={pwa.quota ? t('{a} of {b}', { a: mb(pwa.used), b: mb(pwa.quota) }) : t('Unknown')} /><KV k={t('Protected storage')} v={pwa.persisted === null ? t('Unknown') : pwa.persisted ? t('Yes') : t('Not granted')} /></div>
        {pwa.persisted === false && <p className="text-sm text-dim">{t('The browser may clear data when the phone runs out of space. Add the game to the Home Screen and export a backup.')}</p>}
        <Button full className="mt-3" onClick={() => go('saves')}>{t('Saves and backup')}</Button>
      </Card>
      <Card title={t('Display')}>
        <p className="py-1.5 text-sm font-medium">{t('Theme')}</p><Seg<Prefs['theme']> label={t('Theme')} v={p.theme} on={(theme) => pref({ theme })} opts={[{ v: 'dark', label: t('Dark') }, { v: 'light', label: t('Light') }]} />
        <p className="pb-1.5 pt-3 text-sm font-medium">{t('Text size')}</p><Seg label={t('Text size')} v={p.scale} on={(scale) => pref({ scale: scale as Prefs['scale'] })} opts={[{ v: 1, label: t('Normal') }, { v: 1.1, label: t('Large') }, { v: 1.2, label: t('Larger') }]} />
        <p className="pb-1.5 pt-3 text-sm font-medium">{t('Game speed')}</p><Seg label={t('Game speed')} v={p.speed} on={(speed) => pref({ speed: speed as Prefs['speed'] })} opts={[{ v: 0, label: t('Slow') }, { v: 1, label: t('Normal') }, { v: 2, label: t('Instant') }]} />
        <div className="pt-2">
          <Toggle label={t('Battery saver')} sub={t('No animations')} on={p.battery} set={(battery) => pref({ battery })} />
          <Toggle label={t('Sounds')} on={p.sound} set={(sound) => pref({ sound })} />
          <Toggle label={t('Draft clock')} sub={t('Two minutes per pick, then the staff decides')} on={p.clock} set={(clock) => pref({ clock })} />
        </div>
      </Card>
      {head && <Card title={t('This career')}><GameSettings s={head.set} locked={head.set.diff === 3} set={(x) => void act('settings', x)} /><Toggle label={t('Tips')} on={!head.tut.off} set={(v) => void act('tut', 'off', !v)} /><Button full className="mt-2" onClick={() => go('delegation')}>{t('Delegation')}</Button></Card>}
      <Card title={t('About')}>
        <p className="text-sm text-dim">{t('Unofficial fan project. Not affiliated with the NFL or NFLPA. Player data comes from the open nflverse project. Ratings are derived from public statistics.')}</p>
        <KV k={t('Version')} v={__BUILD_TIME__.slice(0, 16).replace('T', ' ')} />
      </Card>
    </>
  );
}
