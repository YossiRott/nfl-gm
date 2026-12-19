/** Versioned save schema. Add a step for every change of SCHEMA; steps run in order when an old save is opened. */
import type { League } from '../engine/types';
import { SCHEMA } from '../engine/league/create';
import { t } from '../i18n/en';

type Step = (lg: League) => void;
/** MIGRATIONS[n] upgrades a save from version n to n + 1. */
export const MIGRATIONS: Record<number, Step> = {
  0: (lg) => {
    // saves from before version 1 had no tutorial state and no business data
    lg.tut ??= {};
    lg.flags ??= {};
    lg.evLog ??= {};
  },
};
export function migrate(raw: unknown): League {
  const lg = raw as League;
  if (!lg || typeof lg !== 'object' || !Array.isArray(lg.players) || !Array.isArray(lg.teams) || lg.teams.length !== 32 || !lg.coach) throw new Error(t('This file is not an NFL GM save.'));
  lg.v ??= 0;
  if (lg.v > SCHEMA) throw new Error(t('This save was made with a newer version of the game. Update the app first.'));
  while (lg.v < SCHEMA) {
    MIGRATIONS[lg.v]?.(lg);
    lg.v++;
  }
  return lg;
}
