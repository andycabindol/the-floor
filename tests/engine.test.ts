import { describe, expect, it } from "vitest";
import { formatClock, remainingMs } from "@/engine/clock";
import { cellsOf, neighborIds, representativeCell } from "@/engine/grid";
import { seededRng } from "@/engine/random";
import { introPlan } from "@/engine/defaults";
import { eligibleChallengers, pickRandomCategory } from "@/engine/reducer";
import { PLAYER_COLORS } from "@/engine/colors";
import { toPublicState } from "@/engine/sanitize";
import { FILIPINO_FOOD, Game, makeQuestions } from "./support/harness";

const clock = (g: Game, id: string) => remainingMs(g.duel, id, g.now, g.state.pausedAt);

describe("lobby and setup", () => {
  it("registers players and rejects blank names", () => {
    const g = new Game(3);
    expect(g.state.players).toHaveLength(3);
    expect(() => g.do({ type: "addPlayer", player: { name: "   ", avatarUrl: null, thumbUrl: null } })).toThrow(/name/);
  });

  it("renames, reorders, and removes players", () => {
    const g = new Game(3);
    g.do({ type: "updatePlayer", playerId: "p1", name: "Lola" });
    g.do({ type: "reorderPlayers", playerIds: ["p2", "p1", "p0"] });
    expect(g.state.players.map((p) => p.name)).toEqual(["Player 2", "Lola", "Player 0"]);
    g.do({ type: "removePlayer", playerId: "p2" });
    expect(g.state.players.map((p) => p.id)).toEqual(["p1", "p0"]);
  });

  it("needs two players to start", () => {
    const g = new Game(1);
    expect(() => g.do({ type: "startGame" })).toThrow(/at least 2/);
  });

  it("builds a 3x3 floor for nine players and runs the intro on the server clock", () => {
    const g = new Game(9);
    g.do({ type: "startGame" });
    expect(g.state.stage).toBe("GAME_INTRO");
    expect(g.state.grid).toMatchObject({ rows: 3, cols: 3 });
    g.advance(introPlan(9, "normal").totalMs + 1);
    expect(g.state.stage).toBe("GRID_IDLE");
  });
});

describe("randomizer", () => {
  it("chooses the winner before the animation and lands the animation on it", () => {
    const g = new Game(9);
    g.do({ type: "startGame" });
    g.do({ type: "skipIntro" });
    g.do({ type: "activateRandomizer" });
    const r = g.state.randomizer!;
    expect(r.frames.at(-1)!.playerId).toBe(r.selectedId);
    expect(r.frames.length).toBeGreaterThan(10);
    g.advance(r.durationMs);
    expect(g.state.stage).toBe("CHALLENGER_SELECTED");
    expect(g.state.challengerId).toBe(r.selectedId);
  });

  it("is uniform across eligible players", () => {
    const g = new Game(4);
    g.do({ type: "startGame" });
    g.do({ type: "skipIntro" });
    const counts: Record<string, number> = {};
    const trials = 8000;
    for (let i = 0; i < trials; i++) {
      g.rng = seededRng(i + 1);
      // Fresh spins (not rerolls) so each pick is independent of the previous one.
      g.state.stage = "GRID_IDLE";
      g.state.challengerId = null;
      g.state.opponentId = null;
      g.state.randomizer = null;
      g.state.autoAdvanceAt = null;
      g.do({ type: "activateRandomizer" });
      const id = g.state.randomizer!.selectedId;
      counts[id] = (counts[id] ?? 0) + 1;
    }
    for (const id of ["p0", "p1", "p2", "p3"]) {
      expect(counts[id] / trials).toBeGreaterThan(0.22);
      expect(counts[id] / trials).toBeLessThan(0.28);
    }
  });

  it("rerolls to a different challenger when anyone else is eligible", () => {
    const g = new Game(4);
    g.do({ type: "startGame" });
    g.do({ type: "skipIntro" });
    g.do({ type: "activateRandomizer" });
    for (let i = 0; i < 40; i++) {
      const prev = g.state.randomizer!.selectedId;
      g.do({ type: "rerollRandomizer" });
      expect(g.state.randomizer!.selectedId).not.toBe(prev);
    }
  });

  it("never selects an eliminated player", () => {
    const g = new Game(4);
    g.toDuel();
    g.advance(20_000);
    const loser = g.duel.loserId!;
    g.advance(10_000);
    expect(g.state.players.find((p) => p.id === loser)!.eliminated).toBe(true);
    expect(eligibleChallengers(g.state)).not.toContain(loser);
  });

  it("can prioritise players who have not dueled yet", () => {
    const g = new Game(9);
    g.do({ type: "updateSettings", settings: { randomizerMode: "unplayed-first" } });
    g.toDuel();
    const [a, b] = g.duel.sides;
    g.advance(20_000);
    g.advance(10_000);
    if (g.state.stage === "WINNER_DECISION") g.do({ type: "returnToFloor" });
    const eligible = eligibleChallengers(g.state);
    expect(eligible).not.toContain(a);
    expect(eligible).not.toContain(b);
  });
});

describe("opponent selection", () => {
  it("rejects a non-neighbor on the server", () => {
    const g = new Game(9);
    g.do({ type: "updateSettings", settings: { positions: "manual" } });
    g.do({ type: "startGame" });
    g.do({ type: "skipIntro" });
    g.do({ type: "activateRandomizer" });
    g.do({ type: "skipRandomizer" });
    const challenger = g.state.challengerId!;
    const near = neighborIds(g.state.grid!, g.state.players, challenger);
    const far = g.state.players.find((p) => p.id !== challenger && !near.includes(p.id))!;
    expect(() => g.do({ type: "selectOpponent", opponentId: far.id })).toThrow(/does not border/);
    expect(() => g.do({ type: "selectOpponent", opponentId: challenger })).toThrow();
  });

  it("will not start a duel without a valid category", () => {
    const g = new Game(4);
    g.do({ type: "startGame" });
    g.do({ type: "skipIntro" });
    g.do({ type: "activateRandomizer" });
    g.do({ type: "skipRandomizer" });
    g.do({ type: "continueToOpponent" });
    g.do({ type: "selectOpponent", opponentId: neighborIds(g.state.grid!, g.state.players, g.state.challengerId!)[0] });
    g.do({ type: "confirmOpponent" });
    expect(() => g.do({ type: "chooseCategory", categoryId: "filipino-food" })).toThrow(/not available/);
    const tiny = { category: { id: "tiny", name: "Tiny" }, questions: makeQuestions("tiny", 3) };
    expect(() => g.do({ type: "chooseCategory", categoryId: "tiny" }, tiny)).toThrow(/at least/);
    expect(g.state.stage).toBe("CATEGORY_SELECTION");
  });
});

describe("duel clocks", () => {
  it("starts both players at 20 seconds and only after the countdown", () => {
    const g = new Game(4);
    g.do({ type: "startGame" });
    g.do({ type: "skipIntro" });
    g.do({ type: "activateRandomizer" });
    g.do({ type: "skipRandomizer" });
    g.do({ type: "continueToOpponent" });
    g.do({ type: "selectOpponent", opponentId: neighborIds(g.state.grid!, g.state.players, g.state.challengerId!)[0] });
    g.do({ type: "confirmOpponent" });
    g.do({ type: "chooseCategory", categoryId: "filipino-food" }, FILIPINO_FOOD);
    const [a, b] = g.duel.sides;
    g.advance(10_000);
    expect(clock(g, a)).toBe(20_000);
    g.do({ type: "startCountdown" });
    g.advance(3000);
    expect(g.state.stage).toBe("DUEL_ACTIVE");
    expect(clock(g, a)).toBe(20_000);
    expect(clock(g, b)).toBe(20_000);
    g.advance(1000);
    expect(clock(g, a)).toBe(19_000);
    expect(clock(g, b)).toBe(20_000);
  });

  it("switches turns on a correct answer and freezes the first clock", () => {
    const g = new Game(4);
    g.toDuel();
    const [a, b] = g.duel.sides;
    const firstImage = g.duel.current!.id;
    g.advance(3200);
    g.do({ type: "correct", turnSeq: g.duel.turnSeq });
    expect(g.duel.activeId).toBe(b);
    expect(g.duel.current!.id).not.toBe(firstImage);
    g.advance(5000);
    expect(clock(g, a)).toBe(16_800);
    expect(clock(g, b)).toBe(20_000 - (5000 - g.state.settings.correctTransitionMs));
  });

  it("ignores a duplicate correct tap for the same turn", () => {
    const g = new Game(4);
    g.toDuel();
    const seq = g.duel.turnSeq;
    g.advance(1000);
    g.do({ type: "correct", turnSeq: seq });
    g.advance(1000);
    expect(() => g.do({ type: "correct", turnSeq: seq })).toThrow(/already recorded/);
  });

  it("has no wrong command", () => {
    const g = new Game(4);
    g.toDuel();
    expect(() => g.do({ type: "wrong" } as never)).toThrow();
  });

  it("docks the pass penalty at once, shows the next image immediately, and keeps the same player", () => {
    const g = new Game(4);
    g.toDuel();
    const [a] = g.duel.sides;
    g.advance(2000);
    const before = clock(g, a);
    const image = g.duel.current!.id;
    g.do({ type: "pass", turnSeq: g.duel.turnSeq });
    expect(g.duel.activeId).toBe(a);
    expect(g.duel.revealAt).toBeNull();
    expect(g.duel.current!.id).not.toBe(image);
    expect(before - clock(g, a)).toBe(1000);
    expect(g.duel.lastResult).toMatchObject({ type: "pass", playerId: a, penaltyMs: 1000 });
    // The clock keeps running with no waiting period.
    g.advance(1000);
    expect(before - clock(g, a)).toBe(2000);
  });

  it("loses on time when a pass would take the clock to zero", () => {
    const g = new Game(4);
    g.toDuel();
    const [a, b] = g.duel.sides;
    g.advance(19_500);
    g.do({ type: "pass", turnSeq: g.duel.turnSeq });
    expect(g.state.stage).toBe("DUEL_RESULT");
    expect(g.duel.loserId).toBe(a);
    expect(g.duel.winnerId).toBe(b);
    expect(g.duel.endReason).toBe("timeout");
  });

  it("rejects answers after the duel has ended", () => {
    const g = new Game(4);
    g.toDuel();
    g.advance(21_000);
    expect(() => g.do({ type: "correct", turnSeq: g.duel.turnSeq })).toThrow();
  });

  it("pauses and resumes without losing or double-counting time", () => {
    const g = new Game(4);
    g.toDuel();
    const [a] = g.duel.sides;
    g.advance(4000);
    g.do({ type: "pause" });
    expect(g.state.stage).toBe("DUEL_PAUSED");
    g.advance(60_000);
    expect(clock(g, a)).toBe(16_000);
    g.do({ type: "resume" });
    expect(g.state.stage).toBe("DUEL_ACTIVE");
    g.advance(1000);
    expect(clock(g, a)).toBe(15_000);
  });

  it("keeps running when nobody sends commands (host disconnected)", () => {
    const g = new Game(4);
    g.toDuel();
    const [a] = g.duel.sides;
    g.advance(19_999);
    expect(g.state.stage).toBe("DUEL_ACTIVE");
    g.advance(1);
    expect(g.state.stage).toBe("DUEL_RESULT");
    expect(g.duel.loserId).toBe(a);
  });

  it("never runs both clocks at once", () => {
    const g = new Game(4);
    g.toDuel();
    const [a, b] = g.duel.sides;
    for (let i = 0; i < 6; i++) {
      g.advance(700);
      const ra = clock(g, a);
      const rb = clock(g, b);
      g.advance(500);
      const moving = [ra !== clock(g, a), rb !== clock(g, b)].filter(Boolean).length;
      expect(moving).toBeLessThanOrEqual(1);
      g.advance(g.state.settings.correctTransitionMs);
      g.do({ type: "correct", turnSeq: g.duel.turnSeq });
    }
  });

  it("does not repeat an image within a duel", () => {
    const g = new Game(4);
    g.toDuel();
    const seen = new Set<string>([g.duel.current!.id]);
    for (let i = 0; i < 20; i++) {
      g.advance(500);
      g.do({ type: "correct", turnSeq: g.duel.turnSeq });
      expect(seen.has(g.duel.current!.id)).toBe(false);
      seen.add(g.duel.current!.id);
    }
  });

  it("lets the host override the winner and fix a clock", () => {
    const g = new Game(4);
    g.toDuel();
    const [a, b] = g.duel.sides;
    g.do({ type: "setClock", playerId: a, remainingMs: 5000 });
    g.advance(1000);
    expect(clock(g, a)).toBe(4000);
    g.do({ type: "endDuel", winnerId: b });
    expect(g.duel.winnerId).toBe(b);
    expect(g.duel.endReason).toBe("override");
  });
});

describe("territory and endgame", () => {
  it("transfers every losing cell exactly once and eliminates the loser", () => {
    const g = new Game(9);
    g.toDuel();
    const [a, b] = g.duel.sides;
    g.advance(500);
    g.do({ type: "correct", turnSeq: g.duel.turnSeq });
    g.advance(21_000);
    expect(g.state.stage).toBe("DUEL_RESULT");
    expect(g.duel.loserId).toBe(b);
    g.advance(4000);
    expect(g.state.stage).toBe("TERRITORY_TRANSFER");
    expect(cellsOf(g.state.grid!, a)).toHaveLength(2);
    expect(cellsOf(g.state.grid!, b)).toHaveLength(0);
    const p = g.state.players.find((x) => x.id === b)!;
    expect(p.eliminated).toBe(true);
    g.advance(10_000);
    expect(g.state.stage).toBe("WINNER_DECISION");
    expect(g.state.history).toHaveLength(1);
    expect(cellsOf(g.state.grid!, a)).toHaveLength(2);
  });

  it("undoes a territory transfer back into a paused duel", () => {
    const g = new Game(4);
    g.toDuel();
    const [a, b] = g.duel.sides;
    g.advance(1000);
    g.do({ type: "correct", turnSeq: g.duel.turnSeq });
    g.advance(40_000);
    expect(g.state.stage).toBe("WINNER_DECISION");
    g.undo();
    expect(g.state.stage).toBe("DUEL_PAUSED");
    expect(g.state.players.find((p) => p.id === b)!.eliminated).toBe(false);
    expect(cellsOf(g.state.grid!, b)).toHaveLength(1);
    expect(clock(g, a)).toBe(19_000);
    g.do({ type: "resume" });
    expect(g.duel.activeId).toBe(a);
  });

  it("lets the winner keep playing or return to the floor", () => {
    const g = new Game(9);
    g.toDuel();
    g.advance(40_000);
    expect(g.state.stage).toBe("WINNER_DECISION");
    const winner = g.state.challengerId!;
    g.do({ type: "keepPlaying" });
    expect(g.state.stage).toBe("OPPONENT_SELECTION");
    expect(g.state.challengerId).toBe(winner);
    g.do({ type: "returnToGrid" });
    expect(g.state.stage).toBe("GRID_IDLE");
    expect(g.state.players.find((p) => p.id === winner)!.streak).toBe(0);
  });

  it("plays until one player owns every active cell", () => {
    for (const n of [2, 4, 7, 9, 13]) {
      const g = new Game(n);
      let guard = 0;
      while (g.state.stage !== "GAME_OVER" && guard++ < 60) {
        if (g.state.stage === "WINNER_DECISION") g.do({ type: "returnToFloor" });
        g.toDuel();
        g.advance(500);
        if (guard % 2) g.do({ type: "correct", turnSeq: g.duel.turnSeq });
        g.advance(45_000);
      }
      expect(g.state.stage).toBe("GAME_OVER");
      const champ = g.state.championId!;
      const active = g.state.grid!.cells.filter((c) => c.active);
      expect(active.every((c) => c.ownerId === champ)).toBe(true);
      expect(g.state.players.filter((p) => !p.eliminated)).toHaveLength(1);
      expect(g.state.history).toHaveLength(n - 1);
    }
  });

  it("plays again with the same contestants", () => {
    const g = new Game(2);
    g.toDuel();
    g.advance(45_000);
    expect(g.state.stage).toBe("GAME_OVER");
    g.do({ type: "playAgain" });
    expect(g.state.stage).toBe("GAME_SETUP");
    expect(g.state.players.every((p) => !p.eliminated && p.duelsWon === 0)).toBe(true);
  });
});

describe("public state", () => {
  it("never includes answers", () => {
    const g = new Game(4);
    g.toDuel();
    const text = JSON.stringify(toPublicState(g.state));
    expect(text).not.toContain("Answer ");
    expect(text).not.toContain("alternates");
  });
});

describe("clock display", () => {
  it("shows whole seconds only, rounded up", () => {
    expect(formatClock(20_000)).toBe("20");
    expect(formatClock(19_001)).toBe("20");
    expect(formatClock(1_000)).toBe("1");
    expect(formatClock(1)).toBe("1");
    expect(formatClock(0)).toBe("0");
    expect(formatClock(-500)).toBe("0");
  });
});

describe("random category", () => {
  const cat = (id: string, name: string, group: string) => ({ id, name, group });
  const CATS = [
    cat("animals", "Animals", "general"),
    cat("flags", "Flags", "general"),
    cat("landmarks", "Landmarks", "general"),
    cat("filipino-food", "Filipino Food", "filipino"),
    cat("filipino-heroes", "Filipino Heroes", "filipino"),
  ];

  function toConfirm(g: Game) {
    g.categories = CATS;
    g.do({ type: "startGame" });
    g.do({ type: "skipIntro" });
    g.do({ type: "activateRandomizer" });
    g.do({ type: "skipRandomizer" });
    g.do({ type: "continueToOpponent" });
    g.do({ type: "selectOpponent", opponentId: neighborIds(g.state.grid!, g.state.players, g.state.challengerId!)[0] });
  }

  /** Confirms the opponent, lets the server-side pick land on Filipino Food, and reveals it. */
  function toSpin(g: Game) {
    toConfirm(g);
    g.do({ type: "confirmOpponent" });
    g.state.proposedCategory = CATS[3];
    g.do({ type: "spinCategory" }, FILIPINO_FOOD);
  }

  it("is the default, so the host does not choose", () => {
    expect(new Game(2, "random").state.settings.categoryMode).toBe("random");
  });

  it("shows the host a proposed category before anything reaches the TV", () => {
    const g = new Game(4, "random");
    toConfirm(g);
    g.do({ type: "confirmOpponent" });
    expect(g.state.stage).toBe("CATEGORY_SELECTION");
    expect(CATS.map((c) => c.id)).toContain(g.state.proposedCategory!.id);
    expect(g.state.duel).toBeNull();
    const pub = JSON.stringify(toPublicState(g.state));
    expect(pub).not.toContain("proposedCategory");
  });

  it("rerolls to a different category each time", () => {
    const g = new Game(4, "random");
    toConfirm(g);
    g.do({ type: "confirmOpponent" });
    for (let i = 0; i < 30; i++) {
      const before = g.state.proposedCategory!.id;
      g.do({ type: "rerollCategory" });
      expect(g.state.proposedCategory!.id).not.toBe(before);
    }
  });

  it("starts the duel with a TV shuffle that ends on the real pick", () => {
    const g = new Game(4, "random");
    toSpin(g);
    expect(g.state.stage).toBe("DUEL_INTRO");
    const spin = g.duel.categorySpin!;
    expect(spin.frames.length).toBeGreaterThan(8);
    expect(spin.frames.at(-1)!.categoryId).toBe(FILIPINO_FOOD.category.id);
    expect(g.duel.category.id).toBe("filipino-food");
    // Jumps get slower as it settles.
    const gaps = spin.frames.slice(1).map((f, i) => f.at - spin.frames[i].at);
    expect(gaps.at(-1)!).toBeGreaterThan(gaps[0]);
  });

  it("never shows Filipino categories while shuffling, though one can be the result", () => {
    for (let seed = 1; seed <= 25; seed++) {
      const g = new Game(4, "random");
      g.rng = seededRng(seed);
      toSpin(g);
      const shuffled = g.duel.categorySpin!.frames.slice(0, -1);
      expect(shuffled.some((f) => f.categoryId.startsWith("filipino"))).toBe(false);
      expect(g.duel.categorySpin!.frames.at(-1)!.categoryId).toBe("filipino-food");
    }
  });

  it("picks uniformly across every playable category, including Filipino", () => {
    const seen = new Set<string>();
    const rng = seededRng(7);
    for (let i = 0; i < 200; i++) seen.add(pickRandomCategory(CATS, rng)!.id);
    expect(seen.size).toBe(CATS.length);
    expect(pickRandomCategory([], rng)).toBeNull();
  });

  it("holds the countdown until the shuffle has landed", () => {
    const g = new Game(4, "random");
    toSpin(g);
    const spin = g.duel.categorySpin!;
    expect(() => g.do({ type: "startCountdown" })).toThrow(/still being chosen/);
    g.advance(spin.startedAt + spin.durationMs - g.now + 1);
    g.do({ type: "startCountdown" });
    g.advance(3000);
    expect(g.state.stage).toBe("DUEL_ACTIVE");
  });

  it("lets the host send a duel back for a new proposal, or pick manually", () => {
    const g = new Game(4, "random");
    toSpin(g);
    g.do({ type: "skipCategory" });
    expect(g.state.stage).toBe("CATEGORY_SELECTION");
    expect(g.state.proposedCategory!.id).not.toBe("filipino-food");
    g.state.proposedCategory = CATS[3];
    g.do({ type: "spinCategory" }, FILIPINO_FOOD);
    expect(g.duel.number).toBe(1);
    g.do({ type: "skipCategory" });
    g.do({ type: "chooseCategory", categoryId: "filipino-food" }, FILIPINO_FOOD);
    expect(g.duel.categorySpin).toBeNull();
  });

  it("exposes only category names in the public shuffle, never answers", () => {
    const g = new Game(4, "random");
    toSpin(g);
    const text = JSON.stringify(toPublicState(g.state));
    expect(text).toContain("categorySpin");
    expect(text).not.toContain("Answer ");
  });
});

describe("territory colors and faces", () => {
  it("gives every player their own color, never red", () => {
    const g = new Game(8);
    const colors = g.state.players.map((p) => p.color);
    expect(new Set(colors).size).toBe(8);
    for (const c of colors) expect(PLAYER_COLORS as readonly string[]).toContain(c);
    expect(colors).not.toContain("#e3000f");
  });

  it("keeps colors unique all the way up to a full floor of 40", () => {
    const g = new Game(40);
    const colors = g.state.players.map((p) => p.color.toLowerCase());
    expect(new Set(colors).size).toBe(40);
  });

  it("repairs missing or duplicate colors from older games", () => {
    const g = new Game(5);
    g.state.players[1].color = g.state.players[0].color;
    (g.state.players[2] as { color?: string }).color = undefined;
    const pub = toPublicState(g.state);
    expect(new Set(pub.players.map((p) => p.color)).size).toBe(5);
    g.advance(1);
    expect(new Set(g.state.players.map((p) => p.color)).size).toBe(5);
  });

  it("shows one face per territory, on the clear middle, else the starting tile", () => {
    const g = new Game(9);
    g.do({ type: "startGame" });
    const grid = g.state.grid!;
    const cell = (r: number, c: number) => grid.cells[r * grid.cols + c];
    const owner = cell(1, 1).ownerId!;
    expect(representativeCell(grid, owner)).toBe(cell(1, 1));
    // A line of three: the middle tile wins, not the starting tile.
    cell(1, 0).ownerId = owner;
    cell(1, 2).ownerId = owner;
    expect(representativeCell(grid, owner)).toBe(cell(1, 1));
    // Two tiles have no clear middle: stay on the starting tile.
    cell(1, 2).ownerId = "other";
    cell(1, 0).ownerId = "other";
    cell(0, 1).ownerId = owner;
    expect(representativeCell(grid, owner)).toBe(cell(1, 1));
    cell(1, 1).ownerId = "other";
    cell(1, 0).ownerId = owner;
    cell(0, 1).ownerId = owner;
    cell(2, 1).ownerId = owner;
    cell(0, 1).ownerId = "other";
    // Starting tile (1,1) was lost; a remaining tile is still chosen.
    expect(cellsOf(grid, owner)).toContain(representativeCell(grid, owner));
  });
});

describe("opening shuffle and deal", () => {
  it("deals every player in turn without dragging on, even with a full floor", () => {
    for (const n of [2, 6, 16, 40]) {
      const plan = introPlan(n, "normal");
      expect(plan.dealMs).toBe(plan.perDealMs * n);
      expect(plan.totalMs).toBeLessThan(9500);
      expect(plan.perDealMs).toBeGreaterThanOrEqual(80);
    }
    expect(introPlan(6, "fast").totalMs).toBeLessThan(introPlan(6, "normal").totalMs);
  });

  it("auto-advances once the whole opening has played", () => {
    const g = new Game(6);
    g.do({ type: "startGame" });
    const plan = introPlan(6, "normal");
    g.advance(plan.totalMs - 50);
    expect(g.state.stage).toBe("GAME_INTRO");
    g.advance(100);
    expect(g.state.stage).toBe("GRID_IDLE");
  });
});
