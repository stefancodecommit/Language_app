/**
 * Level-up suggestion (T109; FR-023, data-model.md "Level suggestion"): the next level when the
 * last 5 completed sessions at the current level average at least 80%. The learner decides.
 */
import { LEVELS, levelIndex, type Level } from '@langapp/shared';

export const LEVEL_UP_SESSIONS = 5;
export const LEVEL_UP_AVERAGE = 80;

/** `recentOveralls`: overall scores at `level`, most recent first. */
export function levelUpSuggestion(level: Level, recentOveralls: number[]): Level | null {
  const next = LEVELS[levelIndex(level) + 1];
  if (!next) return null;
  const last = recentOveralls.slice(0, LEVEL_UP_SESSIONS);
  if (last.length < LEVEL_UP_SESSIONS) return null;
  const mean = last.reduce((a, b) => a + b, 0) / last.length;
  return mean >= LEVEL_UP_AVERAGE ? next : null;
}
