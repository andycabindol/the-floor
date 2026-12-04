import type { Command, CategoryContent } from "@/engine/commands";
import { newGameState } from "@/engine/defaults";
import { neighborIds } from "@/engine/grid";
import { seededRng } from "@/engine/random";
import { applyCommand, rebaseSnapshot, settle } from "@/engine/reducer";
import type { CategoryRef, GameState, QuestionRef } from "@/engine/types";

export function makeQuestions(categoryId: string, n: number): QuestionRef[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `${categoryId}.q${i}`,
    categoryId,
    imageUrl: `/img/${categoryId}/${i}.jpg`,
    answer: `Answer ${i}`,
    alternates: [],
    difficulty: "easy" as const,
    credit: null,
  }));
}

export const FILIPINO_FOOD: CategoryContent = {
  category: { id: "filipino-food", name: "Filipino Food", group: "filipino" },
  questions: makeQuestions("filipino-food", 30),
};

/** Drives the pure engine with a controllable clock, like the server does. */
export class Game {
  state: GameState;
  now = 1_000_000;
  rng = seededRng(42);
  history: { before: GameState; at: number }[] = [];

  categories: CategoryRef[] = [FILIPINO_FOOD.category];

  constructor(players = 0, categoryMode: GameState["settings"]["categoryMode"] = "host-choice") {
    this.state = newGameState("TEST01", this.now, true);
    this.state.settings.categoryMode = categoryMode;
    for (let i = 0; i < players; i++) this.do({ type: "addPlayer", player: { id: `p${i}`, name: `Player ${i}`, avatarUrl: null, thumbUrl: null } });
  }

  do(cmd: Command, content: CategoryContent | null = null) {
    const settled = settle(this.state, this.now, this.rng).state;
    const res = applyCommand(settled, cmd, { now: this.now, rng: this.rng, content, categories: this.categories });
    this.history.push({ before: settled, at: this.now });
    this.state = { ...res.state, version: this.state.version + 1 };
    return res;
  }

  undo() {
    const last = this.history.pop()!;
    this.state = rebaseSnapshot(last.before, last.at, this.now, this.state);
  }

  advance(ms: number) {
    this.now += ms;
    this.state = settle(this.state, this.now, this.rng).state;
  }

  get duel() {
    return this.state.duel!;
  }

  /** Starts the game and plays through to an active duel between the randomizer pick and a neighbor. */
  toDuel(opponentId?: string) {
    if (this.state.stage === "LOBBY") this.do({ type: "startGame" });
    if (this.state.stage === "GAME_INTRO") this.do({ type: "skipIntro" });
    this.do({ type: "activateRandomizer" });
    this.do({ type: "skipRandomizer" });
    this.do({ type: "continueToOpponent" });
    return this.duelAgainst(opponentId);
  }

  duelAgainst(opponentId?: string) {
    const opp = opponentId ?? neighborIds(this.state.grid!, this.state.players, this.state.challengerId!)[0];
    this.do({ type: "selectOpponent", opponentId: opp });
    this.do({ type: "confirmOpponent" });
    this.do({ type: "chooseCategory", categoryId: FILIPINO_FOOD.category.id }, FILIPINO_FOOD);
    this.do({ type: "startCountdown" });
    this.advance(3000);
    return opp;
  }
}
