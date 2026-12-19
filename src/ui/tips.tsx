/** Tutorial: one short, dismissible tip per screen during the first season. State lives in the save. */
import { Lightbulb, X } from 'lucide-react';
import { t } from '@/i18n/en';
import { useApp } from '@/store/app';
import { act } from '@/store/use';
import { IconBtn } from './components/base';

export const TIPS: Record<string, [string, string]> = {
  '': ['This is your week', 'Work through the to-do list, then go to the game. The arrows at the top simulate ahead whenever you want.'],
  team: ['Your building', 'The tiles open every part of the team. Tap any player to see his ratings, talk to him, trade or extend him.'],
  depth: ['Who plays', 'Tap one player, then another to swap them. Or hold and drag. "Auto-fill" asks your staff.'],
  game: ['Three ways to play', 'Coach Mode: you call every play. Key Moments: only the big decisions. Quick Sim: just the result.'],
  practice: ['Practice matters', 'Pick a focus for each day. Hard days help more but tire the team.'],
  plan: ['Your game plan', 'The staff has filled it in. Change what you like, the note under each slider tells you what it does.'],
  live: ['You have the headset', 'Pick a play card. The percentage is the chance to get what you need now. "Coordinator" takes over for a while.'],
  league: ['Around the league', 'Standings, stats, other rosters and history live here.'],
  office: ['The front office', 'Money, contracts, trades, draft and staff. Too much? Open Delegation and let the staff handle it.'],
  contracts: ['Keep your core', 'Talks go best early. Listen to what the agent cares about and meet him there.'],
  draft: ['Find the next star', 'Spend scouting points to narrow the ranges, star the players you like and they go on your board.'],
  'free-agents': ['Bargains appear late', 'Prices drop every day of free agency. The interest number shows how many teams are bidding.'],
  camp: ['Spring and summer', 'Choose a focus for the spring program, then follow the position battles in camp.'],
  trades: ['Make a deal', 'Add players and picks on both sides. The bar shows what the other general manager thinks.'],
};
export function Tips({ path }: { path: string }): JSX.Element | null {
  const h = useApp((s) => s.head);
  const tip = TIPS[path];
  if (!h || !tip || h.tut.off || h.tut[`t:${path}`] || h.fired || h.retired || h.season > h.start + 1) return null;
  const done = (): void => void act('tut', `t:${path}`);
  return (
    <div role="note" className="shrink-0 border-t-2 border-accent bg-raised px-3 pb-1 pt-0.5">
      <div className="flex items-start gap-2">
        <Lightbulb size={18} aria-hidden className="mt-3 shrink-0 text-accent2" />
        <p className="min-w-0 flex-1 py-2 text-sm leading-snug"><b>{t(tip[0])}</b>{' '}<span className="text-dim">{t(tip[1])}</span></p>
        <IconBtn icon={X} size={18} label={t('Got it')} onClick={done} />
      </div>
      <button type="button" className="press -mt-1 min-h-[36px] ps-7 text-[0.8rem] font-semibold text-dim underline" onClick={() => void act('tut', 'off')}>{t('Turn off tips')}</button>
    </div>
  );
}
