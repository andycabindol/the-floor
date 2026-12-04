import { describe, expect, it } from "vitest";
import {
  areNeighbors,
  boundaryEdges,
  buildGrid,
  captureOrder,
  gridDimensions,
  neighborIds,
  representativeCell,
  validateDimensions,
} from "@/engine/grid";
import { seededRng } from "@/engine/random";
import type { Grid, Player } from "@/engine/types";

function players(n: number): Player[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    color: "#2f6bff",
    avatarUrl: null,
    thumbUrl: null,
    order: i,
    joinedAt: 0,
    seed: i,
    eliminated: false,
    eliminatedAt: null,
    eliminatedBy: null,
    duelsWon: 0,
    duelsPlayed: 0,
    streak: 0,
    bestStreak: 0,
    assignedCategoryId: null,
  }));
}

/** Builds a grid from rows of owner ids ("." = inactive). */
function gridFrom(rows: string[][]): Grid {
  const cols = rows[0].length;
  return {
    rows: rows.length,
    cols,
    cells: rows.flatMap((r, row) =>
      r.map((o, col) => ({ index: row * cols + col, row, col, active: o !== ".", ownerId: o === "." ? null : o })),
    ),
  };
}

describe("grid dimensions", () => {
  it.each([
    [4, 2, 2],
    [9, 3, 3],
    [16, 4, 4],
    [25, 5, 5],
    [12, 3, 4],
    [20, 4, 5],
  ])("%i players -> %i rows x %i cols", (n, rows, cols) => {
    expect(gridDimensions(n)).toEqual({ rows, cols });
  });

  it("keeps unused cells below one row for every party size", () => {
    for (let n = 2; n <= 40; n++) {
      const { rows, cols } = gridDimensions(n);
      expect(rows * cols).toBeGreaterThanOrEqual(n);
      expect(rows * cols - n).toBeLessThan(cols);
      expect(validateDimensions(n, rows, cols)).toBeNull();
    }
  });

  it("rejects manual sizes that cannot fit everyone", () => {
    expect(validateDimensions(9, 2, 4)).toMatch(/room for 8/);
  });

  it("builds a grid where every player owns one cell and unused cells are inactive", () => {
    const ps = players(7);
    const grid = buildGrid(ps, 2, 4, "random", seededRng(1));
    expect(grid.cells.filter((c) => c.active)).toHaveLength(7);
    expect(new Set(grid.cells.filter((c) => c.active).map((c) => c.ownerId)).size).toBe(7);
    expect(grid.cells[7].active).toBe(false);
    expect(grid.cells[7].ownerId).toBeNull();
  });

  it("seats players in order when positions are manual", () => {
    const grid = buildGrid(players(4), 2, 2, "manual", seededRng(1));
    expect(grid.cells.map((c) => c.ownerId)).toEqual(["p0", "p1", "p2", "p3"]);
  });
});

describe("adjacency", () => {
  it("counts edges but not diagonals", () => {
    const g = gridFrom([
      ["a", "b"],
      ["c", "d"],
    ]);
    const ps = players(0).concat(["a", "b", "c", "d"].map((id, i) => ({ ...players(1)[0], id, order: i })));
    expect(neighborIds(g, ps, "a").sort()).toEqual(["b", "c"]);
    expect(areNeighbors(g, ps, "a", "d")).toBe(false);
  });

  it("finds neighbors across an irregular, multi-cell territory", () => {
    const g = gridFrom([
      ["a", "a", "b", "c"],
      ["d", "a", "e", "c"],
      ["f", "a", "a", "g"],
    ]);
    const ps = ["a", "b", "c", "d", "e", "f", "g"].map((id, i) => ({ ...players(1)[0], id, order: i }));
    expect(neighborIds(g, ps, "a").sort()).toEqual(["b", "d", "e", "f", "g"]);
    expect(areNeighbors(g, ps, "a", "c")).toBe(false);
  });

  it("ignores eliminated players and inactive cells", () => {
    const g = gridFrom([
      ["a", "b", "."],
      ["c", ".", "."],
    ]);
    const ps = ["a", "b", "c"].map((id, i) => ({ ...players(1)[0], id, order: i, eliminated: id === "c" }));
    expect(neighborIds(g, ps, "a")).toEqual(["b"]);
  });

  it("orders captured cells as a wave moving away from the winner", () => {
    const g = gridFrom([["w", "l", "l", "l"]]);
    expect(captureOrder(g, "l", "w")).toEqual([1, 2, 3]);
  });

  it("outlines only a territory's external boundary", () => {
    const g = gridFrom([
      ["a", "a"],
      ["b", "a"],
    ]);
    expect(boundaryEdges(g, g.cells[0])).toEqual({ top: true, right: false, bottom: true, left: true });
    expect(boundaryEdges(g, g.cells[3])).toEqual({ top: false, right: true, bottom: true, left: true });
  });

  it("puts the avatar on a tile inside the territory", () => {
    const g = gridFrom([
      ["a", "a", "a"],
      ["b", "a", "b"],
    ]);
    const rep = representativeCell(g, "a")!;
    expect(rep.ownerId).toBe("a");
  });
});
