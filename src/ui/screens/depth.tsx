/** Depth chart: long-press drag and drop, with tap-to-swap as the simple alternative. */
import { useState } from 'react';
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Sparkles, TriangleAlert } from 'lucide-react';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import { act, useView } from '@/store/use';
import type { DepthP } from '@/worker/views';
import type { DepthSlot } from '@/worker/types';
import { go } from '../router';
import { Button, Card, Loading, Note, Pill, Rating, Tabs, cx } from '../components/base';
import { tap } from '../sound';

const SIDES: { v: string; label: string; s: DepthSlot[] }[] = [
  { v: 'o', label: 'Offense', s: ['QB', 'RB', 'FB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT'] },
  { v: 'd', label: 'Defense', s: ['DE', 'DT', 'LB', 'CB', 'NB', 'DB6', 'FS', 'SS', 'GL'] },
  { v: 's', label: 'Special teams', s: ['K', 'P', 'LS', 'KR', 'PR'] },
];
export function DepthChart({ a }: { a: string }): JSX.Element {
  const v = useView('depth');
  const [side, setSide] = useState(a || 'o');
  const [sel, setSel] = useState<{ slot: DepthSlot; id: number } | null>(null);
  if (!v) return <Loading />;
  const l = SIDES.find((x) => x.v === side) ?? SIDES[0];
  const auto = async (): Promise<void> => {
    if ((await act('autoDepth')).ok) useApp.getState().toast(t('Depth chart filled'), 'ok');
  };
  const pick = (slot: DepthSlot, list: DepthP[], id: number): void => {
    tap();
    if (!sel || sel.slot !== slot) return setSel({ slot, id });
    if (sel.id !== id) {
      const ids = list.map((p) => p.id);
      const i = ids.indexOf(sel.id);
      const j = ids.indexOf(id);
      if (i >= 0 && j >= 0) [ids[i], ids[j]] = [ids[j], ids[i]];
      void act('depth', slot, ids);
    }
    setSel(null);
  };
  return (
    <>
      {v.bad.length > 0 && (
        <Card title={t('No healthy starter at: {s}', { s: v.bad.join(', ') })}>
          <p className="mb-3 text-sm text-dim">{t('Use Auto-fill if somebody on the roster can step in, or bring in help.')}</p>
          <div className="grid grid-cols-2 gap-2"><Button kind="main" onClick={() => void act('signNeeds').then((r) => r.ok && useApp.getState().toast(t('Help has arrived'), 'ok'))}>{t('Sign a replacement')}</Button><Button onClick={() => go('free-agents')}>{t('Free agents')}</Button></div>
        </Card>
      )}
      {v.mode === 'staff' && <Note>{t('The staff sets the depth chart every week. Change that under Delegation if you want to decide.')}</Note>}
      <div className="mb-3 flex gap-2"><Button full kind={v.ask ? 'main' : 'soft'} icon={Sparkles} onClick={() => void auto()}>{v.ask ? t('Use the staff suggestion') : t('Auto-fill')}</Button>{v.ask && <Button full onClick={() => void act('confirm', 'depth')}>{t('Keep mine')}</Button>}</div>
      <Tabs v={side} on={(x) => { setSide(x); setSel(null); }} opts={SIDES.map((x) => ({ v: x.v, label: t(x.label) }))} />
      <p className="mb-3 text-sm text-dim">{sel ? t('Now tap the player to swap with.') : t('Tap two players to swap them, or hold the grip and drag.')}</p>
      {l.s.map((s) => {
        const x = v.slots.find((y) => y.slot === s)!;
        return (
          <Card key={s} title={x.name} flush right={x.better ? <span className="pe-2"><Pill tone="info">{t('Staff prefers {n}', { n: x.better })}</Pill></span> : undefined}>
            <SlotList slot={s} n={x.n} list={x.list} sel={sel?.slot === s ? sel.id : null} pick={(id) => pick(s, x.list, id)} />
          </Card>
        );
      })}
      {side !== 's' && <Card title={t('Packages')}>{v.packages.map((p) => <p key={p.name} className="py-1 text-sm"><b>{p.name}</b>{' '}<span className="text-dim">{p.slots.join(', ')}</span></p>)}</Card>}
    </>
  );
}
function SlotList({ slot, n, list, sel, pick }: { slot: DepthSlot; n: number; list: DepthP[]; sel: number | null; pick: (id: number) => void }): JSX.Element {
  const [tmp, setTmp] = useState<{ from: DepthP[]; ids: number[] } | null>(null);
  const sensors = useSensors(useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }), useSensor(MouseSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  // keep the dropped order on screen until the worker answers with the new list
  const cur = tmp && tmp.from === list ? tmp.ids.map((id) => list.find((p) => p.id === id)!).filter(Boolean) : list;
  const [more, setMore] = useState(false);
  const shown = more ? cur : cur.slice(0, Math.max(n + 2, 3));
  const end = ({ active, over }: DragEndEvent): void => {
    if (!over || active.id === over.id) return;
    const ids = arrayMove(cur.map((p) => p.id), cur.findIndex((p) => p.id === active.id), cur.findIndex((p) => p.id === over.id));
    setTmp({ from: list, ids });
    void act('depth', slot, ids);
  };
  if (!list.length) return <p className="px-3.5 pb-3.5 text-sm text-bad">{t('Nobody here. Sign someone or move a player.')}</p>;
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end}>
      <SortableContext items={shown.map((p) => p.id)} strategy={verticalListSortingStrategy}>
        {shown.map((p, i) => <Item key={p.id} p={p} i={i} start={i < n} on={sel === p.id} pick={() => pick(p.id)} />)}
      </SortableContext>
      {cur.length > shown.length && <button type="button" className="press min-h-[44px] w-full border-t border-line/60 text-sm font-semibold text-dim" onClick={() => setMore(true)}>{t('Show {n} more', { n: cur.length - shown.length })}</button>}
    </DndContext>
  );
}
function Item({ p, i, start, on, pick }: { p: DepthP; i: number; start: boolean; on: boolean; pick: () => void }): JSX.Element {
  const s = useSortable({ id: p.id });
  return (
    <div ref={s.setNodeRef} style={{ transform: CSS.Transform.toString(s.transform), transition: s.transition }} className={cx('flex items-center border-t border-line/60', s.isDragging && 'relative z-10 bg-raised shadow-lg shadow-black/40', on && 'bg-raised ring-2 ring-inset ring-accent', !start && !on && 'opacity-80')}>
      <button type="button" onClick={pick} aria-pressed={on} data-depth={p.id} className="press flex min-h-[54px] min-w-0 flex-1 items-center gap-2.5 py-1 ps-3 text-start">
        <span className={cx('num w-5 text-center font-head text-lg font-bold', start ? 'text-accent' : 'text-faint')}>{i + 1}</span><Rating v={p.r} />
        <span className="min-w-0 flex-1"><span className={cx('block truncate text-[0.95rem]', start ? 'font-bold' : 'font-medium')}>{p.name}</span>{p.warn ? <span className={cx('flex items-center gap-1 text-[0.78rem]', p.out ? 'text-bad' : 'text-warn')}><TriangleAlert size={12} aria-hidden />{p.warn}</span> : <span className="text-[0.78rem] text-dim">{start ? t('{p}, starter', { p: p.pos }) : p.pos}</span>}</span>
      </button>
      <button type="button" onClick={() => go(`player/${p.id}`)} className="press min-h-[44px] px-2 text-[0.8rem] font-semibold text-dim underline">{t('Profile')}</button>
      <button type="button" aria-label={t('Drag {n}', { n: p.name })} {...s.attributes} {...s.listeners} className="grid h-12 w-11 touch-none place-items-center text-faint"><GripVertical size={20} aria-hidden /></button>
    </div>
  );
}
