export const STAGES = [
  "LOBBY",
  "GAME_SETUP",
  "GAME_INTRO",
  "GRID_IDLE",
  "RANDOMIZER",
  "CHALLENGER_SELECTED",
  "OPPONENT_SELECTION",
  "CATEGORY_SELECTION",
  "DUEL_INTRO",
  "DUEL_ACTIVE",
  "DUEL_PAUSED",
  "DUEL_RESULT",
  "TERRITORY_TRANSFER",
  "WINNER_DECISION",
  "GAME_OVER",
] as const;

export type Stage = (typeof STAGES)[number];

export type Difficulty = "easy" | "medium" | "hard";

export type SoundName =
  | "playerAdded"
  | "startGame"
  | "randomizerSpin"
  | "randomizerSelect"
  | "opponentSelected"
  | "countdown"
  | "duelStart"
  | "correct"
  | "wrong"
  | "pass"
  | "lowTime"
  | "timeExpired"
  | "capture"
  | "victory"
  | "whoosh";

export interface Player {
  id: string;
  name: string;
  avatarUrl: string | null;
  thumbUrl: string | null;
  order: number;
  joinedAt: number;
  /** Stable per-player seed so idle animations vary between avatars. */
  seed: number;
  /** Territory color. */
  color: string;
  eliminated: boolean;
  eliminatedAt: number | null;
  eliminatedBy: string | null;
  duelsWon: number;
  duelsPlayed: number;
  streak: number;
  bestStreak: number;
  /** Used by the TV-style category mode, where each player owns a category. */
  assignedCategoryId: string | null;
}

export interface GridCell {
  index: number;
  row: number;
  col: number;
  active: boolean;
  ownerId: string | null;
}

export interface Grid {
  rows: number;
  cols: number;
  cells: GridCell[];
  /** Each player's starting tile. */
  homes?: Record<string, number>;
}

export interface GameSettings {
  startingTimeMs: number;
  passPenaltyMs: number;
  /** Delay between a correct answer and the next player's clock starting. */
  correctTransitionMs: number;
  difficulty: "easy" | "medium" | "mixed";
  /** Category ids allowed this game. Empty means every playable category. */
  categoryIds: string[];
  positions: "random" | "manual";
  soundEnabled: boolean;
  sfxVolume: number;
  musicVolume: number;
  animationSpeed: "normal" | "fast";
  randomizerMode: "uniform" | "unplayed-first";
  /** random: the server spins a category on the TV; host-choice: the host picks; assigned: each player owns one. */
  categoryMode: "random" | "host-choice" | "assigned";
}

export interface QuestionRef {
  id: string;
  categoryId: string;
  imageUrl: string;
  answer: string;
  alternates: string[];
  difficulty: Difficulty;
  credit: string | null;
}

export interface CategoryRef {
  id: string;
  name: string;
  /** Content group (e.g. "filipino"); used to keep some groups out of the shuffle animation. */
  group?: string;
}

/** The category shuffle shown on the TV before a duel (the final frame is the real pick). */
export interface CategorySpin {
  startedAt: number;
  durationMs: number;
  frames: { categoryId: string; name: string; at: number }[];
}

export interface DuelTurnResult {
  type: "correct" | "pass" | "skip";
  playerId: string;
  at: number;
  /** Seconds taken off the clock by a pass. */
  penaltyMs?: number;
}

export interface Duel {
  id: string;
  number: number;
  challengerId: string;
  defenderId: string;
  /** [left, right]; the challenger is always on the left. */
  sides: [string, string];
  category: CategoryRef;
  /** Remaining ms per player, as of `runningSince` for the active player. */
  clocks: Record<string, number>;
  activeId: string;
  /** Server time the active clock started (or will start) counting. */
  runningSince: number | null;
  turnSeq: number;
  pool: QuestionRef[];
  cursor: number;
  current: QuestionRef | null;
  /** The current image becomes visible at this time (after transitions). */
  revealAt: number | null;
  lastResult: DuelTurnResult | null;
  countdownStartedAt: number | null;
  startsAt: number | null;
  endedAt: number | null;
  winnerId: string | null;
  loserId: string | null;
  endReason: "timeout" | "override" | null;
  usedQuestionIds: string[];
  brokenQuestionIds: string[];
  counts: Record<string, { correct: number; pass: number }>;
  /** Set when the category was picked by the server shuffle. */
  categorySpin: CategorySpin | null;
}

export interface RandomizerFrame {
  playerId: string;
  at: number;
}

export interface Randomizer {
  selectedId: string;
  eligibleIds: string[];
  frames: RandomizerFrame[];
  startedAt: number;
  durationMs: number;
}

export interface Capture {
  winnerId: string;
  loserId: string;
  /** Cell indexes in capture-wave order. */
  cells: number[];
  at: number;
}

export interface DuelSummary {
  duelId: string;
  number: number;
  categoryName: string;
  winnerId: string;
  loserId: string;
  cellsCaptured: number;
  at: number;
  reason: "timeout" | "override";
}

export interface Cue {
  id: string;
  sound: SoundName;
  at: number;
}

export interface GameState {
  id: string;
  version: number;
  createdAt: number;
  updatedAt: number;
  stage: Stage;
  stageStartedAt: number;
  players: Player[];
  grid: Grid | null;
  settings: GameSettings;
  challengerId: string | null;
  opponentId: string | null;
  opponentConfirmed: boolean;
  /** Random-mode category waiting for the host to accept, reroll, or replace it. Never sent to the TV. */
  proposedCategory: CategoryRef | null;
  randomizer: Randomizer | null;
  duel: Duel | null;
  duelCount: number;
  lastCapture: Capture | null;
  history: DuelSummary[];
  usedQuestionIds: string[];
  /** Global pause (all stages). Duels additionally move to DUEL_PAUSED. */
  pausedAt: number | null;
  stageBeforePause: Stage | null;
  autoAdvanceAt: number | null;
  cues: Cue[];
  startedAt: number | null;
  endedAt: number | null;
  championId: string | null;
  victoryStartedAt: number | null;
  gameOverView: "victory" | "standings";
  displayNonce: number;
  hostClaimed: boolean;
  recentCommandIds: string[];
  /** A short, human-readable note of the last thing that happened (shown on the host phone). */
  lastAction: string;
}

/** What the TV and any unauthenticated client may see. */
export type PublicDuel = Omit<Duel, "pool" | "current"> & {
  current: { id: string; imageUrl: string; credit: string | null } | null;
  preload: { id: string; url: string }[];
};

export type PublicState = Omit<GameState, "duel" | "recentCommandIds" | "proposedCategory"> & {
  duel: PublicDuel | null;
};
