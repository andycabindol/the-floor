import { withUniqueColors } from "./colors";
import type { GameState, PublicState } from "./types";

/** Strips everything the audience must not see (answers and alternates). */
export function toPublicState(s: GameState): PublicState {
  const { recentCommandIds: _ignored, proposedCategory: _proposed, duel, ...base } = s;
  const rest = { ...base, players: withUniqueColors(base.players) };
  void _ignored;
  void _proposed;
  if (!duel) return { ...rest, duel: null };
  const { pool, current, ...d } = duel;
  const broken = new Set(duel.brokenQuestionIds);
  return {
    ...rest,
    duel: {
      ...d,
      current: current ? { id: current.id, imageUrl: current.imageUrl, credit: current.credit } : null,
      preload: pool.filter((q) => !broken.has(q.id)).map((q) => ({ id: q.id, url: q.imageUrl })),
    },
  };
}
