import { expiresAt, remainingMs } from "./clock";
import { nextColor, withUniqueColors } from "./colors";
import { type Command, type CommandContext, CommandError, type CategoryContent } from "./commands";
import { DEFAULT_SETTINGS, MAX_PLAYERS, introPlan, MIN_PLAYERS, MIN_QUESTIONS_PER_DUEL, timings } from "./defaults";
import {
  areNeighbors,
  buildGrid,
  captureOrder,
  cellsOf,
  gridDimensions,
  livingPlayers,
  neighborIds,
} from "./grid";
import { type Rng, pick, shuffle } from "./random";
import type { CategoryRef, CategorySpin, Duel, GameSettings, GameState, Player, QuestionRef, SoundName, Stage } from "./types";

export type EngineEvent = {
  type: string;
  at: number;
  duelId?: string | null;
  playerId?: string | null;
  data?: Record<string, unknown>;
};

export type ApplyResult = { state: GameState; events: EngineEvent[] };

const DUEL_STAGES: Stage[] = ["DUEL_INTRO", "DUEL_ACTIVE", "DUEL_PAUSED", "DUEL_RESULT"];
const MAX_CUES = 16;

class Tx {
  events: EngineEvent[] = [];
  constructor(
    public s: GameState,
    public now: number,
    public rng: Rng,
  ) {}

  log(type: string, data?: Record<string, unknown>, at = this.now, playerId: string | null = null) {
    this.events.push({ type, at, duelId: this.s.duel?.id ?? null, playerId, data });
  }

  cue(sound: SoundName, at = this.now) {
    this.s.cues = [...this.s.cues, { id: this.rng.id("c"), sound, at }].slice(-MAX_CUES);
  }

  stage(stage: Stage, at = this.now) {
    this.s.stage = stage;
    this.s.stageStartedAt = at;
    this.s.autoAdvanceAt = null;
  }

  note(text: string) {
    this.s.lastAction = text;
  }
}

function need(s: GameState, ...stages: Stage[]) {
  if (!stages.includes(s.stage)) {
    throw new CommandError(`Not available during ${s.stage.replace(/_/g, " ").toLowerCase()}.`, "stale");
  }
}

function player(s: GameState, id: string | null | undefined): Player {
  const p = s.players.find((x) => x.id === id);
  if (!p) throw new CommandError("Unknown player.");
  return p;
}

function nameOf(s: GameState, id: string | null | undefined) {
  return s.players.find((p) => p.id === id)?.name ?? "Unknown";
}

function cleanName(name: unknown): string {
  const n = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 24);
  if (!n) throw new CommandError("Enter a name.");
  return n;
}

/** Shifts every scheduled timestamp by `delta` ms (used by resume and undo). */
export function shiftTimes(s: GameState, delta: number) {
  if (!delta) return;
  const sh = (v: number | null) => (v === null ? null : v + delta);
  s.stageStartedAt += delta;
  s.autoAdvanceAt = sh(s.autoAdvanceAt);
  if (s.randomizer) s.randomizer.startedAt += delta;
  if (s.lastCapture) s.lastCapture.at += delta;
  if (s.victoryStartedAt !== null) s.victoryStartedAt += delta;
  const d = s.duel;
  if (d) {
    d.runningSince = sh(d.runningSince);
    d.revealAt = sh(d.revealAt);
    if (d.categorySpin) d.categorySpin = { ...d.categorySpin, startedAt: d.categorySpin.startedAt + delta };
    d.startsAt = sh(d.startsAt);
    d.countdownStartedAt = sh(d.countdownStartedAt);
    if (d.endedAt !== null) d.endedAt += delta;
    if (d.lastResult) d.lastResult = { ...d.lastResult, at: d.lastResult.at + delta };
  }
}

// ---------------------------------------------------------------------------
// Randomizer
// ---------------------------------------------------------------------------

export function eligibleChallengers(s: GameState): string[] {
  if (!s.grid) return [];
  const grid = s.grid;
  const living = livingPlayers(s.players).filter((p) => neighborIds(grid, s.players, p.id).length > 0);
  if (s.settings.randomizerMode === "unplayed-first") {
    const fresh = living.filter((p) => p.duelsPlayed === 0);
    if (fresh.length) return fresh.map((p) => p.id);
  }
  return living.map((p) => p.id);
}

/**
 * A "low frame rate" shuffle: the displayed item changes in discrete jumps that start quick
 * and slow down, ending exactly on `selected`.
 */
function spinSchedule(ids: string[], selected: string, durationMs: number, rng: Rng, minGap: number, spread: number) {
  const gaps: number[] = [];
  let total = 0;
  for (let k = 0; total < durationMs; k++) {
    const p = Math.min(1, total / durationMs);
    const gap = minGap + spread * Math.pow(p, 2.2);
    gaps.push(gap);
    total += gap;
  }
  const scale = durationMs / total;
  const frames: { id: string; at: number }[] = [];
  let at = 0;
  let prev = "";
  for (let i = 0; i < gaps.length; i++) {
    const last = i === gaps.length - 1;
    let id = last ? selected : pick(ids, rng);
    if (!last && ids.length > 1) {
      while (id === prev) id = pick(ids, rng);
      if (i === gaps.length - 2 && id === selected) id = ids.find((e) => e !== selected) ?? id;
    }
    frames.push({ id, at: Math.round(at) });
    prev = id;
    at += gaps[i] * scale;
  }
  return frames;
}

function randomizerFrames(eligible: string[], selectedId: string, durationMs: number, rng: Rng) {
  return spinSchedule(eligible, selectedId, durationMs, rng, 140, 420).map((f) => ({ playerId: f.id, at: f.at }));
}

/** Chooses the category for a random duel, uniformly across everything playable. */
export function pickRandomCategory(categories: CategoryRef[], rng: Rng): CategoryRef | null {
  return categories.length ? categories[rng.int(categories.length)] : null;
}

/** Picks the random-mode category the host will be shown before the duel (never the one to avoid). */
function proposeCategory(tx: Tx, ctx: CommandContext, avoid?: string | null) {
  const list = ctx.categories ?? [];
  const options = list.length > 1 ? list.filter((c) => c.id !== avoid) : list;
  const chosen = pickRandomCategory(options, tx.rng);
  if (!chosen) throw new CommandError("No category has enough images to play. Check the question library.");
  tx.s.proposedCategory = chosen;
}

function buildCategorySpin(s: GameState, categories: CategoryRef[], selected: CategoryRef, rng: Rng, now: number): CategorySpin {
  const t = timings(s.settings.animationSpeed);
  // Some groups (Filipino) are never shown while shuffling, but can still be the result.
  const shown = categories.filter((c) => c.group !== "filipino");
  const pool = shown.length ? shown : categories;
  const names = new Map(categories.map((c) => [c.id, c.name]));
  // Tighter gaps than the challenger randomizer so the category cycle reads as a smooth scroll, not stop-motion.
  const frames = spinSchedule(pool.map((c) => c.id), selected.id, t.categorySpinMs, rng, 70, 260).map((f) => ({
    categoryId: f.id,
    name: names.get(f.id) ?? selected.name,
    at: f.at,
  }));
  // The selected category may be outside `pool`; make sure the last frame is exactly the pick.
  frames[frames.length - 1] = { categoryId: selected.id, name: selected.name, at: frames[frames.length - 1].at };
  return { startedAt: now + t.categorySpinDelayMs, durationMs: t.categorySpinMs, frames };
}

function spinRandomizer(tx: Tx, avoid?: string | null) {
  const s = tx.s;
  const eligible = eligibleChallengers(s);
  if (!eligible.length) throw new CommandError("No player has an opponent to challenge.");
  // Rerolls skip the previous challenger when anyone else is available (same idea as category reroll).
  const pool = avoid && eligible.length > 1 ? eligible.filter((id) => id !== avoid) : eligible;
  const selectedId = pool[tx.rng.int(pool.length)];
  const t = timings(s.settings.animationSpeed);
  s.randomizer = {
    selectedId,
    eligibleIds: eligible,
    frames: randomizerFrames(eligible, selectedId, t.randomizerMs, tx.rng),
    startedAt: tx.now,
    durationMs: t.randomizerMs,
  };
  s.challengerId = null;
  s.opponentId = null;
  s.opponentConfirmed = false;
  s.duel = null;
  tx.stage("RANDOMIZER");
  s.autoAdvanceAt = tx.now + t.randomizerMs;
  tx.cue("randomizerSpin");
  tx.log("randomizer", { selectedId, eligible }, tx.now, selectedId);
  tx.note("Randomizer is spinning");
}

function finishRandomizer(tx: Tx, at: number) {
  const s = tx.s;
  if (!s.randomizer) return;
  s.challengerId = s.randomizer.selectedId;
  tx.stage("CHALLENGER_SELECTED", at);
  tx.cue("randomizerSelect", at);
  tx.note(`${nameOf(s, s.challengerId)} was selected`);
}

// ---------------------------------------------------------------------------
// Duels
// ---------------------------------------------------------------------------

function buildPool(s: GameState, content: CategoryContent, rng: Rng): QuestionRef[] {
  const allowed = (q: QuestionRef) => {
    if (s.settings.difficulty === "easy") return q.difficulty === "easy";
    if (s.settings.difficulty === "medium") return q.difficulty !== "hard";
    return true;
  };
  let qs = content.questions.filter(allowed);
  if (qs.length < MIN_QUESTIONS_PER_DUEL) qs = content.questions;
  const used = new Set(s.usedQuestionIds);
  const fresh = shuffle(qs.filter((q) => !used.has(q.id)), rng);
  const seen = shuffle(qs.filter((q) => used.has(q.id)), rng);
  return [...fresh, ...seen].slice(0, 120);
}

function createDuel(tx: Tx, content: CategoryContent | null | undefined, spin: CategorySpin | null = null) {
  const s = tx.s;
  if (!content) throw new CommandError("Choose a category first.");
  if (!s.challengerId || !s.opponentId) throw new CommandError("Choose both contestants first.");
  const pool = buildPool(s, content, tx.rng);
  if (pool.length < MIN_QUESTIONS_PER_DUEL) {
    throw new CommandError(`${content.category.name} needs at least ${MIN_QUESTIONS_PER_DUEL} playable questions.`);
  }
  const start = s.settings.startingTimeMs;
  const left = s.challengerId;
  const right = s.opponentId;
  s.duelCount += 1;
  s.proposedCategory = null;
  const duel: Duel = {
    id: tx.rng.id("d"),
    number: s.duelCount,
    challengerId: left,
    defenderId: right,
    sides: [left, right],
    category: content.category,
    clocks: { [left]: start, [right]: start },
    activeId: left,
    runningSince: null,
    turnSeq: 0,
    pool,
    cursor: 1,
    current: pool[0],
    revealAt: null,
    lastResult: null,
    countdownStartedAt: null,
    startsAt: null,
    endedAt: null,
    winnerId: null,
    loserId: null,
    endReason: null,
    usedQuestionIds: [pool[0].id],
    brokenQuestionIds: [],
    counts: { [left]: { correct: 0, pass: 0 }, [right]: { correct: 0, pass: 0 } },
    categorySpin: spin,
  };
  s.duel = duel;
  s.opponentConfirmed = true;
  tx.stage("DUEL_INTRO");
  tx.cue("whoosh");
  tx.log("duelCreated", { category: content.category.id, left, right, pool: pool.length });
  tx.note(`${nameOf(s, left)} vs ${nameOf(s, right)} — ${content.category.name}`);
}

function advanceQuestion(duel: Duel, rng: Rng): QuestionRef {
  const broken = new Set(duel.brokenQuestionIds);
  const used = new Set(duel.usedQuestionIds);
  while (duel.cursor < duel.pool.length) {
    const q = duel.pool[duel.cursor++];
    if (!broken.has(q.id) && !used.has(q.id)) {
      duel.usedQuestionIds.push(q.id);
      return q;
    }
  }
  // Every image has been shown: reshuffle, keeping the current image out of the next slot.
  const playable = duel.pool.filter((q) => !broken.has(q.id) && q.id !== duel.current?.id);
  if (!playable.length) throw new CommandError("This category has run out of working images.");
  const reshuffled = shuffle(playable, rng);
  duel.pool = [...duel.pool.slice(0, duel.cursor), ...reshuffled];
  const q = duel.pool[duel.cursor++];
  duel.usedQuestionIds = [q.id];
  return q;
}

function requireLiveDuel(tx: Tx, turnSeq?: number): Duel {
  const s = tx.s;
  need(s, "DUEL_ACTIVE");
  const d = s.duel;
  if (!d || d.endedAt !== null) throw new CommandError("The duel is over.", "stale");
  if (s.pausedAt !== null) throw new CommandError("The duel is paused.", "stale");
  if (turnSeq !== undefined && turnSeq !== d.turnSeq) throw new CommandError("That answer was already recorded.", "stale");
  return d;
}

function endDuel(tx: Tx, winnerId: string, at: number, reason: "timeout" | "override") {
  const s = tx.s;
  const d = s.duel!;
  const loserId = d.sides.find((id) => id !== winnerId)!;
  for (const id of d.sides) d.clocks[id] = remainingMs(d, id, at, null);
  if (reason === "timeout") d.clocks[loserId] = 0;
  d.endedAt = at;
  d.winnerId = winnerId;
  d.loserId = loserId;
  d.endReason = reason;
  s.pausedAt = null;
  s.stageBeforePause = null;
  tx.stage("DUEL_RESULT", at);
  s.autoAdvanceAt = at + timings(s.settings.animationSpeed).resultHoldMs;
  tx.cue("timeExpired", at);
  tx.log("duelEnded", { winnerId, loserId, reason }, at, winnerId);
  tx.note(`${nameOf(s, winnerId)} wins the duel`);
}

function startCategorySpin(tx: Tx, ctx: CommandContext) {
  const content = ctx.content;
  const categories = ctx.categories ?? [];
  if (!content || content.category.id !== tx.s.proposedCategory?.id) throw new CommandError("No category is available to pick from.");
  const selected = categories.find((c) => c.id === content.category.id) ?? content.category;
  const spin = buildCategorySpin(tx.s, categories.length ? categories : [selected], selected, tx.rng, tx.now);
  createDuel(tx, content, spin);
  tx.cue("randomizerSpin");
  tx.cue("randomizerSelect", spin.startedAt + spin.durationMs);
  tx.note(`Category: ${content.category.name}`);
}

function transferTerritory(tx: Tx, at: number) {
  const s = tx.s;
  const d = s.duel;
  if (!d || !s.grid || !d.winnerId || !d.loserId) return;
  const winner = player(s, d.winnerId);
  const loser = player(s, d.loserId);
  const order = captureOrder(s.grid, loser.id, winner.id);
  for (const idx of order) s.grid.cells[idx].ownerId = winner.id;
  loser.eliminated = true;
  loser.eliminatedAt = at;
  loser.eliminatedBy = winner.id;
  loser.streak = 0;
  loser.duelsPlayed += 1;
  winner.duelsPlayed += 1;
  winner.duelsWon += 1;
  winner.streak += 1;
  winner.bestStreak = Math.max(winner.bestStreak, winner.streak);
  s.usedQuestionIds = [...new Set([...s.usedQuestionIds, ...d.usedQuestionIds])];
  s.lastCapture = { winnerId: winner.id, loserId: loser.id, cells: order, at };
  s.history.push({
    duelId: d.id,
    number: d.number,
    categoryName: d.category.name,
    winnerId: winner.id,
    loserId: loser.id,
    cellsCaptured: order.length,
    at,
    reason: d.endReason ?? "timeout",
  });
  tx.stage("TERRITORY_TRANSFER", at);
  const t = timings(s.settings.animationSpeed);
  s.autoAdvanceAt = at + t.transferBaseMs + t.transferPerCellMs * order.length;
  tx.cue("capture", at);
  tx.log("territoryTransferred", { winnerId: winner.id, loserId: loser.id, cells: order }, at, winner.id);
  tx.note(`${winner.name} captured ${order.length} ${order.length === 1 ? "tile" : "tiles"} from ${loser.name}`);
}

function afterTransfer(tx: Tx, at: number) {
  const s = tx.s;
  const winnerId = s.lastCapture?.winnerId ?? null;
  const living = livingPlayers(s.players);
  if (living.length <= 1) {
    s.championId = living[0]?.id ?? winnerId;
    s.endedAt = at;
    s.victoryStartedAt = at;
    s.gameOverView = "victory";
    s.challengerId = null;
    s.opponentId = null;
    tx.stage("GAME_OVER", at);
    tx.cue("victory", at);
    tx.log("gameOver", { championId: s.championId }, at, s.championId);
    tx.note(`${nameOf(s, s.championId)} is the Floor champion`);
    return;
  }
  if (winnerId && s.grid && neighborIds(s.grid, s.players, winnerId).length > 0) {
    s.challengerId = winnerId;
    s.opponentId = null;
    s.opponentConfirmed = false;
    tx.stage("WINNER_DECISION", at);
    tx.note(`${nameOf(s, winnerId)}: keep playing or return to the floor?`);
  } else {
    if (winnerId) player(s, winnerId).streak = 0;
    toGrid(tx, at);
  }
}

function toGrid(tx: Tx, at = tx.now) {
  const s = tx.s;
  s.challengerId = null;
  s.opponentId = null;
  s.opponentConfirmed = false;
  s.randomizer = null;
  s.duel = null;
  s.pausedAt = null;
  s.stageBeforePause = null;
  tx.stage("GRID_IDLE", at);
}

// ---------------------------------------------------------------------------
// Settle: applies every time-based transition that is due, in time order.
// ---------------------------------------------------------------------------

function settleTx(tx: Tx, now: number) {
  const s = tx.s;
  for (let guard = 0; guard < 25; guard++) {
    if (s.pausedAt !== null) return;
    const d = s.duel;
    const exp = d && (s.stage === "DUEL_ACTIVE" || s.stage === "DUEL_INTRO") ? expiresAt(d) : null;
    const auto = s.autoAdvanceAt;
    const dueExp = exp !== null && exp <= now ? exp : null;
    const dueAuto = auto !== null && auto <= now ? auto : null;
    if (dueExp === null && dueAuto === null) return;

    if (dueAuto !== null && (dueExp === null || dueAuto <= dueExp)) {
      s.autoAdvanceAt = null;
      switch (s.stage) {
        case "GAME_INTRO":
          tx.stage("GRID_IDLE", dueAuto);
          tx.note("The floor is ready");
          break;
        case "RANDOMIZER":
          finishRandomizer(tx, dueAuto);
          break;
        case "DUEL_INTRO":
          tx.stage("DUEL_ACTIVE", dueAuto);
          tx.log("duelStarted", {}, dueAuto, d?.activeId ?? null);
          tx.note("Duel in progress");
          break;
        case "DUEL_RESULT":
          transferTerritory(tx, dueAuto);
          break;
        case "TERRITORY_TRANSFER":
          afterTransfer(tx, dueAuto);
          break;
        default:
          break;
      }
    } else if (dueExp !== null && d) {
      endDuel(tx, d.sides.find((id) => id !== d.activeId)!, dueExp, "timeout");
    }
  }
}

export function settle(state: GameState, now: number, rng: Rng): ApplyResult {
  const tx = new Tx(structuredClone(state), now, rng);
  tx.s.players = withUniqueColors(tx.s.players);
  settleTx(tx, now);
  return { state: tx.s, events: tx.events };
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

function sanitizeSettings(current: GameSettings, patch: Partial<GameSettings>): GameSettings {
  const next = { ...current };
  const num = (v: unknown, min: number, max: number) => {
    const n = Number(v);
    if (!Number.isFinite(n)) throw new CommandError("Invalid number.");
    return Math.min(max, Math.max(min, n));
  };
  if (patch.startingTimeMs !== undefined) next.startingTimeMs = Math.round(num(patch.startingTimeMs, 5_000, 120_000));
  if (patch.passPenaltyMs !== undefined) next.passPenaltyMs = Math.round(num(patch.passPenaltyMs, 0, 15_000));
  if (patch.correctTransitionMs !== undefined) next.correctTransitionMs = Math.round(num(patch.correctTransitionMs, 0, 2_000));
  if (patch.sfxVolume !== undefined) next.sfxVolume = num(patch.sfxVolume, 0, 1);
  if (patch.musicVolume !== undefined) next.musicVolume = num(patch.musicVolume, 0, 1);
  if (patch.soundEnabled !== undefined) next.soundEnabled = !!patch.soundEnabled;
  if (patch.difficulty && ["easy", "medium", "mixed"].includes(patch.difficulty)) next.difficulty = patch.difficulty;
  if (patch.positions && ["random", "manual"].includes(patch.positions)) next.positions = patch.positions;
  if (patch.animationSpeed && ["normal", "fast"].includes(patch.animationSpeed)) next.animationSpeed = patch.animationSpeed;
  if (patch.randomizerMode && ["uniform", "unplayed-first"].includes(patch.randomizerMode)) next.randomizerMode = patch.randomizerMode;
  if (patch.categoryMode && ["random", "host-choice", "assigned"].includes(patch.categoryMode)) next.categoryMode = patch.categoryMode;
  if (patch.categoryIds !== undefined) next.categoryIds = (patch.categoryIds ?? []).map(String).slice(0, 200);
  return next;
}

function gridSizeFor(s: GameState) {
  const n = s.players.length;
  // The floor size is always automatic, chosen from the number of players.
  return gridDimensions(n);
}

function assignCategories(s: GameState, categories: { id: string }[] | undefined, rng: Rng, onlyMissing: boolean) {
  if (!categories?.length) return;
  const ids = categories.map((c) => c.id);
  let bag: string[] = [];
  for (const p of s.players) {
    if (onlyMissing && p.assignedCategoryId && ids.includes(p.assignedCategoryId)) continue;
    if (!bag.length) bag = shuffle(ids, rng);
    p.assignedCategoryId = bag.pop()!;
  }
}

function resetPlayersForNewGame(s: GameState) {
  for (const p of s.players) {
    p.eliminated = false;
    p.eliminatedAt = null;
    p.eliminatedBy = null;
    p.duelsWon = 0;
    p.duelsPlayed = 0;
    p.streak = 0;
    p.bestStreak = 0;
  }
  s.grid = null;
  s.challengerId = null;
  s.opponentId = null;
  s.opponentConfirmed = false;
  s.randomizer = null;
  s.duel = null;
  s.duelCount = 0;
  s.lastCapture = null;
  s.history = [];
  s.pausedAt = null;
  s.stageBeforePause = null;
  s.startedAt = null;
  s.endedAt = null;
  s.championId = null;
  s.victoryStartedAt = null;
  s.gameOverView = "victory";
}

function applyTx(tx: Tx, cmd: Command, ctx: CommandContext) {
  const s = tx.s;
  const now = tx.now;
  switch (cmd.type) {
    case "tick":
      return;

    case "addPlayer": {
      need(s, "LOBBY", "GAME_SETUP");
      if (s.players.length >= MAX_PLAYERS) throw new CommandError(`The floor holds at most ${MAX_PLAYERS} players.`);
      const id = cmd.player.id && /^[a-z0-9_-]{2,40}$/i.test(cmd.player.id) ? cmd.player.id : tx.rng.id("p");
      if (s.players.some((p) => p.id === id)) return;
      s.players.push({
        id,
        color: nextColor(s.players.map((p) => p.color)),
        name: cleanName(cmd.player.name),
        avatarUrl: cmd.player.avatarUrl ?? null,
        thumbUrl: cmd.player.thumbUrl ?? null,
        order: s.players.reduce((m, p) => Math.max(m, p.order), -1) + 1,
        joinedAt: now,
        seed: tx.rng.int(1_000_000),
        eliminated: false,
        eliminatedAt: null,
        eliminatedBy: null,
        duelsWon: 0,
        duelsPlayed: 0,
        streak: 0,
        bestStreak: 0,
        assignedCategoryId: null,
      });
      tx.cue("playerAdded");
      tx.log("playerAdded", { name: cmd.player.name }, now, id);
      tx.note(`${cleanName(cmd.player.name)} joined`);
      return;
    }

    case "updatePlayer": {
      const p = player(s, cmd.playerId);
      if (cmd.name !== undefined) p.name = cleanName(cmd.name);
      if (cmd.avatarUrl !== undefined) p.avatarUrl = cmd.avatarUrl;
      if (cmd.thumbUrl !== undefined) p.thumbUrl = cmd.thumbUrl;
      tx.note(`Updated ${p.name}`);
      return;
    }

    case "removePlayer": {
      need(s, "LOBBY", "GAME_SETUP");
      const p = player(s, cmd.playerId);
      s.players = s.players.filter((x) => x.id !== p.id);
      tx.note(`Removed ${p.name}`);
      return;
    }

    case "reorderPlayers": {
      need(s, "LOBBY", "GAME_SETUP");
      const ids = cmd.playerIds;
      if (ids.length !== s.players.length || new Set(ids).size !== ids.length || ids.some((id) => !s.players.some((p) => p.id === id))) {
        throw new CommandError("Player list changed. Try again.", "stale");
      }
      ids.forEach((id, i) => (player(s, id).order = i));
      s.players.sort((a, b) => a.order - b.order);
      tx.note("Reordered players");
      return;
    }

    case "openSetup":
      need(s, "LOBBY");
      if (s.players.length < MIN_PLAYERS) throw new CommandError(`Add at least ${MIN_PLAYERS} players.`);
      tx.stage("GAME_SETUP");
      tx.note("Game setup");
      return;

    case "backToLobby":
      need(s, "GAME_SETUP");
      tx.stage("LOBBY");
      tx.note("Back to the lobby");
      return;

    case "updateSettings":
      s.settings = sanitizeSettings(s.settings, cmd.settings);
      tx.note("Settings saved");
      return;

    case "assignCategory": {
      need(s, "LOBBY", "GAME_SETUP", "GRID_IDLE");
      player(s, cmd.playerId).assignedCategoryId = cmd.categoryId;
      return;
    }

    case "autoAssignCategories":
      assignCategories(s, ctx.categories, tx.rng, false);
      tx.note("Categories assigned");
      return;

    case "startGame": {
      need(s, "LOBBY", "GAME_SETUP");
      if (s.players.length < MIN_PLAYERS) throw new CommandError(`Add at least ${MIN_PLAYERS} players.`);
      const { rows, cols } = gridSizeFor(s);
      resetPlayersForNewGame(s);
      s.grid = buildGrid(s.players, rows, cols, s.settings.positions, tx.rng);
      if (s.settings.categoryMode === "assigned") assignCategories(s, ctx.categories, tx.rng, true);
      s.startedAt = now;
      tx.stage("GAME_INTRO");
      s.autoAdvanceAt = now + introPlan(s.players.length, s.settings.animationSpeed).totalMs;
      tx.cue("startGame");
      tx.log("gameStarted", { rows, cols, players: s.players.length });
      tx.note("Welcome to the floor");
      return;
    }

    case "skipIntro":
      need(s, "GAME_INTRO");
      tx.stage("GRID_IDLE");
      tx.note("The floor is ready");
      return;

    case "activateRandomizer":
      need(s, "GRID_IDLE", "WINNER_DECISION");
      if (s.stage === "WINNER_DECISION" && s.challengerId) player(s, s.challengerId).streak = 0;
      spinRandomizer(tx);
      return;

    case "rerollRandomizer":
      need(s, "RANDOMIZER", "CHALLENGER_SELECTED", "OPPONENT_SELECTION");
      {
        const previous = s.randomizer?.selectedId ?? s.challengerId;
        tx.log("reroll", { previous });
        spinRandomizer(tx, previous);
      }
      return;

    case "skipRandomizer":
      need(s, "RANDOMIZER");
      finishRandomizer(tx, now);
      return;

    case "continueToOpponent":
      need(s, "CHALLENGER_SELECTED");
      tx.stage("OPPONENT_SELECTION");
      tx.note(`${nameOf(s, s.challengerId)} is choosing an opponent`);
      return;

    case "selectOpponent": {
      need(s, "OPPONENT_SELECTION", "CHALLENGER_SELECTED");
      if (!s.grid || !s.challengerId) throw new CommandError("No challenger selected.");
      const opp = player(s, cmd.opponentId);
      if (opp.eliminated) throw new CommandError(`${opp.name} has been eliminated.`);
      if (opp.id === s.challengerId) throw new CommandError("A player cannot challenge themselves.");
      if (!areNeighbors(s.grid, s.players, s.challengerId, opp.id)) {
        throw new CommandError(`${opp.name} does not border ${nameOf(s, s.challengerId)}.`);
      }
      if (s.stage === "CHALLENGER_SELECTED") tx.stage("OPPONENT_SELECTION");
      s.opponentId = opp.id;
      s.opponentConfirmed = false;
      tx.cue("opponentSelected");
      tx.log("opponentSelected", { challengerId: s.challengerId }, now, opp.id);
      tx.note(`${nameOf(s, s.challengerId)} challenges ${opp.name}`);
      return;
    }

    case "clearOpponent":
      need(s, "OPPONENT_SELECTION", "CATEGORY_SELECTION");
      s.opponentId = null;
      s.opponentConfirmed = false;
      if (s.stage === "CATEGORY_SELECTION") tx.stage("OPPONENT_SELECTION");
      tx.note("Choose an opponent");
      return;

    case "confirmOpponent": {
      need(s, "OPPONENT_SELECTION");
      if (!s.opponentId || !s.challengerId || !s.grid) throw new CommandError("Choose an opponent first.");
      if (!areNeighbors(s.grid, s.players, s.challengerId, s.opponentId)) throw new CommandError("That opponent is no longer a neighbor.");
      s.opponentConfirmed = true;
      const assigned = player(s, s.opponentId).assignedCategoryId;
      if (s.settings.categoryMode === "assigned" && assigned && ctx.content?.category.id === assigned) {
        createDuel(tx, ctx.content);
        return;
      }
      if (s.settings.categoryMode === "random") proposeCategory(tx, ctx);
      tx.stage("CATEGORY_SELECTION");
      tx.note(s.proposedCategory ? `Category up next: ${s.proposedCategory.name}` : "Choose a category");
      return;
    }

    case "rerollCategory":
      need(s, "CATEGORY_SELECTION");
      proposeCategory(tx, ctx, s.proposedCategory?.id);
      tx.note(`Category up next: ${s.proposedCategory!.name}`);
      return;

    case "spinCategory":
      need(s, "CATEGORY_SELECTION");
      if (!s.proposedCategory) throw new CommandError("There is no category to reveal yet.", "stale");
      startCategorySpin(tx, ctx);
      return;

    case "chooseCategory":
      need(s, "CATEGORY_SELECTION");
      if (!ctx.content || ctx.content.category.id !== cmd.categoryId) throw new CommandError("That category is not available.");
      createDuel(tx, ctx.content);
      return;

    case "skipCategory": {
      need(s, "DUEL_INTRO", "DUEL_PAUSED", "DUEL_ACTIVE");
      if (s.duel && s.duel.endedAt !== null) throw new CommandError("The duel is over.", "stale");
      s.duelCount = Math.max(0, s.duelCount - 1);
      const previousCategory = s.duel?.category.id ?? null;
      s.duel = null;
      s.pausedAt = null;
      s.stageBeforePause = null;
      s.proposedCategory = null;
      if (s.settings.categoryMode === "random") proposeCategory(tx, ctx, previousCategory);
      tx.stage("CATEGORY_SELECTION");
      tx.note("Choose a different category");
      return;
    }

    case "startCountdown": {
      need(s, "DUEL_INTRO");
      const d = s.duel!;
      if (d.countdownStartedAt !== null) return;
      if (d.categorySpin && now < d.categorySpin.startedAt + d.categorySpin.durationMs) {
        throw new CommandError("The category is still being chosen.", "stale");
      }
      const t = timings(s.settings.animationSpeed);
      d.countdownStartedAt = now;
      d.startsAt = now + t.countdownMs;
      d.runningSince = d.startsAt;
      d.revealAt = d.startsAt;
      s.autoAdvanceAt = d.startsAt;
      tx.cue("countdown");
      tx.cue("duelStart", d.startsAt);
      tx.log("countdown", { startsAt: d.startsAt });
      tx.note("3, 2, 1");
      return;
    }

    case "correct": {
      const d = requireLiveDuel(tx, cmd.turnSeq);
      if (d.revealAt !== null && now < d.revealAt) throw new CommandError("The image is not showing yet.", "stale");
      const by = d.activeId;
      const next = d.sides.find((id) => id !== by)!;
      d.clocks[by] = remainingMs(d, by, now, null);
      d.counts[by].correct += 1;
      d.activeId = next;
      const startAt = now + s.settings.correctTransitionMs;
      d.runningSince = startAt;
      d.current = advanceQuestion(d, tx.rng);
      d.revealAt = startAt;
      d.turnSeq += 1;
      d.lastResult = { type: "correct", playerId: by, at: now };
      tx.cue("correct");
      tx.log("correct", { remaining: d.clocks[by] }, now, by);
      tx.note(`Correct — ${nameOf(s, next)} is up`);
      return;
    }

    case "pass": {
      const d = requireLiveDuel(tx, cmd.turnSeq);
      if (d.revealAt !== null && now < d.revealAt) throw new CommandError("Wait for the next image.", "stale");
      const by = d.activeId;
      // The penalty comes straight off the clock and the next image shows immediately.
      const penaltyMs = s.settings.passPenaltyMs;
      const remaining = Math.max(0, remainingMs(d, by, now, null) - penaltyMs);
      d.clocks[by] = remaining;
      d.runningSince = now;
      d.current = advanceQuestion(d, tx.rng);
      d.revealAt = null;
      d.turnSeq += 1;
      d.counts[by].pass += 1;
      d.lastResult = { type: "pass", playerId: by, at: now, penaltyMs };
      tx.cue("pass");
      tx.log("pass", { remaining, penaltyMs }, now, by);
      tx.note(`${nameOf(s, by)} passed (-${Math.round(penaltyMs / 1000)}s)`);
      if (remaining <= 0) endDuel(tx, d.sides.find((id) => id !== by)!, now, "timeout");
      return;
    }

    case "skipQuestion": {
      const d = requireLiveDuel(tx, cmd.turnSeq);
      const by = d.activeId;
      if (d.current) d.brokenQuestionIds.push(d.current.id);
      const resumeAt = Math.max(now, d.revealAt ?? now) + 300;
      d.clocks[by] = remainingMs(d, by, now, null);
      d.runningSince = resumeAt;
      d.current = advanceQuestion(d, tx.rng);
      d.revealAt = resumeAt;
      d.turnSeq += 1;
      d.lastResult = { type: "skip", playerId: by, at: now };
      tx.log("skipQuestion", { questionId: d.brokenQuestionIds.at(-1) }, now, by);
      tx.note("Skipped that image");
      return;
    }

    case "reportBroken": {
      const d = s.duel;
      if (!d || d.endedAt !== null) return;
      const poolIds = new Set(d.pool.map((q) => q.id));
      const ids = cmd.questionIds.filter((id) => poolIds.has(id) && !d.brokenQuestionIds.includes(id) && id !== d.current?.id);
      if (!ids.length) return;
      d.brokenQuestionIds.push(...ids);
      tx.log("brokenImages", { ids });
      return;
    }

    case "pause": {
      if (s.pausedAt !== null) return;
      if (s.stage === "GAME_OVER" || s.stage === "LOBBY" || s.stage === "GAME_SETUP") throw new CommandError("Nothing to pause.");
      s.pausedAt = now;
      s.stageBeforePause = s.stage;
      if (s.stage === "DUEL_ACTIVE" || s.stage === "DUEL_INTRO") {
        s.stage = "DUEL_PAUSED";
      }
      tx.log("paused", { stage: s.stageBeforePause });
      tx.note("Paused");
      return;
    }

    case "resume": {
      if (s.pausedAt === null) return;
      const delta = now - s.pausedAt;
      shiftTimes(s, delta);
      s.pausedAt = null;
      if (s.stage === "DUEL_PAUSED") s.stage = s.stageBeforePause ?? "DUEL_ACTIVE";
      s.stageBeforePause = null;
      tx.log("resumed", { pausedMs: delta });
      tx.note("Resumed");
      return;
    }

    case "setClock": {
      need(s, "DUEL_INTRO", "DUEL_ACTIVE", "DUEL_PAUSED");
      const d = s.duel!;
      if (!d.sides.includes(cmd.playerId)) throw new CommandError("That player is not in this duel.");
      const ms = Math.round(Math.min(600_000, Math.max(100, Number(cmd.remainingMs) || 0)));
      if (cmd.playerId === d.activeId && d.runningSince !== null) {
        const t = s.pausedAt ?? now;
        if (t >= d.runningSince) {
          d.clocks[cmd.playerId] = ms;
          d.runningSince = t;
        } else {
          d.clocks[cmd.playerId] = ms;
        }
      } else {
        d.clocks[cmd.playerId] = ms;
      }
      tx.log("clockSet", { remainingMs: ms }, now, cmd.playerId);
      tx.note(`Set ${nameOf(s, cmd.playerId)} to ${(ms / 1000).toFixed(1)}s`);
      return;
    }

    case "endDuel": {
      need(s, "DUEL_INTRO", "DUEL_ACTIVE", "DUEL_PAUSED");
      const d = s.duel!;
      if (!d.sides.includes(cmd.winnerId)) throw new CommandError("That player is not in this duel.");
      if (s.pausedAt !== null) {
        const pausedAt = s.pausedAt;
        for (const id of d.sides) d.clocks[id] = remainingMs(d, id, pausedAt, pausedAt);
        d.runningSince = null;
      }
      endDuel(tx, cmd.winnerId, now, "override");
      return;
    }

    case "restartDuel": {
      need(s, "DUEL_INTRO", "DUEL_ACTIVE", "DUEL_PAUSED", "DUEL_RESULT");
      const d = s.duel!;
      const pool = shuffle(d.pool.filter((q) => !d.brokenQuestionIds.includes(q.id)), tx.rng);
      if (pool.length < 2) throw new CommandError("Not enough working images to restart.");
      const start = s.settings.startingTimeMs;
      s.duel = {
        ...d,
        clocks: { [d.sides[0]]: start, [d.sides[1]]: start },
        activeId: d.challengerId,
        runningSince: null,
        turnSeq: d.turnSeq + 1,
        pool,
        cursor: 1,
        current: pool[0],
        revealAt: null,
        categorySpin: null,
        lastResult: null,
        countdownStartedAt: null,
        startsAt: null,
        endedAt: null,
        winnerId: null,
        loserId: null,
        endReason: null,
        usedQuestionIds: [pool[0].id],
        counts: { [d.sides[0]]: { correct: 0, pass: 0 }, [d.sides[1]]: { correct: 0, pass: 0 } },
      };
      s.pausedAt = null;
      s.stageBeforePause = null;
      tx.stage("DUEL_INTRO");
      tx.note("Duel restarted");
      return;
    }

    case "returnToGrid":
      need(
        s,
        "RANDOMIZER",
        "CHALLENGER_SELECTED",
        "OPPONENT_SELECTION",
        "CATEGORY_SELECTION",
        "DUEL_INTRO",
        "DUEL_ACTIVE",
        "DUEL_PAUSED",
        "WINNER_DECISION",
        "GAME_INTRO",
      );
      if (s.duel && s.duel.endedAt === null && DUEL_STAGES.includes(s.stage)) s.duelCount = Math.max(0, s.duelCount - 1);
      if (s.challengerId) player(s, s.challengerId).streak = 0;
      toGrid(tx);
      tx.note("Back to the floor");
      return;

    case "keepPlaying": {
      need(s, "WINNER_DECISION");
      if (!s.challengerId || !s.grid || !neighborIds(s.grid, s.players, s.challengerId).length) {
        throw new CommandError("No neighbors left to challenge.");
      }
      s.duel = null;
      s.opponentId = null;
      s.opponentConfirmed = false;
      tx.stage("OPPONENT_SELECTION");
      tx.note(`${nameOf(s, s.challengerId)} keeps playing`);
      return;
    }

    case "returnToFloor":
      need(s, "WINNER_DECISION");
      if (s.challengerId) player(s, s.challengerId).streak = 0;
      toGrid(tx);
      tx.note("Returned to the floor");
      return;

    case "reassignCell": {
      if (!s.grid) throw new CommandError("The game has not started.");
      need(s, "GRID_IDLE", "WINNER_DECISION", "CHALLENGER_SELECTED", "OPPONENT_SELECTION", "CATEGORY_SELECTION");
      const cell = s.grid.cells[cmd.cellIndex];
      if (!cell || !cell.active) throw new CommandError("That cell is not part of the floor.");
      const to = player(s, cmd.playerId);
      const from = cell.ownerId;
      cell.ownerId = to.id;
      to.eliminated = false;
      to.eliminatedAt = null;
      to.eliminatedBy = null;
      if (from && from !== to.id && cellsOf(s.grid, from).length === 0) {
        const p = player(s, from);
        p.eliminated = true;
        p.eliminatedAt = now;
        p.eliminatedBy = to.id;
      }
      tx.log("cellReassigned", { cell: cmd.cellIndex, from }, now, to.id);
      tx.note(`Tile given to ${to.name}`);
      if (livingPlayers(s.players).length === 1) {
        s.lastCapture = null;
        afterTransfer(tx, now);
      }
      return;
    }

    case "declareChampion": {
      if (!s.grid) throw new CommandError("The game has not started.");
      const champ = player(s, cmd.playerId);
      for (const c of s.grid.cells) if (c.active) c.ownerId = champ.id;
      for (const p of s.players) {
        if (p.id !== champ.id && !p.eliminated) {
          p.eliminated = true;
          p.eliminatedAt = now;
          p.eliminatedBy = champ.id;
        }
      }
      champ.eliminated = false;
      s.duel = null;
      s.pausedAt = null;
      s.stageBeforePause = null;
      s.lastCapture = null;
      afterTransfer(tx, now);
      return;
    }

    case "replayVictory":
      need(s, "GAME_OVER");
      s.victoryStartedAt = now;
      s.gameOverView = "victory";
      tx.cue("victory");
      return;

    case "setGameOverView":
      need(s, "GAME_OVER");
      s.gameOverView = cmd.view === "standings" ? "standings" : "victory";
      return;

    case "playAgain":
      need(s, "GAME_OVER", "GRID_IDLE", "WINNER_DECISION");
      resetPlayersForNewGame(s);
      tx.stage("GAME_SETUP");
      tx.note("New game with the same contestants");
      return;

    case "returnToLobby":
      resetPlayersForNewGame(s);
      tx.stage("LOBBY");
      tx.note("Back to the lobby");
      return;

    case "resetGame":
      resetPlayersForNewGame(s);
      s.players = [];
      s.settings = { ...DEFAULT_SETTINGS };
      s.usedQuestionIds = [];
      tx.stage("LOBBY");
      tx.note("Game reset");
      return;

    case "reconnectDisplay":
      s.displayNonce += 1;
      tx.note("Asked the display to reconnect");
      return;

    case "playSound":
      tx.cue(cmd.sound);
      return;

    default: {
      const never: never = cmd;
      throw new CommandError(`Unknown command ${(never as { type: string }).type}.`);
    }
  }
}

/** Applies a command at `ctx.now`: first settles due timers, then validates and applies the command. */
export function applyCommand(state: GameState, cmd: Command, ctx: CommandContext): ApplyResult {
  const tx = new Tx(structuredClone(state), ctx.now, ctx.rng);
  tx.s.players = withUniqueColors(tx.s.players);
  settleTx(tx, ctx.now);
  applyTx(tx, cmd, ctx);
  settleTx(tx, ctx.now);
  tx.s.updatedAt = ctx.now;
  return { state: tx.s, events: tx.events };
}

/** Which category's questions the server must load before applying `cmd`. */
export function contentNeeded(state: GameState, cmd: Command): string | null {
  if (cmd.type === "chooseCategory") return cmd.categoryId;
  if (cmd.type === "spinCategory") return state.proposedCategory?.id ?? null;
  if (cmd.type === "confirmOpponent" && state.settings.categoryMode === "assigned" && state.opponentId) {
    return state.players.find((p) => p.id === state.opponentId)?.assignedCategoryId ?? null;
  }
  return null;
}

export function needsCategoryList(state: GameState, cmd: Command): boolean {
  if (cmd.type === "startGame" || cmd.type === "autoAssignCategories" || cmd.type === "rerollCategory" || cmd.type === "spinCategory") return true;
  return (cmd.type === "confirmOpponent" || cmd.type === "skipCategory") && state.settings.categoryMode === "random";
}

/**
 * Prepares an undo snapshot for restoring at `now`: timestamps are shifted so the
 * game resumes exactly as it was when the undone command arrived, and a running
 * duel comes back paused so nobody loses time while the host regroups.
 */
export function rebaseSnapshot(snapshot: GameState, commandAt: number, now: number, current: GameState): GameState {
  const s = structuredClone(snapshot);
  if (s.pausedAt !== null) {
    const delta = now - s.pausedAt;
    shiftTimes(s, delta);
    s.pausedAt = now;
  } else {
    shiftTimes(s, now - commandAt);
    if (s.duel && s.duel.endedAt === null && (s.stage === "DUEL_ACTIVE" || s.stage === "DUEL_INTRO") && s.duel.runningSince !== null) {
      s.pausedAt = now;
      s.stageBeforePause = s.stage;
      s.stage = "DUEL_PAUSED";
    }
  }
  s.version = current.version;
  s.cues = current.cues;
  s.displayNonce = current.displayNonce;
  s.hostClaimed = current.hostClaimed;
  s.recentCommandIds = current.recentCommandIds;
  s.lastAction = "Undid the last action";
  return s;
}
