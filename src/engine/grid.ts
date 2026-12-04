import type { Grid, GridCell, Player } from "./types";
import type { Rng } from "./random";
import { shuffle } from "./random";

/** Picks a compact grid for `n` players, preferring few unused cells and a TV-friendly shape. */
export function gridDimensions(n: number): { rows: number; cols: number } {
  if (n <= 1) return { rows: 1, cols: 1 };
  let best = { rows: 1, cols: n, score: Infinity };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const waste = rows * cols - n;
    if (waste >= cols) continue;
    const score = waste * 1.2 + Math.abs(Math.log(cols / rows / 1.3)) * 6;
    if (score < best.score - 1e-9) best = { rows, cols, score };
  }
  return { rows: best.rows, cols: best.cols };
}

export function validateDimensions(n: number, rows: number, cols: number): string | null {
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || cols < 1) return "Grid size must be whole numbers.";
  if (rows * cols < n) return `A ${cols}×${rows} grid has room for ${rows * cols} players, not ${n}.`;
  if (rows * cols - n >= cols) return "Too many empty cells. Remove a row.";
  if (rows > 8 || cols > 10) return "That grid is too large for the screen.";
  return null;
}

/**
 * Builds the floor. Unused cells sit at the end of the last row so the active
 * cells always form one connected region.
 */
export function buildGrid(players: Player[], rows: number, cols: number, order: "random" | "manual", rng: Rng): Grid {
  const living = [...players].sort((a, b) => a.order - b.order);
  const seated = order === "random" ? shuffle(living, rng) : living;
  const total = rows * cols;
  const cells: GridCell[] = [];
  for (let i = 0; i < total; i++) {
    const owner = seated[i];
    cells.push({
      index: i,
      row: Math.floor(i / cols),
      col: i % cols,
      active: i < seated.length,
      ownerId: owner ? owner.id : null,
    });
  }
  const homes: Record<string, number> = {};
  for (const c of cells) if (c.ownerId) homes[c.ownerId] = c.index;
  return { rows, cols, cells, homes };
}

export function cellAt(grid: Grid, row: number, col: number): GridCell | undefined {
  if (row < 0 || col < 0 || row >= grid.rows || col >= grid.cols) return undefined;
  return grid.cells[row * grid.cols + col];
}

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

export function edgeNeighbors(grid: Grid, cell: GridCell): GridCell[] {
  const out: GridCell[] = [];
  for (const [dr, dc] of DIRS) {
    const n = cellAt(grid, cell.row + dr, cell.col + dc);
    if (n && n.active) out.push(n);
  }
  return out;
}

export function cellsOf(grid: Grid, playerId: string): GridCell[] {
  return grid.cells.filter((c) => c.active && c.ownerId === playerId);
}

export function territorySize(grid: Grid | null, playerId: string): number {
  return grid ? cellsOf(grid, playerId).length : 0;
}

/** Living players who own a cell sharing an edge with any of `playerId`'s cells. Diagonals do not count. */
export function neighborIds(grid: Grid, players: Player[], playerId: string): string[] {
  const living = new Set(players.filter((p) => !p.eliminated).map((p) => p.id));
  const out = new Set<string>();
  for (const cell of cellsOf(grid, playerId)) {
    for (const n of edgeNeighbors(grid, cell)) {
      if (n.ownerId && n.ownerId !== playerId && living.has(n.ownerId)) out.add(n.ownerId);
    }
  }
  return [...out];
}

export function areNeighbors(grid: Grid, players: Player[], a: string, b: string): boolean {
  return neighborIds(grid, players, a).includes(b);
}

/** Cells of `fromId` ordered by distance from `toId`'s territory, for a capture wave. */
export function captureOrder(grid: Grid, fromId: string, toId: string): number[] {
  const target = new Set(cellsOf(grid, fromId).map((c) => c.index));
  const dist = new Map<number, number>();
  const queue: GridCell[] = [];
  for (const c of cellsOf(grid, toId)) {
    dist.set(c.index, 0);
    queue.push(c);
  }
  while (queue.length) {
    const c = queue.shift()!;
    for (const n of edgeNeighbors(grid, c)) {
      if (dist.has(n.index)) continue;
      if (!target.has(n.index) && n.ownerId !== toId) continue;
      dist.set(n.index, dist.get(c.index)! + 1);
      queue.push(n);
    }
  }
  return [...target].sort((a, b) => (dist.get(a) ?? 99) - (dist.get(b) ?? 99) || a - b);
}

export type CellEdges = { top: boolean; right: boolean; bottom: boolean; left: boolean };

/** Which sides of a cell lie on its owner's territory boundary. */
export function boundaryEdges(grid: Grid, cell: GridCell): CellEdges {
  const differs = (dr: number, dc: number) => {
    const n = cellAt(grid, cell.row + dr, cell.col + dc);
    return !n || !n.active || n.ownerId !== cell.ownerId;
  };
  return { top: differs(-1, 0), right: differs(0, 1), bottom: differs(1, 0), left: differs(0, -1) };
}

/**
 * Where a territory's one face is shown. If the territory has a clear middle (one tile
 * sitting almost on its centroid) the face goes there; otherwise it stays on the starting tile.
 */
export function representativeCell(grid: Grid, playerId: string): GridCell | null {
  const cells = cellsOf(grid, playerId);
  if (!cells.length) return null;
  const r = cells.reduce((s, c) => s + c.row, 0) / cells.length;
  const c = cells.reduce((s, x) => s + x.col, 0) / cells.length;
  const dist = (x: GridCell) => Math.hypot(x.row - r, x.col - c);
  const ranked = [...cells].sort((a, b) => dist(a) - dist(b) || a.index - b.index);
  const clearMiddle = dist(ranked[0]) < 0.6 && (ranked.length === 1 || dist(ranked[1]) - dist(ranked[0]) > 0.15);
  if (clearMiddle) return ranked[0];
  const home = grid.homes?.[playerId];
  return cells.find((x) => x.index === home) ?? ranked[0];
}

/** Players who currently own at least one cell and are not eliminated. */
export function livingPlayers(players: Player[]): Player[] {
  return players.filter((p) => !p.eliminated);
}
