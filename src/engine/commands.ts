import type { CategoryRef, GameSettings, QuestionRef, SoundName } from "./types";

export type Command =
  | { type: "addPlayer"; player: { id?: string; name: string; avatarUrl: string | null; thumbUrl: string | null } }
  | { type: "updatePlayer"; playerId: string; name?: string; avatarUrl?: string | null; thumbUrl?: string | null }
  | { type: "removePlayer"; playerId: string }
  | { type: "reorderPlayers"; playerIds: string[] }
  | { type: "openSetup" }
  | { type: "backToLobby" }
  | { type: "updateSettings"; settings: Partial<GameSettings> }
  | { type: "assignCategory"; playerId: string; categoryId: string | null }
  | { type: "autoAssignCategories" }
  | { type: "startGame" }
  | { type: "skipIntro" }
  | { type: "activateRandomizer" }
  | { type: "skipRandomizer" }
  | { type: "rerollRandomizer" }
  | { type: "continueToOpponent" }
  | { type: "selectOpponent"; opponentId: string }
  | { type: "clearOpponent" }
  | { type: "confirmOpponent" }
  | { type: "chooseCategory"; categoryId: string }
  | { type: "spinCategory" }
  | { type: "rerollCategory" }
  | { type: "startCountdown" }
  | { type: "correct"; turnSeq: number }
  | { type: "pass"; turnSeq: number }
  | { type: "skipQuestion"; turnSeq: number }
  | { type: "reportBroken"; questionIds: string[] }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "setClock"; playerId: string; remainingMs: number }
  | { type: "endDuel"; winnerId: string }
  | { type: "restartDuel" }
  | { type: "skipCategory" }
  | { type: "returnToGrid" }
  | { type: "keepPlaying" }
  | { type: "returnToFloor" }
  | { type: "reassignCell"; cellIndex: number; playerId: string }
  | { type: "declareChampion"; playerId: string }
  | { type: "replayVictory" }
  | { type: "setGameOverView"; view: "victory" | "standings" }
  | { type: "playAgain" }
  | { type: "returnToLobby" }
  | { type: "resetGame" }
  | { type: "reconnectDisplay" }
  | { type: "playSound"; sound: SoundName }
  | { type: "tick" };

export type CommandType = Command["type"];

/** Commands the TV (or anyone holding only the session id) may send. */
export const PUBLIC_COMMANDS: ReadonlySet<CommandType> = new Set(["tick", "reportBroken"]);

/** Commands that are not worth undoing (they don't change the game's course). */
export const NON_UNDOABLE: ReadonlySet<CommandType> = new Set([
  "tick",
  "reportBroken",
  "playSound",
  "reconnectDisplay",
  "pause",
  "resume",
  "replayVictory",
  "setGameOverView",
]);

export type CategoryContent = {
  category: CategoryRef;
  questions: QuestionRef[];
};

export type CommandContext = {
  now: number;
  rng: import("./random").Rng;
  /** Questions for the category this command needs (loaded by the server). */
  content?: CategoryContent | null;
  /** Playable categories, for commands that assign categories to players. */
  categories?: CategoryRef[];
};

export class CommandError extends Error {
  constructor(
    message: string,
    public code: "invalid" | "stale" | "conflict" = "invalid",
  ) {
    super(message);
  }
}
