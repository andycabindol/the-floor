import type { GameSettings, GameState } from "./types";

export const DEFAULT_SETTINGS: GameSettings = {
  startingTimeMs: 20_000,
  passPenaltyMs: 1_000,
  correctTransitionMs: 400,
  difficulty: "mixed",
  categoryIds: [],
  positions: "random",
  soundEnabled: true,
  sfxVolume: 0.9,
  musicVolume: 0.35,
  animationSpeed: "normal",
  randomizerMode: "uniform",
  categoryMode: "random",
};

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 40;
export const MIN_QUESTIONS_PER_DUEL = 6;

export function timings(speed: GameSettings["animationSpeed"]) {
  const f = speed === "fast" ? 0.6 : 1;
  return {
    randomizerMs: Math.round(5000 * f),
    countdownMs: 3000,
    categorySpinDelayMs: 1400,
    categorySpinMs: Math.round(4200 * f),
    resultHoldMs: Math.round(3500 * f),
    transferBaseMs: Math.round(1800 * f),
    transferPerCellMs: Math.round(160 * f),
  };
}

/**
 * The opening sequence: a short title card, the players shuffling like a deck, then each
 * one dealt onto the board in turn. Dealing speeds up for big games so it never drags.
 */
export function introPlan(players: number, speed: GameSettings["animationSpeed"]) {
  const f = speed === "fast" ? 0.6 : 1;
  const n = Math.max(1, players);
  const welcomeMs = Math.round(1200 * f);
  const shuffleMs = Math.round(2400 * f);
  const perDealMs = Math.round(Math.min(360, Math.max(80, 2600 / n)) * f);
  const dealStartMs = welcomeMs + shuffleMs;
  const dealMs = perDealMs * n;
  return { welcomeMs, shuffleMs, perDealMs, dealStartMs, dealMs, totalMs: dealStartMs + dealMs + Math.round(1100 * f) };
}

export function newGameState(id: string, now: number, hostClaimed: boolean): GameState {
  return {
    id,
    version: 0,
    createdAt: now,
    updatedAt: now,
    stage: "LOBBY",
    stageStartedAt: now,
    players: [],
    grid: null,
    settings: { ...DEFAULT_SETTINGS },
    challengerId: null,
    opponentId: null,
    opponentConfirmed: false,
    proposedCategory: null,
    randomizer: null,
    duel: null,
    duelCount: 0,
    lastCapture: null,
    history: [],
    usedQuestionIds: [],
    pausedAt: null,
    stageBeforePause: null,
    autoAdvanceAt: null,
    cues: [],
    startedAt: null,
    endedAt: null,
    championId: null,
    victoryStartedAt: null,
    gameOverView: "victory",
    displayNonce: 0,
    hostClaimed,
    recentCommandIds: [],
    lastAction: "Session created",
  };
}
