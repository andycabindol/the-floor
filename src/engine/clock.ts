import type { Duel, GameState } from "./types";

/**
 * Clock model: each player has a stored remaining time. Only the active player's
 * clock runs, from `runningSince` (which may be in the future during a transition).
 * While paused, time is frozen at `pausedAt`. Nothing else ever drives a clock.
 */
export function remainingMs(duel: Duel, playerId: string, now: number, pausedAt: number | null): number {
  const base = duel.clocks[playerId] ?? 0;
  if (duel.endedAt !== null || playerId !== duel.activeId || duel.runningSince === null) return base;
  const t = pausedAt ?? now;
  return Math.max(0, base - Math.max(0, t - duel.runningSince));
}

/** Server time when the active clock reaches zero, or null when it is not running. */
export function expiresAt(duel: Duel): number | null {
  if (duel.endedAt !== null || duel.runningSince === null) return null;
  return duel.runningSince + (duel.clocks[duel.activeId] ?? 0);
}

export function isClockRunning(state: Pick<GameState, "pausedAt">, duel: Duel, now: number): boolean {
  return state.pausedAt === null && duel.endedAt === null && duel.runningSince !== null && now >= duel.runningSince;
}

/** Whole seconds only, rounded up so "0" appears exactly when time runs out. */
export function formatClock(ms: number): string {
  return String(Math.ceil(Math.max(0, ms) / 1000));
}
